import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type AccessState = {
  status: "idle" | "success" | "error";
  signedUrl: string | null;
  expiresAt: string | null;
  code: "SERVER_ERROR" | null;
  formError: string | null;
};
type Verdict = { hasFreshLink: boolean; linkExpired: boolean };
type Timer = { callback: () => void; delay: number };
const BASE = Date.parse("2026-07-07T12:00:00.000Z");
const iso = (delta: number) => new Date(BASE + delta).toISOString();
const idle: AccessState = Object.freeze({
  status: "idle", signedUrl: null, expiresAt: null, code: null, formError: null,
});
function success(expiresAt: string | null, marker = "synthetic-link-a"): AccessState {
  // Deliberately not a URI or signed token. No link is ever opened or requested.
  return Object.freeze({ status: "success", signedUrl: marker, expiresAt, code: null, formError: null });
}
function target() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    addEventListener(name: string, callback: () => void) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(callback);
    },
    removeEventListener(name: string, callback: () => void) { listeners.get(name)?.delete(callback); },
    emit(name: string) { for (const callback of [...(listeners.get(name) ?? [])]) callback(); },
    callbacks: () => [...listeners.values()].flatMap(set => [...set]),
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

/**
 * Real hook and pure access-state source, isolated in a VM. Clock, timers,
 * lifecycle targets and React hooks are deterministic inert seams. Supports
 * both the original useEffect/useState and corrected external-store hook, so
 * a baseline failure must be a verdict/lifetime assertion, not a missing API.
 * No actual timer, DOM, URL, action, SDK or server module is used.
 */
function setup(initial: AccessState = idle) {
  let now = BASE, nextTimer = 1, dirty = false, mounted = true, updateRequests = 0;
  const timers = new Map<number, Timer>();
  const allTimers = new Map<number, Timer>();
  const browserWindow = target(), browserDocument = target();
  const stateSlots: unknown[] = [];
  const memoSlots: { deps: unknown[]; value: unknown }[] = [];
  const effectSlots: { deps?: unknown[]; cleanup?: () => void }[] = [];
  const storeSlots: {
    subscribe: (notify: () => void) => () => void;
    snapshot: unknown;
    cleanup?: () => void;
  }[] = [];
  let stateIndex = 0, memoIndex = 0, effectIndex = 0, storeIndex = 0;
  let effects: (() => void)[] = [];
  let current = initial;
  let result: Verdict;
  const same = (left: unknown[] | undefined, right: unknown[] | undefined) =>
    !!left && !!right && left.length === right.length && left.every((v, i) => Object.is(v, right[i]));
  const react = {
    useState(value: unknown) {
      const index = stateIndex++;
      if (!(index in stateSlots)) stateSlots[index] = typeof value === "function" ? value() : value;
      return [stateSlots[index], (next: unknown) => {
        updateRequests++;
        const value = typeof next === "function" ? next(stateSlots[index]) : next;
        if (!Object.is(value, stateSlots[index])) { stateSlots[index] = value; dirty = true; }
      }];
    },
    useMemo(factory: () => unknown, deps: unknown[]) {
      const index = memoIndex++;
      if (!memoSlots[index] || !same(memoSlots[index].deps, deps)) {
        memoSlots[index] = { deps, value: factory() };
      }
      return memoSlots[index].value;
    },
    useEffect(effect: () => void | (() => void), deps?: unknown[]) {
      const index = effectIndex++, previous = effectSlots[index];
      if (!previous || !same(previous.deps, deps)) effects.push(() => {
        previous?.cleanup?.();
        const cleanup = effect();
        effectSlots[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
      });
    },
    useSyncExternalStore(subscribe: (notify: () => void) => () => void, getSnapshot: () => unknown) {
      const index = storeIndex++, previous = storeSlots[index];
      const snapshot = getSnapshot();
      if (!previous || previous.subscribe !== subscribe) {
        const slot = { subscribe, snapshot } as (typeof storeSlots)[number];
        storeSlots[index] = slot;
        effects.push(() => {
          previous?.cleanup?.();
          slot.cleanup = subscribe(() => {
            updateRequests++;
            const next = getSnapshot();
            if (!Object.is(next, slot.snapshot)) { slot.snapshot = next; dirty = true; }
          });
          // React checks for a change between rendering and subscribing too.
          const next = getSnapshot();
          if (!Object.is(next, slot.snapshot)) { slot.snapshot = next; dirty = true; }
        });
      } else previous.snapshot = snapshot;
      return snapshot;
    },
  };
  class ClockDate extends Date { static now() { return now; } }
  const timer = (callback: () => void, delay: number) => {
    assert.ok(Number.isFinite(delay) && delay >= 0);
    const id = nextTimer++, item = { callback, delay };
    timers.set(id, item); allTimers.set(id, item);
    return id;
  };
  function compile(relative: string): string {
    return ts.transpileModule(readFileSync(path.join(process.cwd(), relative), "utf8"), {
      fileName: relative,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
  }
  const stateExports = {};
  runInNewContext(compile("src/features/files/signed-access-state.ts"), {
    module: { exports: stateExports }, exports: stateExports, Date: ClockDate,
    require: (name: string) => assert.fail(`Unadmitted pure-state import: ${name}`),
  });
  const hookExports: { useSignedLinkExpiry?: (state: AccessState) => Verdict } = {};
  runInNewContext(compile("src/features/files/use-signed-link-expiry.ts"), {
    module: { exports: hookExports }, exports: hookExports,
    Date: ClockDate, window: browserWindow, document: browserDocument,
    setTimeout: timer, clearTimeout: (id: number) => { timers.delete(id); },
    require: (name: string) => {
      if (name === "react") return react;
      if (name === "@/features/files/signed-access-state") return stateExports;
      return assert.fail(`Unadmitted hook import: ${name}`);
    },
  });
  function commit() {
    const pending = effects; effects = [];
    for (const effect of pending) effect();
  }
  function render(next: AccessState = current, shouldCommit = true): Verdict {
    assert.ok(mounted);
    current = next; dirty = false;
    stateIndex = memoIndex = effectIndex = storeIndex = 0;
    effects = [];
    const value = hookExports.useSignedLinkExpiry!(current);
    // Host-realm object: keep strict equality independent of VM prototypes.
    result = { hasFreshLink: value.hasFreshLink, linkExpired: value.linkExpired };
    if (shouldCommit) commit();
    return result;
  }
  function flush() {
    for (let count = 0; dirty; count++) {
      assert.ok(count < 20, "External store must settle without spinning");
      render();
    }
  }
  render(); flush();
  return {
    render, commit, flush,
    setNow: (delta: number) => { now = BASE + delta; },
    verdict: () => result,
    timers,
    allTimers,
    window: browserWindow,
    document: browserDocument,
    updates: () => updateRequests,
    fire(id = timers.keys().next().value as number) {
      const callback = timers.get(id)?.callback;
      assert.ok(callback, "Expected a currently armed timer");
      timers.delete(id); callback(); flush();
    },
    unmount() {
      for (const effect of effectSlots) effect?.cleanup?.();
      for (const store of storeSlots) store?.cleanup?.();
      mounted = false;
    },
  };
}
const fresh = { hasFreshLink: true, linkExpired: false };
const expired = { hasFreshLink: false, linkExpired: true };
const absent = { hasFreshLink: false, linkExpired: false };

test("late success is already closed on its first render before effects or timers", () => {
  const h = setup();
  h.setNow(2_000);
  assert.deepEqual(h.render(success(iso(1_000)), false), expired);
  h.commit();
  assert.equal(h.timers.size, 0);
  h.unmount();
});

test("an unrelated render reads current time even while the expiry timer is held", () => {
  const state = success(iso(1_000));
  const h = setup(state);
  assert.deepEqual(h.verdict(), fresh);
  h.setNow(1_000);
  assert.deepEqual(h.render(state, false), expired);
  h.commit();
  h.unmount();
});

test("an early timer rearms the remaining positive delay instead of leaving a fresh link forever", () => {
  const h = setup(success(iso(1_000)));
  h.setNow(100);
  h.fire();
  assert.deepEqual(h.verdict(), fresh);
  assert.equal(h.timers.size, 1);
  assert.equal([...h.timers.values()][0].delay, 900);
  h.setNow(1_000);
  h.fire();
  assert.deepEqual(h.verdict(), expired);
  assert.equal(h.timers.size, 0);
  h.unmount();
});

for (const event of ["focus", "pageshow", "visibilitychange"] as const) {
  test(`${event} expires a link after timers were suspended`, () => {
    const h = setup(success(iso(1_000)));
    h.setNow(2_000);
    if (event === "visibilitychange") h.document.emit(event); else h.window.emit(event);
    h.flush();
    assert.deepEqual(h.verdict(), expired);
    assert.equal(h.timers.size, 0);
    h.unmount();
    assert.equal(h.window.count() + h.document.count(), 0);
  });
}

test("resume before expiry preserves freshness and only one bounded timer", () => {
  const h = setup(success(iso(1_000)));
  h.setNow(200);
  h.window.emit("focus"); h.flush();
  h.document.emit("visibilitychange"); h.flush();
  assert.deepEqual(h.verdict(), fresh);
  assert.equal(h.timers.size, 1);
  assert.equal([...h.timers.values()][0].delay, 800);
  assert.equal(h.window.count() + h.document.count(), 3);
  h.unmount();
});

test("same-expiry replacement owns new callbacks; canceled old work cannot affect it", () => {
  const h = setup(success(iso(1_000)));
  const oldTimer = [...h.timers.values()][0].callback;
  const oldListeners = [...h.window.callbacks(), ...h.document.callbacks()];
  h.setNow(100);
  h.render(success(iso(1_000), "synthetic-link-b")); h.flush();
  const updates = h.updates(), currentTimer = [...h.timers.keys()][0];
  oldTimer(); for (const callback of oldListeners) callback();
  h.flush();
  assert.equal(h.updates(), updates);
  assert.deepEqual(h.verdict(), fresh);
  assert.deepEqual([...h.timers.keys()], [currentTimer]);
  assert.equal(h.window.count() + h.document.count(), 3);
  h.unmount();
});

test("an expired active result stays closed after rollback; a fresh replacement is independent", () => {
  const state = success(iso(1_000));
  const h = setup(state);
  h.setNow(2_000); h.fire();
  assert.deepEqual(h.verdict(), expired);
  h.setNow(100);
  assert.deepEqual(h.render(state), expired, "No resurrection of this active result");
  h.render(success(iso(1_000), "synthetic-link-b")); h.flush();
  assert.deepEqual(h.verdict(), fresh, "Old forward-clock observation must not poison new authorization");
  h.unmount();
});

test("long expiry uses bounded chunks and an early chunk always rearms", () => {
  const h = setup(success(iso(2_147_483_647 + 10_000)));
  assert.equal(h.timers.size, 1);
  assert.ok([...h.timers.values()][0].delay > 0);
  assert.ok([...h.timers.values()][0].delay <= 60_000);
  h.setNow(60_000); h.fire();
  assert.deepEqual(h.verdict(), fresh);
  assert.equal(h.timers.size, 1);
  assert.ok([...h.timers.values()][0].delay <= 60_000);
  h.unmount();
});

test("missing and invalid expiry fail closed without timers or resume listeners", () => {
  for (const expiry of [null, "synthetic-invalid-expiry"]) {
    const h = setup(success(expiry));
    assert.deepEqual(h.verdict(), expired);
    assert.equal(h.timers.size, 0);
    assert.equal(h.window.count() + h.document.count(), 0);
    h.unmount();
  }
});

test("idle, errors and success without a link remain absent and release prior lifetime", () => {
  const h = setup(success(iso(1_000)));
  for (const state of [
    idle,
    { ...idle, status: "error" as const, code: "SERVER_ERROR" as const, formError: "Synthetic failure" },
    { ...idle, status: "success" as const, expiresAt: iso(1_000) },
  ]) {
    h.render(state); h.flush();
    assert.deepEqual(h.verdict(), absent);
    assert.equal(h.timers.size, 0);
    assert.equal(h.window.count() + h.document.count(), 0);
  }
  h.unmount();
});

test("unmount removes timer and listeners and already-queued callbacks are inert", () => {
  const h = setup(success(iso(1_000)));
  const callbacks = [
    ...[...h.timers.values()].map(item => item.callback),
    ...h.window.callbacks(), ...h.document.callbacks(),
  ];
  h.unmount();
  assert.equal(h.timers.size, 0);
  assert.equal(h.window.count() + h.document.count(), 0);
  const updates = h.updates();
  h.setNow(2_000);
  for (const callback of callbacks) callback();
  assert.equal(h.updates(), updates);
});
