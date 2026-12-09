import { createHash } from "node:crypto";
import { constants, lstatSync, openSync, fstatSync, readSync, realpathSync, closeSync } from "node:fs";
import { join, resolve } from "node:path";
import { appLocations } from "./native-recipient-exact-app.mjs";
import { loadOnboardingBuildPolicy } from "./onboarding-build-policy.mjs";
import { readOnboardingProgramPoint } from "./onboarding-native-cases.mjs";
const APP = "https://127.0.0.1:58343", CAP = 1_048_576, MAX = 128;
const TYPE = "ERA_RENDER_BOOTSTRAP_OBSERVATION";
const bindings = ["UNAVAILABLE", "BOUND", "MANIFEST_REFUSED", "PAGE_MAP_REFUSED", "SCRIPT_SET_REFUSED", "ASSET_BINDING_REFUSED", "DRIFT_REFUSED"];
const fields = ["binding", "expected", "requested", "headers2xx", "headersOther", "finished2xx", "finishedOther", "failed", "blocked", "unavailable", "pageErrorPresent"];
const zero = () => ({ binding: "UNAVAILABLE", expected: 0, requested: 0, headers2xx: 0, headersOther: 0, finished2xx: 0, finishedOther: 0, failed: 0, blocked: 0, unavailable: true, pageErrorPresent: false });
const fail = code => { throw Object.assign(new Error("BOOTSTRAP_BINDING_REFUSED"), { code }); };
const need = (value, code) => { if (!value) fail(code); };
const hash = raw => createHash("sha256").update(raw).digest("hex");
function regular(path) {
  const stat = lstatSync(path);
  need(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size <= CAP && realpathSync(path) === resolve(path), "MANIFEST_REFUSED");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const same = current => current.isFile() && current.dev === stat.dev && current.ino === stat.ino
      && current.size === stat.size && current.mtimeMs === stat.mtimeMs && current.ctimeMs === stat.ctimeMs;
    need(same(fstatSync(fd)), "MANIFEST_REFUSED");
    const raw = Buffer.alloc(stat.size + 1);
    let consumed = 0;
    while (consumed < raw.length) {
      const count = readSync(fd, raw, consumed, raw.length - consumed, consumed);
      if (count === 0) break;
      consumed += count;
    }
    need(consumed === stat.size && same(fstatSync(fd)), "MANIFEST_REFUSED");
    return raw.subarray(0, consumed);
  }
  finally { closeSync(fd); }
}
function ownedPath(value, prefix) {
  return typeof value === "string" && value.startsWith(prefix) && value.endsWith(".js") && value.length <= 1024
    && !/[\\?#\0]/.test(value) && value.split("/").every(part => part.length > 0 && part !== "." && part !== "..");
}
// Matches pinned Next getRequiredScripts selection for these two fixed App Router entries.
export function deriveRenderBootstrapSet(build, appPaths, policy) {
  need(build && typeof build === "object" && !Array.isArray(build) && appPaths && typeof appPaths === "object" && !Array.isArray(appPaths), "MANIFEST_REFUSED");
  const tree = build.rootMainFilesTree;
  need(tree === undefined || tree && typeof tree === "object" && !Array.isArray(tree), "MANIFEST_REFUSED");
  const cohort = new Set();
  for (const page of ["/(auth)/login/page", "/(auth)/invite/accept/page"]) {
    need(Object.hasOwn(appPaths, page) && ownedPath(appPaths[page], "app/"), "PAGE_MAP_REFUSED");
    const selected = tree?.[page] || build.rootMainFiles;
    need(Array.isArray(selected) && selected.length > 0 && selected.length <= 64 && new Set(selected).size === selected.length, "SCRIPT_SET_REFUSED");
    for (const file of selected) {
      need(ownedPath(file, "static/"), "SCRIPT_SET_REFUSED");
      const path = "/_next/" + file.split("/").map(part => encodeURIComponent(part)).join("/");
      const asset = policy.assetMap.get(path);
      need(asset && asset.file === ".next/" + file && Number.isInteger(asset.bytes) && asset.bytes > 0 && /^[a-f0-9]{64}$/.test(asset.sha256), "ASSET_BINDING_REFUSED");
      cohort.add(path); need(cohort.size <= 64, "SCRIPT_SET_REFUSED");
    }
  }
  return cohort;
}
function boundSet() {
  const { app } = appLocations(), policy = loadOnboardingBuildPolicy();
  let buildRaw, pathsRaw, build, paths;
  try {
    buildRaw = regular(join(app, ".next/build-manifest.json"));
    pathsRaw = regular(join(app, ".next/server/app-paths-manifest.json"));
    build = JSON.parse(buildRaw.toString("utf8")); paths = JSON.parse(pathsRaw.toString("utf8"));
  } catch (error) { fail(bindings.includes(error?.code) ? error.code : "MANIFEST_REFUSED"); }
  const cohort = deriveRenderBootstrapSet(build, paths, policy);
  const policyIdentity = hash(JSON.stringify([app, policy.schemaVersion, policy.source, policy.buildIdSHA256, policy.assets]));
  return { cohort, buildHash: hash(buildRaw), pathsHash: hash(pathsRaw), policyIdentity };
}
export function observeRenderBootstrap(page, info, bindTerminalCohort) {
  const row = { type: TYPE, description: JSON.stringify(zero()) }, records = new Map();
  let binding, invalid = false, pageErrorPresent = false, stopped = false;
  try { info.annotations.push(row); binding = boundSet(); }
  catch (error) {
    row.description = JSON.stringify({ ...zero(), binding: bindings.includes(error?.code) ? error.code : "UNAVAILABLE" });
    throw new Error("BOOTSTRAP_BINDING_REFUSED");
  }
  try { bindTerminalCohort?.(path => binding.cohort.has(path)); } catch { /* Optional timing witness only. */ }
  const match = request => {
    try {
      if (request.frame() !== page.mainFrame() || request.serviceWorker() || request.method() !== "GET" || request.resourceType() !== "script") return false;
      const raw = request.url(); if (typeof raw !== "string" || raw.length > 4096) return false;
      const url = new URL(raw);
      return url.origin === APP && !url.username && !url.password && !url.hash && binding.cohort.has(url.pathname);
    } catch { return false; }
  };
  const onRequest = request => {
    try {
      if (stopped || !match(request)) return;
      if (records.has(request) || records.size >= MAX) { invalid = true; return; }
      records.set(request, { headers: null, finished: false, failed: false, blocked: false });
    } catch { invalid = true; }
  };
  const onResponse = response => {
    try {
      const state = records.get(response.request()); if (stopped || !state) return;
      if (state.headers !== null || state.finished || state.failed) { invalid = true; return; }
      const status = response.status(); state.headers = Number.isInteger(status) && status >= 200 && status <= 299 ? "2XX" : "OTHER";
    } catch { invalid = true; }
  };
  const onFinished = request => {
    try {
      const state = records.get(request); if (stopped || !state) return;
      if (state.headers === null || state.finished || state.failed) { invalid = true; return; }
      state.finished = true;
    } catch { invalid = true; }
  };
  const onFailed = request => {
    try {
      const state = records.get(request); if (stopped || !state) return;
      if (state.finished || state.failed) { invalid = true; return; }
      state.failed = true; state.blocked = request.failure()?.errorText === "net::ERR_BLOCKED_BY_CLIENT";
    } catch { invalid = true; }
  };
  const onPageError = () => { if (!stopped) pageErrorPresent = true; };
  const handlers = [["request", onRequest], ["response", onResponse], ["requestfinished", onFinished], ["requestfailed", onFailed], ["pageerror", onPageError]];
  try { for (const [event, fn] of handlers) page.on(event, fn); } catch { invalid = true; }
  return () => {
    if (stopped) return;
    stopped = true;
    for (const [event, fn] of handlers) { try { page.off(event, fn); } catch { invalid = true; } }
    let bindingState = "BOUND";
    try {
      const current = boundSet();
      if (current.buildHash !== binding.buildHash || current.pathsHash !== binding.pathsHash || current.policyIdentity !== binding.policyIdentity || JSON.stringify([...current.cohort]) !== JSON.stringify([...binding.cohort])) { bindingState = "DRIFT_REFUSED"; invalid = true; }
    } catch { bindingState = "DRIFT_REFUSED"; invalid = true; }
    const states = [...records.values()];
    row.description = JSON.stringify({ binding: bindingState, expected: binding.cohort.size, requested: records.size,
      headers2xx: states.filter(s => s.headers === "2XX").length, headersOther: states.filter(s => s.headers === "OTHER").length,
      finished2xx: states.filter(s => s.finished && s.headers === "2XX").length, finishedOther: states.filter(s => s.finished && s.headers === "OTHER").length,
      failed: states.filter(s => s.failed).length, blocked: states.filter(s => s.failed && s.blocked).length,
      unavailable: invalid, pageErrorPresent });
    records.clear(); binding.cohort.clear();
  };
}
export function readRenderBootstrap(annotations) {
  try {
    if (!Array.isArray(annotations) || annotations.length > 256) return zero();
    const own = (value, key) => value && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
    const rows = annotations.filter(value => own(value, "type") === TYPE), text = rows.length === 1 ? own(rows[0], "description") : undefined;
    if (typeof text !== "string" || text.length > 512) return zero();
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Object.keys(value).length !== fields.length || !fields.every(key => Object.hasOwn(value, key))) return zero();
    if (!bindings.includes(value.binding) || typeof value.unavailable !== "boolean" || typeof value.pageErrorPresent !== "boolean") return zero();
    for (const key of fields.slice(1, 9)) if (!Number.isInteger(value[key]) || value[key] < 0 || value[key] > (key === "expected" ? 64 : MAX)) return zero();
    if (value.binding === "BOUND" && value.expected < 1 || value.finished2xx > value.headers2xx || value.finishedOther > value.headersOther || value.blocked > value.failed || value.headers2xx + value.headersOther > value.requested || value.finished2xx + value.finishedOther + value.failed > value.requested) return zero();
    return value;
  } catch { return zero(); }
}
export function readRenderGuardClose(annotations) {
  const value = readOnboardingProgramPoint(annotations);
  return ["ACCEPTANCE_CLOSE_CONTEXT", "ACCEPTANCE_CLOSE_GUARD", "ACCEPTANCE_CLOSE_GUARD_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_SETTLEMENT_PENDING", "ACCEPTANCE_CLOSE_GUARD_BUILD_POLICY_PENDING", "ACCEPTANCE_CLOSE_GUARD_SETTLEMENT_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_APP_FAVICON_POLICY_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_EVENT_BUDGET", "ACCEPTANCE_CLOSE_GUARD_INVALID_UNEXPECTED_CONTEXT_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_UNEXPECTED_CDP_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_NETWORK_ID_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_ID_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_ENTRY_LIFECYCLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_WRONG_FRAME", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_RESPONSE_STAGE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_INVALID_URL", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_STATIC_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_STATIC_QUERY", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_INVITE_ACCEPT", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_LOGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_FIXED_AUTH_ROUTE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_MEMBER_DETAIL", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_OTHER_PATH", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_AUTH_ORIGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_OTHER_ORIGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_COMMAND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_LOCAL_DEADLINE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_FETCH_DISABLED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_FINISHED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_FAILED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_NO_TERMINAL_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FINISHED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_DETAILS_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_DETAILS_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_NO_TERMINAL_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_STYLESHEET_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_FONT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_IMAGE_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_LOGIN_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_LOGIN_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_FETCH_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_AFTER_BEGIN_CLOSE_NO_OWNED_CLOSE_EVENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_AFTER_OWNED_CLOSE_EVENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_INVALID_STATE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_WAIT_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FAIL_COMMAND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_TASK_FAILURE", "ACCEPTANCE_CLOSE_GUARD_OTHER_REFUSED", "ACCEPTANCE_CLOSE_OUTER"].includes(value) ? value : "UNAVAILABLE";
}
