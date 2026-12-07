/** Inactive on import. Existing reviewed controller supplies its own connected Chromium. */
import { createServer } from 'node:http';

const MAX_EVENTS = 32;
export const FIXED_REFUSAL_SITES = Object.freeze(["LISTENER_CALLBACK", "LISTENER_SINK", "LISTENER_PROVIDER", "NEW_CONTEXT", "ROUTE_WEBSOCKET", "ROUTE_REGISTER", "NEW_PAGE", "PAGE_BLANK_CHECK", "NEW_CDP", "FRAME_TREE", "FRAME_ID_CHECK", "NETWORK_ENABLE", "FETCH_ENABLE", "ALLOW_CHECK", "DENY_CHECK", "POPUP_EVALUATE", "POPUP_WAIT", "POPUP_CHECK", "SUBFRAME_EVALUATE", "SUBFRAME_WAIT", "SUBFRAME_CHECK", "BODY_CHECK_REGISTER", "CONTEXT_CLOSE", "CONTEXT_CLOSED_CHECK", "SESSION_CLOSE_WAIT", "PENDING_DRAIN", "PENDING_EMPTY_CHECK", "GLOBAL_CONTEXT_CLOSE", "LISTENER_CLOSE", "FINAL_CHECKS", "FINAL_ARRIVALS", "ROUTE_FRAME", "ROUTE_ABORT_CAP", "ROUTE_CONTINUE", "ROUTE_ABORT_DENIED", "FETCH_PAUSE_GUARD", "FETCH_CONTINUE_INITIAL", "FETCH_REDIRECT_JOIN", "FETCH_CONTINUE_ALLOWED", "FETCH_FAIL_REDIRECT", "FETCH_FAIL_DENIED", "FETCH_FAIL_OTHER", "COMPLETE_CHECK"]);
/** Fixed enum-only sticky observations; never reads an Error or changes a throw. */
export function createFixedProbeDiscriminator() {
  const stages = new Set(['LISTENERS', 'ALLOW', 'LOCAL_DENY', 'SINK_DENY', 'COMPLETE']);
  const sites = new Set(FIXED_REFUSAL_SITES);
  const phases = { firstPrimary: new Set(['SETUP', 'NAVIGATION', 'POPUP', 'SUBFRAME', 'FINAL_CHECK']),
    firstTracked: new Set(['ROUTE', 'FETCH']), firstCleanup: new Set(['CLEANUP']) };
  const slots = { firstPrimary: null, firstTracked: null, firstCleanup: null };
  const note = (slot, stage, phase, site, duringCleanup) => {
    if (slots[slot] !== null || !stages.has(stage) || !phases[slot].has(phase) || !sites.has(site)
      || slot === 'firstTracked' && typeof duringCleanup !== 'boolean') return false;
    slots[slot] = Object.freeze({ stage, phase, site, ...(slot === 'firstTracked' ? { duringCleanup } : {}) });
    return true;
  };
  return Object.freeze({
    primary: (stage, phase, site) => note('firstPrimary', stage, phase, site),
    tracked: (stage, phase, site, closing) => note('firstTracked', stage, phase, site, closing),
    cleanup: (stage, site) => note('firstCleanup', stage, 'CLEANUP', site),
    snapshot: () => Object.freeze({ schemaVersion: 1, ...slots }),
  });
}

const need = value => { if (!value) throw Error('FIXED_FETCH_PROBE_REFUSED'); };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const bounded = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('FIXED_FETCH_PROBE_DEADLINE')), ms);
  })]).finally(() => clearTimeout(timer));
};

async function listener(handler, owned) {
  const server = createServer(handler), abort = new AbortController();
  const sockets = new Set();
  server.on('connection', socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  server.on('clientError', (_error, socket) => socket.destroy());
  const resource = {
    origin: null,
    async close() {
      const closed = new Promise((resolve, reject) => server.close(error => {
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error); else resolve();
      }));
      if (!server.listening) abort.abort();
      try { await bounded(closed, 750); }
      catch {
        // Force only owned sockets for failure cleanup, never for a passing proof.
        abort.abort();
        for (const socket of sockets) socket.destroy();
        throw Error('FIXED_FETCH_LISTENER_UNSETTLED');
      }
      abort.abort();
      await new Promise(resolve => setImmediate(resolve));
      need(!server.listening && sockets.size === 0);
    },
  };
  // Enrol before listen, including a failed or uncertain setup.
  owned.push(resource);
  await bounded(new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port: 0, host: '127.0.0.1', signal: abort.signal }, resolve);
  }), 750);
  const address = server.address();
  need(address && typeof address === 'object' && address.address === '127.0.0.1'
    && Number.isInteger(address.port) && address.port >= 1024 && address.port <= 65535);
  resource.origin = `http://127.0.0.1:${address.port}`;
  return resource;
}

export function nativeRedirectLink(event, initialFetch, initialNetwork, redirectNetwork) {
  if (!event || !initialFetch || typeof initialFetch.requestId !== 'string' || initialFetch.requestId.length === 0
    || event.resourceType !== 'Document' || event.frameId !== initialFetch.frameId
    || event.responseStatusCode !== undefined || event.responseErrorReason !== undefined
    || event.request?.method !== 'GET' || event.request.url !== initialFetch.destination) return null;
  if (event.redirectedRequestId !== undefined)
    return event.redirectedRequestId === initialFetch.requestId ? 'FETCH_REDIRECT_ID' : null;
  if (!initialNetwork || !redirectNetwork || typeof initialFetch.networkId !== 'string'
    || event.networkId !== initialFetch.networkId || initialNetwork.requestId !== initialFetch.networkId
    || initialNetwork.loaderId !== initialNetwork.requestId
    || redirectNetwork.requestId !== initialNetwork.requestId || redirectNetwork.loaderId !== initialNetwork.loaderId) return null;
  return 'NETWORK_REDIRECT_JOIN';
}

/** No launcher, connect, external target, supplied URL, headers, token or response rewriting. */
export async function runFixedRedirectGuardProbes(browser) {
  need(browser && browser.isConnected() && browser.browserType().name() === 'chromium');
  const contexts = new Set();
  const owned = [];
  const arrivals = { provider: 0, callback: 0, localDenied: 0, sink: 0, other: 0 };
  const rows = [], finalChecks = [];
  const discriminator = createFixedProbeDiscriminator();
  let primaryPhase = 'SETUP', primarySite = 'LISTENER_CALLBACK';
  let fault = 'NONE';
  const fail = code => { if (fault === 'NONE') fault = code; throw Error('FIXED_FETCH_PROBE_REFUSED'); };
  const must = (value, code = 'GUARD_EVIDENCE_UNAVAILABLE') => { if (!value) fail(code); };
  let destination = null, provider, callback, sink;
  let stage = 'LISTENERS', failure = false, contextsClosed = false, listenersClosed = false;
  let uncertainContext = false;
  const absolute = performance.now() + 7000;
  const left = () => { const ms = absolute - performance.now(); must(ms > 0, 'DEADLINE'); return Math.min(1200, ms); };
  const pollUntil = async (predicate, ms, code) => {
    const until = Math.min(absolute, performance.now() + ms);
    while (!predicate()) {
      const remaining = until - performance.now();
      must(remaining > 0, code);
      await delay(Math.min(10, remaining));
    }
  };
  const html = '<!doctype html><title>Fixed synthetic probe</title><link rel="icon" href="data:,">';
  try {
    // Each listener is enrolled before listen; finally closes every enrolled listener.
    callback = await listener((request, response) => {
      if (request.method === 'GET' && request.url === '/auth/invite/confirm') arrivals.callback++;
      else arrivals.other++;
      response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }); response.end(html);
    }, owned);
    primarySite = 'LISTENER_SINK';
    sink = await listener((_request, response) => { arrivals.sink++; response.writeHead(204); response.end(); }, owned);
    primarySite = 'LISTENER_PROVIDER';
    provider = await listener((request, response) => {
      if (request.method === 'GET' && request.url === '/auth/v1/verify' && destination) {
        arrivals.provider++; response.writeHead(302, { Location: destination, 'Cache-Control': 'no-store' });
      } else {
        if (request.url === '/__guard_denied_local__') arrivals.localDenied++; else arrivals.other++;
        response.writeHead(204);
      }
      response.end();
    }, owned);

    const allowed = value => {
      if (typeof value !== 'string' || value.length > 512) return false;
      try {
        const u = new URL(value);
        return !u.username && !u.password && !u.search && !u.hash
          && ((u.origin === provider.origin && u.pathname === '/auth/v1/verify')
            || (u.origin === callback.origin && u.pathname === '/auth/invite/confirm'));
      } catch { return false; }
    };
    for (const mode of ['ALLOW', 'LOCAL_DENY', 'SINK_DENY']) {
      stage = mode;
      destination = mode === 'ALLOW' ? callback.origin + '/auth/invite/confirm'
        : mode === 'LOCAL_DENY' ? provider.origin + '/__guard_denied_local__' : sink.origin + '/captured';
      primaryPhase = 'SETUP'; primarySite = 'NEW_CONTEXT';
      uncertainContext = true;
      const context = await bounded(browser.newContext({ viewport: { width: 360, height: 640 },
        serviceWorkers: 'block', acceptDownloads: false, ignoreHTTPSErrors: false,
        storageState: { cookies: [], origins: [] } }), left());
      contexts.add(context); uncertainContext = false;
      let page = null, cdp = null, armed = false, closing = false, frameId = null, invalid = false;
      let events = 0, contextDenied = 0, fetchDenied = 0, rootAllowed = 0;
      let initialFetch = null, initialNetwork = null, networkRedirect = null, linkedDenied = 0, linkKind = null;
      let contextClosed = false, sessionDisconnected = false;
      context.on('close', () => { contextClosed = true; });
      let popupDenied = 0, subframeDenied = 0;
      const ids = new Set(), pending = new Set();
      const checkCap = () => { if (++events > MAX_EVENTS) { invalid = true; if (fault === 'NONE') fault = 'EVENT_CAP'; return false; } return true; };
      const tracked = task => {
        const settled = task.catch(() => { invalid = true; if (fault === 'NONE') fault = 'GUARD_OPERATION_UNAVAILABLE'; });
        pending.add(settled); settled.then(() => pending.delete(settled)); return settled;
      };
      try {
        primarySite = 'ROUTE_WEBSOCKET';
        await context.routeWebSocket(/.*/, route => { invalid = true; route.close(); });
        primarySite = 'ROUTE_REGISTER';
        await context.route('**/*', route => tracked((async () => {
          let routeSite = 'ROUTE_FRAME';
          try {
          if (!checkCap()) { contextDenied++; routeSite = 'ROUTE_ABORT_CAP'; await route.abort('blockedbyclient'); return; }
          let eligible = false, deniedTarget = 'UNKNOWN';
          try {
            const request = route.request(), frame = request.frame();
            const framePage = frame.page();
            need(framePage && framePage.context() === context);
            if (request.url() === destination && framePage !== page) deniedTarget = 'POPUP';
            else if (request.url() === destination && framePage === page && frame !== page.mainFrame()) deniedTarget = 'SUBFRAME';
            eligible = !closing && !invalid && armed && framePage === page && frame === page.mainFrame()
              && request.method() === 'GET' && allowed(request.url());
          } catch {
            // No initial request frame guess or URL-only identity fallback.
            invalid = true; if (fault === 'NONE') fault = 'FRAME_IDENTITY_UNAVAILABLE';
          }
          if (eligible) { routeSite = 'ROUTE_CONTINUE'; await route.continue(); }
          else {
            contextDenied++;
            if (deniedTarget === 'POPUP') popupDenied++;
            if (deniedTarget === 'SUBFRAME') subframeDenied++;
            routeSite = 'ROUTE_ABORT_DENIED';
            await route.abort('blockedbyclient');
          }
          } catch (error) { discriminator.tracked(mode, 'ROUTE', routeSite, closing); throw error; }
        })()));
        primarySite = 'NEW_PAGE';
        page = await bounded(context.newPage(), left());
        primarySite = 'PAGE_BLANK_CHECK';
        need(page.url() === 'about:blank');
        primarySite = 'NEW_CDP';
        cdp = await bounded(context.newCDPSession(page), left());
        primarySite = 'FRAME_TREE';
        const tree = await bounded(cdp.send('Page.getFrameTree'), left());
        primarySite = 'FRAME_ID_CHECK';
        frameId = tree?.frameTree?.frame?.id; need(typeof frameId === 'string' && frameId.length > 0);
        cdp.on('close', () => { sessionDisconnected = true; if (!closing) invalid = true; });
        cdp.on('Network.requestWillBeSent', event => {
          if (!checkCap()) return;
          if (event.type !== 'Document' || event.frameId !== frameId || event.request?.method !== 'GET') return;
          const url = event.request?.url;
          if (url === provider.origin + '/auth/v1/verify' && event.redirectResponse === undefined) {
            if (initialNetwork !== null || typeof event.requestId !== 'string' || event.requestId !== event.loaderId) invalid = true;
            else initialNetwork = { requestId: event.requestId, loaderId: event.loaderId };
          } else if (url === destination && event.redirectResponse?.url === provider.origin + '/auth/v1/verify'
            && event.redirectResponse.status === 302) {
            if (networkRedirect !== null) invalid = true;
            else networkRedirect = { requestId: event.requestId, loaderId: event.loaderId };
          }
        });
        primarySite = 'NETWORK_ENABLE';
        await bounded(cdp.send('Network.enable'), left());
        cdp.on('Fetch.requestPaused', event => {
          tracked((async () => {
            let fetchSite = 'FETCH_PAUSE_GUARD';
            try {
            must(checkCap() && typeof event.requestId === 'string' && !ids.has(event.requestId));
            ids.add(event.requestId);
            const rootDocument = !closing && !invalid && armed && event.frameId === frameId && event.resourceType === 'Document'
              && event.responseStatusCode === undefined && event.responseErrorReason === undefined
              && event.request?.method === 'GET';
            const url = event.request?.url;
            if (rootDocument && url === provider.origin + '/auth/v1/verify' && event.redirectedRequestId === undefined) {
              must(initialFetch === null);
              initialFetch = { requestId: event.requestId, networkId: event.networkId, frameId, destination };
              rootAllowed++; fetchSite = 'FETCH_CONTINUE_INITIAL'; await cdp.send('Fetch.continueRequest', { requestId: event.requestId });
              return;
            }
            if (rootDocument && url === destination && initialFetch !== null) {
              // Prefer the actual native Fetch redirect edge. Missing field needs a strict Network join.
              if (event.redirectedRequestId === undefined) {
                fetchSite = 'FETCH_REDIRECT_JOIN';
                await pollUntil(() => invalid || initialNetwork !== null && networkRedirect !== null, left(), 'REDIRECT_LINK_UNAVAILABLE');
              }
              linkKind = nativeRedirectLink(event, initialFetch, initialNetwork, networkRedirect);
              if (linkKind === null || invalid) {
                invalid = true; if (fault === 'NONE') fault = 'REDIRECT_LINK_UNAVAILABLE';
                fetchSite = 'FETCH_FAIL_REDIRECT';
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
                return;
              }
              if (mode === 'ALLOW' && allowed(url)) {
                rootAllowed++; fetchSite = 'FETCH_CONTINUE_ALLOWED'; await cdp.send('Fetch.continueRequest', { requestId: event.requestId });
              } else {
                fetchDenied++; linkedDenied++; fetchSite = 'FETCH_FAIL_DENIED';
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
              }
              return;
            }
            invalid = true; fetchSite = 'FETCH_FAIL_OTHER';
            await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
            } catch (error) { discriminator.tracked(mode, 'FETCH', fetchSite, closing); throw error; }
          })());
        });
        primarySite = 'FETCH_ENABLE';
        await bounded(cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }], handleAuthRequests: false }), left());
        armed = true;
        let arrived = false;
        try {
          const response = await page.goto(provider.origin + '/auth/v1/verify', { waitUntil: 'domcontentloaded', timeout: left() });
          arrived = response?.status() === 200 && page.url() === callback.origin + '/auth/invite/confirm';
        } catch { /* Expected negative is checked against native pause and server counts. */ }
        primaryPhase = 'NAVIGATION'; primarySite = mode === 'ALLOW' ? 'ALLOW_CHECK' : 'DENY_CHECK';
        if (mode === 'ALLOW') must(arrived && rootAllowed === 2 && contextDenied === 0 && fetchDenied === 0 && linkKind !== null);
        else {
          must(!arrived && linkedDenied === 1 && linkKind !== null);
          // Restore a browser-local document after the denied navigation before evaluating the probes.
          primaryPhase = 'POPUP'; primarySite = 'PAGE_BLANK_CHECK';
          await page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: left() });
          const initiator = (await bounded(cdp.send('Page.getFrameTree'), left()))?.frameTree?.frame;
          must(!invalid && page.url() === 'about:blank' && initiator?.url === 'about:blank' && initiator.id === frameId);
          const gateBefore = popupDenied;
          primaryPhase = 'POPUP'; primarySite = 'POPUP_EVALUATE';
          const popupMs = left();
          await bounded(page.evaluate(url => { window.open(url, '_blank'); }, destination), popupMs);
          primaryPhase = 'POPUP'; primarySite = 'POPUP_WAIT';
          await pollUntil(() => invalid || popupDenied > gateBefore, left(), 'GUARD_EVIDENCE_UNAVAILABLE');
          primarySite = 'POPUP_CHECK';
          must(!invalid);
          primaryPhase = 'SUBFRAME'; primarySite = 'SUBFRAME_CHECK';
          const gateAfterPopup = subframeDenied;
          primaryPhase = 'SUBFRAME'; primarySite = 'SUBFRAME_EVALUATE';
          const subframeMs = left();
          await bounded(page.evaluate(url => { const frame = document.createElement('iframe'); frame.src = url; document.body.appendChild(frame); }, destination), subframeMs);
          primaryPhase = 'SUBFRAME'; primarySite = 'SUBFRAME_WAIT';
          await pollUntil(() => invalid || subframeDenied > gateAfterPopup, left(), 'GUARD_EVIDENCE_UNAVAILABLE');
          primarySite = 'SUBFRAME_CHECK';
          must(!invalid);
        }
        // Save checks by reference; final verdict occurs only after all teardown and listener closure.
        primarySite = 'BODY_CHECK_REGISTER';
        finalChecks.push(() => { try { must(!invalid && pending.size === 0 && contextClosed && sessionDisconnected
          && initialFetch !== null && linkKind !== null && (mode === 'ALLOW'
            ? rootAllowed === 2 && fetchDenied === 0 && contextDenied === 0
            : linkedDenied === 1 && popupDenied >= 1 && subframeDenied >= 1), 'SETTLEMENT_UNAVAILABLE');
        } catch (error) { discriminator.primary(mode, 'FINAL_CHECK', 'FINAL_CHECKS'); throw error; } });
      } catch (error) {
        discriminator.primary(stage, primaryPhase, primarySite);
        throw error;
      } finally {
        let cleanupSite = 'CONTEXT_CLOSE';
        try {
        // Never disable Fetch or detach it while leaving the page live.
        closing = true;
        await bounded(context.close(), 1000);
        contexts.delete(context);
        cleanupSite = 'CONTEXT_CLOSED_CHECK';
        must(contextClosed && !browser.contexts().includes(context), 'SETTLEMENT_UNAVAILABLE');
        cleanupSite = 'SESSION_CLOSE_WAIT';
        await pollUntil(() => sessionDisconnected, 500, 'SETTLEMENT_UNAVAILABLE');
        cleanupSite = 'PENDING_DRAIN';
        await bounded(Promise.all([...pending]), 500);
        await new Promise(resolve => setImmediate(resolve));
        cleanupSite = 'PENDING_EMPTY_CHECK';
        must(pending.size === 0, 'SETTLEMENT_UNAVAILABLE');
        } catch (error) { discriminator.cleanup(stage, cleanupSite); throw error; }
      }
      rows.push({ id: mode });
    }
    primaryPhase = 'FINAL_CHECK'; primarySite = 'COMPLETE_CHECK';
    need(rows.length === 3 && browser.isConnected());
    contextsClosed = true;
  } catch {
    if (discriminator.snapshot().firstPrimary === null && discriminator.snapshot().firstCleanup === null)
      discriminator.primary(stage, primaryPhase, primarySite);
    failure = true; if (fault === 'NONE') fault = 'GUARD_OPERATION_UNAVAILABLE';
  }
  finally {
    for (const context of contexts) { try { await bounded(context.close(), 500); contexts.delete(context); } catch { discriminator.cleanup(stage, 'GLOBAL_CONTEXT_CLOSE'); failure = true; if (fault === 'NONE') fault = 'SETTLEMENT_UNAVAILABLE'; } }
    contextsClosed = !uncertainContext && contexts.size === 0;
    let closed = 0;
    for (const server of owned.reverse()) { try { await server.close(); closed++; } catch { discriminator.cleanup(stage, 'LISTENER_CLOSE'); failure = true; if (fault === 'NONE') fault = 'SETTLEMENT_UNAVAILABLE'; } }
    listenersClosed = owned.length === 3 && closed === 3;
  }
  // Includes any late route/CDP callbacks and server IO during teardown. No earlier zero-count pass.
  try {
    if (!failure) {
      primaryPhase = 'FINAL_CHECK'; primarySite = 'FINAL_CHECKS';
      for (const check of finalChecks) check();
      primarySite = 'FINAL_ARRIVALS';
      must(finalChecks.length === 3 && arrivals.provider === 3 && arrivals.callback === 1
        && arrivals.localDenied === 0 && arrivals.sink === 0 && arrivals.other === 0);
    }
  } catch { discriminator.primary(stage, primaryPhase, primarySite); failure = true; }
  const observed = !failure && contextsClosed && listenersClosed && rows.length === 3;
  return { kind: 'ERA_FIXED_THREE_REDIRECT_PROBES_V3', status: observed ? 'OBSERVED' : 'UNAVAILABLE',
    stage: observed ? 'COMPLETE' : stage, fault: observed ? 'NONE' : fault, scenarios: rows.length, positiveProviderToCallback: observed,
    samePortPathDenied: observed, outsideOriginDenied: observed, popupAndSubframeInitialDenied: observed,
    localDeniedArrivals: arrivals.localDenied, externalSinkArrivals: arrivals.sink,
    contextsClosed, listenersClosed, originalProviderRedirects: true,
    sourceRuntimeBinding: 'EXISTING_CONTROLLER_REQUIRED', applicationAcceptance: 0, discriminator: discriminator.snapshot() };
}

// There is deliberately no executable entry, browser connection, launch or resource action.