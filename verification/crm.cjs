'use strict';
// Disposable Linux qualification of the CRM #127 observer, bc0994c4.
// Never load app code, Playwright config, environment files or storage state.
// The two documents are synthetic. Each trial owns a fresh in-memory context.
const crypto = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');
const write = x => console.log(JSON.stringify(x));
const now = () => performance.now(), uuid = () => crypto.randomUUID(), wait = ms => new Promise(r => setTimeout(r, ms));
const latch = () => { let done; const promise = new Promise(r => { done = r; }); return { promise, done }; };
const fail = key => { const e = new Error(); e.key = key; throw e; };
const check = (ok, key) => { if (!ok)
    fail(key); };
async function until(p, end, why) {
    let timer;
    try {
        const ms = end - now();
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
        inject(type) {
            const node = doc.createElement('section'), child = doc.createElement('div');
            node.append(child);
            if (type === 'insert') {
                child.setAttribute('data-testid', tag);
                doc.body.append(node);
                node.remove();
            }
            else {
                doc.body.append(node);
                child.setAttribute('data-testid', tag);
                child.setAttribute('data-testid', 'neutral');
            }
        },
        // Negative controls only. One finite 600 ms scheduling stall across the deadline.
        stall(actor, ms, nonce) {
            const who = actor === 'opener' ? target : window;
            const clock = who.performance;
            const ticket = window.__ticket = { actor, nonce, id, start: null, end: null };
            const reference = clock.now();
            who.setTimeout(() => {
                ticket.start = clock.now();
                while (clock.now() < ticket.start + 600) { }
                ticket.end = clock.now();
            }, ms);
            return reference;
        },
        final() { inspect(mo.takeRecords()); return { retired, seen, changed: target.document !== doc }; },
        stop() { stopped = true; mo.disconnect(); if (!retired && target.document === doc)
            target.removeEventListener('pagehide', tick); }
    };
    return true;
}
async function trial(ctx, kind, expected) {
    let phase = 'open', popup, selected, route2, clicked = false, finished = false, commits = 0, failed = false, deliberate = false, cleanupOnly = false, published = false, closed = false;
    let fault, reason, detail = '', deadline, began, s1 = false, s2 = false, prior = 0, marker, postTask, delivery, stallOutcome, expectedPopup, earlyTable = false, gap = false;
    const rows = [], log = [], seenNonces = new Set(), armed = latch(), terminal = latch(), transition = latch(), page = await ctx.newPage(), frame = page.mainFrame();
    const flag = key => { fault ??= key; };
    let invalidTraffic = false;
    let stallClock, probeIssued, probeReturned;
    const invalid = key => { invalidTraffic = true; flag(key); };
    const pinned = () => { check(!fault, fault); check(frame === page.mainFrame() && rows.length === 1 && !rows[0].retired && commits === 0, 'identity'); check((!finished || deliberate) && !failed, 'early-terminal'); };
    function acceptWire(from, m) {
        if (from.page !== page || from.frame !== frame) {
            flag('wrong-frame');
            return false;
        }
        if (m.kind === 'born') {
            if (rows.length && (!rows[0].retired || rows.length !== 1 || rows[0].id === m.id || !deliberate || !s2))
                flag('early-or-extra-birth');
            rows.push({ id: m.id, seq: 0, retired: false });
            log.push('born' + rows.length);
        }
        const r = rows.at(-1);
        if (!r || r.id !== m.id || r.retired || m.seq !== r.seq + 1) {
            gap = true;
            flag('serial');
            return false;
        }
        r.seq = m.seq;
        r.present = m.present;
        if (rows.length === 1 && (m.seen || m.present)) {
            earlyTable = true;
            flag('table');
        }
        if (m.kind === 'retire') {
            r.retired = true;
            log.push('retire');
            if (!s2 || !deliberate)
                flag('early-retire');
        }
        return true;
    }
    function eventReq(req) {
        if (!clicked)
            return;
        if (selected || req.url() !== URL0 || req.method() !== 'GET' || req.frame() !== frame || req.resourceType() !== 'document' || !req.isNavigationRequest() || req.redirectedFrom())
            return invalid('request');
        selected = req;
        log.push('request');
    }
    function end(req, ok) {
        if (req !== selected)
            return;
        if (finished || failed)
            invalid('duplicate-terminal');
        if (!deliberate)
            flag('early-terminal');
        finished = ok;
        failed = !ok;
        log.push(ok ? 'finished' : 'failed');
        if (failed)
            flag('failed-request');
        terminal.done();
    }
    const onEnd = req => end(req, true), onFail = req => end(req, false);
    function onCommit(f) {
        if (clicked && f === frame) {
            ++commits;
            log.push('commit');
            if (commits !== 1 || !s2 || !deliberate || f.url() !== URL0)
                flag('early-commit');
            transition.done();
        }
    }
    let initial = false;
    async function intercept(route) {
        const req = route.request();
        if (req.url() !== URL0 || req.method() !== 'GET' || req.frame() !== frame || !req.isNavigationRequest()) {
            invalid('route');
            return route.abort();
        }
        if (!initial && !clicked) {
            initial = true;
            return route.fulfill(html(first));
        }
        if (!clicked || req !== selected || route2) {
            invalid('ambiguous');
            return route.abort();
        }
        route2 = route;
        marker = { id: uuid(), owner: selected };
        log.push('held');
        armed.done();
    }
    const control = () => { check(selected && route2 && marker?.owner === selected && marker.id === token, 'marker'); };
    let token;
    // A nonce is minted individually, after the corresponding marker is published.
    const challenge = async (name, mutate) => {
        const q = { phase: name, n: uuid() };
        if (name === 'after')
            check(published && deliberate, 'post-not-fresh');
        if (stallClock && name === 'held') {
            probeIssued = now();
            check(probeIssued < deadline, 'late-probe');
        }
        let ack = await popup.evaluate(({ q, mutate }) => { if (mutate)
            window.__mirror.inject(mutate); return window.__mirror.sample(q); }, { q, mutate });
        if (stallClock && name === 'held')
            probeReturned = now();
        // Mutate only the returned signal in these four refusal controls.
        if (kind === 'stale' && name === 'after')
            ack.n = expectedPopup;
        if (kind === 'reordered' && name === 'held')
            ack.serial++;
        if (kind === 'duplicate' && name === 'held')
            ack.serial--;
        if (kind === 'lost' && name === 'held')
            ack = null;
        check(ack && ack.id === rows[0].id && ack.live, 'identity-or-lost');
        check(ack.serial === prior + 1 && ack.phase === name && ack.n === q.n && !seenNonces.has(ack.n), 'challenge');
        prior = ack.serial;
        seenNonces.add(ack.n);
        expectedPopup = ack.n;
        if (ack.seen) {
            detail = ack.empty && ack.changes >= 2 ? 'sticky-popup-and-empty' : 'sticky-popup';
            flag('table');
            fail('table');
        }
        pinned();
        check(now() < deadline, 'deadline');
        log.push(name);
    };
    function publish(mode) {
        control();
        check(!published, 'repeat-release');
        if (mode === 'normal') {
            pinned();
            check(s1 && !s2 && now() < deadline, 'release-deadline');
            deliberate = true;
        }
        else if (mode === 'cleanup')
            cleanupOnly = true;
        published = true;
        log.push(mode);
        delivery = kind === 'failed' ? route2.abort('failed') : route2.fulfill(html(second));
        delivery.catch(() => flag('delivery'));
    }
    let unclean = false, probe;
    try {
        page.setDefaultTimeout(4000);
        page.on('request', eventReq);
        page.on('requestfinished', onEnd);
        page.on('requestfailed', onFail);
        page.on('framenavigated', onCommit);
        await page.exposeBinding('__wire', acceptWire);
        await page.addInitScript(init);
        await ctx.route('**/*', intercept);
        phase = 'initial';
        await page.goto(URL0, { waitUntil: 'load', timeout: 4500 });
        check(await page.evaluate(() => window.__live.sample()), 'initial-wire');
        pinned();
        check(await page.locator('[data-testid="customers-failed"]').count() === 1 && await page.locator('[data-testid="customers-table-body"]').count() === 0, 'initial-state');
        phase = 'popup';
        const [helper] = await Promise.all([page.waitForEvent('popup', { timeout: 4000 }), page.evaluate(() => { window.open('about:blank', '_blank'); })]);
        popup = helper;
        check((await popup.opener()) === page && popup.url() === 'about:blank', 'popup');
        began = now();
        deadline = began + 15000;
        check(await popup.evaluate(install, rows[0].id), 'install');
        await challenge('overlap');
        check(await page.evaluate(() => window.__live.sample()), 'overlap');
        pinned();
        const stall = kind.startsWith('stall-');
        if (stall) {
            // Bracket one sample of the selected actor's monotonic clock with
            // the host's monotonic clock. Never assume a shared time origin.
            const actor = kind.slice(6), nonce = uuid(), before = now();
            const reference = await popup.evaluate(({ actor, ms, nonce }) => window.__mirror.stall(actor, ms, nonce),
                { actor, ms: Math.max(1, deadline - before - 350), nonce });
            stallClock = { actor, nonce, before, reference, after: now() };
        }
        phase = 'hold';
        clicked = true;
        log.push('click');
        const click = page.locator('#retry').click({ noWaitAfter: true, timeout: 4000 });
        await until(Promise.all([click, armed.promise]), deadline, 'missing-hold');
        token = marker.id;
        control();
        pinned();
        if (kind === 'cleanup') {
            publish('cleanup');
            await until(Promise.all([delivery, terminal.promise]), deadline, 'cleanup-timeout');
            check(deliberate, 'cleanup-only');
        }
        if (kind === 'early') {
            publish('premature');
            await until(transition.promise, deadline, 'early-missing');
        }
        if (stall)
            await wait(Math.max(0, deadline - now() - 175));
        phase = 'held-ack';
        probe = challenge('held');
        await until(probe, deadline, 'deadline');
        s1 = true;
        control();
        pinned();
        if (kind === 'insert' || kind === 'rename') {
            phase = 'transient';
            await until(challenge('mutation-check', kind), deadline, 'deadline');
            fail('mutation-undetected');
        }
        phase = 'release';
        // Dispatch delivery immediately. Do not wait for acknowledgement before delivery.
        publish('normal');
        if (kind === 'failed') {
            await until(Promise.all([delivery, terminal.promise]), deadline, 'missing-terminal');
            if (failed)
                fail('failed-request');
            fail('unexpected-success');
        }
        if (kind === 'between')
            await until(transition.promise, deadline, 'early-missing');
        phase = 'post-ack';
        postTask = challenge('after');
        await until(postTask, deadline, 'deadline');
        control();
        pinned();
        s2 = true;
        phase = 'terminal';
        const completion = now() + 4500;
        await until(Promise.all([delivery, terminal.promise]), completion, 'missing-terminal');
        if (failed)
            fail('failed-request');
        await until(transition.promise, completion, 'missing-commit');
        await page.waitForLoadState('load', { timeout: 4000 });
        const response = await until(selected.response(), completion, 'response');
        check(response?.request() === selected && response.ok() && await until(response.finished(), completion, 'incomplete') === null && finished && !failed, 'delivery');
        check(await page.evaluate(() => window.__live.sample()), 'final-wire');
        const finalMirror = await popup.evaluate(() => window.__mirror.final());
        check(finalMirror.changed && finalMirror.retired && !finalMirror.seen, 'popup-retirement');
        check(rows.length === 2 && rows[0].retired && rows[1].present && !rows[1].retired && commits === 1 && !earlyTable && !gap, 'successor');
        check(await page.locator('[data-testid="customers-failed"]').count() === 0 && await page.locator('[data-testid="customers-table-body"] a').count() === 1, 'final-state');
        control();
        check(deliberate && s1 && s2 && prior === 3 && !fault, fault || 'unconfirmed');
        reason = 'qualified';
        phase = 'done';
    }
    catch (e) {
        reason = e.key || 'exception';
        if (!e.key)
            detail = 'unexpected-' + phase;
    }
    finally {
        const cleanupDeadline = now() + 4000;
        const clean = async (p) => { try {
            return await until(p, cleanupDeadline, 'cleanup-wait');
        }
        catch {
            unclean = true;
        } };
        if (kind.startsWith('stall-') && popup) {
            const ticket = await clean(popup.evaluate(() => window.__ticket));
            const [settled] = probe ? (await clean(Promise.allSettled([probe])) ?? []) : [];
            if (stallClock && ticket && ticket.actor === stallClock.actor && ticket.nonce === stallClock.nonce &&
                ticket.id === rows[0]?.id && [ticket.start,ticket.end,stallClock.reference,probeIssued,probeReturned].every(Number.isFinite)) {
                // Worst-case transport bounds plus 1 ms clock rounding margin.
                const latestStart = stallClock.after + (ticket.start - stallClock.reference) + 1;
                const earliestEnd = stallClock.before + (ticket.end - stallClock.reference) - 1;
                stallOutcome = {
                    coveredProbe: ticket.start >= stallClock.reference && latestStart < probeIssued && probeIssued < deadline,
                    coveredDeadline: ticket.end > ticket.start && earliestEnd > deadline && probeReturned > deadline,
                    lateAckRefused: settled?.status === 'rejected' && settled.reason?.key === 'deadline'
                };
            }
        }
        if (popup && !popup.isClosed())
            await clean(popup.evaluate(() => { window.__mirror?.stop(); }));
        if (route2 && !published) {
            try {
                publish('cleanup');
            }
            catch {
                unclean = true;
            }
        }
        if (delivery)
            await clean(delivery);
        if (route2 && !finished && !failed)
            await clean(terminal.promise);
        if (popup && !popup.isClosed())
            await clean(popup.close());
        if (!page.isClosed()) {
            if (!route2 || phase === 'done')
                await clean(page.evaluate(() => window.__live?.stop()));
            await clean(page.close());
        }
        // Keep the deny-by-default route until the entire context has gone away.
        marker = undefined;
        await clean(ctx.close());
        closed = page.isClosed() && (!popup || popup.isClosed()) && !unclean && (!route2 || published);
    }
    const good = expected.includes(reason) && closed && !!route2 && finished !== failed && !gap && !invalidTraffic &&
        (kind === 'failed' || finished) &&
        (kind !== 'ordinary' || (!fault && commits === 1 && s1 && s2 && deliberate && finished)) &&
        (!kind.startsWith('stall-') || (stallOutcome?.coveredProbe && stallOutcome.coveredDeadline && stallOutcome.lateAckRefused && !s1 && !deliberate && cleanupOnly)) &&
        (kind !== 'between' || (s1 && !s2 && commits === 1 && finished)) && (kind !== 'early' || (!s1 && commits === 1 && finished)) &&
        (kind !== 'cleanup' || (cleanupOnly && !deliberate && finished && ['early-terminal', 'early-retire', 'early-commit', 'early-or-extra-birth'].includes(fault))) && (kind !== 'failed' || failed) &&
        (!['insert', 'rename'].includes(kind) || detail === 'sticky-popup-and-empty');
    const result = { kind, good: !!good, reason, phase, detail, invalidTraffic, firstFault: fault ?? null, ack: [s1, s2], deliberate, cleanupOnly, closed, serials: rows.map(r => r.seq), gap, terminal: finished ? 'finished' : failed ? 'failed' : 'missing', log, stallOutcome, ms: began ? Math.round(now() - began) : null };
    write(result);
    return result;
}
const schedule = [
    ['ordinary', 'qualified'],
    ['insert', 'table'],
    ['rename', 'table'],
    ['early', 'identity-or-lost'],
    ['between', 'identity-or-lost'],
    ['stale', 'challenge'],
    ['lost', 'identity-or-lost'],
    ['duplicate', 'challenge'],
    ['reordered', 'challenge'],
    ['failed', 'failed-request'],
    ['cleanup', 'cleanup-only'],
    ['stall-opener', 'deadline'],
    ['stall-popup', 'deadline']
];
async function qualify() {
    const testRequire = createRequire(require.resolve('@playwright/test'));
    const pwPath = testRequire.resolve('playwright/package.json');
    const core = createRequire(pwPath).resolve('playwright-core/package.json');
    check([require('@playwright/test/package.json'), require(pwPath), require(core)]
        .every(p => p.version === '1.61.1'), 'playwright-version');
    const shell = require(path.join(path.dirname(core), 'browsers.json')).browsers
        .find(b => b.name === 'chromium-headless-shell');
    check(shell?.revision === '1228' && shell.browserVersion === '149.0.7827.55', 'chromium-pin');
    let passed = 0, executed = 0, expired = false;
    const { chromium } = require('@playwright/test');
    const browser = await chromium.launch({
        headless: true, timeout: 30000,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8' },
        args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server']
    });
    const watchdog = setTimeout(() => {
        expired = true;
        void browser.close().catch(() => { process.exitCode = 1; });
    }, 90000);
    try {
        check(browser.version() === shell.browserVersion, 'chromium-version');
        write({ playwright: '1.61.1', chromium: shell.revision, version: browser.version() });
        for (const [kind, ...expected] of schedule) {
            const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
            const result = await trial(ctx, kind, expected);
            executed++;
            if (result.good)
                passed++;
            if (!result.closed || result.invalidTraffic || expired || !browser.isConnected())
                break;
        }
    }
    finally {
        clearTimeout(watchdog);
        await browser.close();
        write({ planned: schedule.length, executed, passed, skipped: schedule.length - executed,
            expired, disconnected: !browser.isConnected() });
    }
    check(!expired && !browser.isConnected() && passed === schedule.length, 'inert-qualification-refused');
}
qualify().catch(error => {
    write({ result: 'refused', reason: error.key ?? (error.name === 'TimeoutError' ? 'timeout' : 'setup-or-teardown') });
    process.exitCode = 1;
});
