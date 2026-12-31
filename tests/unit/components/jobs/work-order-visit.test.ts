import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const runtime = require("react/jsx-runtime") as typeof import("react/jsx-runtime");
import type { JobWorkOrdersProjection } from "../../../../src/server/read-models/job-work-orders";
type Pane = { projection: JobWorkOrdersProjection; workOrderId: string | null; jobDependenciesOnly?: boolean;
  onReceive: (next: JobWorkOrdersProjection, createdId?: string) => void; onDirtyChange?: (dirty: boolean) => void };
type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
const root = new URL("../../../../src/", import.meta.url);
const projection = (title = "Current A", dependencies = false): JobWorkOrdersProjection => ({
  rows: ["a", "b"].map(id => ({ id, jobId: "job", title: id === "a" ? title : "Current B", description: null,
    status: "created" as const, plannedStartDate: null, plannedEndDate: null, assignees: [] })),
  expectedState: "a".repeat(64), canEditWorkOrders: true, canReopenWorkOrders: false,
  canEditJobDependencies: dependencies, eligiblePeople: [], prerequisiteOptions: [], dependencies: [], dependencyWarnings: [],
});
// Controller-level fixture: drive real setters/effects from committed query changes,
// then invoke the actual callback emitted for the pane. No private slot is overwritten.
// Real mounted pane/React state continuity is qualified separately.
function fixture(initial = projection()) {
  const slots: Slot[] = [], cache = new Map<string, Record<string, unknown>>();
  let cursor = 0, changed = false, effects: (() => void)[] = [], search = new URLSearchParams("tab=work-orders&workOrder=a");
  let current = initial, tree: import("react").ReactNode; const destinations: string[] = [];
  const location = { pathname: "/jobs/job", search: "?" + search };
  const router = { replace: (href: string) => { destinations.push(href); }, refresh: () => {} };
  const PaneBoundary = () => null, View = () => null;
  const slot = () => slots[cursor++] ?? (slots[cursor - 1] = {});
  const same = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined) =>
    left !== undefined && right !== undefined && left.length === right.length && left.every((value, i) => Object.is(value, right[i]));
  const hooks = { ...React,
    useState(value: unknown) { const state = slot(); if (!Object.hasOwn(state, "value")) state.value = typeof value === "function" ? value() : value;
      return [state.value, (next: unknown) => { const result = typeof next === "function" ? next(state.value) : next; if (!Object.is(result, state.value)) { state.value = result; changed = true; } }]; },
    useRef(value: unknown) { const state = slot(); state.value ??= { current: value }; return state.value; },
    useCallback(value: unknown, deps: readonly unknown[]) { const state = slot(); if (!same(state.deps, deps)) { state.value = value; state.deps = deps; } return state.value; },
    useEffect(effect: () => void | (() => void), deps?: readonly unknown[]) { const state = slot(); if (!same(state.deps, deps)) { state.deps = deps; effects.push(() => { state.cleanup?.(); const cleanup = effect(); state.cleanup = typeof cleanup === "function" ? cleanup : undefined; }); } },
    useTransition: () => [false, (callback: () => void) => callback()],
  };
  const allowed = new Set(["components/jobs/JobWorkOrdersPanel.tsx", "features/jobs/work-orders-domain.ts", "features/jobs/job-card-domain.ts",
    "features/jobs/job-members-domain.ts", "features/jobs/job-workspace-domain.ts", "features/scheduling/time-zone.ts"]);
  function load(relative: string): Record<string, unknown> {
    assert.ok(allowed.has(relative)); const cached = cache.get(relative); if (cached) return cached;
    const compiled = { exports: {} as Record<string, unknown> }; cache.set(relative, compiled.exports);
    const code = ts.transpileModule(readFileSync(new URL(relative, root), "utf8"), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    const imports = (name: string): unknown => {
      if (name === "react") return hooks; if (name === "react/jsx-runtime") return runtime;
      if (name === "next/navigation") return { useRouter: () => router, useSearchParams: () => search };
      if (name === "@/components/ui/Button") return { Button: View };
      if (name === "@/components/ui/NavigationPendingHint") return { PendingHint: View };
      if (name === "./WorkOrderPane") return { WorkOrderPane: PaneBoundary, WORK_ORDER_STATUS_LABELS: { created: "Skapad" } };
      const target = name.startsWith("@/") ? name.slice(2) + ".ts" : path.posix.normalize(path.posix.join(path.posix.dirname(relative), name)) + ".ts";
      return load(target);
    };
    new Function("require", "module", "exports", "window", "URLSearchParams", "crypto", code)(imports, compiled, compiled.exports,
      { location, confirm: () => true }, URLSearchParams, { randomUUID: () => "create-visit" });
    return compiled.exports;
  }
  const Panel = load("components/jobs/JobWorkOrdersPanel.tsx").JobWorkOrdersPanel as (props: {
    jobId: string; initial: JobWorkOrdersProjection; initialWorkOrderId?: string;
  }) => import("react").ReactNode;
  function render(next?: JobWorkOrdersProjection) {
    if (next) current = next;
    for (let pass = 0; pass < 12; pass++) {
      cursor = 0; changed = false; effects = [];
      tree = Panel({ jobId: "job", initial: current, initialWorkOrderId: "a" });
      for (const effect of effects) effect(); if (!changed) return;
    }
    assert.fail("Controller fixture did not settle");
  }
  const elements = (node: import("react").ReactNode): import("react").ReactElement<Record<string, unknown>>[] => {
    if (Array.isArray(node)) return node.flatMap(elements); if (!React.isValidElement(node)) return [];
    const element = node as import("react").ReactElement<Record<string, unknown>>;
    return [element, ...elements(element.props.children as import("react").ReactNode)];
  };
  const pane = (dependencies = false) => {
    const element = elements(tree).find(node => node.type === PaneBoundary && Boolean(node.props.jobDependenciesOnly) === dependencies);
    assert.ok(element); return { props: element.props as unknown as Pane, key: element.key };
  };
  render();
  return { render, pane, destinations, move(id: string) { search = new URLSearchParams("tab=work-orders&workOrder=" + id); location.search = "?" + search; render(); },
    create() { const button = elements(tree).find(node => typeof node.props.onClick === "function" &&
      elements(node.props.children as import("react").ReactNode).length > 0 && String(node.props.children).includes("Ny arbetsorder"));
      assert.ok(button); (button.props.onClick as () => void)(); render(); },
  };
}

test("same visit receiver survives rerenders and admits current projection", () => {
  const h = fixture(); const receive = h.pane().props.onReceive; h.render();
  const next = projection("Same visit current"); receive(next); h.render();
  assert.equal(h.pane().props.projection, next); assert.equal(h.pane().props.workOrderId, "a");
});

test("abandoned A receiver cannot replace B projection", () => {
  const h = fixture(); const receive = h.pane().props.onReceive; h.move("b");
  const before = h.pane().props.projection; receive(projection("Obsolete A")); h.render();
  assert.equal(h.pane().props.projection, before); assert.equal(h.pane().props.workOrderId, "b");
});

test("A to B to dirty new A rejects old visit but accepts new visit result", () => {
  const h = fixture(); const receive = h.pane().props.onReceive; h.pane().props.onDirtyChange?.(true);
  h.move("b"); h.move("a"); const fresh = projection("Fresh returned A"); h.render(fresh);
  h.pane().props.onDirtyChange?.(true); const currentReceive = h.pane().props.onReceive;
  receive(projection("Obsolete A")); h.render();
  assert.equal(h.pane().props.projection, fresh); assert.equal(h.pane().props.projection.rows[0]?.title, "Fresh returned A");
  const next = projection("New visit read"); currentReceive(next); h.render(); assert.equal(h.pane().props.projection, next);
});

test("same-visit create adopts identity without changing pane key", () => {
  const h = fixture(); h.create(); const created = h.pane(); assert.equal(created.props.workOrderId, null);
  const base = projection(); const next = { ...base, rows: [...base.rows, { ...base.rows[0]!, id: "c", title: "Created C" }] };
  created.props.onReceive(next, "c"); h.render();
  assert.equal(h.pane().props.workOrderId, "c"); assert.equal(h.pane().key, created.key);
  assert.equal(h.pane().props.projection, next);
});

test("unkeyed job dependency receiver remains independent of selected visit", () => {
  const h = fixture(projection("A", true)); const receive = h.pane(true).props.onReceive; h.move("b");
  const next = projection("Updated job dependencies", true); receive(next); h.render();
  assert.equal(h.pane(true).props.projection, next); assert.equal(h.pane().props.workOrderId, "b");
});
