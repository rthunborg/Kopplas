import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { constants, closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { inspectPng } from "../../scripts/quality/frontend-gate.mjs";
export const APP = "http://127.0.0.1:3301";
export const HEAD = "aa308c8c28ae11e2e2943f4c7287c89fcc4b657c";
export const TREE = "95a5d4ef30511eaedfed6c90ceab3b254af891d7";
export const ROLES = Object.freeze(["login-unavailable", "complete-unavailable", "complete-generic"]);
export const IDS = Object.freeze(["desktop", "mobile"].flatMap(p => ROLES.map(r => `${p}-${r}`)));
export const MEMBERS = Object.freeze(IDS.flatMap(id => [`${id}.png`, `${id}.json`]));
export const need = value => { if (!value) throw new Error("ENTRY_NOTICE_CAPTURE_REFUSED"); };
export const sha = body => createHash("sha256").update(body).digest("hex");
const keys = (value, names) => value && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k));
const physical = path => { const s = lstatSync(path); need(s.isDirectory() && !s.isSymbolicLink() && realpathSync(path) === path); return s; };
function fixed(path, cap) {
  const s = lstatSync(path); need(s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && s.size > 0 && s.size <= cap && realpathSync(path) === path);
  const raw = readFileSync(path), after = lstatSync(path);
  need(raw.length === s.size && s.dev === after.dev && s.ino === after.ino && s.size === after.size && s.mtimeMs === after.mtimeMs);
  return raw;
}
export function coordinates(env) {
  need(/^\d+$/.test(env.GITHUB_RUN_ID ?? "") && env.GITHUB_RUN_ATTEMPT === "1" && env.GITHUB_JOB === "entry-ui-feedback"
    && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") && typeof env.RUNNER_TEMP === "string" && resolve(env.RUNNER_TEMP) === env.RUNNER_TEMP);
  const parent = join(env.RUNNER_TEMP, `entry-notice-${env.GITHUB_RUN_ID}-1-entry-ui-feedback`);
  return { parent, output: join(parent, "captures"), scratch: join(parent, "playwright-scratch"), testOutput: join(parent, "playwright-scratch", "test-output"), ownerPath: join(parent, "owner.json") };
}
export function ownedOutput(env, requested, create = false) {
  const c = coordinates(env); need(requested === c.output);
  for (let p = c.parent;; p = dirname(p)) { physical(p); if (p === dirname(p)) break; }
  const raw = fixed(c.ownerPath, 4096), owner = JSON.parse(raw.toString("utf8"));
  need(keys(owner, ["schemaVersion", "kind", "runId", "attempt", "job", "toolingHead", "appHead", "appTree", "browserReceiptSHA256"])
    && owner.schemaVersion === 1 && owner.kind === "ENTRY_NOTICE_OUTPUT_OWNER" && owner.runId === env.GITHUB_RUN_ID
    && owner.attempt === 1 && owner.job === env.GITHUB_JOB && owner.toolingHead === env.GITHUB_SHA
    && owner.appHead === HEAD && owner.appTree === TREE && owner.browserReceiptSHA256 === env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256
    && sha(raw) === env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256 && JSON.stringify(owner) === raw.toString("utf8"));
  if (create) { try { mkdirSync(c.output, { mode: 0o700 }); } catch (e) { if (e.code !== "EEXIST") throw e; } }
  physical(c.output);
  const names = readdirSync(c.output); need(names.length <= 12 && names.every(n => MEMBERS.includes(n)));
  for (const n of names) { const s = lstatSync(join(c.output, n)); need(s.isFile() && !s.isSymbolicLink() && s.nlink === 1); }
  return c;
}
export function ownedScratch(env, requested) {
  const c = coordinates(env); need(requested === c.testOutput && c.scratch !== c.output);
  ownedOutput(env, c.output, false);
  physical(c.scratch);
  if (readdirSync(c.scratch).includes("test-output")) physical(c.testOutput);
  return c;
}
export function writeFrame(env, requested, id, png, metadata) {
  need(IDS.includes(id) && Buffer.isBuffer(png) && png.length > 0 && png.length <= 8388608);
  const body = Buffer.from(JSON.stringify(metadata)); need(body.length <= 4096);
  for (const [name, raw] of [[`${id}.png`, png], [`${id}.json`, body]]) {
    const c = ownedOutput(env, requested, true); need(MEMBERS.includes(name));
    const fd = openSync(join(c.output, name), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try { writeFileSync(fd, raw); fsyncSync(fd); } finally { closeSync(fd); }
  }
}
export function newLedger(role, frameId) {
  need(ROLES.includes(role) && typeof frameId === "string" && frameId.length > 0 && frameId.length <= 256);
  const documents = role === "login-unavailable" ? [`${APP}/login?recoveryLink=unavailable`]
    : [`${APP}/auth/invite/confirm${role === "complete-generic" ? "?type=invite" : ""}`,
       `${APP}/auth/invite/complete${role === "complete-generic" ? "?recoveryLink=generic" : ""}`];
  const pending = new Set(), seen = new Set(); let requests = 0, auth = 0, foreign = 0, invalid = false, docs = 0, redirects = 0, failed = 0, closing = false;
  const onRequest = e => {
    try {
      need(++requests <= 256 && typeof e.requestId === "string" && e.requestId.length <= 256 && e.frameId === frameId);
      const u = new URL(e.request.url); if (u.pathname.startsWith("/auth/v1/")) ++auth;
      if (u.origin !== APP) ++foreign;
      need(u.origin === APP && !u.username && !u.password && !u.hash && e.request.method === "GET");
      if (e.type === "Document") {
        need(docs < documents.length && u.href === documents[docs]);
        if (docs === 1) { need(e.redirectResponse?.url === documents[0] && e.redirectResponse.status === 307 && pending.has(e.requestId)); ++redirects; }
        else need(e.redirectResponse === undefined && !seen.has(e.requestId));
        ++docs;
      } else {
        need((u.pathname.startsWith("/_next/static/") || u.pathname === "/favicon.ico") && e.redirectResponse === undefined && !seen.has(e.requestId));
      }
      seen.add(e.requestId); pending.add(e.requestId);
    } catch { invalid = true; }
  };
  return { onRequest, finished: e => { if (!pending.delete(e.requestId)) invalid = true; },
    failed: e => { ++failed; if (!pending.delete(e.requestId)) invalid = true; },
    unavailable: () => { invalid = true; }, beginClose: () => { closing = true; },
    sessionClosed: () => { if (!closing) invalid = true; },
    snapshot: () => ({ requests, auth, foreign, invalid, docs, redirects, failed, pending: pending.size,
      complete: !invalid && auth === 0 && foreign === 0 && failed === 0 && docs === documents.length && pending.size === 0 }) };
}
const META = ["schemaVersion", "kind", "candidateHead", "candidateTree", "buildIdSHA256", "runId", "attempt", "job", "toolingHead",
  "role", "id", "viewport", "fullViewport", "server", "synthetic", "dataPolicy", "sourceMode", "browserVersion", "captureUtc",
  "pngBytes", "pngSHA256", "browserAuthRequests", "observedRequests", "foreignRequests", "observedDocuments", "observedRedirects",
  "contextClosed", "cdpClosed", "pendingRequests", "redirect307", "inheritedFragment", "browserReceiptSHA256", "outputOwnerSHA256"];
export function validateFrame(env, id, metadata, png, commonBuild) {
  need(IDS.includes(id) && keys(metadata, META));
  const project = id.startsWith("desktop-") ? "desktop" : "mobile", role = id.slice(project.length + 1);
  const viewport = project === "desktop" ? { width: 1440, height: 900 } : { width: 360, height: 640 };
  const geometry = inspectPng(png);
  need(metadata.schemaVersion === 1 && metadata.kind === "ENTRY_NOTICE_CAPTURE" && metadata.candidateHead === HEAD && metadata.candidateTree === TREE
    && metadata.runId === env.GITHUB_RUN_ID && metadata.attempt === 1 && metadata.job === env.GITHUB_JOB && metadata.toolingHead === env.GITHUB_SHA
    && metadata.role === role && metadata.id === id && keys(metadata.viewport, ["width", "height"])
    && metadata.viewport.width === viewport.width && metadata.viewport.height === viewport.height && geometry.width === viewport.width && geometry.height === viewport.height
    && /^[a-f0-9]{64}$/.test(metadata.buildIdSHA256) && (!commonBuild || metadata.buildIdSHA256 === commonBuild)
    && metadata.fullViewport === true && metadata.server === "next start" && metadata.synthetic === true && metadata.dataPolicy === "synthetic-no-pii"
    && metadata.sourceMode === "EXACT_APP_SEPARATE_TEST_TOOLING" && typeof metadata.browserVersion === "string" && metadata.browserVersion === env.ENTRY_NOTICE_BROWSER_VERSION && metadata.browserVersion.length <= 100
    && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(metadata.captureUtc) && Number.isFinite(Date.parse(metadata.captureUtc))
    && metadata.pngBytes === png.length && metadata.pngSHA256 === sha(png) && metadata.browserAuthRequests === 0 && metadata.foreignRequests === 0
    && Number.isInteger(metadata.observedRequests) && metadata.observedRequests > 0 && metadata.observedRequests <= 256
    && metadata.observedDocuments === (role === "login-unavailable" ? 1 : 2) && metadata.observedRedirects === (role === "login-unavailable" ? 0 : 1)
    && metadata.contextClosed === true && metadata.cdpClosed === true && metadata.pendingRequests === 0
    && metadata.redirect307 === (role !== "login-unavailable") && metadata.inheritedFragment === (role !== "login-unavailable")
    && metadata.browserReceiptSHA256 === env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256 && metadata.outputOwnerSHA256 === env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256);
  return metadata.buildIdSHA256;
}
export function stageFixed(env, requested, native) {
  const c = ownedOutput(env, requested), names = readdirSync(c.output).sort();
  need(names.length === 12 && names.every((n, i) => n === [...MEMBERS].sort()[i]));
  need(keys(native, ["schemaVersion", "kind", "runId", "attempt", "job", "toolingHead", "appHead", "appTree", "nativeExit", "nativeCloseObserved", "signal", "passed", "failed", "skipped", "retries", "browserStopExit"])
    && native.schemaVersion === 1 && native.kind === "ENTRY_NOTICE_NATIVE" && native.runId === env.GITHUB_RUN_ID && native.attempt === 1
    && native.job === env.GITHUB_JOB && native.toolingHead === env.GITHUB_SHA && native.appHead === HEAD && native.appTree === TREE
    && native.nativeExit === 0 && native.nativeCloseObserved === true && native.signal === null && native.passed === 6 && native.failed === 0
    && native.skipped === 0 && native.retries === 0 && native.browserStopExit === 0);
  let build = null;
  for (const id of IDS) {
    const png = fixed(join(c.output, `${id}.png`), 8388608), raw = fixed(join(c.output, `${id}.json`), 4096);
    try { const metadata = JSON.parse(raw.toString("utf8")); need(JSON.stringify(metadata) === raw.toString("utf8")); build = validateFrame(env, id, metadata, png, build); } finally { png.fill(0); raw.fill(0); }
  }
  return Object.freeze({ schemaVersion: 1, kind: "ENTRY_NOTICE_STAGE", count: 6, memberCount: 12, buildIdSHA256: build, rawRetention: false, visualAcceptance: false, physicalCleanup: "UNKNOWN" });
}

// Fixed single-purpose hosted carrier entry. Imports never enter these modes.
export const CARRIER_REF = "refs/heads/codex/diagnostic-era-entry-notice-main-alert-20261208";
export const INDEX = "d0b9c9b10c9e0fcfba4da708e19eef31a9d72f68d5cb249fe85249915d2d94e6";
const SELF = "tests/feedback/recovery-link-feedback-capture.mjs";
const WORKFLOW = ".github/workflows/era-entry-ui-notice-capture.yml";
const CHANGES = [WORKFLOW, SELF, "tests/feedback/recovery-link-feedback.config.ts", "tests/feedback/recovery-link-feedback.feedback.spec.ts"];
const IMAGE = "mcr.microsoft.com/playwright:v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
const gitBytes = (root, args) => execFileSync("git", ["-c", "core.quotepath=true", "-C", root, ...args], { timeout: 5000, maxBuffer: 2097152, stdio: ["ignore", "pipe", "pipe"] });
function actualContext(env) {
  need(process.platform === "linux" && env.CI === "true" && env.GITHUB_ACTIONS === "true" && env.RUNNER_ENVIRONMENT === "github-hosted"
    && env.GITHUB_REPOSITORY === "rthunborg/Kopplas" && env.GITHUB_REPOSITORY_ID === "1269069679" && env.GITHUB_ACTOR_ID === "53317458"
    && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === CARRIER_REF && env.PW_TEST_CONNECT_WS_ENDPOINT === "ws://127.0.0.1:33171/"
    && !["PW_TEST_CONNECT_HEADERS", "PW_TEST_CONNECT_EXPOSE_NETWORK", "PW_TEST_REPORTER"].some(k => Object.hasOwn(env, k)));
  const c = coordinates(env), app = join(env.GITHUB_WORKSPACE, "app"), tooling = join(env.GITHUB_WORKSPACE, "tooling");
  need(realpathSync(app) === app && realpathSync(tooling) === tooling && realpathSync(process.cwd()) === app
    && resolve(process.argv[1] ?? "") === join(tooling, SELF));
  const text = (root, args) => gitBytes(root, args).toString("utf8").trim();
  need(text(app, ["rev-parse", "HEAD"]) === HEAD && text(app, ["rev-parse", "HEAD^{tree}"]) === TREE
    && text(app, ["status", "--porcelain=v1", "--untracked-files=all"]) === ""
    && sha(gitBytes(app, ["ls-files", "--stage"])) === INDEX
    && text(tooling, ["rev-parse", "HEAD"]) === env.GITHUB_SHA
    && text(tooling, ["rev-list", "--parents", "-n", "1", "HEAD"]) === `${env.GITHUB_SHA} 80df92e2cd2728bdb43263e3d5ac634a54384460`
    && text(tooling, ["diff-tree", "--no-commit-id", "--name-status", "--no-renames", "-r", "HEAD"])
      === CHANGES.map(p => `M\t${p}`).join("\n"));
  return { ...c, app, tooling };
}
function browserBinding(env) {
  const raw = fixed(join(env.RUNNER_TEMP, "browser-runtime-entry-ui-feedback.json"), 4096), receipt = JSON.parse(raw.toString("utf8"));
  need(receipt.owner === `${env.GITHUB_RUN_ID}:1:entry-ui-feedback` && /^[a-f0-9]{64}$/.test(receipt.containerId ?? "")
    && receipt.image === IMAGE && receipt.playwrightVersion === "1.61.1" && Number.isFinite(receipt.readyMs) && receipt.readyMs >= 0
    && typeof receipt.browserVersion === "string" && receipt.browserVersion.length > 0 && receipt.browserVersion.length <= 100);
  env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256 = sha(raw); env.ENTRY_NOTICE_BROWSER_VERSION = receipt.browserVersion;
}
function outputBinding(env, c) {
  browserBinding(env);
  const raw = fixed(c.ownerPath, 4096); env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256 = sha(raw);
  ownedOutput(env, c.output, false); ownedScratch(env, c.testOutput);
}
const FAILURE_PHASES = ["SETUP", "DOCUMENT", "REDIRECT", "COPY", "GEOMETRY", "NETWORK", "SCREENSHOT", "CLOSE", "WRITE"];
const caseFailureName = id => `case-failure-${id}.json`;
export function recordConfigReady(env) {
  const c = coordinates(env);
  ownedOutput(env, c.output, false);
  if (!readdirSync(c.parent).includes("config-ready.json"))
    writePrivate(c, "config-ready.json", { ...receiptSource(env), kind: "ENTRY_NOTICE_CONFIG_READY" });
}
export function recordCaseFailure(env, id, phase, viewport, document) {
  need(IDS.includes(id) && FAILURE_PHASES.includes(phase));
  const size = value => value === null || (keys(value, ["width", "height"])
    && [value.width, value.height].every(n => Number.isInteger(n) && n > 0 && n <= 8192));
  need(size(viewport) && size(document));
  const c = coordinates(env);
  ownedOutput(env, c.output, false);
  writePrivate(c, caseFailureName(id), { ...receiptSource(env), kind: "ENTRY_NOTICE_CASE_FAILURE", id, phase, viewport, document });
}
export function stageFailure(env, c) {
  const native = JSON.parse(fixed(join(c.parent, "native-closed.json"), 4096).toString("utf8"));
  const stop = JSON.parse(fixed(join(c.parent, "stop-closed.json"), 4096).toString("utf8"));
  checkSource(native, env); checkSource(stop, env);
  need(native.kind === "ENTRY_NOTICE_NATIVE" && Number.isInteger(native.nativeExit) && native.nativeExit > 0
    && native.nativeCloseObserved === true && stop.kind === "ENTRY_NOTICE_STOP" && stop.nativeExit === 0 && stop.nativeCloseObserved === true);
  const names = readdirSync(c.parent);
  const configReady = names.includes("config-ready.json");
  if (configReady) {
    const config = JSON.parse(fixed(join(c.parent, "config-ready.json"), 4096).toString("utf8"));
    checkSource(config, env); need(config.kind === "ENTRY_NOTICE_CONFIG_READY");
  }
  const buildBound = names.includes("admitted-build.json");
  if (buildBound) buildBinding(env, c);
  const cases = [];
  for (const id of IDS) {
    const name = caseFailureName(id);
    if (!names.includes(name)) continue;
    const fact = JSON.parse(fixed(join(c.parent, name), 4096).toString("utf8"));
    checkSource(fact, env);
    need(fact.kind === "ENTRY_NOTICE_CASE_FAILURE" && fact.id === id && FAILURE_PHASES.includes(fact.phase));
    const size = value => value === null || (keys(value, ["width", "height"])
      && [value.width, value.height].every(n => Number.isInteger(n) && n > 0 && n <= 8192));
    need(size(fact.viewport) && size(fact.document));
    cases.push({ id, phase: fact.phase, viewport: fact.viewport, document: fact.document });
  }
  need(!buildBound || configReady);
  need(cases.length === 0 || buildBound);
  writePrivate(c, "failure-phase.json", { ...receiptSource(env), kind: "ENTRY_NOTICE_CLOSED_FAILURE_PHASE",
    nativeExit: native.nativeExit, configReady, buildBound, cases, ownedStop: true, acceptance: false });
}

function writePrivate(c, name, value) {
  need(["owner.json", "admitted-build.json", "native-closed.json", "stop-closed.json", "stage-closed.json", "config-ready.json", "failure-phase.json", ...IDS.map(caseFailureName)].includes(name)); physical(c.parent);
  const raw = Buffer.from(JSON.stringify(value)); need(raw.length > 0 && raw.length <= 4096);
  const fd = openSync(join(c.parent, name), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try { writeFileSync(fd, raw); fsyncSync(fd); } finally { closeSync(fd); }
}
function receiptSource(env) { return { runId: env.GITHUB_RUN_ID, attempt: 1, job: env.GITHUB_JOB, toolingHead: env.GITHUB_SHA, appHead: HEAD, appTree: TREE }; }
function checkSource(value, env) { for (const [k,v] of Object.entries(receiptSource(env))) need(value[k] === v); }
function buildBinding(env, c) {
  const buildRaw = fixed(join(c.parent, "admitted-build.json"), 4096), build = JSON.parse(buildRaw.toString("utf8"));
  need(keys(build, ["schemaVersion", "kind", "runId", "attempt", "job", "toolingHead", "appHead", "appTree", "appIndexEntriesSHA256", "buildIdSHA256", "buildIdBytes", "browserReceiptSHA256", "outputOwnerSHA256"])
    && build.schemaVersion === 1 && build.kind === "ENTRY_NOTICE_ADMITTED_BUILD" && build.appIndexEntriesSHA256 === INDEX
    && Number.isInteger(build.buildIdBytes) && build.buildIdBytes > 0 && build.buildIdBytes <= 4096
    && /^[a-f0-9]{64}$/.test(build.buildIdSHA256) && build.browserReceiptSHA256 === env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256
    && build.outputOwnerSHA256 === env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256);
  checkSource(build, env);
  const actual = fixed(join(c.app, ".next/BUILD_ID"), 4096); need(actual.length === build.buildIdBytes && sha(actual) === build.buildIdSHA256);
  return build;
}
export function bindAdmittedBuild(stage, build) { need(stage.buildIdSHA256 === build.buildIdSHA256); return stage; }
function main(args) {
  need(args.length >= 1 && ["prepare", "admit-build", "record-native", "record-stop", "stage", "stage-failure"].includes(args[0]));
  const [mode, code] = args; need(args.length === (["record-native", "record-stop"].includes(mode) ? 2 : 1));
  if (code !== undefined) need(/^(?:0|[1-9][0-9]{0,2})$/.test(code) && Number(code) <= 255);
  const env = process.env, c = actualContext(env);
  if (mode === "prepare") {
    browserBinding(env); physical(env.RUNNER_TEMP); mkdirSync(c.parent, { mode: 0o700 }); physical(c.parent);
    mkdirSync(c.output, { mode: 0o700 }); mkdirSync(c.scratch, { mode: 0o700 });
    writePrivate(c, "owner.json", { schemaVersion: 1, kind: "ENTRY_NOTICE_OUTPUT_OWNER", ...receiptSource(env), browserReceiptSHA256: env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256 });
  } else {
    outputBinding(env, c);
    if (mode === "admit-build") {
      const body = fixed(join(c.app, ".next/BUILD_ID"), 4096);
      writePrivate(c, "admitted-build.json", { schemaVersion: 1, kind: "ENTRY_NOTICE_ADMITTED_BUILD", ...receiptSource(env), appIndexEntriesSHA256: INDEX,
        buildIdSHA256: sha(body), buildIdBytes: body.length, browserReceiptSHA256: env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256, outputOwnerSHA256: env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256 });
    } else if (mode === "record-native") {
      writePrivate(c, "native-closed.json", { schemaVersion: 1, kind: "ENTRY_NOTICE_NATIVE", ...receiptSource(env), nativeExit: Number(code),
        nativeCloseObserved: true, signal: null, passed: Number(code) === 0 ? 6 : 0, failed: Number(code) === 0 ? 0 : 1, skipped: 0, retries: 0, browserStopExit: null });
    } else if (mode === "record-stop") {
      writePrivate(c, "stop-closed.json", { schemaVersion: 1, kind: "ENTRY_NOTICE_STOP", ...receiptSource(env), nativeExit: Number(code), nativeCloseObserved: true });
    } else if (mode === "stage-failure") {
      stageFailure(env, c);
    } else {
      const native = JSON.parse(fixed(join(c.parent, "native-closed.json"), 4096).toString("utf8"));
      const stop = JSON.parse(fixed(join(c.parent, "stop-closed.json"), 4096).toString("utf8"));
      need(keys(stop, ["schemaVersion", "kind", "runId", "attempt", "job", "toolingHead", "appHead", "appTree", "nativeExit", "nativeCloseObserved"])
        && stop.schemaVersion === 1 && stop.kind === "ENTRY_NOTICE_STOP" && stop.nativeExit === 0 && stop.nativeCloseObserved === true);
      checkSource(stop, env); need(native.browserStopExit === null); native.browserStopExit = stop.nativeExit;
      const build = buildBinding(env, c), stage = bindAdmittedBuild(stageFixed(env, c.output, native), build);
      actualContext(env); buildBinding(env, c);
      writePrivate(c, "stage-closed.json", stage);
    }
  }
  return { kind: "ENTRY_NOTICE_CARRIER_PHASE", phase: mode, status: "COMPLETE", acceptance: false };
}
if (process.argv[1] && resolve(process.argv[1]).replaceAll("\\", "/").endsWith(`/${SELF}`)) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)))); }
  catch { console.log('{"kind":"ENTRY_NOTICE_CARRIER_PHASE","status":"REFUSED","cause":"UNKNOWN","acceptance":false}'); process.exitCode = 1; }
}
