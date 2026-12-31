import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as workOrders from "@/features/jobs/work-orders-domain";
import * as workspace from "@/features/jobs/job-workspace-domain";
import type { JobWorkOrdersProjection } from "@/server/read-models/job-work-orders";

const projection: JobWorkOrdersProjection = {
  rows: ["a", "b"].map(id => ({ id, jobId: "job", title: `Synthetic ${id}`, description: null,
    status: "created", plannedStartDate: null, plannedEndDate: null, assignees: [] })),
  expectedState: "a".repeat(64), canEditWorkOrders: true, canReopenWorkOrders: false,
  canEditJobDependencies: false, eligiblePeople: [], prerequisiteOptions: [], dependencies: [], dependencyWarnings: [],
};

function fixture() {
  const navigator = { onLine: false };
  const search = new URLSearchParams("tab=work-orders&workOrder=a");
  const slots: unknown[] = [];
  const cards = new Map<string, () => void>();
  const destinations: string[] = [];
  let cursor = 0;
  let confirmations = 0;
  let consent = true;
  let navigating = false;
  let dirtyChange: ((value: boolean) => void) | undefined;
  let currentProjection = projection;
  let mountedId: string | null = null;
  const code = ts.transpileModule(readFileSync(new URL("../../../../src/components/jobs/JobWorkOrdersPanel.tsx", import.meta.url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  const capture = (type: unknown, props: Record<string, unknown>, key?: string) => {
    if (type === "button" && typeof props["aria-label"] === "string") cards.set(props["aria-label"], props.onClick as () => void);
    return runtime.jsx(type as never, props, key);
  };
  runInNewContext(code, {
    module: compiled, exports: compiled.exports, navigator, URLSearchParams,
    window: {
      location: { pathname: "/jobs/job", search: "?" + search },
      confirm: () => { confirmations++; return consent; },
    },
    require(name: string) {
      if (name === "react") return {
        ...React,
        useState(initial: unknown) {
          const index = cursor++;
          if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
          return [slots[index], (next: unknown) => {
            slots[index] = typeof next === "function" ? next(slots[index]) : next;
          }];
        },
        useRef(initial: unknown) {
          const index = cursor++;
          if (!(index in slots)) slots[index] = { current: initial };
          return slots[index];
        },
        useCallback: (callback: unknown) => callback,
        useEffect() {},
        useTransition: () => [navigating, (callback: () => void) => callback()],
      };
      if (name === "react/jsx-runtime") return { ...runtime, jsx: capture };
      if (name === "next/navigation") return {
        useRouter: () => ({ replace: (href: string) => destinations.push(href), refresh: () => { throw new Error("No read effect in controller proof"); } }),
        useSearchParams: () => search,
      };
      if (name === "@/features/jobs/work-orders-domain") return workOrders;
      if (name === "@/features/jobs/job-workspace-domain") return workspace;
      if (name === "@/components/ui/NavigationPendingHint") return {
        PendingHint: ({ pending, label }: { pending: boolean; label: string }) => pending ? React.createElement("span", { role: "status" }, label) : null,
      };
      if (name === "@/components/ui/Button") return { Button: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => React.createElement("button", props) };
      if (name === "./WorkOrderPane") return {
        WORK_ORDER_STATUS_LABELS: { created: "Skapad" },
        WorkOrderPane: (props: { workOrderId: string | null; onDirtyChange: (value: boolean) => void }) => {
          mountedId = props.workOrderId;
          dirtyChange = props.onDirtyChange;
          return React.createElement("div", { "data-testid": "synthetic-existing-draft" }, "Retained synthetic draft");
        },
      };
      throw new Error("Unexpected runtime import " + name);
    },
  });
  const Panel = compiled.exports.JobWorkOrdersPanel as React.ComponentType<{
    jobId: string; initial: JobWorkOrdersProjection; initialWorkOrderId: string;
  }>;
  function render() {
    cursor = 0;
    cards.clear();
    return renderToStaticMarkup(React.createElement(Panel, { jobId: "job", initial: currentProjection, initialWorkOrderId: "a" }));
  }
  return {
    navigator, search, render, destinations,
    confirmations: () => confirmations,
    selectedId: () => mountedId,
    dirty(value: boolean) { assert.ok(dirtyChange); dirtyChange(value); },
    consent(value: boolean) { consent = value; },
    pending(value: boolean) { navigating = value; },
    freshProjection() { currentProjection = { ...projection }; },
    click(id: string) { const handler = cards.get(`Synthetic ${id}`); assert.ok(handler); handler(); },
  };
}

for (const dirty of [false, true]) {
  test(`offline different card does not request or ask to discard; online deliberate click keeps consent (${dirty})`, () => {
    const f = fixture();
    f.render();
    f.dirty(dirty);
    f.click("b");
    f.click("b");
    assert.equal(f.confirmations(), 0, "Known offline must stop before discard consent");
    assert.deepEqual(f.destinations, [], "No destination request while explicitly offline");
    const offline = f.render();
    assert.match(offline, /role="status"/);
    assert.match(offline, /Du verkar vara offline/);
    assert.match(offline, /Retained synthetic draft/);
    assert.equal(f.selectedId(), "a");
    f.navigator.onLine = true;
    f.render();
    assert.deepEqual(f.destinations, [], "Reconnection alone does not navigate");
    if (dirty) {
      f.consent(false);
      f.click("b");
      assert.deepEqual(f.destinations, [], "Online rejected consent retains old selection");
      assert.equal(f.confirmations(), 1);
      f.consent(true);
    }
    f.click("b");
    assert.equal(f.confirmations(), dirty ? 2 : 0);
    assert.deepEqual(f.destinations, ["/jobs/job?tab=work-orders&workOrder=b"]);
    assert.doesNotMatch(f.render(), /Du verkar vara offline/);
    f.pending(true);
    f.render();
    f.click("b");
    assert.equal(f.destinations.length, 1, "Original pending guard still rejects selected-origin replacement");
  });
}

test("same-card click is unchanged and a fresh projection discards stale offline notice", () => {
  const f = fixture();
  f.render();
  f.dirty(true);
  f.click("a");
  assert.doesNotMatch(f.render(), /Du verkar vara offline/);
  assert.equal(f.confirmations(), 0);
  assert.deepEqual(f.destinations, []);
  f.click("b");
  assert.match(f.render(), /Du verkar vara offline/);
  f.freshProjection();
  f.render();
  assert.doesNotMatch(f.render(), /Du verkar vara offline/);
  assert.equal(f.selectedId(), "a");
});

test("same mounted panel retires offline notice across tab away, reconnect and return", () => {
  const f = fixture();
  f.render();
  f.dirty(true);
  f.click("b");
  assert.match(f.render(), /Du verkar vara offline/);
  assert.equal(f.selectedId(), "a");
  f.search.set("tab", "overview");
  assert.doesNotMatch(f.render(), /Du verkar vara offline/);
  assert.equal(f.selectedId(), "a", "Tab-only change retains the selected pane");
  f.navigator.onLine = true;
  f.search.set("tab", "work-orders");
  const returned = f.render();
  assert.doesNotMatch(returned, /Du verkar vara offline/);
  assert.match(returned, /Retained synthetic draft/);
  assert.equal(f.selectedId(), "a");
  assert.equal(f.confirmations(), 0);
  assert.deepEqual(f.destinations, [], "Scope change and reconnect never replay the rejected card");
  f.consent(false);
  f.click("b");
  assert.equal(f.confirmations(), 1, "Original dirty protection remains on new online intent");
  assert.deepEqual(f.destinations, []);
});

// Entire real panel and pure selection helpers; hook/router/pane/controller boundaries are inert.
// This does not claim DOM focus, real transition supersession or fresh server data.
