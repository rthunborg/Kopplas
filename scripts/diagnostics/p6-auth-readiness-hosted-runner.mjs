/** Exact create-only P-6 diagnostic. Module imports have no runtime side effects. */
import assert from "node:assert/strict";
import * as headerFS from "node:fs";
import {types as headerTypes} from "node:util";
import { performance } from "node:perf_hooks";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync, realpathSync, statSync, fstatSync, readSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readlink, realpath, rm, stat, writeFile, link, unlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve, posix } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import optionalLoadIdentity from "../../tests/support/p6-emitted-load-identity-reader.cjs";
import p6ResponseOrder from "../../tests/support/p6-response-order.cjs";
import p6ResponseOverlay from "../../tests/support/p6-response-overlay.cjs";
import p6ResponseReader from "../../tests/support/p6-response-order-reader.cjs";
import { createOwnedCommandBridge } from "./owned-command-live-bridge.mjs";
import ownedCommandResult from "./owned-command-result.cjs";
const { projectOptionalLoadIdentity, unavailable: optionalLoadUnavailable } = optionalLoadIdentity;
const requireHere = createRequire(import.meta.url);


// Optional fixed browser-enforcement facts from the already delivered owned event.
const P6_ENFORCEMENT_BLOCKED = Object.freeze({
  'csp':'CSP','mixed-content':'MIXED_CONTENT','origin':'ORIGIN','inspector':'INSPECTOR',
  'integrity':'INTEGRITY','subresource-filter':'SUBRESOURCE_FILTER','content-type':'CONTENT_TYPE',
  'coep-frame-resource-needs-coep-header':'CROSS_ORIGIN_POLICY',
  'coop-sandboxed-iframe-cannot-navigate-to-coop-page':'CROSS_ORIGIN_POLICY',
  'corp-not-same-origin':'CROSS_ORIGIN_POLICY',
  'corp-not-same-origin-after-defaulted-to-same-origin-by-coep':'CROSS_ORIGIN_POLICY',
  'corp-not-same-origin-after-defaulted-to-same-origin-by-dip':'CROSS_ORIGIN_POLICY',
  'corp-not-same-origin-after-defaulted-to-same-origin-by-coep-and-dip':'CROSS_ORIGIN_POLICY',
  'corp-not-same-site':'CROSS_ORIGIN_POLICY','sri-message-signature-mismatch':'INTEGRITY',
});
const P6_ENFORCEMENT_CORS = new Set([
  'DisallowedByMode','InvalidResponse','WildcardOriginNotAllowed','MissingAllowOriginHeader',
  'MultipleAllowOriginValues','InvalidAllowOriginValue','AllowOriginMismatch','InvalidAllowCredentials',
  'CorsDisabledScheme','PreflightInvalidStatus','PreflightDisallowedRedirect','PreflightWildcardOriginNotAllowed',
  'PreflightMissingAllowOriginHeader','PreflightMultipleAllowOriginValues','PreflightInvalidAllowOriginValue',
  'PreflightAllowOriginMismatch','PreflightInvalidAllowCredentials','PreflightMissingAllowExternal',
  'PreflightInvalidAllowExternal','InvalidAllowMethodsPreflightResponse','InvalidAllowHeadersPreflightResponse',
  'MethodDisallowedByPreflightResponse','HeaderDisallowedByPreflightResponse','RedirectContainsCredentials',
  'InsecureLocalNetwork','InvalidLocalNetworkAccess','NoCorsRedirectModeNotFollow','LocalNetworkAccessPermissionDenied',
]);
const P6_ENFORCEMENT_CATEGORIES = ['UNKNOWN',...new Set(Object.values(P6_ENFORCEMENT_BLOCKED))];
const p6EnforcementUnknown = () => ({blocked:'UNKNOWN',cors:'UNKNOWN'});
export function classifyP6BrowserEnforcement(event) {
  const result = p6EnforcementUnknown();
  // Never inspect errorText, failedParameter, request headers/body, or arbitrary values.
  try {
    const reason = event?.blockedReason;
    if (typeof reason === 'string' && Object.hasOwn(P6_ENFORCEMENT_BLOCKED,reason)) result.blocked = P6_ENFORCEMENT_BLOCKED[reason];
  } catch { /* Missing/unusable category remains unknown. */ }
  try {
    const reason = event?.corsErrorStatus?.corsError;
    if (typeof reason === 'string' && P6_ENFORCEMENT_CORS.has(reason)) result.cors = 'RECOGNIZED_CORS';
  } catch { /* Missing/unusable category remains unknown. */ }
  return result;
}
const p6EnforcementKeys = (value,keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const p6EnforcementUnavailable = () => ({schema:1,kind:'P6_BROWSER_ENFORCEMENT',capture:'UNAVAILABLE',
  scope:'ADMITTED_BASELINE_TITLE_TAX_RESPONSES',rows:[],acceptance:0});
export function projectP6BrowserEnforcement(value) {
  if (!p6EnforcementKeys(value,['schema','kind','capture','scope','rows','acceptance']) || value.schema !== 1
      || value.kind !== 'P6_BROWSER_ENFORCEMENT' || value.scope !== 'ADMITTED_BASELINE_TITLE_TAX_RESPONSES'
      || value.acceptance !== 0 || !Array.isArray(value.rows)) throw Error('P6_ENFORCEMENT_SHAPE');
  if (value.capture === 'UNAVAILABLE') {
    if (value.rows.length) throw Error('P6_ENFORCEMENT_SHAPE');
    return p6EnforcementUnavailable();
  }
  if (value.capture !== 'CAPTURED' || value.rows.length !== 2) throw Error('P6_ENFORCEMENT_SHAPE');
  const rows = value.rows.map((row,index) => {
    if (!p6EnforcementKeys(row,['role','terminal','blocked','cors']) || row.role !== ['TITLE','TAX'][index]
        || !['FAILED','FINISHED','UNOBSERVED'].includes(row.terminal)
        || !P6_ENFORCEMENT_CATEGORIES.includes(row.blocked) || !['UNKNOWN','RECOGNIZED_CORS'].includes(row.cors)
        || (row.terminal !== 'FAILED' && (row.blocked !== 'UNKNOWN' || row.cors !== 'UNKNOWN'))) throw Error('P6_ENFORCEMENT_SHAPE');
    return {role:row.role,terminal:row.terminal,blocked:row.blocked,cors:row.cors};
  });
  return {schema:1,kind:value.kind,capture:value.capture,scope:value.scope,rows,acceptance:0};
}
export function selectP6BrowserEnforcement(records) {
  try {
    if (!Array.isArray(records) || records.length !== 2) return p6EnforcementUnavailable();
    const rows = ['TITLE','TAX'].map(role => {
      const selected = records.filter(record => record.role === role);
      if (selected.length !== 1) throw Error('P6_ENFORCEMENT_SELECTION');
      const row = selected[0];
      if (row.admissions !== 1 || row.bound !== true) throw Error('P6_ENFORCEMENT_SELECTION');
      const terminal = row.terminal === 'failed' ? 'FAILED' : row.terminal === 'finished' ? 'FINISHED'
        : row.terminal === undefined ? 'UNOBSERVED' : null;
      if (!terminal) throw Error('P6_ENFORCEMENT_SELECTION');
      const category = terminal === 'FAILED' && row.enforcement ? row.enforcement : p6EnforcementUnknown();
      return {role,terminal,blocked:category.blocked,cors:category.cors};
    });
    return projectP6BrowserEnforcement({schema:1,kind:'P6_BROWSER_ENFORCEMENT',capture:'CAPTURED',
      scope:'ADMITTED_BASELINE_TITLE_TAX_RESPONSES',rows,acceptance:0});
  } catch { return p6EnforcementUnavailable(); }
}

const P6_NAV_SAME_DOCUMENT = ['sameDocument','historySameDocument'];
const P6_NAV_CROSS_DOCUMENT = ['reload','reloadBypassingCache','restore','restoreWithPost','historyDifferentDocument','differentDocument'];
const P6_ABORT_CANCEL_CLASSES = ['TRUE','FALSE','ABSENT','UNAVAILABLE'];
const P6_ABORT_NAV_CLASSES = ['CROSS_DOCUMENT_START_OBSERVED','RENDERER_CURRENT_TAB_REQUEST_OBSERVED','NONE_OBSERVED','UNAVAILABLE'];

export function p6NavigationPrecursor(previous,event,frameId,committedLoader,requested = false) {
  if (previous === 'CROSS_DOCUMENT_START_OBSERVED' || !committedLoader || event?.frameId !== frameId) return previous;
  if (requested) return event.disposition === 'currentTab' ? 'RENDERER_CURRENT_TAB_REQUEST_OBSERVED' : previous;
  if (event.loaderId === committedLoader || P6_NAV_SAME_DOCUMENT.includes(event.navigationType)) return previous;
  if (P6_NAV_CROSS_DOCUMENT.includes(event.navigationType) && typeof event.loaderId === 'string' && event.loaderId.length > 0)
    return 'CROSS_DOCUMENT_START_OBSERVED';
  return previous === 'NONE_OBSERVED' ? 'UNAVAILABLE' : previous;
}

export function p6FailureEventObservation(canceled,navigation) {
  const flag = canceled === true ? 'TRUE' : canceled === false ? 'FALSE' : canceled === undefined ? 'ABSENT' : 'UNAVAILABLE';
  return {canceled:flag,navigation};
}


// Diagnostic event-delivery ordering only. No cancellation command or actor claim.
// Optional same-callback close initiation; fixed facts, never an actuator claim.
const p6CloseUnavailable = () => ({capture:'UNAVAILABLE',page:'UNAVAILABLE',context:'UNAVAILABLE',browser:'UNAVAILABLE'});
function p6CloseOwn(value,key) {
  if (!value || typeof value !== 'object' || headerTypes.isProxy(value)) return undefined;
  const d=Object.getOwnPropertyDescriptor(value,key);
  return d && Object.hasOwn(d,'value') ? d.value : undefined;
}
export function projectP6CloseInitiation(value) {
  if (!value || typeof value !== 'object' || headerTypes.isProxy(value)
      || Object.getPrototypeOf(value)!==Object.prototype
      || Reflect.ownKeys(value).length!==4) invalid();
  const capture=p6CloseOwn(value,'capture'),page=p6CloseOwn(value,'page'),context=p6CloseOwn(value,'context'),browser=p6CloseOwn(value,'browser');
  if (capture==='UNAVAILABLE') {
    if (page!=='UNAVAILABLE'||context!=='UNAVAILABLE'||browser!=='UNAVAILABLE') invalid();
    return p6CloseUnavailable();
  }
  if (capture!=='CAPTURED'||!['OPEN','CLOSING'].includes(page)||!['OPEN','CLOSING'].includes(context)
      ||!['NOT_STARTED','STARTED'].includes(browser)) invalid();
  return {capture,page,context,browser};
}
export function captureP6CloseInitiation(page,context,browser) {
  try {
    if (!page || !context || !browser || [page,context,browser].some(v=>typeof v!=='object'||headerTypes.isProxy(v))
        || p6CloseOwn(page,'browserContext')!==context || p6CloseOwn(context,'_browser')!==browser) return p6CloseUnavailable();
    const p=p6CloseOwn(page,'_closedState'),c=p6CloseOwn(context,'_closedStatus'),b=p6CloseOwn(browser,'_startedClosing');
    if (!['open','closing'].includes(p)||!['open','closing'].includes(c)||typeof b!=='boolean') return p6CloseUnavailable();
    return {capture:'CAPTURED',page:p.toUpperCase(),context:c.toUpperCase(),browser:b?'STARTED':'NOT_STARTED'};
  } catch { return p6CloseUnavailable(); }
}
function p6CloseInitiationFitsExecution(execution) {
  const first=execution?.cancellationOrder?.first;
  if (!first || first.closeInitiation===undefined) return false;
  if (execution.bodyOutcome!=='FAILED'||execution.baselineComplete!==false||execution.route!=='NOT_INSTALLED'
      ||!execution.firstBodyFailure?.point?.startsWith('BASELINE_')) return false;
  const key=first.role==='TITLE'?'title':first.role==='TAX'?'tax':undefined;
  return !!key && [execution.terminalAtFailure,execution.terminalAfterDrain].some(snapshot=>{
    const row=snapshot?.[key];return snapshot?.capture==='CAPTURED'&&snapshot.phase==='BASELINE'
      &&row?.cardinality==='SINGLE'&&row.calls===1&&row.nativeTerminal==='FAILED'&&row.nativeFailure==='ABORTED'
      &&row.abortObservation?.canceled==='TRUE';
  });
}

const P6_ORDER_KEYS = ['capture','scope','first','catchOrder','finallyOrder','pageCloseOrder','contextCloseOrder','browserDisconnectOrder','unavailableReason'];
const P6_ORDER_FIRST_KEYS = ['role','order','testStatus','catchEntered','finallyEntered','pageClosed','contextCloseObserved','browserConnected'];
const P6_ORDER_STATUSES = ['passed','failed','timedOut','skipped','interrupted','UNAVAILABLE'];
const p6OrderExact = (value, names) => !!value && Object.getPrototypeOf(value) === Object.prototype
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value,name));
const P6_ORDER_UNAVAILABLE = ['REGISTRY','SELECTED_SET','RECORDER'];
const p6OrderUnavailable = (reason = 'RECORDER') => ({capture:'UNAVAILABLE',scope:'ADMITTED_BASELINE_TITLE_TAX_RESPONSES',first:null,
  catchOrder:null,finallyOrder:null,pageCloseOrder:null,contextCloseOrder:null,browserDisconnectOrder:null,
  unavailableReason:P6_ORDER_UNAVAILABLE.includes(reason) ? reason : 'RECORDER'});
export function projectP6CancellationOrder(value) {
  if (!p6OrderExact(value,P6_ORDER_KEYS) || value.scope !== 'ADMITTED_BASELINE_TITLE_TAX_RESPONSES') invalid();
  if (value.capture === 'UNAVAILABLE') {
    if (P6_ORDER_KEYS.slice(2,-1).some(key => value[key] !== null) || !P6_ORDER_UNAVAILABLE.includes(value.unavailableReason)) invalid();
    return p6OrderUnavailable(value.unavailableReason);
  }
  if (value.capture !== 'CAPTURED' || value.unavailableReason !== null) invalid();
  const keys = P6_ORDER_KEYS.slice(3,-1), orders = [];
  for (const key of keys) {
    const order = value[key];
    if (order !== null && (!Number.isInteger(order) || order < 1 || order > 32)) invalid();
    if (order !== null) orders.push(order);
  }
  if (value.finallyOrder !== null && value.catchOrder !== null && value.finallyOrder <= value.catchOrder) invalid();
  let first = null;
  if (value.first !== null) {
    const item = value.first;
    const hasCloseInitiation=Object.hasOwn(item,'closeInitiation');
    if (!p6OrderExact(item,[...P6_ORDER_FIRST_KEYS,...(hasCloseInitiation?['closeInitiation']:[])]) || !['TITLE','TAX'].includes(item.role)
        || !Number.isInteger(item.order) || item.order < 1 || item.order > 32
        || !P6_ORDER_STATUSES.includes(item.testStatus)
        || !['catchEntered','finallyEntered','pageClosed','contextCloseObserved','browserConnected'].every(key => typeof item[key] === 'boolean')) invalid();
    for (const [field,key] of [['catchEntered','catchOrder'],['finallyEntered','finallyOrder'],['contextCloseObserved','contextCloseOrder']]) {
      if (item[field] !== (value[key] !== null && value[key] < item.order)) invalid();
    }
    if ((value.pageCloseOrder !== null && value.pageCloseOrder < item.order && !item.pageClosed)
        || (value.browserDisconnectOrder !== null && value.browserDisconnectOrder < item.order && item.browserConnected)) invalid();
    first = Object.fromEntries(P6_ORDER_FIRST_KEYS.map(key => [key,item[key]]));
    if (hasCloseInitiation) {
      if (item.pageClosed || item.contextCloseObserved || !item.browserConnected) invalid();
      const d=Object.getOwnPropertyDescriptor(item,'closeInitiation');
      if (!d || !Object.hasOwn(d,'value')) invalid();
      first.closeInitiation=projectP6CloseInitiation(d.value);
    }
    orders.push(item.order);
  }
  if (new Set(orders).size !== orders.length) invalid();
  return {capture:'CAPTURED',scope:value.scope,first,...Object.fromEntries(keys.map(key => [key,value[key]])),unavailableReason:null};
}
export function createP6CancellationOrder() {
  let valid = true, sequence = 0, unavailableReason = 'RECORDER';
  const state = {catchOrder:null,finallyOrder:null,pageCloseOrder:null,contextCloseOrder:null,browserDisconnectOrder:null};
  const owned = new WeakSet();
  const next = () => { if (++sequence > 32) { valid = false; return null; } return sequence; };
  return Object.freeze({
    unavailable(reason = 'RECORDER') { if (valid) unavailableReason = P6_ORDER_UNAVAILABLE.includes(reason) ? reason : 'RECORDER'; valid = false; },
    mark(name) {
      try {
        if (!Object.hasOwn(state,name) || state[name] !== null) { valid = false; return; }
        state[name] = next();
      } catch { valid = false; }
    },
    cancel(testStatus,pageClosed,browserConnected,closeInitiation) {
      try {
        if (!P6_ORDER_STATUSES.includes(testStatus) || typeof pageClosed !== 'boolean' || typeof browserConnected !== 'boolean') { valid = false; return null; }
        const order = next();
        if (!valid) return null;
        const observation = {order,testStatus,catchEntered:state.catchOrder !== null,finallyEntered:state.finallyOrder !== null,
          pageClosed,contextCloseObserved:state.contextCloseOrder !== null,browserConnected};
        // Optional invalid/unavailable inputs never change original chronology.
        if (closeInitiation!==undefined) { try { observation.closeInitiation=projectP6CloseInitiation(closeInitiation); } catch {} }
        Object.freeze(observation);
        owned.add(observation);
        return observation;
      } catch { valid = false; return null; }
    },
    snapshot(candidates) {
      try {
        if (!valid) return p6OrderUnavailable(unavailableReason);
        if (!Array.isArray(candidates) || candidates.length > 2) return p6OrderUnavailable('SELECTED_SET');
        const roles = new Set(), observations = new Set();
        for (const item of candidates) {
          if (!p6OrderExact(item,['role','observation']) || !['TITLE','TAX'].includes(item.role) || roles.has(item.role)
              || !owned.has(item.observation) || observations.has(item.observation)) return p6OrderUnavailable('SELECTED_SET');
          roles.add(item.role); observations.add(item.observation);
        }
        const selected = [...candidates].sort((a,b) => a.observation.order - b.observation.order)[0];
        return projectP6CancellationOrder({capture:'CAPTURED',scope:'ADMITTED_BASELINE_TITLE_TAX_RESPONSES',
          first:selected ? {role:selected.role,...selected.observation} : null,...state,unavailableReason:null});
      } catch { return p6OrderUnavailable(); }
    },
  });
}



// The only admitted domain is the original baseline Title/Tax Response pair.
export function selectP6AdmittedCancellationOrder(order, records) {
  try {
    if (!Array.isArray(records) || records.length > 32) return p6OrderUnavailable('SELECTED_SET');
    const selected = [];
    for (const row of records) {
      if (p6OrderExact(row,['admitted']) && row.admitted === false) continue;
      if (!p6OrderExact(row,['admitted','role','admissions','bound','terminal','canceled','observation'])
          || row.admitted !== true || !['TITLE','TAX'].includes(row.role) || row.admissions !== 1 || row.bound !== true)
        return p6OrderUnavailable('SELECTED_SET');
      selected.push(row);
    }
    if (selected.length !== 2 || new Set(selected.map(row => row.role)).size !== 2) return p6OrderUnavailable('SELECTED_SET');
    const candidates = [];
    for (const row of selected) {
      if (row.terminal === 'finished' && row.canceled === 'ABSENT' && row.observation === null) continue;
      if (row.terminal !== 'failed' || row.canceled !== 'TRUE' || row.observation === null) return p6OrderUnavailable('SELECTED_SET');
      candidates.push({role:row.role,observation:row.observation});
    }
    return order.snapshot(candidates);
  } catch { return p6OrderUnavailable('SELECTED_SET'); }
}

// Optional fixed lifecycle observers never participate in the required owner list.
export function createP6OptionalCancellationRegistry(order) {
  const attempts = [];
  let started = false, active = false, closed = false;
  const unavailable = () => { active = false; order.unavailable('REGISTRY'); };
  const detach = () => {
    for (const {source,event,callback} of attempts) {
      try { source.off(event,callback); } catch { /* Verify actual detachment independently. */ }
    }
    let detached = true;
    for (const {source,event,callback} of attempts) {
      try {
        const listeners = source.listeners(event);
        if (!Array.isArray(listeners) || listeners.includes(callback)) detached = false;
      } catch { detached = false; }
    }
    return detached;
  };
  const present = () => attempts.length === 3 && attempts.every(({source,event,callback}) => {
    const listeners = source.listeners(event);
    return Array.isArray(listeners) && listeners.filter(item => item === callback).length === 1;
  });
  return Object.freeze({
    unavailable,
    enroll(page,context,browser) {
      if (started || closed) { unavailable(); return false; }
      started = true;
      try {
        for (const [source,event,name] of [[page,'close','pageCloseOrder'],[context,'close','contextCloseOrder'],
          [browser,'disconnected','browserDisconnectOrder']]) {
          const callback = () => {
            if (closed) return;
            try { order.mark(name); } catch { unavailable(); }
          };
          // A source may register and then throw. Own the attempt first.
          attempts.push({source,event,callback});
          source.on(event,callback);
        }
        if (!present()) throw Error('P6_OPTIONAL_LISTENER_UNAVAILABLE');
        active = true;
        return true;
      } catch {
        unavailable();
        detach();
        return false;
      }
    },
    available() {
      if (!active || closed) return false;
      try { if (present()) return true; } catch { /* Optional metadata loss only. */ }
      unavailable();
      detach();
      return false;
    },
    close() {
      closed = true;
      active = false;
      const detached = detach();
      if (!detached) order.unavailable('REGISTRY');
      return detached;
    },
  });
}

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

function createBridge({ api, page, server, target, testInfo, admittedBrowser }) {
  const cancellationOrder = createP6CancellationOrder();
  const optionalCancellation = createP6OptionalCancellationRegistry(cancellationOrder);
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
  let active, refusal, closed = false, disposed = false, optionalDisposed = true;
  let previousLoader = frame._currentDocument.documentId;
  let stage = 0, pendingNav, rawFrames = 0;
  let ownedCommandBridge;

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

  let firstSelectedCloseInitiationTaken=false;
  function readSelectedCloseInitiation(row) {
    try {
      if (firstSelectedCloseInitiationTaken || row.cancellationAdmissions!==1 || !['TITLE','TAX'].includes(row.cancellationRole)) return undefined;
      firstSelectedCloseInitiationTaken=true;
      if (row.cancellationResponse?.request()!==row.link?.request || row.link.request._existingResponse()!==row.cancellationResponse
          || map.get(page,'Page',server.Page)!==implementation || map.get(page.context(),'BrowserContext')!==context) return p6CloseUnavailable();
      const browser=map.get(admittedBrowser,'Browser',server.Browser);
      return captureP6CloseInitiation(implementation,context,browser);
    } catch { return p6CloseUnavailable(); }
  }

  function onTerminal(event, terminal) {
    const row = rows.get(event.requestId);
    if (!row) return;
    if (!row.link || row.terminal) return reject('UNBOUND');
    row.terminal = terminal;
    try { ownedCommandBridge?.terminal(row.link.request,terminal); } catch { /* Optional metadata only. */ }
    if (terminal === 'failed') {
      if (active?.phase === 'BASELINE' && active.commit && row.phase === active && !row.isDocument && row.loader === active.commit.loader)
        row.abortObservation = p6FailureEventObservation(event.canceled,active.navigationPrecursor);
      if (active?.phase === 'BASELINE' && active.commit && row.phase === active && !row.isDocument
          && row.loader === active.commit.loader && event.canceled === true) {
        try {
          if (optionalCancellation.available()) row.cancellationOrder = cancellationOrder.cancel(testInfo?.status ?? 'UNAVAILABLE',page.isClosed(),admittedBrowser.isConnected(),readSelectedCloseInitiation(row));
          else cancellationOrder.unavailable('REGISTRY');
        } catch { cancellationOrder.unavailable(); }
      }
      // Optional classification only after the existing exact response-role admission.
      try {
        if (active?.phase === 'BASELINE' && active.commit && row.phase === active && !row.isDocument
            && row.loader === active.commit.loader && row.cancellationAdmissions === 1
            && ['TITLE','TAX'].includes(row.cancellationRole) && row.link?.request
            && row.cancellationResponse?.request() === row.link.request
            && row.link.request._existingResponse() === row.cancellationResponse)
          row.browserEnforcement = classifyP6BrowserEnforcement(event);
      } catch { /* Optional facts cannot alter original failure delivery. */ }
      row.failureWake?.();
    }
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
    for (const [event, requested] of [['Page.frameStartedNavigating',false],['Page.frameRequestedNavigation',true]]) {
      attach(session,event, value => {
        const committedLoader = active?.commit?.loader;
        if (active?.phase === 'BASELINE' && committedLoader === frame._currentDocument?.documentId)
          active.navigationPrecursor = p6NavigationPrecursor(active.navigationPrecursor,value,frameId,committedLoader,requested);
      });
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
  // Enrollment is optional, follows original owner admission and cannot reject ARM.
  try {
    if (ownerStatus() === 'VALID') optionalCancellation.enroll(page,page.context(),admittedBrowser);
    else optionalCancellation.unavailable();
  } catch { optionalCancellation.unavailable(); }
  // Read-only private capabilities: no new domain, listener, request or lifecycle.
  try { ownedCommandBridge = createOwnedCommandBridge({session,manager,server,frame,context,page,target,ownerStatus,rows,byRequest,
    state:() => ({closed,refusal,active,pendingNav})}); } catch { /* Original admission remains authoritative. */ }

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
      const observeTerminal = () => {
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
      };
      return Object.freeze({ document: row === active.commit, terminal: () => row.terminal, observeTerminal,
        noteCancellationRole(role) {
          if (row.phase.phase !== 'BASELINE') return;
          row.cancellationAdmissions = Math.min(2,(row.cancellationAdmissions ?? 0) + 1);
          if (!['TITLE','TAX'].includes(role) || row.cancellationAdmissions !== 1) cancellationOrder.unavailable('SELECTED_SET');
          else { row.cancellationRole = role; row.cancellationResponse = actual;
            try { ownedCommandBridge?.admit(row); } catch { /* Optional metadata only. */ }
          }
        },
        observeFailure() {
          try {
            return observeTerminal() === 'FAILED'
              ? classifyP6NativeFailure(row.link.request.failure()?.errorText) : 'UNAVAILABLE';
          } catch { return 'UNAVAILABLE'; }
        },
        observeAbort() {
          try { return observeTerminal() === 'FAILED' ? row.abortObservation : undefined; }
          catch { return undefined; }
        },
        watchFailure() {
          const state = observeTerminal();
          if (state === 'FAILED') return {until:Promise.resolve(OWNED_NATIVE_FAILURE),detach() {}};
          if (state !== 'UNOBSERVED' || row.failureWake) return undefined;
          let resolve;
          const until = new Promise(done => { resolve = done; });
          const notify = () => { if (observeTerminal() === 'FAILED') resolve(OWNED_NATIVE_FAILURE); };
          row.failureWake = notify;
          return {until,detach() { if (row.failureWake === notify) delete row.failureWake; }};
        },
      });
    } catch { reject('OWNER'); return undefined; }
  }

  function captureFirstUnresolvedRow(row) {
    try {
      if (ownerStatus() !== 'VALID' || !active || active.phase !== 'BASELINE' || row.phase !== active
          || !row.link || row.terminal !== undefined || !token(row.loader) || !token(active.commit?.loader)) return undefined;
      const rowKind = row.isDocument === true && row !== active.commit ? 'OTHER_DOCUMENT'
        : row.isDocument === false ? 'SAME_TARGET_POST' : undefined;
      if (!rowKind || row.cancellationAdmissions !== undefined || row.cancellationRole !== undefined) return undefined;
      return projectP6BridgeRow({phase:'BASELINE',rowKind,roleAdmission:'UNADMITTED',
        loaderMatch:row.loader === active.commit.loader ? 'CURRENT_COMMIT' : 'OTHER',terminal:'UNOBSERVED',linked:true});
    } catch { return undefined; }
  }

  function phaseComplete(note) {
    const incompleteGuard = (code, observation) => { note?.(code, observation); return false; };
    if (closed || refusal || !active) return incompleteGuard('BRIDGE_PHASE');
    if (!active.commit) return incompleteGuard('BRIDGE_COMMIT');
    if (pendingNav) return incompleteGuard('BRIDGE_PENDING_NAV');
    if (active.expectedPublic.length) return incompleteGuard('BRIDGE_PUBLIC_QUEUE');
    if (active.publicFrames !== 1 + active.same) return incompleteGuard('BRIDGE_PUBLIC_COUNT');
    if (active.commit.loader !== frame._currentDocument?.documentId) return incompleteGuard('BRIDGE_LOADER');
    const unresolved = [...rows.values()].find(row => row.phase === active && (!row.link || !row.terminal));
    if (unresolved) return incompleteGuard(unresolved.link ? 'BRIDGE_ROW_NONTERMINAL' : 'BRIDGE_ROW_UNLINKED',
      unresolved.link ? captureFirstUnresolvedRow(unresolved) : undefined);
    if (!requireOwner()) return incompleteGuard('BRIDGE_OWNER');
    previousLoader = active.commit.loader;
    phaseResults.push(Object.freeze({ commit: 1, sameDocument: active.same }));
    if (active.phase === 'BASELINE') { try { ownedCommandBridge?.seal(); } catch { /* Optional metadata only. */ } }
    active = undefined;
    return true;
  }

  function close() {
    if (closed) return disposed && optionalDisposed;
    try { ownedCommandBridge?.close(); } catch { /* Restore before original listener/row disposal. */ }
    closed = true;
    try {
      for (const [source, event, callback] of listeners) source.off(event, callback);
      disposed = listeners.every(([source, event, callback]) => !source.listeners(event).includes(callback));
      if (!disposed) reject('CLEANUP');
    } catch { reject('CLEANUP'); }
    optionalDisposed = optionalCancellation.close();
    if (!optionalDisposed) reject('CLEANUP');
    rows.clear();
    active = undefined;
    pendingNav = undefined;
    return disposed && optionalDisposed;
  }

  return Object.freeze({
    begin(phase) {
      if (closed || refusal || active || phase !== PHASES[stage] || !requireOwner()) return reject('ORDER');
      stage++;
      active = { phase, commit: undefined, same: 0, publicFrames: 0, expectedPublic: [], navigationPrecursor:'NONE_OBSERVED' };
      try { ownedCommandBridge?.begin(); } catch { /* Optional metadata only. */ }
      return true;
    },
    admit, admitResponse, phaseComplete, close,
    ownedCommandFinal() { if (!ownedCommandBridge) throw Error("P6_COMMAND_BRIDGE_NOT_INSTALLED"); return ownedCommandBridge.final(); },
    noteCancellationEvent(name) { cancellationOrder.mark(name); },
    cancellationSnapshot() {
      if (!optionalCancellation.available()) return p6OrderUnavailable('REGISTRY');
      try {
        if (ownerStatus() !== 'VALID') return p6OrderUnavailable('SELECTED_SET');
        const records = [...rows.values()].filter(row => row.phase.phase === 'BASELINE').map(row => {
          if (row.cancellationRole === undefined) return {admitted:false};
          const request = row.link?.request, response = row.cancellationResponse;
          return {admitted:true,role:row.cancellationRole,admissions:row.cancellationAdmissions,
            bound:!!request && !!response && byRequest.get(request) === row && response.request() === request && request._existingResponse() === response,
            terminal:row.terminal,canceled:row.abortObservation?.canceled ?? 'ABSENT',observation:row.cancellationOrder ?? null};
        });
        return selectP6AdmittedCancellationOrder(cancellationOrder,records);
      } catch { return p6OrderUnavailable('SELECTED_SET'); }
    },
    browserEnforcementSnapshot() {
      try {
        if (closed || refusal || ownerStatus() !== 'VALID') return p6EnforcementUnavailable();
        const records = [...rows.values()].filter(row => row.phase.phase === 'BASELINE' && row.cancellationRole !== undefined).map(row => {
          const request = row.link?.request, response = row.cancellationResponse;
          return {role:row.cancellationRole,admissions:row.cancellationAdmissions,
            bound:!!request && !!response && byRequest.get(request) === row && response.request() === request
              && request._existingResponse() === response,
            terminal:row.terminal,enforcement:row.browserEnforcement};
        });
        return selectP6BrowserEnforcement(records);
      } catch { return p6EnforcementUnavailable(); }
    },
    outcome: () => Object.freeze({ refusal: refusal ?? 'NONE', phases: [...phaseResults], rawFrames, disposed:disposed && optionalDisposed }),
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
const FINAL_GUARDS = Object.freeze([
  "OUTER_DRAIN","OUTER_OPERATIONS","OUTER_INPUT_GAP","OUTER_ROW_CAP","ADAPTER_MISSING",
  "ADAPTER_PHASE","ADAPTER_BASELINE_FAILURE","ADAPTER_DOCUMENT","ADAPTER_CONTROLS","ADAPTER_QUIET",
  "ADAPTER_DRAIN","ADAPTER_PUBLIC_OPERATIONS","ADAPTER_NATIVE_OPERATIONS","ADAPTER_INPUT_GAP",
  "ADAPTER_ROW_CAP","ADAPTER_NO_REPLAY","ADAPTER_SLOT_COUNT","BRIDGE_PHASE","BRIDGE_COMMIT",
  "BRIDGE_PENDING_NAV","BRIDGE_PUBLIC_QUEUE","BRIDGE_PUBLIC_COUNT","BRIDGE_LOADER",
  "BRIDGE_ROW_UNLINKED","BRIDGE_ROW_NONTERMINAL","BRIDGE_OWNER","UNAVAILABLE",
]);
const EXECUTION_KEYS = ['capture','bodyOutcome','firstBodyFailure','baselineComplete','route','drain','caseListeners','bridgeListeners','pendingAtFailure','pendingAfterDrain','terminalAtFailure','terminalAfterDrain','cancellationOrder'];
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
const NATIVE_FAILURE_CLASSES = Object.freeze(["ABORTED","CONNECTION_CLOSED","CONNECTION_RESET","INCOMPLETE_CHUNKED_ENCODING",
  "CONTENT_LENGTH_MISMATCH","TIMED_OUT","OTHER","UNAVAILABLE"]);
export function classifyP6NativeFailure(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 128) return "UNAVAILABLE";
  return NATIVE_FAILURE_CLASSES.slice(0,-2).find(item => `net::ERR_${item}` === value) ?? "OTHER";
}
const OWNED_NATIVE_FAILURE = Object.freeze({kind:"NATIVE_FAILURE"});
export function waitP6BaselineResponse(finished, failure, reportAwaited) {
  const settlement = finished.then(value => {
    reportAwaited(value === null ? "RESOLVED_NULL" : "OTHER");
    return {kind:"FINISHED",value};
  }, () => {
    reportAwaited("REJECTED");
    return {kind:"REJECTED"};
  });
  return Promise.race([settlement,failure]);
}
const TERMINAL_VALUES = ['FINISHED','FAILED','UNOBSERVED','UNAVAILABLE'];
const AWAIT_VALUES = ['PENDING','RESOLVED_NULL','REJECTED','OTHER','UNAVAILABLE'];
const terminalSlotUnavailable = () => ({cardinality:'UNAVAILABLE',calls:null,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE',nativeFailure:null,abortObservation:null});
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
    if (!exact(row,['cardinality','calls','nativeTerminal','awaited','nativeFailure','abortObservation']) || !TERMINAL_VALUES.includes(row.nativeTerminal) || !AWAIT_VALUES.includes(row.awaited)) invalid();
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
    const eligible = value.phase === 'BASELINE' && key !== 'document' && row.cardinality === 'SINGLE' && row.nativeTerminal === 'FAILED';
    if (eligible ? !NATIVE_FAILURE_CLASSES.includes(row.nativeFailure) : row.nativeFailure !== null) invalid();
    const observed = row.abortObservation;
    if (eligible ? !exact(observed,['canceled','navigation']) || !P6_ABORT_CANCEL_CLASSES.includes(observed.canceled)
      || !P6_ABORT_NAV_CLASSES.includes(observed.navigation) : observed !== null) invalid();
    result[key] = {cardinality:row.cardinality,calls:row.calls,nativeTerminal:row.nativeTerminal,awaited:row.awaited,nativeFailure:row.nativeFailure,
      abortObservation:eligible ? {canceled:observed.canceled,navigation:observed.navigation} : null};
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
// Fixed same-point metadata only. Absence preserves every legacy witness byte.
function projectP6BridgeRow(value) {
  if (value === null || typeof value !== 'object' || headerTypes.isProxy(value)
      || Object.getPrototypeOf(value) !== Object.prototype) invalid();
  const fields = ['phase','rowKind','roleAdmission','loaderMatch','terminal','linked'];
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(descriptors).sort().join(',') !== fields.slice().sort().join(',')
      || fields.some(key => !Object.hasOwn(descriptors[key],'value'))) invalid();
  const v = Object.fromEntries(fields.map(key => [key,descriptors[key].value]));
  if (v.phase !== 'BASELINE' || !['OTHER_DOCUMENT','SAME_TARGET_POST'].includes(v.rowKind)
      || v.roleAdmission !== 'UNADMITTED' || !['CURRENT_COMMIT','OTHER'].includes(v.loaderMatch)
      || v.terminal !== 'UNOBSERVED' || v.linked !== true
      || (v.rowKind === 'OTHER_DOCUMENT' && v.loaderMatch !== 'OTHER')) invalid();
  return Object.freeze({phase:v.phase,rowKind:v.rowKind,roleAdmission:v.roleAdmission,loaderMatch:v.loaderMatch,terminal:v.terminal,linked:true});
}
function p6BridgeRowFitsFailure(row, pending, terminal) {
  return row?.roleAdmission === 'UNADMITTED' && pending?.overflowMask === 0 && pending.counts.every(count => count === 0)
    && terminal?.capture === 'CAPTURED' && terminal.phase === 'BASELINE'
    && terminal.extras.extraCalls === 0 && terminal.extras.otherPhaseCalls === 0
    && terminal.extras.unclassified === false && terminal.extras.overflow === false
    && ['document','title','tax'].every(key => terminal[key].cardinality === 'SINGLE' && terminal[key].calls === 1
      && terminal[key].nativeTerminal === 'FINISHED' && terminal[key].awaited === 'RESOLVED_NULL');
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
    const hasBridgeRow = Object.hasOwn(item,'bridgeRow');
    if (!exact(item,['point','region','finalGuard',...(hasBridgeRow ? ['bridgeRow'] : [])]) || typeof item.point !== 'string' || !Object.hasOwn(EXECUTION_POINTS,item.point) || item.region !== EXECUTION_POINTS[item.point]
        || (!['UNKNOWN','AFTER_BASELINE'].includes(item.point) && value.baselineComplete)
        || (item.point === 'AFTER_BASELINE' && !value.baselineComplete)) invalid();
    if (item.point === 'BASELINE_FINAL_GUARDS' ? !FINAL_GUARDS.includes(item.finalGuard) : item.finalGuard !== null) invalid();
    first = {point:item.point,region:item.region,finalGuard:item.finalGuard}; atFailure = projectPending(value.pendingAtFailure);
    if (hasBridgeRow) {
      if (item.point !== 'BASELINE_FINAL_GUARDS' || item.finalGuard !== 'BRIDGE_ROW_NONTERMINAL') invalid();
      const descriptor = Object.getOwnPropertyDescriptor(item,'bridgeRow');
      if (!descriptor || !Object.hasOwn(descriptor,'value')) invalid();
      first.bridgeRow = projectP6BridgeRow(descriptor.value);
    }
  } else if (value.firstBodyFailure !== null || value.pendingAtFailure !== null) invalid();
  if (value.bodyOutcome === 'PASSED' && !value.baselineComplete) invalid();
  const after = value.drain === 'UNAVAILABLE' ? null : projectPending(value.pendingAfterDrain);
  if (value.drain === 'UNAVAILABLE' && value.pendingAfterDrain !== null) invalid();
  const terminalAtFailure = value.bodyOutcome === 'FAILED' ? projectTerminalSnapshot(value.terminalAtFailure) : null;
  if (value.bodyOutcome !== 'FAILED' && value.terminalAtFailure !== null) invalid();
  const terminalAfterDrain = value.drain !== 'UNAVAILABLE' ? projectTerminalSnapshot(value.terminalAfterDrain) : null;
  if (value.drain === 'UNAVAILABLE' && value.terminalAfterDrain !== null) invalid();
  if (first?.bridgeRow && !p6BridgeRowFitsFailure(first.bridgeRow,atFailure,terminalAtFailure)) invalid();
  return {capture:'CAPTURED',bodyOutcome:value.bodyOutcome,firstBodyFailure:first,baselineComplete:value.baselineComplete,
    route:value.route,drain:value.drain,caseListeners:value.caseListeners,bridgeListeners:value.bridgeListeners,
    pendingAtFailure:atFailure,pendingAfterDrain:after,terminalAtFailure,terminalAfterDrain,cancellationOrder:projectP6CancellationOrder(value.cancellationOrder)};
}
function executionQualified(value) {
  return value?.capture === 'CAPTURED' && value.bodyOutcome === 'PASSED' && value.firstBodyFailure === null && value.baselineComplete
    && value.route === 'REMOVED' && value.drain === 'DRAINED' && value.caseListeners === 'REMOVED' && value.bridgeListeners === 'REMOVED'
    && value.pendingAfterDrain?.overflowMask === 0 && value.pendingAfterDrain.counts.every(count => count === 0);
}
export function createP6Execution() {
  let valid = true, active = 'UNKNOWN', body = 'UNAVAILABLE', first = null, baseline = false, mask = 0;
  let finalGuard = null, bridgeRow, cancellationOrder = p6OrderUnavailable();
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
    finalGuard(code, observation) { safe(() => {
      if (body === 'UNAVAILABLE' && active === 'BASELINE_FINAL_GUARDS' && finalGuard === null && FINAL_GUARDS.includes(code)) {
        finalGuard = code;
        if (code === 'BRIDGE_ROW_NONTERMINAL' && observation !== undefined) {
          try { bridgeRow = projectP6BridgeRow(observation); } catch { /* Optional metadata loss preserves the original guard. */ }
        }
      }
    }); },
    bodyFailed(terminal) { safe(() => {
      if (body !== 'UNAVAILABLE') return;
      body = 'FAILED';
      first = {point:active,region:EXECUTION_POINTS[active],finalGuard:active === 'BASELINE_FINAL_GUARDS' ? finalGuard ?? 'UNAVAILABLE' : null};
      atFailure = snapshot();
      terminalAtFailure = projectTerminalSnapshot(terminal ?? terminalSnapshotUnavailable());
      if (active === 'BASELINE_FINAL_GUARDS' && finalGuard === 'BRIDGE_ROW_NONTERMINAL' && bridgeRow !== undefined
          && p6BridgeRowFitsFailure(bridgeRow,atFailure,terminalAtFailure)) first.bridgeRow = bridgeRow;
    }); },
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
    cancellationOrder(value) { try { cancellationOrder = projectP6CancellationOrder(value); } catch { cancellationOrder = p6OrderUnavailable(); } },
    unavailable() { valid = false; },
    outcome() { try { return valid ? projectExecution({capture:'CAPTURED',bodyOutcome:body,firstBodyFailure:first,baselineComplete:baseline,
      route,drain,caseListeners,bridgeListeners,pendingAtFailure:atFailure,pendingAfterDrain:afterDrain,terminalAtFailure,terminalAfterDrain,cancellationOrder}) : emptyExecution(); }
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
      token.observeFailure = typeof match.observeFailure === 'function' ? match.observeFailure : undefined;
      token.observeAbort = typeof match.observeAbort === 'function' ? match.observeAbort : undefined;
      if (match.document === true && wire === undefined) token.slot = 'document';
      else if (match.document === false && wire?.owned === true && ['title','tax'].includes(wire.kind)
          && typeof wire.action === 'string' && wire.action.length > 0 && wire.action.length <= 256) token.slot = wire.kind;
      else token.slot = 'extra';
      if (token.slot === 'title' || token.slot === 'tax') match.noteCancellationRole?.(token.slot === 'title' ? 'TITLE' : 'TAX');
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
        else if (!calls.length) snapshot[slot] = {cardinality:'NONE',calls:0,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE',nativeFailure:null,abortObservation:null};
        else if (calls.length > 1) snapshot[slot] = {cardinality:'AMBIGUOUS',calls:calls.length,nativeTerminal:'UNAVAILABLE',awaited:'UNAVAILABLE',nativeFailure:null,abortObservation:null};
        else {
          const token = calls[0];
          let native = 'UNAVAILABLE';
          if (!token.nativeInvalid) {
            try { native = token.observe?.() ?? 'UNAVAILABLE'; } catch { native = 'UNAVAILABLE'; }
            if (!TERMINAL_VALUES.includes(native) || native === 'UNAVAILABLE') { token.nativeInvalid = true; native = 'UNAVAILABLE'; }
          }
          let failureClass = null, abortObservation = null;
          if (phase.name === 'BASELINE' && slot !== 'document' && native === 'FAILED') {
            try { failureClass = token.observeFailure?.() ?? 'UNAVAILABLE'; } catch { failureClass = 'UNAVAILABLE'; }
            if (!NATIVE_FAILURE_CLASSES.includes(failureClass)) failureClass = 'UNAVAILABLE';
            let observed;
            try { observed = token.observeAbort?.(); } catch { /* Treat unavailable data as unknown. */ }
            abortObservation = observed ?? {canceled:'UNAVAILABLE',navigation:'UNAVAILABLE'};
          }
          snapshot[slot] = {cardinality:'SINGLE',calls:1,nativeTerminal:native,awaited:token.awaited,nativeFailure:failureClass,abortObservation};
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
    phase = { name, documentBound: false, operations: 0, slots: tracked(), faults: tracked(), controls: false, baselineFailure:false, watchedFailureSlots:new Set() };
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
    let finished, watch;
    try {
      const slot = terminalToken?.slot;
      if ((entered.name === 'BASELINE' || entered.name === 'RECOVERY') && (slot === 'title' || slot === 'tax') && !entered.watchedFailureSlots.has(slot)) {
        entered.watchedFailureSlots.add(slot);
        watch = match.watchFailure?.();
      }
      terminalAwaited(terminalToken, 'PENDING');
      const completion = actualResponse.finished();
      if (watch) {
        const observed = await waitP6BaselineResponse(completion, watch.until, value => terminalAwaited(terminalToken,value));
        if (observed.kind === 'NATIVE_FAILURE') { entered.baselineFailure = true; return false; }
        if (observed.kind === 'REJECTED') return stop('COMPLETION');
        finished = observed.value;
      } else {
        finished = await completion;
        terminalAwaited(terminalToken, finished === null ? 'RESOLVED_NULL' : 'OTHER');
      }
    } catch { terminalAwaited(terminalToken, 'REJECTED'); return stop('COMPLETION'); }
    finally { watch?.detach(); }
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
    const note = (code, observation) => execution?.finalGuard(code, observation);
    const incompleteGuard = code => { note(code); return stop('COMPLETION'); };
    if (!phase || closed || incomplete) note('ADAPTER_PHASE');
    requirePhase();
    if (phase.baselineFailure) return incompleteGuard('ADAPTER_BASELINE_FAILURE');
    if (!phase.documentBound) return incompleteGuard('ADAPTER_DOCUMENT');
    if (!phase.controls) return incompleteGuard('ADAPTER_CONTROLS');
    if (!quiet) return incompleteGuard('ADAPTER_QUIET');
    if (!drained) return incompleteGuard('ADAPTER_DRAIN');
    if (operations !== 0) return incompleteGuard('ADAPTER_PUBLIC_OPERATIONS');
    if (phase.operations !== 0) return incompleteGuard('ADAPTER_NATIVE_OPERATIONS');
    if (inputGaps !== 0) return incompleteGuard('ADAPTER_INPUT_GAP');
    if (saturated !== false) return incompleteGuard('ADAPTER_ROW_CAP');
    if (originalNoReplay !== true) return incompleteGuard('ADAPTER_NO_REPLAY');
    const slots = phase.name === 'FAULT'
      ? SLOTS.map(key => phase.faults[key].filter(row => row.aborted && row.failed).length)
      : SLOTS.map(key => phase.slots[key].length);
    if (slots.some(count => count < 1 || count > 32)) return incompleteGuard('ADAPTER_SLOT_COUNT');
    if (!bridge.phaseComplete(note)) return stop('COMPLETION');
    completed.push({ phase: phase.name, title: slots[0], tax: slots[1] });
    if (phase.name === "BASELINE") { try { p6ResponseOrder.seal(); } catch { /* Optional observer only. */ } }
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
    ownedCommandFinal() { return bridge.ownedCommandFinal(); },
    noteCancellationEvent(name) { try { bridge.noteCancellationEvent?.(name); } catch { /* Optional metadata cannot change the body. */ } },
    cancellationSnapshot() { try { return bridge.cancellationSnapshot?.() ?? p6OrderUnavailable(); } catch { return p6OrderUnavailable(); } },
    browserEnforcementSnapshot() { try { return bridge.browserEnforcementSnapshot?.() ?? p6EnforcementUnavailable(); } catch { return p6EnforcementUnavailable(); } },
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

const SUPERVISOR_PY = "# Native-only hosted Linux session/subreaper supervisor. No PID/name/port/global inventory.\nimport ctypes\nimport errno\nimport json\nimport os\nimport selectors\nimport signal\nimport subprocess\nimport sys\nimport time\n\nINTERRUPTED = False\n\ndef interrupt(_signal, _frame):\n    global INTERRUPTED\n    INTERRUPTED = True\n\nCAP = 8 * 1024 * 1024\nNATIVE_TIMEOUT = 840\n\ndef hosted(env, platform):\n    return (platform == \"linux\" and env.get(\"CI\") == \"true\" and env.get(\"GITHUB_ACTIONS\") == \"true\"\n            and env.get(\"RUNNER_ENVIRONMENT\") == \"github-hosted\"\n            and env.get(\"GITHUB_JOB\") == \"p6-auth-readiness\" and env.get(\"GITHUB_RUN_ATTEMPT\") == \"1\"\n            and env.get(\"GITHUB_REF\") == \"refs/heads/codex/diagnostic-35-8-p6-request-local-order-20261208\")\n\ndef parse_stat(raw):\n    tail = raw[raw.rfind(\")\") + 2:].split()\n    if len(tail) < 20:\n        raise ValueError(\"STAT_UNAVAILABLE\")\n    return {\"state\": tail[0], \"parent\": int(tail[1]), \"group\": int(tail[2]), \"session\": int(tail[3]), \"birth\": int(tail[19])}\n\nclass Kernel:\n    def __init__(self):\n        self.pid = os.getpid()\n    def prepare(self):\n        if not hosted(os.environ, sys.platform) or not hasattr(os, \"pidfd_open\") or not hasattr(signal, \"pidfd_send_signal\"):\n            raise RuntimeError(\"CAPABILITY_UNAVAILABLE\")\n        libc = ctypes.CDLL(None, use_errno=True)\n        value = ctypes.c_int()\n        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(value), 0, 0, 0) != 0 or value.value != 1:\n            raise RuntimeError(\"SUBREAPER_UNAVAILABLE\")\n        if self.children(self.pid):\n            raise RuntimeError(\"INITIAL_CHILDREN_UNAVAILABLE\")\n    def children(self, pid):\n        with open(f\"/proc/{pid}/task/{pid}/children\", \"r\", encoding=\"ascii\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"CHILD_LIST_BOUND\")\n        return [int(x) for x in raw.split()]\n    def info(self, pid):\n        with open(f\"/proc/{pid}/stat\", \"r\", encoding=\"utf-8\", errors=\"replace\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"STAT_BOUND\")\n        return parse_stat(raw)\n    def open(self, pid):\n        return os.pidfd_open(pid, 0)\n    def send(self, fd, sig):\n        signal.pidfd_send_signal(fd, sig, None, 0)\n    def close(self, fd):\n        os.close(fd)\n    def reap(self, pid):\n        os.waitpid(pid, os.WNOHANG)\n\nclass OwnedScope:\n    def __init__(self, kernel, root):\n        self.kernel, self.root = kernel, root\n        self.records, self.groups = {}, set()\n        self.coverage = True\n    def scan(self):\n        queue, seen = [self.kernel.pid], set()\n        while queue:\n            parent = queue.pop()\n            if parent in seen:\n                continue\n            seen.add(parent)\n            if len(seen) > 129:\n                self.coverage = False\n                return\n            try:\n                children = self.kernel.children(parent)\n            except (FileNotFoundError, ProcessLookupError):\n                continue\n            except Exception:\n                self.coverage = False\n                continue\n            for pid in children:\n                try:\n                    info = self.kernel.info(pid)\n                    if info[\"parent\"] != parent:\n                        continue  # Reparent race is rescanned from the subreaper root.\n                    identity = (pid, info[\"birth\"])\n                    if identity not in self.records:\n                        if len(self.records) >= 128:\n                            self.coverage = False\n                            return\n                        fd = self.kernel.open(pid)\n                        try:\n                            again = self.kernel.info(pid)\n                        except Exception:\n                            self.kernel.close(fd)\n                            raise\n                        if again[\"birth\"] != info[\"birth\"] or again[\"parent\"] != parent:\n                            self.kernel.close(fd)\n                            continue\n                        self.records[identity] = fd\n                    self.groups.add((info[\"session\"], info[\"group\"]))\n                    queue.append(pid)\n                except (FileNotFoundError, ProcessLookupError):\n                    continue\n                except Exception:\n                    self.coverage = False\n    def signal_owned(self, sig):\n        sent = False\n        for (pid, birth), fd in list(self.records.items()):\n            try:\n                info = self.kernel.info(pid)\n                if info[\"birth\"] == birth and info[\"state\"] != \"Z\":\n                    self.kernel.send(fd, sig)  # pidfd, not a racy PID or unowned process-group number.\n                    sent = True\n            except (FileNotFoundError, ProcessLookupError):\n                pass\n            except OSError as error:\n                if error.errno != errno.ESRCH:\n                    self.coverage = False\n            except Exception:\n                self.coverage = False\n        return sent\n    def reap_adopted(self):\n        try:\n            for pid in self.kernel.children(self.kernel.pid):\n                if pid != self.root:\n                    try:\n                        self.kernel.reap(pid)\n                    except (ChildProcessError, ProcessLookupError):\n                        pass\n        except Exception:\n            self.coverage = False\n    def empty(self):\n        try:\n            return self.coverage and not self.kernel.children(self.kernel.pid)\n        except Exception:\n            self.coverage = False\n            return False\n    def close(self):\n        closed = True\n        for fd in self.records.values():\n            try:\n                self.kernel.close(fd)\n            except Exception:\n                self.coverage = False\n                closed = False\n        return closed\n\nSTAGE_WORDS = (\n    \"before-marked-setup\", \"login-open\", \"login-ready\", \"login-submit\", \"login-destination\", \"create-page\",\n    \"create-open\", \"create-input\", \"create-context-ready\", \"create-submit\", \"editor-destination\", \"editor-visible\", \"outside-setup\",\n)\nSAFE_LINES = tuple((\"E35_8_STAGE \" + name + \" FAIL\").encode(\"ascii\") for name in STAGE_WORDS)\nSAFE_LINES += tuple(json.dumps({\"event\": \"calendar_feed.response\", \"status\": status}, separators=(\",\", \":\")).encode(\"ascii\") for status in (200, 404, 429, 503))\n\nclass Pipes:\n    def __init__(self, child):\n        self.selector = selectors.DefaultSelector()\n        self.streams = [child.stdout, child.stderr]\n        self.counts, self.overflow, self.eof = [0, 0], [False, False], [False, False]\n        self.markers, self.partial = [b\"\", b\"\"], [False, False]\n        self.emitted = 0\n        for index, stream in enumerate(self.streams):\n            os.set_blocking(stream.fileno(), False)\n            self.selector.register(stream, selectors.EVENT_READ, index)\n    def pump(self, wait):\n        if not self.selector.get_map():\n            time.sleep(wait)\n            return\n        for key, _ in self.selector.select(wait):\n            index = key.data\n            amount = 65536 if self.overflow[index] else max(1, min(65536, CAP - self.counts[index] + 1))\n            try:\n                chunk = os.read(key.fileobj.fileno(), amount)\n            except BlockingIOError:\n                continue\n            if not chunk:\n                self.selector.unregister(key.fileobj)\n                key.fileobj.close()\n                self.eof[index] = True\n            else:\n                if self.counts[index] + len(chunk) > CAP:\n                    self.overflow[index] = True\n                self.counts[index] = min(CAP, self.counts[index] + len(chunk))\n                for offset, line in enumerate(chunk.split(b\"\\n\")):\n                    if offset:\n                        if not self.partial[index] and self.markers[index].rstrip(b\"\\r\") in SAFE_LINES and self.emitted < 32:\n                            stream = sys.stdout if index == 0 else sys.stderr\n                            stream.write(self.markers[index].rstrip(b\"\\r\").decode(\"ascii\") + \"\\n\")\n                            stream.flush()\n                            self.emitted += 1\n                        self.markers[index], self.partial[index] = b\"\", False\n                    if not self.partial[index]:\n                        if len(line) + len(self.markers[index]) <= 128:\n                            self.markers[index] += line\n                        else:\n                            self.markers[index], self.partial[index] = b\"\", True\n    def drained(self):\n        return all(self.eof)\n    def close(self):\n        closed = True\n        for stream in self.streams:\n            try:\n                stream.close()\n            except Exception:\n                closed = False\n        try:\n            self.selector.close()\n        except Exception:\n            closed = False\n        return closed\n\ndef supervise(kernel, launch, pipes_factory=Pipes, clock=time.monotonic):\n    receipt = {\"schemaVersion\": 1, \"mechanism\": \"LINUX_SESSION_SUBREAPER_PIDFD_V1\", \"subreaperEnabled\": False,\n               \"nativeLaunched\": False, \"ownSessionVerified\": False, \"rootReaped\": False,\n               \"nativeExitCode\": None, \"nativeSignal\": None, \"nativeTimedOut\": False,\n               \"stdoutOverflow\": False, \"stderrOverflow\": False, \"stdoutBytes\": 0, \"stderrBytes\": 0,\n               \"terminationRequested\": False, \"killEscalated\": False, \"residualAtNativeExit\": False,\n               \"ownedGroupsObserved\": 0, \"birthIdentitiesObserved\": 0, \"coverageComplete\": False,\n               \"ownedDescendantsSettled\": False, \"pipesDrained\": False, \"handlesClosed\": False,\n               \"failure\": \"NONE\"}\n    child = pipes = scope = None\n    try:\n        kernel.prepare()\n        receipt[\"subreaperEnabled\"] = True\n        start = clock()\n        child = launch()\n        receipt[\"nativeLaunched\"] = True\n        scope = OwnedScope(kernel, child.pid)\n        pipes = pipes_factory(child)\n        first = kernel.info(child.pid)\n        receipt[\"ownSessionVerified\"] = first[\"session\"] == child.pid and first[\"group\"] == child.pid\n        if not receipt[\"ownSessionVerified\"]:\n            raise RuntimeError(\"CONTAINMENT_UNAVAILABLE\")\n        while True:\n            scope.scan()\n            scope.reap_adopted()\n            status = child.poll()\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            if status is not None:\n                receipt[\"residualAtNativeExit\"] = not scope.empty()\n                break\n            if INTERRUPTED:\n                receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n                break\n            if not scope.coverage:\n                receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\"\n                break\n            if any(pipes.overflow):\n                receipt[\"failure\"] = \"STDIO_LIMIT\"\n                break\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            pipes.pump(min(0.02, max(0, NATIVE_TIMEOUT - (clock() - start))))\n    except Exception:\n        receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\" if child else \"CAPABILITY_OR_SPAWN_UNAVAILABLE\"\n    finally:\n        if child is not None:\n            if scope is None:\n                scope = OwnedScope(kernel, child.pid)\n            end, quiet = clock() + 6, 0\n            term_end = end - 4\n            while clock() < end:\n                scope.scan()\n                scope.reap_adopted()\n                status = child.poll()\n                if clock() < term_end:\n                    receipt[\"terminationRequested\"] = scope.signal_owned(signal.SIGTERM) or receipt[\"terminationRequested\"]\n                else:\n                    receipt[\"killEscalated\"] = scope.signal_owned(signal.SIGKILL) or receipt[\"killEscalated\"]\n                if pipes is not None:\n                    try:\n                        pipes.pump(0.02)\n                    except Exception:\n                        receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n                else:\n                    time.sleep(0.02)\n                if status is not None and scope.empty() and pipes is not None and pipes.drained():\n                    quiet += 1\n                    if quiet >= 2:\n                        break\n                else:\n                    quiet = 0\n            status = child.poll()\n            receipt[\"rootReaped\"] = status is not None\n            receipt[\"nativeExitCode\"] = status if status is not None and status >= 0 else None\n            receipt[\"nativeSignal\"] = (\"SIGTERM\" if status == -15 else \"SIGKILL\" if status == -9 else \"OTHER\") if status is not None and status < 0 else None\n            receipt[\"ownedDescendantsSettled\"] = receipt[\"rootReaped\"] and scope.empty()\n            receipt[\"ownedGroupsObserved\"] = len(scope.groups)\n            receipt[\"birthIdentitiesObserved\"] = len(scope.records)\n            if pipes is not None:\n                receipt[\"stdoutBytes\"], receipt[\"stderrBytes\"] = pipes.counts\n                receipt[\"stdoutOverflow\"], receipt[\"stderrOverflow\"] = pipes.overflow\n                receipt[\"pipesDrained\"] = pipes.drained()\n                pipes_closed = pipes.close()\n            else:\n                pipes_closed = True\n                for stream in [child.stdout, child.stderr]:\n                    try:\n                        stream.close()\n                    except Exception:\n                        pipes_closed = False\n            scope_closed = scope.close()\n            receipt[\"coverageComplete\"] = scope.coverage\n            receipt[\"handlesClosed\"] = pipes_closed and scope_closed\n        if receipt[\"nativeTimedOut\"]:\n            receipt[\"failure\"] = \"TIMEOUT\"\n        elif receipt[\"stdoutOverflow\"] or receipt[\"stderrOverflow\"]:\n            receipt[\"failure\"] = \"STDIO_LIMIT\"\n        elif INTERRUPTED:\n            receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n        elif receipt[\"failure\"] == \"NONE\":\n            if not receipt[\"ownedDescendantsSettled\"]:\n                receipt[\"failure\"] = \"DESCENDANTS_UNSETTLED\"\n            elif not receipt[\"pipesDrained\"]:\n                receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n            elif not receipt[\"handlesClosed\"]:\n                receipt[\"failure\"] = \"HANDLE_CLOSURE_UNAVAILABLE\"\n            elif receipt[\"nativeExitCode\"] != 0:\n                receipt[\"failure\"] = \"ROOT_NONZERO\"\n    return receipt\n\ndef main():\n    env = os.environ\n    if len(sys.argv) != 1 or not hosted(env, sys.platform):\n        return 1\n    folder, temp = env.get(\"P6_COLL_OUTPUT_SCOPE\"), env.get(\"RUNNER_TEMP\")\n    if not folder or not temp or os.path.realpath(folder) != folder or os.path.dirname(folder) != temp or not os.path.basename(folder).startswith(\"p6-auth-private-\"):\n        return 1\n    run_owner = env.get(\"GITHUB_RUN_ID\", \"\") + \":1:p6-auth-readiness\"\n    if env.get(\"CALENDAR_FEED_CI_DISPOSABLE_STACK\") != run_owner or not env.get(\"GITHUB_RUN_ID\", \"\").isdigit():\n        return 1\n    command = [\"pnpm\", \"exec\", \"playwright\", \"test\", \"tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts\",\n               \"--project=chromium\", \"--grep\", \"P6-UNRESOLVED-SCOPE-DIAG-001\", \"--retries=0\", \"--workers=1\", \"--reporter=json\",\n               \"--config\", os.path.join(folder, \"p6.config.ts\")]\n    def launch():\n        kernel = Kernel()\n        with open(os.path.join(folder, \"supervisor-owner.json\"), \"x\", encoding=\"ascii\") as output:\n            json.dump({\"pid\": kernel.pid, \"birth\": kernel.info(kernel.pid)[\"birth\"], \"runOwner\": run_owner}, output, separators=(\",\", \":\"))\n        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,\n                                start_new_session=True, close_fds=True, bufsize=0)\n    signal.signal(signal.SIGTERM, interrupt)\n    signal.signal(signal.SIGINT, interrupt)\n    receipt = supervise(Kernel(), launch)\n    with open(os.path.join(folder, \"supervision.json\"), \"x\", encoding=\"ascii\") as output:\n        json.dump(receipt, output, separators=(\",\", \":\"))\n    return 0 if receipt[\"failure\"] == \"NONE\" else 1\n\nif __name__ == \"__main__\":\n    try:\n        sys.exit(main())\n    except Exception:\n        sys.exit(1)\n";

const BASE = "f475ec5fd86ec30a131af50c5c59cd8e91ad4b4a";
export const REF = "refs/heads/codex/diagnostic-35-8-p6-request-local-order-20261208";
const IMAGE_REPO = "mcr.microsoft.com/playwright";
const IMAGE = IMAGE_REPO + ":v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
const INDEX_DIGEST = IMAGE.split("@")[1];
const CORE_PIN = "6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27";
const BROWSER_VERSION = "149.0.7827.55";
const IMAGE_PLATFORM = "linux/amd64";
const SELECTOR = "chromium";
const BROWSER_CATALOG_PIN = "ee39bc924bc3d1bd895626c2910f1292d109bbfeeb5abd113acb45e1951cc942";
const FULL_CHROMIUM_ENTRY = "chromium-1228/chrome-linux64/chrome";
const LAUNCH_ENV_FORBIDDEN = [
  "PW_TEST_CONNECT_WS_ENDPOINT", "PW_TEST_CONNECT_HEADERS", "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH",
  "PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS", "PLAYWRIGHT_HOST_PLATFORM_OVERRIDE", "SELENIUM_REMOTE_URL",
  "LD_PRELOAD", "LD_LIBRARY_PATH", "NODE_OPTIONS", "NODE_PATH", "PWDEBUG", "DEBUG",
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
const RUNTIME_PYTHON_PROBE = "\"\"\"Fixed same-job stdlib capability probe. No app, archive extraction or child spawn.\"\"\"\nimport ctypes\nimport hashlib\nimport io\nimport json\nimport os\nimport signal\nimport stat\nimport sys\nimport tarfile\n\n\ndef need(value):\n    if not value:\n        raise ValueError(\"P6_RUNTIME_CAPABILITY\")\n\n\ndef identity(value):\n    return [str(x) for x in (value.st_dev, value.st_ino, value.st_size,\n                            value.st_mtime_ns, value.st_ctime_ns, value.st_mode, value.st_uid)]\n\n\ndef main():\n    need(len(sys.argv) == 3 and sys.argv[1] in (\"archive\", \"supervisor\"))\n    role, source = sys.argv[1:]\n    need(sys.platform == \"linux\" and sys.implementation.name == \"cpython\"\n         and sys.version_info[:2] == (3, 12) and sys.version_info.releaselevel == \"final\")\n    namespace = {\"__name__\": \"p6_runtime_check\"}\n    exec(compile(source, \"<source-bound-helper>\", \"exec\"), namespace)\n    if role == \"archive\":\n        need(hashlib.sha256(b\"abc\").hexdigest() ==\n             \"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad\")\n        need(json.dumps({\"a\": 1}, separators=(\",\", \":\")) == '{\"a\":1}')\n        with tarfile.open(fileobj=io.BytesIO(bytes(10240)), mode=\"r|*\") as archive:\n            need(list(archive) == [])\n        need(all(callable(getattr(os, name, None)) for name in\n                 (\"fdopen\", \"fchmod\", \"lstat\", \"readlink\", \"symlink\")))\n        need(all(hasattr(os, name) for name in (\"O_NOFOLLOW\", \"O_CREAT\", \"O_EXCL\")))\n    else:\n        libc = ctypes.CDLL(None, use_errno=True)\n        previous = ctypes.c_int()\n        need(libc.prctl(37, ctypes.byref(previous), 0, 0, 0) == 0)\n        fd = None\n        try:\n            namespace[\"Kernel\"]().prepare()\n            fd = os.pidfd_open(os.getpid(), 0)\n            signal.pidfd_send_signal(fd, 0, None, 0)\n        finally:\n            if fd is not None:\n                os.close(fd)\n            need(libc.prctl(36, previous.value, 0, 0, 0) == 0)\n            restored = ctypes.c_int()\n            need(libc.prctl(37, ctypes.byref(restored), 0, 0, 0) == 0\n                 and restored.value == previous.value)\n    with open(\"/proc/self/exe\", \"rb\") as executable:\n        before = os.fstat(executable.fileno())\n        need(stat.S_ISREG(before.st_mode) and 0 < before.st_size <= 64 * 1024 * 1024)\n        digest, left = hashlib.sha256(), before.st_size\n        while left:\n            block = executable.read(min(left, 65536))\n            need(block)\n            digest.update(block)\n            left -= len(block)\n        need(not executable.read(1) and identity(os.fstat(executable.fileno())) == identity(before))\n    print(json.dumps({\"path\": os.path.realpath(\"/proc/self/exe\"),\n                      \"version\": list(sys.version_info[:3]), \"identity\": identity(before),\n                      \"sha256\": digest.hexdigest(), \"helper\": hashlib.sha256(source.encode()).hexdigest(),\n                      \"capability\": True}, separators=(\",\", \":\")))\n\n\nif __name__ == \"__main__\":\n    try:\n        main()\n    except Exception:\n        sys.exit(1)\n";
const RUNTIME_PYTHON_ENTRY = "\"\"\"Fixed interpreter identity preamble around one unchanged source-bound helper.\"\"\"\nimport hashlib\nimport json\nimport os\nimport stat\nimport sys\n\n\ndef need(value):\n    if not value:\n        raise ValueError(\"P6_RUNTIME_ENTRY\")\n\n\ndef identity(value):\n    return [str(x) for x in (value.st_dev, value.st_ino, value.st_size,\n                            value.st_mtime_ns, value.st_ctime_ns, value.st_mode, value.st_uid)]\n\n\ndef main():\n    need(len(sys.argv) >= 4 and sys.argv[1] in (\"archive\", \"supervisor\"))\n    role, record_path, helper = sys.argv[1:4]\n    temp = os.environ.get(\"RUNNER_TEMP\", \"\")\n    need(os.path.realpath(temp) == temp and\n         record_path == os.path.join(temp, \"p6-driver-runtime-closed.json\"))\n    fd = os.open(record_path, os.O_RDONLY | os.O_NOFOLLOW)\n    with os.fdopen(fd, \"rb\") as stream:\n        before = os.fstat(stream.fileno())\n        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid()\n             and stat.S_IMODE(before.st_mode) == 0o600 and 0 < before.st_size <= 4096)\n        raw = stream.read(4097)\n        need(len(raw) == before.st_size and identity(os.fstat(stream.fileno())) == identity(before))\n    record = json.loads(raw)\n    need(record[\"schema\"] == 3 and record[\"outcome\"] == \"PREFLIGHT_QUALIFIED\" and record[\"failure\"] == \"NONE\")\n    for key, value in record[\"context\"].items():\n        need(os.environ.get(key) == value)\n    need(hashlib.sha256(os.environ[\"PATH\"].encode()).hexdigest() == record[\"path\"][\"base\"])\n    need(sys.implementation.name == \"cpython\" and list(sys.version_info[:3]) == record[\"python\"][\"version\"])\n    with open(\"/proc/self/exe\", \"rb\") as executable:\n        before = os.fstat(executable.fileno())\n        need(identity(before) == record[\"python\"][\"identity\"])\n        digest, left = hashlib.sha256(), before.st_size\n        need(0 < left <= 64 * 1024 * 1024)\n        while left:\n            block = executable.read(min(left, 65536))\n            need(block)\n            digest.update(block)\n            left -= len(block)\n        need(not executable.read(1) and identity(os.fstat(executable.fileno())) == identity(before)\n             and digest.hexdigest() == record[\"python\"][\"sha256\"]\n             and os.path.realpath(\"/proc/self/exe\") == record[\"python\"][\"path\"])\n    initial = os.lstat(helper)\n    need(os.path.realpath(helper) == helper and stat.S_ISREG(initial.st_mode)\n         and initial.st_uid == os.getuid() and stat.S_IMODE(initial.st_mode) == 0o600)\n    fd = os.open(helper, os.O_RDONLY | os.O_NOFOLLOW)\n    with os.fdopen(fd, \"rb\") as source:\n        need(identity(os.fstat(source.fileno())) == identity(initial))\n        raw = source.read(65537)\n        need(len(raw) <= 65536 and hashlib.sha256(raw).hexdigest() == record[\"helpers\"][role]\n             and identity(os.fstat(source.fileno())) == identity(initial)\n             and identity(os.lstat(helper)) == identity(initial))\n    if role == \"supervisor\":\n        workspace = os.environ[\"GITHUB_WORKSPACE\"]\n        need(os.getcwd() == workspace and os.path.realpath(workspace) == workspace)\n        launcher = workspace + \"/node_modules/.pnpm/@playwright+test@1.61.1/node_modules/@playwright/test/cli.js\"\n        expected = record[\"playwright\"]\n        initial = os.lstat(launcher)\n        need(os.path.realpath(launcher) == launcher and stat.S_ISREG(initial.st_mode)\n             and initial.st_uid in (0, os.getuid()) and 0 < initial.st_size <= 65536)\n        fd = os.open(launcher, os.O_RDONLY | os.O_NOFOLLOW)\n        with os.fdopen(fd, \"rb\") as stream:\n            need(identity(os.fstat(stream.fileno())) == identity(initial) == expected[\"identity\"])\n            cli = stream.read(65537)\n            need(len(cli) == initial.st_size and hashlib.sha256(cli).hexdigest() == expected[\"sha256\"]\n                 and identity(os.fstat(stream.fileno())) == identity(initial)\n                 and identity(os.lstat(launcher)) == identity(initial) and os.path.realpath(launcher) == launcher)\n        worker_path = os.path.dirname(record[\"node\"][\"path\"]) + \":/usr/bin\"\n        need(hashlib.sha256(worker_path.encode()).hexdigest() == record[\"path\"][\"worker\"])\n        os.environ[\"P6_DRIVER_NODE\"] = record[\"node\"][\"path\"]\n        os.environ[\"P6_DRIVER_PLAYWRIGHT\"] = launcher\n        os.environ[\"P6_DRIVER_WORKER_PATH\"] = worker_path\n    used = {\"nonce\": record[\"nonce\"], \"role\": role, \"source\": record[\"context\"][\"GITHUB_SHA\"],\n            \"executable\": record[\"python\"][\"sha256\"]}\n    fd = os.open(record_path + \".\" + role, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)\n    with os.fdopen(fd, \"w\", encoding=\"ascii\") as output:\n        json.dump(used, output, separators=(\",\", \":\"))\n    sys.argv = [helper, *sys.argv[4:]]\n    exec(compile(raw, helper, \"exec\"), {\"__name__\": \"__main__\", \"__file__\": helper, \"__package__\": None})\n\n\nif __name__ == \"__main__\":\n    try:\n        main()\n    except Exception:\n        sys.exit(1)\n";
const RUNTIME_NODE_PROBE = "import {openSync,readSync,fstatSync,realpathSync,closeSync} from 'node:fs';\nimport {createHash} from 'node:crypto';\ntry {\n const fd=openSync('/proc/self/exe','r');\n try {\n  const info=fstatSync(fd,{bigint:true}), size=Number(info.size);\n  if(!(size>0&&size<=268435456))throw Error();\n  const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs,s.mode,s.uid].map(String);\n  const before=identity(info), hash=createHash('sha256'), block=Buffer.alloc(65536);\n  let at=0;\n  while(at<size){const n=readSync(fd,block,0,Math.min(block.length,size-at),null);if(!n)throw Error();hash.update(block.subarray(0,n));at+=n;}\n  if(readSync(fd,block,0,1,null)||JSON.stringify(before)!==JSON.stringify(identity(fstatSync(fd,{bigint:true}))))throw Error();\n  process.stdout.write(JSON.stringify({path:realpathSync('/proc/self/exe'),version:process.versions.node,identity:before,sha256:hash.digest('hex'),pathValue:process.env.PATH}));\n } finally {closeSync(fd);}\n} catch {process.exitCode=1;}";
// Inlined into the existing driver. No import-time IO or application effects.
const RUNTIME_FILE = "p6-driver-runtime-closed.json";
const RUNTIME_KEYS = ["schema","evidence","acceptance","context","runner","source","node","python","playwright","path","helpers","caps","use","nonce","outcome","failure","process"];
const RUNTIME_CONTEXT = ["GITHUB_SHA","GITHUB_WORKFLOW_SHA","GITHUB_WORKFLOW_REF","GITHUB_REPOSITORY","GITHUB_REPOSITORY_ID","GITHUB_REF","GITHUB_RUN_ID","GITHUB_RUN_ATTEMPT","GITHUB_JOB","GITHUB_ACTOR","GITHUB_ACTOR_ID","GITHUB_TRIGGERING_ACTOR"];
const RUNTIME_FAILURES = ["NONE","CONTEXT","ENVIRONMENT","SOURCE","EXECUTABLE","IDENTITY","VERSION","PACKAGE","CAPABILITY","PATH","LAUNCH_MAP","PROCESS","RECEIPT"];
const RUNTIME_FORBIDDEN = ["PYTHONHOME","PYTHONPATH","PYTHONSTARTUP","PYTHONINSPECT","PYTHONUSERBASE","_PYTHON_SYSCONFIGDATA_NAME","NEXT_CPU_PROF"];
const RUNTIME_MAP = Object.freeze({
  "next/dist/lib/typescript/runTypeScriptCli.js": "9462f0a83eb0c24e7cd1c33d22abade44e63664ff2897a74ddb88b70abe3c16a",
  "next/dist/lib/worker.js": "cfee9a75e3064e841c8df646c8731ec7fd550a059518d12577c2ad376f9d9a0a",
  "next/dist/compiled/jest-worker/index.js": "1b55564e2e4c39d7c6ef3afb9dea073194080d88bee6e208c4e4ec8b29334b7f",
  "next/dist/build/index.js": "2799d2454917571699b37390caf74242ff0ba41ec696a5480b3d392916530ce8",
  "next/dist/build/webpack-build/index.js": "f7836066ffc7432ee0baf92eb77f004363ff2d11ac1650647c4f28da09c28e18",
  "next/dist/cli/next-build.js": "1a8c0895db27ea589ab12483cef1a4a2c2e7aa76f0ca0dd0d1db12e62e135407",
  "@playwright/test/package.json": "9d8556509e073169efec663b7f71c13f17d7002b307d00d48bf88ee91c387f3e",
  "@playwright/test/cli.js": "79e23e6a249176295b8490567daa7717448a75866d6ea6f6b296ff3d23305c69",
  "playwright/lib/program.js": "2fcbb3f041bd810ffe66fdb5f1253179c31311e2acbf716a0f254b6f683a5e0d",
  "playwright/lib/runner/index.js": "42772378ebad5d2387726d02d377721112edbdde99d495c1259855ddb701b08e",
});
const RUNTIME_PROCESS_PHASES = Object.freeze(["CONTEXT","SOURCE","NODE_IDENTITY","NODE_EXECUTABLE","PYTHON_EXECUTABLE","OS_RELEASE","DPKG_OWNER","DPKG_VERSION","PLAYWRIGHT_SOURCE","WORKER_NODE","PATH_TRANSITION","HELPER_SOURCE","PYTHON_ARCHIVE","PYTHON_SUPERVISOR","FINAL_DEADLINE"]);
const RUNTIME_PROCESS_CONDITIONS = Object.freeze(["PROCESS_ERROR","NATIVE_STATUS","SIGNAL_PRESENT","STDOUT_INVALID","STDERR_PRESENT","DEADLINE","UNCLASSIFIED"]);
const RUNTIME_DPKG_OWNER_CONDITIONS = Object.freeze(["TIMEOUT","BUFFER_LIMIT","LAUNCH_ERROR","OTHER_PROCESS_ERROR"]);
const runtimeValidProcessDetail = (phase,condition) => RUNTIME_PROCESS_PHASES.includes(phase)
  && (RUNTIME_PROCESS_CONDITIONS.includes(condition)
    || (phase === "DPKG_OWNER" && RUNTIME_DPKG_OWNER_CONDITIONS.includes(condition)));
// Only this module can associate a typed condition with an actual failed predicate.
const runtimeProcessFaults = new WeakMap();
function runtimeProcessFault(condition) {
  const error = Error("P6_RUNTIME_PROCESS");
  runtimeProcessFaults.set(error,condition);return error;
}
export function runtimeProcessDetail(error, phase) {
  const condition = runtimeProcessFaults.get(error) ?? "UNCLASSIFIED";
  runtimeNeed(runtimeValidProcessDetail(phase,condition),"RECEIPT");
  return {phase,condition};
}
function runtimeValidateProcess(record) {
  const detail = record.process;
  runtimeNeed(record.failure === "PROCESS"
    ? record.outcome === "REFUSED" && runtimeExact(detail,["phase","condition"])
      && runtimeValidProcessDetail(detail.phase,detail.condition)
    : detail === null,"RECEIPT");
}
const runtimeFail = code => { throw Error("P6_RUNTIME_" + code); };
const runtimeNeed = (condition, code) => { if (!condition) runtimeFail(code); };
const runtimeExact = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const runtimeSafePath = value => typeof value === "string" && value.length <= 192 && /^\/[A-Za-z0-9._/-]+$/.test(value) && posix.resolve(value) === value;
const runtimeIdentity = info => [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs,info.mode,info.uid].map(String);
export const runtimeSameIdentity = (left, right) => Array.isArray(left) && Array.isArray(right)
  && left.length === 7 && right.length === 7 && left.every((value, index) => typeof value === "string" && /^\d{1,24}$/.test(value) && value === right[index]);
function runtimeContext(env) {
  acceptHosted(env);
  runtimeNeed(env.GITHUB_REPOSITORY === "rthunborg/Kopplas" && env.GITHUB_REPOSITORY_ID === "1269069679"
    && env.GITHUB_ACTOR === "rthunborg" && env.GITHUB_ACTOR_ID === "53317458" && env.GITHUB_TRIGGERING_ACTOR === "rthunborg"
    && env.GITHUB_WORKFLOW_SHA === env.GITHUB_SHA && env.GITHUB_WORKFLOW_REF === "rthunborg/Kopplas/.github/workflows/story-35-8-p6-diagnostic.yml@" + REF, "CONTEXT");
  runtimeNeed(RUNTIME_CONTEXT.every(key => typeof env[key] === "string" && env[key].length <= 256), "CONTEXT");
  return Object.fromEntries(RUNTIME_CONTEXT.map(key => [key, env[key]]));
}
function runtimeEnvironment(env) {
  runtimeNeed(!RUNTIME_FORBIDDEN.some(key => Object.hasOwn(env, key)), "ENVIRONMENT");
  runtimeNeed(env.RUNNER_OS === "Linux" && env.RUNNER_ARCH === "X64" && env.ImageOS === "ubuntu24"
    && /^\d{8}\.\d{1,4}\.\d{1,4}$/.test(env.ImageVersion ?? "")
    && process.getuid() !== 0 && process.getuid() === process.geteuid(), "ENVIRONMENT");
  return { imageOS: env.ImageOS, imageVersion: env.ImageVersion, arch: env.RUNNER_ARCH };
}
function runtimeOwnerProcessCondition(code) {
  if (code === "ETIMEDOUT") return "TIMEOUT";
  if (code === "ENOBUFS") return "BUFFER_LIMIT";
  if (["ENOENT","ENOTDIR","EACCES","EPERM"].includes(code)) return "LAUNCH_ERROR";
  return "OTHER_PROCESS_ERROR";
}
export function runtimeOwnerQueryTimeout(remaining) {
  if (remaining <= 0) throw runtimeProcessFault("DEADLINE");
  return Math.min(remaining,10000);
}
export function runtimeCaptureResult(result, cap, phase) {
  const condition = !result || result.error
    ? phase === "DPKG_OWNER" ? runtimeOwnerProcessCondition(result?.error?.code) : "PROCESS_ERROR"
    : result.status !== 0 ? "NATIVE_STATUS"
    : result.signal !== null ? "SIGNAL_PRESENT"
    : !Buffer.isBuffer(result.stdout) || result.stdout.length === 0 || result.stdout.length > cap ? "STDOUT_INVALID"
    : !Buffer.isBuffer(result.stderr) || result.stderr.length !== 0 ? "STDERR_PRESENT" : null;
  if (condition !== null) throw runtimeProcessFault(condition);
  return result.stdout;
}
function runtimeCapture(command,args,cap,env,timeout=5000,phase) {
  return runtimeCaptureResult(spawnSync(command,args,{env,timeout,maxBuffer:cap,
    stdio:["ignore","pipe","pipe"],windowsHide:true}),cap,phase);
}
export function runtimePathParts(value) {
  runtimeNeed(typeof value === "string" && value.length > 0 && value.length <= 8192, "PATH");
  const entries = value.split(":");
  runtimeNeed(entries.length <= 64 && entries.every(item => runtimeSafePath(item)), "PATH");
  return entries;
}
async function runtimeResolve(name, path) {
  for (const directory of runtimePathParts(path)) {
    const candidate = join(directory, name);
    try {
      const info = await stat(candidate);
      if (info.isFile() && info.mode & 0o111) {
        const actual = await realpath(candidate);
        runtimeNeed(runtimeSafePath(actual), "EXECUTABLE");
        return actual;
      }
    } catch (error) { if (error?.code !== "ENOENT" && error?.code !== "ENOTDIR") throw error; }
  }
  runtimeFail("EXECUTABLE");
}
async function runtimeExecutable(path, cap, deadline, launcherWorkspace) {
  const launch = launcherWorkspace !== undefined;
  runtimeNeed((launch ? path === runtimePlaywrightPath(launcherWorkspace) : runtimeSafePath(path))
    && await realpath(path) === path, "EXECUTABLE");
  const before = await stat(path, { bigint: true });
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const initial = await file.stat({ bigint: true });
    const size = Number(initial.size), identity = runtimeIdentity(initial);
    runtimeNeed(initial.isFile() && size > 0 && size <= cap
      && (launch ? [0n,BigInt(process.getuid())].includes(initial.uid) : Boolean(Number(initial.mode) & 0o111))
      && runtimeSameIdentity(identity, runtimeIdentity(before)), "EXECUTABLE");
    const hash = createHash("sha256"), bytes = Buffer.alloc(65536);
    let total = 0, elf;
    while (total < size) {
      if (!(Date.now() < deadline)) throw runtimeProcessFault("DEADLINE");
      const { bytesRead } = await file.read(bytes, 0, Math.min(bytes.length, size - total), null);
      runtimeNeed(bytesRead > 0, "EXECUTABLE");
      if (!elf) elf = Buffer.from(bytes.subarray(0, Math.min(20, bytesRead)));
      hash.update(bytes.subarray(0, bytesRead)); total += bytesRead;
    }
    runtimeNeed((await file.read(bytes,0,1,null)).bytesRead === 0 && elf?.length === 20
      && (launch ? elf.equals(Buffer.from("#!/usr/bin/env node\n"))
        : elf.subarray(0,7).equals(Buffer.from([127,69,76,70,2,1,1])) && elf.readUInt16LE(18) === 62)
      && runtimeSameIdentity(identity, runtimeIdentity(await file.stat({ bigint: true })))
      && runtimeSameIdentity(identity, runtimeIdentity(await stat(path,{ bigint:true })))
      && await realpath(path) === path, "IDENTITY");
    bytes.fill(0);
    return { path, version: null, bytes: size, sha256: hash.digest("hex"), identity };
  } finally { await file.close(); }
}
async function runtimeBytes(path, cap) {
  const bytes = await readBounded(path, cap);
  runtimeNeed(bytes, "SOURCE");
  return bytes;
}
// Narrow review corrections; inlined into the existing runtime namespace only.
export async function runtimeOsRelease(deps = { lstat, realpath, readlink, bytes:runtimeBytes }) {
  const alias = "/etc/os-release", target = "/usr/lib/os-release";
  const before = await deps.lstat(alias,{bigint:true});
  let selected = alias, link;
  if (before.isSymbolicLink()) {
    link = await deps.readlink(alias);
    runtimeNeed(link === "../usr/lib/os-release" || link === target,"SOURCE");
    selected = target;
  } else runtimeNeed(before.isFile(),"SOURCE");
  const initial = await deps.lstat(selected,{bigint:true});
  runtimeNeed(initial.isFile() && await deps.realpath(selected) === selected
    && await deps.realpath(alias) === selected,"SOURCE");
  const bytes = await deps.bytes(selected,4096);
  runtimeNeed(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 4096,"SOURCE");
  const after = await deps.lstat(alias,{bigint:true}), final = await deps.lstat(selected,{bigint:true});
  runtimeNeed(runtimeSameIdentity(runtimeIdentity(before),runtimeIdentity(after))
    && runtimeSameIdentity(runtimeIdentity(initial),runtimeIdentity(final)) && final.isFile()
    && (link === undefined ? after.isFile() : after.isSymbolicLink() && await deps.readlink(alias) === link)
    && await deps.realpath(selected) === selected && await deps.realpath(alias) === selected,"SOURCE");
  return bytes;
}
export async function runtimeLaunchSourceHash(name, deps = { from:requireHere, make:createRequire, bytes:runtimeBytes }) {
  runtimeNeed(Object.hasOwn(RUNTIME_MAP,name),"LAUNCH_MAP");
  try {
    const isTest = name.startsWith("@playwright/test/");
    const [packageName,...suffix] = name.split("/");
    const metadata = isTest ? deps.from.resolve("@playwright/test/package.json") : packageName === "playwright"
      ? deps.make(deps.from.resolve("@playwright/test/package.json")).resolve("playwright/package.json")
      : deps.from.resolve(packageName+"/package.json");
    const actual = sha(await deps.bytes(join(dirname(metadata),...(isTest ? suffix.slice(1) : suffix)),4*1024*1024));
    runtimeNeed(actual === RUNTIME_MAP[name],"LAUNCH_MAP");
    return actual;
  } catch { runtimeFail("LAUNCH_MAP"); }
}
export function runtimePythonOwner(bytes, canonical) {
  runtimeNeed(canonical === "/usr/bin/python3.12" && Buffer.isBuffer(bytes)
    && (bytes.equals(Buffer.from("python3.12-minimal: /usr/bin/python3.12\n"))
      || bytes.equals(Buffer.from("python3.12-minimal:amd64: /usr/bin/python3.12\n"))),"PACKAGE");
}
const RUNTIME_LAUNCHER_SUFFIX = "/node_modules/.pnpm/@playwright+test@1.61.1/node_modules/@playwright/test/cli.js";
const RUNTIME_LAUNCHER_SHA = "79e23e6a249176295b8490567daa7717448a75866d6ea6f6b296ff3d23305c69";
const RUNTIME_LAUNCH_ENV = ["P6_DRIVER_NODE","P6_DRIVER_PLAYWRIGHT","P6_DRIVER_WORKER_PATH","P6_DRIVER_PNPM"];

export function runtimePlaywrightPath(workspace) {
  runtimeNeed(runtimeSafePath(workspace), "PATH");
  return workspace+RUNTIME_LAUNCHER_SUFFIX;
}

export function runtimeWorkerPath(node) {
  runtimeNeed(runtimeSafePath(node) && posix.basename(node) === "node" && posix.dirname(node) !== "/usr/bin", "PATH");
  return posix.dirname(node)+":/usr/bin";
}

async function runtimePlaywright(workspace, deadline) {
  const cli = runtimePlaywrightPath(workspace);
  const pkg = posix.join(posix.dirname(cli),"package.json");
  runtimeNeed(await realpath(requireHere.resolve("@playwright/test/package.json")) === pkg
    && await realpath(requireHere.resolve("@playwright/test/cli")) === cli, "SOURCE");
  const metadata = JSON.parse((await runtimeBytes(pkg,65536)).toString("utf8"));
  runtimeNeed(metadata.name === "@playwright/test" && metadata.version === "1.61.1"
    && metadata.bin?.playwright === "cli.js" && metadata.dependencies?.playwright === "1.61.1", "PACKAGE");
  const program = await realpath(createRequire(pkg).resolve("playwright/lib/program"));
  runtimeNeed(program === workspace+"/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/lib/program.js", "SOURCE");
  const measured = await runtimeExecutable(cli,65536,deadline,workspace);
  runtimeNeed(measured.sha256 === RUNTIME_LAUNCHER_SHA, "SOURCE");
  return {sha256:measured.sha256,identity:measured.identity};
}

export async function publishRuntimeFinal(env, record, deps = {open,link,unlink}) {
  const bytes=runtimeRecordBytes(record);decodeRuntimeRecord(bytes);
  const destination=join(env.RUNNER_TEMP,"p6-driver-runtime-final.json"), temporary=destination+"."+record.nonce+".tmp";
  let file,created=false;
  try {
    file=await deps.open(temporary,constants.O_RDWR|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);created=true;
    await file.writeFile(bytes);await file.sync();
    const info=await file.stat(), observed=Buffer.alloc(4097), read=await file.read(observed,0,observed.length,0);
    runtimeNeed(info.isFile() && info.size===bytes.length && read.bytesRead===bytes.length
      && observed.subarray(0,read.bytesRead).equals(bytes),"RECEIPT");
    await file.close();file=undefined;
    // Same-directory hard-link publication is atomic and refuses an existing target.
    // The complete original preflight file is never opened for writing.
    await deps.link(temporary,destination);
  } finally {
    await file?.close();
    if(created)await deps.unlink(temporary);
  }
}

async function runtimeSource(env) {
  runtimeNeed(await realpath(env.GITHUB_WORKSPACE) === process.cwd(), "CONTEXT");
  const nvmrc = await runtimeBytes(join(env.GITHUB_WORKSPACE,".nvmrc"),64);
  runtimeNeed(nvmrc.toString("utf8").trim() === "22", "VERSION");
  const expectedConfig = "883694123b99fc52c8e3459568bed4965a551c92988705759daff124c645f48a";
  runtimeNeed(sha(await runtimeBytes(join(env.GITHUB_WORKSPACE,"next.config.ts"),4096)) === expectedConfig, "LAUNCH_MAP");
  const map = [];
  for (const [name, expected] of Object.entries(RUNTIME_MAP)) {
    const actual = await runtimeLaunchSourceHash(name);
    runtimeNeed(actual === expected, "LAUNCH_MAP"); map.push([name,actual]);
  }
  const next = JSON.parse((await runtimeBytes(requireHere.resolve("next/package.json"),32768)).toString("utf8"));
  runtimeNeed(next.version === "16.4.1", "LAUNCH_MAP");
  return { driver: sha(await runtimeBytes(fileURLToPath(import.meta.url),512 * 1024)),
    workflow: sha(await runtimeBytes(join(env.GITHUB_WORKSPACE,".github/workflows/story-35-8-p6-diagnostic.yml"),32768)),
    nvmrc: sha(nvmrc), launchMap: sha(Buffer.from(JSON.stringify(map))) };
}
export function runtimeSupervisorSource(env = {}) {
  const before = '    command = ["pnpm", "exec", "playwright", "test",';
  const after = '    command = [env["P6_DRIVER_NODE"], env["P6_DRIVER_PLAYWRIGHT"], "test",';
  const begin = "        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,";
  const child = "        return subprocess.Popen(command, env={**env, \"PATH\": env[\"P6_DRIVER_WORKER_PATH\"]}, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,";
  runtimeNeed(SUPERVISOR_PY.split(before).length === 2 && SUPERVISOR_PY.split(begin).length === 2, "SOURCE");
  const selected=SUPERVISOR_PY.replace(begin,child);
  if(env.P6_STARTUP_PHASES_ONLY===undefined)return selected.replace(before,after);
  runtimeNeed(env.P6_STARTUP_PHASES_ONLY==="1","CONTEXT");
  const nativeCommand="    command = [\"pnpm\", \"exec\", \"playwright\", \"test\", \"tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts\",\n               \"--project=chromium\", \"--grep\", \"P6-UNRESOLVED-SCOPE-DIAG-001\", \"--retries=0\", \"--workers=1\", \"--reporter=json\",\n               \"--config\", os.path.join(folder, \"p6.config.ts\")]";
  runtimeNeed(selected.split(nativeCommand).length===2,"SOURCE");
  return selected.replace(nativeCommand,'    command = [env["P6_DRIVER_NODE"], os.path.join(folder, "startup-entry.mjs")]');
}
export function runtimeRecordBytes(record) {
  runtimeNeed(runtimeExact(record,RUNTIME_KEYS) && record.schema === 3 && record.evidence === "ordinary-ci-direct-playwright-runtime"
    && record.acceptance === 0 && ["PREFLIGHT_QUALIFIED","ACTUAL_DRIVER_BOUND","REFUSED"].includes(record.outcome)
    && RUNTIME_FAILURES.includes(record.failure) && /^[a-f0-9]{32}$/.test(record.nonce), "RECEIPT");
  runtimeValidateProcess(record);
  const bytes = Buffer.from(JSON.stringify(record) + "\n");
  runtimeNeed(bytes.length <= 4096, "RECEIPT");
  return bytes;
}
export function decodeRuntimeRecord(bytes) {
  runtimeNeed(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 4096, "RECEIPT");
  let record;
  try { record = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); }
  catch { runtimeFail("RECEIPT"); }
  runtimeNeed(runtimeRecordBytes(record).equals(bytes), "RECEIPT");
  const shapes = {context:RUNTIME_CONTEXT,runner:["imageOS","imageVersion","arch"],source:["driver","workflow","nvmrc","launchMap"],
    node:["path","version","bytes","sha256","identity"],python:["path","version","bytes","sha256","identity","package"],
    playwright:["sha256","identity"],path:["base","worker"],helpers:["archive","supervisor"],caps:["archive","supervisor"],use:["archive","supervisor","worker"]};
  for (const [name,keys] of Object.entries(shapes)) {
    const value = record[name];
    runtimeNeed(value === null ? record.outcome === "REFUSED" : value !== null && typeof value === "object" && !Array.isArray(value)
      && Object.keys(value).every(key => keys.includes(key)),"RECEIPT");
  }
  runtimeNeed(record.context === null || Object.values(record.context).every(value => typeof value === "string" && value.length <= 256 && /^[\x20-\x7e]+$/.test(value)),"RECEIPT");
  if (record.context !== null) {
    const value = record.context;
    runtimeNeed(runtimeExact(value,RUNTIME_CONTEXT) && /^[a-f0-9]{40}$/.test(value.GITHUB_SHA)
      && value.GITHUB_WORKFLOW_SHA === value.GITHUB_SHA && value.GITHUB_REF === REF
      && value.GITHUB_WORKFLOW_REF === "rthunborg/Kopplas/.github/workflows/story-35-8-p6-diagnostic.yml@"+REF
      && value.GITHUB_REPOSITORY === "rthunborg/Kopplas" && value.GITHUB_REPOSITORY_ID === "1269069679"
      && value.GITHUB_ACTOR === "rthunborg" && value.GITHUB_ACTOR_ID === "53317458" && value.GITHUB_TRIGGERING_ACTOR === "rthunborg"
      && value.GITHUB_RUN_ATTEMPT === "1" && value.GITHUB_JOB === "p6-auth-readiness" && /^[1-9]\d{0,19}$/.test(value.GITHUB_RUN_ID),"RECEIPT");
  }
  runtimeNeed(record.runner === null || runtimeExact(record.runner,["imageOS","imageVersion","arch"])
    && record.runner.imageOS === "ubuntu24" && record.runner.arch === "X64" && /^\d{8}\.\d{1,4}\.\d{1,4}$/.test(record.runner.imageVersion),"RECEIPT");
  for (const name of ["source","path","helpers"]) runtimeNeed(record[name] === null || Object.values(record[name]).every(digest),"RECEIPT");
  runtimeNeed(record.caps === null || Object.values(record.caps).every(value => typeof value === "boolean"),"RECEIPT");
  runtimeNeed(record.use !== null && Object.values(record.use).every(value => [true,false,"NOT_ATTEMPTED","UNKNOWN"].includes(value)),"RECEIPT");
  for (const name of ["node","python"]) if (record[name] !== null) {
    const value = record[name];
    runtimeNeed(runtimeSafePath(value.path) && digest(value.sha256) && runtimeSameIdentity(value.identity,value.identity)
      && Number.isSafeInteger(value.bytes) && value.bytes > 0 && value.bytes <= (name === "node" ? 268435456 : 67108864),"RECEIPT");
    runtimeNeed(value.version === null || (name === "node" ? typeof value.version === "string" && /^22\.\d{1,3}\.\d{1,3}$/.test(value.version)
      : Array.isArray(value.version) && value.version.length === 3 && value.version[0] === 3 && value.version[1] === 12
        && value.version.every(part => Number.isInteger(part) && part >= 0 && part <= 999)),"RECEIPT");
    if (name === "python" && Object.hasOwn(value,"package")) runtimeNeed(typeof value.package === "string" && /^3\.12\.\d{1,3}-[A-Za-z0-9.+~:]{1,80}$/.test(value.package),"RECEIPT");
  }
  runtimeNeed(record.playwright === null || runtimeExact(record.playwright,["sha256","identity"])
    && record.playwright.sha256 === RUNTIME_LAUNCHER_SHA
    && runtimeSameIdentity(record.playwright.identity,record.playwright.identity),"RECEIPT");
  runtimeNeed(record.outcome !== "REFUSED" || record.failure !== "NONE","RECEIPT");
  if (record.outcome !== "REFUSED") {
    runtimeNeed(record.failure === "NONE" && runtimeExact(record.context,RUNTIME_CONTEXT)
      && runtimeExact(record.runner,["imageOS","imageVersion","arch"])
      && runtimeExact(record.source,["driver","workflow","nvmrc","launchMap"])
      && Object.values(record.source).every(digest) && runtimeExact(record.path,["base","worker"])
      && Object.values(record.path).every(digest) && runtimeExact(record.helpers,["archive","supervisor"])
      && Object.values(record.helpers).every(digest) && runtimeExact(record.caps,["archive","supervisor"])
      && Object.values(record.caps).every(value => value === true)
      && runtimeExact(record.use,["archive","supervisor","worker"])
      && Object.values(record.use).every(value => [true,false,"NOT_ATTEMPTED","UNKNOWN"].includes(value)), "RECEIPT");
    for (const name of ["node","python"]) {
      const value = record[name];
      runtimeNeed(runtimeExact(value,name === "node" ? ["path","version","bytes","sha256","identity"] : ["path","version","bytes","sha256","identity","package"])
        && runtimeSafePath(value.path) && digest(value.sha256) && Number.isSafeInteger(value.bytes)
        && value.bytes > 0 && value.bytes <= (name === "node" ? 268435456 : 67108864)
        && runtimeSameIdentity(value.identity,value.identity) && value.identity[2] === String(value.bytes), "RECEIPT");
    }
    runtimeNeed(/^22\.\d{1,3}\.\d{1,3}$/.test(record.node.version) && Array.isArray(record.python.version)
      && record.python.version.length === 3 && record.python.version[0] === 3 && record.python.version[1] === 12
      && record.python.version.every(value => Number.isInteger(value) && value >= 0 && value <= 999)
      && /^3\.12\.\d{1,3}-[A-Za-z0-9.+~:]{1,80}$/.test(record.python.package)
      && record.playwright !== null, "RECEIPT");
    runtimeNeed(record.outcome !== "ACTUAL_DRIVER_BOUND" || Object.values(record.use).every(value => value === true), "RECEIPT");
  }
  return record;
}
const runtimePath = env => join(env.RUNNER_TEMP,RUNTIME_FILE);
async function runtimeReadOwned(env) {
  const path = runtimePath(env), info = await lstat(path);
  runtimeNeed(info.isFile() && info.uid === process.getuid() && (info.mode & 0o777) === 0o600, "RECEIPT");
  return decodeRuntimeRecord(await runtimeBytes(path,4096));
}
export function runtimeMatchUse(record, observed, kind) {
  runtimeNeed(record.outcome === "PREFLIGHT_QUALIFIED" && ["base","worker"].includes(kind)
    && observed.pathHash === record.path[kind] && observed.nodePath === record.node.path
    && observed.nodeHash === record.node.sha256 && runtimeSameIdentity(record.node.identity,observed.identity), "IDENTITY");
}
async function readRuntime(env, kind = "base") {
  const context = runtimeContext(env); runtimeEnvironment(env);
  const record = await runtimeReadOwned(env);
  runtimeNeed(kind === "worker" ? env.P6_DRIVER_NODE === record.node?.path
    && env.P6_DRIVER_PLAYWRIGHT === runtimePlaywrightPath(env.GITHUB_WORKSPACE)
    && env.P6_DRIVER_WORKER_PATH === runtimeWorkerPath(record.node.path) && env.PATH === env.P6_DRIVER_WORKER_PATH
    && !Object.hasOwn(env,"P6_DRIVER_PNPM")
    : RUNTIME_LAUNCH_ENV.every(key => !Object.hasOwn(env,key)), "ENVIRONMENT");
  runtimeNeed(JSON.stringify(context) === JSON.stringify(record.context)
    && JSON.stringify(await runtimeSource(env)) === JSON.stringify(record.source), "SOURCE");
  const nodePath = await realpath(process.execPath);
  runtimeNeed(await realpath("/proc/self/exe") === nodePath, "IDENTITY");
  const node = await runtimeExecutable(nodePath,268435456,Date.now()+10000);
  runtimeMatchUse(record,{pathHash:sha(Buffer.from(env.PATH)),nodePath,nodeHash:node.sha256,identity:node.identity},kind);
  runtimeNeed(await runtimeResolve("node",env.PATH) === nodePath && await realpath("/usr/bin/python3") === record.python.path, "PATH");
  const python = await runtimeExecutable(record.python.path,67108864,Date.now()+10000);
  runtimeNeed(python.sha256 === record.python.sha256 && runtimeSameIdentity(python.identity,record.python.identity), "IDENTITY");
  const playwright = await runtimePlaywright(env.GITHUB_WORKSPACE,Date.now()+10000);
  runtimeNeed(playwright.sha256 === record.playwright.sha256
    && runtimeSameIdentity(playwright.identity,record.playwright.identity),"IDENTITY");
  return record;
}
async function runtimeBind(env) {
  let owned = false, phase = "CONTEXT";
  let record = { schema:3,evidence:"ordinary-ci-direct-playwright-runtime",acceptance:0,context:null,runner:null,source:null,
    node:null,python:null,playwright:null,path:null,helpers:null,caps:null,use:{archive:"NOT_ATTEMPTED",supervisor:"NOT_ATTEMPTED",worker:"NOT_ATTEMPTED"},
    nonce:randomBytes(16).toString("hex"),outcome:"REFUSED",failure:"CONTEXT",process:null };
  try {
    const deadline = Date.now()+45000;
    record.context = runtimeContext(env); record.runner = runtimeEnvironment(env);
    runtimeNeed(await realpath(env.RUNNER_TEMP) === env.RUNNER_TEMP, "CONTEXT");
    runtimeNeed(RUNTIME_LAUNCH_ENV.every(key => !Object.hasOwn(env,key)), "ENVIRONMENT");
    owned = true;
    phase = "SOURCE";
    record.source = await runtimeSource(env);
    runtimeNeed(process.versions.node.startsWith("22.") && process.arch === "x64", "VERSION");
    phase = "NODE_IDENTITY";
    const nodePath = await realpath(process.execPath);
    runtimeNeed(await realpath("/proc/self/exe") === nodePath && await runtimeResolve("node",env.PATH) === nodePath, "IDENTITY");
    phase = "NODE_EXECUTABLE";
    record.node = await runtimeExecutable(nodePath,268435456,deadline); record.node.version = process.versions.node;
    phase = "PYTHON_EXECUTABLE";
    record.python = await runtimeExecutable(await realpath("/usr/bin/python3"),67108864,deadline);
    runtimeNeed(record.python.path === "/usr/bin/python3.12", "VERSION");
    phase = "OS_RELEASE";
    const osRelease = (await runtimeOsRelease()).toString("utf8");
    runtimeNeed(/^ID=ubuntu$/m.test(osRelease) && /^VERSION_ID="24\.04"$/m.test(osRelease), "VERSION");
    phase = "DPKG_OWNER";
    const ownerTimeout = runtimeOwnerQueryTimeout(deadline-Date.now());
    runtimePythonOwner(runtimeCapture("/usr/bin/dpkg-query",["-S",record.python.path],1024,env,ownerTimeout,phase),record.python.path);
    phase = "DPKG_VERSION";
    const pkg = runtimeCapture("/usr/bin/dpkg-query",["-W","-f=${Package}\t${Version}\t${Architecture}\t${Status}\n","python3.12-minimal"],1024,env).toString("utf8");
    const packageRow = /^python3\.12-minimal\t(3\.12\.(\d{1,3})-[A-Za-z0-9.+~:]{1,80})\tamd64\tinstall ok installed\n$/.exec(pkg);
    runtimeNeed(packageRow,"PACKAGE"); record.python.package = packageRow[1];
    phase = "PLAYWRIGHT_SOURCE";
    record.playwright = await runtimePlaywright(env.GITHUB_WORKSPACE,deadline);
    phase = "WORKER_NODE";
    const workerPath = runtimeWorkerPath(nodePath);
    const probe = JSON.parse(runtimeCapture(nodePath,["--input-type=module","-e",RUNTIME_NODE_PROBE],16384,
      {...env,PATH:workerPath}).toString("utf8"));
    runtimeNeed(runtimeExact(probe,["path","version","identity","sha256","pathValue"])
      && probe.path === nodePath && probe.version === record.node.version && probe.sha256 === record.node.sha256
      && runtimeSameIdentity(probe.identity,record.node.identity), "IDENTITY");
    phase = "PATH_TRANSITION";
    runtimeNeed(await realpath("/usr/bin") === "/usr/bin" && probe.pathValue === workerPath
      && await runtimeResolve("node",workerPath) === nodePath,"PATH");
    runtimePathParts(env.PATH);
    record.path = {base:sha(Buffer.from(env.PATH)),worker:sha(Buffer.from(workerPath))};
    phase = "HELPER_SOURCE";
    record.helpers = {archive:sha(Buffer.from(STAGE_PY)),supervisor:sha(Buffer.from(runtimeSupervisorSource(env)))};
    record.caps = {archive:false,supervisor:false};
    for (const role of ["archive","supervisor"]) {
      phase = role === "archive" ? "PYTHON_ARCHIVE" : "PYTHON_SUPERVISOR";
      const source = role === "archive" ? STAGE_PY : runtimeSupervisorSource(env);
      const result = JSON.parse(runtimeCapture(record.python.path,["-c",RUNTIME_PYTHON_PROBE,role,source],2048,env).toString("utf8"));
      runtimeNeed(runtimeExact(result,["path","version","identity","sha256","helper","capability"])
        && result.path === record.python.path && result.sha256 === record.python.sha256
        && runtimeSameIdentity(result.identity,record.python.identity) && result.helper === record.helpers[role]
        && result.capability === true && result.version[0] === 3 && result.version[1] === 12
        && result.version[2] === Number(packageRow[2]), "CAPABILITY");
      record.python.version = result.version; record.caps[role] = true;
    }
    phase = "FINAL_DEADLINE";
    if (!(Date.now() < deadline)) throw runtimeProcessFault("DEADLINE");
    record.outcome = "PREFLIGHT_QUALIFIED"; record.failure = "NONE";
  } catch (error) {
    record.outcome = "REFUSED";
    const failure = /^P6_RUNTIME_(.+)$/.exec(error?.message ?? "")?.[1];
    record.failure = RUNTIME_FAILURES.includes(failure) ? failure : "PROCESS";
    record.process = record.failure === "PROCESS" ? runtimeProcessDetail(error,phase) : null;
  }
  runtimeNeed(owned,"CONTEXT");
  const bytes = runtimeRecordBytes(record);
  decodeRuntimeRecord(bytes);
  await writeFile(runtimePath(env),bytes,{flag:"wx",mode:0o600});
  if (record.outcome !== "PREFLIGHT_QUALIFIED") runtimeFail(record.failure);
  runtimeNeed(acceptPath(env.RUNNER_TEMP,env.GITHUB_OUTPUT),"CONTEXT");
  const output = await open(env.GITHUB_OUTPUT,constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW);
  try { runtimeNeed((await output.stat()).isFile(),"CONTEXT"); await output.writeFile("node="+record.node.path+"\n"); }
  finally { await output.close(); }
  return record;
}
async function runtimeWorker(env) {
  const record = await readRuntime(env,"worker");
  const used = {nonce:record.nonce,role:"worker",source:env.GITHUB_SHA,executable:record.node.sha256};
  await writeFile(runtimePath(env)+".worker",JSON.stringify(used),{flag:"wx",mode:0o600});
  return record;
}
async function runtimeClose(env) {
  const record = await runtimeReadOwned(env);
  for (const role of ["archive","supervisor","worker"]) {
    try {
      const used = await readFixedObject(runtimePath(env)+"."+role,512);
      const expected = {nonce:record.nonce,role,source:env.GITHUB_SHA,executable:record[role === "worker" ? "node" : "python"].sha256};
      runtimeNeed(JSON.stringify(used) === JSON.stringify(expected),"IDENTITY"); record.use[role] = true;
    } catch { record.use[role] = "UNKNOWN"; }
  }
  record.outcome = Object.values(record.use).every(value => value === true) ? "ACTUAL_DRIVER_BOUND" : "REFUSED";
  record.failure = record.outcome === "ACTUAL_DRIVER_BOUND" ? "NONE" : "IDENTITY";
  await publishRuntimeFinal(env, record);
  runtimeNeed(record.outcome === "ACTUAL_DRIVER_BOUND","IDENTITY");
  return record;
}
export async function dispatchP6Action(action, env, deps = {runtimeBind,readRuntime,stage,stackIntent,run,stopStack,runStartup}) {
  // Cleanup is intentionally dispatched before every new readiness/proof gate.
  if (action === "--stop-stack") return deps.stopStack(env);
  if (action === "--runtime-bind") return deps.runtimeBind(env);
  runtimeNeed(action === undefined || action === "--stage" || action === "--stack-intent" || action === "--startup-phases","CONTEXT");
  runtimeNeed(action === "--startup-phases" ? env.P6_STARTUP_PHASES_ONLY === "1"
    : action === undefined ? env.P6_STARTUP_PHASES_ONLY === undefined
    : env.P6_STARTUP_PHASES_ONLY === undefined || env.P6_STARTUP_PHASES_ONLY === "1","CONTEXT");
  const runtime = await deps.readRuntime(env,"base");
  return action === "--stage" ? deps.stage(env,runtime) : action === "--stack-intent" ? deps.stackIntent(env,runtime)
    : action === "--startup-phases" ? deps.runStartup(env,runtime) : deps.run(env,runtime);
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
async function archiveCopy(containerId, helper, tree, manifest, runtime, env) {
  const child = spawn("docker", ["cp", containerId + ":/ms-playwright/.", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const receiver = spawn(runtime.python.path, ["-c", RUNTIME_PYTHON_ENTRY, "archive", runtimePath(env), helper, tree, manifest], { env, stdio: ["pipe", "ignore", "ignore"] });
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

// Stage-only native-file proof, before any browser or application case.
export function fullChromiumEntryMatches(entry, actual, uid) {
  return Array.isArray(entry) && entry.length === 4 && entry[0] === "FILE"
    && Number.isInteger(entry[1]) && entry[1] >= 0 && entry[1] <= 0o777 && (entry[1] & 0o100) !== 0
    && Number.isSafeInteger(entry[2]) && entry[2] > 0 && entry[2] <= 768 * 1024 * 1024 && digest(entry[3])
    && Number.isInteger(uid) && uid > 0 && actual?.isFile() === true && actual.uid === uid
    && actual.size === entry[2] && (actual.mode & 0o7777) === entry[1];
}
async function requireStagedFullChromium(tree, manifest) {
  installed(); // Exact 1.61.1 core and catalogue; no browser is launched.
  if (manifest?.version !== 1 || !manifest.entries) negate();
  const entry = manifest.entries[FULL_CHROMIUM_ENTRY], target = join(tree, FULL_CHROMIUM_ENTRY), uid = process.getuid();
  if (!acceptPath(tree, target) || await realpath(target) !== target) negate();
  const first = await lstat(target);
  if (!fullChromiumEntryMatches(entry, first, uid)) negate();
  const verified = await hashPath(target);
  if (!fullChromiumEntryMatches(entry, verified.stat, uid) || !sameInode(first, verified.stat)
      || verified.digest !== entry[3]) negate();
  const after = await lstat(target);
  if (!fullChromiumEntryMatches(entry, after, uid) || !sameInode(verified.stat, after)
      || after.mtimeMs !== verified.stat.mtimeMs) negate();
}

async function stage(env, runtime) {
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
  await archiveCopy(id, helper, tree, manifest, runtime, env);
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const inspected = await readBounded(manifest, 8_000_000);
  if (!inspected) negate();
  await requireStagedFullChromium(tree, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(inspected)));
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
  if (metadata.version !== "1.61.1" || sha(readFileSync(corePath)) !== CORE_PIN
      || sha(readFileSync(join(dirname(packagePath), "browsers.json"))) !== BROWSER_CATALOG_PIN) negate();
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
export async function armP6AtOwnedPage(page, target, testInfo) {
  const env = process.env;
  acceptHosted(env);
  const mediaRuntime = await runtimeWorker(env);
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
      || actualOptions?.headless !== true || actualOptions.executablePath !== undefined || actualOptions.channel !== "chromium"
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
  const proof = behaviorModule.createCase(bridgeModule.createBridge({ api, page, server: core.server, target, testInfo, admittedBrowser:browser }));
  try { p6RegisterMediaArm(proof, mediaRuntime); } catch { /* Optional metadata stays unavailable. */ }
  try { p6ResponseOrder.arm(target); } catch { /* No observer error replaces native ARM. */ }
  return proof;
}
export function createP6Case(bridge) { return behaviorModule.createCase(bridge); }


const MAX = 16_384;
const WITNESS = "p6-auth-readiness-closed.json";
const ARTIFACT_SCHEMA = 11;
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
export const P6_OWNED_COMMAND_ANNOTATION = ownedCommandResult.ANNOTATION;
export function encodeP6OwnedCommandAnnotation(value) { return ownedCommandResult.encode(value); }
// Only optional command/enforcement readers may admit the fixed stock failure
// companion. Never inspect/open its path or body; the P6 witness is decoded only
// by the unchanged original readWitness method after this shape preflight.
function p6OptionalAttachmentShape(attachments,status) {
  try {
    if (!Array.isArray(attachments) || headerTypes.isProxy(attachments)) return false;
    const length=Object.getOwnPropertyDescriptor(attachments,'length');
    if (!length || !Object.hasOwn(length,'value')) return false;
    if (length.value===1) return true; // Exact legacy optional path.
    if (length.value!==2 || status!=='failed' || Reflect.ownKeys(attachments).length!==3) return false;
    let witness=0,companion=0;
    for (const index of ['0','1']) {
      const slot=Object.getOwnPropertyDescriptor(attachments,index);
      if (!slot || !Object.hasOwn(slot,'value')) return false;
      const item=slot.value;
      if (!item || typeof item!=='object' || headerTypes.isProxy(item) || Object.getPrototypeOf(item)!==Object.prototype) return false;
      const keys=Reflect.ownKeys(item);
      if (keys.length!==3) return false;
      const name=Object.getOwnPropertyDescriptor(item,'name'),contentType=Object.getOwnPropertyDescriptor(item,'contentType');
      if (!name || !contentType || !Object.hasOwn(name,'value') || !Object.hasOwn(contentType,'value')) return false;
      if (name.value===WITNESS) {
        const body=Object.getOwnPropertyDescriptor(item,'body');
        if (contentType.value!=='application/json' || !body || !Object.hasOwn(body,'value')) return false;
        witness++; // Body value is left to the original bounded witness decoder.
      } else if (name.value==='error-context' && contentType.value==='text/markdown') {
        const path=Object.getOwnPropertyDescriptor(item,'path');
        if (!path || !Object.hasOwn(path,'value') || typeof path.value!=='string') return false;
        companion++; // Type-only; no path value is kept, matched, read or emitted.
      } else return false;
    }
    return witness===1 && companion===1;
  } catch { return false; }
}

function projectP6OwnedCommandReport(report) {
  const pair = selectP6MediaExactTest(report, true);
  if (!pair.selected || pair.native.status !== "available" || ![1,2].includes(pair.native.attachmentCount)
      || JSON.stringify(pair.native) !== JSON.stringify(projectNative(report))) return undefined;
  // Count/equality of nulls do not establish the original named native witness.
  const witness = readWitness(pair.selected.results[0].attachments);
  if (!witness || witness.execution === null || witness.execution === undefined) return undefined;
  return ownedCommandResult.read(pair.selected.annotations);
}

/** @param {ReturnType<typeof projectExecution>} [execution] */
export function encodeP6TestWitness(outcome, execution = emptyExecution(), browserEnforcement) {
  const projection = outcome === undefined || outcome === null ? null : projectProof(outcome);
  const value = { schema: ARTIFACT_SCHEMA, case: TITLE, projection, execution: projectExecution(execution) };
  const bytes = Buffer.from(JSON.stringify(value) + "\n");
  if (bytes.length > 4096) invalid();
  return withP6BrowserEnforcement(value, browserEnforcement, 4096, "\n") ?? bytes;
}
function withP6BrowserEnforcement(value, observation, cap, suffix = "") {
  if (observation === undefined) return null;
  try {
    const bytes = Buffer.from(JSON.stringify({ ...value, browserEnforcement: projectP6BrowserEnforcement(observation) }) + suffix);
    return bytes.length <= cap ? bytes : null;
  } catch { return null; }
}
function readP6TestWitness(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 4096) invalid();
  const object = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const hasBrowserEnforcement = Object.hasOwn(object, "browserEnforcement");
  if (!exact(object, ["schema", "case", "projection", "execution", ...(hasBrowserEnforcement ? ["browserEnforcement"] : [])]) || object.schema !== ARTIFACT_SCHEMA || object.case !== TITLE) invalid();
  canonical(bytes, object, value => Buffer.from(JSON.stringify(value) + "\n"));
  const { browserEnforcement, ...base } = object;
  const value = canonical(Buffer.from(JSON.stringify(base) + "\n"), base, value => encodeP6TestWitness(value.projection, value.execution));
  let optional;
  if (hasBrowserEnforcement) { try { optional = projectP6BrowserEnforcement(browserEnforcement); } catch { /* Optional evidence cannot invalidate the native witness. */ } }
  return { projection: value.projection, execution: value.execution,
    ...(optional ? { browserEnforcement: optional } : {}) };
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
  let execution = native.execution === null ? null : projectExecution(native.execution);
  const fields = ["runnerExit","launches","keyOutcome","keyDeleted","dbClosed","custodyRetained","nativeExit","failureCount","nativeScope","physicalShutdown","authAbsence"];
  if (!exact(runtime, fields) || ![0,1,"unknown"].includes(runtime.runnerExit) || ![0,1].includes(runtime.launches)
      || !["not-attempted","rollback-confirmed","deleted-confirmed","unverified","unknown"].includes(runtime.keyOutcome)
      || ![0,1,"unknown"].includes(runtime.nativeExit) || (runtime.failureCount !== "unknown" && !boundedInteger(runtime.failureCount, 0, 65))
      || !["SETTLED","SETTLED_WITH_FAILURE","UNKNOWN"].includes(runtime.nativeScope)
      || runtime.physicalShutdown !== "unknown" || runtime.authAbsence !== "unknown"
      || [runtime.keyDeleted,runtime.dbClosed,runtime.custodyRetained,ephemeralRemoved].some(value => typeof value !== "boolean")
      || runtime.keyDeleted !== (runtime.keyOutcome === "deleted-confirmed")
      || (runtime.launches === 0 && (runtime.nativeExit !== "unknown" || runtime.nativeScope !== "UNKNOWN"))) invalid();
  // Optional row detail belongs only to the same final failed native/runtime join.
  // Late-finally timeout/interruption keeps the exact legacy outer record.
  if (execution?.firstBodyFailure?.bridgeRow !== undefined
      && !(native.status === 'available' && native.case === 'failed' && runtime.runnerExit === 1
        && runtime.nativeExit === 1 && runtime.launches === 1 && runtime.nativeScope === 'SETTLED_WITH_FAILURE')) {
    const {bridgeRow, ...legacyFailure} = execution.firstBodyFailure;
    execution = {...execution,firstBodyFailure:legacyFailure};
  }
  // Keep old outer bytes for every unsupported final native/runtime join.
  if (execution?.cancellationOrder?.first?.closeInitiation!==undefined
      && !(native.status==='available'&&native.case==='failed'&&runtime.runnerExit===1&&runtime.nativeExit===1
        &&runtime.launches===1&&runtime.nativeScope==='SETTLED_WITH_FAILURE'&&p6CloseInitiationFitsExecution(execution))) {
    const {closeInitiation,...legacyFirst}=execution.cancellationOrder.first;
    execution={...execution,cancellationOrder:{...execution.cancellationOrder,first:legacyFirst}};
  }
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
// Only fixed source-backed message anchors cross this optional boundary.
// Message/stack/cause/location/value and numeric exit values are never exported.
export function reportGlobalErrorGroup(report) {
  if (!Array.isArray(report?.errors) || report.errors.length === 0) return null;
  if (report.errors.length !== 1) return "OTHER_OR_MULTIPLE";
  const message = report.errors[0]?.message;
  if (typeof message !== "string" || Buffer.byteLength(message) > 4096) return "OTHER_OR_MULTIPLE";
  if (message === "Error: Process from config.webServer exited early.") return "WEB_SERVER_CHILD_EXIT";
  const exit = /^Error: Process from config\.webServer was not able to start\. Exit code: ([1-9][0-9]{0,2})$/.exec(message);
  if (exit && Number(exit[1]) <= 255) return "WEB_SERVER_CHILD_EXIT";
  if (message === "Error: Timed out waiting 240000ms from config.webServer.") return "WEB_SERVER_READINESS_TIMEOUT";
  if (message === 'Error: No tests found.\nMake sure that arguments are regular expressions matching test files.\nYou may need to escape symbols like "$" or "*" and quote the arguments.') return "NO_SELECTED_TESTS";
  if (["Error: Story 11.3 acceptance fixture has no invited membership",
    "Error: Safe-events adapter requires this runner's fresh server handshake"].includes(message)) return "SETUP_FIXED_REFUSAL";
  return "OTHER_OR_MULTIPLE";
}
// Fixed metadata only; this read retains the original bounded report path/cap.
// ABSENT means this owned read returned ENOENT, not that no file ever existed.
export async function readNativeReport(path) {
  let bytes;
  try {
    bytes = await readBounded(path, 16 * 1024 * 1024);
    if (!bytes) return { report: undefined, native: unavailable(), nativeReport: "READ_OR_PARSE_REFUSED", globalErrorGroup: null };
    const report = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const native = projectNative(report);
    const nativeReport = native.status === "available" ? "SELECTED"
      : Array.isArray(report?.errors) && report.errors.length ? "REPORT_GLOBAL_ERROR" : "SELECTION_REFUSED";
    return { report, native, nativeReport, globalErrorGroup: nativeReport === "REPORT_GLOBAL_ERROR" ? reportGlobalErrorGroup(report) : null };
  } catch (error) {
    return { report: undefined, native: unavailable(), nativeReport: error?.code === "ENOENT" ? "ABSENT" : "READ_OR_PARSE_REFUSED", globalErrorGroup: null };
  } finally { bytes?.fill(0); }
}
async function optionalLoadLaunch(env, cwd, folder) {
  if (env.P6_EMITTED_LOAD_IDENTITY !== "1") return undefined;
  let bytes;
  try {
    bytes = await readBounded(join(cwd, "tests/support/p6-emitted-load-identity.cjs"), 32768);
    if (!bytes || sha(bytes) !== "228862f32134a9e765b6b101d64c91b7872bc1851a9213017c7843afc577752c") return undefined;
    return { directory: folder, nonce: randomBytes(16).toString("hex") };
  } catch { return undefined; }
  finally { bytes?.fill(0); }
}
export function configSource(cwd, folder, node, optionalLoad) {
  runtimeNeed(runtimeSafePath(node), "EXECUTABLE");
  const originalCommand = "node node_modules/next/dist/bin/next build && node --require ./tests/support/job-events-fetch-fault.cjs node_modules/next/dist/bin/next start --port 3100";
  let command = originalCommand.replace(/^node /, "\'"+node+"\' ").replace("&& node ", "&& \'"+node+"\' ");
  let optionalEnv = "";
  if (optionalLoad && optionalLoad.directory === folder && /^[a-f0-9]{32}$/.test(optionalLoad.nonce)) {
    command = command.replace(" --require ./tests/support/job-events-fetch-fault.cjs ",
      " --require ./tests/support/p6-emitted-load-identity.cjs --require ./tests/support/job-events-fetch-fault.cjs ");
    optionalEnv = ",env:{...base.webServer.env,P6_EMITTED_LOAD_IDENTITY:\"1\",P6_LOAD_IDENTITY_DIRECTORY:"
      + JSON.stringify(folder) + ",P6_LOAD_IDENTITY_NONCE:" + JSON.stringify(optionalLoad.nonce) + "}";
  }
  const overlayCommand = "'" + node + "' " + JSON.stringify(join(cwd, "tests/support/p6-response-overlay.cjs")) + " prepare";
  command = command.replace(" && ", " && " + overlayCommand + " && ");
  const orderEnv = ",P6_RESPONSE_ORDER_ENABLED:\"1\",P6_ORDER_DIRECTORY:" + JSON.stringify(folder);
  optionalEnv = optionalEnv ? optionalEnv.replace(/}$/, orderEnv + "}") : ",env:{...base.webServer.env" + orderEnv + "}";
  return "import base from " + JSON.stringify(join(cwd, "playwright.config.ts")) + ";\n"
    + "const cwd = " + JSON.stringify(cwd) + ";\n"
    + "if(base.webServer.command!==" + JSON.stringify(originalCommand) + ") throw Error(\"P6_RUNTIME_COMMAND\");\n"
    + "if(base.projects?.length!==1||base.projects[0].name!==\"chromium\"||base.projects[0].use?.channel!==undefined||base.use?.channel!==undefined) throw Error(\"P6_BROWSER_PROFILE\");\n"
    + "export default { ...base, projects:base.projects.map(project=>({...project,use:{...project.use,channel:\"chromium\"}})), reporter:\"json\", testDir:" + JSON.stringify(join(cwd, "tests/e2e"))
    + ", preserveOutput:\"never\", outputDir:" + JSON.stringify(join(folder, "output"))
    + ", globalSetup:base.globalSetup.map(p=>cwd+\"/\"+p), globalTeardown:cwd+\"/\"+base.globalTeardown,"
    + " webServer:{...base.webServer,cwd,command:" + JSON.stringify(command) + optionalEnv + "}, use:{...base.use,headless:true,trace:\"off\",video:\"off\",screenshot:\"off\"} };\n";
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
async function run(env, runtime) {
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
  let mediaPair, loadLaunch;
  let responseOrder = p6ResponseReader.unavailable(), overlayRestored = false;
  let browserEnforcement, ownedCommandAck;
  let innerReadStage = "NOT_SETTLED", nativeReport = null, globalErrorGroup = null;
  let loadIdentity = optionalLoadUnavailable();
  let ephemeralRemoved = false, launches = 0, outcome = "UNKNOWN", settledOuter = false;
  try {
    loadLaunch = await optionalLoadLaunch(env, cwd, folder);
    await writeFile(config, configSource(cwd, folder, runtime.node.path, loadLaunch), { flag: "wx", mode: 0o600 });
    await writeFile(script, runtimeSupervisorSource(env), { flag: "wx", mode: 0o600 });
    const childEnv = { ...env, P6_RESPONSE_ORDER_ENABLED: "1", P6_ORDER_DIRECTORY: folder, PLAYWRIGHT_BROWSERS_PATH: receipt.tree, P6_COLL_OUTPUT_SCOPE: folder,
      PLAYWRIGHT_JSON_OUTPUT_NAME: nativePath };
    const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS } = await import("../ci/with-calendar-feed-runtime.mjs");
    const result = await runCalendarFeedRuntime({ mode: "browser", env: childEnv, cwd }, {
      launch(command, args, currentEnv, observe) {
        assert.equal(launches, 0); assert.equal(command, "pnpm"); assert.deepEqual(args, BROWSER_ARGS);
        exclusiveReceipt(join(ownScope, "probe-native-intent.json"), binding);
        launches = 1;
        // Original launchOwned owns the outer group. Its key/dependency
        // settlement is gated on the inner session/subreaper receipt.
        const handle = launchOwned(runtime.python.path, ["-c", RUNTIME_PYTHON_ENTRY, "supervisor", runtimePath(env), script], currentEnv, cwd, observe);
        return bindOwnedScope(handle, () => readFixedObject(supervisionReceiptPath, 4096),
          scope => { outcome = scope; }, () => {
            exclusiveReceipt(join(ownScope, "probe-disposal.json"), { ...binding, scope: outcome, outerSettled: true });
            settledOuter = true;
          });
      },
    });
    if (settledOuter) {
      const selectedReport = await readNativeReport(nativePath);
      const report = selectedReport.report;
      native = selectedReport.native; nativeReport = selectedReport.nativeReport; globalErrorGroup = selectedReport.globalErrorGroup;
      try { browserEnforcement = projectP6BrowserEnforcementReport(report); } catch { /* Optional evidence only. */ }
      try { ownedCommandAck = projectP6OwnedCommandReport(report); } catch { /* Unknown; no extra native success or raw error. */ }
      try { p6RegisterMediaReport(report, runtime); mediaPair = projectP6MediaPair(report); }
      catch { /* Original native result remains authoritative. */ }
    }
    lifecycle = projectRuntime(result.receipt, result.exitCode, launches, outcome);
  } catch {
    // All raw errors stay private; a missing awaited receipt never passes.
    lifecycle = projectRuntime(undefined, undefined, launches > 0 ? 1 : 0, outcome);
  } finally {
    if (loadLaunch && settledOuter) {
      let raw;
      try {
        raw = await readBounded(join(folder, "p6-emitted-loaded-server-identity.json"), 4096);
        loadIdentity = projectOptionalLoadIdentity(raw, { head: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, nonce: loadLaunch.nonce });
      } catch { /* Optional metadata loss cannot replace native chronology or cleanup. */ }
      finally { raw?.fill(0); }
    }
    if (settledOuter) {
      let orderRaw;
      try { orderRaw = await readBounded(join(folder,"p6-response-order-closed.json"),4096); const inspected = p6ResponseReader.inspect(orderRaw,{head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID}); responseOrder = inspected.order; innerReadStage = inspected.innerReadStage; } catch (error) { innerReadStage = error?.code === "ENOENT" ? "INNER_FILE_ABSENT" : "INNER_READ_REJECTED"; /* Optional observer only. No raw error is retained. */ }
      finally { orderRaw?.fill(0); }
    }
    if (launches === 0 || settledOuter) {
      try { overlayRestored = p6ResponseOverlay.restore({...env,P6_RESPONSE_ORDER_ENABLED:"1",P6_ORDER_DIRECTORY:folder}); } catch { /* Preserve unknown restoration and the private records. */ }
      try { if (overlayRestored) { await rm(folder, { recursive: true, force: false }); ephemeralRemoved = true; } }
      catch { /* Exact private ephemeral-report folder only. */ }
    }
  }
  try { await writeFile(join(env.RUNNER_TEMP,"p6-request-local-order-closed.json"),ownedCommandResult.augmentOuter(Buffer.from(withP6BrowserEnforcement({schema:4,kind:"P6_REQUEST_LOCAL_ORDER_OUTER",head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,restored:overlayRestored,innerReadStage,nativeReport,globalErrorGroup,order:responseOrder,acceptance:0},browserEnforcement,8192) ?? JSON.stringify({schema:4,kind:"P6_REQUEST_LOCAL_ORDER_OUTER",head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,restored:overlayRestored,innerReadStage,nativeReport,globalErrorGroup,order:responseOrder,acceptance:0})),ownedCommandAck),{flag:"wx",mode:0o600}); } catch { /* Optional observer only. */ }
  const bytes = encodeClosed(native, lifecycle, ephemeralRemoved);
  await writeFile(join(env.RUNNER_TEMP, WITNESS), bytes, { flag: "wx", mode: 0o600 });
  if (!decodeClosed(bytes).diagnosticQualified) process.exitCode = 1;
  const finalRuntime = await runtimeClose(env);
  try { await p6PublishMediaOutput(env, p6MediaPending(env, bytes, finalRuntime, mediaPair)); }
  catch { /* Notice absence cannot replace the original native result. */ }
  try {
    const optionalBytes = Buffer.from(JSON.stringify(loadIdentity) + "\n");
    if (optionalBytes.length <= 8192) await writeFile(join(env.RUNNER_TEMP, "p6-emitted-load-identity-closed.json"), optionalBytes, { flag: "wx", mode: 0o600 });
    optionalBytes.fill(0);
  } catch { /* Optional identity is never a native result or cleanup gate. */ }
}

// BEGIN inactive paired original-request media (private reviewed successor).
const p6MediaPrivate = (() => {
// Private pure method only. No imports, timers, Request methods, listeners or IO.
const SOURCE = Object.freeze({
  head: '48baa88d67479442d96d350c7a8a30ef4464e190',
  testSHA256: '92fa20a3921197a350826bc1d086409bdd87fdcf1bfd373af3fc7f73867142c3',
  runnerSHA256: '15f2506867a3798e4758d1337f3d2a06145797b7a4cf895772d1ce86c75b14a1',
});
const ANNOTATION = 'p6-original-request-media-v1';
const PHASES = Object.freeze(['BASELINE','FAULT','RECOVERY']);
const MEDIA = Object.freeze(['TEXT','MULTIPART','OTHER','ABSENT','UNAVAILABLE']);
const WINDOWS = Object.freeze(['NOT_STARTED','OPEN','COMPLETE','CLOSED_INCOMPLETE','UNAVAILABLE']);
const CARDS = Object.freeze(['NONE','SINGLE','AMBIGUOUS','UNAVAILABLE']);
const CAP = 4096;
const object = value => value !== null && (typeof value === 'object' || typeof value === 'function');
const plain = value => value !== null && Object.getPrototypeOf(value) === Object.prototype;
const keys = (value, expected) => {
  if (!plain(value)) return false;
  const actual = Object.keys(value).sort(), wanted = [...expected].sort();
  return actual.length === wanted.length && actual.every((name,index) => name === wanted[index]);
};
const integer = value => Number.isInteger(value) && value >= 0 && value <= 32;
const fail = () => { throw Error('P6_MEDIA_CLOSED_UNAVAILABLE'); };

/** Use only the exact existing headers[content-type] primitive, already read by
 * the original classifier. Never call request.headers/postData again. */
function classifyTransientMedia(value) {
  if (typeof value !== 'string' || value.length > 1024) return 'UNAVAILABLE';
  if (value === '') return 'ABSENT';
  const token = value.split(';',1)[0].trim().toLowerCase();
  return token === 'text/plain' ? 'TEXT' : token === 'multipart/form-data' ? 'MULTIPART' : 'OTHER';
}

function create(mode) {
  const seen = new WeakMap();
  const groups = PHASES.map(phase => ({phase,window:'NOT_STARTED',title:[],tax:[]}));
  const extras = {overflow:false,conflict:false,outOfWindow:false,unknown:false};
  let current = -1, next = 0, closed = false, total = 0;
  let drain = 'UNKNOWN', listeners = 'UNKNOWN', route = 'UNKNOWN';
  const safe = fn => { try { fn(); } catch { extras.unknown = true; } };
  const unavailable = () => Object.values(extras).some(Boolean) || drain !== 'DRAINED' || listeners !== 'REMOVED' || route !== 'ABSENT_OR_REMOVED' || !closed;
  function slot(items, invalid) {
    return {cardinality:invalid?'UNAVAILABLE':items.length===0?'NONE':items.length===1?'SINGLE':'AMBIGUOUS',
            count:Math.min(items.length,32),media:!invalid && items.length===1 ? items[0] : 'UNAVAILABLE'};
  }
  function packet() {
    const invalid = unavailable();
    return {schema:1,kind:'P6_ORIGINAL_REQUEST_MEDIA',mode,
      phases:groups.map(g => ({phase:g.phase,window:invalid?'UNAVAILABLE':g.window,
                              title:slot(g.title,invalid),tax:slot(g.tax,invalid)})),
      extras:{...extras},cleanup:{drain,listeners,route},acceptance:0};
  }
  return Object.freeze({
    begin(phase) { safe(() => {
      if (closed || current !== -1 || phase !== PHASES[next]) { extras.outOfWindow=true; return; }
      current=next++;groups[current].window='OPEN';
    }); },
    observe(request,phase,role,media) { safe(() => {
      if (closed || current<0 || groups[current].window!=='OPEN' || groups[current].phase!==phase) {
        extras.outOfWindow=true;return;
      }
      if (!object(request) || !['TITLE','TAX'].includes(role) || !MEDIA.includes(media)) { extras.unknown=true;return; }
      if (media === 'UNAVAILABLE') { extras.unknown=true;return; }
      const previous=seen.get(request);
      if (previous) {
        if (previous.phase!==phase || previous.role!==role || previous.media!==media) extras.conflict=true;
        return;
      }
      if (total>=32) { extras.overflow=true;return; }
      total++;seen.set(request,{phase,role,media});
      groups[current][role==='TITLE'?'title':'tax'].push(media);
    }); },
    unknown(phase) { safe(() => {
      if (closed || current<0 || groups[current].phase!==phase) extras.outOfWindow=true;
      extras.unknown=true;
    }); },
    end(phase) { safe(() => {
      if (closed || current<0 || groups[current].phase!==phase || groups[current].window!=='OPEN') {
        extras.outOfWindow=true;return;
      }
      groups[current].window='COMPLETE';current=-1;
    }); },
    close(drained,listenersRemoved,saturated,inputGaps,routeAbsentOrRemoved) { safe(() => {
      if (closed) { extras.conflict=true;return; }
      closed=true;
      drain=drained===true?'DRAINED':drained===false?'TIMED_OUT':'UNKNOWN';
      listeners=listenersRemoved===true?'REMOVED':listenersRemoved===false?'UNVERIFIED':'UNKNOWN';
      route=routeAbsentOrRemoved===true?'ABSENT_OR_REMOVED':routeAbsentOrRemoved===false?'UNVERIFIED':'UNKNOWN';
      if (saturated===true) extras.overflow=true;
      if (saturated!==false || !Number.isInteger(inputGaps) || inputGaps<0 || inputGaps>65 || inputGaps!==0) extras.unknown=true;
      if (current>=0) groups[current].window='CLOSED_INCOMPLETE';
      current=-1;
    }); },
    encode() {
      const text=JSON.stringify(packet());
      if (new TextEncoder().encode(text).length>CAP) fail();
      return text;
    },
  });
}

function project(value,mode) {
  if (!keys(value,['schema','kind','mode','phases','extras','cleanup','acceptance'])
      || value.schema!==1 || value.kind!=='P6_ORIGINAL_REQUEST_MEDIA' || value.mode!==mode
      || value.acceptance!==0 || !Array.isArray(value.phases) || value.phases.length!==3
      || !keys(value.extras,['overflow','conflict','outOfWindow','unknown'])
      || Object.values(value.extras).some(x=>typeof x!=='boolean')
      || !keys(value.cleanup,['drain','listeners','route'])
      || !['DRAINED','TIMED_OUT','UNKNOWN'].includes(value.cleanup.drain)
      || !['REMOVED','UNVERIFIED','UNKNOWN'].includes(value.cleanup.listeners)
      || !['ABSENT_OR_REMOVED','UNVERIFIED','UNKNOWN'].includes(value.cleanup.route)) fail();
  const invalid=Object.values(value.extras).some(Boolean) || value.cleanup.drain!=='DRAINED' || value.cleanup.listeners!=='REMOVED' || value.cleanup.route!=='ABSENT_OR_REMOVED';
  let total=0;
  const phases=value.phases.map((row,i)=>{
    if (!keys(row,['phase','window','title','tax']) || row.phase!==PHASES[i] || !WINDOWS.includes(row.window)
        || row.window==='OPEN' || invalid && row.window!=='UNAVAILABLE') fail();
    const result={phase:row.phase,window:row.window};
    for (const role of ['title','tax']) {
      const s=row[role];
      if (!keys(s,['cardinality','count','media']) || !CARDS.includes(s.cardinality)
          || !integer(s.count) || !MEDIA.includes(s.media)) fail();
      if (row.window==='UNAVAILABLE') {
        if (s.cardinality!=='UNAVAILABLE' || s.media!=='UNAVAILABLE') fail();
      } else if (s.cardinality!==(s.count===0?'NONE':s.count===1?'SINGLE':'AMBIGUOUS')
                 || (s.count===1 ? s.media==='UNAVAILABLE' : s.media!=='UNAVAILABLE')
                 || row.window==='NOT_STARTED' && s.count!==0) fail();
      total+=s.count;result[role]={cardinality:s.cardinality,count:s.count,media:s.media};
    }
    return result;
  });
  if (total>32) fail();
  if (!invalid) {
    let ended=false;
    for (const row of phases) {
      if (row.window==='UNAVAILABLE' || row.window==='COMPLETE' && ended) fail();
      if (row.window==='CLOSED_INCOMPLETE') { if (ended) fail(); ended=true; }
      if (row.window==='NOT_STARTED') ended=true;
    }
  }
  return {schema:1,kind:'P6_ORIGINAL_REQUEST_MEDIA',mode,phases,extras:{...value.extras},cleanup:{...value.cleanup},acceptance:0};
}
function decode(text,mode) {
  if (typeof text!=='string' || new TextEncoder().encode(text).length<1 || new TextEncoder().encode(text).length>CAP) fail();
  const value=project(JSON.parse(text),mode);
  if (JSON.stringify(value)!==text) fail();
  const freeze=x=>{if(x && typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
  return freeze(value);
}

// This package cannot become actual evidence by supplying a caller mode or flag.
function createSyntheticMediaWitness() { return create('SYNTHETIC'); }
function readSyntheticMedia(text) { return decode(text,'SYNTHETIC'); }
function readSyntheticAnnotation(annotations) {
  if (!Array.isArray(annotations) || annotations.length>16) fail();
  const found=annotations.filter(x=>plain(x) && x.type===ANNOTATION);
  if (found.length!==1 || !keys(found[0],['type','description'])) fail();
  return readSyntheticMedia(found[0].description);
}
function createActualMediaWitness() { return create('ACTUAL'); }
function readActualMediaAnnotation(annotations) {
  if (!Array.isArray(annotations) || annotations.length>16) fail();
  const found=annotations.filter(x=>plain(x) && x.type===ANNOTATION);
  if (found.length!==1 || !keys(found[0],['type','description'])) fail();
  return decode(found[0].description,'ACTUAL');
}

return Object.freeze({SOURCE,ANNOTATION,classifyTransientMedia,createSyntheticMediaWitness,readSyntheticMedia,readSyntheticAnnotation,createActualMediaWitness,readActualMediaAnnotation});
})();
export const P6_MEDIA_ANNOTATION = p6MediaPrivate.ANNOTATION;
export const classifyP6CapturedMedia = p6MediaPrivate.classifyTransientMedia;
// Actual public entries are supplied by the capability-bound counterpart below.

// Synthetic exports cannot claim actual source/run/actor authority.
export const p6MediaSynthetic = Object.freeze({
  create: p6MediaPrivate.createSyntheticMediaWitness,
  read: p6MediaPrivate.readSyntheticMedia,
});
function selectP6MediaExactTest(report, optionalStockCompanion = false) {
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
    if (!Array.isArray(report?.errors) || report.errors.length || !Array.isArray(report.suites)) return { native: unavailable(), selected: null };
    for (const suite of report.suites) visit(suite, 0);
    if (!selected || selected.projectName !== "chromium" || selected.expectedStatus !== "passed"
        || !Array.isArray(selected.results) || selected.results.length !== 1) return { native: unavailable(), selected: null };
    const run = selected.results[0];
    if (run.retry !== 0 || !OUTCOMES.includes(run.status) || !Array.isArray(run.errors)
        || (run.status === "passed" && (selected.status !== "expected" || run.errors.length !== 0))
        || (["failed", "timedOut", "interrupted"].includes(run.status) && selected.status !== "unexpected")
        || (run.status === "skipped" && selected.status !== "skipped")) return { native: unavailable(), selected: null };
    if (optionalStockCompanion && !p6OptionalAttachmentShape(run.attachments,run.status)) return { native: unavailable(), selected: null };
    const witness = readWitness(run.attachments);
    if (optionalStockCompanion && run.attachments.length===2 && (!witness || witness.projection===null || witness.execution===null || witness.execution===undefined))
      return { native: unavailable(), selected: null };
    return { native: { status: "available", case: run.status, witness: witness?.projection ?? null, execution: witness?.execution ?? null,
      attachmentCount: Array.isArray(run.attachments) && run.attachments.length <= 16 ? run.attachments.length : null }, selected };
  } catch { return { native: unavailable(), selected: null }; }
}
function projectP6BrowserEnforcementReport(report) {
  try {
    const pair = selectP6MediaExactTest(report, true);
    if (!pair.selected || pair.native.status !== "available" || ![1,2].includes(pair.native.attachmentCount)
        || JSON.stringify(pair.native) !== JSON.stringify(projectNative(report))) return p6EnforcementUnavailable();
    const witness = readWitness(pair.selected.results[0].attachments);
    return projectP6BrowserEnforcement(witness?.browserEnforcement ?? p6EnforcementUnavailable());
  } catch { return p6EnforcementUnavailable(); }
}
export function projectP6MediaSynthetic(report) {
  const pair = selectP6MediaExactTest(report);
  if (!pair.selected || pair.native.status !== "available" || pair.native.attachmentCount !== 1 || pair.native.execution === null
      || JSON.stringify(pair.native) !== JSON.stringify(projectNative(report))) throw Error("P6_MEDIA_PAIR_UNAVAILABLE");
  const media = p6MediaPrivate.readSyntheticAnnotation(pair.selected.annotations);
  const value = { schema: 1, kind: "P6_PAIRED_ORIGINAL_REQUEST_MEDIA", mode: "SYNTHETIC",
    native: pair.native, media, diagnosticQualified: false, acceptance: 0 };
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX) throw Error("P6_MEDIA_PAIR_UNAVAILABLE");
  return value;
}
// Inlined private counterpart. No import-time IO or public capability minting.
const p6MediaArms = new WeakMap();
const p6MediaReports = new WeakMap();
const P6_MEDIA_NOTICE_TITLE = "P6 exact original-request media v1";
const P6_MEDIA_WORKFLOW = ".github/workflows/story-35-8-p6-diagnostic.yml";
const p6MediaExact = (v, keys) => v !== null && Object.getPrototypeOf(v) === Object.prototype
  && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const p6MediaFail = () => { throw Error("P6_MEDIA_BINDING_UNAVAILABLE"); };
function p6MediaBinding(record) {
  decodeRuntimeRecord(runtimeRecordBytes(record));
  const c = record.context;
  if (c.GITHUB_SHA !== c.GITHUB_WORKFLOW_SHA || !/^[a-f0-9]{40}$/.test(c.GITHUB_SHA)
      || !/^[1-9][0-9]{0,19}$/.test(c.GITHUB_RUN_ID) || c.GITHUB_RUN_ATTEMPT !== "1"
      || c.GITHUB_JOB !== "p6-auth-readiness" || c.GITHUB_REF !== REF
      || c.GITHUB_REPOSITORY !== "rthunborg/Kopplas" || c.GITHUB_REPOSITORY_ID !== "1269069679"
      || c.GITHUB_ACTOR !== "rthunborg" || c.GITHUB_ACTOR_ID !== "53317458"
      || c.GITHUB_TRIGGERING_ACTOR !== "rthunborg"
      || c.GITHUB_WORKFLOW_REF !== "rthunborg/Kopplas/" + P6_MEDIA_WORKFLOW + "@" + REF
      || !digest(record.source.driver) || !digest(record.source.workflow)) p6MediaFail();
  return Object.freeze({head:c.GITHUB_SHA,run:c.GITHUB_RUN_ID,attempt:1,job:c.GITHUB_JOB,
    ref:c.GITHUB_REF,nonce:record.nonce,driver:record.source.driver,workflow:record.source.workflow});
}
function p6RegisterMediaArm(proof, runtime) {
  if (!proof || typeof proof !== "object" || p6MediaArms.has(proof)) p6MediaFail();
  p6MediaArms.set(proof, p6MediaBinding(runtime));
}
function p6RegisterMediaReport(report, runtime) {
  if (!report || typeof report !== "object" || p6MediaReports.has(report)) p6MediaFail();
  p6MediaReports.set(report, p6MediaBinding(runtime));
}
/** @returns {ReturnType<typeof p6MediaPrivate.createSyntheticMediaWitness>} */
export function createP6MediaObserver(proof) {
  const binding = p6MediaArms.get(proof);
  if (!binding) throw Error("P6_MEDIA_ACTUAL_SOURCE_BINDING_UNAVAILABLE");
  p6MediaArms.delete(proof);
  const observer = p6MediaPrivate.createActualMediaWitness();
  return Object.freeze({...observer, encode() {
    const text = JSON.stringify({schema:1,kind:"P6_ACTUAL_MEDIA_ANNOTATION",binding,
      media:JSON.parse(observer.encode())});
    if (Buffer.byteLength(text,"utf8") > 4096) p6MediaFail();
    return text;
  }});
}
function p6ReadActualMedia(annotations, binding) {
  if (!Array.isArray(annotations) || annotations.length > 16) p6MediaFail();
  const found = annotations.filter(x => x && Object.getPrototypeOf(x) === Object.prototype && x.type === P6_MEDIA_ANNOTATION);
  if (found.length !== 1 || !p6MediaExact(found[0],["type","description"])) p6MediaFail();
  const text = found[0].description;
  if (typeof text !== "string" || Buffer.byteLength(text,"utf8") > 4096) p6MediaFail();
  const outer = JSON.parse(text);
  if (!p6MediaExact(outer,["schema","kind","binding","media"]) || outer.schema !== 1
      || outer.kind !== "P6_ACTUAL_MEDIA_ANNOTATION" || JSON.stringify(outer) !== text
      || JSON.stringify(outer.binding) !== JSON.stringify(binding)) p6MediaFail();
  return p6MediaPrivate.readActualMediaAnnotation([{type:P6_MEDIA_ANNOTATION,description:JSON.stringify(outer.media)}]);
}
function p6MediaGloballyValid(media) {
  return !Object.values(media.extras).some(Boolean) && media.cleanup.drain === "DRAINED"
    && media.cleanup.listeners === "REMOVED" && media.cleanup.route === "ABSENT_OR_REMOVED"
    && media.phases.every(row => row.window !== "UNAVAILABLE");
}
export function projectP6MediaPair(report) {
  const binding = p6MediaReports.get(report);
  if (!binding) throw Error("P6_MEDIA_ACTUAL_READER_BINDING_UNAVAILABLE");
  p6MediaReports.delete(report);
  const pair = selectP6MediaExactTest(report);
  if (!pair.selected || pair.native.status !== "available" || pair.native.attachmentCount !== 1 || pair.native.execution === null
      || JSON.stringify(pair.native) !== JSON.stringify(projectNative(report))) p6MediaFail();
  const media = p6ReadActualMedia(pair.selected.annotations,binding);
  if (!p6MediaGloballyValid(media)) p6MediaFail();
  return {binding,native:pair.native,media};
}
const P6_MEDIA_STOPS = ["success","failure","skipped","cancelled","UNAVAILABLE"];
const P6_MEDIA_REASONS = ["NONE","REPORT_UNAVAILABLE","MEDIA_UNAVAILABLE","RUNTIME_UNAVAILABLE","CLEANUP_UNVERIFIED","NOTICE_UNAVAILABLE"];
export function decodeP6MediaNotice(text, allowPending = false) {
  if (typeof text !== "string" || Buffer.byteLength(text,"utf8") < 1 || Buffer.byteLength(text,"utf8") > 4096) p6MediaFail();
  const v=JSON.parse(text);
  if (!p6MediaExact(v,["schema","kind","mode","evidence","head","run","attempt","job","source","peers","state","reason","nativeCase","nativeExit","media","stopStep","diagnosticQualified","acceptance"])
      || v.schema!==1 || v.kind!=="P6_ORIGINAL_REQUEST_MEDIA_CHECK" || v.mode!=="ACTUAL"
      || v.evidence!=="diagnostic-only" || !/^[a-f0-9]{40}$/.test(v.head) || !/^[1-9][0-9]{0,19}$/.test(v.run)
      || v.attempt!==1 || v.job!=="p6-auth-readiness" || v.diagnosticQualified!==false || v.acceptance!==0
      || !p6MediaExact(v.source,["workflow","driver"]) || !p6MediaExact(v.peers,["nativeClosed","runtimeClosed"])
      || !["CLOSED","UNAVAILABLE"].includes(v.state) || !P6_MEDIA_REASONS.includes(v.reason)
      || ![...OUTCOMES,"unknown"].includes(v.nativeCase) || ![0,1,"unknown"].includes(v.nativeExit)
      || ![...P6_MEDIA_STOPS,...allowPending?["PENDING"]:[]].includes(v.stopStep)) p6MediaFail();
  const pins=[v.source.workflow,v.source.driver,v.peers.nativeClosed,v.peers.runtimeClosed];
  if (v.state==="CLOSED") {
    if(v.reason!=="NONE" || pins.some(x=>!digest(x)) || v.nativeCase==="unknown" || v.nativeExit==="unknown") p6MediaFail();
    const media=p6MediaPrivate.readActualMediaAnnotation([{type:P6_MEDIA_ANNOTATION,description:JSON.stringify(v.media)}]);
    if(!p6MediaGloballyValid(media))p6MediaFail();
  } else if(v.reason==="NONE" || v.media!==null || pins.some(x=>x!==null&&!digest(x)))p6MediaFail();
  if(JSON.stringify(v)!==text)p6MediaFail();
  return v;
}
function p6MediaPending(env, closedBytes, finalRuntime, pair) {
  const closed=decodeClosed(closedBytes),binding=p6MediaBinding(finalRuntime);
  if(finalRuntime.outcome!=="ACTUAL_DRIVER_BOUND" || finalRuntime.failure!=="NONE"
      || Object.values(finalRuntime.use).some(x=>x!==true))p6MediaFail();
  const closedCleanup=closed.runtime.keyDeleted && closed.runtime.dbClosed && !closed.runtime.custodyRetained
    && closed.ephemeralRemoved && closed.runtime.launches===1
    && ["SETTLED","SETTLED_WITH_FAILURE"].includes(closed.runtime.nativeScope);
  const available=closedCleanup && pair && JSON.stringify(pair.binding)===JSON.stringify(binding)
    && JSON.stringify(pair.native)===JSON.stringify(closed.native) && p6MediaGloballyValid(pair.media);
  const value={schema:1,kind:"P6_ORIGINAL_REQUEST_MEDIA_CHECK",mode:"ACTUAL",evidence:"diagnostic-only",
    head:binding.head,run:binding.run,attempt:1,job:binding.job,
    source:{workflow:binding.workflow,driver:binding.driver},
    peers:{nativeClosed:sha(closedBytes),runtimeClosed:sha(runtimeRecordBytes(finalRuntime))},
    state:available?"CLOSED":"UNAVAILABLE",reason:available?"NONE":!closedCleanup?"CLEANUP_UNVERIFIED":"MEDIA_UNAVAILABLE",
    nativeCase:closed.native.case,nativeExit:closed.runtime.nativeExit,media:available?pair.media:null,
    stopStep:"PENDING",diagnosticQualified:false,acceptance:0};
  if(env.GITHUB_SHA!==value.head || env.GITHUB_RUN_ID!==value.run)p6MediaFail();
  const text=JSON.stringify(value);decodeP6MediaNotice(text,true);return text;
}
async function p6PublishMediaOutput(env, text) {
  decodeP6MediaNotice(text,true);
  if(!acceptPath(env.RUNNER_TEMP,env.GITHUB_OUTPUT))p6MediaFail();
  const file=await open(env.GITHUB_OUTPUT,constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW);
  try {
    const info=await file.stat();if(!info.isFile() || info.uid!==process.getuid())p6MediaFail();
    await file.writeFile("p6_media_notice="+text+"\n");
  } finally {await file.close();}
}
export function emitP6MediaNotice(env) {
  acceptHosted(env);
  let value;
  try {value=decodeP6MediaNotice(env.P6_MEDIA_PENDING,true);} catch {
    value={schema:1,kind:"P6_ORIGINAL_REQUEST_MEDIA_CHECK",mode:"ACTUAL",evidence:"diagnostic-only",
      head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,attempt:1,job:"p6-auth-readiness",
      source:{workflow:null,driver:null},peers:{nativeClosed:null,runtimeClosed:null},
      state:"UNAVAILABLE",reason:"NOTICE_UNAVAILABLE",nativeCase:"unknown",nativeExit:"unknown",media:null,
      stopStep:"PENDING",diagnosticQualified:false,acceptance:0};
  }
  if(value.head!==env.GITHUB_SHA || value.run!==env.GITHUB_RUN_ID || value.stopStep!=="PENDING")p6MediaFail();
  value.stopStep=P6_MEDIA_STOPS.includes(env.P6_MEDIA_STOP_OUTCOME)?env.P6_MEDIA_STOP_OUTCOME:"UNAVAILABLE";
  const text=JSON.stringify(value);decodeP6MediaNotice(text);
  process.stdout.write("::notice file="+P6_MEDIA_WORKFLOW+",line=1,title="+P6_MEDIA_NOTICE_TITLE+"::"+text+"\n");
}

// END inactive paired original-request media.

const p6TypeScriptHeader=(()=>{
const codec=(()=>{
const INDEX_SHA="b4cb4b87f6a1ce14a6854c02d1140e4e07f29836330124e80d1dfdd533ea520e";
const HEAD="fb7f0877c63d35007e7a856ad67bb49229bb9c9e",TREE="79ef9a6b9951f49d46e6e6a7c590ba7ab48ab205";
const MAX_FRAMES=512,MAX_PREFIX=2048,MAX_SOURCE=8388608;
const generatedNames=[".next/types/routes.d.ts",".next/types/validator.ts",".next/types/cache-life.d.ts",".next/types/root-params.d.ts"];
const sha=raw=>createHash("sha256").update(raw).digest("hex");
const blob=raw=>createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
const own=(o,k)=>{if(o===null||typeof o!=="object"||headerTypes.isProxy(o))return undefined;const d=Object.getOwnPropertyDescriptor(o,k);return d&&Object.hasOwn(d,"value")?d.value:undefined;};
const integer=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
function result(reason,diagnostic=null){return{schema:1,kind:"P6_TYPESCRIPT_HEADER_METADATA",status:diagnostic?"OBSERVED":"UNAVAILABLE",reason,diagnostic,origin:"OWNED_BUILD_FORMATTED_HEADER_ONLY",phase:"UNKNOWN_NOT_FENCED",actualDiagnosticObjectObserved:false,compilerReproduction:false,firstCompilerDiagnosticProven:false,acceptance:0};}
/** Caller must independently bind these facts to the existing owned build plan and exact runtime.
 * This pure codec neither enrolls an owner nor changes compiler mode/options/files/order. */
function createTypeScriptHeaderObserver(options={}){
 const sourceIndexRaw=own(options,"sourceIndexRaw"),runtimeSourceBound=own(options,"runtimeSourceBound");
 let sourceMap,ready=false,seen=0,candidate=null,unavailable=null,sealed=false,closed;
 try{
  if(runtimeSourceBound!==true){unavailable="RUNTIME_SOURCE_UNBOUND";}
  else if(headerTypes.isProxy(sourceIndexRaw)||!Buffer.isBuffer(sourceIndexRaw)||sourceIndexRaw.length>1048576||sha(sourceIndexRaw)!==INDEX_SHA){unavailable="SOURCE_INDEX_UNBOUND";}
  else{
   const index=JSON.parse(sourceIndexRaw.toString("utf8"));
   if(index.schema!==1||index.head!==HEAD||index.tree!==TREE||!Array.isArray(index.tracked)||index.tracked.length>20000||JSON.stringify(index.generatedFixed)!==JSON.stringify(generatedNames))throw Error();
   sourceMap=new Map();for(const row of index.tracked){if(typeof row.path!=="string"||row.path.length>1024||row.path.startsWith("/")||/[\\:\x00-\x1f\x7f]/.test(row.path)||row.path.split("/").some(x=>x==="."||x===".."||x==="")||! /^[a-f0-9]{40}$/.test(row.git)||sourceMap.has(row.path))throw Error();sourceMap.set(row.path,row.git);}
   for(const name of generatedNames){if(sourceMap.has(name))throw Error();sourceMap.set(name,null);}ready=true;
  }
 }catch{unavailable="SOURCE_INDEX_UNBOUND";}
 const stop=reason=>{if(!candidate&&!unavailable)unavailable=reason;};
 return Object.freeze({
  observe(frame){
   if(sealed||!ready||candidate||unavailable)return;
   if(++seen>MAX_FRAMES){stop("FRAME_CAP");return;}
   if(typeof frame!=="string")return;
   // The existing pinned Playwright logger supplies complete readline frames.
   // Only a bounded prefix is inspected; all diagnostic payload text is dropped.
   const prefix=frame.slice(0,MAX_PREFIX),outer=/^\[pid=([1-9][0-9]{0,8})\]\[(out|err)\] /.exec(prefix);
   if(!outer)return;
   const line=prefix.slice(outer[0].length);
   // Exact 5.9.3 formatter boundaries only; no token reconstruction across SGR.
   let found=/^([^\x00-\x1f\x7f]+?)\(([1-9][0-9]{0,6}),([1-9][0-9]{0,6})\): error TS([1-9][0-9]{0,5}): /.exec(line);
   if(!found)found=/^\x1b\[96m([^\x00-\x1f\x7f]+?)\x1b\[0m:\x1b\[93m([1-9][0-9]{0,6})\x1b\[0m:\x1b\[93m([1-9][0-9]{0,6})\x1b\[0m - \x1b\[91merror\x1b\[0m\x1b\[90m TS([1-9][0-9]{0,5}): \x1b\[0m/.exec(line);
   if(found){
    const path=found[1],l=Number(found[2]),c=Number(found[3]),code=Number(found[4]);
    if(!sourceMap.has(path)){stop("HEADER_SOURCE_UNBOUND");return;}
    if(!integer(code,999999)||!integer(l,9999999)||!integer(c,9999999)){stop("HEADER_SHAPE_UNAVAILABLE");return;}
    candidate={pid:Number(outer[1]),path,git:sourceMap.get(path),line:l,column:c,code};return;
   }
   const noFile=/^error TS([1-9][0-9]{0,5}): /.exec(line)??/^\x1b\[91merror\x1b\[0m\x1b\[90m TS([1-9][0-9]{0,5}): \x1b\[0m/.exec(line);
   if(noFile){candidate={pid:Number(outer[1]),path:null,line:null,column:null,code:Number(noFile[1])};}
  },
  finish(options={}){
   const ownedPid=own(options,"ownedPid"),buildSettled=own(options,"buildSettled"),initialSourceRecord=own(options,"sourceRecord");
   let sourceRecord=initialSourceRecord,ownedSourceRaw;
   if(sealed)return closed;sealed=true;
   const done=(reason,diagnostic=null)=>{ownedSourceRaw?.fill(0);candidate=null;sourceMap?.clear();if(diagnostic)Object.freeze(diagnostic);closed=Object.freeze(result(reason,diagnostic));return closed;};
   if(unavailable)return done(unavailable);
   if(buildSettled!==true)return done("BUILD_UNSETTLED");
   if(!candidate)return done("NO_COMPLETE_HEADER");
   if(!integer(ownedPid,999999999)||ownedPid!==candidate.pid)return done("OWNED_PID_UNBOUND");
   if(candidate.path===null)return done("NO_SOURCE_LOCATION",{code:candidate.code,sourceId:null,sourceKind:"NO_FILE",line:null,column:null});
   try{
    const resolver=own(options,"resolveSource");
    if(sourceRecord===undefined&&resolver!==undefined){
     if(own(options,"buildFailed")!==true)return done("BUILD_UNSETTLED");
     if(typeof resolver!=="function"||headerTypes.isProxy(resolver))return done("SOURCE_CONTENT_UNBOUND");
     sourceRecord=resolver(candidate.path);
     const owned=own(sourceRecord,"raw");if(!headerTypes.isProxy(owned)&&Buffer.isBuffer(owned))ownedSourceRaw=owned;
    }
    const raw=own(sourceRecord,"raw"),path=own(sourceRecord,"path");
    if(path!==candidate.path||headerTypes.isProxy(raw)||!Buffer.isBuffer(raw)||raw.length>MAX_SOURCE)return done("SOURCE_CONTENT_UNBOUND");
    let sourceKind;
    if(candidate.git!==null){if(blob(raw)!==candidate.git)return done("SOURCE_CONTENT_UNBOUND");sourceKind="TRACKED_GIT_BLOB";}
    else{const expected=own(sourceRecord,"expectedSHA256");if(own(sourceRecord,"ownedBuildSnapshotVerified")!==true||typeof expected!=="string"||! /^[a-f0-9]{64}$/.test(expected)||sha(raw)!==expected)return done("GENERATED_SNAPSHOT_UNBOUND");sourceKind="NEXT_GENERATED_OWNED_SNAPSHOT";}
    const text=raw.toString("utf8");if(!Buffer.from(text,"utf8").equals(raw))return done("SOURCE_ENCODING_UNAVAILABLE");
    const lines=text.split(/\r\n|[\r\n\u2028\u2029]/);if(candidate.line>lines.length||candidate.column>lines[candidate.line-1].length+1)return done("SOURCE_LOCATION_UNAVAILABLE");
    return done("COMPLETE_FORMATTED_HEADER",{code:candidate.code,sourceId:candidate.path,sourceKind,line:candidate.line,column:candidate.column});
   }catch{return done("SOURCE_CONTENT_UNBOUND");}
  }
 });
}

return{createTypeScriptHeaderObserver};})();
const resolver=(()=>{
const INDEX_SHA="b4cb4b87f6a1ce14a6854c02d1140e4e07f29836330124e80d1dfdd533ea520e";
const CAP=8388608;
const need=v=>{if(!v)throw Error("P6_TS_SOURCE_REFUSED")};
const sha=b=>createHash("sha256").update(b).digest("hex");
const same=(a,b)=>['dev','ino','uid','mode','size','mtimeNs','ctimeNs','nlink'].every(k=>a[k]===b[k]);
/** Internal same-owned failed-build adapter only. No path is taken from arbitrary text. */
function createSingleSourceResolver({workspace,uid,sourceIndexRaw,generatedRootAbsentBefore=false,platform=process.platform,ops=headerFS}){
 need(platform==='linux'&&typeof workspace==='string'&&workspace.startsWith('/')&&workspace!=='/'&&!workspace.endsWith('/')&&Number.isInteger(uid)&&uid>=0);
 need(Buffer.isBuffer(sourceIndexRaw)&&sourceIndexRaw.length<=1048576&&sha(sourceIndexRaw)===INDEX_SHA);
 const index=JSON.parse(sourceIndexRaw.toString('utf8')),allowed=new Set(index.tracked.map(r=>r.path)),generated=new Set(index.generatedFixed);
 const nofollow=ops.constants.O_NOFOLLOW,nonblock=ops.constants.O_NONBLOCK;need(Number.isInteger(nofollow)&&nofollow>0&&Number.isInteger(nonblock)&&nonblock>0);
 let used=false;
 return path=>{
  need(!used);used=true;need(typeof path==='string'&&(allowed.has(path)||generated.has(path))&&!path.split('/').some(v=>!v||v==='.'||v==='..')&&!/[\\\x00-\x1f]/.test(path));
  if(generated.has(path))need(generatedRootAbsentBefore===true);
  const target=posix.join(workspace,path);need(target.startsWith(workspace+'/'));const parents=[workspace];let parent=workspace;
  for(const segment of path.split('/').slice(0,-1)){parent=posix.join(parent,segment);parents.push(parent);}
  const snapshots=parents.map(p=>{const s=ops.lstatSync(p,{bigint:true});need(s.isDirectory()&&!s.isSymbolicLink()&&s.uid===BigInt(uid)&&ops.realpathSync(p)===p);return{path:p,stat:s};});
  const entry=ops.lstatSync(target,{bigint:true});need(entry.isFile()&&!entry.isSymbolicLink()&&entry.uid===BigInt(uid)&&entry.nlink===1n&&entry.size>=0n&&entry.size<=BigInt(CAP));
  let fd,buffer,returnedRaw;
  try{
   fd=ops.openSync(target,ops.constants.O_RDONLY|nofollow|nonblock);const before=ops.fstatSync(fd,{bigint:true});
   need(before.isFile()&&same(before,entry)&&ops.realpathSync('/proc/self/fd/'+fd)===target);
   const size=Number(before.size),limit=size+1;buffer=Buffer.alloc(limit);let n=0;
   while(n<limit){const amount=ops.readSync(fd,buffer,n,Math.min(65536,limit-n),n);need(Number.isInteger(amount)&&amount>=0&&amount<=Math.min(65536,limit-n));if(amount===0)break;n+=amount;}
   const after=ops.fstatSync(fd,{bigint:true});need(n===size&&same(before,after)&&ops.realpathSync('/proc/self/fd/'+fd)===target);
   const final=ops.lstatSync(target,{bigint:true});need(final.isFile()&&!final.isSymbolicLink()&&same(final,after));
   for(const p of snapshots){const s=ops.lstatSync(p.path,{bigint:true});need(s.isDirectory()&&!s.isSymbolicLink()&&same(s,p.stat)&&ops.realpathSync(p.path)===p.path);}
   returnedRaw=Buffer.from(buffer.subarray(0,n));const raw=returnedRaw;return generated.has(path)?{path,raw,ownedBuildSnapshotVerified:true,expectedSHA256:sha(raw)}:{path,raw};
  }finally{buffer?.fill(0);if(fd!==undefined){try{ops.closeSync(fd);}catch{returnedRaw?.fill(0);throw Error("P6_TS_SOURCE_REFUSED");}}}
 };
}

return{createSingleSourceResolver};})();
const binding=(()=>{
// Source-bound non-TTY Next progress fence; no new observation hook or transport.
function createHeaderTypeScriptFence(){
 let phase=0,invalid=false,phasePid;
 const prefixes=['  ','\x1b[37m\x1b[1m \x1b[22m\x1b[39m '],events=['âœ“ ','\x1b[32m\x1b[1mâœ“\x1b[22m\x1b[39m '];
 const after=(s,a)=>{for(const p of a)if(s.startsWith(p))return s.slice(p.length);return''};
 const advance=(n,pid)=>{if((phasePid!==undefined&&phasePid!==pid)||n!==phase+1)invalid=true;else{phase=n;phasePid=pid}};
 return Object.freeze({observe(frame){if(invalid||typeof frame!=='string'||frame.length>512)return;const m=/^\[pid=([1-9][0-9]{0,9})\]\[out\] /.exec(frame);if(!m)return;const text=frame.slice(m[0].length);if(/[\r\n]/.test(text))return;const info=after(text,prefixes);if(info==='Creating an optimized production build ...')advance(1,Number(m[1]));else if(/^Compiled successfully in (?:[0-9]{1,6}ms|[0-9]{1,6}(?:\.[0-9])?s|[0-9]{1,6}\.[0-9]min)$/.test(after(text,events)))advance(2,Number(m[1]));else if(info==='Running TypeScript ...')advance(3,Number(m[1]));else if(/^Collecting page data using (?:1 worker|(?:[2-9]|[1-9][0-9]{1,5}) workers) \.\.\.$/.test(info))advance(4,Number(m[1]));},active(){return !invalid&&phase===3},ownerPid(){return phasePid}});
}
/** Local record-only wrapper; original launch/options/outcome/error/close objects pass through. */
function bindHeaderToOwnedBuild({createObserver,sourceResolver,sourceIndexRaw,runtimeSourceBound}){
 const observer=createObserver({sourceIndexRaw,runtimeSourceBound}),fence=createHeaderTypeScriptFence();let launches=0,pid,closed=false;
 return Object.freeze({
  decorate(stock){const launch=stock.launchProcess;return Object.freeze({...stock,launchProcess(options){launches++;const originalLog=options.log;const wrapped={...options,log(frame){try{return originalLog(frame)}finally{try{if(!closed){fence.observe(frame);if(fence.active())observer.observe(frame)}}catch{/* metadata cannot replace the original log outcome */}}}};return Promise.resolve(Reflect.apply(launch,stock,[wrapped])).then(handle=>{try{if(launches===1&&Number.isInteger(handle?.launchedProcess?.pid))pid=handle.launchedProcess.pid}catch{}return handle;});}})},
  finish(startup){closed=true;const e=startup?.buildEvidence,failed=launches===1&&fence.active()&&fence.ownerPid()===pid&&startup?.rows?.[0]?.outcome==='EXIT_NONZERO'&&e?.stream==='OBSERVED_ONLY'&&Number.isInteger(e?.exitCode)&&e.exitCode>0&&e.lastPhase==='TYPESCRIPT_STARTED';return observer.finish({ownedPid:pid,buildSettled:failed,buildFailed:failed,resolveSource:sourceResolver});}
 });
}

return{bindHeaderToOwnedBuild};})();
const source=(()=>{
// Fixed source provenance only; failures disable metadata and never alter the build.
const HEADER_BASE='fb7f0877c63d35007e7a856ad67bb49229bb9c9e';
const HEADER_TREE='79ef9a6b9951f49d46e6e6a7c590ba7ab48ab205';
const HEADER_INDEX_SHA='b4cb4b87f6a1ce14a6854c02d1140e4e07f29836330124e80d1dfdd533ea520e';
const HEADER_GENERATED=['.next/types/routes.d.ts','.next/types/validator.ts','.next/types/cache-life.d.ts','.next/types/root-params.d.ts'];
const HEADER_DOTENV=['.env','.env.local','.env.production','.env.production.local','.env.test','.env.test.local'];
const HEADER_PINS=[{"name":"next/dist/server/config.js","bytes":95699,"sha256":"7824da4f810a6912a85f922ef572d1881f90693413ce6eb6ea69aaabb9fa240a","cap":131072},{"name":"next/dist/server/config-shared.js","bytes":14739,"sha256":"cc8b6197fd97a12b0d9257c9d7d4288347053fc8712b021d03c3bfad7a19cdd3","cap":32768},{"name":"next/dist/build/type-check.js","bytes":7456,"sha256":"09ccafabe63cde0bed5c9a4233efb0f055984ab9244e65449d5c3e59bbee0743","cap":32768},{"name":"next/dist/build/spinner.js","bytes":5134,"sha256":"be1c8c897dee1b0ee241eb8b8797440c7e80467ffd218475b6e3a3bd5d2faade","cap":32768},{"name":"next/dist/lib/verify-typescript-setup.js","bytes":13141,"sha256":"5b5dd09d64ceb9fdab76d75d99fc9646341cdd07290ac88756103e7b9fce3db9","cap":32768},{"name":"next/dist/lib/typescript/runTypeCheckCli.js","bytes":1521,"sha256":"ebec45a6082332d8bb4938ee2d382c63eeee46f95323e6d7e8d2d41d60252682","cap":32768},{"name":"next/dist/lib/typescript/runTypeScriptCli.js","bytes":9295,"sha256":"9462f0a83eb0c24e7cd1c33d22abade44e63664ff2897a74ddb88b70abe3c16a","cap":32768},{"name":"next/dist/build/index.js","bytes":192584,"sha256":"2799d2454917571699b37390caf74242ff0ba41ec696a5480b3d392916530ce8","cap":262144},{"name":"next/package.json","bytes":3188,"sha256":"546222266ef4402af870e96f03964570038e8498f4a4f7cb6dcf591f08cb07ec","cap":32768},{"name":"typescript/package.json","bytes":3620,"sha256":"822ef7ca6452205657b6288b066481ecf508bfbf43455d715cf7d3ec457561e6","cap":32768},{"name":"typescript/bin/tsc","bytes":45,"sha256":"8d5fa5bd883fec0979fc2004f1fe1d99aef40570155d550eadc0b03b55513bf0","cap":32768},{"name":"typescript/lib/tsc.js","bytes":267,"sha256":"2cffde0b8c6760dfb0b5b0382bbb7e00ba6a8b2d981b9205b256a700a481d983","cap":32768},{"name":"typescript/lib/_tsc.js","bytes":6213092,"sha256":"e8f349eabd48486bdb2bf9dc1a00c89d58297270c54b745838879e2859194419","cap":8388608},{"name":"typescript/lib/typescript.js","bytes":9112572,"sha256":"3ae902c92cc44dace175c0e69e13a4b0899f6983c6121d76b9ab8dd5795e7675","cap":16777216}];
function sourceIndexFromTree(raw){
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>4194304)throw Error('HEADER_INDEX');
 const text=new TextDecoder('utf-8',{fatal:true}).decode(raw);if(!text.endsWith('\0'))throw Error('HEADER_INDEX');
 const tracked=[],seen=new Set();for(const item of text.slice(0,-1).split('\0')){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t([^\x00-\x1f\x7f]+)$/.exec(item);if(!m)throw Error('HEADER_INDEX');
  const path=m[3];if(path.startsWith('/')||/[\\:]/.test(path)||path.split('/').some(v=>!v||v==='.'||v==='..')||seen.has(path))throw Error('HEADER_INDEX');seen.add(path);
  if(/\.(?:ts|tsx|js|mjs|cjs|mts|json)$/.test(path))tracked.push({path,git:m[2]});
 }
 tracked.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const result=Buffer.from(JSON.stringify({schema:1,head:HEADER_BASE,tree:HEADER_TREE,tracked,generatedFixed:HEADER_GENERATED},null,2)+'\n');
 if(createHash('sha256').update(result).digest('hex')!==HEADER_INDEX_SHA){result.fill(0);throw Error('HEADER_INDEX');}return result;
}
function headerInputsAbsent(workspace,env,ops){
 if(Object.hasOwn(env,'NODE_ENV')&&env.NODE_ENV!=='production')return false;
 if(['__NEXT_PRIVATE_STANDALONE_CONFIG','NODE_OPTIONS','NODE_PATH','LD_PRELOAD','LD_LIBRARY_PATH'].some(k=>Object.hasOwn(env,k)))return false;
 for(const name of HEADER_DOTENV){try{ops.lstatSync(posix.join(workspace,name));return false}catch(e){if(e?.code!=='ENOENT')return false}}
 return true;
}
async function bindHeaderSources({workspace,env,req,bytes,canonical,ops,treeBytes}){
 let sourceIndexRaw;
 try{
  if(!headerInputsAbsent(workspace,env,ops))throw Error('HEADER_SOURCE');sourceIndexRaw=sourceIndexFromTree(treeBytes());
  const exactFiles=[['next.config.ts','883694123b99fc52c8e3459568bed4965a551c92988705759daff124c645f48a',4096],['tsconfig.json','cdee2afdf6577f9d608a8b6a2880c27c72d52b3fdb4175d6841c39c1593d5063',4096],['package.json','a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264',4096]];
  for(const [name,pin,cap]of exactFiles){let raw;try{const file=posix.join(workspace,name);if(await canonical(file)!==file)throw Error();raw=await bytes(file,cap);if(createHash('sha256').update(raw).digest('hex')!==pin)throw Error()}finally{raw?.fill(0)}}
  for(const p of HEADER_PINS){let raw;try{const file=req.resolve(p.name);if(!file.startsWith(workspace+'/node_modules/.pnpm/')||await canonical(file)!==file)throw Error();raw=await bytes(file,p.cap);if(createHash('sha256').update(raw).digest('hex')!==p.sha256||req.resolve(p.name)!==file||await canonical(file)!==file)throw Error()}finally{raw?.fill(0)}}
  let generatedRootAbsentBefore=false;
  try{const dir=posix.join(workspace,'.next'),s=ops.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||ops.realpathSync(dir)!==dir)throw Error();try{ops.lstatSync(posix.join(dir,'types'))}catch(e){if(e?.code==='ENOENT')generatedRootAbsentBefore=true;else throw e}}catch(e){if(e?.code==='ENOENT')generatedRootAbsentBefore=true;}
  return{runtimeSourceBound:true,sourceIndexRaw,generatedRootAbsentBefore};
 }catch{sourceIndexRaw?.fill(0);return{runtimeSourceBound:false,sourceIndexRaw:Buffer.alloc(0),generatedRootAbsentBefore:false};}
}

return{bindHeaderSources,sourceIndexFromTree,headerInputsAbsent};})();

const fallback=()=>codec.createTypeScriptHeaderObserver({}).finish({});
function treeBytes(env){return execFileSync('git',['ls-tree','-r','-z','fb7f0877c63d35007e7a856ad67bb49229bb9c9e'],{cwd:env.GITHUB_WORKSPACE,env,stdio:['ignore','pipe','ignore'],timeout:5000,maxBuffer:4194304});}
async function prepare(env){
 let rawTree,pre,bridge,sourceResolver;
 try{
  rawTree=treeBytes(env);
  const args={workspace:env.GITHUB_WORKSPACE,env,req:createRequire(join(env.GITHUB_WORKSPACE,'package.json')),bytes:runtimeBytes,canonical:realpath,ops:headerFS,treeBytes:()=>Buffer.from(rawTree)};
  pre=await source.bindHeaderSources(args);
  if(pre.runtimeSourceBound)sourceResolver=resolver.createSingleSourceResolver({workspace:env.GITHUB_WORKSPACE,uid:process.getuid(),sourceIndexRaw:pre.sourceIndexRaw,generatedRootAbsentBefore:pre.generatedRootAbsentBefore});
  bridge=binding.bindHeaderToOwnedBuild({createObserver:codec.createTypeScriptHeaderObserver,sourceResolver,sourceIndexRaw:pre.sourceIndexRaw,runtimeSourceBound:pre.runtimeSourceBound});
  return{decorate:adapter=>bridge.decorate(adapter),async finish(startup){let post;try{post=await source.bindHeaderSources(args);return pre.runtimeSourceBound&&post.runtimeSourceBound?bridge.finish(startup):fallback();}catch{return fallback()}finally{pre.sourceIndexRaw.fill(0);post?.sourceIndexRaw.fill(0);rawTree?.fill(0)}}};
 }catch{rawTree?.fill(0);pre?.sourceIndexRaw.fill(0);return{decorate:adapter=>adapter,async finish(){return fallback()}}}
}
function decode(raw,env){
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>1024)throw Error('HEADER_SHAPE');
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));if(!raw.equals(Buffer.from(JSON.stringify(value))))throw Error('HEADER_SHAPE');
 let rawTree,indexRaw;
 try{rawTree=treeBytes(env);indexRaw=source.sourceIndexFromTree(rawTree);const index=JSON.parse(indexRaw),tracked=new Set(index.tracked.map(r=>r.path)),generated=new Set(index.generatedFixed);
 const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(',')===k.slice().sort().join(',');const integer=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
const reasons=['RUNTIME_SOURCE_UNBOUND','SOURCE_INDEX_UNBOUND','FRAME_CAP','HEADER_SOURCE_UNBOUND','HEADER_SHAPE_UNAVAILABLE','BUILD_UNSETTLED','NO_COMPLETE_HEADER','OWNED_PID_UNBOUND','SOURCE_CONTENT_UNBOUND','GENERATED_SNAPSHOT_UNBOUND','SOURCE_ENCODING_UNAVAILABLE','SOURCE_LOCATION_UNAVAILABLE'];
function header(v){if(!exact(v,['schema','kind','status','reason','diagnostic','origin','phase','actualDiagnosticObjectObserved','compilerReproduction','firstCompilerDiagnosticProven','acceptance'])||v.schema!==1||v.kind!=='P6_TYPESCRIPT_HEADER_METADATA'||v.origin!=='OWNED_BUILD_FORMATTED_HEADER_ONLY'||v.phase!=='UNKNOWN_NOT_FENCED'||v.actualDiagnosticObjectObserved!==false||v.compilerReproduction!==false||v.firstCompilerDiagnosticProven!==false||v.acceptance!==0||Buffer.byteLength(JSON.stringify(v))>1024)throw Error('HEADER_SHAPE');
 if(v.status==='UNAVAILABLE'){if(v.diagnostic!==null||!reasons.includes(v.reason))throw Error('HEADER_UNAVAILABLE');return v;}
 if(v.status!=='OBSERVED'||!exact(v.diagnostic,['code','sourceId','sourceKind','line','column'])||!integer(v.diagnostic.code,999999))throw Error('HEADER_DIAG');const d=v.diagnostic;
 if(v.reason==='NO_SOURCE_LOCATION'){if(d.sourceKind!=='NO_FILE'||d.sourceId!==null||d.line!==null||d.column!==null)throw Error('HEADER_NOFILE');return v;}
 if(v.reason!=='COMPLETE_FORMATTED_HEADER'||typeof d.sourceId!=='string'||!integer(d.line,9999999)||!integer(d.column,9999999)||!(d.sourceKind==='TRACKED_GIT_BLOB'&&tracked.has(d.sourceId)||d.sourceKind==='NEXT_GENERATED_OWNED_SNAPSHOT'&&generated.has(d.sourceId)))throw Error('HEADER_SOURCE');return v;}

 return header(value);
 }finally{rawTree?.fill(0);indexRaw?.fill(0)}
}
return Object.freeze({prepare,decode,fallback});
})();

const STARTUP_COMPONENT_PATH = "scripts/diagnostics/p6-startup-phases.mjs";
const STARTUP_COMPONENT_SHA = "81f326a9ab7c8828969eed542e86daf4efea79a070a1f1d15130130510d16a85";
const STARTUP_ENTRY = "import {pathToFileURL} from 'node:url';\nimport {join} from 'node:path';\nlet code=1;\ntry{const driver=await import(pathToFileURL(join(process.env.GITHUB_WORKSPACE,'scripts/diagnostics/p6-auth-readiness-hosted-runner.mjs')).href);code=await driver.runStartupChild(process.env);}catch{}\nprocess.exit(code===0?0:1);\n";
function startupMode(env) { runtimeNeed(env.P6_STARTUP_PHASES_ONLY === "1", "CONTEXT"); }
function startupUnavailable() {
  return {schema:4,kind:"P6_BUILD_ONLY_CLOSED",scope:"FIXED_OWNED_BUILD_COMMAND",caseExecution:"NOT_RUN",
    rows:["BUILD","OVERLAY_PREPARE","PRELOADED_START"].map(phase=>({phase,outcome:"NOT_RUN"})),startupStop:"NOT_STARTED",
    completion:"REFUSED",buildEvidence:{exitCode:null,markers:[],stream:"NOT_CAPTURED",lastPhase:"UNKNOWN",failureFamily:"UNKNOWN",excerpts:{policy:"PUBLIC_DIAGNOSTIC_WORDS_V1",status:"UNAVAILABLE",reason:"UNSETTLED",inputLimited:false,stderr:{seen:0,withheld:0,omitted:0,limit:"NONE",head:[],tail:[]},stdout:{seen:0,withheld:0,omitted:0,limit:"NONE",head:[],tail:[]}}},physicalCleanup:"UNVERIFIED_BY_COMPONENT",acceptance:0};
}
async function startupModule(env) {
  startupMode(env);
  const path=join(env.GITHUB_WORKSPACE,STARTUP_COMPONENT_PATH);
  runtimeNeed(await realpath(path)===path && sha(await runtimeBytes(path,32768))===STARTUP_COMPONENT_SHA,"SOURCE");
  const module=await import(pathToFileURL(path).href);
  runtimeNeed(sha(await runtimeBytes(path,32768))===STARTUP_COMPONENT_SHA,"SOURCE");
  return module;
}
export async function inspectStartupStage(env,receipt,deadline,deps={spawn,clock:()=>performance.now(),setTimer:setTimeout,clearTimer:clearTimeout}) {
  runtimeNeed(digest(receipt.id)&&Number.isFinite(deadline),"SOURCE");
  const began=deps.clock(),timeout=Math.floor(Math.min(3000,deadline-began));runtimeNeed(timeout>0,"CONTEXT");
  const expiresAt=began+timeout;
  return new Promise((resolve,reject)=>{
    let child,timer,refused=false,total=0;const chunks=[];
    const kill=()=>{refused=true;try{child?.kill("SIGKILL");}catch{}};
    const finish=(code,signal)=>{
      deps.clearTimer(timer);let raw;
      try{
        runtimeNeed(!refused&&deps.clock()<expiresAt&&code===0&&signal===null&&total>0,"IDENTITY");raw=Buffer.concat(chunks,total);
        const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
        runtimeNeed(Array.isArray(data)&&data.length===1&&exactStageContainer(data[0],{id:receipt.id,imageRef:receipt.imageRef,imageId:receipt.imageId,runOwner:receipt.runOwner}),"IDENTITY");
        resolve(true);
      }catch{reject(Error("P6_STARTUP_OWNERSHIP_REFUSED"));}
      finally{raw?.fill(0);for(const chunk of chunks)chunk.fill(0);}
    };
    try{
      child=deps.spawn("docker",["inspect",receipt.id],{env,cwd:env.GITHUB_WORKSPACE,stdio:["ignore","pipe","ignore"],shell:false});
      child.stdout.on("data",chunk=>{if(refused)return;total+=chunk.length;if(total>1000000){kill();return;}chunks.push(Buffer.from(chunk));});
      child.once("error",()=>{refused=true;});child.once("close",finish);
      timer=deps.setTimer(kill,Math.max(0,expiresAt-deps.clock()));
    }catch{for(const chunk of chunks)chunk.fill(0);reject(Error("P6_STARTUP_OWNERSHIP_REFUSED"));}
  });
}
export async function assertStartupChildOwner(env,scope,deadline=performance.now()+3000) {
  acceptHosted(env); startupMode(env);
  const runtime=await readRuntime(env,"worker");
  await matchScope(env,scope);
  runtimeNeed(env.P6_COLL_OUTPUT_SCOPE===scope && process.argv[1]===join(scope,"startup-entry.mjs")
    && await realpath(process.argv[1])===process.argv[1],"CONTEXT");
  const witness=await readFixedObject(join(scope,"supervisor-owner.json"),512);
  runtimeNeed(exact(witness,["pid","birth","runOwner"]) && witness.runOwner===owner(env)
    && Number.isSafeInteger(witness.pid)&&witness.pid>1&&Number.isSafeInteger(witness.birth)&&witness.birth>0,"SOURCE");
  const self=await proc(process.pid),supervisor=await proc(witness.pid);
  runtimeNeed(self.parent===witness.pid&&self.group===process.pid&&self.session===process.pid&&self.state!=="Z"
    &&supervisor.birth===witness.birth&&supervisor.state!=="Z","IDENTITY");
  const input=await readFixedObject(join(scope,"startup-input.json"),4096);
  runtimeNeed(exact(input,["binding","optionalLoad","configSHA256","entrySHA256"])
    &&equalBinding(input.binding,operationBinding(env))&&digest(input.configSHA256)
    &&input.entrySHA256===sha(Buffer.from(STARTUP_ENTRY))
    &&sha(await runtimeBytes(join(scope,"startup-entry.mjs"),4096))===input.entrySHA256,"SOURCE");
  const optionalLoad=input.optionalLoad===null?undefined:input.optionalLoad;
  runtimeNeed(optionalLoad===undefined||(exact(optionalLoad,["directory","nonce"])&&optionalLoad.directory===scope&&/^[a-f0-9]{32}$/.test(optionalLoad.nonce)),"SOURCE");
  const expectedConfig=configSource(env.GITHUB_WORKSPACE,scope,runtime.node.path,optionalLoad);
  runtimeNeed(sha(Buffer.from(expectedConfig))===input.configSHA256,"SOURCE");
  const {receipt}=await readStage(env);
  runtimeNeed(await inspectStartupStage(env,receipt,deadline),"SOURCE");
  runtimeNeed(equalBinding(await readFixedObject(join(scopePath(env),"stack-intent.json"),4096),operationBinding(env)),"SOURCE");
  return {runtime,optionalLoad,expectedConfig};
}
export async function runStartupChild(env) {
  let admitted=false,result,component,typescriptHeader=p6TypeScriptHeader.fallback();
  const scope=env.P6_COLL_OUTPUT_SCOPE;
  try {
    const owner=await assertStartupChildOwner(env,scope);admitted=true;
    component=await startupModule(env);
    const apis=component.loadPinnedPlaywright(env.GITHUB_WORKSPACE);
    const loaded=await component.loadOwnedConfig({apis,configPath:join(scope,"p6.config.ts"),folder:scope,expectedConfigSource:owner.expectedConfig});
    // Stock runAllTestsWithConfig sets this only after config load. This code
    // runs only in the exact fresh startup child; the parent env is untouched.
    process.env.PLAYWRIGHT_TEST="1";
    const childEnv={...process.env};
    const plan=component.makeStartupPlan({workspace:env.GITHUB_WORKSPACE,folder:scope,node:owner.runtime.node.path,env:childEnv,loaded,optionalLoad:owner.optionalLoad});
    // Conservative fixed owner cutoff precedes the component's monotonic clock.
    // It is captured once, never renewed per assertion or inspection.
    const ownerDeadline=performance.now()+240000;
    const adapter=component.ownedApiAdapter(apis,childEnv,()=>assertStartupChildOwner(process.env,scope,ownerDeadline));
    const headerObserver=await p6TypeScriptHeader.prepare(childEnv);
    result=await component.runBuildOnly(plan,headerObserver.decorate(adapter));
    typescriptHeader=await headerObserver.finish(result);
  } catch { result=startupUnavailable(); }
  if(!admitted)return 1;
  try {
    component??=await startupModule(env);
    const bytes=component.encodeStartup(result);
    await writeFile(join(scope,"p6-startup-phases-closed.json"),bytes,{flag:"wx",mode:0o600});
    bytes.fill(0);
    try{const headerBytes=Buffer.from(JSON.stringify(typescriptHeader));try{runtimeNeed(headerBytes.length<=1024,"RECEIPT");await writeFile(join(scope,"p6-typescript-header-closed.json"),headerBytes,{flag:"wx",mode:0o600});}finally{headerBytes.fill(0)}}catch{/* Optional fixed metadata never replaces the original build result. */}
    return result.completion==="BUILD_EXIT_ZERO"?0:1;
  } catch { return 1; }
}
async function closeStartupRuntime(env) {
  const initial=await runtimeReadOwned(env);
  try { await runtimeClose(env); } catch { /* No ARM marker is manufactured. */ }
  const final=decodeRuntimeRecord(await runtimeBytes(join(env.RUNNER_TEMP,"p6-driver-runtime-final.json"),4096));
  for(const key of Object.keys(initial))if(!["use","outcome","failure"].includes(key))runtimeNeed(JSON.stringify(initial[key])===JSON.stringify(final[key]),"IDENTITY");
  runtimeNeed(final.outcome==="REFUSED"&&final.failure==="IDENTITY"&&final.use.archive===true&&final.use.supervisor===true&&final.use.worker==="UNKNOWN","IDENTITY");
  return "ARCHIVE_SUPERVISOR_BOUND_WORKER_NOT_ESTABLISHED";
}
export function startupChainQualified(startup,lifecycle,restored,removed,runtimeUse) {
  return startup?.completion==="BUILD_EXIT_ZERO"&&lifecycle.runnerExit===0&&lifecycle.launches===1
    &&lifecycle.keyOutcome==="deleted-confirmed"&&lifecycle.keyDeleted===true&&lifecycle.dbClosed===true
    &&lifecycle.custodyRetained===false&&lifecycle.nativeExit===0&&lifecycle.failureCount===0&&lifecycle.nativeScope==="SETTLED"
    &&restored===true&&removed===true&&runtimeUse==="ARCHIVE_SUPERVISOR_BOUND_WORKER_NOT_ESTABLISHED";
}
async function runStartup(env,runtime) {
  acceptHosted(env);startupMode(env);
  if(Object.hasOwn(env,"PLAYWRIGHT_BROWSERS_PATH")||Object.hasOwn(env,"P6_COLL_OUTPUT_SCOPE"))negate();
  const {receipt}=await readStage(env);
  if(!exactStageContainer(inspectSingle(["inspect",receipt.id]),{id:receipt.id,imageRef:receipt.imageRef,imageId:receipt.imageId,runOwner:receipt.runOwner}))negate();
  const ownScope=scopePath(env),binding=operationBinding(env),cwd=process.cwd();
  if(!equalBinding(await readFixedObject(join(ownScope,"stack-intent.json"),4096),binding))negate();
  const folder=await mkdtemp(join(env.RUNNER_TEMP,"p6-auth-private-"));await matchScope(env,folder);
  const component=await startupModule(env);
  let startup=startupUnavailable(),startupRead="NOT_SETTLED",restored=false,removed=false,launches=0,outcome="UNKNOWN",settledOuter=false,typescriptHeader=p6TypeScriptHeader.fallback();
  let lifecycle=projectRuntime(undefined,undefined,0,"UNKNOWN"),runtimeUse="UNVERIFIED";
  try {
    const load=await optionalLoadLaunch(env,cwd,folder);
    const config=configSource(cwd,folder,runtime.node.path,load);
    await writeFile(join(folder,"p6.config.ts"),config,{flag:"wx",mode:0o600});
    await writeFile(join(folder,"startup-entry.mjs"),STARTUP_ENTRY,{flag:"wx",mode:0o600});
    await writeFile(join(folder,"startup-input.json"),JSON.stringify({binding,optionalLoad:load??null,configSHA256:sha(Buffer.from(config)),entrySHA256:sha(Buffer.from(STARTUP_ENTRY))}),{flag:"wx",mode:0o600});
    const script=join(folder,"supervisor.py"),supervision=join(folder,"supervision.json");
    await writeFile(script,runtimeSupervisorSource(env),{flag:"wx",mode:0o600});
    const childEnv={...env,P6_COLL_OUTPUT_SCOPE:folder,P6_RESPONSE_ORDER_ENABLED:"1",P6_ORDER_DIRECTORY:folder};
    const {runCalendarFeedRuntime,launchOwned,BROWSER_ARGS}=await import("../ci/with-calendar-feed-runtime.mjs");
    const result=await runCalendarFeedRuntime({mode:"browser",env:childEnv,cwd},{
      launch(command,args,currentEnv,observe){
        assert.equal(launches,0);assert.equal(command,"pnpm");assert.deepEqual(args,BROWSER_ARGS);
        exclusiveReceipt(join(ownScope,"probe-native-intent.json"),binding);launches=1;
        const handle=launchOwned(runtime.python.path,["-c",RUNTIME_PYTHON_ENTRY,"supervisor",runtimePath(env),script],currentEnv,cwd,observe);
        return bindOwnedScope(handle,()=>readFixedObject(supervision,4096),value=>{outcome=value;},()=>{
          exclusiveReceipt(join(ownScope,"probe-disposal.json"),{...binding,scope:outcome,outerSettled:true});settledOuter=true;
        });
      },
    });
    lifecycle=projectRuntime(result.receipt,result.exitCode,launches,outcome);
    if(settledOuter){let raw;try{raw=await readBounded(join(folder,"p6-startup-phases-closed.json"),2048);startup=component.decodeStartup(raw);startupRead="OBSERVED";}
      catch(error){startupRead=error?.code==="ENOENT"?"ABSENT":"REFUSED";}finally{raw?.fill(0);}
      let headerRaw;try{headerRaw=await readBounded(join(folder,"p6-typescript-header-closed.json"),1024);typescriptHeader=p6TypeScriptHeader.decode(headerRaw,env);}catch{typescriptHeader=p6TypeScriptHeader.fallback();}finally{headerRaw?.fill(0);}}
  } catch { lifecycle=projectRuntime(undefined,undefined,launches>0?1:0,outcome); }
  finally {
    if(launches===0||settledOuter){
      try{restored=p6ResponseOverlay.restore({...env,P6_RESPONSE_ORDER_ENABLED:"1",P6_ORDER_DIRECTORY:folder});}catch{}
      try{if(restored){await rm(folder,{recursive:true,force:false});removed=true;}}catch{}
    }
  }
  try{runtimeUse=await closeStartupRuntime(env);}catch{}
  const qualified=startupRead==="OBSERVED"&&startupChainQualified(startup,lifecycle,restored,removed,runtimeUse);
  const outer={schema:2,kind:"P6_BUILD_ONLY_OUTER",head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,startupRead,startup,
    lifecycle,restored,ephemeralRemoved:removed,runtimeUse,buildOnlyQualified:qualified,requiredExternalStop:"NOT_OBSERVED_AT_PRODUCER",caseExecution:"NOT_RUN",acceptance:0,typescriptHeader};
  const bytes=Buffer.from(JSON.stringify(outer));runtimeNeed(bytes.length<=8192,"RECEIPT");
  await writeFile(join(env.RUNNER_TEMP,"p6-request-local-order-closed.json"),bytes,{flag:"wx",mode:0o600});bytes.fill(0);
  const functional=encodeClosed(unavailable(),lifecycle,removed);
  await writeFile(join(env.RUNNER_TEMP,WITNESS),functional,{flag:"wx",mode:0o600});functional.fill(0);
  if(!qualified)process.exitCode=1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  const noExtras = process.argv.length <= 3;
  const task = noExtras && action === "--media-notice" ? Promise.resolve().then(() => emitP6MediaNotice(process.env))
    : noExtras ? dispatchP6Action(action, process.env) : Promise.reject(Error("P6_ARGUMENT_REFUSED"));
  task.catch(() => { console.error("p6-auth-readiness-control-unavailable"); process.exitCode = 1; });
}
