/** Actual retry, widget and card; modeled hooks/browser events, no server reads or network. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { DashboardPipelineResult } from "@/server/read-models/dashboard";

type ModelNode = { type: unknown; props: Record<string, unknown> };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type Frame = { cells: unknown[]; effects: Map<number, Effect>; cursor: number; live: boolean };
const require = createRequire(import.meta.url);
const OFFLINE = "Webbläsaren anger att du är offline. Anslut och försök igen.";
const GENERIC = "Kontrollera anslutningen och försök igen.";
const options = { timeout: 5000, concurrency: false };
const failure = (): DashboardPipelineResult => ({ ok: false, code: "SERVER_ERROR", message: "Kunde inte läsa offertpipeline" });
const loaded: DashboardPipelineResult = {
  ok: true,
  data: {
    completedAt: "2026-01-01T12:00:00.000Z",
    descriptor: {
      data: { period: { from: "2025-01-01", to: "2026-01-01" }, sentCount: 0, acceptedCount: 0, lostCount: 0, hitRate: null },
      entitlements: { withheld: ["acceptedValueOre"] },
    },
  },
};

function compile(path: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, {
    module: compiled, exports: compiled.exports, ...globals,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "no unlisted runtime dependency");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
}

function harness(initial = failure(), browser = true) {
  const frames = new Map<string, Frame>();
  const onlineListeners = new Set<() => void>();
  let current: Frame | undefined;
  let visited = new Set<string>();
  let queued: Array<() => void> = [];
  let result = initial;
  let refreshes = 0, transitions = 0, forbiddenCalls = 0;
  let held: { frame: Frame; slot: number } | null = null;
  const navigator = { onLine: false as boolean | undefined };
  const frame = () => { assert.ok(current); return current; };
  const forbidden = () => { forbiddenCalls++; throw new Error("Operation outside offline feedback proof"); };
  const hooks = {
    useState(initialValue: unknown) {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = initialValue;
      return [owner.cells[slot], (value: unknown) => {
        assert.equal(owner.live, true);
        owner.cells[slot] = typeof value === "function" ? (value as (old: unknown) => unknown)(owner.cells[slot]) : value;
      }];
    },
    useRef(initialValue: unknown) {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = { current: initialValue };
      return owner.cells[slot];
    },
    useId() {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = "synthetic-mask-id";
      return owner.cells[slot];
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const owner = frame(), slot = owner.cursor++, old = owner.effects.get(slot);
      if (!old || old.deps.length !== deps.length || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
        queued.push(() => {
          old?.cleanup?.();
          const cleanup = effect();
          owner.effects.set(slot, { deps: [...deps], cleanup: typeof cleanup === "function" ? cleanup : undefined });
        });
      }
    },
    useTransition() {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = false;
      return [owner.cells[slot], (work: () => void) => {
        assert.equal(held, null);
        held = { frame: owner, slot };
        owner.cells[slot] = true;
        transitions++;
        work();
      }];
    },
  };
  const globals: Record<string, unknown> = browser ? {
    navigator,
    window: {
      addEventListener(name: string, listener: () => void) {
        assert.equal(name, "online"); assert.equal(onlineListeners.has(listener), false); onlineListeners.add(listener);
      },
      removeEventListener(name: string, listener: () => void) {
        assert.equal(name, "online"); assert.equal(onlineListeners.delete(listener), true);
      },
    },
  } : {};
  const card = compile("src/components/dashboard/WidgetCard.tsx", {});
  const widget = compile("src/components/dashboard/QuotePipelineWidget.tsx", {
    react: hooks, "@/lib/money": { formatOreAsKronor: forbidden }, "./WidgetCard": card,
  }, { ...globals, setTimeout: forbidden, clearTimeout: forbidden });
  const component = compile("src/components/dashboard/DashboardRetry.tsx", {
    react: hooks,
    "next/navigation": { useRouter: () => ({ refresh() { refreshes++; }, push: forbidden, replace: forbidden }) },
    "./QuotePipelineWidget": widget,
  }, globals).DashboardRetry;
  function resolve(value: unknown, position: string): unknown {
    if (Array.isArray(value)) return value.map((child, i) => resolve(child, position + "/" + i));
    if (!value || typeof value !== "object" || !("props" in value)) return value;
    const node = value as ModelNode;
    if (typeof node.type === "function") {
      const identity = position + "/" + node.type.name;
      let owner = frames.get(identity);
      if (!owner) { owner = { cells: [], effects: new Map(), cursor: 0, live: true }; frames.set(identity, owner); }
      visited.add(identity); owner.cursor = 0; current = owner;
      const output = (node.type as (received: unknown) => unknown)(node.props);
      current = undefined;
      return resolve(output, identity);
    }
    return { type: node.type, props: { ...node.props, children: resolve(node.props.children, position + "/children") } };
  }
  function render(next = result, commit = true) {
    result = next; visited = new Set(); queued = [];
    const tree = resolve({ type: component, props: { result } }, "root");
    if (commit) {
      for (const [identity, owner] of frames) {
        if (!visited.has(identity)) {
          for (const effect of owner.effects.values()) effect.cleanup?.();
          owner.live = false; frames.delete(identity);
        }
      }
      for (const effect of queued) effect();
    }
    assert.equal(forbiddenCalls, 0);
    return tree;
  }
  return {
    render,
    setOnline(value: boolean | undefined) { navigator.onLine = value; },
    reconnect() { navigator.onLine = true; for (const listener of onlineListeners) listener(); },
    refreshes: () => refreshes,
    transitions: () => transitions,
    listenerCount: () => onlineListeners.size,
    settle(next = result) {
      assert.ok(held); held.frame.cells[held.slot] = false; held = null;
      return render(next);
    },
    storedValues: () => [...frames.values()].flatMap(owner => owner.cells),
    dispose() {
      for (const owner of frames.values()) {
        for (const effect of owner.effects.values()) effect.cleanup?.();
        owner.live = false;
      }
      frames.clear();
      assert.equal(onlineListeners.size, 0);
      assert.equal(forbiddenCalls, 0);
    },
  };
}
function nodes(tree: unknown): ModelNode[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object" || !("props" in tree)) return [];
  const node = tree as ModelNode;
  return [node, ...nodes(node.props.children)];
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" && "props" in tree ? text((tree as ModelNode).props.children) : "";
}
function alert(tree: unknown) {
  const found = nodes(tree).filter(node => node.props.role === "alert");
  assert.equal(found.length, 1); return found[0];
}
function retry(tree: unknown) {
  const found = nodes(tree).filter(node => node.type === "button" && text(node) === "Försök igen");
  assert.equal(found.length, 1);
  assert.equal(found[0].props.type, "button");
  assert.notEqual(found[0].props.disabled, true);
  return found[0];
}
function click(node: ModelNode) { (node.props.onClick as () => void)(); }

test("initial failed UI is unchanged even in an offline browser or without browser globals", options, () => {
  for (const browser of [true, false]) {
    const h = harness(failure(), browser);
    try {
      const tree = h.render(undefined, browser);
      assert.ok(text(alert(tree)).includes(GENERIC));
      assert.ok(!text(tree).includes(OFFLINE));
      retry(tree);
      assert.equal(h.refreshes(), 0);
      assert.equal(h.transitions(), 0);
    } finally { h.dispose(); }
  }
});

test("deliberate known-offline presses replace only secondary alert copy without refresh or loading", options, () => {
  const h = harness();
  try {
    let tree = h.render();
    const before = retry(tree);
    click(before); click(before);
    tree = h.render();
    assert.ok(text(alert(tree)).includes("Kunde inte läsa offertpipeline"));
    assert.ok(text(alert(tree)).includes(OFFLINE));
    assert.ok(!text(alert(tree)).includes(GENERIC));
    const after = retry(tree);
    assert.equal(after.type, before.type);
    assert.equal(after.props.className, before.props.className);
    assert.deepEqual(after.props.style, before.props.style);
    assert.equal(h.refreshes(), 0);
    assert.equal(h.transitions(), 0);
    assert.equal(nodes(tree).filter(node => node.props["aria-busy"] === true).length, 0);
    assert.equal(nodes(tree).filter(node => node.type === "time").length, 0);
  } finally { h.dispose(); }
});

test("reconnect clears feedback without a request; only an explicit online retry starts the existing transition", options, () => {
  const h = harness();
  try {
    click(retry(h.render())); h.render();
    assert.equal(h.listenerCount(), 1);
    h.reconnect();
    let tree = h.render();
    assert.ok(text(alert(tree)).includes(GENERIC));
    assert.ok(!text(tree).includes(OFFLINE));
    assert.equal(h.refreshes(), 0);
    click(retry(tree));
    tree = h.render();
    assert.equal(h.refreshes(), 1);
    assert.equal(h.transitions(), 1);
    assert.ok(text(tree).includes("Läser offertpipeline"));
    assert.ok(!text(tree).includes(OFFLINE));
    tree = h.settle(failure());
    assert.ok(text(alert(tree)).includes(GENERIC));
    assert.ok(!text(tree).includes(OFFLINE));
    assert.equal(h.refreshes(), 1);
  } finally { h.dispose(); }
});

test("online retry clears feedback without a reconnect event and unknown connectivity keeps original behavior", options, () => {
  for (const online of [true, undefined]) {
    const h = harness();
    try {
      click(retry(h.render())); h.render();
      h.setOnline(online);
      click(retry(h.render()));
      h.render();
      const tree = h.settle(failure());
      assert.ok(text(alert(tree)).includes(GENERIC));
      assert.ok(!text(tree).includes(OFFLINE));
      assert.equal(h.refreshes(), 1);
    } finally { h.dispose(); }
  }
});

test("replacement failure, confirmed result and remount never inherit old feedback or cache a descriptor", options, () => {
  const original = failure(), h = harness(original);
  try {
    click(retry(h.render())); h.render();
    let tree = h.render(failure(), false);
    assert.ok(!text(tree).includes(OFFLINE), "new failure cannot inherit an old attempt before effects");
    h.render();
    click(retry(h.render())); h.render();
    tree = h.render(loaded);
    assert.ok(!text(tree).includes(OFFLINE));
    assert.ok(text(tree).includes("Inga offerthändelser under perioden"));
    assert.ok(!h.storedValues().some(value => value === loaded || (loaded.ok && (value === loaded.data || value === loaded.data.descriptor))));
    tree = h.render(original);
    assert.ok(text(alert(tree)).includes(GENERIC));
    assert.ok(!text(tree).includes(OFFLINE));
    assert.equal(h.refreshes(), 0);
  } finally { h.dispose(); }
  const remounted = harness(original);
  try {
    const tree = remounted.render();
    assert.ok(!text(tree).includes(OFFLINE));
    assert.ok(text(alert(tree)).includes(GENERIC));
    assert.equal(remounted.refreshes(), 0);
  } finally { remounted.dispose(); }
});
