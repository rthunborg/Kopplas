import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { closeSync, constants, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
export const APP_HEAD = "141523d6ff0675fc6b965e51e4977b2cb0488f38";
export const APP_TREE = "500cbb7af027b800c8d0e7dfcc7b97439f19ea66";
export const REF = "refs/heads/codex/diagnostic-era-operator-render-141523d-20261204";
export const DESCRIBE = "ADR-B010 requested retry rendered affordances";
export const TITLES = Object.freeze([1, 3].map(n => `requested unexpired attempt ${n} retains guarded affordance without sending`));
const TARGET = "tests/e2e/auth/operator-console.atdd.e2e.spec.ts";
const SELF = "scripts/ci/era-operator-render-closed.mjs";
const IMAGE_CAP = 2 * 1024 * 1024, TOTAL_CAP = 6 * 1024 * 1024;
const sha = b => createHash("sha256").update(b).digest("hex");
const need = (condition, code) => { if (!condition) throw new Error(code); };
export function assertContext(env = process.env, platform = process.platform) {
  need(platform === "linux" && env.CI === "true" && env.GITHUB_ACTIONS === "true" && env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "rthunborg/Kopplas" && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === REF && env.GITHUB_RUN_ATTEMPT === "1" && env.GITHUB_JOB === "operator_frames" && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") && env.GITHUB_SHA !== APP_HEAD && /^\d+$/.test(env.GITHUB_RUN_ID ?? ""), "EXACT_OPERATOR_CONTEXT_REQUIRED");
  need(["DEBUG", "PWDEBUG", "PW_TEST_CONNECT_HEADERS", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "VERCEL", "VERCEL_ENV"].every(k => !env[k]) && env.NODE_TLS_REJECT_UNAUTHORIZED !== "0", "OPERATOR_PRIVACY_OVERRIDE_REFUSED");
  need([["SUPABASE_TEST_URL", "http://127.0.0.1:54321"], ["NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321"], ["SUPABASE_TEST_DB_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres"]].every(([key, value]) => !env[key] || env[key] === value) && ["SUPABASE_TEST_ANON_KEY", "SUPABASE_TEST_SERVICE_ROLE_KEY", "SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD"].every(key => !env[key]), "LOCAL_DEFAULT_TEST_CREDENTIALS_AND_ENDPOINTS_REQUIRED");
  need(env.PW_TEST_CONNECT_WS_ENDPOINT === undefined || env.PW_TEST_CONNECT_WS_ENDPOINT === "ws://127.0.0.1:33171/", "FIXED_BROWSER_ENDPOINT_REQUIRED");
  need(isAbsolute(env.GITHUB_WORKSPACE ?? "") && isAbsolute(env.RUNNER_TEMP ?? ""), "HOSTED_ROOTS_REQUIRED");
}
function locations() { return { app: join(process.env.GITHUB_WORKSPACE, "app"), tooling: join(process.env.GITHUB_WORKSPACE, "tooling"), out: join(process.env.RUNNER_TEMP, "era-operator-render-141523d") }; }
const git = (cwd, args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", timeout: 15_000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" }, stdio: ["ignore", "pipe", "pipe"] });
function sourceBinding() {
  assertContext(); need(process.features.require_module === true, "NODE_SYNC_POLICY_GUARD_REQUIRED"); const { app, tooling } = locations();
  need(realpathSync(fileURLToPath(import.meta.url)) === realpathSync(join(tooling, SELF)), "OUTSIDE_APP_TOOLING_IDENTITY_REQUIRED");
  need(git(app, ["rev-parse", "HEAD"]).trim() === APP_HEAD && git(app, ["rev-parse", "HEAD^{tree}"]).trim() === APP_TREE && git(tooling, ["rev-parse", "HEAD"]).trim() === process.env.GITHUB_SHA, "DISTINCT_APP_AND_EVENT_HEAD_REQUIRED");
  need(git(app, ["status", "--porcelain", "--untracked-files=no"]) === "", "CLEAN_PINNED_APP_REQUIRED");
  return { appHead: APP_HEAD, appTree: APP_TREE, carrierHead: process.env.GITHUB_SHA, carrierRef: REF, helperSHA256: sha(readFileSync(fileURLToPath(import.meta.url))), appIndexEntriesSHA256: sha(Buffer.from(git(app, ["ls-files", "--stage", "-z"]))), runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "operator_frames" };
}
function save(name, value) { const fd = openSync(join(locations().out, name), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600); try { writeFileSync(fd, JSON.stringify(value)); fsyncSync(fd); } finally { closeSync(fd); } }
function preflight() {
  const source = sourceBinding(), event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  need(event.created === true && event.deleted === false && event.forced === false && event.after === source.carrierHead, "FIRST_CREATED_OPERATOR_BRANCH_ONLY");
  mkdirSync(locations().out, { mode: 0o700 }); save("source-intent.json", { source, once: true, selectedTests: 2, noMutationInteraction: true });
}
function boundIntent() { const current = sourceBinding(), intent = JSON.parse(readFileSync(join(locations().out, "source-intent.json"), "utf8")); need(JSON.stringify(current) === JSON.stringify(intent.source), "OPERATOR_SOURCE_INTENT_MISMATCH"); return current; }
/** Reuse current app inspectPng for CRC/pixels; prohibit textual/private PNG metadata. */
export function projectResult(test, result, inspectPng, app) {
  const index = TITLES.indexOf(test.title); need(index !== -1 && test.expectedStatus === "passed" && test.parent.project()?.name === "chromium" && test.titlePath().includes(DESCRIBE) && resolve(test.location.file) === resolve(app, TARGET), "OPERATOR_SELECTED_IDENTITY");
  need(result.retry === 0 && ["passed", "failed", "timedOut", "skipped", "interrupted"].includes(result.status) && Number.isSafeInteger(result.duration) && result.duration >= 0 && result.duration <= 120_000 && Array.isArray(result.errors) && result.errors.length <= 20, "OPERATOR_NATIVE_SHAPE");
  const attempt = index === 0 ? 1 : 3, frames = [], seen = new Set(); need(Array.isArray(result.attachments) && result.attachments.length <= 2, "OPERATOR_ATTACHMENT_COUNT");
  for (const a of result.attachments) {
    const view = ["desktop", "phone"].find(v => a.name === `era-requested-attempt${attempt}-${v}`);
    need(view && !seen.has(view) && a.path === undefined && a.contentType === "image/png" && Buffer.isBuffer(a.body) && a.body.length > 60 && a.body.length <= IMAGE_CAP, "OPERATOR_CLOSED_ATTACHMENT"); seen.add(view);
    let at = 8, chunks = 0;
    while (at < a.body.length) { need(++chunks <= 256 && at + 12 <= a.body.length, "OPERATOR_PNG_CHUNK_CAP"); const n = a.body.readUInt32BE(at), type = a.body.toString("ascii", at + 4, at + 8); need(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "sRGB", "gAMA", "cHRM", "pHYs"].includes(type) && n <= a.body.length - at - 12, "OPERATOR_PNG_METADATA"); at += n + 12; }
    need(at === a.body.length, "OPERATOR_PNG_END");
    const dims = inspectPng(a.body), wanted = view === "desktop" ? [1440, 900] : [360, 640]; need(dims.width === wanted[0] && dims.height === wanted[1] && [2, 6].includes(a.body[25]), "OPERATOR_VIEWPORT_OR_FORMAT");
    frames.push({ id: a.name, viewport: { width: dims.width, height: dims.height }, mediaType: "image/png", bytes: a.body.length, sha256: sha(a.body), body: a.body.toString("base64") });
  }
  if (result.status === "passed") need(frames.length === 2 && result.errors.length === 0, "OPERATOR_PASS_INCOMPLETE");
  return { attempt, status: result.status, retry: 0, durationMs: result.duration, nativeErrorCount: result.errors.length, frames };
}
export default class OperatorClosedReporter {
  constructor() { assertContext(); this.records = []; this.invalid = false; this.globalErrors = 0; this.outputSeen = false; this.totalBytes = 0; this.source = null; }
  printsToStdio() { return false; }
  onError() { this.globalErrors = Math.min(20, this.globalErrors + 1); }
  onStdOut() { this.outputSeen = true; }
  onStdErr() { this.outputSeen = true; }
  onBegin(_config, suite) {
    this.source = boundIntent(); const { app } = locations();
    const tests = suite.allTests(); need(tests.length === 2 && new Set(tests.map(t => t.title)).size === 2 && tests.every(t => TITLES.includes(t.title)), "EXACT_TWO_OPERATOR_TESTS_REQUIRED");
    this.inspectPng = createRequire(join(app, "package.json"))(join(app, "scripts/quality/frontend-gate.mjs")).inspectPng;
    need(typeof this.inspectPng === "function", "APP_PNG_VALIDATOR_REQUIRED");
  }
  onTestEnd(test, result) {
    try { const row = projectResult(test, result, this.inspectPng, locations().app); need(!this.records.some(r => r.attempt === row.attempt), "OPERATOR_DUPLICATE_NATIVE_RESULT"); this.records.push(row); this.totalBytes += row.frames.reduce((n, f) => n + f.bytes, 0); } catch { this.invalid = true; }
  }
  async onEnd(result) {
    let binding = false; try { const now = boundIntent(); binding = this.source !== null && JSON.stringify(now) === JSON.stringify(this.source); } catch { /* No raw fallback. */ }
    const passed = binding && !this.invalid && !this.globalErrors && !this.outputSeen && result.status === "passed" && this.records.length === 2 && this.totalBytes <= TOTAL_CAP && this.records.every(r => r.status === "passed" && r.nativeErrorCount === 0 && r.frames.length === 2);
    // Partial/failed evidence carries fixed native facts, no partial image package.
    const cases = this.records.map(r => ({ ...r, frames: passed ? r.frames : [] }));
    let buildIdSHA256 = null; try { const b = readFileSync(join(locations().app, ".next/BUILD_ID")); if (b.length > 0 && b.length <= 256) buildIdSHA256 = sha(b); } catch { /* Unknown, never invented. */ }
    const success = passed && buildIdSHA256 !== null;
    save("operator-native.json", { schemaVersion: 1, kind: "ERA_OPERATOR_EXACT_HEAD_CLOSED_NATIVE", source: this.source, status: success ? "passed" : "failed", buildIdSHA256, server: "next start", synthetic: true, originalPNGs: success ? 4 : 0, cases: success ? cases : cases.map(r => ({...r,frames:[]})), globalErrorCount: this.globalErrors, unexpectedTestOutput: this.outputSeen, sourceBindingVerified: binding, rawErrorsStepsMailOrTraceRetained: false, requestedFixtureCleanup: success ? "NATIVE_CASE_ASSERTIONS_COMPLETED" : "UNVERIFIED", globalFixtureCleanup: "BEST_EFFORT_NOT_EXTERNALLY_VERIFIED", physicalAuthAbsence: "UNKNOWN", visualOrReleaseAcceptance: false });
    return { status: success ? "passed" : "failed" };
  }
}
async function run() {
  const source = boundIntent(), { app } = locations(); need(process.env.PW_TEST_CONNECT_WS_ENDPOINT === "ws://127.0.0.1:33171/", "PINNED_BROWSER_SERVICE_REQUIRED");
  save("run-intent.json", { source, selectedTests: 2, oneAttempt: true });
  const { launchOwned } = await import(pathToFileURL(join(app, "scripts/ci/with-calendar-feed-runtime.mjs")).href);
  const args = [join(app, "node_modules/@playwright/test/cli.js"), "test", TARGET, "--config", "playwright.config.ts", "--grep", `${DESCRIBE} requested unexpired attempt (1|3) retains guarded affordance without sending$`, "--workers", "1", "--retries", "0", "--trace", "off", "--global-timeout", "900000", "--reporter", fileURLToPath(import.meta.url)];
  let handle, stopPromise, outputLimit = false, outputBytes = 0, timedOut = false, native = null, stopped = null, timer;
  const stop = () => stopPromise ??= handle.stop();
  const observe = line => { outputBytes = Math.min(1024 * 1024 + 1, outputBytes + Buffer.byteLength(line)); if (outputBytes > 1024 * 1024) { outputLimit = true; if (handle) void stop().catch(() => {}); } };
  try { handle = launchOwned(process.execPath, args, { ...process.env }, app, observe); native = await Promise.race([handle.done, new Promise((_done, reject) => { timer = setTimeout(() => { timedOut = true; reject(new Error("OPERATOR_RUN_DEADLINE")); }, 915_000); })]); }
  catch { /* Native/supervisor failure is recorded without raw error content. */ }
  finally { clearTimeout(timer); if (handle) try { stopped = await stop(); } catch { /* Cleanup unverified. */ } }
  let clean = false; try { clean = JSON.stringify(boundIntent()) === JSON.stringify(source); } catch { /* Unknown stays failed. */ }
  const settled = stopped !== null && stopped.forced === false && stopped.signal === null;
  save("operator-runtime.json", { schemaVersion: 1, kind: "ERA_OPERATOR_EXACT_HEAD_OWNED_RUNTIME", source, nativeExit: Number.isInteger(native?.code) ? native.code : null, nativeCloseObserved: native?.event === "CLOSE", nativeSignal: native?.signal ? "PRESENT" : null, ownedLaunch: handle?.launchState() ?? "UNAVAILABLE", ownedGroupSettled: settled, forcedCleanup: stopped?.forced ?? null, deadline: timedOut, outputLimit, outputBytesCapped: outputBytes, rawOutputRetained: false, applicationHeadUnchanged: clean, globalFixtureAndPhysicalAuthAbsence: "UNKNOWN", acceptance: false });
  need(native?.event === "CLOSE" && native.code === 0 && !native.signal && settled && !timedOut && !outputLimit && clean, "OPERATOR_NATIVE_OR_SETTLEMENT_FAILED");
  const report = JSON.parse(readFileSync(join(locations().out, "operator-native.json"), "utf8")); need(report.status === "passed" && report.originalPNGs === 4 && report.source.appHead === APP_HEAD && report.source.carrierHead === process.env.GITHUB_SHA, "OPERATOR_CLOSED_RESULT_FAILED");
}
async function main(mode) { assertContext(); if (mode === "preflight") preflight(); else if (mode === "run") await run(); else throw new Error("EXACT_OPERATOR_MODE_REQUIRED"); }
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2]).catch(() => { console.error("ERA_OPERATOR_CAPTURE_REFUSED_OR_INCOMPLETE"); process.exitCode = 1; });
