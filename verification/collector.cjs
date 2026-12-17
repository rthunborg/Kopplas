'use strict';
// Private synthetic fixture only. No app, persistent profile, server or report file.
const { classifyNavigation } = require('./navigation.cjs');
const crypto = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');
const write = x => console.log(JSON.stringify(x));
const now = () => performance.now(), uuid = () => crypto.randomUUID();
const latch = () => { let done; const promise = new Promise(r => { done = r; }); return { promise, done }; };
const fail = key => { const e = new Error(); e.key = key; throw e; };
const check = (ok, key) => { if (!ok) fail(key); };
async function until(p, end, why) {
    let timer;
    try {
        const ms = end - now();
        if (ms <= 0) p.catch(() => {});
        check(ms > 0, why);
        const v = await Promise.race([p, new Promise((_, reject) => { timer = setTimeout(() => reject({ key: why }), Math.ceil(ms)); })]);
        check(now() < end, why);
        return v;
    }
    finally {
        clearTimeout(timer);
    }
}
const URL0 = 'https://crm.invalid/customers', first = '<!doctype html><main><p data-testid="customers-failed">Unavailable</p><a id="retry" href="/customers">Retry</a></main>';
const second = '<!doctype html><table><tbody data-testid="customers-table-body"><tr><td><a href="/customers/1">One</a></td></tr></tbody></table>';
const html = body => ({ status: 200, body, contentType: 'text/html; charset=utf-8', headers: { 'cache-control': 'no-store' } });
// Keep the initial observer alive for the entire epoch, including retirement.
function init() {
    if (window.top !== window || location.hostname !== 'crm.invalid')
        return;
    const id = crypto.randomUUID(), tag = 'customers-table-body', sel = '[data-testid="customers-table-body"]';
    let seq = 0, seen = false, retired = false;
    function read(records) {
        const hit = n => n.nodeType === 1 && (n.matches(sel) || !!n.querySelector(sel));
        seen ||= !!document.querySelector(sel) || records.some(r => r.oldValue === tag || [...r.addedNodes, ...r.removedNodes].some(hit));
    }
    function emit(kind) { return window.__wire({ id, seq: ++seq, kind, seen, present: !!document.querySelector(sel) }); }
    let last = false;
    const mo = new MutationObserver(records => { const before = seen; read(records); const present = !!document.querySelector(sel); if (!retired && (before !== seen || last !== present))
        void emit('delta'); last = present; });
    mo.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-testid'], attributeOldValue: true, childList: true });
    window.__live = { id, sample() { read(mo.takeRecords()); return emit('sample'); }, stop() { mo.disconnect(); window.removeEventListener('pagehide', bye); } };
    function bye() { read(mo.takeRecords()); retired = true; mo.disconnect(); void emit('retire'); }
    window.addEventListener('pagehide', bye, { once: true });
    void emit('born');
}
// The observer and its queue belong to the popup. Nodes belong to the opener.
function install(id) {
    const target = window.opener, doc = target?.document;
    if (!target || target.__live?.id !== id || !doc.querySelector('#retry'))
        return false;
    const tag = 'customers-table-body', sel = '[data-testid="customers-table-body"]';
    let serial = 0, seen = false, retired = false, changes = 0, stopped = false;
    const tick = () => { retired = true; inspect(mo.takeRecords()); };
    const hit = n => n.nodeType === 1 && (n.matches(sel) || !!n.querySelector(sel));
    function inspect(records) {
        changes += records.length;
        seen ||= !!doc.querySelector(sel) || records.some(r => r.oldValue === tag || [...r.addedNodes, ...r.removedNodes].some(hit));
    }
    const mo = new MutationObserver(inspect);
    mo.observe(doc, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-testid'], attributeOldValue: true });
    target.addEventListener('pagehide', tick, { once: true });
    window.__mirror = {
        sample(q) {
            const live = () => !stopped && !retired && !target.closed && window.opener === target && target.document === doc && doc.defaultView === target && target.__live?.id === id;
            const before = live();
            inspect(mo.takeRecords());
            return { id, n: q.n, phase: q.phase, serial: ++serial, seen, changes, live: before && live(), empty: !doc.querySelector(sel) };
        },
        final() { inspect(mo.takeRecords()); return { retired, seen, changed: target.document !== doc }; },
        stop() { stopped = true; mo.disconnect(); if (!retired && target.document === doc)
            target.removeEventListener('pagehide', tick); }
    };
    return true;
}

const origin = new URL(URL0).origin;
const NEW = 'Page.frameNavigated', WITHIN = 'Page.navigatedWithinDocument';
const cases = {
    ordinary: 'single-document',
    history: 'single-document-with-unchanged-history',
    replacement: 'refused',
    changed: 'refused',
    incomplete: 'refused',
};

async function trial(ctx, scenario) {
    const events = [], docs = [], subscriptions = [], requests = new Map(), commits = [], histories = [];
    const armed = latch(), terminal = latch(), transition = latch(), pw = [], challenges = new Set();
    let page, frame, popup, session, initHandle, binding, held, selected, sent, selectedTerminal;
    let clicked = false, delivered = false, released = false, fenced = false, earlyTable = false;
    let requestFailed = false, invalid = false, gap = false, stopped = false, clean = true;
    let serial = 0, sequence = 0, ambiguityMask = 0, firstAmbiguity, deadline;
    let stage = 'setup', verdict = 'unclassified', witnessed = false, intervalClosed = false;
    let detached = false, contextClosed = false, sealed = false, initialServed = false, prefixVerified = false;
    let secondRequest, secondTerminal, successorMatches = false, loaderMatches = false;
    const mode = scenario === 'history' || scenario === 'changed';
    const changed = origin + '/customers?changed=1';
    const listener = (emitter, name, fn) => {
        const wrapped = value => {
            try { fn(value); } catch { invalid = true; }
        };
        emitter.on(name, wrapped);
        subscriptions.push({ emitter, name, wrapped });
    };
    function record(kind, fields = {}, stamped = true) {
        if (sealed || events.length >= 24) { invalid = true; return; }
        if (stamped) ++sequence;
        const event = { kind, order: events.length + 1, ...fields };
        events.push(event);
        return event;
    }
    function ambiguity(cause, bit) {
        firstAmbiguity ??= { cause, sequence };
        ambiguityMask |= bit;
    }
    function wire(from, m) {
        if (from.page !== page || from.frame !== frame || sealed) { invalid = true; return false; }
        if (m.kind === 'born') {
            if (docs.length >= 3 || docs.some(d => d.id === m.id) ||
                (docs.length && (!docs.at(-1).retired || !fenced))) gap = true;
            docs.push({ id: m.id, seq: 0, retired: false, table: false });
            // Initial is recorded with its independent snapshot before any click.
            if (docs.length > 1) record('successor', { document: m.id });
        }
        const doc = docs.at(-1);
        if (!doc || doc.id !== m.id || doc.retired || ++doc.seq !== m.seq) { gap = true; return false; }
        doc.present = m.present;
        if ((m.present || m.seen) && !doc.table) {
            doc.table = true;
            if (docs.length === 1 || !fenced) earlyTable = true;
            record('firstTable', { document: m.id });
        }
        if (m.kind === 'retire') {
            doc.retired = true;
            if (!fenced) gap = true;
            record('retire', { document: m.id });
        }
        return true;
    }
    function requested(req) {
        if (!clicked || requests.size >= 2 || req.frame() !== frame || req.url() !== URL0 ||
            req.method() !== 'GET' || !req.isNavigationRequest() || req.resourceType() !== 'document' ||
            req.redirectedFrom()) { invalid = true; return; }
        const key = uuid();
        requests.set(req, key);
        if (!selected) selected = req;
        else {
            ambiguity('additionalNavigation', 2);
            secondRequest = req;
            if (scenario !== 'replacement' || stage !== 'exercise') invalid = true;
        }
        record('request', { key, main: req.frame() === frame, url: req.url(), method: req.method(),
            navigation: req.isNavigationRequest(), resourceType: req.resourceType(), redirected: !!req.redirectedFrom() },
            req === selected);
    }
    function ended(req) {
        if (!requests.has(req) || (req === selected ? selectedTerminal : secondTerminal)) {
            invalid = true;
            return;
        }
        // Keep the actual requestfinished position. Add completion facts later
        // only after checking the matching response and its finished() result.
        const evidence = record('terminal', { key: requests.get(req), afterRelease: released }, req === selected);
        if (req === selected) { selectedTerminal = evidence; terminal.done(); }
        else secondTerminal = evidence;
    }
    async function confirm(req, evidence, bound) {
        check(req && evidence && evidence.afterRelease, 'terminal');
        const res = await until(req.response(), bound, 'response');
        check(res && res.request() === req, 'response');
        evidence.ok = res.ok();
        evidence.finished = await until(res.finished(), bound, 'response') === null;
        return evidence.ok && evidence.finished;
    }
    async function route(r) {
        const req = r.request();
        if (req.url() === URL0 && req.method() === 'GET' && req.frame() === frame &&
            req.isNavigationRequest() && req.resourceType() === 'document' && !req.redirectedFrom()) {
            if (!initialServed && !clicked) {
                initialServed = true;
                return r.fulfill(html(first));
            }
            if (clicked && req === selected && !held) {
                held = r;
                record('held');
                armed.done();
                return;
            }
            if (scenario === 'replacement' && stage === 'exercise' && req === secondRequest && delivered)
                return r.fulfill(html(second));
        }
        invalid = true;
        return r.abort('blockedbyclient');
    }
    function pinned() {
        check(!invalid && !gap && !earlyTable && !requestFailed && docs.length === 1 &&
            !docs[0].retired && !pw.length && !commits.length && !histories.length &&
            page.mainFrame() === frame && !popup.isClosed() && now() < deadline, 'initial');
    }
    async function challenge(phase) {
        pinned();
        if (phase !== 'overlap') check(held && held.request() === selected &&
            requests.size === 1 && (phase === 'after' ? released : !selectedTerminal && !delivered), 'held');
        const q = { phase, n: uuid() };
        const a = await until(popup.evaluate(arg => window.__mirror.sample(arg), q), deadline, 'deadline');
        check(a.live && a.id === docs[0].id && a.serial === serial + 1 && !a.seen && a.empty &&
            a.n === q.n && a.phase === phase && !challenges.has(a.n), 'challenge');
        challenges.add(a.n);
        serial = a.serial;
        pinned();
        return a.id;
    }
    async function root() {
        const { frameTree } = await session.send('Page.getFrameTree');
        check(!frameTree.childFrames?.length && !frameTree.frame.parentId, 'frame');
        return frameTree.frame;
    }
    async function documentSample() {
        const sample = await page.evaluate(async () => ({
            observed: await window.__live.sample(), id: window.__live.id,
            count: document.querySelectorAll('[data-testid="customers-table-body"] a').length,
            failed: !!document.querySelector('[data-testid="customers-failed"]'),
        }));
        check(sample.observed && sample.id === docs.at(-1)?.id && !docs.at(-1)?.retired, 'sample');
        return sample;
    }
    async function shutdown(action) {
        try { await until(Promise.resolve().then(action), now() + 4000, 'cleanup'); }
        catch { clean = false; }
    }
    try {
        await ctx.route('**/*', r => route(r).catch(async () => {
            invalid = true;
            await r.abort('blockedbyclient').catch(() => { clean = false; });
        }));
        await ctx.routeWebSocket('**/*', async socket => {
            invalid = true;
            await socket.close().catch(() => { clean = false; });
        });
        page = await ctx.newPage();
        frame = page.mainFrame();
        page.setDefaultTimeout(4000);
        binding = await page.exposeBinding('__wire', (from, m) => {
            try { return wire(from, m); } catch { invalid = true; return false; }
        });
        initHandle = await page.addInitScript(init);
        await page.goto(URL0, { waitUntil: 'load', timeout: 4500 });
        const start = await documentSample();
        check(start.failed && !start.count && initialServed && docs.length === 1, 'baseline');
        [popup] = await Promise.all([
            page.waitForEvent('popup', { timeout: 4000 }),
            page.evaluate(() => { window.open('about:blank', '_blank'); })
        ]);
        check(await popup.opener() === page && popup.url() === 'about:blank', 'popup');
        session = await ctx.newCDPSession(page);
        listener(session, 'close', () => { if (!stopped) invalid = true; });
        listener(page, 'crash', () => { invalid = true; });
        listener(page, 'pageerror', () => { invalid = true; });
        listener(popup, 'pageerror', () => { invalid = true; });
        listener(ctx, 'page', () => { invalid = true; });
        listener(page, 'request', requested);
        listener(page, 'requestfinished', ended);
        listener(page, 'requestfailed', () => { requestFailed = true; });
        listener(page, 'framenavigated', f => {
            if (!clicked || f !== frame || !fenced || !released || pw.length >= 2) invalid = true;
            if (pw.length) ambiguity('repeatedCommit', 16);
            pw.push(record('framenavigated', { main: f === frame, url: f.url() }, !pw.length));
            transition.done();
        });
        for (const name of ['Page.frameDetached', 'Page.frameAttached', 'Page.documentOpened'])
            listener(session, name, () => { invalid = true; });
        listener(session, NEW, params => {
            if (!clicked || !fenced || commits.length >= 2) invalid = true;
            commits.push(record(NEW, { params }, false));
        });
        listener(session, WITHIN, params => {
            if (!clicked || !fenced || histories.length) invalid = true;
            histories.push(record(WITHIN, { params }, false));
        });
        await session.send('Page.enable');
        const baseline = await root();
        record('initial', { frame: baseline, document: start.id });
        stage = 'overlap';
        deadline = now() + 15000;
        check(await until(popup.evaluate(install, start.id), deadline, 'deadline'), 'mirror');
        await challenge('overlap');
        check((await until(documentSample(), deadline, 'deadline')).id === start.id, 'overlap');
        pinned();
        stage = 'held';
        record('click');
        clicked = true;
        await until(Promise.all([page.locator('#retry').click({ noWaitAfter: true, timeout: 4000 }),
            armed.promise]), deadline, 'hold');
        record('signal');
        record('sample', { document: await challenge('held') });
        pinned();
        check(!selectedTerminal && !delivered && held.request() === selected, 'held');
        stage = 'fence';
        // Never delay delivery to let the observer win a race.
        record('release');
        delivered = true;
        released = now() < deadline;
        sent = held.fulfill(html(second));
        sent.catch(() => { invalid = true; });
        record('fence', { document: await challenge('after') });
        pinned();
        fenced = released && now() < deadline;
        check(fenced, 'deadline');
        stage = 'terminal';
        const bound = now() + 4500;
        await until(Promise.all([sent, terminal.promise]), bound, 'terminal');
        const retryConfirmed = await confirm(selected, selectedTerminal, bound);
        check(retryConfirmed, 'terminal');
        await until(transition.promise, bound, 'commit');
        await until(page.waitForLoadState('load'), bound, 'loaded');
        const successor = await until(documentSample(), bound, 'successor');
        const mirror = await until(popup.evaluate(() => window.__mirror.final()), bound, 'mirror');
        const snapshot = await until(root(), bound, 'successor');
        check(!invalid && !gap && !earlyTable && !requestFailed && docs.length === 2 &&
            docs[0].retired && mirror.retired && mirror.changed && !mirror.seen &&
            successor.count === 1 && !successor.failed && successor.id !== start.id &&
            docs[1].present && pw.length === 1 && commits.length === 1 && !histories.length &&
            !ambiguityMask && sequence === 13 && requests.size === 1, 'prefix');
        // Validate the received order even for controls that will later refuse.
        const kinds = events.filter(e => e.kind !== 'terminal').map(e => e.kind);
        const firstPair = kinds[9] === NEW ? [NEW, 'framenavigated'] : ['framenavigated', NEW];
        const prefix = ['initial','click','request','held','signal','sample','release','fence','retire',
            ...firstPair,'successor','firstTable'];
        check(prefix.length === kinds.length && prefix.every((kind, i) => kind === kinds[i]), 'prefix-order');
        const normalRoot = f => f.id === baseline.id && !f.parentId && f.loaderId &&
            f.url === URL0 && !f.urlFragment && !f.unreachableUrl && f.securityOrigin === origin;
        const commit = commits[0].params;
        check(normalRoot(baseline) && normalRoot(snapshot) && normalRoot(commit.frame) &&
            commit.type === 'Navigation' && snapshot.loaderId === commit.frame.loaderId &&
            baseline.loaderId !== snapshot.loaderId && pw[0].url === URL0, 'loader');
        prefixVerified = true;
        stage = 'exercise';
        if (mode) {
            await page.evaluate(change => {
                history.replaceState(null, '', change ? '/customers?changed=1' : location.href);
            }, scenario === 'changed');
        } else if (scenario === 'replacement') {
            const response = await page.reload({ waitUntil: 'load', timeout: 4500 });
            check(response && response.request() === secondRequest &&
                await confirm(secondRequest, secondTerminal, now() + 4500), 'replacement');
        }
        stage = 'snapshot';
        const finalDoc = await documentSample();
        const finalMirror = await popup.evaluate(() => window.__mirror.final());
        // Negative case intentionally lacks the independent final loader
        // snapshot. Do not copy the intermediate observation into this slot.
        const finalRoot = scenario === 'incomplete' ? undefined : await root();
        if (finalRoot) record('final', {
            frame: finalRoot, document: finalDoc.id,
            live: finalDoc.observed && !docs.at(-1).retired, present: docs.at(-1).present,
        }, false);
        sealed = true;
        check(!invalid && !gap && !earlyTable && !requestFailed && finalDoc.count === 1 &&
            !finalDoc.failed && finalMirror.retired && !finalMirror.seen && finalMirror.changed, 'interval');
        successorMatches = finalDoc.id === successor.id;
        loaderMatches = !!finalRoot && finalRoot.loaderId === snapshot.loaderId;
        if (mode) {
            const destination = scenario === 'history' ? URL0 : changed;
            const within = histories[0]?.params;
            witnessed = pw.length === 2 && pw[1].url === destination && histories.length === 1 &&
                within.frameId === baseline.id && within.url === destination && within.navigationType === 'historyApi' &&
                finalRoot.id === baseline.id && finalRoot.url === destination && !finalRoot.urlFragment &&
                !finalRoot.unreachableUrl && finalRoot.securityOrigin === origin && requests.size === 1 &&
                commits.length === 1 && docs.length === 2 && successorMatches && loaderMatches &&
                pw[1].order > selectedTerminal.order && histories[0].order > selectedTerminal.order &&
                ambiguityMask === 16 && firstAmbiguity.sequence === 13;
        } else if (scenario === 'replacement') {
            witnessed = docs.length === 3 && docs[1].retired && requests.size === 2 && pw.length === 2 &&
                !histories.length && commits.length === 2 && commits[1].params.type === 'Navigation' &&
                normalRoot(commits[1].params.frame) && normalRoot(finalRoot) && pw[1].url === URL0 &&
                finalRoot.loaderId === commits[1].params.frame.loaderId &&
                finalRoot.loaderId !== baseline.loaderId && !loaderMatches && !successorMatches;
        } else {
            witnessed = docs.length === 2 && requests.size === 1 && pw.length === 1 &&
                commits.length === 1 && !histories.length && successorMatches &&
                (scenario === 'incomplete' ? !finalRoot : loaderMatches && normalRoot(finalRoot));
        }
        intervalClosed = true;
        verdict = classifyNavigation({ origin, events, controls: {
            complete: !!finalRoot && intervalClosed && !invalid, gap, earlyTable, requestFailed,
            popupSerial: serial, withinDeadline: fenced, released, retryConfirmed,
            ambiguous: ambiguityMask !== 0, ambiguityMask, firstAmbiguity,
        } });
        stage = 'classified';
    } catch {
        // Never expose arbitrary errors, protocol payloads or fixture values.
        invalid = true;
    } finally {
        if (held && !delivered) await shutdown(() => held.fulfill(html(second)));
        if (sent) await shutdown(() => sent);
        for (const { emitter, name, wrapped } of subscriptions) {
            try {
                emitter.off(name, wrapped);
                if (emitter.listeners(name).includes(wrapped)) clean = false;
            } catch { clean = false; }
        }
        stopped = true;
        if (session) await shutdown(async () => { await session.detach(); detached = true; });
        if (popup && !popup.isClosed()) {
            await shutdown(() => popup.evaluate(() => window.__mirror?.stop()));
            await shutdown(() => popup.close());
        } else clean = false;
        if (page && !page.isClosed()) {
            await shutdown(() => page.evaluate(() => window.__live?.stop()));
            if (initHandle) await shutdown(() => initHandle.dispose());
            if (binding) await shutdown(() => binding.dispose());
            await shutdown(() => page.close());
        } else clean = false;
        await shutdown(async () => { await ctx.close(); contextClosed = true; });
        clean = clean && detached && contextClosed && page?.isClosed() && popup?.isClosed();
    }
    const ok = !!(clean && intervalClosed && !invalid && witnessed && verdict === cases[scenario]);
    write({ scenario, stage, verdict, ok, clean: !!clean, detached, contextClosed, witnessed, prefixVerified,
        invalid, gap, earlyTable, requestFailed, released, fenced,
        popupChecks: serial, documents: docs.length, requests: requests.size, pw: pw.length,
        newDocuments: commits.length, withinDocument: histories.length, loaderMatches, successorMatches });
    return { ok, clean };
}

async function qualify() {
    const { realpathSync } = require('node:fs');
    const candidate = createRequire(path.resolve('candidate/package.json'));
    const base = realpathSync(path.resolve('candidate/node_modules')) + path.sep;
    const pkg = candidate.resolve('@playwright/test/package.json');
    const pw = createRequire(pkg).resolve('playwright/package.json');
    const core = createRequire(pw).resolve('playwright-core/package.json');
    check(process.versions.node.split('.')[0] === '22' &&
        [pkg,pw,core].every(file => realpathSync(file).startsWith(base) && require(file).version === '1.61.1'),
        'pin');
    const shell = require(path.join(path.dirname(core), 'browsers.json')).browsers
        .find(b => b.name === 'chromium-headless-shell');
    check(shell?.revision === '1228' && shell.browserVersion === '149.0.7827.55', 'pin');
    const { chromium } = candidate('@playwright/test');
    check(!process.env.PLAYWRIGHT_WS_ENDPOINT && !process.env.PW_TEST_CONNECT_WS_ENDPOINT &&
        !process.env.PWDEBUG && !process.env.DEBUG, 'local-only');
    const browser = await chromium.launch({
        headless: true, timeout: 30000,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8' },
        args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server']
    });
    let expired = false, passed = 0, executed = 0, disconnected = false;
    const watchdog = setTimeout(() => {
        expired = true;
        void browser.close().catch(() => { process.exitCode = 1; });
    }, 90000);
    try {
        check(browser.version() === shell.browserVersion, 'version');
        for (const scenario of Object.keys(cases)) {
            const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
            const result = await trial(ctx, scenario);
            ++executed;
            if (result.ok) ++passed;
            check(!browser.contexts().length, 'context');
            if (!result.clean || expired || !browser.isConnected()) break;
        }
    } finally {
        clearTimeout(watchdog);
        try {
            await browser.close();
            disconnected = !browser.isConnected();
        } finally {
            write({ planned: 5, executed, passed, skipped: 5 - executed, expired, disconnected });
        }
    }
    check(!expired && disconnected && passed === 5, 'qualification');
}

qualify().catch(() => {
    write({ result: 'refused' });
    process.exitCode = 1;
});
