import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, openSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
const CASES = new Map(["renewed-current", "legacy-expired"].map(mode => [`[P0] ${mode}: native short code, guarded deadline and intended first-admin outcome`, mode]));
const VIEWS = new Map([["desktop", [1440, 900]], ["phone", [360, 640]]]);
/** Closed original-buffer package; deliberately no JSON/HTML/list reporter fallback. */
export default class ClosedReporter implements Reporter {
  private records: object[] = []; private seen = new Set<string>(); private total = 0;
  private invalid = false; private globalErrors = 0; private unexpectedOutput = false;
  printsToStdio() { return false; }
  onError() { this.globalErrors++; }
  onStdOut() { this.unexpectedOutput = true; }
  onStdErr() { this.unexpectedOutput = true; }
  onTestEnd(test: TestCase, result: TestResult) {
    const mode = CASES.get(test.title);
    if (!mode || this.seen.has(mode) || result.retry !== 0 || !test.titlePath().includes("Era native recipient first-admin supplement")) { this.invalid = true; return; }
    this.seen.add(mode);
    const frames: object[] = []; const names = new Set<string>();
    for (const a of result.attachments) {
      const match = /^era-native-recipient-(code-error|code-entry|current|expired)-(desktop|phone)$/.exec(a.name);
      const b = a.body;
      if (!match || names.has(a.name) || a.path !== undefined || a.contentType !== "image/png" || !Buffer.isBuffer(b) || b.length > 2 * 1024 * 1024 || b.length < 33 || b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") { this.invalid = true; continue; }
      if ((mode === "legacy-expired" && match[1] !== "expired") || (mode === "renewed-current" && match[1] === "expired")) { this.invalid = true; continue; }
      const dims = VIEWS.get(match[2])!;
      if (b.readUInt32BE(16) !== dims[0] || b.readUInt32BE(20) !== dims[1]) { this.invalid = true; continue; }
      names.add(a.name); this.total += b.length;
      frames.push({ name: a.name, mediaType: "image/png", width: dims[0], height: dims[1], bytes: b.length, sha256: createHash("sha256").update(b).digest("hex"), body: b.toString("base64") });
    }
    if (result.status === "passed" && frames.length !== (mode === "renewed-current" ? 6 : 2)) this.invalid = true;
    this.records.push({ mode, status: result.status, retry: 0, durationMs: result.duration, nativeErrors: result.errors.length, frames });
  }
  async onEnd(result: FullResult) {
    const valid = !this.invalid && !this.globalErrors && !this.unexpectedOutput && this.seen.size === 2 && this.total <= 12 * 1024 * 1024;
    const passed = valid && result.status === "passed" && this.records.every((record) => (record as { status: string; nativeErrors: number }).status === "passed" && (record as { nativeErrors: number }).nativeErrors === 0);
    const body = { schemaVersion: 1, kind: "ERA_NATIVE_RECIPIENT_CLOSED", head: process.env.GITHUB_SHA,
      runId: process.env.GITHUB_RUN_ID, runAttempt: 1, job: "recipient", status: passed ? "passed" : "failed", nativeRunStatus: result.status,
      producerValid: valid, globalErrors: this.globalErrors, unexpectedOutput: this.unexpectedOutput,
      selectedCases: this.records, rawMailOrErrorsOrTraceRetained: false, physicalOrReleaseCredit: false };
    const fd = openSync(join(runtimeRoot(), "native-recipient-result.json"), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
    try { writeFileSync(fd, JSON.stringify(body)); fsyncSync(fd); } finally { closeSync(fd); }
    return { status: passed ? "passed" as const : "failed" as const };
  }
}
