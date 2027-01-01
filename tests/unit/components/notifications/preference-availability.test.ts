import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type View = { type: unknown; props: Record<string, unknown> };
type Preference = { category: string; channel: string; enabled: boolean };
type Request = {
  method: "GET" | "PUT";
  body: Preference | null;
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  promise: Promise<unknown>;
};
type Category = { category: string; label: string; essential: boolean; defaultEnabled: boolean };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
const source = readFileSync(new URL("../../../../src/components/notifications/NotificationPreferences.tsx", import.meta.url), "utf8");
const registrySource = readFileSync(new URL("../../../../src/server/notifications/registry.ts", import.meta.url), "utf8");
const manifestSource = readFileSync(new URL("../../../../src/scope/manifest.ts", import.meta.url), "utf8");
const booking = "booking.changed", nudge = "time_report.nudge";
const readError = "Kunde inte hämta inställningarna. Försök igen.";
const saveError = "Kunde inte spara inställningen. Försök igen.";
const rows = (a = false, b = true): Preference[] => [
  { category: booking, channel: "in_app", enabled: a },
  { category: nudge, channel: "in_app", enabled: b },
];
const ok = (preferences: Preference[]) => ({ ok: true, json: async () => ({ preferences }) });

function evaluate(code: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const fixture = { exports: {} as Record<string, unknown> };
  runInNewContext(ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    module: fixture, exports: fixture.exports, ...globals,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only explicit inert imports are permitted");
      return imports[name];
    },
  }, { timeout: 1_000 });
  return fixture.exports;
}
function all(value: unknown): View[] {
  if (Array.isArray(value)) return value.flatMap(all);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as View;
  return [node, ...all(node.props.children)];
}
function text(value: unknown): string {
  if (value === undefined || value === null || typeof value === "boolean") return "";
  if (Array.isArray(value)) return value.map(text).join("");
  if (typeof value === "object" && "props" in value) return text((value as View).props.children);
  return String(value);
}
const sameDeps = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
const drain = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** Actual component/registry/manifest; modeled hooks and deferred fixed-path fetch only. */
function harness() {
  const slots: unknown[] = [], requests: Request[] = [], effects = new Map<number, Effect>();
  let cursor = 0, tree: unknown, mounted = true;
  let queued: Array<() => void> = [];
  const manifest = evaluate(manifestSource, {});
  const registry = evaluate(registrySource, { "@/scope/manifest": manifest });
  const categories = (registry.activeNotificationPreferenceCategories as () => Category[])();
  assert.ok(categories.some(category => category.category === booking && !category.essential));
  assert.ok(categories.some(category => category.category === nudge && !category.essential));
  const jsx = (type: unknown, props: Record<string, unknown>): View => ({ type, props });
  const useState = (initial: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], (value: unknown) => {
      slots[index] = typeof value === "function" ? value(slots[index]) : value;
    }];
  };
  const Component = evaluate(source, {
    react: {
      useState,
      useRef(initial: unknown) {
        const index = cursor++;
        return slots[index] ??= { current: initial };
      },
      useCallback(callback: unknown, deps: readonly unknown[]) {
        const index = cursor++;
        const old = slots[index] as { callback: unknown; deps: readonly unknown[] } | undefined;
        if (!old || !sameDeps(old.deps, deps)) slots[index] = { callback, deps };
        return (slots[index] as { callback: unknown }).callback;
      },
      useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
        const index = cursor++, old = effects.get(index);
        if (!old || !sameDeps(old.deps, deps)) queued.push(() => {
          old?.cleanup?.();
          const cleanup = effect();
          effects.set(index, { deps, ...(typeof cleanup === "function" ? { cleanup } : {}) });
        });
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "@/server/notifications/registry": registry,
    "@/scope/manifest": manifest, // Supports the separately composed #159 grouping only.
  }, {
    fetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
      assert.equal(url, "/api/notifications/preferences");
      const method = init?.method ?? "GET";
      assert.ok(method === "GET" || method === "PUT");
      let body: Preference | null = null;
      if (method === "GET") assert.equal(init, undefined, "Preserve the original one-argument GET");
      if (method === "PUT") {
        assert.equal(Object.keys(init ?? {}).sort().join(","), "body,headers,method");
        assert.equal(init?.headers?.["content-type"], "application/json");
        body = JSON.parse(init?.body ?? "null") as Preference;
        assert.equal(Object.keys(body).sort().join(","), "category,channel,enabled");
        assert.ok(body.category === booking || body.category === nudge);
        assert.equal(body.channel, "in_app"); assert.equal(typeof body.enabled, "boolean");
      }
      let resolve!: Request["resolve"], reject!: Request["reject"];
      const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
      requests.push({ method, body, promise, resolve, reject });
      return promise;
    },
  }).NotificationPreferences as () => View;
  function render() {
    if (!mounted) return null;
    cursor = 0; queued = []; tree = Component();
    const pending = queued; queued = []; pending.forEach(effect => effect());
    return tree;
  }
  function switches() { return all(tree).filter(node => node.props.role === "switch"); }
  function control(category: string, channel = "in_app") {
    const definition = categories.find(value => value.category === category);
    assert.ok(definition);
    const label = `${definition.label} ${channel === "in_app" ? "i appen" : "e-post"}`;
    const found = switches().filter(node => node.props["aria-label"] === label);
    assert.equal(found.length, 1, "One actual eligible switch is required");
    return found[0];
  }
  function retryControl() {
    const found = all(tree).filter(node => node.type === "button" && text(node.props.children) === "Försök igen");
    assert.equal(found.length, 1, "One deliberate read-only retry is required");
    assert.equal(found[0].props.type, "button");
    return found[0];
  }
  function change(category: string, value: boolean) {
    const node = control(category); assert.equal(node.props.disabled, false);
    const task = (node.props.onChange as (event: unknown) => Promise<void>)({ target: { checked: value } });
    render(); return Promise.resolve(task);
  }
  function retry() { (retryControl().props.onClick as () => void)(); render(); }
  function alert() { return all(tree).filter(node => node.props.role === "alert").map(node => text(node.props.children)).join(""); }
  const gets = () => requests.filter(request => request.method === "GET");
  const puts = () => requests.filter(request => request.method === "PUT");
  async function reply(request: Request, response: unknown) { request.resolve(response); await drain(); render(); }
  async function reject(request: Request) { request.reject(new Error("INERT_UNSAFE_DETAIL")); await drain(); render(); }
  async function finish(task: Promise<void>) { await task; render(); }
  function unmount() { mounted = false; effects.forEach(effect => effect.cleanup?.()); effects.clear(); tree = null; }
  render();
  return {
    render, switches, control, retryControl, change, retry, alert, gets, puts, reply, reject, finish, unmount,
    content: () => text(tree),
    async ready(preferences = rows()) { assert.equal(gets().length, 1); await reply(gets()[0], ok(preferences)); },
  };
}

for (const rejected of [false, true]) {
  test(`initial ${rejected ? "rejected" : "failed"} GET withholds switches until explicit GET-only retry`, async () => {
    const h = harness();
    assert.equal(h.switches().length, 0); assert.ok(h.content().includes("Hämtar inställningar…"));
    assert.equal(h.puts().length, 0);
    if (rejected) await h.reject(h.gets()[0]); else await h.reply(h.gets()[0], { ok: false });
    assert.equal(h.switches().length, 0); assert.equal(h.alert(), readError); assert.equal(h.gets().length, 1);
    h.retry(); assert.equal(h.gets().length, 2); assert.equal(h.puts().length, 0);
    assert.equal(h.switches().length, 0); await h.reply(h.gets()[1], ok([]));
    assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(booking).props.disabled, false);
    assert.equal(h.control(nudge).props.checked, true); assert.equal(h.alert(), "");
  });
}

test("successful false remains false; defaults, essential guards and excluded delivery are unchanged", async () => {
  const h = harness(); await h.ready();
  assert.equal(h.control(booking).props.checked, false); assert.equal(h.control(nudge).props.checked, true);
  assert.equal(h.control("quote.follow_up_due").props.disabled, true);
  assert.equal(h.control("quote.follow_up_due", "email").props.disabled, true);
  assert.equal(h.switches().length, 4); assert.equal(h.puts().length, 0);
  assert.ok(!h.content().includes("Offertleverans"));
});

test("one switch stays locked through PUT and its successful readback", async () => {
  const h = harness(); await h.ready(); const task = h.change(booking, true);
  assert.equal(h.control(booking).props.checked, false); assert.equal(h.control(booking).props.disabled, true);
  assert.equal(h.control(nudge).props.disabled, false);
  assert.deepEqual(h.puts()[0].body, { category: booking, channel: "in_app", enabled: true });
  await h.reply(h.puts()[0], { ok: true });
  assert.equal(h.gets().length, 2); assert.equal(h.control(booking).props.disabled, true);
  await h.reply(h.gets()[1], ok(rows(true))); await h.finish(task);
  assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(booking).props.disabled, false);
});

test("failed current verification withholds old truth and only explicit read recovery reopens it", async () => {
  const h = harness(); await h.ready(); const task = h.change(booking, true);
  await h.reply(h.puts()[0], { ok: true }); await h.reply(h.gets()[1], { ok: false }); await h.finish(task);
  assert.equal(h.switches().length, 0); assert.equal(h.alert(), readError);
  assert.equal(h.puts().length, 1); assert.equal(h.gets().length, 2);
  h.retry(); await h.reply(h.gets()[2], ok(rows(true)));
  assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(booking).props.disabled, false);
  assert.equal(h.puts().length, 1); assert.equal(h.alert(), "");
});

for (const rejected of [false, true]) {
  test(`a ${rejected ? "thrown" : "returned"} write failure is generic and reads current truth without replay`, async () => {
    const h = harness(); await h.ready(); const task = h.change(booking, true);
    if (rejected) await h.reject(h.puts()[0]); else await h.reply(h.puts()[0], { ok: false });
    assert.equal(h.control(booking).props.disabled, true);
    await h.reply(h.gets()[1], ok(rows())); await h.finish(task);
    assert.equal(h.control(booking).props.checked, false); assert.equal(h.control(booking).props.disabled, false);
    assert.equal(h.alert(), saveError); assert.ok(!h.content().includes("INERT_UNSAFE_DETAIL"));
    assert.equal(h.puts().length, 1);
  });
}

test("B's complete verification cannot unlock A while A's PUT is still held", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  assert.equal(h.control(booking).props.disabled, true); assert.equal(h.control(nudge).props.disabled, true);
  await h.reply(h.puts()[1], { ok: true }); await h.reply(h.gets()[1], ok(rows(false, false))); await h.finish(b);
  assert.equal(h.control(booking).props.disabled, true); assert.equal(h.control(nudge).props.disabled, false);
  await h.reply(h.puts()[0], { ok: true }); assert.equal(h.control(booking).props.disabled, true);
  await h.reply(h.gets()[2], ok(rows(true, false))); await h.finish(a);
  assert.equal(h.control(booking).props.disabled, false); assert.equal(h.control(booking).props.checked, true);
});

test("B starting during A verification leaves A locked until a current covering read", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true);
  await h.reply(h.puts()[0], { ok: true }); const older = h.gets()[1];
  const b = h.change(nudge, false); await h.reply(older, ok(rows(true, true))); await h.finish(a);
  assert.equal(h.control(booking).props.disabled, true); assert.equal(h.control(booking).props.checked, false);
  assert.equal(h.control(nudge).props.disabled, true);
  await h.reply(h.puts()[1], { ok: true }); await h.reply(h.gets()[2], ok(rows(true, false))); await h.finish(b);
  assert.equal(h.control(booking).props.disabled, false); assert.equal(h.control(nudge).props.disabled, false);
  assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(nudge).props.checked, false);
});

for (const failed of [false, true]) {
  test(`older verification ${failed ? "failure" : "success"} cannot replace newer observed values or errors`, async () => {
    const h = harness(); await h.ready(); const a = h.change(booking, true);
    await h.reply(h.puts()[0], { ok: true }); const older = h.gets()[1];
    const b = h.change(nudge, false); await h.reply(h.puts()[1], { ok: true });
    await h.reply(h.gets()[2], ok(rows(true, false))); await h.finish(b);
    if (failed) await h.reject(older); else await h.reply(older, ok(rows(false, true)));
    await h.finish(a);
    assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(nudge).props.checked, false);
    assert.equal(h.control(booking).props.disabled, false); assert.equal(h.control(nudge).props.disabled, false);
    assert.equal(h.alert(), ""); assert.equal(h.puts().length, 2);
  });
}

test("a real A failure survives B success and an obsolete A verification", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  await h.reply(h.puts()[0], { ok: false }); const older = h.gets()[1];
  await h.reply(h.puts()[1], { ok: true }); await h.reply(h.gets()[2], ok(rows(false, false))); await h.finish(b);
  assert.equal(h.alert(), saveError); await h.reply(older, ok(rows())); await h.finish(a);
  assert.equal(h.alert(), saveError); assert.equal(h.control(nudge).props.checked, false);
  const retry = h.change(booking, true); assert.equal(h.alert(), "");
  await h.reply(h.puts()[2], { ok: true }); await h.reply(h.gets()[3], ok(rows(true, false))); await h.finish(retry);
  assert.equal(h.alert(), ""); assert.equal(h.control(booking).props.checked, true);
});

test("overlapping independent failures clear only on each switch's new explicit write", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  await h.reply(h.puts()[0], { ok: false }); const older = h.gets()[1];
  await h.reject(h.puts()[1]); await h.reply(h.gets()[2], ok(rows())); await h.finish(b);
  await h.reject(older); await h.finish(a); assert.equal(h.alert(), saveError);
  const retryA = h.change(booking, true); assert.equal(h.alert(), saveError);
  await h.reply(h.puts()[2], { ok: true }); await h.reply(h.gets()[3], ok(rows(true))); await h.finish(retryA);
  assert.equal(h.alert(), saveError);
  const retryB = h.change(nudge, false); assert.equal(h.alert(), "");
  await h.reply(h.puts()[3], { ok: true }); await h.reply(h.gets()[4], ok(rows(true, false))); await h.finish(retryB);
  assert.equal(h.alert(), ""); assert.equal(h.puts().length, 4);
});

test("same-turn switch handler reentry is refused before a second PUT", async () => {
  const h = harness(); await h.ready();
  const handler = h.control(booking).props.onChange as (event: unknown) => Promise<void>;
  // Controlled reentry of the previously enabled handler, not a click on disabled UI.
  const a = handler({ target: { checked: true } }), duplicate = handler({ target: { checked: false } }); h.render();
  assert.equal(h.puts().length, 1); assert.equal(h.control(booking).props.disabled, true);
  await h.reply(h.puts()[0], { ok: true }); await h.reply(h.gets()[1], ok(rows(true)));
  await h.finish(a); await h.finish(duplicate); assert.equal(h.puts().length, 1);
});

test("same-turn read retry is GET-only and suppresses a duplicate", async () => {
  const h = harness(); await h.reply(h.gets()[0], { ok: false });
  const retry = h.retryControl().props.onClick as () => void; retry(); retry(); h.render();
  assert.equal(h.gets().length, 2); assert.equal(h.puts().length, 0); assert.equal(h.switches().length, 0);
  await h.reply(h.gets()[1], { ok: false });
  h.retry(); assert.equal(h.gets().length, 3); await h.reply(h.gets()[2], ok(rows()));
  assert.equal(h.control(booking).props.disabled, false);
});

test("superseded held retry cannot block a newer retry or release its duplicate guard", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  await h.reply(h.puts()[0], { ok: true }); await h.reply(h.gets()[1], { ok: false }); await h.finish(a);
  h.retry(); const obsoleteRetry = h.gets()[2];
  await h.reply(h.puts()[1], { ok: true }); await h.reply(h.gets()[3], { ok: false }); await h.finish(b);
  const retry = h.retryControl().props.onClick as () => void; retry(); h.render();
  assert.equal(h.gets().length, 5, "New failed current read must admit manual recovery");
  await h.reply(obsoleteRetry, ok(rows(false, true)));
  retry(); h.render(); assert.equal(h.gets().length, 5, "Old finally must not release the current retry token");
  await h.reply(h.gets()[4], ok(rows(true, false)));
  assert.equal(h.control(booking).props.checked, true); assert.equal(h.control(nudge).props.checked, false);
  assert.equal(h.control(booking).props.disabled, false); assert.equal(h.control(nudge).props.disabled, false);
  assert.equal(h.puts().length, 2); assert.equal(h.alert(), "");
});

test("read recovery can verify B while still retaining A's unacknowledged write lock", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  await h.reply(h.puts()[1], { ok: true }); await h.reply(h.gets()[1], { ok: false }); await h.finish(b);
  h.retry(); await h.reply(h.gets()[2], ok(rows(false, false)));
  assert.equal(h.control(booking).props.disabled, true); assert.equal(h.control(nudge).props.disabled, false);
  await h.reply(h.puts()[0], { ok: true }); await h.reply(h.gets()[3], ok(rows(true, false))); await h.finish(a);
  assert.equal(h.control(booking).props.disabled, false);
});

test("unmount retires a late read and prevents a late PUT from starting another GET", async () => {
  const initial = harness(); initial.unmount(); await initial.reply(initial.gets()[0], ok(rows()));
  assert.equal(initial.gets().length, 1); assert.equal(initial.puts().length, 0);
  const h = harness(); await h.ready(); const task = h.change(booking, true); h.unmount();
  await h.reply(h.puts()[0], { ok: true });
  assert.equal(h.gets().length, 1);
  await h.finish(task);
  assert.equal(h.puts().length, 1);
});


test("B's genuine failure survives an older held A write finishing successfully later", async () => {
  const h = harness(); await h.ready(); const a = h.change(booking, true), b = h.change(nudge, false);
  await h.reply(h.puts()[1], { ok: false }); await h.reply(h.gets()[1], ok(rows())); await h.finish(b);
  assert.equal(h.alert(), saveError); assert.equal(h.control(booking).props.disabled, true);
  await h.reply(h.puts()[0], { ok: true }); await h.reply(h.gets()[2], ok(rows(true))); await h.finish(a);
  assert.equal(h.alert(), saveError); assert.equal(h.control(booking).props.checked, true);
  assert.equal(h.control(booking).props.disabled, false); assert.equal(h.control(nudge).props.disabled, false);
});
