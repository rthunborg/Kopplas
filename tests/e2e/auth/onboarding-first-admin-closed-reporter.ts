import { firstAdminCases as onboardingCases, firstAdminNotRun, requireFirstAdminCaseSources, readFirstAdminPredicate } from "./onboarding-first-admin-profile.mjs";
import type { FullResult, Reporter, Suite, TestCase, TestResult, TestStep } from "@playwright/test/reporter";
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { assertHosted, requireNativeBrowserEndpoint, runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { readOnboardingProgramPoint, readFirstAdminFreshLoginTransport, readFirstAdminRecoveryTransport, readFirstAdminRecoveryGuardDecision, observeOnboardingCase, selectOnboardingNativeCase } from "./onboarding-native-cases.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { loadOnboardingBuildPolicy } from "./onboarding-build-policy.mjs";

type Source = ReturnType<typeof requireSingleDependencyGraph>;
type Observer = ReturnType<typeof observeOnboardingCase>;
type Row = ReturnType<Observer["finish"]> & { lastProgramPoint: string; recoveryTransport: string; freshLoginTransport: string; recoveryGuardDecision: string; firstAdminPredicate: {method:string;reason:string} };
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function boundSource(): { source: Source; buildIdSHA256: string } {
  requireOnboardingGuardAdmission();
  assertHosted();
  requireNativeBrowserEndpoint();
  const source = requireSingleDependencyGraph();
  requireFirstAdminCaseSources(appLocations().tooling);
  loadOnboardingBuildPolicy();
  const raw = readFileSync(join(runtimeRoot(), "run-intent.json"));
  if (raw.length < 1 || raw.length > 4096) throw new Error("ONBOARDING_RUN_INTENT_CAP");
  const intent = JSON.parse(raw.toString("utf8"));
  const build = readFileSync(join(appLocations().app, ".next/BUILD_ID"));
  if (build.length < 1 || build.length > 256) throw new Error("ONBOARDING_BUILD_ID_REFUSED");
  const buildIdSHA256 = createHash("sha256").update(build).digest("hex");
  if (intent.owner !== `${source.runId}:1:recipient` || intent.head !== source.carrierHead || intent.selectedCases !== 1 || intent.profile !== "FIRST_ADMIN_ONLY_V1" || !same(intent.notRun, firstAdminNotRun)
      || intent.once !== true || !same(intent.source, source) || intent.buildIdSHA256 !== buildIdSHA256) {
    throw new Error("ONBOARDING_RUN_INTENT_REFUSED");
  }
  return { source, buildIdSHA256 };
}

export default class OnboardingClosedReporter implements Reporter {
  private source: Source | null = null;
  private initialBuild: string | null = null;
  private readonly observers = new Map<string, Observer>();
  private readonly rows = new Map<string, Row>();
  private invalid = false;
  private unexpectedOutput = false;
  private globalErrors = 0;

  printsToStdio() { return true; }
  onError() { this.globalErrors = Math.min(20, this.globalErrors + 1); }
  onStdOut() { this.unexpectedOutput = true; }
  onStdErr() { this.unexpectedOutput = true; }

  onBegin(_config: unknown, suite: Suite) {
    const binding = boundSource();
    this.source = binding.source;
    this.initialBuild = binding.buildIdSHA256;
    const tests = suite.allTests(), { tooling } = appLocations();
    if (tests.length !== onboardingCases.length) throw new Error("ONBOARDING_REPORTER_EXACT_CASE_COUNT");
    for (const test of tests) {
      const item = selectOnboardingNativeCase(test, tooling);
      if (item.id !== "FIRST_ADMIN_PASSWORD_LOGIN" || this.observers.has(item.id)) throw new Error("ONBOARDING_REPORTER_DUPLICATE_CASE");
      this.observers.set(item.id, observeOnboardingCase(item));
    }
  }

  onStepEnd(test: TestCase, _result: TestResult, step: TestStep) {
    if (step.category !== "test.step") return;
    try { this.observers.get(test.title)?.observe(step.category, step.title, step.error !== undefined); }
    catch { this.invalid = true; }
  }

  onTestEnd(test: TestCase, result: TestResult) {
    try {
      const observer = this.observers.get(test.title);
      if (!observer || this.rows.has(test.title)) throw new Error("ONBOARDING_REPORTER_CASE_REFUSED");
      this.rows.set(test.title, { ...observer.finish({ status: result.status, retry: result.retry, duration: result.duration,
        errorCount: result.errors.length, attachmentCount: result.attachments.length }),
        lastProgramPoint: readOnboardingProgramPoint(test.annotations),
        recoveryTransport: readFirstAdminRecoveryTransport(test.annotations),
        freshLoginTransport: readFirstAdminFreshLoginTransport(test.annotations),
        recoveryGuardDecision: test.title === "FIRST_ADMIN_PASSWORD_LOGIN" ? readFirstAdminRecoveryGuardDecision(test.annotations) : "UNAVAILABLE", firstAdminPredicate: readFirstAdminPredicate(test.annotations) });
    } catch { this.invalid = true; }
  }

  async onEnd(result: FullResult) {
    let binding = false, buildIdSHA256: string | null = null;
    try {
      const current = boundSource();
      binding = this.source !== null && same(current.source, this.source) && current.buildIdSHA256 === this.initialBuild;
      if (binding) buildIdSHA256 = current.buildIdSHA256;
    } catch { /* Missing binding or build cannot pass. */ }
    const cases = onboardingCases.map(item => this.rows.get(item.id) ?? {
      fixedId: item.id, nativeStatus: "unavailable", retry0: false, durationMs: null, lastProgramPoint: "UNAVAILABLE", recoveryTransport: "UNAVAILABLE", freshLoginTransport: "UNAVAILABLE", recoveryGuardDecision: "UNAVAILABLE", firstAdminPredicate: {method:"UNAVAILABLE",reason:"UNAVAILABLE"},
      assertions: Object.fromEntries(item.steps.map(marker => [marker, false])), passed: false,
    });
    const passed = binding && Boolean(buildIdSHA256) && !this.invalid && !this.unexpectedOutput && this.globalErrors === 0
      && result.status === "passed" && cases.every(row => row.passed);
    const body = JSON.stringify({ schemaVersion: 1, kind: "ERA_FIRST_ADMIN_ONE_CASE_CLOSED", source: this.source,
      nativeRunStatus: result.status, status: passed ? "passed" : "failed", buildIdSHA256, cases, notRun: firstAdminNotRun, fourCaseCredit: false,
      sourceBindingVerified: binding, globalErrors: this.globalErrors, unexpectedOutput: this.unexpectedOutput,
      physicalOrReleaseCredit: false });
    if (Buffer.byteLength(body) > 4096) throw new Error("ONBOARDING_CLOSED_RESULT_CAP");
    const fd = openSync(join(runtimeRoot(), "onboarding-native-result.json"), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    try { writeFileSync(fd, body); fsyncSync(fd); } finally { closeSync(fd); }
    return { status: passed ? "passed" as const : "failed" as const };
  }
}
