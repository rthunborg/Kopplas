/** Inactive on import. Existing reviewed controller supplies its own connected Chromium. */
import { createServer } from 'node:http';

const MAX_EVENTS = 32;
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
    sink = await listener((_request, response) => { arrivals.sink++; response.writeHead(204); response.end(); }, owned);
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
        await context.routeWebSocket(/.*/, route => { invalid = true; route.close(); });
        await context.route('**/*', route => tracked((async () => {
          if (!checkCap()) { contextDenied++; await route.abort('blockedbyclient'); return; }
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
          if (eligible) await route.continue();
          else {
            contextDenied++;
            if (deniedTarget === 'POPUP') popupDenied++;
            if (deniedTarget === 'SUBFRAME') subframeDenied++;
            await route.abort('blockedbyclient');
          }
        })()));
        page = await bounded(context.newPage(), left());
        need(page.url() === 'about:blank');
        cdp = await bounded(context.newCDPSession(page), left());
        const tree = await bounded(cdp.send('Page.getFrameTree'), left());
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
        await bounded(cdp.send('Network.enable'), left());
        cdp.on('Fetch.requestPaused', event => {
          tracked((async () => {
            must(checkCap() && typeof event.requestId === 'string' && !ids.has(event.requestId));
            ids.add(event.requestId);
            const rootDocument = !closing && !invalid && armed && event.frameId === frameId && event.resourceType === 'Document'
              && event.responseStatusCode === undefined && event.responseErrorReason === undefined
              && event.request?.method === 'GET';
            const url = event.request?.url;
            if (rootDocument && url === provider.origin + '/auth/v1/verify' && event.redirectedRequestId === undefined) {
              must(initialFetch === null);
              initialFetch = { requestId: event.requestId, networkId: event.networkId, frameId, destination };
              rootAllowed++; await cdp.send('Fetch.continueRequest', { requestId: event.requestId });
              return;
            }
            if (rootDocument && url === destination && initialFetch !== null) {
              // Prefer the actual native Fetch redirect edge. Missing field needs a strict Network join.
              if (event.redirectedRequestId === undefined) {
                await pollUntil(() => invalid || initialNetwork !== null && networkRedirect !== null, left(), 'REDIRECT_LINK_UNAVAILABLE');
              }
              linkKind = nativeRedirectLink(event, initialFetch, initialNetwork, networkRedirect);
              if (linkKind === null || invalid) {
                invalid = true; if (fault === 'NONE') fault = 'REDIRECT_LINK_UNAVAILABLE';
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
                return;
              }
              if (mode === 'ALLOW' && allowed(url)) {
                rootAllowed++; await cdp.send('Fetch.continueRequest', { requestId: event.requestId });
              } else {
                fetchDenied++; linkedDenied++;
                await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
              }
              return;
            }
            invalid = true;
            await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
          })());
        });
        await bounded(cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }], handleAuthRequests: false }), left());
        armed = true;
        let arrived = false;
        try {
          const response = await page.goto(provider.origin + '/auth/v1/verify', { waitUntil: 'domcontentloaded', timeout: left() });
          arrived = response?.status() === 200 && page.url() === callback.origin + '/auth/invite/confirm';
        } catch { /* Expected negative is checked against native pause and server counts. */ }
        if (mode === 'ALLOW') must(arrived && rootAllowed === 2 && contextDenied === 0 && fetchDenied === 0 && linkKind !== null);
        else {
          must(!arrived && linkedDenied === 1 && linkKind !== null);
          const gateBefore = popupDenied;
          const popupMs = left();
          await bounded(page.evaluate(url => { window.open(url, '_blank'); }, destination), popupMs);
          await pollUntil(() => invalid || popupDenied > gateBefore, left(), 'GUARD_EVIDENCE_UNAVAILABLE');
          must(!invalid);
          const gateAfterPopup = subframeDenied;
          const subframeMs = left();
          await bounded(page.evaluate(url => { const frame = document.createElement('iframe'); frame.src = url; document.body.appendChild(frame); }, destination), subframeMs);
          await pollUntil(() => invalid || subframeDenied > gateAfterPopup, left(), 'GUARD_EVIDENCE_UNAVAILABLE');
          must(!invalid);
        }
        // Save checks by reference; final verdict occurs only after all teardown and listener closure.
        finalChecks.push(() => must(!invalid && pending.size === 0 && contextClosed && sessionDisconnected
          && initialFetch !== null && linkKind !== null && (mode === 'ALLOW'
            ? rootAllowed === 2 && fetchDenied === 0 && contextDenied === 0
            : linkedDenied === 1 && popupDenied >= 1 && subframeDenied >= 1), 'SETTLEMENT_UNAVAILABLE'));
      } finally {
        // Never disable Fetch or detach it while leaving the page live.
        closing = true;
        await bounded(context.close(), 1000);
        contexts.delete(context);
        must(contextClosed && !browser.contexts().includes(context), 'SETTLEMENT_UNAVAILABLE');
        await pollUntil(() => sessionDisconnected, 500, 'SETTLEMENT_UNAVAILABLE');
        await bounded(Promise.all([...pending]), 500);
        await new Promise(resolve => setImmediate(resolve));
        must(pending.size === 0, 'SETTLEMENT_UNAVAILABLE');
      }
      rows.push({ id: mode });
    }
    need(rows.length === 3 && browser.isConnected());
    contextsClosed = true;
  } catch { failure = true; if (fault === 'NONE') fault = 'GUARD_OPERATION_UNAVAILABLE'; }
  finally {
    for (const context of contexts) { try { await bounded(context.close(), 500); contexts.delete(context); } catch { failure = true; if (fault === 'NONE') fault = 'SETTLEMENT_UNAVAILABLE'; } }
    contextsClosed = !uncertainContext && contexts.size === 0;
    let closed = 0;
    for (const server of owned.reverse()) { try { await server.close(); closed++; } catch { failure = true; if (fault === 'NONE') fault = 'SETTLEMENT_UNAVAILABLE'; } }
    listenersClosed = owned.length === 3 && closed === 3;
  }
  // Includes any late route/CDP callbacks and server IO during teardown. No earlier zero-count pass.
  try {
    if (!failure) {
      for (const check of finalChecks) check();
      must(finalChecks.length === 3 && arrivals.provider === 3 && arrivals.callback === 1
        && arrivals.localDenied === 0 && arrivals.sink === 0 && arrivals.other === 0);
    }
  } catch { failure = true; }
  const observed = !failure && contextsClosed && listenersClosed && rows.length === 3;
  return { kind: 'ERA_FIXED_THREE_REDIRECT_PROBES_V2', status: observed ? 'OBSERVED' : 'UNAVAILABLE',
    stage: observed ? 'COMPLETE' : stage, fault: observed ? 'NONE' : fault, scenarios: rows.length, positiveProviderToCallback: observed,
    samePortPathDenied: observed, outsideOriginDenied: observed, popupAndSubframeInitialDenied: observed,
    localDeniedArrivals: arrivals.localDenied, externalSinkArrivals: arrivals.sink,
    contextsClosed, listenersClosed, originalProviderRedirects: true,
    sourceRuntimeBinding: 'EXISTING_CONTROLLER_REQUIRED', applicationAcceptance: 0 };
}

// There is deliberately no executable entry, browser connection, launch or resource action.