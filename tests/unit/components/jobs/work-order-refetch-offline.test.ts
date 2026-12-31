import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import * as React from "react";
import * as ReactJsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as domain from "@/features/jobs/work-orders-domain";
import type { JobWorkOrdersProjection } from "@/server/read-models/job-work-orders";

type ReadResult = { ok: true; projection: JobWorkOrdersProjection } | { ok: false; message: string };
const projection: JobWorkOrdersProjection = {
  rows: [{ id: "order", jobId: "job", title: "Synthetic order", description: null,
    status: "created", plannedStartDate: null, plannedEndDate: null, assignees: [] }],
  expectedState: "a".repeat(64), canEditWorkOrders: true, canReopenWorkOrders: false,
  canEditJobDependencies: true, eligiblePeople: [], prerequisiteOptions: [],
  dependencies: [], dependencyWarnings: [],
};

function fixture(jobDependenciesOnly: boolean, recovery: "stale" | "ready") {
  let cursor = 0;
  let reads = 0;
  let currentProjection = projection;
  let reply: () => Promise<ReadResult> = async () => ({ ok: false, message: "Synthetic read failed" });
  const slots: unknown[] = [];
  const handlers = new Map<string, () => void>();
  const navigator = { onLine: false };
  const operation = jobDependenciesOnly ? "jobDependencies" : "update";
  const input = { commandId: "original-reference", jobId: "job", expectedState: projection.expectedState };
  const attempt = { operation, input, draft: domain.createWorkOrderDraft(operation, input) };
  const seed = { pending: false, error: recovery === "stale" ? "Original stale error" : null,
    saved: false, attempt, recovery, ...(recovery === "ready" ? { feedbackSource: "refresh" } : {}) };
  const forbidden = () => { throw new Error("Write action must not run in read-only proof"); };
  const code = ts.transpileModule(readFileSync(new URL("../../../../src/components/jobs/WorkOrderPane.tsx", import.meta.url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  runInNewContext(code, {
    module: compiled, exports: compiled.exports, navigator,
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
        useEffect() {},
      };
      if (name === "react/jsx-runtime") return ReactJsx;
      if (name === "@/components/ui/Button") return {
        Button(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { "data-testid"?: string }) {
          if (props["data-testid"] && props.onClick) {
            handlers.set(props["data-testid"], () => props.onClick!({} as React.MouseEvent<HTMLButtonElement>));
          }
          return React.createElement("button", props);
        },
      };
      if (name === "@/features/jobs/work-orders-domain") return domain;
      if (name === "@/features/jobs/actions") return {
        createWorkOrderAction: forbidden, updateWorkOrderAction: forbidden,
        setWorkOrderAssigneesAction: forbidden, setWorkOrderStatusAction: forbidden,
        setWorkOrderDependenciesAction: forbidden, setJobWorkOrderDependenciesAction: forbidden,
        refetchJobWorkOrdersAction: () => { reads++; return reply(); },
      };
      throw new Error("Unexpected runtime import " + name);
    },
  });
  const Pane = compiled.exports.WorkOrderPane as React.ComponentType<{
    jobId: string; workOrderId: string | null; projection: JobWorkOrdersProjection;
    jobDependenciesOnly: boolean; onReceive: (next: JobWorkOrdersProjection) => void;
  }>;
  function render() {
    cursor = 0;
    handlers.clear();
    return renderToStaticMarkup(React.createElement(Pane, {
      jobId: "job", workOrderId: "order", projection: currentProjection, jobDependenciesOnly,
      onReceive: next => { currentProjection = next; },
    }));
  }
  render();
  slots[2] = seed;
  const prefix = jobDependenciesOnly ? "job-work-order-dependencies" : "work-order";
  return {
    navigator, render, reads: () => reads, lane: () => slots[2], seed,
    setReply: (next: typeof reply) => { reply = next; },
    freshProjection: () => { currentProjection = { ...projection }; },
    click() {
      const handler = handlers.get(`${prefix}-refetch`);
      assert.ok(handler, "Existing explicit read control remains available");
      handler();
    },
  };
}

const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

for (const dependencies of [false, true]) {
  for (const recovery of ["stale", "ready"] as const) {
    test(`known-offline ${recovery} read preserves lane and requires manual retry (${dependencies})`, async () => {
      const f = fixture(dependencies, recovery);
      f.render();
      f.click();
      f.click();
      assert.equal(f.reads(), 0, "Known offline must stop before acquiring or reading");
      assert.equal(f.lane(), f.seed, "Offline feedback cannot alter recovery, attempt, draft or error");
      const offline = f.render();
      assert.match(offline, /role="status"/);
      assert.match(offline, /Du verkar vara offline/);
      assert.match(offline, /Referens: original-reference/);
      assert.doesNotMatch(offline, /Aktuella uppgifter är hämtade|Hämtar aktuella uppgifter/);
      if (recovery === "stale") assert.match(offline, /Original stale error/);
      f.navigator.onLine = true;
      await settle();
      assert.equal(f.reads(), 0, "Reconnection does not replay the read");
      let release!: (value: ReadResult) => void;
      f.setReply(() => new Promise(resolve => { release = resolve; }));
      f.click();
      f.click();
      assert.equal(f.reads(), 1, "Original synchronous lock still prevents duplicate reads");
      const pending = f.render();
      assert.match(pending, /Hämtar aktuella uppgifter/);
      assert.doesNotMatch(pending, /Du verkar vara offline|Original stale error/);
      release({ ok: false, message: "Synthetic read failed" });
      await settle();
      const failed = f.render();
      assert.match(failed, /Synthetic read failed/);
      assert.match(failed, /Referens: original-reference/);
      assert.doesNotMatch(failed, /Du verkar vara offline|Aktuella uppgifter är hämtade/);
      f.setReply(async () => ({ ok: true, projection }));
      f.click();
      await settle();
      assert.equal(f.reads(), 2);
      assert.match(f.render(), /Aktuella uppgifter är hämtade/);
      assert.doesNotMatch(f.render(), /Synthetic read failed|Du verkar vara offline/);
    });
  }
  test(`fresh projection discards prior offline status (${dependencies})`, () => {
    const f = fixture(dependencies, "stale");
    f.render();
    f.click();
    assert.match(f.render(), /Du verkar vara offline/);
    f.freshProjection();
    assert.doesNotMatch(f.render(), /Du verkar vara offline/);
    assert.equal(f.reads(), 0);
  });
}

// Full real component and pure domain; seeded recovery plus inert hooks/actions only.
// This source does not prove browser focus, native events or an actual read/save.
