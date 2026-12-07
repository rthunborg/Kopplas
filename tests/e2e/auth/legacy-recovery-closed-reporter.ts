import type { FullResult, Reporter, Suite, TestCase, TestResult } from "@playwright/test/reporter";
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { assertHosted, requireNativeBrowserEndpoint, runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { LEGACY_ATTACHMENT, LEGACY_CASE, LEGACY_FILE, LEGACY_RESULT, positiveLegacyTrace, readClosed,
  readLegacyTrace, requireLegacyAdmission, requireLegacySources, runStatuses, same, testStatuses } from "./legacy-recovery-closed.mjs";

type Source = ReturnType<typeof requireSingleDependencyGraph>;
type Trace = ReturnType<typeof readLegacyTrace>;
function boundSource() {
  requireLegacyAdmission(); assertHosted(); requireNativeBrowserEndpoint();
  const source = requireSingleDependencyGraph(), { app, tooling } = appLocations(); requireLegacySources(tooling);
  const intent = readClosed(readFileSync(join(runtimeRoot(), "run-intent.json")));
  const bytes = readFileSync(join(app, ".next/BUILD_ID"));
  if (bytes.length < 1 || bytes.length > 256) throw new Error("LEGACY_BUILD_ID_REFUSED");
  const buildIdSHA256 = createHash("sha256").update(bytes).digest("hex");
  if (intent.owner !== `${source.runId}:1:recipient` || intent.head !== source.carrierHead || intent.selectedCases !== 1
      || intent.once !== true || !same(intent.source, source) || intent.buildIdSHA256 !== buildIdSHA256) {
    throw new Error("LEGACY_RUN_INTENT_REFUSED");
  }
  return { source, buildIdSHA256 };
}

export default class LegacyRecoveryClosedReporter implements Reporter {
  private binding: { source: Source; buildIdSHA256: string } | null = null;
  private selected: TestCase | null = null;
  private trace: Trace | null = null;
  private nativeTestStatus = "unavailable";
  private durationMs: number | null = null;
  private retry0 = false;
  private invalid = false;
  private ended = false;
  private globalErrors = 0;
  private unexpectedOutput = false;

  printsToStdio() { return true; }
  onError() { this.globalErrors = Math.min(20, this.globalErrors + 1); }
  onStdOut() { this.unexpectedOutput = true; }
  onStdErr() { this.unexpectedOutput = true; }

  onBegin(_config: unknown, suite: Suite) {
    this.binding = boundSource();
    const tests = suite.allTests(), item = tests[0];
    if (tests.length !== 1 || item.title !== LEGACY_CASE || item.parent.project()?.name !== "chromium" || item.expectedStatus !== "passed"
        || item.location.file !== join(appLocations().tooling, "tests/e2e/auth", LEGACY_FILE)) throw new Error("LEGACY_EXACT_TEST_REFUSED");
    this.selected = item;
  }

  onTestEnd(item: TestCase, result: TestResult) {
    try {
      if (this.ended || !this.selected || this.selected.id !== item.id) throw new Error("LEGACY_RESULT_IDENTITY_REFUSED");
      this.ended = true;
      this.retry0 = result.retry === 0;
      if (testStatuses.includes(result.status)) this.nativeTestStatus = result.status;
      if (Number.isInteger(result.duration) && result.duration >= 0 && result.duration <= 735_000) this.durationMs = result.duration;
      if (result.errors.length) this.invalid = true;
      if (result.attachments.length !== 1) throw new Error("LEGACY_CLOSED_ATTACHMENT_COUNT");
      const attachment = result.attachments[0];
      if (attachment.name !== LEGACY_ATTACHMENT || attachment.contentType !== "application/json" || attachment.path !== undefined
          || !Buffer.isBuffer(attachment.body)) throw new Error("LEGACY_CLOSED_ATTACHMENT_IDENTITY");
      this.trace = readLegacyTrace(attachment.body);
    } catch { this.invalid = true; }
  }

  async onEnd(result: FullResult) {
    let verified = false;
    try { verified = this.binding !== null && same(boundSource(), this.binding); } catch { /* No current source proof. */ }
    const nativeRunStatus = runStatuses.includes(result.status) ? result.status : "failed";
    const passed = verified && this.ended && !this.invalid && this.retry0 && this.durationMs !== null && !this.globalErrors
      && !this.unexpectedOutput && nativeRunStatus === "passed" && this.nativeTestStatus === "passed" && positiveLegacyTrace(this.trace);
    const raw = JSON.stringify({ schemaVersion: 1, kind: "ERA_LEGACY_RECOVERY_CLOSED", source: this.binding?.source ?? null,
      buildIdSHA256: this.binding?.buildIdSHA256 ?? null, status: passed ? "passed" : "failed", nativeRunStatus,
      nativeTestStatus: this.nativeTestStatus, retry0: this.retry0, durationMs: this.durationMs, trace: this.trace,
      sourceBindingVerified: verified, globalErrors: this.globalErrors, unexpectedOutput: this.unexpectedOutput, physicalOrReleaseCredit: false });
    if (Buffer.byteLength(raw) > 4096) throw new Error("LEGACY_CLOSED_RECORD_CAP");
    const fd = openSync(join(runtimeRoot(), LEGACY_RESULT), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    try { writeFileSync(fd, raw); fsyncSync(fd); } finally { closeSync(fd); }
    return { status: passed ? "passed" as const : "failed" as const };
  }
}
