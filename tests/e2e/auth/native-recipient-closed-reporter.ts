import type { FullResult, Reporter, TestCase, TestResult, TestStep } from "@playwright/test/reporter";
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { assertHosted, runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { closeNativeFrames, projectNativeFrames, selectedNativeMode } from "./native-recipient-frame-projector.mjs";
import { createCaseDiagnosticTracker, unknownDiagnostic, PREFIX } from "./native-recipient-case-diagnostic.mjs";
type Source = ReturnType<typeof requireSingleDependencyGraph>;
type Row = ReturnType<typeof projectNativeFrames>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function boundSource(): Source {
  assertHosted(); const source = requireSingleDependencyGraph();
  const raw = readFileSync(join(runtimeRoot(), "run-intent.json"));
  if (raw.length > 4096) throw new Error("NATIVE_INTENT_CAP");
  const intent = JSON.parse(raw.toString("utf8"));
  if (intent.owner !== `${source.runId}:1:recipient` || intent.head !== source.carrierHead || intent.selectedCases !== 2 || intent.once !== true || !same(intent.source, source)) throw new Error("NATIVE_EXACT_APP_RUN_INTENT_REQUIRED");
  return source;
}
/** Fixed original-buffer package. No raw JSON/HTML/error/step/mail fallback. */
export default class ExactAppClosedReporter implements Reporter {
  private records: Row[] = []; private source: Source | null = null;
  private diagnostics = new Map<string, ReturnType<typeof createCaseDiagnosticTracker>>();
  private invalid = false; private globalErrors = 0; private unexpectedOutput = false;
  private inspectPng: ((bytes: Buffer) => { width: number; height: number }) | null = null;
  printsToStdio() { return false; }
  onError() { this.globalErrors = Math.min(20, this.globalErrors + 1); }
  onStdOut() { this.unexpectedOutput = true; }
  onStdErr() { this.unexpectedOutput = true; }
  onBegin(_config: unknown, suite: { allTests(): TestCase[] }) {
    this.source = boundSource(); const { app, tooling } = appLocations();
    const tests = suite.allTests(), modes = ["renewed-current", "legacy-expired"];
    if (tests.length !== 2 || modes.some(mode => tests.filter(t => t.title === `[P0] ${mode}: native short code, guarded deadline and intended first-admin outcome`).length !== 1) || tests.some(t => t.location.file !== join(tooling, "tests/e2e/auth/auth-mail-callback.e2e.spec.ts"))) throw new Error("EXACT_TWO_NATIVE_CASES_REQUIRED");
    if (process.features.require_module !== true) throw new Error("NODE_SYNC_APP_INSPECTOR_REQUIRED");
    const inspect = createRequire(join(app, "package.json"))(join(app, "scripts/quality/frontend-gate.mjs")).inspectPng;
    if (typeof inspect !== "function") throw new Error("EXACT_APP_PNG_INSPECTOR_REQUIRED");
    this.inspectPng = inspect;
  }
  private observer(test: TestCase, result: TestResult) {
    const mode = selectedNativeMode(test, join(appLocations().tooling, "tests/e2e/auth/auth-mail-callback.e2e.spec.ts"));
    if (result.retry !== 0) throw new Error("DIAGNOSTIC_FIRST_ATTEMPT_ONLY");
    let tracker = this.diagnostics.get(mode);
    if (!tracker) { if (this.diagnostics.size >= 2) throw new Error("DIAGNOSTIC_TWO_CASE_BOUND"); tracker = createCaseDiagnosticTracker(); this.diagnostics.set(mode, tracker); }
    return tracker;
  }
  onTestBegin(test: TestCase, result: TestResult) {
    try { this.observer(test, result).runnerBegin(); } catch { /* No native verdict change. */ }
  }
  onStepEnd(test: TestCase, result: TestResult, step: TestStep) {
    let tracker: ReturnType<typeof createCaseDiagnosticTracker> | undefined;
    try {
      if (step.category !== "test.step") return; // Do not inspect raw API/fixture step titles.
      tracker = this.observer(test, result);
      if (typeof step.title !== "string" || !step.title.startsWith(PREFIX)) return;
      tracker.observe("test.step", step.title, step.error !== undefined);
    } catch { try { (tracker ?? this.observer(test, result)).unavailable(); } catch { /* Observer failure is unavailable only. */ } }
  }
  onTestEnd(test: TestCase, result: TestResult) {
    try {
      if (!this.inspectPng || this.records.length >= 2) throw new Error("NATIVE_REPORTER_NOT_READY");
      let diagnostic = unknownDiagnostic();
      try { diagnostic = this.observer(test, result).snapshot(); } catch { diagnostic = unknownDiagnostic("UNAVAILABLE"); }
      const row = projectNativeFrames(test, result, this.inspectPng, join(appLocations().tooling, "tests/e2e/auth/auth-mail-callback.e2e.spec.ts"), diagnostic);
      if (this.records.some(r => r.mode === row.mode)) throw new Error("DUPLICATE_NATIVE_CASE");
      this.records.push(row);
    } catch { this.invalid = true; }
  }
  async onEnd(result: FullResult) {
    let binding = false, buildIdSHA256: string | null = null;
    try {
      const source = boundSource(); binding = this.source !== null && same(source, this.source);
      const build = readFileSync(join(appLocations().app, ".next/BUILD_ID"));
      if (build.length > 0 && build.length <= 256) buildIdSHA256 = createHash("sha256").update(build).digest("hex");
    } catch { /* Missing binding/build remains failed, never a raw fallback. */ }
    const closed = closeNativeFrames(this.records, { binding, buildIdSHA256, invalid: this.invalid, globalErrors: this.globalErrors, unexpectedOutput: this.unexpectedOutput, nativeRunStatus: result.status });
    const body = { schemaVersion: 3, kind: "ERA_NATIVE_RECIPIENT_EXACT_APP_CLOSED", source: this.source,
      head: process.env.GITHUB_SHA, runId: process.env.GITHUB_RUN_ID, runAttempt: 1, job: "recipient",
      ...closed, nativeRunStatus: result.status, globalErrors: this.globalErrors, unexpectedOutput: this.unexpectedOutput,
      sourceBindingVerified: binding, buildIdSHA256, server: "next start", synthetic: true,
      rawMailOrErrorsOrTraceRetained: false, requestedFixtureCleanup: closed.status === "passed" ? "NATIVE_ORIGINAL_CASE_ASSERTIONS_COMPLETED" : "UNVERIFIED",
      groupSettlement: "EXTERNAL_RUNTIME_RECORD_AND_PROVIDER_STOPS_REQUIRED", physicalOrReleaseCredit: false };
    const fd = openSync(join(runtimeRoot(), "native-recipient-result.json"), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    try { writeFileSync(fd, JSON.stringify(body)); fsyncSync(fd); } finally { closeSync(fd); }
    return { status: closed.status === "passed" ? "passed" as const : "failed" as const };
  }
}
