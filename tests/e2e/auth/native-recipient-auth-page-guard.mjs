import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { types } from "node:util";
import { appLocations } from "./native-recipient-exact-app.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { requireOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";

const continueCoreSHA256 = "6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27";
const continueChromiumVersion = "149.0.7827.55";
const continueClientSendSHA256 = "764c926aeee27e25920fed9c61b87b2f12003d930f379c90fbdcdc0ba3b35366";
const continueClientDispatchSHA256 = "07673f3ff6f2fab5826253aaa8013221c5950de23362d384eb4e2e0396f4b952";
const continueClientErrorSHA256 = "9ca4c3cba4756a494f0fd4d03c7eeeff634b8c3fa3abd6de3c5640a0371a71df";
const continueProtocolReasons = new Map([
  ["Fetch domain is not enabled", "CONTINUE_SEND_FETCH_DISABLED"],
  ["Invalid InterceptionId.", "CONTINUE_SEND_NO_INTERCEPTION_JOB"],
  ["Invalid state for continueInterceptedRequest", "CONTINUE_SEND_INVALID_STATE"],
]);
const continueFunctionText = Function.prototype.toString;
const continueSHA256 = value => createHash("sha256").update(value).digest("hex");
const continueObject = value => value !== null && typeof value === "object" && !types.isProxy(value);
function continueData(value, key) {
  if (!continueObject(value)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && Object.hasOwn(descriptor, "value") ? descriptor.value : undefined;
}
function continueFunctionDigest(value) {
  return typeof value === "function" && !types.isProxy(value)
    ? continueSHA256(Reflect.apply(continueFunctionText, value, [])) : undefined;
}
function continuePrototypeMethod(value, key) {
  return continueObject(value) && !Object.hasOwn(value, key) ? continueData(Object.getPrototypeOf(value), key) : undefined;
}
function continueRuntimeIdentity(context, cdp) {
  const browser = continueData(context, "_browser");
  const browserInfo = continueData(browser, "_initializer");
  const connection = continueData(cdp, "_connection");
  const channel = continueData(cdp, "_channel");
  const send = continuePrototypeMethod(cdp, "send");
  const dispatch = continuePrototypeMethod(connection, "dispatch");
  if (continueData(context, "_type") !== "BrowserContext"
      || continueData(cdp, "_type") !== "CDPSession" || continueData(browser, "_type") !== "Browser"
      || continueData(browserInfo, "name") !== "chromium" || continueData(browserInfo, "version") !== continueChromiumVersion
      || !continueObject(connection) || !channel || typeof channel !== "object"
      || continueData(context, "_connection") !== connection || continueData(browser, "_connection") !== connection
      || typeof send !== "function" || typeof dispatch !== "function") return undefined;
  return { browser, browserInfo, connection, channel, send, dispatch };
}
function bindContinueErrorSource(context, cdp) {
  try {
    const fromGuard = createRequire(join(appLocations().tooling, "package.json"));
    const fromTest = createRequire(fromGuard.resolve("@playwright/test/package.json"));
    const fromPlaywright = createRequire(fromTest.resolve("playwright/package.json"));
    const metadata = fromPlaywright.resolve("playwright-core/package.json");
    if (JSON.parse(readFileSync(metadata, "utf8")).version !== "1.61.1"
        || continueSHA256(readFileSync(join(dirname(metadata), "lib/coreBundle.js"))) !== continueCoreSHA256) return undefined;
    const binding = continueRuntimeIdentity(context, cdp);
    if (continueFunctionDigest(binding?.send) !== continueClientSendSHA256
        || continueFunctionDigest(binding?.dispatch) !== continueClientDispatchSHA256) return undefined;
    return binding;
  } catch { return undefined; }
}
function continueBindingIsCurrent(context, cdp, binding) {
  try {
    const current = binding && continueRuntimeIdentity(context, cdp);
    return Boolean(current && Object.entries(binding).every(([key, value]) => current[key] === value));
  } catch { return false; }
}
function continueErrorReason(error, context, cdp, binding) {
  try {
    if (!continueBindingIsCurrent(context, cdp, binding)
        || !continueObject(error) || !types.isNativeError(error)) return "CONTINUE_SEND_REJECTED";
    const errorPrototype = Object.getPrototypeOf(error);
    if (!continueObject(errorPrototype) || Object.getPrototypeOf(errorPrototype) !== Error.prototype
        || continueFunctionDigest(continueData(errorPrototype, "constructor")) !== continueClientErrorSHA256
        || continueData(error, "name") !== "Error") return "CONTINUE_SEND_REJECTED";
    const message = continueData(error, "message");
    if (typeof message !== "string" || message.length > 128) return "CONTINUE_SEND_REJECTED";
    for (const [suffix, reason] of continueProtocolReasons) {
      const expected = "Protocol error (Fetch.continueRequest): " + suffix;
      if (message === expected || message === "cdpSession.send: " + expected) return reason;
    }
  } catch { /* Optional evidence cannot replace the original wait result. */ }
  return "CONTINUE_SEND_REJECTED";
}

const APP = "https://127.0.0.1:58343";
const AUTH = "http://127.0.0.1:54321";
const CALLBACK = `${APP}/auth/invite/confirm`;
const guardError = () => new Error("ONBOARDING_AUTH_PAGE_GUARD_REFUSED");
const need = value => { if (!value) throw guardError(); };

export function ownsOnboardingRootRequest(request, page) {
  if (!page) return false;
  try { return request.frame() === page.mainFrame() && !request.serviceWorker(); } catch { return false; }
}

function parsed(value) {
  try {
    if (typeof value !== "string" || value.length > 4096) return null;
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch { return null; }
}

function header(headers, name) {
  const found = Object.entries(headers ?? {}).filter(([key]) => key.toLowerCase() === name);
  return found.length === 1 && typeof found[0][1] === "string" ? found[0][1] : null;
}

export function onboardingAuthRequestAllowed(request, mode, expectedEmail) {
  const url = parsed(request?.url);
  if (!url || url.origin !== AUTH || url.hash || url.searchParams.size !== 1 || header(request.headers, "origin") !== APP) return false;
  const login = mode === "login" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password";
  const recovery = mode === "recovery" && url.pathname === "/auth/v1/recover" && url.searchParams.get("redirect_to") === CALLBACK;
  if (!login && !recovery) return false;
  if (request.method === "OPTIONS") return header(request.headers, "access-control-request-method") === "POST";
  if (request.method !== "POST" || typeof request.postData !== "string" || request.postData.length > 8192) return false;
  try { return JSON.parse(request.postData)?.email === expectedEmail; } catch { return false; }
}

// Chromium149 emits this exact preflight Network record without a frame token.
// It is only retained here; Fetch still proves the owned main frame and exact networkId.
export function isFirstAdminRecoveryPreflightRecord(event, expectedEmail) {
  try {
    return expectedEmail === "era-seven-day-capture-20261204@example.test"
      && event?.frameId === undefined && event.loaderId === ""
      && event.initiator?.type === "preflight" && event.initiator.url === event.request?.url
      && event.redirectResponse === undefined && event.request?.method === "OPTIONS"
      && onboardingAuthRequestAllowed(event.request, "recovery", expectedEmail);
  } catch { return false; }
}

// Same Chromium149 retention proof for this exact synthetic first-admin password login only.
export function isFirstAdminLoginPreflightRecord(event, expectedEmail) {
  try {
    return expectedEmail === "era-seven-day-capture-20261204@example.test"
      && event?.frameId === undefined && event.loaderId === ""
      && event.initiator?.type === "preflight" && event.initiator.url === event.request?.url
      && event.redirectResponse === undefined && event.request?.method === "OPTIONS"
      && onboardingAuthRequestAllowed(event.request, "login", expectedEmail);
  } catch { return false; }
}

function isProviderVerify(url) {
  return url?.origin === AUTH && url.pathname === "/auth/v1/verify" && !url.hash && url.searchParams.size === 3
    && url.searchParams.get("type") === "recovery" && url.searchParams.get("redirect_to") === CALLBACK
    && /^pkce_[a-f0-9]{56}$/i.test(url.searchParams.get("token") ?? "");
}

function isRecoveryCallback(url) {
  const code = url?.searchParams.get("code");
  return url?.origin === APP && url.pathname === "/auth/invite/confirm" && !url.hash
    && url.searchParams.size === 1 && typeof code === "string" && code.length > 0 && code.length <= 512;
}

// Fixed decision only for the existing owned recovery-shaped pause; never grants a request.
export const recoveryGuardDecisions = Object.freeze(["UNAVAILABLE", "NO_RECOVER_CANDIDATE", "PREFLIGHT_ADMITTED", "POST_ADMITTED", "METHOD_REFUSED", "CALLBACK_REFUSED", "ORIGIN_REFUSED", "EMAIL_OR_BODY_REFUSED", "OWNER_OR_ORDER_REFUSED", "GUARD_REFUSED"]);
export function classifyOwnedRecoveryGuardDecision(request, expectedEmail, facts) {
  try {
    const url = parsed(request?.url);
    if (!url || url.origin !== AUTH || url.pathname !== "/auth/v1/recover") return "UNAVAILABLE";
    if (!["POST", "OPTIONS"].includes(request.method)) return "METHOD_REFUSED";
    if (url.hash || url.searchParams.size !== 1 || url.searchParams.get("redirect_to") !== CALLBACK) return "CALLBACK_REFUSED";
    if (header(request.headers, "origin") !== APP) return "ORIGIN_REFUSED";
    if (!onboardingAuthRequestAllowed(request, "recovery", expectedEmail)) return "EMAIL_OR_BODY_REFUSED";
    if (facts?.direct !== true || facts?.countAllowed !== true) return "OWNER_OR_ORDER_REFUSED";
    if (facts?.allowed !== true) return "GUARD_REFUSED";
    return request.method === "OPTIONS" ? "PREFLIGHT_ADMITTED" : "POST_ADMITTED";
  } catch { return "UNAVAILABLE"; }
}

// Fixed first-admin reason only; facts are existing booleans/enums, never runtime identifiers.
export const firstAdminPredicateReasons = Object.freeze(["UNAVAILABLE", "NO_RECOVER_CANDIDATE", "ADMITTED", "OTHER_REFUSAL", "INVALID_AT_ENTRY", "ENTRY_GATE_REFUSED", "NETWORK_ID_ABSENT", "NETWORK_MATCH_ABSENT", "REDIRECT_BINDING_REFUSED", "COUNTER_REFUSED", "GUARD_REFUSED"]);
export function classifyFirstAdminRecoveryPredicate(facts) {
  try {
    if (!recoveryGuardDecisions.includes(facts?.decision) || typeof facts.invalidAtEntry !== "boolean"
        || typeof facts.entryAllowed !== "boolean" || typeof facts.countAllowed !== "boolean"
        || !["NOT_CHECKED", "NETWORK_ID_ABSENT", "NETWORK_MATCH_ABSENT", "REDIRECT_BINDING_REFUSED", "MATCHED"].includes(facts.match)) return "UNAVAILABLE";
    if (facts.decision === "UNAVAILABLE") return "UNAVAILABLE";
    if (["PREFLIGHT_ADMITTED", "POST_ADMITTED"].includes(facts.decision)) return "ADMITTED";
    if (facts.decision !== "OWNER_OR_ORDER_REFUSED") return "OTHER_REFUSAL";
    if (facts.invalidAtEntry) return "INVALID_AT_ENTRY";
    if (!facts.entryAllowed) return "ENTRY_GATE_REFUSED";
    if (["NETWORK_ID_ABSENT", "NETWORK_MATCH_ABSENT", "REDIRECT_BINDING_REFUSED"].includes(facts.match)) return facts.match;
    if (facts.match !== "MATCHED") return "GUARD_REFUSED";
    return facts.countAllowed ? "GUARD_REFUSED" : "COUNTER_REFUSED";
  } catch { return "UNAVAILABLE"; }
}

// Fixed first-invalid metadata only; no request decision, network command or raw value escapes.
export const firstAdminRenderInvalidReasons = Object.freeze(["EVENT_BUDGET", "UNEXPECTED_CONTEXT_CLOSE", "UNEXPECTED_CDP_CLOSE", "NETWORK_ID_REJECTED", "FETCH_ID_REJECTED", "FETCH_ENTRY_LIFECYCLE", "FETCH_WRONG_FRAME", "FETCH_RESPONSE_STAGE", "FETCH_INVALID_URL", "FETCH_APP_STATIC_EMPTY", "FETCH_APP_STATIC_QUERY", "FETCH_APP_INVITE_ACCEPT", "FETCH_APP_LOGIN", "FETCH_APP_FIXED_AUTH_ROUTE", "FETCH_APP_MEMBER_DETAIL", "FETCH_APP_OTHER_PATH", "FETCH_AUTH_ORIGIN", "FETCH_OTHER_ORIGIN", "FETCH_UNAVAILABLE", "CONTINUE_COMMAND_REJECTED", "CONTINUE_LOCAL_DEADLINE", "CONTINUE_SEND_REJECTED", "CONTINUE_SEND_FETCH_DISABLED", "CONTINUE_SEND_NO_INTERCEPTION_JOB", "CONTINUE_SEND_INVALID_STATE", "CONTINUE_WAIT_UNAVAILABLE", "FAIL_COMMAND_REJECTED", "FETCH_TASK_FAILURE"]);
export function classifyFirstAdminRenderFetchRefusal(event, url, facts) {
  try {
    if (facts.closing || !facts.armed) return "FETCH_ENTRY_LIFECYCLE";
    if (event.frameId !== facts.frameId) return "FETCH_WRONG_FRAME";
    if (event.responseStatusCode !== undefined || event.responseErrorReason !== undefined) return "FETCH_RESPONSE_STAGE";
    if (!url) return "FETCH_INVALID_URL";
    if (url.origin === APP) {
      if (url.pathname.startsWith("/_next/static/")) return url.search ? "FETCH_APP_STATIC_QUERY" : "FETCH_APP_STATIC_EMPTY";
      if (url.pathname === "/invite/accept") return "FETCH_APP_INVITE_ACCEPT";
      if (url.pathname === "/login") return "FETCH_APP_LOGIN";
      if (["/password/reset", "/password/update", "/auth/invite/confirm", "/auth/invite/complete", "/auth/admin-recovery", "/auth/admin-recovery/confirm", "/password/admin-recovery"].includes(url.pathname)) return "FETCH_APP_FIXED_AUTH_ROUTE";
      if (typeof facts.memberPath === "string" && url.pathname === facts.memberPath) return "FETCH_APP_MEMBER_DETAIL";
      return "FETCH_APP_OTHER_PATH";
    }
    return url.origin === AUTH ? "FETCH_AUTH_ORIGIN" : "FETCH_OTHER_ORIGIN";
  } catch { return "FETCH_UNAVAILABLE"; }
}

// Record only the selected admitted outside-cohort Fetch envelope, never its raw values.
const outsideRequestKinds = Object.freeze(["STATIC_SCRIPT_GET", "STATIC_STYLESHEET_GET", "STATIC_FONT_GET", "STATIC_IMAGE_GET", "STATIC_OTHER_GET", "INVITE_ACCEPT_DOCUMENT_GET", "INVITE_ACCEPT_OTHER_GET", "INVITE_ACCEPT_POST", "LOGIN_DOCUMENT_GET", "LOGIN_OTHER_GET", "FIXED_AUTH_DOCUMENT_GET", "FIXED_AUTH_OTHER_GET", "FIXED_AUTH_POST", "APP_OTHER_DOCUMENT_GET", "APP_OTHER_FETCH_GET", "APP_OTHER_OTHER_GET", "APP_OTHER_POST", "UNAVAILABLE"]);
const outsideResourceTypes = Object.freeze(["Document","Stylesheet","Image","Media","Font","Script","TextTrack","XHR","Fetch","Prefetch","EventSource","WebSocket","Manifest","SignedExchange","Ping","CSPViolationReport","Preflight","FedCM","Other"]);
function classifyFirstAdminOutsideRequest(event, url, facts) {
  try {
    if (!outsideResourceTypes.includes(event.resourceType)) return "UNAVAILABLE";
    const family = classifyFirstAdminRenderFetchRefusal(event, url, facts);
    const method = event.request?.method;
    if (method === "GET" && family === "FETCH_APP_STATIC_EMPTY") {
      return event.resourceType === "Script" ? "STATIC_SCRIPT_GET"
        : event.resourceType === "Stylesheet" ? "STATIC_STYLESHEET_GET"
          : event.resourceType === "Font" ? "STATIC_FONT_GET"
            : event.resourceType === "Image" ? "STATIC_IMAGE_GET" : "STATIC_OTHER_GET";
    }
    if (family === "FETCH_APP_INVITE_ACCEPT") {
      if (method === "POST") return "INVITE_ACCEPT_POST";
      if (method === "GET") return event.resourceType === "Document" ? "INVITE_ACCEPT_DOCUMENT_GET" : "INVITE_ACCEPT_OTHER_GET";
    }
    if (method === "GET" && family === "FETCH_APP_LOGIN") return event.resourceType === "Document" ? "LOGIN_DOCUMENT_GET" : "LOGIN_OTHER_GET";
    if (family === "FETCH_APP_FIXED_AUTH_ROUTE") {
      if (method === "POST") return "FIXED_AUTH_POST";
      if (method === "GET") return event.resourceType === "Document" ? "FIXED_AUTH_DOCUMENT_GET" : "FIXED_AUTH_OTHER_GET";
    }
    if (family === "FETCH_APP_OTHER_PATH") {
      if (method === "POST") return "APP_OTHER_POST";
      if (method === "GET") return event.resourceType === "Document" ? "APP_OTHER_DOCUMENT_GET"
        : ["Fetch", "XHR"].includes(event.resourceType) ? "APP_OTHER_FETCH_GET" : "APP_OTHER_OTHER_GET";
    }
    return "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

// Observation only, using the existing owned CDP session. No command, wait or policy decision.
function observeBootstrapTerminalAtCatch(frameId) {
  const rows = new Map(), cap = 128;
  let contains, stopped = false;
  const validId = value => typeof value === "string" && value.length > 0 && value.length <= 256;
  const stop = () => { stopped = true; contains = undefined; rows.clear(); };
  const guard = operation => {
    try { return operation(); } catch { stop(); return undefined; }
  };
  function remember(id, row) {
    if (!validId(id) || rows.size >= cap) return stop();
    rows.set(id, row);
  }
  const script = (event, url) => event.frameId === frameId && url?.origin === APP
    && !url.search && !url.hash && event.request?.method === "GET" && contains(url.pathname);
  return {
    bind(test) {
      if (stopped || contains || typeof test !== "function") return;
      contains = test;
    },
    request(event, url) {
      guard(() => {
        if (!contains) return;
        const id = event.requestId;
        if (rows.has(id)) { rows.set(id, null); return; }
        const linked = event.redirectResponse === undefined && event.type === "Script"
          && validId(event.loaderId) && script(event, url);
        remember(id, linked ? { path: url.pathname, paused: false, terminal: undefined } : null);
      });
    },
    terminal(event, outcome) {
      guard(() => {
        if (!contains) return;
        const id = event.requestId;
        if (!rows.has(id)) { remember(id, null); return; }
        const row = rows.get(id);
        if (!row) return;
        if (row.terminal !== undefined || (outcome === "FAILED" && event.type !== "Script")) {
          rows.set(id, null);
          return;
        }
        row.terminal = outcome;
      });
    },
    paused(event, url) {
      return guard(() => {
        if (!contains) return undefined;
        const id = event.networkId, row = rows.get(id);
        if (row?.paused || (row && (event.redirectedRequestId !== undefined
            || event.resourceType !== "Script" || !script(event, url) || row.path !== url.pathname))) {
          rows.set(id, null);
          return undefined;
        }
        if (event.frameId !== frameId || event.redirectedRequestId !== undefined) return undefined;
        if (event.resourceType !== "Script" || !script(event, url)) return "OUTSIDE_BOOTSTRAP_COHORT";
        if (!validId(id) || !row) return undefined;
        row.paused = true;
        return { id, row };
      });
    },
    finish(candidate) {
      const observed = guard(() => {
        if (!contains) return undefined;
        if (candidate === "OUTSIDE_BOOTSTRAP_COHORT") return candidate;
        if (!candidate || rows.get(candidate.id) !== candidate.row) return undefined;
        if (candidate.row.terminal === "FINISHED") return "BOOTSTRAP_SCRIPT_FINISHED_BY_CATCH";
        if (candidate.row.terminal === "FAILED") return "BOOTSTRAP_SCRIPT_FAILED_BY_CATCH";
        return "BOOTSTRAP_SCRIPT_NO_TERMINAL_BY_CATCH";
      });
      stop();
      return observed ?? "UNAVAILABLE";
    },
    stop,
  };
}

// Passive only. IDs and exact paths are bounded, process-local matching keys.
function observeOutsideStaticScriptTerminalAtCatch(frameId) {
  const rows = new Map(), cap = 128;
  let contains, stopped = false;
  const validId = value => typeof value === "string" && value.length > 0 && value.length <= 256;
  const stop = () => { stopped = true; contains = undefined; rows.clear(); };
  const guard = operation => {
    try { return operation(); } catch { stop(); return undefined; }
  };
  function reserve(id) {
    if (!validId(id)) return undefined;
    if (rows.has(id)) return rows.get(id);
    if (rows.size >= cap) { stop(); return undefined; }
    const row = { path: undefined, started: false, paused: false, terminal: undefined, failure: undefined };
    rows.set(id, row);
    return row;
  }
  function directScriptPath(event, url, resourceType) {
    return event.frameId === frameId && resourceType === "Script" && event.request?.method === "GET"
      && url?.origin === APP && url.pathname.length <= 4096 && url.pathname.startsWith("/_next/static/")
      && event.request.url === APP + url.pathname && contains(url.pathname) === false
      ? url.pathname : undefined;
  }
  return {
    bind(test) {
      if (!stopped && !contains && typeof test === "function") contains = test;
    },
    request(event, url) {
      guard(() => {
        if (!contains) return;
        const id = event.requestId, row = reserve(id);
        if (!row) return;
        const path = directScriptPath(event, url, event.type);
        if (!path || row.started || row.terminal !== undefined || event.redirectResponse !== undefined
            || !validId(event.loaderId) || (row.path !== undefined && row.path !== path)) {
          rows.set(id, null);
          return;
        }
        row.path = path;
        row.started = true;
      });
    },
    paused(event, url) {
      return guard(() => {
        if (!contains) return undefined;
        const id = event.networkId, row = reserve(id);
        if (!row) return undefined;
        const path = directScriptPath(event, url, event.resourceType);
        if (!path || row.paused || event.redirectedRequestId !== undefined || event.responseStatusCode !== undefined
            || event.responseErrorReason !== undefined || (row.path !== undefined && row.path !== path)) {
          rows.set(id, null);
          return undefined;
        }
        row.path = path;
        row.paused = true;
        return { id, row };
      });
    },
    terminal(event, outcome) {
      guard(() => {
        if (!contains) return;
        const id = event.requestId, row = reserve(id);
        if (!row) return;
        if (!row.started || row.terminal !== undefined || (outcome === "FAILED" && event.type !== "Script")) {
          rows.set(id, null);
          return;
        }
        row.terminal = outcome;
        if (outcome === "FAILED") {
          // Keep fixed classes only, on this exact same Network generation.
          const canceled = event.canceled === undefined ? "CANCELED_UNSPECIFIED"
            : event.canceled === true ? "CANCELED_TRUE" : event.canceled === false ? "CANCELED_FALSE" : undefined;
          const error = typeof event.errorText !== "string" ? undefined
            : event.errorText === "net::ERR_ABORTED" ? "ERROR_NET_ABORTED"
            : event.errorText.length > 0 ? "ERROR_OTHER_PRESENT" : "ERROR_EMPTY";
          row.failure = canceled && error ? canceled + "_" + error : "DETAILS_UNAVAILABLE";
        }
      });
    },
    beforeSend(candidate) {
      return guard(() => {
        if (!contains || !candidate || rows.get(candidate.id) !== candidate.row || !candidate.row.started) return "UNAVAILABLE";
        return candidate.row.terminal === undefined ? "NO_TERMINAL" : candidate.row.terminal;
      }) ?? "UNAVAILABLE";
    },
    finish(candidate, beforeSend) {
      const value = guard(() => {
        if (!contains || !candidate || rows.get(candidate.id) !== candidate.row || !candidate.row.started) return "NETWORK_UNAVAILABLE";
        if (candidate.row.terminal === "FINISHED") return "NETWORK_FINISHED_BY_CATCH";
        if (candidate.row.terminal === "FAILED") {
          const timing = beforeSend === "FAILED" ? "FAILED_BEFORE_SEND"
            : beforeSend === "NO_TERMINAL" ? "NO_TERMINAL_BEFORE_SEND" : undefined;
          return timing && candidate.row.failure ? "NETWORK_FAILED_BY_CATCH_" + timing + "_" + candidate.row.failure : "NETWORK_UNAVAILABLE";
        }
        return "NETWORK_NO_TERMINAL_BY_CATCH";
      });
      stop();
      return value ?? "NETWORK_UNAVAILABLE";
    },
    stop,
  };
}

export function bindOnboardingPageGate({ context, page, mode, expectedEmail, memberPath }) {
  requireOnboardingDefaultDenial();
  const policy = loadOnboardingBuildPolicy();
  need(context && page.context() === context && page.url() === "about:blank" && ["app", "login", "recovery"].includes(mode));
  need(typeof expectedEmail === "string" && /^[a-z0-9+_.-]+@example\.test$/.test(expectedEmail));
  return (async () => {
    let cdp, frameId, armed = false, closing = false, contextClosed = false, cdpClosed = false, invalid = false;
    let events = 0, authPost = 0, authPreflight = 0, verifyHref = null, verifyUsed = false, initialVerify = null, callbackReached = false;
    let acceptanceCloseOutcome = "UNAVAILABLE";
    let firstInvalidWasAppFavicon = false;
    let firstInvalidReason = "UNAVAILABLE";
    let firstMissingJobPhase, firstMissingJobTerminal;
    const observeFirstInvalid = mode === "app" && expectedEmail === "era-seven-day-capture-20261204@example.test";
    const latchInvalid = reason => {
      if (!invalid && observeFirstInvalid) firstInvalidReason = firstAdminRenderInvalidReasons.includes(reason) ? reason : "UNAVAILABLE";
      invalid = true;
    };
    const pending = new Set(), fetchIds = new Set(), network = new Map();
    let recoveryDecision = "NO_RECOVER_CANDIDATE", recoveryPauses = 0;
    let recoveryPredicate = { method: "UNAVAILABLE", reason: "NO_RECOVER_CANDIDATE" };
    const count = () => { if (++events > 8192) { latchInvalid("EVENT_BUDGET"); return false; } return true; };
    const waitFor = async predicate => {
      const by = performance.now() + 1200;
      while (!predicate() && performance.now() < by) await delay(10);
      return predicate();
    };
    const within = (promise, continueWait) => {
      let timeout;
      return Promise.race([promise, new Promise((_, reject) => {
        timeout = setTimeout(() => {
          const error = guardError();
          if (continueWait) continueWait.deadlineError = error;
          reject(error);
        }, 1200);
      })]).finally(() => clearTimeout(timeout));
    };
    context.on("close", () => { contextClosed = true; if (!closing) latchInvalid("UNEXPECTED_CONTEXT_CLOSE"); });
    try {
      cdp = await within(context.newCDPSession(page));
      const continueErrorBinding = observeFirstInvalid ? bindContinueErrorSource(context, cdp) : undefined;
      cdp.on("close", () => { cdpClosed = true; if (!closing) latchInvalid("UNEXPECTED_CDP_CLOSE"); });
      frameId = (await within(cdp.send("Page.getFrameTree")))?.frameTree?.frame?.id;
      need(typeof frameId === "string" && frameId.length > 0);
      const bootstrapTerminal = observeFirstInvalid ? observeBootstrapTerminalAtCatch(frameId) : undefined;
      const outsideStaticTerminal = observeFirstInvalid ? observeOutsideStaticScriptTerminalAtCatch(frameId) : undefined;
      cdp.on("Network.requestWillBeSent", event => {
        if (!count()) return;
        const url = parsed(event.request?.url);
        bootstrapTerminal?.request(event, url);
        outsideStaticTerminal?.request(event, url);
        const fromOwnedVerify = verifyHref !== null && event.redirectResponse?.url === verifyHref
          && [302, 303].includes(event.redirectResponse.status);
        const fixedPreflight = mode === "recovery" && isFirstAdminRecoveryPreflightRecord(event, expectedEmail)
          || mode === "login" && isFirstAdminLoginPreflightRecord(event, expectedEmail);
        if ((event.frameId !== frameId && !fixedPreflight) || (url?.origin !== AUTH && !isRecoveryCallback(url) && !fromOwnedVerify)) return;
        if (typeof event.requestId !== "string") { latchInvalid("NETWORK_ID_REJECTED"); return; }
        network.set(event.requestId, { requestId: event.requestId, loaderId: event.loaderId,
          method: event.request.method, url: event.request.url, redirected: event.redirectResponse !== undefined,
          fromOwnedVerify });
      });
      if (bootstrapTerminal) {
        cdp.on("Network.loadingFinished", event => {
          bootstrapTerminal.terminal(event, "FINISHED");
          outsideStaticTerminal?.terminal(event, "FINISHED");
        });
        cdp.on("Network.loadingFailed", event => {
          bootstrapTerminal.terminal(event, "FAILED");
          outsideStaticTerminal?.terminal(event, "FAILED");
        });
      }
      await within(cdp.send("Network.enable"));
      const networkMatch = async event => {
        if (typeof event.networkId !== "string") return null;
        await waitFor(() => invalid || network.get(event.networkId)?.url === event.request.url);
        const record = network.get(event.networkId);
        return record?.url === event.request.url && record.method === event.request.method ? record : null;
      };
      cdp.on("Fetch.requestPaused", event => {
        let taskCommand = "UNAVAILABLE";
        let continueWait, bootstrapCandidate, outsideRequestKind, outsideStaticCandidate, outsideStaticBeforeSend;
        const task = (async () => {
          const id = event.requestId;
          if (typeof id !== "string" || fetchIds.has(id)) { latchInvalid("FETCH_ID_REJECTED"); return; }
          fetchIds.add(id);
          const url = parsed(event.request?.url);
          outsideStaticCandidate = outsideStaticTerminal?.paused(event, url);
          const recoveryInvalidAtEntry = invalid;
          let allow = count() && !closing && !invalid && armed && event.frameId === frameId && url
            && event.responseStatusCode === undefined && event.responseErrorReason === undefined;
          const recoveryEntryAllowed = Boolean(allow);
          let recoveryMatch = "NOT_CHECKED";
          let recoveryDirect = false;
          let appFaviconPolicyRefused = false;
          if (allow && url.origin === AUTH) {
            const recoveryNetwork = await networkMatch(event);
            const direct = recoveryNetwork?.redirected === false && event.redirectedRequestId === undefined;
            recoveryMatch = typeof event.networkId !== "string" ? "NETWORK_ID_ABSENT"
              : recoveryNetwork === null ? "NETWORK_MATCH_ABSENT"
                : direct ? "MATCHED" : "REDIRECT_BINDING_REFUSED";
            recoveryDirect = direct;
            if (direct && mode === "recovery" && !verifyUsed && verifyHref === event.request.url
                && event.request.method === "GET" && event.resourceType === "Document" && isProviderVerify(url)) {
              verifyUsed = true;
              initialVerify = { id, networkId: event.networkId, loaderId: network.get(event.networkId)?.loaderId };
              allow = true;
            } else {
              allow = direct && onboardingAuthRequestAllowed(event.request, mode, expectedEmail)
                && (event.request.method === "OPTIONS" ? ++authPreflight === 1 : ++authPost === 1);
            }
          } else if (allow && url.origin === APP && (isRecoveryCallback(url)
              || (verifyUsed && !callbackReached && event.resourceType === "Document"))) {
            const linked = event.redirectedRequestId !== undefined
              ? event.redirectedRequestId === initialVerify?.id
              : initialVerify && (await networkMatch(event))?.fromOwnedVerify === true
                && event.networkId === initialVerify.networkId && network.get(event.networkId)?.loaderId === initialVerify.loaderId
                && initialVerify.loaderId === initialVerify.networkId;
            allow = isRecoveryCallback(url) && mode === "recovery" && verifyUsed && !callbackReached && event.resourceType === "Document"
              && event.request.method === "GET" && Boolean(linked);
            if (allow) callbackReached = true;
          } else if (allow) {
            allow = url.origin === APP && onboardingAppRequestAllowed(event.request, policy, memberPath);
            appFaviconPolicyRefused = allow === false && url.origin === APP
              && event.request.method === "GET" && url.pathname === "/favicon.ico";
          }
          // Read-only classification in the existing owned frame; does not change allow/abort.
          try {
            if (armed && !closing && mode === "recovery" && event.frameId === frameId
                && url?.origin === AUTH && url.pathname === "/auth/v1/recover") {
              recoveryPauses = Math.min(3, recoveryPauses + 1);
              recoveryDecision = recoveryPauses > 2 ? "UNAVAILABLE" : classifyOwnedRecoveryGuardDecision(event.request, expectedEmail, {
                direct: recoveryDirect, countAllowed: event.request.method === "OPTIONS" ? authPreflight === 1 : authPost === 1,
                allowed: allow && !invalid && !closing,
              });
              if (expectedEmail === "era-seven-day-capture-20261204@example.test") recoveryPredicate = {
                method: ["OPTIONS", "POST"].includes(event.request.method) ? event.request.method : "UNAVAILABLE",
                reason: recoveryPauses > 2 ? "UNAVAILABLE" : classifyFirstAdminRecoveryPredicate({
                  decision: recoveryDecision, invalidAtEntry: recoveryInvalidAtEntry, entryAllowed: recoveryEntryAllowed,
                  match: recoveryMatch, countAllowed: event.request.method === "OPTIONS" ? authPreflight === 1 : authPost === 1,
                }),
              };
            }
          } catch { recoveryDecision = "UNAVAILABLE"; }
          if (allow && !invalid && !closing) {
            taskCommand = "CONTINUE";
            const errorBinding = continueErrorBinding && continueBindingIsCurrent(context, cdp, continueErrorBinding)
              ? continueErrorBinding : undefined;
            bootstrapCandidate = bootstrapTerminal?.paused(event, url);
            if (bootstrapCandidate === "OUTSIDE_BOOTSTRAP_COHORT") {
              outsideRequestKind = classifyFirstAdminOutsideRequest(event, url, {closing, armed, frameId, memberPath});
            }
            outsideStaticBeforeSend = outsideStaticTerminal?.beforeSend(outsideStaticCandidate);
            const send = cdp.send("Fetch.continueRequest", { requestId: id });
            if (observeFirstInvalid) continueWait = { deadlineError: undefined, errorBinding };
            await within(send, continueWait);
          }
          else {
            if (mode === "app" && expectedEmail === "era-seven-day-capture-20261204@example.test"
                && appFaviconPolicyRefused && !invalid && !closing) firstInvalidWasAppFavicon = true;
            const firstRefusal = !invalid && observeFirstInvalid
              ? classifyFirstAdminRenderFetchRefusal(event, url, {closing, armed, frameId, memberPath}) : "UNAVAILABLE";
            latchInvalid(firstRefusal);
            taskCommand = "FAIL";
            await within(cdp.send("Fetch.failRequest", { requestId: id, errorReason: "BlockedByClient" }));
          }
        })().catch(error => {
          if (taskCommand === "CONTINUE" && observeFirstInvalid) {
            let reason = "CONTINUE_WAIT_UNAVAILABLE";
            if (continueWait?.deadlineError !== undefined && error === continueWait.deadlineError) {
              reason = "CONTINUE_LOCAL_DEADLINE";
            } else if (continueWait && error !== null && (typeof error === "object" || typeof error === "function")) {
              reason = continueErrorReason(error, context, cdp, continueWait.errorBinding);
            }
            // Snapshot only the first qualified reply on this owned task; do not alter its failure.
            if (!invalid && reason === "CONTINUE_SEND_NO_INTERCEPTION_JOB") {
              firstMissingJobPhase = !closing ? "BEFORE_BEGIN_CLOSE"
                : contextClosed || cdpClosed ? "AFTER_OWNED_CLOSE_EVENT" : "AFTER_BEGIN_CLOSE_NO_OWNED_CLOSE_EVENT";
              if (firstMissingJobPhase === "BEFORE_BEGIN_CLOSE") {
                firstMissingJobTerminal = bootstrapTerminal?.finish(bootstrapCandidate) ?? "UNAVAILABLE";
                if (firstMissingJobTerminal === "OUTSIDE_BOOTSTRAP_COHORT") {
                  firstMissingJobTerminal += "_" + (outsideRequestKinds.includes(outsideRequestKind) ? outsideRequestKind : "UNAVAILABLE");
                  if (outsideRequestKind === "STATIC_SCRIPT_GET") {
                    firstMissingJobTerminal += "_" + (outsideStaticTerminal?.finish(outsideStaticCandidate, outsideStaticBeforeSend) ?? "NETWORK_UNAVAILABLE");
                  }
                }
              }
            }
            latchInvalid(reason);
          } else {
            latchInvalid(taskCommand === "CONTINUE" ? "CONTINUE_COMMAND_REJECTED" : taskCommand === "FAIL" ? "FAIL_COMMAND_REJECTED" : "FETCH_TASK_FAILURE");
          }
        });
        pending.add(task);
        task.then(() => pending.delete(task));
      });
      await within(cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }], handleAuthRequests: false }));
      armed = true;
      return {
        firstAdminRecoveryPredicate() {
          return !closing && armed && expectedEmail === "era-seven-day-capture-20261204@example.test"
            && ["OPTIONS", "POST", "UNAVAILABLE"].includes(recoveryPredicate.method) && firstAdminPredicateReasons.includes(recoveryPredicate.reason)
            ? { method: recoveryPredicate.method, reason: recoveryPredicate.reason } : { method: "UNAVAILABLE", reason: "UNAVAILABLE" };
        },
        recoveryGuardDecision() { return !closing && armed && recoveryGuardDecisions.includes(recoveryDecision) ? recoveryDecision : "UNAVAILABLE"; },
        async allowOwnedRecovery(href) {
          need(armed && !closing && !invalid && mode === "recovery" && verifyHref === null && isProviderVerify(parsed(href)));
          verifyHref = href;
        },
        bindFirstAdminBootstrapTerminalCohort(contains) { bootstrapTerminal?.bind(contains); outsideStaticTerminal?.bind(contains); },
        firstAdminAcceptanceCloseOutcome() {
          if (mode !== "app" || expectedEmail !== "era-seven-day-capture-20261204@example.test") return "UNAVAILABLE";
          return acceptanceCloseOutcome === "INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB" && firstMissingJobPhase
            ? acceptanceCloseOutcome + "_" + firstMissingJobPhase + (firstMissingJobTerminal ? "_" + firstMissingJobTerminal : "")
            : acceptanceCloseOutcome;
        },
        beginClose() { closing = true; armed = false; bootstrapTerminal?.stop(); outsideStaticTerminal?.stop(); },
        async requireClosed() {
          const observeAcceptance = mode === "app" && expectedEmail === "era-seven-day-capture-20261204@example.test";
          if (observeAcceptance) acceptanceCloseOutcome = "SETTLEMENT_PENDING";
          const settled = closing && await waitFor(() => contextClosed && cdpClosed && pending.size === 0);
          if (observeAcceptance) acceptanceCloseOutcome = "BUILD_POLICY_PENDING";
          loadOnboardingBuildPolicy();
          const nativeAuth = mode === "app" || authPost === 1 && authPreflight === 1;
          const valid = settled && !invalid && nativeAuth && (verifyHref === null || (verifyUsed && callbackReached));
          if (observeAcceptance) acceptanceCloseOutcome = valid ? "VALID" : !settled ? "SETTLEMENT_REFUSED"
            : invalid ? (firstInvalidWasAppFavicon ? "INVALID_APP_FAVICON_POLICY_REFUSED" : firstAdminRenderInvalidReasons.includes(firstInvalidReason) ? `INVALID_${firstInvalidReason}` : "INVALID_REFUSED")
            : "OTHER_REFUSED";
          if (!valid) invalid = true;
          verifyHref = null;
          network.clear();
          fetchIds.clear();
          need(valid);
        },
      };
    } catch { closing = true; armed = false; throw guardError(); }
  })();
}

export function armOwnedOnboardingPage(input) {
  requireOnboardingGuardAdmission();
  return bindOnboardingPageGate(input);
}
