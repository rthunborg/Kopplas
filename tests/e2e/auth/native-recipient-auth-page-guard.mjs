import { setTimeout as delay } from "node:timers/promises";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { requireOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";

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
    /** @type {"NOT_OBSERVED" | "ADMITTED" | "REFUSED" | "UNAVAILABLE" | "REFUSED_PRIOR_INVALID_EVENT_BUDGET" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CONTEXT_CLOSE" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CDP_CLOSE" | "REFUSED_PRIOR_INVALID_NETWORK_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL" | "REFUSED_PRIOR_INVALID_FETCH_TASK_FAILURE" | "REFUSED_PRIOR_INVALID_UNAVAILABLE" | "REFUSED_EVENT_BUDGET" | "REFUSED_LIFECYCLE" | "REFUSED_POLICY_FALLBACK" | "REFUSED_UNAVAILABLE"} */
    let issuerAdminNavigation = "NOT_OBSERVED";
    /** @type {"EVENT_BUDGET" | "UNEXPECTED_CONTEXT_CLOSE" | "UNEXPECTED_CDP_CLOSE" | "NETWORK_ID_REJECTED" | "FETCH_ID_REJECTED" | "FETCH_REFUSAL" | "FETCH_TASK_FAILURE" | "UNAVAILABLE"} */
    let firstInvalid = "UNAVAILABLE";
    // Record only the first existing invalid transition; never changes whether/when invalid latches.
    const latchInvalid = reason => { if (!invalid) firstInvalid = reason; invalid = true; };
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
        if ((event.frameId !== frameId && !issuerPreflight) || (url?.origin !== AUTH && !isRecoveryCallback(url) && !fromOwnedVerify)) return;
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
          if (mode === "login" && /^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(expectedEmail)
              && event.frameId === frameId && event.resourceType === "Document" && event.request.method === "GET"
              && event.request.url === APP + "/admin/users" && event.responseStatusCode === undefined && event.responseErrorReason === undefined) {
            if (issuerAdminNavigation !== "NOT_OBSERVED") issuerAdminNavigation = "UNAVAILABLE";
            else if (allow && !invalid && !closing) issuerAdminNavigation = "ADMITTED";
            else if (invalidAtEntry) issuerAdminNavigation = `REFUSED_PRIOR_INVALID_${firstInvalidAtEntry}`;
            else if (thisEventExceededBudget) issuerAdminNavigation = "REFUSED_EVENT_BUDGET";
            else if (closing || !armed) issuerAdminNavigation = "REFUSED_LIFECYCLE";
            else if (!allow) issuerAdminNavigation = "REFUSED_POLICY_FALLBACK";
            else issuerAdminNavigation = "REFUSED_UNAVAILABLE";
          }
          if (allow && !invalid && !closing) await within(cdp.send("Fetch.continueRequest", { requestId: id }));
          else {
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
        beginClose() { closing = true; armed = false; },
        async requireClosed() {
          const settled = closing && await waitFor(() => contextClosed && cdpClosed && pending.size === 0);
          loadOnboardingBuildPolicy();
          const nativeAuth = mode === "app" || authPost === 1 && authPreflight === 1;
          const valid = settled && !invalid && nativeAuth && (verifyHref === null || (verifyUsed && callbackReached));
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
