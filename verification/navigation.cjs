'use strict';

// Offline classification only for CRM 901ca6fb. The caller must independently
// establish the approved origin, the complete observation interval and the
// existing retry, render, privacy, durability, audit and cleanup assertions.
// No browser subscriptions, timers or additional ledger stamps. "order" is
// the position in this synthetic transcript, separate from the test ledger.
// CDP params follow Playwright 1.61.1 protocol.d.ts. Playwright's frame
// identity is supplied as the result of comparing the actual Frame objects.
const REFUSED = 'refused';
const NORMAL = 'single-document';
const HISTORY = 'single-document-with-unchanged-history';

function token(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !/\s/.test(value);
}

function classifyNavigation(input) {
  try {
    const { origin, events, controls } = input;
    if (typeof origin !== 'string' || !/^https?:\/\//.test(origin) || new URL(origin).origin !== origin) return REFUSED;
    const url = origin + '/customers';
    if (!Array.isArray(events) || ![15, 17].includes(events.length)) return REFUSED;
    if (controls.complete !== true || controls.gap !== false || controls.earlyTable !== false ||
        controls.requestFailed !== false || controls.popupSerial !== 3 || controls.withinDeadline !== true ||
        controls.released !== true || controls.retryConfirmed !== true) return REFUSED;

    // One terminal may arrive anywhere after publication. Its order relative
    // to the first table is deliberately unconstrained for an ordinary reload.
    const stream = [];
    let terminal;
    for (let i = 0; i < events.length; ++i) {
      const event = events[i];
      if (event.order !== i + 1) return REFUSED;
      if (event.kind === 'terminal') {
        if (terminal) return REFUSED;
        terminal = event;
      } else {
        stream.push(event);
      }
    }
    const take = kind => {
      const event = stream.shift();
      if (event?.kind !== kind) throw new Error(REFUSED);
      return event;
    };
    const initial = take('initial');
    const frameId = initial.frame.id;
    const validRoot = frame => frame.id === frameId && frame.parentId === undefined &&
      token(frame.loaderId) && frame.url === url && frame.securityOrigin === origin &&
      (frame.urlFragment === undefined || frame.urlFragment === '') &&
      (frame.unreachableUrl === undefined || frame.unreachableUrl === '');
    if (!token(frameId) || !validRoot(initial.frame) || !token(initial.document)) return REFUSED;
    take('click');
    const request = take('request');
    if (!token(request.key) || request.main !== true || request.method !== 'GET' ||
        request.navigation !== true || request.resourceType !== 'document' ||
        request.redirected !== false || request.url !== url) return REFUSED;
    take('held');
    take('signal');
    if (take('sample').document !== initial.document) return REFUSED;
    const release = take('release');
    if (!terminal || terminal.order <= release.order || terminal.key !== request.key ||
        terminal.ok !== true || terminal.finished !== true || terminal.afterRelease !== true) return REFUSED;
    if (take('fence').document !== initial.document || take('retire').document !== initial.document) return REFUSED;

    // Pair exactly one CDP event to one PW event between the same boundaries.
    // The two independent event channels need not deliver in the same order.
    function pair(method) {
      const pwFirst = stream[0]?.kind === 'framenavigated';
      const first = take(pwFirst ? 'framenavigated' : method);
      const second = take(pwFirst ? method : 'framenavigated');
      const pw = pwFirst ? first : second;
      if (pw.main !== true || pw.url !== url) throw new Error(REFUSED);
      return (pwFirst ? second : first).params;
    }
    const committed = pair('Page.frameNavigated');
    if (committed.type !== 'Navigation' || !validRoot(committed.frame) ||
        committed.frame.loaderId === initial.frame.loaderId) return REFUSED;
    const successor = take('successor');
    if (!token(successor.document) || successor.document === initial.document ||
        take('firstTable').document !== successor.document) return REFUSED;

    const history = events.length === 17;
    if (history) {
      // Only the observed post-terminal ambiguity shape can be reclassified.
      // Ledger position 13 is the last original stamp. No CDP event stamps it.
      if (controls.ambiguityMask !== 16 || controls.ambiguous !== true ||
          controls.firstAmbiguity?.cause !== 'repeatedCommit' || controls.firstAmbiguity.sequence !== 13 ||
          stream[0].order <= terminal.order) return REFUSED;
      const within = pair('Page.navigatedWithinDocument');
      if (within.frameId !== frameId || within.navigationType !== 'historyApi' || within.url !== url) return REFUSED;
    } else if (controls.ambiguityMask !== 0 || controls.ambiguous !== false || controls.firstAmbiguity !== undefined) {
      return REFUSED;
    }

    // Within-document payloads have no loader ID. Independently compare
    // the final main-frame snapshot and the final live document sample.
    const final = take('final');
    if (stream.length || final.order <= terminal.order || !validRoot(final.frame) ||
        final.frame.loaderId !== committed.frame.loaderId || final.document !== successor.document ||
        final.live !== true || final.present !== true) return REFUSED;
    return history ? HISTORY : NORMAL;
  } catch {
    return REFUSED;
  }
}

module.exports = { classifyNavigation };
