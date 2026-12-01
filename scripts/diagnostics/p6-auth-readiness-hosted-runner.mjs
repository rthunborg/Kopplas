/** One creation-push diagnostic only. Local import exposes pure projection, never launches. */
import assert from "node:assert/strict";
import { constants } from "node:fs";
import { lstat, open, writeFile, mkdtemp, rm } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TITLE = "P6-UNRESOLVED-SCOPE-DIAG-001";
export const FILE = "tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts";
export const REF = "refs/heads/codex/diagnostic-35-8-p6-auth-readiness-r4-20261201";
export const SELECTED_ARGS = Object.freeze(["exec", "playwright", "test", FILE,
  "--project=chromium", "--grep", TITLE, "--retries=0", "--workers=1", "--reporter=json"]);
const BOOLS = ["baselineReady", "baselinePositiveSameAction", "faultRequestsFailed", "faultControlsDisabled",
  "faultWindowComplete", "sameOwnedFaultRemoved", "recoveryFreshRemount", "recoveryPositiveResponses",
  "recoveryControlsReadyEnabled", "recoveryWindowComplete"];
const COUNTS = ["faultTitleMatches", "faultTaxMatches", "operations", "inputGaps"];
const KEYS = ["schema", "diagnostic", "evidenceClass", "acceptance", ...BOOLS, ...COUNTS, "saturated", "cleanup", "baselineDetail"].sort();
const BASELINE_KEYS = ["gate", "title", "tax", "unsupported", "actionCardinality", "unrouteSucceeded", "drainSettled", "pendingAfterDrain"];
const SLOT_KEYS = ["classified", "responseSeen", "http200", "finished", "failed", "pending", "unknown"];
const UNSUPPORTED_KEYS = ["body", "media", "multipart", "text", "actionId", "check", "parse"];
const unavailable = () => ({ report: "unavailable", nativeCase: "unknown", witnessStatus: "unavailable", witness: null, diagnosticQualified: false });
const exact = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).sort().join(",") === [...keys].sort().join(",");
const fixed = (value, allowed) => allowed.includes(value) ? value : "unknown";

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
  if (!exact(value, KEYS) || value.schema !== 2 || value.diagnostic !== TITLE
    || value.evidenceClass !== "diagnostic-only" || value.acceptance !== 0
    || !BOOLS.every(key => typeof value[key] === "boolean")
    || !COUNTS.every(key => Number.isSafeInteger(value[key]) && value[key] >= 0 && value[key] <= 65)
    || value.faultTitleMatches > 32 || value.faultTaxMatches > 32
    || typeof value.saturated !== "boolean" || !["settled", "unknown"].includes(value.cleanup)) return null;
  const baselineDetail = projectBaselineDetail(value.baselineDetail);
  if (!baselineDetail) return null;
  // Copy only the closed schema. A valid partial witness remains evidence, never success.
  return Object.fromEntries(KEYS.map(key => [key, key === "baselineDetail" ? baselineDetail : value[key]]));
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
      diagnosticQualified: nativeCase === "passed" && run.attachments?.length === 1 && witnessQualified(witness) };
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
  await writeFile(join(env.RUNNER_TEMP, "p6-auth-readiness-closed.json"), JSON.stringify({ schema: 1,
    head: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, attempt: 1, native, lifecycle, ephemeralRemoved,
    diagnosticQualified, evidenceClass: "diagnostic-only", acceptance: 0 }) + "\n", { flag: "wx", mode: 0o600 });
  if (!diagnosticQualified) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error("p6-auth-readiness-control-unavailable"); process.exitCode = 1; });
}
