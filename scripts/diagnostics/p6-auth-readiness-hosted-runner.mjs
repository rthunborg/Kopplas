/** One creation-push diagnostic only. Local import exposes pure projection, never launches. */
import assert from "node:assert/strict";
import { constants } from "node:fs";
import { lstat, open, writeFile, mkdtemp, rm } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TITLE = "P6-UNRESOLVED-SCOPE-DIAG-001";
export const FILE = "tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts";
export const REF = "refs/heads/codex/diagnostic-35-8-p6-auth-readiness-r5-20261201";
export const SELECTED_ARGS = Object.freeze(["exec", "playwright", "test", FILE,
  "--project=chromium", "--grep", TITLE, "--retries=0", "--workers=1", "--reporter=json"]);
const BOOLS = ["baselineReady", "baselinePositiveSameAction", "faultRequestsFailed", "faultControlsDisabled",
  "faultWindowComplete", "sameOwnedFaultRemoved", "recoveryFreshRemount", "recoveryPositiveResponses",
  "recoveryControlsReadyEnabled", "recoveryWindowComplete"];
const COUNTS = ["faultTitleMatches", "faultTaxMatches", "operations", "inputGaps"];
const KEYS = ["schema", "diagnostic", "evidenceClass", "acceptance", ...BOOLS, ...COUNTS, "saturated", "cleanup", "baselineDetail", "baselineObservation"].sort();
const BASELINE_KEYS = ["gate", "title", "tax", "unsupported", "actionCardinality", "unrouteSucceeded", "drainSettled", "pendingAfterDrain"];
const SLOT_KEYS = ["classified", "responseSeen", "http200", "finished", "failed", "pending", "unknown"];
const UNSUPPORTED_KEYS = ["body", "media", "multipart", "text", "actionId", "check", "parse"];
const unavailable = () => ({ report: "unavailable", nativeCase: "unknown", witnessStatus: "unavailable", witness: null, diagnosticQualified: false });
const exact = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).sort().join(",") === [...keys].sort().join(",");
const fixed = (value, allowed) => allowed.includes(value) ? value : "unknown";

const OBS_WINDOWS = ["beforeCommit", "afterMatchedCommit", "invalidOrClosing"];
const OBS_KINDS = ["targetTitle", "targetTax", "other", "unsupported", "outside"];
const OBS_KEYS = ["schema", "scope", "budgetPolicy", "listenerState", "reloadStarted", "captureEnd", "reloadProof", "matrix", "candidateStarts", "candidatePending", "candidateOverflow", "outsideCounts", "outsideOverflow", "inputOrClassifierError", "predicateDisagreement", "uncachedResponse", "uncachedFailure", "uncachedOverflow", "drain", "pendingAfterDrain", "candidateObservationComplete"];
export function projectBaselineObservation(value) {
  const integer = (item, max) => Number.isSafeInteger(item) && item >= 0 && item <= max;
  const flags = ["reloadStarted", "candidateOverflow", "outsideOverflow", "inputOrClassifierError", "predicateDisagreement", "uncachedOverflow", "candidateObservationComplete"];
  if (!exact(value, OBS_KEYS) || value.schema !== 1 || value.scope !== "pinned-target-baseline-reload"
    || value.budgetPolicy !== "frozen-outside-screen-v1-c32-o32" || !flags.every(key => typeof value[key] === "boolean")
    || !["not-attached", "attached", "partial"].includes(value.listenerState)
    || !["not-ended", "baseline-bound", "primary-failure", "early-cleanup"].includes(value.captureEnd)
    || !["not-attempted", "settled", "timeout"].includes(value.drain)
    || !["candidateStarts", "candidatePending", "uncachedResponse", "uncachedFailure"].every(key => integer(value[key], 32))
    || !integer(value.pendingAfterDrain, 33) || !exact(value.matrix, OBS_WINDOWS) || !exact(value.outsideCounts, OBS_WINDOWS)
    || !OBS_WINDOWS.every(window => exact(value.matrix[window], OBS_KINDS) && OBS_KINDS.every(kind => integer(value.matrix[window][kind], 32)) && integer(value.outsideCounts[window], 32))) return null;
  const proof = value.reloadProof;
  if (!exact(proof, ["navigation", "responseIdentity", "httpStatus", "terminal", "commit"])
    || !["unobserved", "unique", "invalid"].includes(proof.navigation)
    || !["unobserved", "matched", "mismatch"].includes(proof.responseIdentity)
    || !["unobserved", "http200", "other"].includes(proof.httpStatus)
    || !["unobserved", "pending", "finished", "returned-error", "rejected", "timeout"].includes(proof.terminal)
    || !["unobserved", "unique-matched", "invalid"].includes(proof.commit)) return null;
  const matrixTotal = OBS_WINDOWS.reduce((sum, window) => sum + OBS_KINDS.reduce((n, kind) => n + value.matrix[window][kind], 0), 0);
  const outsideTotal = OBS_WINDOWS.reduce((sum, window) => sum + value.outsideCounts[window], 0);
  const disagreed = OBS_WINDOWS.reduce((sum, window) => sum + value.matrix[window].outside, 0);
  if (matrixTotal > value.candidateStarts || outsideTotal > 32 || value.candidatePending > value.candidateStarts
    || value.pendingAfterDrain < value.candidatePending || value.pendingAfterDrain > value.candidatePending + (["pending", "timeout"].includes(proof.terminal) ? 1 : 0)
    || (!value.inputOrClassifierError && !value.predicateDisagreement && value.candidatePending === 0 && matrixTotal !== value.candidateStarts)
    || (disagreed > 0) !== value.predicateDisagreement
    || (value.candidateOverflow && value.candidateStarts !== 32)
    || (value.outsideOverflow && outsideTotal !== 32)
    || (value.uncachedOverflow && value.uncachedResponse !== 32 && value.uncachedFailure !== 32)
    || (value.reloadStarted && value.listenerState !== "attached")
    || (value.captureEnd === "not-ended" && value.drain !== "not-attempted")
    || (value.drain === "settled" && (value.pendingAfterDrain !== 0 || value.candidatePending !== 0 || ["pending", "timeout"].includes(proof.terminal)))
    || (value.listenerState !== "attached" && (value.candidateStarts !== 0 || outsideTotal !== 0 || value.uncachedResponse !== 0 || value.uncachedFailure !== 0))) return null;
  const complete = value.listenerState === "attached" && value.reloadStarted && value.captureEnd !== "not-ended"
    && proof.navigation === "unique" && proof.responseIdentity === "matched" && proof.httpStatus === "http200"
    && proof.terminal === "finished" && proof.commit === "unique-matched" && value.drain === "settled"
    && value.candidatePending === 0 && value.pendingAfterDrain === 0 && !value.candidateOverflow && !value.inputOrClassifierError
    && !value.predicateDisagreement && !value.uncachedOverflow && value.uncachedResponse === 0 && value.uncachedFailure === 0;
  if (value.candidateObservationComplete !== complete) return null;
  return JSON.parse(JSON.stringify(value));
}
function observationOwnedSettled(value) {
  return value !== null && value.drain === "settled" && value.pendingAfterDrain === 0 && value.candidatePending === 0;
}
export function serializeClosedReport(report) {
  const serialized = JSON.stringify(report) + "\n";
  if (Buffer.byteLength(serialized, "utf8") > 16_384) throw Error("P6_CLOSED_REPORT_CAP");
  return serialized;
}

export function projectBaselineDetail(value) {
  const count = (item, cap) => Number.isSafeInteger(item) && item >= 0 && item <= cap;
  if (!exact(value, BASELINE_KEYS)
    || !["before-controls", "positive-response", "same-action", "bound"].includes(value.gate)
    || !["none", "one", "many"].includes(value.actionCardinality)
    || !["unrouteSucceeded", "drainSettled"].every(key => typeof value[key] === "boolean")
    || !count(value.pendingAfterDrain, 65)
    || !["title", "tax"].every(slot => exact(value[slot], SLOT_KEYS) && SLOT_KEYS.every(key => count(value[slot][key], 32)))
    || !exact(value.unsupported, UNSUPPORTED_KEYS) || !UNSUPPORTED_KEYS.every(key => count(value.unsupported[key], 32))) return null;
  // These finite observations explain the baseline boundary; they grant no qualification.
  return { gate: value.gate,
    title: Object.fromEntries(SLOT_KEYS.map(key => [key, value.title[key]])),
    tax: Object.fromEntries(SLOT_KEYS.map(key => [key, value.tax[key]])),
    unsupported: Object.fromEntries(UNSUPPORTED_KEYS.map(key => [key, value.unsupported[key]])),
    actionCardinality: value.actionCardinality, unrouteSucceeded: value.unrouteSucceeded,
    drainSettled: value.drainSettled, pendingAfterDrain: value.pendingAfterDrain };
}
export function projectWitness(value) {
  if (!exact(value, KEYS) || value.schema !== 3 || value.diagnostic !== TITLE
    || value.evidenceClass !== "diagnostic-only" || value.acceptance !== 0
    || !BOOLS.every(key => typeof value[key] === "boolean")
    || !COUNTS.every(key => Number.isSafeInteger(value[key]) && value[key] >= 0 && value[key] <= 65)
    || value.faultTitleMatches > 32 || value.faultTaxMatches > 32
    || typeof value.saturated !== "boolean" || !["settled", "unknown"].includes(value.cleanup)) return null;
  const baselineDetail = projectBaselineDetail(value.baselineDetail);
  if (!baselineDetail) return null;
  const baselineObservation = projectBaselineObservation(value.baselineObservation);
  if (!baselineObservation) return null;
  // Copy only the closed schema. A valid partial witness remains evidence, never success.
  return Object.fromEntries(KEYS.map(key => [key, key === "baselineDetail" ? baselineDetail : key === "baselineObservation" ? baselineObservation : value[key]]));
}
export function witnessQualified(value) {
  return value !== null && BOOLS.every(key => value[key] === true)
    && value.faultTitleMatches >= 1 && value.faultTaxMatches >= 1
    && value.operations === 0 && value.inputGaps === 0 && value.saturated === false && value.cleanup === "settled";
}
function readWitness(attachments) {
  if (!Array.isArray(attachments) || attachments.length > 16) return null;
  const selected = attachments.filter(item => item?.name === "p6-auth-readiness-closed.json");
  if (selected.length !== 1) return null;
  const item = selected[0];
  if (!exact(item, ["name", "contentType", "body"]) || item.name !== "p6-auth-readiness-closed.json"
    || item.contentType !== "application/json" || typeof item.body !== "string"
    || item.body.length === 0 || item.body.length > 8192 || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.body)) return null;
  const bytes = Buffer.from(item.body, "base64");
  try {
    if (bytes.length > 4096 || bytes.toString("base64") !== item.body) return null;
    return projectWitness(JSON.parse(bytes.toString("utf8")));
  } catch { return null; } finally { bytes.fill(0); }
}
export function projectNative(report) {
  try {
    let traversed = 0, selected;
    const files = [FILE, "calculations/calculation-mutation-safety.e2e.spec.ts", "calculation-mutation-safety.e2e.spec.ts"];
    function visit(suite, depth) {
      if (++traversed > 32 || depth > 10 || !suite || !Array.isArray(suite.specs)
        || (suite.suites !== undefined && !Array.isArray(suite.suites))) throw Error("shape");
      for (const spec of suite.specs) {
        if (selected || spec.title !== TITLE || !files.includes(spec.file)
          || !Array.isArray(spec.tests) || spec.tests.length !== 1) throw Error("selection");
        selected = spec.tests[0];
      }
      for (const child of suite.suites ?? []) visit(child, depth + 1);
    }
    if (!report || !Array.isArray(report.suites) || !Array.isArray(report.errors) || report.errors.length) return unavailable();
    for (const suite of report.suites) visit(suite, 0);
    if (!selected || selected.projectName !== "chromium" || selected.expectedStatus !== "passed"
      || !["expected", "unexpected", "skipped"].includes(selected.status)
      || !Array.isArray(selected.results) || selected.results.length !== 1) return unavailable();
    const run = selected.results[0];
    const nativeCase = fixed(run.status, ["passed", "failed", "timedOut", "skipped", "interrupted"]);
    if (run.retry !== 0 || nativeCase === "unknown" || !Array.isArray(run.errors)
      || (nativeCase === "passed" && (run.errors.length || selected.status !== "expected"))
      || (["failed", "timedOut", "interrupted"].includes(nativeCase) && selected.status !== "unexpected")
      || (nativeCase === "skipped" && selected.status !== "skipped")) return unavailable();
    const witness = readWitness(run.attachments);
    return { report: "available", nativeCase, witnessStatus: witness ? "available" : "unavailable", witness,
      diagnosticQualified: nativeCase === "passed" && run.attachments?.length === 1 && witnessQualified(witness) && observationOwnedSettled(witness.baselineObservation) };
  } catch { return unavailable(); }
}
export function projectLifecycle(receipt, exitCode, launches) {
  return {
    runnerExit: fixed(exitCode, [0, 1]), launches,
    keyOutcome: fixed(receipt?.keyOutcome, ["not-attempted", "rollback-confirmed", "deleted-confirmed", "unverified"]),
    keyDeleted: receipt?.keyDeleted === true, dbClosed: receipt?.dbClosed === true,
    custodyRetained: receipt?.custody !== null,
    nativeExit: Array.isArray(receipt?.childExitCodes) && receipt.childExitCodes.length === 1
      ? fixed(receipt.childExitCodes[0], [0, 1]) : "unknown",
    failureCount: Array.isArray(receipt?.failures) ? Math.min(receipt.failures.length, 65) : "unknown",
    physicalShutdown: "unknown", authAbsence: "unknown",
  };
}
export function qualified(native, lifecycle) {
  return native.diagnosticQualified === true && lifecycle.runnerExit === 0 && lifecycle.launches === 1
    && lifecycle.nativeExit === 0 && lifecycle.keyDeleted === true && lifecycle.keyOutcome === "deleted-confirmed"
    && lifecycle.dbClosed === true && lifecycle.custodyRetained === false && lifecycle.failureCount === 0;
}
async function readNative(path) {
  try {
    const expected = await lstat(path);
    if (!expected.isFile() || expected.size < 1 || expected.size > 16 * 1024 * 1024) return undefined;
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    let bytes;
    try {
      const actual = await handle.stat();
      if (!actual.isFile() || actual.ino !== expected.ino || actual.dev !== expected.dev || actual.size !== expected.size) return undefined;
      bytes = Buffer.alloc(actual.size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) break;
        offset += bytesRead;
      }
      return offset === expected.size ? JSON.parse(bytes.subarray(0, offset).toString("utf8")) : undefined;
    } finally { bytes?.fill(0); await handle.close(); }
  } catch { return undefined; }
}
export function acceptHosted(env, platform = process.platform) {
  if (platform !== "linux" || env.GITHUB_ACTIONS !== "true" || env.CI !== "true"
    || env.RUNNER_ENVIRONMENT !== "github-hosted" || env.GITHUB_EVENT_NAME !== "push"
    || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "p6-auth-readiness"
    || !/^[0-9]+$/.test(env.GITHUB_RUN_ID ?? "") || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "")
    || !isAbsolute(env.RUNNER_TEMP ?? "") || env.CALENDAR_FEED_CI_BROWSER_SUITE !== undefined
    || env.CALENDAR_FEED_CI_FOCUSED_EXPECTED_SHA !== undefined || env.CALENDAR_FEED_CI_FOCUSED_CHECKPOINT !== undefined
    || env.CALENDAR_FEED_CI_DISPOSABLE_STACK !== env.GITHUB_RUN_ID + ":1:p6-auth-readiness") throw Error("admission-refused");
}
export function configSource(cwd, folder) {
  return `import base from ${JSON.stringify(join(cwd, "playwright.config.ts"))};\n`
    + `export default { ...base, reporter:"json", testDir:${JSON.stringify(join(cwd, "tests/e2e"))}, preserveOutput:"never", outputDir:${JSON.stringify(join(folder, "output"))},\n`
    + `globalSetup:base.globalSetup.map(p=>${JSON.stringify(cwd)}+"/"+p), globalTeardown:${JSON.stringify(cwd)}+"/"+base.globalTeardown,\n`
    + `webServer:{...base.webServer,cwd:${JSON.stringify(cwd)}}, use:{...base.use,trace:"off",video:"off",screenshot:"off"} };\n`;
}
async function main() {
  const env = { ...process.env };
  acceptHosted(env);
  for (const key of ["DEBUG", "PWDEBUG", "PLAYWRIGHT_JSON_OUTPUT_NAME", "PLAYWRIGHT_JSON_OUTPUT_DIR", "PLAYWRIGHT_JSON_OUTPUT_FILE"]) delete env[key];
  const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS } = await import("../ci/with-calendar-feed-runtime.mjs");
  const cwd = process.cwd(), folder = await mkdtemp(join(env.RUNNER_TEMP, "p6-auth-private-"));
  let native = unavailable(), lifecycle = projectLifecycle(undefined, undefined, 0), ephemeralRemoved = false;
  try {
    const config = join(folder, "p6.config.ts"), nativePath = join(folder, "native.json");
    await writeFile(config, configSource(cwd, folder), { flag: "wx", mode: 0o600 });
    env.PLAYWRIGHT_JSON_OUTPUT_NAME = nativePath;
    let launches = 0;
    const result = await runCalendarFeedRuntime({ mode: "browser", env, cwd }, {
      launch(command, args, childEnv, observe) {
        assert.equal(++launches, 1); assert.equal(command, "pnpm"); assert.deepEqual(args, BROWSER_ARGS);
        return launchOwned(command, [...SELECTED_ARGS, "--config", config], childEnv, cwd, observe);
      },
    });
    native = projectNative(await readNative(nativePath));
    lifecycle = projectLifecycle(result.receipt, result.exitCode, launches);
  } catch { /* Fixed unavailable projection; original native success is never invented. */ }
  finally {
    // This exact freshly-created private directory contains ephemeral reports only.
    // Owned runtime teardown has returned; no resource/profile/data deletion occurs.
    try { await rm(folder, { recursive: true, force: false }); ephemeralRemoved = true; } catch { /* Non-success below. */ }
  }
  const diagnosticQualified = qualified(native, lifecycle) && ephemeralRemoved;
  await writeFile(join(env.RUNNER_TEMP, "p6-auth-readiness-closed.json"), serializeClosedReport({ schema: 1,
    head: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, attempt: 1, native, lifecycle, ephemeralRemoved,
    diagnosticQualified, evidenceClass: "diagnostic-only", acceptance: 0 }), { flag: "wx", mode: 0o600 });
  if (!diagnosticQualified) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error("p6-auth-readiness-control-unavailable"); process.exitCode = 1; });
}
