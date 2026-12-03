/** Exact create-only P-6 diagnostic. Module imports have no runtime side effects. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readlink, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
const requireHere = createRequire(import.meta.url);


const bridgeModule = (() => {
'use strict';

const LIMIT = 32;
const PHASES = Object.freeze(['BASELINE', 'FAULT', 'RECOVERY']);
const REFUSALS = Object.freeze(['OWNER', 'ORDER', 'NAVIGATION', 'UNBOUND', 'OLD_LOADER', 'ALIAS', 'UNSUPPORTED', 'LIMIT', 'CALLBACK', 'COMPLETION', 'OPERATIONS', 'CLEANUP']);
const fail = () => { throw Error('P6_PRIVATE_REFUSED'); };
const object = value => value !== null && typeof value === 'object';
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 256;

function exactMapper(api) {
  const connection = api?._connection;
  if (!connection || connection.isRemote() || connection._closedError || typeof connection.toImpl !== 'function') fail();
  const dispatch = connection.toImpl(connection);
  const live = () => !connection._closedError && !connection.isRemote() && connection.toImpl(connection) === dispatch;
  if (!dispatch || !live() || connection._objects?.get(api._guid) !== api || api._channel?._object !== api) fail();
  return {
    live,
    get(value, type, Class) {
      if (!live() || !object(value) || value._connection !== connection || value._type !== type || value._wasCollected
          || connection._objects.get(value._guid) !== value || value._channel?._object !== value) fail();
      const entry = dispatch._dispatcherByGuid.get(value._guid);
      if (!entry || entry.connection !== dispatch || entry._type !== type || entry._disposed
          || connection.toImpl(value) !== entry._object || dispatch.existingDispatcher(entry._object) !== entry
          || (Class && !(entry._object instanceof Class))) fail();
      return entry._object;
    },
  };
}

function createBridge({ api, page, server, target }) {
  const map = exactMapper(api);
  const implementation = map.get(page, 'Page', server.Page);
  const context = map.get(page.context(), 'BrowserContext');
  const publicFrame = page.mainFrame();
  const frame = map.get(publicFrame, 'Frame');
  const delegate = implementation.delegate;
  const renderer = delegate?._mainFrameSession;
  const session = renderer?._client;
  const manager = delegate?._networkManager;
  const owner = manager?._sessions.get(session);
  const frameId = frame?._id;
  if (!session || !owner?.isMain || owner.workerFrame || implementation.browserContext !== context || !token(frameId)
      || manager._page !== implementation || implementation.mainFrame() !== frame || renderer._targetId !== frameId
      || !token(frame._currentDocument?.documentId) || frame.url() !== target || page.url() !== target) fail();

  const rows = new Map(), byRequest = new WeakMap(), handled = new WeakSet();
  const phaseResults = [];
  const listeners = [];
  let active, refusal, closed = false, disposed = false;
  let previousLoader = frame._currentDocument.documentId;
  let stage = 0, pendingNav, rawFrames = 0;

  const reject = code => { refusal ??= code; return false; };
  const ownerStatus = () => {
    if (!map.live() || session._closed || session._crashed || session._connection?._closed
        || delegate._mainFrameSession !== renderer || renderer._client !== session
        || delegate._networkManager !== manager || manager._sessions.get(session) !== owner
        || implementation.isClosed() || implementation.mainFrame() !== frame || frame._id !== frameId
        || map.get(page.mainFrame(), 'Frame') !== frame || map.get(page.context(), 'BrowserContext') !== context) return 'OWNER';
    for (const [source, event, callback, originals] of listeners) {
      const current = source.listeners(event);
      const at = current.indexOf(callback);
      if (at === -1 || originals.some(original => current.indexOf(original) === -1 || current.indexOf(original) >= at)) return 'ORDER';
    }
    return 'VALID';
  };
  const requireOwner = () => {
    const status = ownerStatus();
    return status === 'VALID' ? true : reject(status);
  };

  function attach(source, event, run, originals = []) {
    const callback = value => {
      if (closed || refusal) return;
      try { if (requireOwner()) run(value); }
      catch { reject('CALLBACK'); }
    };
    source.on(event, callback);
    listeners.push([source, event, callback, originals]);
  }

  function getRow(id) {
    if (!token(id)) { reject('UNBOUND'); return; }
    const existing = rows.get(id);
    if (existing) return existing;
    if (rows.size === LIMIT) { reject('LIMIT'); return; }
    const row = { id, phase: active };
    rows.set(id, row);
    return row;
  }

  function capture(row) {
    if (!row.start || row.link) return;
    if (row.protocolInterception && !row.pause) return;
    const entry = manager._requestIdToRequest.get(row.id);
    if (!entry || entry.session !== session || entry._requestId !== row.id || !(entry.request instanceof server.Request)
        || entry.request.frame() !== frame || entry.request._context !== context || entry.request.serviceWorker()
        || entry.request.redirectedFrom() || entry.request.isNavigationRequest() !== row.isDocument) return reject('UNBOUND');
    if (row.pause && (entry._interceptionId !== row.pause || !entry._originalRequestRoute
        || entry._originalRequestRoute._session !== session || entry._originalRequestRoute._interceptionId !== row.pause)) return reject('UNBOUND');
    if (byRequest.has(entry.request)) return reject('ALIAS');
    row.link = Object.freeze({ request: entry.request, interception: entry._originalRequestRoute, loader: row.loader });
    byRequest.set(entry.request, row);
  }

  function isTargetFrame(frameValue, url) {
    if (url !== target) return false;
    if (!active || frameValue !== frameId) return reject('OWNER');
    return true;
  }

  function onStart(event) {
    const isDocument = event.type === 'Document';
    if (!isTargetFrame(event.frameId, event.request?.url) || (!isDocument && event.request?.method !== 'POST')) return;
    if (!token(event.loaderId) || event.redirectResponse || (isDocument && event.requestId !== event.loaderId)
        || (!isDocument && event.initiator?.type !== 'script')) return reject('UNSUPPORTED');
    const row = getRow(event.requestId);
    if (!row) return;
    if (row.start || row.phase !== active || (row.pause && row.isDocument !== isDocument)) return reject('ALIAS');
    Object.assign(row, { start: true, isDocument, loader: event.loaderId, protocolInterception: manager._protocolRequestInterceptionEnabled });
    capture(row);
  }

  function onPause(event) {
    const isDocument = event.resourceType === 'Document';
    if (!isTargetFrame(event.frameId, event.request?.url) || (!isDocument && event.request?.method !== 'POST')) return;
    if (event.redirectedRequestId || !token(event.requestId) || !manager._protocolRequestInterceptionEnabled) return reject('UNSUPPORTED');
    const row = getRow(event.networkId);
    if (!row) return;
    if (row.pause || row.phase !== active || (row.start && row.isDocument !== isDocument)) return reject('ALIAS');
    Object.assign(row, { pause: event.requestId, isDocument });
    capture(row);
  }

  function onTerminal(event, terminal) {
    const row = rows.get(event.requestId);
    if (!row) return;
    if (!row.link || row.terminal) return reject('UNBOUND');
    row.terminal = terminal;
  }

  function onInternal(event) {
    if (!active || pendingNav || event.error || !event.isPublic || event.url !== target) return reject('NAVIGATION');
    if (event.newDocument) {
      const request = event.newDocument.request;
      const row = request && byRequest.get(request);
      if (active.commit || event.newDocument !== frame._currentDocument || !row?.isDocument || row.phase !== active
          || row.loader !== event.newDocument.documentId || row.loader === previousLoader) return reject('NAVIGATION');
      pendingNav = { type: 'new', row };
    } else {
      if (!active.commit || active.commit.loader !== frame._currentDocument?.documentId) return reject('NAVIGATION');
      pendingNav = { type: 'same' };
    }
  }

  function onNativeNavigation(event, type) {
    const id = type === 'new' ? event.frame?.id : event.frameId;
    if (id !== frameId) {
      if (pendingNav || (type === 'new' && event.frame?.parentId === undefined)) reject('OWNER');
      return;
    }
    const nav = pendingNav;
    if (!nav || nav.type !== type) return reject('NAVIGATION');
    pendingNav = undefined;
    if (type === 'new') {
      if (event.type !== 'Navigation' || event.frame.loaderId !== nav.row.loader
          || event.frame.url !== target || event.frame.urlFragment || event.frame.unreachableUrl) return reject('NAVIGATION');
      active.commit = nav.row;
    } else {
      if (event.url !== target) return reject('NAVIGATION');
      active.same++;
    }
    if (active.expectedPublic.length === LIMIT) return reject('LIMIT');
    active.expectedPublic.push(nav);
  }

  function onPublicNavigation(event) {
    const current = active?.expectedPublic.shift();
    if (rawFrames === LIMIT) return reject('LIMIT');
    rawFrames++;
    if (!current || event.error || event.url !== target) return reject('NAVIGATION');
    if (current.type === 'same' ? event.newDocument !== undefined
        : !event.newDocument?.request?._object || map.get(event.newDocument.request._object, 'Request', server.Request) !== current.row.link.request) return reject('NAVIGATION');
    active.publicFrames++;
  }

  const managedNetwork = [
    ['Network.requestWillBeSent', onStart], ['Fetch.requestPaused', onPause],
    ['Network.loadingFinished', event => onTerminal(event, 'finished')],
    ['Network.loadingFailed', event => onTerminal(event, 'failed')],
    ['Network.requestServedFromCache', event => { if (rows.has(event.requestId)) reject('UNSUPPORTED'); }],
    ['Network.responseReceived', event => {
      if (rows.has(event.requestId) && (event.response?.fromServiceWorker || event.response?.fromDiskCache
          || event.response?.fromPrefetchCache)) reject('UNSUPPORTED');
    }],
  ];
  try {
    for (const [event, fn] of managedNetwork) {
      const originals = owner.eventListeners.filter(item => item.eventName === event && item.emitter === session).map(item => item.handler);
      if (originals.length !== 1 || typeof originals[0] !== 'function' || !session.listeners(event).includes(originals[0])) fail();
      attach(session, event, fn, originals);
    }
    for (const [event, type] of [['Page.frameNavigated', 'new'], ['Page.navigatedWithinDocument', 'same']]) {
      const originals = renderer._eventListeners.filter(item => item.eventName === event && item.emitter === session).map(item => item.handler);
      if (originals.length !== 1 || typeof originals[0] !== 'function' || !session.listeners(event).includes(originals[0])) fail();
      attach(session, event, value => onNativeNavigation(value, type), originals);
    }
    const internal = frame.listeners('internalnavigation');
    const publicListeners = publicFrame._channel.listeners('navigated');
    if (!internal.length || !publicListeners.length) fail();
    attach(frame, 'internalnavigation', onInternal, internal);
    attach(publicFrame._channel, 'navigated', onPublicNavigation, publicListeners);
    if (!requireOwner()) fail();
  } catch {
    close();
    fail();
  }

  function bridgeRow(request) {
    if (closed || refusal || !active || !requireOwner()) return undefined;
    if (pendingNav) { reject('NAVIGATION'); return undefined; }
    const actual = map.get(request, 'Request', server.Request);
    const row = byRequest.get(actual);
    if (!row?.link || row.phase !== active || !active.commit || frame.url() !== target
        || active.commit.loader !== frame._currentDocument?.documentId) {
      reject('UNBOUND'); return undefined;
    }
    if (row.loader !== active.commit.loader) { reject('OLD_LOADER'); return undefined; }
    return row;
  }

  function exactRoute(row, request, route) {
    const original = map.get(route, 'Route');
    return route.request() === request && original.request() === row.link.request && row.pause
      && original._delegate === row.link.interception && !row.terminal && original._handled === false;
  }

  function admit(request, route) {
    try {
      const row = bridgeRow(request);
      if (!row) return undefined;
      if (route) {
        if (!exactRoute(row, request, route) || handled.has(row.link.request)) { reject('ALIAS'); return undefined; }
        handled.add(row.link.request);
      }
      return Object.freeze({
        document: row === active.commit,
        terminal: () => row.terminal,
        revalidateAbort() {
          try {
            return active?.phase === 'FAULT' && route && bridgeRow(request) === row
              && exactRoute(row, request, route) || reject('UNBOUND');
          } catch { return reject('OWNER'); }
        },
      });
    } catch { reject('OWNER'); return undefined; }
  }

  function admitResponse(request, response) {
    try {
      const row = bridgeRow(request);
      if (!row) return undefined;
      const actual = map.get(response, 'Response', server.Response);
      if (response.request() !== request || actual.request() !== row.link.request
          || row.link.request._existingResponse() !== actual) {
        reject('COMPLETION'); return undefined;
      }
      const admittedPhase = active;
      return Object.freeze({ document: row === active.commit, terminal: () => row.terminal,
        observeTerminal() {
          try {
            if (closed || refusal || !active || active !== admittedPhase || pendingNav || ownerStatus() !== 'VALID') return 'UNAVAILABLE';
            const currentRequest = map.get(request, 'Request', server.Request);
            if (rows.get(row.id) !== row || byRequest.get(currentRequest) !== row || !row.link || row.phase !== active || !active.commit
                || frame.url() !== target || active.commit.loader !== frame._currentDocument?.documentId
                || row.loader !== active.commit.loader) return 'UNAVAILABLE';
            const currentResponse = map.get(response, 'Response', server.Response);
            if (response.request() !== request || currentRequest !== row.link.request || currentResponse.request() !== row.link.request
                || row.link.request._existingResponse() !== currentResponse) return 'UNAVAILABLE';
            return row.terminal === 'finished' ? 'FINISHED' : row.terminal === 'failed' ? 'FAILED'
              : row.terminal === undefined ? 'UNOBSERVED' : 'UNAVAILABLE';
          } catch { return 'UNAVAILABLE'; }
        },
      });
    } catch { reject('OWNER'); return undefined; }
  }

  function phaseComplete() {
    if (closed || refusal || !active || !active.commit || pendingNav || active.expectedPublic.length
        || active.publicFrames !== 1 + active.same || active.commit.loader !== frame._currentDocument?.documentId
        || [...rows.values()].some(row => row.phase === active && (!row.link || !row.terminal))) return false;
    if (!requireOwner()) return false;
    previousLoader = active.commit.loader;
    phaseResults.push(Object.freeze({ commit: 1, sameDocument: active.same }));
    active = undefined;
    return true;
  }

  function close() {
    if (closed) return disposed;
    closed = true;
    try {
      for (const [source, event, callback] of listeners) source.off(event, callback);
      disposed = listeners.every(([source, event, callback]) => !source.listeners(event).includes(callback));
      if (!disposed) reject('CLEANUP');
    } catch { reject('CLEANUP'); }
    rows.clear();
    active = undefined;
    pendingNav = undefined;
    return disposed;
  }

  return Object.freeze({
    begin(phase) {
      if (closed || refusal || active || phase !== PHASES[stage] || !requireOwner()) return reject('ORDER');
      stage++;
      active = { phase, commit: undefined, same: 0, publicFrames: 0, expectedPublic: [] };
      return true;
    },
    admit, admitResponse, phaseComplete, close,
    outcome: () => Object.freeze({ refusal: refusal ?? 'NONE', phases: [...phaseResults], rawFrames, disposed }),
  });
}

return Object.freeze({ PHASES, REFUSALS, LIMIT, exactMapper, createBridge });

})();

// Closed, non-text telemetry only. No browser/protocol owner or extra awaited work.
const EXECUTION_POINTS = Object.freeze({
  SETUP_OWN_CALCULATION: 'OPERATION_REGION', SETUP_TARGET: 'ASSERTION_REGION', ARM: 'OPERATION_REGION',
  BASELINE_BEGIN: 'ASSERTION_REGION', BASELINE_RELOAD: 'OPERATION_REGION', BASELINE_NAVIGATION_IDENTITY: 'ASSERTION_REGION',
  BASELINE_NAVIGATION_COMPLETION: 'ASSERTION_REGION', BASELINE_HEADER_READY: 'ASSERTION_REGION', BASELINE_TAX_READY: 'ASSERTION_REGION',
  BASELINE_TITLE_INPUT_ENABLED: 'ASSERTION_REGION', BASELINE_TITLE_SAVE_ENABLED: 'ASSERTION_REGION',
  BASELINE_TAX_INPUT_ENABLED: 'ASSERTION_REGION', BASELINE_TAX_SAVE_ENABLED: 'ASSERTION_REGION',
  BASELINE_SCOPE_RESPONSES: 'ASSERTION_REGION', BASELINE_ACTION_ID: 'ASSERTION_REGION',
  BASELINE_DRAIN: 'OPERATION_REGION', BASELINE_FINAL_GUARDS: 'ASSERTION_REGION', AFTER_BASELINE: 'UNKNOWN', UNKNOWN: 'UNKNOWN',
});
const EXECUTION_KEYS = ['capture','bodyOutcome','firstBodyFailure','baselineComplete','route','drain','caseListeners','bridgeListeners','pendingAtFailure','pendingAfterDrain','terminalAtFailure','terminalAfterDrain'];
export function p6OwnCaseListenersRemoved(page, request, response, failed) {
  if (typeof page?.listeners !== "function") throw Error("P6_CASE_LISTENERS_UNAVAILABLE");
  return [["request",request],["response",response],["requestfailed",failed]].every(([event,callback]) => {
    const listeners = page.listeners(event);
    if (!Array.isArray(listeners) || typeof callback !== "function") throw Error("P6_CASE_LISTENERS_UNAVAILABLE");
    return !listeners.includes(callback);
  });
}
const EXECUTIONS = new WeakSet();
const emptyExecution = () => Object.fromEntries(EXECUTION_KEYS.map((key,index) => [key, index === 0 ? 'UNAVAILABLE' : null]));
const TERMINAL_VALUES = ['FINISHED','FAILED','UNOBSERVED','UNAVAILABLE'];
const AWAIT_VALUES = ['PENDING','RESOLVED_NULL','REJECTED','OTHER','UNAVAILABLE'];
const terminalSlotUnavailable = () => ({cardinality:'UNAVAILABLE',calls:null,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE'});
const terminalSnapshotUnavailable = () => ({capture:'UNAVAILABLE',phase:'UNAVAILABLE',document:terminalSlotUnavailable(),title:terminalSlotUnavailable(),tax:terminalSlotUnavailable(),
  extras:{extraCalls:null,otherPhaseCalls:null,unclassified:null,overflow:null}});
export function projectTerminalSnapshot(value) {
  if (!exact(value,['capture','phase','document','title','tax','extras']) || !['CAPTURED','UNAVAILABLE'].includes(value.capture)
      || !exact(value.extras,['extraCalls','otherPhaseCalls','unclassified','overflow'])) invalid();
  const slots = ['document','title','tax'];
  if (value.capture === 'UNAVAILABLE') {
    const empty = terminalSnapshotUnavailable();
    if (JSON.stringify(value) !== JSON.stringify(empty)) invalid();
    return empty;
  }
  if (!['BASELINE','FAULT','RECOVERY'].includes(value.phase) || !boundedInteger(value.extras.extraCalls,0,32)
      || !boundedInteger(value.extras.otherPhaseCalls,0,32) || typeof value.extras.unclassified !== 'boolean'
      || typeof value.extras.overflow !== 'boolean' || value.extras.extraCalls + value.extras.otherPhaseCalls > 32) invalid();
  let total = value.extras.extraCalls + value.extras.otherPhaseCalls;
  const result = {capture:'CAPTURED',phase:value.phase};
  for (const key of slots) {
    const row = value[key];
    if (!exact(row,['cardinality','calls','nativeTerminal','awaited']) || !TERMINAL_VALUES.includes(row.nativeTerminal) || !AWAIT_VALUES.includes(row.awaited)) invalid();
    if (row.cardinality === 'UNAVAILABLE') {
      if (row.calls !== null || row.nativeTerminal !== 'UNAVAILABLE' || row.awaited !== 'UNAVAILABLE') invalid();
    } else if (row.cardinality === 'NONE') {
      if (row.calls !== 0 || row.nativeTerminal !== 'UNAVAILABLE' || row.awaited !== 'UNAVAILABLE') invalid();
    } else if (row.cardinality === 'AMBIGUOUS') {
      if (!boundedInteger(row.calls,2,32) || row.nativeTerminal !== 'UNAVAILABLE' || row.awaited !== 'UNAVAILABLE') invalid();
      total += row.calls;
    } else if (row.cardinality === 'SINGLE') {
      if (row.calls !== 1) invalid();
      total++;
    } else invalid();
    if ((value.extras.extraCalls || value.extras.unclassified || value.extras.overflow) && row.cardinality !== 'UNAVAILABLE') invalid();
    result[key] = {cardinality:row.cardinality,calls:row.calls,nativeTerminal:row.nativeTerminal,awaited:row.awaited};
  }
  if (total > 32) invalid();
  result.extras = {extraCalls:value.extras.extraCalls,otherPhaseCalls:value.extras.otherPhaseCalls,unclassified:value.extras.unclassified,overflow:value.extras.overflow};
  return result;
}

function projectPending(value) {
  if (!exact(value, ['counts','overflowMask']) || !Array.isArray(value.counts) || value.counts.length !== 5
      || !value.counts.every(count => boundedInteger(count,0,32)) || !boundedInteger(value.overflowMask,0,31)) invalid();
  return { counts: [...value.counts], overflowMask: value.overflowMask };
}
export function projectExecution(value) {
  if (!exact(value, EXECUTION_KEYS) || !['CAPTURED','UNAVAILABLE'].includes(value.capture)) invalid();
  if (value.capture === 'UNAVAILABLE') {
    if (!EXECUTION_KEYS.slice(1).every(key => value[key] === null)) invalid();
    return emptyExecution();
  }
  if (!['PASSED','FAILED','UNAVAILABLE'].includes(value.bodyOutcome) || typeof value.baselineComplete !== 'boolean'
      || !['NOT_INSTALLED','REMOVED','UNVERIFIED','UNAVAILABLE'].includes(value.route)
      || !['DRAINED','TIMED_OUT','UNAVAILABLE'].includes(value.drain)
      || ![value.caseListeners,value.bridgeListeners].every(item => ['REMOVED','UNVERIFIED','UNAVAILABLE'].includes(item))) invalid();
  let first = null, atFailure = null;
  if (value.bodyOutcome === 'FAILED') {
    const item = value.firstBodyFailure;
    if (!exact(item,['point','region']) || typeof item.point !== 'string' || !Object.hasOwn(EXECUTION_POINTS,item.point) || item.region !== EXECUTION_POINTS[item.point]
        || (!['UNKNOWN','AFTER_BASELINE'].includes(item.point) && value.baselineComplete)
        || (item.point === 'AFTER_BASELINE' && !value.baselineComplete)) invalid();
    first = { point:item.point, region:item.region }; atFailure = projectPending(value.pendingAtFailure);
  } else if (value.firstBodyFailure !== null || value.pendingAtFailure !== null) invalid();
  if (value.bodyOutcome === 'PASSED' && !value.baselineComplete) invalid();
  const after = value.drain === 'UNAVAILABLE' ? null : projectPending(value.pendingAfterDrain);
  if (value.drain === 'UNAVAILABLE' && value.pendingAfterDrain !== null) invalid();
  const terminalAtFailure = value.bodyOutcome === 'FAILED' ? projectTerminalSnapshot(value.terminalAtFailure) : null;
  if (value.bodyOutcome !== 'FAILED' && value.terminalAtFailure !== null) invalid();
  const terminalAfterDrain = value.drain !== 'UNAVAILABLE' ? projectTerminalSnapshot(value.terminalAfterDrain) : null;
  if (value.drain === 'UNAVAILABLE' && value.terminalAfterDrain !== null) invalid();
  return {capture:'CAPTURED',bodyOutcome:value.bodyOutcome,firstBodyFailure:first,baselineComplete:value.baselineComplete,
    route:value.route,drain:value.drain,caseListeners:value.caseListeners,bridgeListeners:value.bridgeListeners,
    pendingAtFailure:atFailure,pendingAfterDrain:after,terminalAtFailure,terminalAfterDrain};
}
function executionQualified(value) {
  return value?.capture === 'CAPTURED' && value.bodyOutcome === 'PASSED' && value.firstBodyFailure === null && value.baselineComplete
    && value.route === 'REMOVED' && value.drain === 'DRAINED' && value.caseListeners === 'REMOVED' && value.bridgeListeners === 'REMOVED'
    && value.pendingAfterDrain?.overflowMask === 0 && value.pendingAfterDrain.counts.every(count => count === 0);
}
export function createP6Execution() {
  let valid = true, active = 'UNKNOWN', body = 'UNAVAILABLE', first = null, baseline = false, mask = 0;
  let route = 'UNAVAILABLE', drain = 'UNAVAILABLE', caseListeners = 'UNAVAILABLE', bridgeListeners = 'UNAVAILABLE';
  let atFailure = null, afterDrain = null, terminalAtFailure = null, terminalAfterDrain = null;
  const counts = [0,0,0,0,0], registered = new WeakMap();
  const snapshot = () => ({counts:counts.map(count => Math.min(32,count)),overflowMask:mask});
  const safe = fn => { try { fn(); } catch { valid = false; } };
  const enter = kind => { counts[kind]++; if (counts[kind] > 32) mask |= 1 << kind; };
  const leave = kind => { if (counts[kind] < 1) valid = false; else counts[kind]--; };
  const result = Object.freeze({
    start(point) { safe(() => { if (!Object.hasOwn(EXECUTION_POINTS,point)) valid = false; else active = point; }); },
    complete(point) { safe(() => { if (active !== point) valid = false; active = 'UNKNOWN'; }); },
    baselineComplete() { safe(() => { baseline = true; active = 'AFTER_BASELINE'; }); },
    bodyFailed(terminal) { safe(() => { if (body !== 'UNAVAILABLE') return; body = 'FAILED'; first = {point:active,region:EXECUTION_POINTS[active]}; atFailure = snapshot(); terminalAtFailure = projectTerminalSnapshot(terminal ?? terminalSnapshotUnavailable()); }); },
    bodyPassed() { safe(() => { if (body !== 'UNAVAILABLE') { valid = false; return; } body = 'PASSED'; active = 'UNKNOWN'; }); },
    track(kind,promise) { safe(() => {
      if (!Number.isInteger(kind) || kind < 0 || kind > 3) { valid = false; return; }
      const old = registered.get(promise);
      if (old !== undefined) { if (old.kind !== kind || old.settled) valid = false; return; }
      registered.set(promise,{kind,settled:false}); enter(kind);
    }); },
    settled(promise) { safe(() => { const old = registered.get(promise); if (!old || old.settled) return; old.settled = true; leave(old.kind); }); },
    proofEnter() { safe(() => enter(4)); },
    proofLeave() { safe(() => leave(4)); },
    route(result) { safe(() => { if (!['NOT_INSTALLED','REMOVED','UNVERIFIED'].includes(result)) valid = false; else route = result; }); },
    drained(result, terminal) { safe(() => { if (typeof result !== 'boolean') valid = false; else { drain = result ? 'DRAINED' : 'TIMED_OUT'; afterDrain = snapshot(); terminalAfterDrain = projectTerminalSnapshot(terminal ?? terminalSnapshotUnavailable()); } }); },
    listeners(which,result) { safe(() => {
      if (!['case','bridge'].includes(which) || typeof result !== 'boolean') { valid = false; return; }
      if (which === 'case') caseListeners = result ? 'REMOVED' : 'UNVERIFIED'; else bridgeListeners = result ? 'REMOVED' : 'UNVERIFIED';
    }); },
    unavailable() { valid = false; },
    outcome() { try { return valid ? projectExecution({capture:'CAPTURED',bodyOutcome:body,firstBodyFailure:first,baselineComplete:baseline,
      route,drain,caseListeners,bridgeListeners,pendingAtFailure:atFailure,pendingAfterDrain:afterDrain,terminalAtFailure,terminalAfterDrain}) : emptyExecution(); }
      catch { return emptyExecution(); } },
  });
  EXECUTIONS.add(result);
  return result;
}

const behaviorModule = (() => {
'use strict';

const { PHASES, REFUSALS } = bridgeModule;

const SLOTS = ['title', 'tax'];
const failure = () => Error('P6_PHASE_UNQUALIFIED');
function createCase(bridge) {
  let phase, action, incomplete, closed = false, cleaned = false, execution;
  const completed = [];
  // Bounded diagnostic-only call records. No original bridge or proof state is written.
  const terminalCalls = [];
  let terminalOverflow = false, terminalRecorderUnavailable = false;
  function terminalCall() {
    try {
      if (terminalCalls.length >= 32) { terminalOverflow = true; return undefined; }
      const token = {phase,slot:undefined,awaited:'UNAVAILABLE',observe:undefined,nativeInvalid:false};
      terminalCalls.push(token);
      return token;
    } catch { terminalRecorderUnavailable = true; return undefined; }
  }
  function terminalAdmitted(token, match, wire) {
    try {
      if (!token) return;
      token.observe = typeof match.observeTerminal === 'function' ? match.observeTerminal : undefined;
      if (match.document === true && wire === undefined) token.slot = 'document';
      else if (match.document === false && wire?.owned === true && ['title','tax'].includes(wire.kind)
          && typeof wire.action === 'string' && wire.action.length > 0 && wire.action.length <= 256) token.slot = wire.kind;
      else token.slot = 'extra';
    } catch { terminalRecorderUnavailable = true; }
  }
  const terminalAwaited = (token, value) => { if (token) token.awaited = value; };
  function terminalSnapshot() {
    try {
      if (terminalRecorderUnavailable || closed || !phase || !PHASES.includes(phase.name)) return terminalSnapshotUnavailable();
      const current = terminalCalls.filter(token => token.phase === phase);
      const unclassified = terminalCalls.some(token => !token.phase) || current.some(token => token.slot === undefined);
      const extras = {extraCalls:current.filter(token => token.slot === 'extra').length,
        otherPhaseCalls:terminalCalls.filter(token => token.phase && token.phase !== phase).length,
        unclassified,overflow:terminalOverflow};
      const snapshot = {capture:'CAPTURED',phase:phase.name};
      for (const slot of ['document','title','tax']) {
        const calls = current.filter(token => token.slot === slot);
        if (extras.extraCalls || unclassified || terminalOverflow) snapshot[slot] = terminalSlotUnavailable();
        else if (!calls.length) snapshot[slot] = {cardinality:'NONE',calls:0,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE'};
        else if (calls.length > 1) snapshot[slot] = {cardinality:'AMBIGUOUS',calls:calls.length,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE'};
        else {
          const token = calls[0];
          let native = 'UNAVAILABLE';
          if (!token.nativeInvalid) {
            try { native = token.observe?.() ?? 'UNAVAILABLE'; } catch { native = 'UNAVAILABLE'; }
            if (!TERMINAL_VALUES.includes(native) || native === 'UNAVAILABLE') { token.nativeInvalid = true; native = 'UNAVAILABLE'; }
          }
          snapshot[slot] = {cardinality:'SINGLE',calls:1,nativeTerminal:native,awaited:token.awaited};
        }
      }
      snapshot.extras = extras;
      return projectTerminalSnapshot(snapshot);
    } catch { terminalRecorderUnavailable = true; return terminalSnapshotUnavailable(); }
  }

  const stop = code => { incomplete ??= code; return false; };
  const requirePhase = () => { if (!phase || closed || incomplete) throw failure(); };
  const tracked = () => Object.fromEntries(SLOTS.map(key => [key, []]));

  function begin(name) {
    if (closed || incomplete || phase || name !== PHASES[completed.length] || !bridge.begin(name)) return stop('ORDER');
    phase = { name, documentBound: false, operations: 0, slots: tracked(), faults: tracked(), controls: false };
    return true;
  }

  async function response(request, actualResponse, wire) {
    execution?.proofEnter();
    const terminalToken = terminalCall();
    try {
    requirePhase();
    const entered = phase;
    const match = bridge.admitResponse(request, actualResponse);
    if (!match || actualResponse.status() !== 200 || actualResponse.fromServiceWorker()) return stop('COMPLETION');
    terminalAdmitted(terminalToken, match, wire);
    let finished;
    try { terminalAwaited(terminalToken, 'PENDING'); finished = await actualResponse.finished(); terminalAwaited(terminalToken, finished === null ? 'RESOLVED_NULL' : 'OTHER'); }
    catch { terminalAwaited(terminalToken, 'REJECTED'); return stop('COMPLETION'); }
    if (phase !== entered || closed || incomplete || finished !== null || match.terminal() !== 'finished'
        || !bridge.admitResponse(request, actualResponse)) return stop('COMPLETION');
    if (match.document) {
      if (wire !== undefined || entered.documentBound) return stop('NAVIGATION');
      entered.documentBound = true;
      return true;
    }
    const group = entered.slots[wire?.kind];
    if (entered.name === 'FAULT' || !Array.isArray(group) || !wire?.owned || typeof wire.action !== 'string'
        || !wire.action.length || wire.action.length > 256 || group.includes(request)) return stop('UNSUPPORTED');
    if (action !== undefined && action !== wire.action) return stop('ORDER');
    action ??= wire.action;
    group.push(request);
    return true;
    } finally { execution?.proofLeave(); }
  }

  function routeDecision(route, wire) {
    // The pinned original classifier calls this only after its original await.
    // Identity checking here is synchronous and owns no protocol commands.
    if (!phase || closed || incomplete) return undefined;
    if (wire?.kind === 'operation') {
      phase.operations++;
      stop('OPERATIONS');
      return undefined;
    }
    if (wire?.kind === 'outside') return undefined;
    if (!wire?.owned || !SLOTS.includes(wire.kind) || wire.action !== action) { stop('UNSUPPORTED'); return undefined; }
    const request = route.request();
    const link = bridge.admit(request, route);
    if (!link || link.document) { stop('UNBOUND'); return undefined; }
    if (phase.name === 'RECOVERY') return undefined; // original caller passes through
    if (phase.name !== 'FAULT') { stop('ORDER'); return undefined; }
    const owner = phase;
    const result = { request, link, aborted: false, failed: false };
    owner.faults[wire.kind].push(result);
    let used = false;
    return Object.freeze({
      // The true public Route is the only control path.
      async abort() {
        if (used || phase !== owner || closed || incomplete) return stop('ORDER');
        if (!link.revalidateAbort()) return stop('UNBOUND');
        used = true;
        try { await route.abort('failed'); }
        catch { return stop('COMPLETION'); }
        if (phase !== owner || closed) return stop('COMPLETION');
        result.aborted = true;
        return true;
      },
      started: () => used,
      failed(failedRequest) {
        if (closed || phase !== owner || !used || failedRequest !== request || result.failed
            || result.link.terminal() !== 'failed' || !failedRequest.failure()) return stop('COMPLETION');
        result.failed = true;
        return true;
      },
    });
  }

  function controls(observed) {
    requirePhase();
    // Adapter boundary: after the original DOM assertions have resolved.
    if (!Array.isArray(observed) || observed.length !== 6 || observed.some(value => value !== (phase.name !== 'FAULT'))) return stop('COMPLETION');
    phase.controls = true;
    return true;
  }
  function finish({ quiet, drained, operations, inputGaps, saturated, originalNoReplay }) {
    requirePhase();
    if (!phase.documentBound || !phase.controls || !quiet || !drained || operations !== 0 || phase.operations !== 0
        || inputGaps !== 0 || saturated !== false || originalNoReplay !== true) return stop('COMPLETION');
    const slots = phase.name === 'FAULT'
      ? SLOTS.map(key => phase.faults[key].filter(row => row.aborted && row.failed).length)
      : SLOTS.map(key => phase.slots[key].length);
    if (slots.some(count => count < 1 || count > 32) || !bridge.phaseComplete()) return stop('COMPLETION');
    completed.push({ phase: phase.name, title: slots[0], tax: slots[1] });
    phase = undefined;
    return true;
  }
  function close({ originalCleanup } = {}) {
    if (closed) return cleaned;
    closed = true;
    cleaned = bridge.close() && originalCleanup === true;
    if (!cleaned) stop('CLEANUP');
    return cleaned;
  }
  return Object.freeze({
    begin, response, routeDecision, controls, finish, close, terminalSnapshot,
    observeExecution(value) { if (execution || !EXECUTIONS.has(value)) { value?.unavailable?.(); return false; } execution = value; return true; },
    executionDisposed: () => bridge.outcome().disposed === true,
    outcome() {
      const result = bridge.outcome();
      const reason = REFUSALS.includes(result.refusal) ? result.refusal : incomplete;
      return {
        refusal: reason ?? (closed && completed.length === 3 ? 'NONE' : 'COMPLETION'),
        cleanup: cleaned ? 'SETTLED' : 'UNVERIFIED',
        phases: completed.map((record, index) => ({ ...record, ...result.phases[index] })),
        rawFrames: result.rawFrames,
      };
    },
  });
}

return Object.freeze({ createCase });

})();

const STAGE_PY = "# Run only under the fixed staged-image workflow. Standard input is its Docker cp tar.\nimport hashlib\nimport json\nimport os\nfrom pathlib import Path, PurePosixPath\nimport stat\nimport sys\nimport tarfile\n\nENTRY_LIMIT = 40000\nFILE_LIMIT = 768 * 1024 * 1024\nTOTAL_LIMIT = 4 * 1024 * 1024 * 1024\nCHUNK = 64 * 1024\n\n\ndef clean(value, root_dot=False):\n    if root_dot and value == \".\":\n        return None\n    if value.startswith(\"./\"):\n        value = value[2:]\n    if not value or len(value) > 1024 or any(ord(char) < 32 or ord(char) > 126 or char == \"\\\\\" for char in value):\n        raise ValueError(\"ARCHIVE_PATH\")\n    if any(part in (\"\", \".\", \"..\") or len(part) > 255 for part in value.split(\"/\")):\n        raise ValueError(\"ARCHIVE_PATH\")\n    return value\n\n\ndef safe_relative_target(name, target):\n    if not target or target.startswith(\"/\") or len(target) > 1024 or any(ord(c) < 32 or ord(c) > 126 or c == \"\\\\\" for c in target):\n        raise ValueError(\"ARCHIVE_LINK\")\n    parts = list(PurePosixPath(name).parent.parts)\n    for part in target.split(\"/\"):\n        if part in (\"\", \".\"):\n            continue\n        if part == \"..\":\n            if not parts:\n                raise ValueError(\"ARCHIVE_LINK\")\n            parts.pop()\n        else:\n            parts.append(part)\n    if not parts:\n        raise ValueError(\"ARCHIVE_LINK\")\n\n\ndef copy_file(source, dest, length, mode, creating=True):\n    digest = hashlib.sha256()\n    remaining = length\n    descriptor = None\n    try:\n        if creating:\n            descriptor = os.open(dest, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)\n        while remaining:\n            block = source.read(min(CHUNK, remaining))\n            if not block:\n                raise ValueError(\"ARCHIVE_SHORT\")\n            if descriptor is not None:\n                view = memoryview(block)\n                while view:\n                    view = view[os.write(descriptor, view):]\n            digest.update(block)\n            remaining -= len(block)\n        if source.read(1):\n            raise ValueError(\"ARCHIVE_LONG\")\n        if descriptor is not None:\n            os.fchmod(descriptor, mode)\n    finally:\n        if descriptor is not None:\n            os.close(descriptor)\n    return digest.hexdigest()\n\n\ndef extract(input_stream, stage, receipt_path):\n    if stage.is_symlink() or stage.resolve(strict=True) != stage or not stage.is_dir() or any(stage.iterdir()):\n        raise ValueError(\"ARCHIVE_STAGE\")\n    entries, pending_links = {}, []\n    explicit_root = False\n    total = 0\n    with tarfile.open(fileobj=input_stream, mode=\"r|*\") as archive:\n        for member in archive:\n            name = clean(member.name, root_dot=True)\n            if name is None:\n                if explicit_root or not member.isdir():\n                    raise ValueError(\"ARCHIVE_ROOT\")\n                explicit_root = True\n                continue\n            if len(entries) >= ENTRY_LIMIT or name in entries or member.mode & ~0o777 or member.issparse():\n                raise ValueError(\"ARCHIVE_SHAPE\")\n            if not (member.isdir() or member.isfile() or member.issym()):\n                raise ValueError(\"ARCHIVE_TYPE\")\n            out = stage / name\n            mode = member.mode & 0o777\n            # Directory parents can be implicit during extraction, but every\n            # directory must have an exact archive record at verification.\n            if not member.issym():\n                out.parent.mkdir(parents=True, exist_ok=True, mode=0o700)\n            if member.isdir():\n                out.mkdir(exist_ok=True, mode=0o700)\n                entries[name] = [\"DIR\", mode]\n            elif member.issym():\n                if member.size != 0:\n                    raise ValueError(\"ARCHIVE_LINK\")\n                safe_relative_target(name, member.linkname)\n                pending_links.append((name, member.linkname))\n                entries[name] = [\"LINK\", mode, member.linkname]\n            else:\n                total += member.size\n                if member.size < 0 or member.size > FILE_LIMIT or total > TOTAL_LIMIT:\n                    raise ValueError(\"ARCHIVE_SIZE\")\n                with archive.extractfile(member) as source:\n                    digest = copy_file(source, out, member.size, mode)\n                entries[name] = [\"FILE\", mode, member.size, digest]\n    if not entries:\n        raise ValueError(\"ARCHIVE_EMPTY\")\n    for name in sorted(entries):\n        parent = PurePosixPath(name).parent\n        if parent.parts and entries.get(str(parent), [None])[0] != \"DIR\":\n            raise ValueError(\"ARCHIVE_PARENT\")\n    for name, target in pending_links:\n        link = stage / name\n        if link.exists() or link.is_symlink():\n            raise ValueError(\"ARCHIVE_LINK\")\n        link.symlink_to(target)\n    for name, _ in pending_links:\n        resolved = (stage / name).resolve(strict=True)\n        if resolved == stage or not resolved.is_relative_to(stage) or str(resolved.relative_to(stage)) not in entries:\n            raise ValueError(\"ARCHIVE_LINK\")\n    for name, value in entries.items():\n        if value[0] == \"DIR\":\n            os.chmod(stage / name, value[1], follow_symlinks=False)\n\n    actual = {}\n    for location, directories, files in os.walk(stage, followlinks=False):\n        for name in directories + files:\n            full = Path(location) / name\n            key = str(full.relative_to(stage))\n            info = full.lstat()\n            mode = stat.S_IMODE(info.st_mode)\n            if stat.S_ISLNK(info.st_mode):\n                actual[key] = [\"LINK\", mode, os.readlink(full)]\n            elif stat.S_ISDIR(info.st_mode):\n                actual[key] = [\"DIR\", mode]\n            elif stat.S_ISREG(info.st_mode):\n                descriptor = os.open(full, os.O_RDONLY | os.O_NOFOLLOW)\n                with os.fdopen(descriptor, \"rb\") as source:\n                    actual[key] = [\"FILE\", mode, info.st_size, copy_file(source, full, info.st_size, mode, False)]\n            else:\n                raise ValueError(\"ARCHIVE_ON_DISK\")\n    if actual != entries:\n        raise ValueError(\"ARCHIVE_ON_DISK\")\n    with receipt_path.open(\"x\", encoding=\"utf-8\") as file:\n        json.dump({\"version\": 1, \"entries\": actual}, file, ensure_ascii=True, separators=(\",\", \":\"), sort_keys=True)\n\n\nif __name__ == \"__main__\":\n    try:\n        if len(sys.argv) != 3:\n            raise ValueError(\"ARCHIVE_ARGV\")\n        extract(sys.stdin.buffer, Path(sys.argv[1]), Path(sys.argv[2]))\n    except Exception:\n        sys.exit(1)\n";

const SUPERVISOR_PY = "# Native-only hosted Linux session/subreaper supervisor. No PID/name/port/global inventory.\nimport ctypes\nimport errno\nimport json\nimport os\nimport selectors\nimport signal\nimport subprocess\nimport sys\nimport time\n\nINTERRUPTED = False\n\ndef interrupt(_signal, _frame):\n    global INTERRUPTED\n    INTERRUPTED = True\n\nCAP = 8 * 1024 * 1024\nNATIVE_TIMEOUT = 840\n\ndef hosted(env, platform):\n    return (platform == \"linux\" and env.get(\"CI\") == \"true\" and env.get(\"GITHUB_ACTIONS\") == \"true\"\n            and env.get(\"RUNNER_ENVIRONMENT\") == \"github-hosted\"\n            and env.get(\"GITHUB_JOB\") == \"p6-auth-readiness\" and env.get(\"GITHUB_RUN_ATTEMPT\") == \"1\"\n            and env.get(\"GITHUB_REF\") == \"refs/heads/codex/diagnostic-35-8-p6-existing-terminal-schema6-20261203\")\n\ndef parse_stat(raw):\n    tail = raw[raw.rfind(\")\") + 2:].split()\n    if len(tail) < 20:\n        raise ValueError(\"STAT_UNAVAILABLE\")\n    return {\"state\": tail[0], \"parent\": int(tail[1]), \"group\": int(tail[2]), \"session\": int(tail[3]), \"birth\": int(tail[19])}\n\nclass Kernel:\n    def __init__(self):\n        self.pid = os.getpid()\n    def prepare(self):\n        if not hosted(os.environ, sys.platform) or not hasattr(os, \"pidfd_open\") or not hasattr(signal, \"pidfd_send_signal\"):\n            raise RuntimeError(\"CAPABILITY_UNAVAILABLE\")\n        libc = ctypes.CDLL(None, use_errno=True)\n        value = ctypes.c_int()\n        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(value), 0, 0, 0) != 0 or value.value != 1:\n            raise RuntimeError(\"SUBREAPER_UNAVAILABLE\")\n        if self.children(self.pid):\n            raise RuntimeError(\"INITIAL_CHILDREN_UNAVAILABLE\")\n    def children(self, pid):\n        with open(f\"/proc/{pid}/task/{pid}/children\", \"r\", encoding=\"ascii\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"CHILD_LIST_BOUND\")\n        return [int(x) for x in raw.split()]\n    def info(self, pid):\n        with open(f\"/proc/{pid}/stat\", \"r\", encoding=\"utf-8\", errors=\"replace\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"STAT_BOUND\")\n        return parse_stat(raw)\n    def open(self, pid):\n        return os.pidfd_open(pid, 0)\n    def send(self, fd, sig):\n        signal.pidfd_send_signal(fd, sig, None, 0)\n    def close(self, fd):\n        os.close(fd)\n    def reap(self, pid):\n        os.waitpid(pid, os.WNOHANG)\n\nclass OwnedScope:\n    def __init__(self, kernel, root):\n        self.kernel, self.root = kernel, root\n        self.records, self.groups = {}, set()\n        self.coverage = True\n    def scan(self):\n        queue, seen = [self.kernel.pid], set()\n        while queue:\n            parent = queue.pop()\n            if parent in seen:\n                continue\n            seen.add(parent)\n            if len(seen) > 129:\n                self.coverage = False\n                return\n            try:\n                children = self.kernel.children(parent)\n            except (FileNotFoundError, ProcessLookupError):\n                continue\n            except Exception:\n                self.coverage = False\n                continue\n            for pid in children:\n                try:\n                    info = self.kernel.info(pid)\n                    if info[\"parent\"] != parent:\n                        continue  # Reparent race is rescanned from the subreaper root.\n                    identity = (pid, info[\"birth\"])\n                    if identity not in self.records:\n                        if len(self.records) >= 128:\n                            self.coverage = False\n                            return\n                        fd = self.kernel.open(pid)\n                        try:\n                            again = self.kernel.info(pid)\n                        except Exception:\n                            self.kernel.close(fd)\n                            raise\n                        if again[\"birth\"] != info[\"birth\"] or again[\"parent\"] != parent:\n                            self.kernel.close(fd)\n                            continue\n                        self.records[identity] = fd\n                    self.groups.add((info[\"session\"], info[\"group\"]))\n                    queue.append(pid)\n                except (FileNotFoundError, ProcessLookupError):\n                    continue\n                except Exception:\n                    self.coverage = False\n    def signal_owned(self, sig):\n        sent = False\n        for (pid, birth), fd in list(self.records.items()):\n            try:\n                info = self.kernel.info(pid)\n                if info[\"birth\"] == birth and info[\"state\"] != \"Z\":\n                    self.kernel.send(fd, sig)  # pidfd, not a racy PID or unowned process-group number.\n                    sent = True\n            except (FileNotFoundError, ProcessLookupError):\n                pass\n            except OSError as error:\n                if error.errno != errno.ESRCH:\n                    self.coverage = False\n            except Exception:\n                self.coverage = False\n        return sent\n    def reap_adopted(self):\n        try:\n            for pid in self.kernel.children(self.kernel.pid):\n                if pid != self.root:\n                    try:\n                        self.kernel.reap(pid)\n                    except (ChildProcessError, ProcessLookupError):\n                        pass\n        except Exception:\n            self.coverage = False\n    def empty(self):\n        try:\n            return self.coverage and not self.kernel.children(self.kernel.pid)\n        except Exception:\n            self.coverage = False\n            return False\n    def close(self):\n        closed = True\n        for fd in self.records.values():\n            try:\n                self.kernel.close(fd)\n            except Exception:\n                self.coverage = False\n                closed = False\n        return closed\n\nSTAGE_WORDS = (\n    \"before-marked-setup\", \"login-open\", \"login-ready\", \"login-submit\", \"login-destination\", \"create-page\",\n    \"create-open\", \"create-input\", \"create-context-ready\", \"create-submit\", \"editor-destination\", \"editor-visible\", \"outside-setup\",\n)\nSAFE_LINES = tuple((\"E35_8_STAGE \" + name + \" FAIL\").encode(\"ascii\") for name in STAGE_WORDS)\nSAFE_LINES += tuple(json.dumps({\"event\": \"calendar_feed.response\", \"status\": status}, separators=(\",\", \":\")).encode(\"ascii\") for status in (200, 404, 429, 503))\n\nclass Pipes:\n    def __init__(self, child):\n        self.selector = selectors.DefaultSelector()\n        self.streams = [child.stdout, child.stderr]\n        self.counts, self.overflow, self.eof = [0, 0], [False, False], [False, False]\n        self.markers, self.partial = [b\"\", b\"\"], [False, False]\n        self.emitted = 0\n        for index, stream in enumerate(self.streams):\n            os.set_blocking(stream.fileno(), False)\n            self.selector.register(stream, selectors.EVENT_READ, index)\n    def pump(self, wait):\n        if not self.selector.get_map():\n            time.sleep(wait)\n            return\n        for key, _ in self.selector.select(wait):\n            index = key.data\n            amount = 65536 if self.overflow[index] else max(1, min(65536, CAP - self.counts[index] + 1))\n            try:\n                chunk = os.read(key.fileobj.fileno(), amount)\n            except BlockingIOError:\n                continue\n            if not chunk:\n                self.selector.unregister(key.fileobj)\n                key.fileobj.close()\n                self.eof[index] = True\n            else:\n                if self.counts[index] + len(chunk) > CAP:\n                    self.overflow[index] = True\n                self.counts[index] = min(CAP, self.counts[index] + len(chunk))\n                for offset, line in enumerate(chunk.split(b\"\\n\")):\n                    if offset:\n                        if not self.partial[index] and self.markers[index].rstrip(b\"\\r\") in SAFE_LINES and self.emitted < 32:\n                            stream = sys.stdout if index == 0 else sys.stderr\n                            stream.write(self.markers[index].rstrip(b\"\\r\").decode(\"ascii\") + \"\\n\")\n                            stream.flush()\n                            self.emitted += 1\n                        self.markers[index], self.partial[index] = b\"\", False\n                    if not self.partial[index]:\n                        if len(line) + len(self.markers[index]) <= 128:\n                            self.markers[index] += line\n                        else:\n                            self.markers[index], self.partial[index] = b\"\", True\n    def drained(self):\n        return all(self.eof)\n    def close(self):\n        closed = True\n        for stream in self.streams:\n            try:\n                stream.close()\n            except Exception:\n                closed = False\n        try:\n            self.selector.close()\n        except Exception:\n            closed = False\n        return closed\n\ndef supervise(kernel, launch, pipes_factory=Pipes, clock=time.monotonic):\n    receipt = {\"schemaVersion\": 1, \"mechanism\": \"LINUX_SESSION_SUBREAPER_PIDFD_V1\", \"subreaperEnabled\": False,\n               \"nativeLaunched\": False, \"ownSessionVerified\": False, \"rootReaped\": False,\n               \"nativeExitCode\": None, \"nativeSignal\": None, \"nativeTimedOut\": False,\n               \"stdoutOverflow\": False, \"stderrOverflow\": False, \"stdoutBytes\": 0, \"stderrBytes\": 0,\n               \"terminationRequested\": False, \"killEscalated\": False, \"residualAtNativeExit\": False,\n               \"ownedGroupsObserved\": 0, \"birthIdentitiesObserved\": 0, \"coverageComplete\": False,\n               \"ownedDescendantsSettled\": False, \"pipesDrained\": False, \"handlesClosed\": False,\n               \"failure\": \"NONE\"}\n    child = pipes = scope = None\n    try:\n        kernel.prepare()\n        receipt[\"subreaperEnabled\"] = True\n        start = clock()\n        child = launch()\n        receipt[\"nativeLaunched\"] = True\n        scope = OwnedScope(kernel, child.pid)\n        pipes = pipes_factory(child)\n        first = kernel.info(child.pid)\n        receipt[\"ownSessionVerified\"] = first[\"session\"] == child.pid and first[\"group\"] == child.pid\n        if not receipt[\"ownSessionVerified\"]:\n            raise RuntimeError(\"CONTAINMENT_UNAVAILABLE\")\n        while True:\n            scope.scan()\n            scope.reap_adopted()\n            status = child.poll()\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            if status is not None:\n                receipt[\"residualAtNativeExit\"] = not scope.empty()\n                break\n            if INTERRUPTED:\n                receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n                break\n            if not scope.coverage:\n                receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\"\n                break\n            if any(pipes.overflow):\n                receipt[\"failure\"] = \"STDIO_LIMIT\"\n                break\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            pipes.pump(min(0.02, max(0, NATIVE_TIMEOUT - (clock() - start))))\n    except Exception:\n        receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\" if child else \"CAPABILITY_OR_SPAWN_UNAVAILABLE\"\n    finally:\n        if child is not None:\n            if scope is None:\n                scope = OwnedScope(kernel, child.pid)\n            end, quiet = clock() + 6, 0\n            term_end = end - 4\n            while clock() < end:\n                scope.scan()\n                scope.reap_adopted()\n                status = child.poll()\n                if clock() < term_end:\n                    receipt[\"terminationRequested\"] = scope.signal_owned(signal.SIGTERM) or receipt[\"terminationRequested\"]\n                else:\n                    receipt[\"killEscalated\"] = scope.signal_owned(signal.SIGKILL) or receipt[\"killEscalated\"]\n                if pipes is not None:\n                    try:\n                        pipes.pump(0.02)\n                    except Exception:\n                        receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n                else:\n                    time.sleep(0.02)\n                if status is not None and scope.empty() and pipes is not None and pipes.drained():\n                    quiet += 1\n                    if quiet >= 2:\n                        break\n                else:\n                    quiet = 0\n            status = child.poll()\n            receipt[\"rootReaped\"] = status is not None\n            receipt[\"nativeExitCode\"] = status if status is not None and status >= 0 else None\n            receipt[\"nativeSignal\"] = (\"SIGTERM\" if status == -15 else \"SIGKILL\" if status == -9 else \"OTHER\") if status is not None and status < 0 else None\n            receipt[\"ownedDescendantsSettled\"] = receipt[\"rootReaped\"] and scope.empty()\n            receipt[\"ownedGroupsObserved\"] = len(scope.groups)\n            receipt[\"birthIdentitiesObserved\"] = len(scope.records)\n            if pipes is not None:\n                receipt[\"stdoutBytes\"], receipt[\"stderrBytes\"] = pipes.counts\n                receipt[\"stdoutOverflow\"], receipt[\"stderrOverflow\"] = pipes.overflow\n                receipt[\"pipesDrained\"] = pipes.drained()\n                pipes_closed = pipes.close()\n            else:\n                pipes_closed = True\n                for stream in [child.stdout, child.stderr]:\n                    try:\n                        stream.close()\n                    except Exception:\n                        pipes_closed = False\n            scope_closed = scope.close()\n            receipt[\"coverageComplete\"] = scope.coverage\n            receipt[\"handlesClosed\"] = pipes_closed and scope_closed\n        if receipt[\"nativeTimedOut\"]:\n            receipt[\"failure\"] = \"TIMEOUT\"\n        elif receipt[\"stdoutOverflow\"] or receipt[\"stderrOverflow\"]:\n            receipt[\"failure\"] = \"STDIO_LIMIT\"\n        elif INTERRUPTED:\n            receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n        elif receipt[\"failure\"] == \"NONE\":\n            if not receipt[\"ownedDescendantsSettled\"]:\n                receipt[\"failure\"] = \"DESCENDANTS_UNSETTLED\"\n            elif not receipt[\"pipesDrained\"]:\n                receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n            elif not receipt[\"handlesClosed\"]:\n                receipt[\"failure\"] = \"HANDLE_CLOSURE_UNAVAILABLE\"\n            elif receipt[\"nativeExitCode\"] != 0:\n                receipt[\"failure\"] = \"ROOT_NONZERO\"\n    return receipt\n\ndef main():\n    env = os.environ\n    if len(sys.argv) != 1 or not hosted(env, sys.platform):\n        return 1\n    folder, temp = env.get(\"P6_COLL_OUTPUT_SCOPE\"), env.get(\"RUNNER_TEMP\")\n    if not folder or not temp or os.path.realpath(folder) != folder or os.path.dirname(folder) != temp or not os.path.basename(folder).startswith(\"p6-auth-private-\"):\n        return 1\n    run_owner = env.get(\"GITHUB_RUN_ID\", \"\") + \":1:p6-auth-readiness\"\n    if env.get(\"CALENDAR_FEED_CI_DISPOSABLE_STACK\") != run_owner or not env.get(\"GITHUB_RUN_ID\", \"\").isdigit():\n        return 1\n    command = [\"pnpm\", \"exec\", \"playwright\", \"test\", \"tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts\",\n               \"--project=chromium\", \"--grep\", \"P6-UNRESOLVED-SCOPE-DIAG-001\", \"--retries=0\", \"--workers=1\", \"--reporter=json\",\n               \"--config\", os.path.join(folder, \"p6.config.ts\")]\n    def launch():\n        kernel = Kernel()\n        with open(os.path.join(folder, \"supervisor-owner.json\"), \"x\", encoding=\"ascii\") as output:\n            json.dump({\"pid\": kernel.pid, \"birth\": kernel.info(kernel.pid)[\"birth\"], \"runOwner\": run_owner}, output, separators=(\",\", \":\"))\n        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,\n                                start_new_session=True, close_fds=True, bufsize=0)\n    signal.signal(signal.SIGTERM, interrupt)\n    signal.signal(signal.SIGINT, interrupt)\n    receipt = supervise(Kernel(), launch)\n    with open(os.path.join(folder, \"supervision.json\"), \"x\", encoding=\"ascii\") as output:\n        json.dump(receipt, output, separators=(\",\", \":\"))\n    return 0 if receipt[\"failure\"] == \"NONE\" else 1\n\nif __name__ == \"__main__\":\n    try:\n        sys.exit(main())\n    except Exception:\n        sys.exit(1)\n";

const BASE = "75d3236c74f04275acf00926cda434236943b1f6";
export const REF = "refs/heads/codex/diagnostic-35-8-p6-existing-terminal-schema6-20261203";
const IMAGE_REPO = "mcr.microsoft.com/playwright";
const IMAGE = IMAGE_REPO + ":v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
const INDEX_DIGEST = IMAGE.split("@")[1];
const CORE_PIN = "6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27";
const BROWSER_VERSION = "149.0.7827.55";
const IMAGE_PLATFORM = "linux/amd64";
const SELECTOR = "chromium-headless-shell";
const LAUNCH_ENV_FORBIDDEN = [
  "PW_TEST_CONNECT_WS_ENDPOINT", "PW_TEST_CONNECT_HEADERS", "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH",
  "PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS", "PLAYWRIGHT_HOST_PLATFORM_OVERRIDE", "SELENIUM_REMOTE_URL",
  "LD_PRELOAD", "LD_LIBRARY_PATH", "NODE_OPTIONS", "PWDEBUG", "DEBUG",
];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const oci = value => typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);
const owner = env => env.GITHUB_RUN_ID + ":1:p6-auth-readiness";
const negate = () => { throw Error("P6_PROVENANCE_UNAVAILABLE"); };

export function acceptHosted(env, platform = process.platform) {
  if (platform !== "linux" || env.GITHUB_ACTIONS !== "true" || env.CI !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted"
      || env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "p6-auth-readiness"
      || env.GITHUB_SHA === BASE || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") || !/^\d+$/.test(env.GITHUB_RUN_ID ?? "")
      || !isAbsolute(env.RUNNER_TEMP ?? "") || !isAbsolute(env.GITHUB_WORKSPACE ?? "")
      || env.VERCEL || env.VERCEL_ENV || env.CALENDAR_FEED_CI_BROWSER_SUITE !== undefined
      || env.CALENDAR_FEED_CI_FOCUSED_EXPECTED_SHA !== undefined || env.CALENDAR_FEED_CI_FOCUSED_CHECKPOINT !== undefined
      || env.CALENDAR_FEED_CI_DISPOSABLE_STACK !== owner(env) || LAUNCH_ENV_FORBIDDEN.some(key => Object.hasOwn(env, key))) negate();
}
function acceptPath(parent, child) {
  return typeof child === "string" && isAbsolute(parent) && resolve(parent) === parent && resolve(child) === child
    && child.startsWith(parent + "/");
}
function readManifestBytes(bytes, expected) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 1_000_000 || !oci(expected)) negate();
  const actual = data => "sha256:" + sha(data) === expected;
  const candidate = actual(bytes) ? bytes
    : bytes.at(-1) === 10 && actual(bytes.subarray(0, -1)) ? bytes.subarray(0, -1) : null;
  if (!candidate) negate();
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(candidate));
}
export function selectStageManifest(index, indexDigest = INDEX_DIGEST) {
  const decoded = readManifestBytes(index, indexDigest);
  if (!Array.isArray(decoded.manifests) || decoded.manifests.length > 32) negate();
  const variants = decoded.manifests.filter(item => item.platform?.os === "linux" && item.platform?.architecture === "amd64" && !item.platform.variant);
  if (variants.length !== 1 || !oci(variants[0].digest) || !Number.isSafeInteger(variants[0].size) || variants[0].size <= 0) negate();
  return variants[0].digest;
}
export function exactStageContainer(container, { id, imageRef, imageId, runOwner }) {
  return !!container && digest(id) && oci(imageId) && container.Id === id && container.Image === imageId
    && container.Config?.Image === imageRef && container.Config?.Labels?.["kopplas.ci.p6-stage-owner"] === runOwner
    && container.State?.Status === "created" && container.State?.Running === false
    && container.State?.StartedAt === "0001-01-01T00:00:00Z" && container.RestartCount === 0;
}
function capture(command, args, timeout, maxBuffer = 1_000_000, env = process.env) {
  return execFileSync(command, args, { timeout, maxBuffer, stdio: ["ignore", "pipe", "ignore"], env });
}
function inspectSingle(args) {
  const data = JSON.parse(capture("docker", args, 15_000));
  if (!Array.isArray(data) || data.length !== 1) negate();
  return data[0];
}
function scopePath(env) {
  return resolve(env.RUNNER_TEMP, "p6-collocated-stage");
}
async function matchScope(env, scope) {
  if (!acceptPath(env.RUNNER_TEMP, scope) || await realpath(scope) !== scope
      || (await lstat(scope)).mode & 0o077 || await realpath(env.GITHUB_WORKSPACE) !== process.cwd()) negate();
}
async function archiveCopy(containerId, helper, tree, manifest) {
  const child = spawn("docker", ["cp", containerId + ":/ms-playwright/.", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const receiver = spawn("/usr/bin/python3", [helper, tree, manifest], { stdio: ["pipe", "ignore", "ignore"] });
  const wait = item => new Promise(resolveExit => {
    item.once("error", () => resolveExit(false));
    item.once("close", (code, signal) => resolveExit(code === 0 && signal === null));
  });
  const pump = pipeline(child.stdout, receiver.stdin).then(() => true, () => false);
  const own = [wait(child), wait(receiver), pump];
  let expired = false;
  const timeout = setTimeout(() => { expired = true; child.kill(); receiver.kill(); }, 180_000);
  try {
    const settled = await Promise.all(own);
    if (expired || settled.some(value => value !== true)) negate();
  } finally { clearTimeout(timeout); }
}
async function hashPath(path) {
  const before = await stat(path);
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const actual = await fd.stat();
    if (!actual.isFile() || !sameInode(before, actual) || actual.size < 1 || actual.size > 768 * 1024 * 1024) negate();
    const digest = createHash("sha256");
    for await (const chunk of fd.createReadStream({ autoClose: false })) digest.update(chunk);
    const after = await fd.stat();
    if (!sameInode(actual, after) || after.size !== actual.size || after.mtimeMs !== actual.mtimeMs) negate();
    return { digest: digest.digest("hex"), stat: actual };
  } finally { await fd.close(); }
}
function sameInode(left, right) { return left.ino === right.ino && left.dev === right.dev; }

async function stage(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "P6_COLL_OUTPUT_SCOPE")) negate();
  const scope = scopePath(env);
  await mkdir(scope, { mode: 0o700 });
  await matchScope(env, scope);
  const index = capture("docker", ["buildx", "imagetools", "inspect", "--raw", IMAGE], 30_000);
  const platformManifest = selectStageManifest(index);
  const imageRef = IMAGE_REPO + "@" + platformManifest;
  const platform = readManifestBytes(capture("docker", ["buildx", "imagetools", "inspect", "--raw", imageRef], 30_000), platformManifest);
  const imageId = platform.config?.digest;
  if (!oci(imageId) || !Array.isArray(platform.layers) || !platform.layers.length || platform.layers.length > 48
      || platform.layers.some(layer => !oci(layer.digest))) negate();
  capture("docker", ["pull", "--platform", IMAGE_PLATFORM, imageRef], 240_000);
  const image = inspectSingle(["image", "inspect", imageRef]);
  if (image.Id !== imageId || image.Os !== "linux" || image.Architecture !== "amd64" || !image.RepoDigests?.includes(imageRef)) negate();
  const id = capture("docker", ["create", "--platform", IMAGE_PLATFORM, "--label", "kopplas.ci.p6-stage-owner=" + owner(env),
    imageRef, "/bin/true"], 20_000).toString("utf8").trim();
  if (!digest(id)) negate();
  const expected = { id, imageRef, imageId, runOwner: owner(env) };
  await writeFile(join(scope, "created-only.json"), JSON.stringify(expected), { flag: "wx", mode: 0o600 });
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const tree = join(scope, "browsers"), manifest = join(scope, "manifest.json"), helper = join(scope, "archive.py");
  await mkdir(tree, { mode: 0o700 });
  await writeFile(helper, STAGE_PY, { flag: "wx", mode: 0o600 });
  await archiveCopy(id, helper, tree, manifest);
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const inspected = await readBounded(manifest, 8_000_000);
  if (!inspected) negate();
  await writeFile(join(scope, "stage-ready.json"), JSON.stringify({
    indexDigest: INDEX_DIGEST, platformManifest, imageId, imageRef, tree, manifestHash: sha(inspected),
    runOwner: owner(env), id, stageNeverStarted: true,
  }), { flag: "wx", mode: 0o600 });
}
function installed() {
  const fromTest = createRequire(requireHere.resolve("@playwright/test/package.json"));
  const fromPlaywright = createRequire(fromTest.resolve("playwright/package.json"));
  const packagePath = fromPlaywright.resolve("playwright-core/package.json");
  const metadata = JSON.parse(readFileSync(packagePath, "utf8"));
  const corePath = join(dirname(packagePath), "lib/coreBundle.js");
  if (metadata.version !== "1.61.1" || sha(readFileSync(corePath)) !== CORE_PIN) negate();
  return requireHere(corePath);
}
async function readStage(env) {
  const scope = scopePath(env);
  await matchScope(env, scope);
  const receipt = await readFixedObject(join(scope, "stage-ready.json"), 4096);
  if (!exact(receipt, ["indexDigest", "platformManifest", "imageId", "imageRef", "tree", "manifestHash", "runOwner", "id", "stageNeverStarted"])
      || receipt.indexDigest !== INDEX_DIGEST || !oci(receipt.platformManifest) || !oci(receipt.imageId)
      || receipt.imageRef !== IMAGE_REPO + "@" + receipt.platformManifest || receipt.runOwner !== owner(env)
      || receipt.tree !== join(scope, "browsers") || await realpath(receipt.tree) !== receipt.tree
      || !digest(receipt.id) || !digest(receipt.manifestHash) || receipt.stageNeverStarted !== true) negate();
  const bytes = await readBounded(join(scope, "manifest.json"), 8_000_000);
  if (!bytes || sha(bytes) !== receipt.manifestHash) negate();
  return { receipt, manifest: JSON.parse(bytes.toString("utf8")) };
}
export function parseOwnedStat(value) {
  const at = typeof value === "string" ? value.lastIndexOf(")") : -1;
  if (at < 1 || value.length > 8192) negate();
  const fields = value.slice(at + 2).trim().split(/ +/);
  const [parent, group, session, birth] = [1, 2, 3, 19].map(index => Number(fields[index]));
  if (!/^[RSIDTtWXZ]$/.test(fields[0]) || ![parent, group, session, birth].every(item => Number.isSafeInteger(item) && item > 0)) negate();
  return { state: fields[0], parent, group, session, birth };
}
async function proc(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) negate();
  const bytes = await readBounded("/proc/" + pid + "/stat", 8192, false);
  if (!bytes) negate();
  return parseOwnedStat(bytes.toString("utf8"));
}
async function armUnderScope(env, pid, scope) {
  const witness = await readFixedObject(join(scope, "supervisor-owner.json"), 512);
  if (!exact(witness, ["pid", "birth", "runOwner"]) || witness.runOwner !== owner(env)
      || !Number.isSafeInteger(witness.pid) || witness.pid <= 1
      || !Number.isSafeInteger(witness.birth) || witness.birth <= 0) negate();
  const first = await proc(pid);
  if (first.parent !== process.pid || first.group !== pid || first.session !== pid || first.state === "Z") negate();
  const visited = new Set([pid]);
  let current = first.parent;
  while (current !== witness.pid) {
    if (visited.has(current) || visited.size >= 24) negate();
    visited.add(current);
    current = (await proc(current)).parent;
  }
  if ((await proc(current)).birth !== witness.birth) negate();
  return first;
}
export async function armP6AtOwnedPage(page, target) {
  const env = process.env;
  acceptHosted(env);
  const scope = env.P6_COLL_OUTPUT_SCOPE;
  if (!acceptPath(env.RUNNER_TEMP, scope) || !/^p6-auth-private-[A-Za-z0-9]+$/.test(basename(scope))) negate();
  await matchScope(env, scope);
  const { receipt, manifest } = await readStage(env);
  if (env.PLAYWRIGHT_BROWSERS_PATH !== receipt.tree || manifest.version !== 1 || !manifest.entries) negate();
  const core = installed();
  const api = page?._connection?.getObjectWithKnownName("Playwright");
  const map = bridgeModule.exactMapper(api);
  const browser = page.context().browser();
  const impl = map.get(browser, "Browser", core.server.Browser);
  const chromium = map.get(api.chromium, "BrowserType");
  const actualOptions = impl.options.originalLaunchOptions;
  if (browser.version() !== BROWSER_VERSION || impl.options.name !== "chromium" || impl.options.headful || impl.options.persistent
      || actualOptions?.headless !== true || actualOptions.executablePath !== undefined || actualOptions.channel !== undefined
      || actualOptions.ignoreAllDefaultArgs || actualOptions.ignoreDefaultArgs?.length || actualOptions.args?.length
      || actualOptions.env || chromium.getExecutableName(actualOptions) !== SELECTOR) negate();
  const selected = core.registry.registry.findExecutable(SELECTOR)?.executablePath();
  const executable = typeof selected === "string" && await realpath(selected);
  if (!acceptPath(receipt.tree, selected) || !acceptPath(receipt.tree, executable)) negate();
  const owned = impl.options.browserProcess?.process;
  if (!owned?.pid || owned.exitCode !== null || owned.signalCode !== null || await realpath(owned.spawnfile) !== executable) negate();
  const pid = owned.pid;
  const first = await armUnderScope(env, pid, scope);
  const verifiedExe = await hashPath(executable);
  const entry = manifest.entries[relative(receipt.tree, executable)];
  if (!Array.isArray(entry) || entry.length !== 4 || entry[0] !== "FILE" || entry[1] !== (verifiedExe.stat.mode & 0o777)
      || entry[2] !== verifiedExe.stat.size || entry[3] !== verifiedExe.digest) negate();
  const pidExecutable = "/proc/" + pid + "/exe";
  if (await readlink(pidExecutable) !== executable || !sameInode(await stat(pidExecutable), verifiedExe.stat)) negate();
  // Check the actual host's loaded dynamic dependencies without launching Chromium.
  const libraries = capture("/usr/bin/ldd", [executable], 10_000, 131_072).toString("utf8");
  if (!libraries.trim() || /not found|not a dynamic executable|cannot/i.test(libraries)) negate();
  const after = await proc(pid);
  if (first.birth !== after.birth || first.parent !== after.parent || first.group !== after.group
      || first.session !== after.session || after.state === "Z" || !sameInode(await stat(pidExecutable), verifiedExe.stat)
      || owned.exitCode !== null || owned.signalCode !== null || !map.live()) negate();
  return behaviorModule.createCase(bridgeModule.createBridge({ api, page, server: core.server, target }));
}
export function createP6Case(bridge) { return behaviorModule.createCase(bridge); }


const MAX = 16_384;
const WITNESS = "p6-auth-readiness-closed.json";
const ARTIFACT_SCHEMA = 6;
const TITLE = "P6-UNRESOLVED-SCOPE-DIAG-001";
const FILE = "tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts";
const SELECTED_ARGS = ["exec","playwright","test",FILE,"--project=chromium","--grep",TITLE,"--retries=0","--workers=1","--reporter=json"];
const OUTCOMES = ["passed", "failed", "timedOut", "skipped", "interrupted"];
const SCOPE_FAILURES = [
  "NONE", "CAPABILITY_OR_SPAWN_UNAVAILABLE", "CONTAINMENT_UNAVAILABLE", "DESCENDANTS_UNSETTLED",
  "DRAIN_UNAVAILABLE", "HANDLE_CLOSURE_UNAVAILABLE", "SUPERVISOR_INTERRUPTED", "TIMEOUT", "STDIO_LIMIT", "ROOT_NONZERO",
];
const SUPERVISOR_KEYS = ["schemaVersion","mechanism","subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped",
  "nativeExitCode","nativeSignal","nativeTimedOut","stdoutOverflow","stderrOverflow","stdoutBytes","stderrBytes",
  "terminationRequested","killEscalated","residualAtNativeExit","ownedGroupsObserved","birthIdentitiesObserved",
  "coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed","failure"];
const boundedInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const exact = (input, keys) => !!input && Object.getPrototypeOf(input) === Object.prototype
  && Object.keys(input).sort().join() === [...keys].sort().join();
const choose = (value, choices, fallback = "unknown") => choices.includes(value) ? value : fallback;
function invalid() { throw Error("P6_CLOSED_UNAVAILABLE"); }
function canonical(bytes, parsed, reencode) {
  if (!Buffer.isBuffer(bytes) || !bytes.equals(reencode(parsed))) invalid();
  return parsed;
}

function projectProof(outcome) {
  if (!exact(outcome, ["refusal", "cleanup", "phases", "rawFrames"])
      || ![...bridgeModule.REFUSALS, "NONE"].includes(outcome.refusal)
      || !["SETTLED", "UNVERIFIED"].includes(outcome.cleanup)
      || !Array.isArray(outcome.phases) || outcome.phases.length > 3
      || !boundedInteger(outcome.rawFrames, 0, 32)) invalid();
  let total = 0, requestCount = 0;
  const phases = outcome.phases.map((row, index) => {
    if (!exact(row, ["phase","title","tax","commit","sameDocument"]) || row.phase !== bridgeModule.PHASES[index]
        || !boundedInteger(row.title, 1, 32) || !boundedInteger(row.tax, 1, 32) || row.commit !== 1
        || !boundedInteger(row.sameDocument, 0, 31)) invalid();
    total += row.commit + row.sameDocument;
    requestCount += row.commit + row.title + row.tax;
    return { phase: row.phase, title: row.title, tax: row.tax, commit: row.commit, sameDocument: row.sameDocument };
  });
  if (outcome.rawFrames < total || requestCount > 32
      || (outcome.refusal === "NONE" && (phases.length !== 3 || outcome.cleanup !== "SETTLED" || outcome.rawFrames !== total))) invalid();
  return { refusal: outcome.refusal, cleanup: outcome.cleanup, phases, rawFrames: outcome.rawFrames };
}

/** @param {unknown} execution */
export function encodeP6TestWitness(outcome, execution = emptyExecution()) {
  const projection = outcome === undefined || outcome === null ? null : projectProof(outcome);
  const bytes = Buffer.from(JSON.stringify({ schema: ARTIFACT_SCHEMA, case: TITLE, projection, execution: projectExecution(execution) }) + "\n");
  if (bytes.length > 4096) invalid();
  return bytes;
}
function readP6TestWitness(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 4096) invalid();
  const object = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!exact(object, ["schema", "case", "projection", "execution"]) || object.schema !== ARTIFACT_SCHEMA || object.case !== TITLE) invalid();
  const value = canonical(bytes, object, value => encodeP6TestWitness(value.projection, value.execution));
  return { projection: value.projection, execution: value.execution };
}
function readWitness(attachments) {
  if (!Array.isArray(attachments) || attachments.length > 16) return null;
  const selected = attachments.filter(item => item?.name === WITNESS);
  if (selected.length !== 1) return null;
  const item = selected[0];
  if (!exact(item, ["name", "contentType", "body"]) || item.contentType !== "application/json" || typeof item.body !== "string"
      || item.body.length === 0 || item.body.length > 8192 || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.body)) return null;
  const bytes = Buffer.from(item.body, "base64");
  try { return bytes.toString("base64") === item.body ? readP6TestWitness(bytes) : null; }
  catch { return null; }
  finally { bytes.fill(0); }
}
const unavailable = () => ({ status: "unavailable", case: "unknown", witness: null, execution: null, attachmentCount: null });
export function projectNative(report) {
  try {
    let count = 0, selected;
    const files = [FILE, "calculations/calculation-mutation-safety.e2e.spec.ts", "calculation-mutation-safety.e2e.spec.ts"];
    function visit(suite, depth) {
      if (++count > 32 || depth > 10 || !Array.isArray(suite?.specs)
          || (suite.suites !== undefined && !Array.isArray(suite.suites))) invalid();
      for (const spec of suite.specs) {
        if (selected || spec?.title !== TITLE || !files.includes(spec.file) || !Array.isArray(spec.tests) || spec.tests.length !== 1) invalid();
        selected = spec.tests[0];
      }
      for (const child of suite.suites ?? []) visit(child, depth + 1);
    }
    if (!Array.isArray(report?.errors) || report.errors.length || !Array.isArray(report.suites)) return unavailable();
    for (const suite of report.suites) visit(suite, 0);
    if (!selected || selected.projectName !== "chromium" || selected.expectedStatus !== "passed"
        || !Array.isArray(selected.results) || selected.results.length !== 1) return unavailable();
    const run = selected.results[0];
    if (run.retry !== 0 || !OUTCOMES.includes(run.status) || !Array.isArray(run.errors)
        || (run.status === "passed" && (selected.status !== "expected" || run.errors.length !== 0))
        || (["failed", "timedOut", "interrupted"].includes(run.status) && selected.status !== "unexpected")
        || (run.status === "skipped" && selected.status !== "skipped")) return unavailable();
    const witness = readWitness(run.attachments);
    return { status: "available", case: run.status, witness: witness?.projection ?? null, execution: witness?.execution ?? null,
      attachmentCount: Array.isArray(run.attachments) && run.attachments.length <= 16 ? run.attachments.length : null };
  } catch { return unavailable(); }
}
export function projectScope(value) {
  if (!exact(value, SUPERVISOR_KEYS) || value.schemaVersion !== 1 || value.mechanism !== "LINUX_SESSION_SUBREAPER_PIDFD_V1") return "UNKNOWN";
  const booleans = ["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","nativeTimedOut","stdoutOverflow","stderrOverflow",
    "terminationRequested","killEscalated","residualAtNativeExit","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"];
  if (booleans.some(key => typeof value[key] !== "boolean") || !SCOPE_FAILURES.includes(value.failure)
      || ![null, "SIGTERM", "SIGKILL", "OTHER"].includes(value.nativeSignal)
      || (value.nativeExitCode !== null && !boundedInteger(value.nativeExitCode, 0, 255))
      || !boundedInteger(value.ownedGroupsObserved, 0, 129) || !boundedInteger(value.birthIdentitiesObserved, 0, 128)
      || !boundedInteger(value.stdoutBytes, 0, 8_388_608) || !boundedInteger(value.stderrBytes, 0, 8_388_608)) return "UNKNOWN";
  if (["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"].some(key => !value[key])) return "UNKNOWN";
  if (["nativeTimedOut","stdoutOverflow","stderrOverflow","terminationRequested","killEscalated","residualAtNativeExit"].some(key => value[key])
      || value.nativeSignal !== null || !value.ownedGroupsObserved || !value.birthIdentitiesObserved) return "SETTLED_WITH_FAILURE";
  return value.failure === "NONE" && value.nativeExitCode === 0 ? "SETTLED" : "SETTLED_WITH_FAILURE";
}
export function projectRuntime(receipt, code, launches, scope) {
  return {
    runnerExit: choose(code, [0, 1]), launches,
    keyOutcome: choose(receipt?.keyOutcome, ["not-attempted","rollback-confirmed","deleted-confirmed","unverified"]),
    keyDeleted: receipt?.keyDeleted === true, dbClosed: receipt?.dbClosed === true, custodyRetained: receipt?.custody !== null,
    nativeExit: Array.isArray(receipt?.childExitCodes) && receipt.childExitCodes.length === 1
      ? choose(receipt.childExitCodes[0], [0,1]) : "unknown",
    failureCount: Array.isArray(receipt?.failures) ? Math.min(receipt.failures.length, 65) : "unknown",
    nativeScope: scope, physicalShutdown: "unknown", authAbsence: "unknown",
  };
}
function projectFinal(native, runtime, ephemeralRemoved) {
  if (!exact(native, ["status","case","witness","execution","attachmentCount"])
      || !["available","unavailable"].includes(native.status) || ![...OUTCOMES,"unknown"].includes(native.case)
      || (native.attachmentCount !== null && !boundedInteger(native.attachmentCount, 0, 16))
      || (native.status === "unavailable" && (native.case !== "unknown" || native.witness !== null || native.execution !== null || native.attachmentCount !== null))
      || (native.status === "available" && native.case === "unknown")) invalid();
  const witness = native.witness === null ? null : projectProof(native.witness);
  const execution = native.execution === null ? null : projectExecution(native.execution);
  const fields = ["runnerExit","launches","keyOutcome","keyDeleted","dbClosed","custodyRetained","nativeExit","failureCount","nativeScope","physicalShutdown","authAbsence"];
  if (!exact(runtime, fields) || ![0,1,"unknown"].includes(runtime.runnerExit) || ![0,1].includes(runtime.launches)
      || !["not-attempted","rollback-confirmed","deleted-confirmed","unverified","unknown"].includes(runtime.keyOutcome)
      || ![0,1,"unknown"].includes(runtime.nativeExit) || (runtime.failureCount !== "unknown" && !boundedInteger(runtime.failureCount, 0, 65))
      || !["SETTLED","SETTLED_WITH_FAILURE","UNKNOWN"].includes(runtime.nativeScope)
      || runtime.physicalShutdown !== "unknown" || runtime.authAbsence !== "unknown"
      || [runtime.keyDeleted,runtime.dbClosed,runtime.custodyRetained,ephemeralRemoved].some(value => typeof value !== "boolean")
      || runtime.keyDeleted !== (runtime.keyOutcome === "deleted-confirmed")
      || (runtime.launches === 0 && (runtime.nativeExit !== "unknown" || runtime.nativeScope !== "UNKNOWN"))) invalid();
  const diagnosticQualified = native.status === "available" && native.case === "passed" && native.attachmentCount === 1
      && witness?.refusal === "NONE" && runtime.runnerExit === 0 && runtime.launches === 1
      && runtime.keyDeleted && runtime.dbClosed && !runtime.custodyRetained && runtime.nativeExit === 0
      && runtime.failureCount === 0 && runtime.nativeScope === "SETTLED" && ephemeralRemoved && executionQualified(execution);
  return { schema: ARTIFACT_SCHEMA, case: TITLE, evidence: "diagnostic-only", acceptance: 0,
    native: { status: native.status, case: native.case, witness, execution, attachmentCount: native.attachmentCount },
    runtime: Object.fromEntries(fields.map(key => [key, runtime[key]])), ephemeralRemoved, diagnosticQualified };
}
export function encodeClosed(native, runtime, ephemeralRemoved) {
  const bytes = Buffer.from(JSON.stringify(projectFinal(native, runtime, ephemeralRemoved)) + "\n");
  if (bytes.length > MAX) invalid();
  return bytes;
}
export function decodeClosed(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX) invalid();
  const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!exact(parsed, ["schema","case","evidence","acceptance","native","runtime","ephemeralRemoved","diagnosticQualified"])) invalid();
  return canonical(bytes, parsed, value => encodeClosed(value.native, value.runtime, value.ephemeralRemoved));
}

async function readBounded(path, maximum, fixedSize = true) {
  let handle, bytes;
  try {
    const expected = await lstat(path);
    if (!expected.isFile() || (fixedSize && (expected.size < 1 || expected.size > maximum))) return undefined;
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const actual = await handle.stat();
    if (!actual.isFile() || !sameInode(actual, expected) || actual.size !== expected.size) return undefined;
    bytes = Buffer.alloc((fixedSize ? actual.size : maximum) + 1);
    let at = 0;
    while (at < bytes.length) {
      const result = await handle.read(bytes, at, bytes.length - at, null);
      if (!result.bytesRead) break;
      at += result.bytesRead;
    }
    if (at < 1 || at > maximum || (fixedSize && at !== actual.size)) return undefined;
    return Buffer.from(bytes.subarray(0, at));
  } finally { bytes?.fill(0); await handle?.close(); }
}
async function readFixedObject(path, size) {
  let bytes;
  try {
    bytes = await readBounded(path, size);
    return bytes ? JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) : undefined;
  } catch { return undefined; }
  finally { bytes?.fill(0); }
}
export function configSource(cwd, folder) {
  return "import base from " + JSON.stringify(join(cwd, "playwright.config.ts")) + ";\n"
    + "const cwd = " + JSON.stringify(cwd) + ";\n"
    + "export default { ...base, reporter:\"json\", testDir:" + JSON.stringify(join(cwd, "tests/e2e"))
    + ", preserveOutput:\"never\", outputDir:" + JSON.stringify(join(folder, "output"))
    + ", globalSetup:base.globalSetup.map(p=>cwd+\"/\"+p), globalTeardown:cwd+\"/\"+base.globalTeardown,"
    + " webServer:{...base.webServer,cwd}, use:{...base.use,headless:true,trace:\"off\",video:\"off\",screenshot:\"off\"} };\n";
}
/** Require the exact inner scope disposition before the retained outer runtime settles. */
export function bindOwnedScope(handle, readScope, reflect, onSettled) {
  let scope = "UNKNOWN";
  const done = handle.done.then(async result => {
    scope = projectScope(await readScope());
    reflect(scope);
    return result.code === 0 && scope !== "SETTLED" ? { ...result, code: 1 } : result;
  });
  return { ...handle, done, async stop() {
    const stopped = await handle.stop();
    await done;
    if (scope === "UNKNOWN" || stopped?.forced || stopped?.signal) throw Error("P6_SCOPE_DISPOSAL_UNVERIFIED");
    onSettled();
    return stopped;
  } };
}

function operationBinding(env) {
  return {
    version: 1, runOwner: owner(env), source: env.GITHUB_SHA,
    config: sha(readFileSync(join(env.GITHUB_WORKSPACE, "supabase/config.toml"))),
  };
}
function equalBinding(given, expected) {
  return exact(given, Object.keys(expected)) && Object.keys(expected).every(key => given[key] === expected[key]);
}
function exclusiveReceipt(path, value) {
  const descriptor = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { writeFileSync(descriptor, JSON.stringify(value)); fsyncSync(descriptor); }
  finally { closeSync(descriptor); }
}
async function stackIntent(env) {
  acceptHosted(env);
  await readStage(env);
  exclusiveReceipt(join(scopePath(env), "stack-intent.json"), operationBinding(env));
}
export function dependencyStopAdmitted(expected, intent, attempt, disposal) {
  if (!equalBinding(intent, expected)) return false;
  if (attempt === null) return true; // Exact confirmed absence, not read failure.
  return equalBinding(attempt, expected) && exact(disposal, [...Object.keys(expected), "scope", "outerSettled"])
    && equalBinding(Object.fromEntries(Object.keys(expected).map(key => [key, disposal[key]])), expected)
    && ["SETTLED", "SETTLED_WITH_FAILURE"].includes(disposal.scope) && disposal.outerSettled === true;
}
async function stopStack(env) {
  acceptHosted(env);
  const scope = scopePath(env);
  await matchScope(env, scope);
  const expected = operationBinding(env);
  const intent = await readFixedObject(join(scope, "stack-intent.json"), 4096);
  const attemptPath = join(scope, "probe-native-intent.json");
  let attempt;
  try {
    await lstat(attemptPath);
    attempt = await readFixedObject(attemptPath, 4096);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    attempt = null;
  }
  const disposal = attempt === null ? undefined : await readFixedObject(join(scope, "probe-disposal.json"), 4096);
  if (!dependencyStopAdmitted(expected, intent, attempt, disposal)) negate();
  capture("supabase", ["stop"], 60_000);
}
async function run(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "P6_COLL_OUTPUT_SCOPE")) negate();
  const { receipt } = await readStage(env);
  if (!exactStageContainer(inspectSingle(["inspect", receipt.id]), {
    id: receipt.id, imageRef: receipt.imageRef, imageId: receipt.imageId, runOwner: receipt.runOwner,
  })) negate();
  const binding = operationBinding(env);
  const ownScope = scopePath(env);
  if (!equalBinding(await readFixedObject(join(ownScope, "stack-intent.json"), 4096), binding)) negate();
  const cwd = process.cwd();
  const folder = await mkdtemp(join(env.RUNNER_TEMP, "p6-auth-private-"));
  await matchScope(env, folder);
  const config = join(folder, "p6.config.ts"), nativePath = join(folder, "native.json");
  const script = join(folder, "supervisor.py"), supervisionReceiptPath = join(folder, "supervision.json");
  let native = unavailable(), lifecycle = projectRuntime(undefined, undefined, 0, "UNKNOWN");
  let ephemeralRemoved = false, launches = 0, outcome = "UNKNOWN", settledOuter = false;
  try {
    await writeFile(config, configSource(cwd, folder), { flag: "wx", mode: 0o600 });
    await writeFile(script, SUPERVISOR_PY, { flag: "wx", mode: 0o600 });
    const childEnv = { ...env, PLAYWRIGHT_BROWSERS_PATH: receipt.tree, P6_COLL_OUTPUT_SCOPE: folder,
      PLAYWRIGHT_JSON_OUTPUT_NAME: nativePath };
    const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS } = await import("../ci/with-calendar-feed-runtime.mjs");
    const result = await runCalendarFeedRuntime({ mode: "browser", env: childEnv, cwd }, {
      launch(command, args, currentEnv, observe) {
        assert.equal(launches, 0); assert.equal(command, "pnpm"); assert.deepEqual(args, BROWSER_ARGS);
        exclusiveReceipt(join(ownScope, "probe-native-intent.json"), binding);
        launches = 1;
        // Original launchOwned owns the outer group. Its key/dependency
        // settlement is gated on the inner session/subreaper receipt.
        const handle = launchOwned("/usr/bin/python3", [script], currentEnv, cwd, observe);
        return bindOwnedScope(handle, () => readFixedObject(supervisionReceiptPath, 4096),
          scope => { outcome = scope; }, () => {
            exclusiveReceipt(join(ownScope, "probe-disposal.json"), { ...binding, scope: outcome, outerSettled: true });
            settledOuter = true;
          });
      },
    });
    if (settledOuter) native = projectNative(await readFixedObject(nativePath, 16 * 1024 * 1024));
    lifecycle = projectRuntime(result.receipt, result.exitCode, launches, outcome);
  } catch {
    // All raw errors stay private; a missing awaited receipt never passes.
    lifecycle = projectRuntime(undefined, undefined, launches > 0 ? 1 : 0, outcome);
  } finally {
    if (launches === 0 || settledOuter) {
      try { await rm(folder, { recursive: true, force: false }); ephemeralRemoved = true; }
      catch { /* Exact private ephemeral-report folder only. */ }
    }
  }
  const bytes = encodeClosed(native, lifecycle, ephemeralRemoved);
  await writeFile(join(env.RUNNER_TEMP, WITNESS), bytes, { flag: "wx", mode: 0o600 });
  if (!decodeClosed(bytes).diagnosticQualified) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  const noExtras = process.argv.length <= 3;
  const task = noExtras && action === "--stage" ? stage(process.env)
    : noExtras && action === "--stack-intent" ? stackIntent(process.env)
    : noExtras && action === "--stop-stack" ? stopStack(process.env)
    : noExtras && action === undefined ? run(process.env) : Promise.reject(Error("P6_ARGUMENT_REFUSED"));
  task.catch(() => { console.error("p6-auth-readiness-control-unavailable"); process.exitCode = 1; });
}
