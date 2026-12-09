import { setTimeout as delay } from "node:timers/promises";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { requireOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";

const APP = "https://localhost:58343";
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

// Only the enrolled synthetic issuer's password-login preflight may lack a Network frame.
// Retention grants nothing: the original Fetch frame, networkId, POST email and counters still decide.
export function isIssuerLoginPreflightRecord(event, expectedEmail) {
  try {
    return typeof expectedEmail === "string"
      && /^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(expectedEmail)
      && event?.frameId === undefined && event.loaderId === ""
      && event.initiator?.type === "preflight" && event.initiator.url === event.request?.url
      && event.redirectResponse === undefined && event.request?.method === "OPTIONS"
      && onboardingAuthRequestAllowed(event.request, "login", expectedEmail);
  } catch { return false; }
}

// This selected renewal recipient uses the same native frameless CORS preflight shape.
// Retention alone grants no transport: the original owned Fetch/network pair still decides.
export function isRenewalRecoveryPreflightRecord(event, expectedEmail) {
  try {
    return expectedEmail === "era-password-admin-reset-20261207@example.test"
      && event?.frameId === undefined && event.loaderId === ""
      && event.initiator?.type === "preflight" && event.initiator.url === event.request?.url
      && event.redirectResponse === undefined && event.request?.method === "OPTIONS"
      && onboardingAuthRequestAllowed(event.request, "recovery", expectedEmail);
  } catch { return false; }
}

// Only the selected renewal recipient's password-login native preflight is retained.
// Original owned Fetch correlation, directness, POST identity and counters still decide.
export function isRenewalRecipientLoginPreflightRecord(event, expectedEmail) {
  try {
    return expectedEmail === "era-password-admin-reset-20261207@example.test"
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

export function bindOnboardingPageGate({ context, page, mode, expectedEmail, memberPath }) {
  requireOnboardingDefaultDenial();
  const policy = loadOnboardingBuildPolicy();
  need(context && page.context() === context && page.url() === "about:blank" && ["app", "login", "recovery"].includes(mode));
  need(typeof expectedEmail === "string" && /^[a-z0-9+_.-]+@example\.test$/.test(expectedEmail));
  return (async () => {
    let cdp, frameId, armed = false, closing = false, contextClosed = false, cdpClosed = false, invalid = false;
    let events = 0, authPost = 0, authPreflight = 0, verifyHref = null, verifyUsed = false, initialVerify = null, callbackReached = false;
    /** @type {"NOT_OBSERVED" | "ADMITTED" | "REFUSED" | "UNAVAILABLE" | "REFUSED_PRIOR_INVALID_EVENT_BUDGET" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CONTEXT_CLOSE" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CDP_CLOSE" | "REFUSED_PRIOR_INVALID_NETWORK_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL" | "REFUSED_PRIOR_INVALID_FETCH_TASK_FAILURE" | "REFUSED_PRIOR_INVALID_UNAVAILABLE" | "REFUSED_EVENT_BUDGET" | "REFUSED_LIFECYCLE" | "REFUSED_POLICY_FALLBACK" | "REFUSED_UNAVAILABLE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_LIFECYCLE_GATE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_FOREIGN_FRAME" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_RESPONSE_STAGE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_INVALID_URL" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_NOTIFICATIONS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LOGIN" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LANDING" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_ADMIN_USERS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_MEMBER_DETAIL" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FIXED_AUTH_ROUTE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_OTHER_PATH" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_OPTIONS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_POST" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_OTHER" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_OUTSIDE_ORIGIN" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_UNAVAILABLE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_OTHER_METHOD"} */
    let issuerAdminNavigation = "NOT_OBSERVED";
    /** @type {typeof issuerAdminNavigation} */
    let recipientAdminNavigation = "NOT_OBSERVED";
    /** @type {"EVENT_BUDGET" | "UNEXPECTED_CONTEXT_CLOSE" | "UNEXPECTED_CDP_CLOSE" | "NETWORK_ID_REJECTED" | "FETCH_ID_REJECTED" | "FETCH_REFUSAL" | "FETCH_TASK_FAILURE" | "UNAVAILABLE"} */
    let firstInvalid = "UNAVAILABLE";
    /** @type {"LIFECYCLE_GATE" | "FOREIGN_FRAME" | "RESPONSE_STAGE" | "INVALID_URL" | "APP_STATIC_NAMESPACE_QUERY" | "APP_STATIC_NAMESPACE" | "APP_NOTIFICATIONS" | "APP_LOGIN" | "APP_LANDING" | "APP_ADMIN_USERS" | "APP_MEMBER_DETAIL" | "APP_FIXED_AUTH_ROUTE" | "APP_OTHER_PATH" | "AUTH_PASSWORD_OPTIONS" | "AUTH_PASSWORD_POST" | "AUTH_OTHER" | "OUTSIDE_ORIGIN" | "UNAVAILABLE" | "APP_CUSTOMERS_GET_EMPTY" | "APP_CUSTOMERS_GET_RSC" | "APP_CUSTOMERS_GET_OTHER_QUERY" | "APP_CUSTOMERS_OTHER_METHOD" | "APP_CALCULATIONS_GET_EMPTY" | "APP_CALCULATIONS_GET_RSC" | "APP_CALCULATIONS_GET_OTHER_QUERY" | "APP_CALCULATIONS_OTHER_METHOD" | "APP_QUOTES_GET_EMPTY" | "APP_QUOTES_GET_RSC" | "APP_QUOTES_GET_OTHER_QUERY" | "APP_QUOTES_OTHER_METHOD" | "APP_JOBS_GET_EMPTY" | "APP_JOBS_GET_RSC" | "APP_JOBS_GET_OTHER_QUERY" | "APP_JOBS_OTHER_METHOD" | "APP_SCHEDULING_GET_EMPTY" | "APP_SCHEDULING_GET_RSC" | "APP_SCHEDULING_GET_OTHER_QUERY" | "APP_SCHEDULING_OTHER_METHOD" | "APP_TIME_REPORTS_GET_EMPTY" | "APP_TIME_REPORTS_GET_RSC" | "APP_TIME_REPORTS_GET_OTHER_QUERY" | "APP_TIME_REPORTS_OTHER_METHOD" | "APP_FILES_GET_EMPTY" | "APP_FILES_GET_RSC" | "APP_FILES_GET_OTHER_QUERY" | "APP_FILES_OTHER_METHOD" | "APP_SETTINGS_GET_EMPTY" | "APP_SETTINGS_GET_RSC" | "APP_SETTINGS_GET_OTHER_QUERY" | "APP_SETTINGS_OTHER_METHOD" | "APP_FAVICON_GET_EMPTY" | "APP_FAVICON_GET_RSC" | "APP_FAVICON_GET_OTHER_QUERY" | "APP_FAVICON_OTHER_METHOD"} */
    let firstFetchRefusal = "UNAVAILABLE";
    // Record only the first existing invalid transition; never changes whether/when invalid latches.
    /** @type {"BEFORE_BEGIN_CLOSE" | "AT_OR_AFTER_BEGIN_CLOSE" | undefined} */
    let firstInvalidClosePhase;
    const latchInvalid = reason => {
      if (!invalid) {
        firstInvalid = reason;
        firstInvalidClosePhase = closing ? "AT_OR_AFTER_BEGIN_CLOSE" : "BEFORE_BEGIN_CLOSE";
      }
      invalid = true;
    };
    const pending = new Set(), fetchIds = new Set(), network = new Map();
    const count = () => { if (++events > 8192) { latchInvalid("EVENT_BUDGET"); return false; } return true; };
    const waitFor = async predicate => {
      const by = performance.now() + 1200;
      while (!predicate() && performance.now() < by) await delay(10);
      return predicate();
    };
    const within = promise => {
      let timeout;
      return Promise.race([promise, new Promise((_, reject) => { timeout = setTimeout(() => reject(guardError()), 1200); })])
        .finally(() => clearTimeout(timeout));
    };
    context.on("close", () => { contextClosed = true; if (!closing) latchInvalid("UNEXPECTED_CONTEXT_CLOSE"); });
    try {
      cdp = await within(context.newCDPSession(page));
      cdp.on("close", () => { cdpClosed = true; if (!closing) latchInvalid("UNEXPECTED_CDP_CLOSE"); });
      frameId = (await within(cdp.send("Page.getFrameTree")))?.frameTree?.frame?.id;
      need(typeof frameId === "string" && frameId.length > 0);
      cdp.on("Network.requestWillBeSent", event => {
        if (!count()) return;
        const url = parsed(event.request?.url);
        const fromOwnedVerify = verifyHref !== null && event.redirectResponse?.url === verifyHref
          && [302, 303].includes(event.redirectResponse.status);
        const issuerPreflight = mode === "login" && isIssuerLoginPreflightRecord(event, expectedEmail);
        const renewalPreflight = mode === "recovery" && isRenewalRecoveryPreflightRecord(event, expectedEmail);
        const recipientLoginPreflight = mode === "login" && isRenewalRecipientLoginPreflightRecord(event, expectedEmail);
        if ((event.frameId !== frameId && !issuerPreflight && !renewalPreflight && !recipientLoginPreflight) || (url?.origin !== AUTH && !isRecoveryCallback(url) && !fromOwnedVerify)) return;
        if (typeof event.requestId !== "string") { latchInvalid("NETWORK_ID_REJECTED"); return; }
        network.set(event.requestId, { requestId: event.requestId, loaderId: event.loaderId,
          method: event.request.method, url: event.request.url, redirected: event.redirectResponse !== undefined,
          fromOwnedVerify });
      });
      await within(cdp.send("Network.enable"));
      const networkMatch = async event => {
        if (typeof event.networkId !== "string") return null;
        await waitFor(() => invalid || network.get(event.networkId)?.url === event.request.url);
        const record = network.get(event.networkId);
        return record?.url === event.request.url && record.method === event.request.method ? record : null;
      };
      cdp.on("Fetch.requestPaused", event => {
        const task = (async () => {
          const id = event.requestId;
          if (typeof id !== "string" || fetchIds.has(id)) { latchInvalid("FETCH_ID_REJECTED"); return; }
          fetchIds.add(id);
          const url = parsed(event.request?.url);
          const invalidAtEntry = invalid, firstInvalidAtEntry = firstInvalid;
          let allow = count() && !closing && !invalid && armed && event.frameId === frameId && url
            && event.responseStatusCode === undefined && event.responseErrorReason === undefined;
          const thisEventExceededBudget = events > 8192;
          if (allow && url.origin === AUTH) {
            const direct = (await networkMatch(event))?.redirected === false && event.redirectedRequestId === undefined;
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
          }
          // Diagnostic only: this is local permission, never a response or navigation result.
          const navigationTarget = mode === "login" && /^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(expectedEmail) ? "ISSUER"
            : mode === "login" && expectedEmail === "era-password-admin-reset-20261207@example.test" ? "RECIPIENT" : undefined;
          if (navigationTarget
              && event.frameId === frameId && event.resourceType === "Document" && event.request.method === "GET"
              && event.request.url === APP + "/admin/users" && event.responseStatusCode === undefined && event.responseErrorReason === undefined) {
            const previous = navigationTarget === "ISSUER" ? issuerAdminNavigation : recipientAdminNavigation;
            let decision;
            if (previous !== "NOT_OBSERVED") decision = "UNAVAILABLE";
            else if (allow && !invalid && !closing) decision = "ADMITTED";
            else if (invalidAtEntry) decision = firstInvalidAtEntry === "FETCH_REFUSAL"
              ? `REFUSED_PRIOR_INVALID_FETCH_REFUSAL_${firstFetchRefusal}` : `REFUSED_PRIOR_INVALID_${firstInvalidAtEntry}`;
            else if (thisEventExceededBudget) decision = "REFUSED_EVENT_BUDGET";
            else if (closing || !armed) decision = "REFUSED_LIFECYCLE";
            else if (!allow) decision = "REFUSED_POLICY_FALLBACK";
            else decision = "REFUSED_UNAVAILABLE";
            if (navigationTarget === "ISSUER") issuerAdminNavigation = decision;
            else recipientAdminNavigation = decision;
          }
          if (allow && !invalid && !closing) await within(cdp.send("Fetch.continueRequest", { requestId: id }));
          else {
            // Once at the original first refusal; fixed source families only, no policy/body read.
            if (!invalid && mode === "login" && (/^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(expectedEmail) || expectedEmail === "era-password-admin-reset-20261207@example.test")) {
              try {
                if (closing || !armed) firstFetchRefusal = "LIFECYCLE_GATE";
                else if (event.frameId !== frameId) firstFetchRefusal = "FOREIGN_FRAME";
                else if (event.responseStatusCode !== undefined || event.responseErrorReason !== undefined) firstFetchRefusal = "RESPONSE_STAGE";
                else if (!url) firstFetchRefusal = "INVALID_URL";
                else if (url.origin === APP) {
                  if (url.pathname.startsWith("/_next/static/")) firstFetchRefusal = url.search ? "APP_STATIC_NAMESPACE_QUERY" : "APP_STATIC_NAMESPACE";
                  else if (url.pathname === "/api/notifications") firstFetchRefusal = "APP_NOTIFICATIONS";
                  else if (url.pathname === "/login") firstFetchRefusal = "APP_LOGIN";
                  else if (["/", "/dashboard", "/my-day"].includes(url.pathname)) firstFetchRefusal = "APP_LANDING";
                  else if (url.pathname === "/admin/users") firstFetchRefusal = "APP_ADMIN_USERS";
                  else if (typeof memberPath === "string" && url.pathname === memberPath) firstFetchRefusal = "APP_MEMBER_DETAIL";
                  else if (["/invite/accept", "/password/reset", "/auth/invite/confirm", "/password/update", "/auth/admin-recovery", "/auth/admin-recovery/confirm", "/password/admin-recovery"].includes(url.pathname)) firstFetchRefusal = "APP_FIXED_AUTH_ROUTE";
                  else if (url.pathname === "/customers") firstFetchRefusal = event.request.method !== "GET" ? "APP_CUSTOMERS_OTHER_METHOD"
                    : !url.search ? "APP_CUSTOMERS_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_CUSTOMERS_GET_RSC" : "APP_CUSTOMERS_GET_OTHER_QUERY";
                  else if (url.pathname === "/calculations") firstFetchRefusal = event.request.method !== "GET" ? "APP_CALCULATIONS_OTHER_METHOD"
                    : !url.search ? "APP_CALCULATIONS_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_CALCULATIONS_GET_RSC" : "APP_CALCULATIONS_GET_OTHER_QUERY";
                  else if (url.pathname === "/quotes") firstFetchRefusal = event.request.method !== "GET" ? "APP_QUOTES_OTHER_METHOD"
                    : !url.search ? "APP_QUOTES_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_QUOTES_GET_RSC" : "APP_QUOTES_GET_OTHER_QUERY";
                  else if (url.pathname === "/jobs") firstFetchRefusal = event.request.method !== "GET" ? "APP_JOBS_OTHER_METHOD"
                    : !url.search ? "APP_JOBS_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_JOBS_GET_RSC" : "APP_JOBS_GET_OTHER_QUERY";
                  else if (url.pathname === "/scheduling") firstFetchRefusal = event.request.method !== "GET" ? "APP_SCHEDULING_OTHER_METHOD"
                    : !url.search ? "APP_SCHEDULING_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_SCHEDULING_GET_RSC" : "APP_SCHEDULING_GET_OTHER_QUERY";
                  else if (url.pathname === "/time-reports") firstFetchRefusal = event.request.method !== "GET" ? "APP_TIME_REPORTS_OTHER_METHOD"
                    : !url.search ? "APP_TIME_REPORTS_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_TIME_REPORTS_GET_RSC" : "APP_TIME_REPORTS_GET_OTHER_QUERY";
                  else if (url.pathname === "/files") firstFetchRefusal = event.request.method !== "GET" ? "APP_FILES_OTHER_METHOD"
                    : !url.search ? "APP_FILES_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_FILES_GET_RSC" : "APP_FILES_GET_OTHER_QUERY";
                  else if (url.pathname === "/settings") firstFetchRefusal = event.request.method !== "GET" ? "APP_SETTINGS_OTHER_METHOD"
                    : !url.search ? "APP_SETTINGS_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_SETTINGS_GET_RSC" : "APP_SETTINGS_GET_OTHER_QUERY";
                  else if (url.pathname === "/favicon.ico") firstFetchRefusal = event.request.method !== "GET" ? "APP_FAVICON_OTHER_METHOD"
                    : !url.search ? "APP_FAVICON_GET_EMPTY"
                    : url.searchParams.size === 1 && url.searchParams.has("_rsc") ? "APP_FAVICON_GET_RSC" : "APP_FAVICON_GET_OTHER_QUERY";
                  else firstFetchRefusal = "APP_OTHER_PATH";
                } else if (url.origin === AUTH) {
                  firstFetchRefusal = url.pathname === "/auth/v1/token" && url.searchParams.size === 1 && url.searchParams.get("grant_type") === "password"
                    ? (event.request.method === "OPTIONS" ? "AUTH_PASSWORD_OPTIONS" : event.request.method === "POST" ? "AUTH_PASSWORD_POST" : "AUTH_OTHER")
                    : "AUTH_OTHER";
                } else firstFetchRefusal = "OUTSIDE_ORIGIN";
              } catch { firstFetchRefusal = "UNAVAILABLE"; }
            }
            latchInvalid("FETCH_REFUSAL");
            await within(cdp.send("Fetch.failRequest", { requestId: id, errorReason: "BlockedByClient" }));
          }
        })().catch(() => { latchInvalid("FETCH_TASK_FAILURE"); });
        pending.add(task);
        task.then(() => pending.delete(task));
      });
      await within(cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }], handleAuthRequests: false }));
      armed = true;
      return {
        async allowOwnedRecovery(href) {
          need(armed && !closing && !invalid && mode === "recovery" && verifyHref === null && isProviderVerify(parsed(href)));
          verifyHref = href;
        },
        issuerAdminNavigation() { return issuerAdminNavigation; },
        recipientAdminNavigation() { return recipientAdminNavigation; },
        beginClose() { closing = true; armed = false; },
        async requireClosed(recordFailure, includeFirstRefusalFamily = false) {
          let failure = "POST_SAVE_FRESH_CLOSE_UNAVAILABLE";
          try {
            const settled = closing && await waitFor(() => contextClosed && cdpClosed && pending.size === 0);
            failure = "POST_SAVE_FRESH_CLOSE_GUARD_BUILD_POLICY";
            loadOnboardingBuildPolicy();
            failure = "POST_SAVE_FRESH_CLOSE_UNAVAILABLE";
            const nativeAuth = mode === "app" || authPost === 1 && authPreflight === 1;
            const valid = settled && !invalid && nativeAuth && (verifyHref === null || (verifyUsed && callbackReached));
            if (!valid) {
              if (!settled) failure = "POST_SAVE_FRESH_CLOSE_GUARD_SETTLEMENT";
              else if (invalid) {
                failure = recordFailure && firstInvalidClosePhase !== undefined
                  ? (includeFirstRefusalFamily && mode === "login"
                      && expectedEmail === "era-password-admin-reset-20261207@example.test"
                      && firstInvalidClosePhase === "BEFORE_BEGIN_CLOSE" && firstInvalid === "FETCH_REFUSAL"
                    ? `POST_SAVE_FRESH_CLOSE_GUARD_INVALID_BEFORE_BEGIN_CLOSE_FETCH_REFUSAL:${firstFetchRefusal}`
                    : `POST_SAVE_FRESH_CLOSE_GUARD_INVALID_${firstInvalidClosePhase}_${firstInvalid}`)
                  : "POST_SAVE_FRESH_CLOSE_GUARD_INVALID";
              }
              else if (!nativeAuth) failure = "POST_SAVE_FRESH_CLOSE_GUARD_NATIVE_AUTH";
              invalid = true;
            }
            verifyHref = null;
            network.clear();
            fetchIds.clear();
            need(valid);
          } catch (error) {
            try { recordFailure?.(failure); } catch { /* Preserve native closure. */ }
            throw error;
          }
        },
      };
    } catch { closing = true; armed = false; throw guardError(); }
  })();
}

export function armOwnedOnboardingPage(input) {
  requireOnboardingGuardAdmission();
  return bindOnboardingPageGate(input);
}
