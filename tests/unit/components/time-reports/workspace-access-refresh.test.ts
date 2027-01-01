/** Actual client controllers; all action/read/navigation/DOM boundaries are inert. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import type { AnnotationInput, ReportInput, TimeReport, TimeReportQuery, TimeReportReadResult, TimeReportMutationResult } from "@/features/time-reports/types";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const jsx = require("react/jsx-runtime");
const root = new URL("../../../../src/", import.meta.url);
type Element = { type: unknown; key?: unknown; props: Record<string, unknown> };
type Component = (props: Record<string, unknown>) => unknown;
function call<T = unknown>(fn: unknown, ...args: unknown[]): T {
  assert.equal(typeof fn, "function");
  return (fn as (...args: unknown[]) => T)(...args);
}
function nodes(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Element;
  return [node, ...nodes(node.props.children)];
}
function words(value: unknown): string {
  if (Array.isArray(value)) return value.map(words).join("");
  if (typeof value === "string" || typeof value === "number") return String(value);
  return value && typeof value === "object" && "props" in value ? words((value as Element).props.children) : "";
}
function button(tree: unknown, label: string) {
  const found = nodes(tree).filter(node => node.type === "button" && words(node) === label);
  assert.equal(found.length, 1, label);
  return found[0];
}
function textarea(tree: unknown) {
  const found = nodes(tree).filter(node => node.type === "textarea");
  assert.equal(found.length, 1);
  return found[0];
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function compile(file: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const sandboxModule = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(readFileSync(new URL(file, root), "utf8"), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  runInNewContext(output, { module: sandboxModule, exports: sandboxModule.exports, AbortController, ...globals,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), `Closed inert dependency: ${name}`);
      return imports[name];
    },
  }, { timeout: 1000 });
  return sandboxModule.exports;
}
const zone = compile("features/scheduling/time-zone.ts", {});
const validation = compile("features/time-reports/validation.ts", { "@/features/scheduling/time-zone": zone });
const domain = compile("features/time-reports/domain.ts", { "@/features/scheduling/time-zone": zone, "./validation": validation });
const attemptState = compile("features/time-reports/action-state.ts", {
  "./domain": domain, "./validation": validation, "@/features/scheduling/time-zone": zone,
});
function Dialog() { return null; }
function Form() { return null; }
function Entry() { return null; }
function Review() { return null; }
function Personal() { return null; }
function Links() { return null; }
const failed: TimeReportReadResult = { ok: false, status: "error", code: "ACCESS_DENIED", message: "UNSAFE_READ_DETAIL" };
const report: TimeReport = { id: "report-one", userId: "subject-one", date: "2026-12-28", minutes: 60,
  note: "SERVER_REPORT_NOTE", bookingId: null, jobId: null, status: "submitted", bookedMinutesAtFiling: null,
  reviewNote: "SERVER_REVIEW_NOTE", reviewRevision: 1, reviewedBy: "SERVER_REVIEWER", reviewedAt: null,
  createdAt: "2026-12-28T12:00:00Z", personLabel: "SERVER_PERSON_LABEL", jobLabel: "SERVER_JOB_LABEL" };
function success(rows: readonly TimeReport[] = [report], canReview = true): TimeReportReadResult {
  return { ok: true, status: "success", data: { userId: "actor-one", canReportOwn: true, canReview,
    weekStart: "2026-12-28", reports: rows, bookedDates: [], jobs: [{ id: "job-one", label: "OLD_JOB_LABEL" }],
    people: [{ id: "subject-one", label: "OLD_PERSON_LABEL" }], bookings: [], prefill: null,
    totalMinutes: 60, missingDates: [], byPerson: [], byJob: [] } };
}
function mount(name: string, props: Record<string, unknown>, actions: Record<string, unknown> = {}) {
  const slots: unknown[] = [];
  let cursor = 0;
  let ids = 0;
  let refreshed = 0;
  let confirmResult = false;
  let confirmations = 0;
  const listeners = new Set<(event: { preventDefault(): void }) => void>();
  const hooks = {
    useState<T>(initial: T | (() => T)) {
      const slot = cursor++;
      if (!(slot in slots)) slots[slot] = typeof initial === "function" ? (initial as () => T)() : initial;
      return [slots[slot] as T, (value: T | ((old: T) => T)) => {
        slots[slot] = typeof value === "function" ? (value as (old: T) => T)(slots[slot] as T) : value;
      }] as const;
    },
    useRef<T>(initial: T) {
      const slot = cursor++;
      if (!(slot in slots)) slots[slot] = { current: initial };
      return slots[slot] as { current: T };
    },
    useId() { const slot = cursor++; if (!(slot in slots)) slots[slot] = `synthetic-${slot}`; return slots[slot]; },
    useEffect() { /* Effects/focus/physical DOM are covered by the separate mounted proof. */ },
  };
  const inertActions = { readTimeReportsAction: () => { throw new Error("REAL_READ_FORBIDDEN"); },
    fileTimeReportAction: () => { throw new Error("REAL_FILE_FORBIDDEN"); },
    annotateTimeReportAction: () => { throw new Error("REAL_ANNOTATE_FORBIDDEN"); }, ...actions };
  const exports = compile(`components/time-reports/${name}.tsx`, {
    react: hooks, "react/jsx-runtime": jsx,
    "next/navigation": { useRouter: () => ({ refresh: () => { refreshed++; } }) },
    "@/components/crm/Dialog": { Dialog },
    "@/features/time-reports/actions": inertActions,
    "@/features/time-reports/validation": validation,
    "@/features/time-reports/action-state": attemptState,
    "@/features/time-reports/domain": domain,
    "./TimeReportForm": { TimeReportForm: Form, timeReportButtonClass: "control", timeReportFieldClass: "field" },
    "./TimeReportEntry": { TimeReportEntry: Entry },
    "./TimeReportReview": { TimeReportReview: Review },
    "./PersonalTimesheet": { PersonalTimesheet: Personal, TimeReportLinks: Links },
  }, { crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    window: { confirm: () => { confirmations++; return confirmResult; },
      addEventListener: (_name: string, fn: (event: { preventDefault(): void }) => void) => listeners.add(fn),
      removeEventListener: (_name: string, fn: (event: { preventDefault(): void }) => void) => listeners.delete(fn) } });
  const component = exports[name] as Component;
  return { props, render() { cursor = 0; return component(props); },
    ids: () => ids, refreshed: () => refreshed, confirmations: () => confirmations,
    confirm: (value: boolean) => { confirmResult = value; } };
}
function marker(tree: unknown, type: unknown) {
  const found = nodes(tree).filter(node => node.type === type);
  assert.equal(found.length, 1);
  return found[0];
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test("current denial retains the entry owner and removes stale controls; own recovery strips review filters", async () => {
  const queue = [deferred<TimeReportReadResult>(), deferred<TimeReportReadResult>()];
  const queries: TimeReportQuery[] = [];
  const h = mount("TimeReportWorkspace", { initial: success(), initialQuery: { weekStart: "2026-12-28", mode: "review", personId: "subject-one", jobId: "job-one" },
    readAction: (query: TimeReportQuery) => { queries.push(query); return queue[queries.length - 1].promise; } });
  let tree = h.render();
  const oldEntry = marker(tree, Entry);
  call(button(tree, "Uppdatera").props.onClick);
  queue[0].resolve(failed); await queue[0].promise; await flush();
  tree = h.render();
  const retained = marker(tree, Entry);
  assert.equal(retained.type, oldEntry.type);
  assert.equal(retained.props.accessDenied, true);
  assert.doesNotMatch(words(tree), /OLD_PERSON_LABEL|OLD_JOB_LABEL/);
  assert.equal(nodes(tree).some(node => node.props.role === "tab"), false);
  const check = call<Promise<string>>(retained.props.onCheckAccess, new AbortController().signal);
  queue[1].resolve(success([], false)); await check;
  tree = h.render();
  assert.equal(marker(tree, Entry).props.accessDenied, false);
  assert.deepEqual(JSON.parse(JSON.stringify(queries[1])), { weekStart: "2026-12-28", mode: "own" });
});

test("review recovery is exact-target and newer records stay redacted without replacing the selected owner", async () => {
  const queue: Array<ReturnType<typeof deferred<TimeReportReadResult>>> = [];
  const queries: TimeReportQuery[] = [];
  const h = mount("TimeReportWorkspace", { initial: success(), initialQuery: { weekStart: "2026-12-28", mode: "review" },
    readAction: (query: TimeReportQuery) => { queries.push(query); const item = deferred<TimeReportReadResult>(); queue.push(item); return item.promise; } });
  let tree = h.render();
  const row = nodes(tree).find(node => node.type === "button" && words(node) === "Granska" && node.props.role === undefined);
  assert.ok(row); call(row.props.onClick); tree = h.render();
  const original = marker(tree, Review);
  call(button(tree, "Uppdatera").props.onClick);
  queue[0].resolve(failed); await queue[0].promise; await flush(); tree = h.render();
  const denied = marker(tree, Review);
  assert.equal(denied.key, original.key);
  assert.equal(denied.props.report, original.props.report);
  assert.equal(denied.props.accessDenied, true);
  const newer = call<Promise<string>>(denied.props.onCheckAccess, new AbortController().signal);
  queue[1].resolve(success([{ ...report, reviewRevision: 2, reviewNote: "NEW_SERVER_NOTE" }]));
  assert.equal(await newer, "changed"); tree = h.render();
  assert.equal(marker(tree, Review).props.report, original.props.report);
  assert.equal(marker(tree, Review).props.accessDenied, true);
  assert.equal(marker(tree, Review).props.canReconcile, true);
  assert.deepEqual(JSON.parse(JSON.stringify(queries[1])), { weekStart: "2026-12-28", mode: "review", personId: report.userId });
  const current = call<Promise<string>>(marker(tree, Review).props.onCheckAccess, new AbortController().signal);
  queue[2].resolve(success()); assert.equal(await current, "current"); tree = h.render();
  assert.equal(marker(tree, Review).props.accessDenied, false);
});

test("aborted, missing and superseded selected checks cannot regrant", async () => {
  const queue: Array<ReturnType<typeof deferred<TimeReportReadResult>>> = [];
  const h = mount("TimeReportWorkspace", { initial: success(), initialQuery: { weekStart: "2026-12-28", mode: "review" },
    readAction: () => { const item = deferred<TimeReportReadResult>(); queue.push(item); return item.promise; } });
  let tree = h.render();
  call(nodes(tree).find(node => node.type === "button" && words(node) === "Granska" && node.props.role === undefined)!.props.onClick);
  tree = h.render();
  call(button(tree, "Uppdatera").props.onClick); queue[0].resolve(failed); await queue[0].promise; await flush(); tree = h.render();
  const controller = new AbortController();
  const aborted = call<Promise<string>>(marker(tree, Review).props.onCheckAccess, controller.signal);
  controller.abort(); queue[1].resolve(success()); assert.equal(await aborted, "superseded"); tree = h.render();
  assert.equal(marker(tree, Review).props.accessDenied, true);
  const missing = call<Promise<string>>(marker(tree, Review).props.onCheckAccess, new AbortController().signal);
  queue[2].resolve(success([])); assert.equal(await missing, "unavailable"); tree = h.render();
  const old = call<Promise<string>>(marker(tree, Review).props.onCheckAccess, new AbortController().signal);
  call(button(tree, "Uppdatera").props.onClick);
  queue[4].resolve(failed); await queue[4].promise; await flush(); queue[3].resolve(success()); assert.equal(await old, "superseded");
  tree = h.render(); assert.equal(marker(tree, Review).props.accessDenied, true);
  assert.equal(marker(tree, Review).props.canReconcile, false);
});

test("entry preserves a local draft through denial and keeps modal-internal read recovery", async () => {
  const h = mount("TimeReportEntry", { accessDenied: false, onCheckAccess: async () => "unavailable" });
  call(button(h.render(), "Ny tidrapport").props.onClick);
  let tree = h.render();
  call(marker(tree, Form).props.onChange, { date: "2026-12-28", hours: "1", note: "LOCAL_ENTRY_DRAFT" });
  tree = h.render(); const oldDraft = marker(tree, Form).props.draft;
  h.props.accessDenied = true; tree = h.render();
  assert.equal(marker(tree, Form).props.draft, oldDraft);
  assert.equal(marker(tree, Form).props.accessDenied, true);
  assert.equal(nodes(tree).some(node => node.props["data-testid"] === "new-time-report"), false);
  assert.equal(button(tree, "Kontrollera åtkomst").props.disabled, false);
  call(marker(tree, Dialog).props.onClose); tree = h.render();
  assert.match(words(tree), /osparade ändringar/);
  call(button(tree, "Fortsätt redigera").props.onClick);
  assert.equal(marker(h.render(), Form).props.draft, oldDraft);
});

test("entry pending denial and unknown retry preserve the child-created immutable request", async () => {
  const first = deferred<TimeReportMutationResult>(), retry = deferred<TimeReportMutationResult>();
  const requests: ReportInput[] = [];
  const h = mount("TimeReportEntry", { accessDenied: false, onCheckAccess: async () => "current" }, {
    fileTimeReportAction: (request: ReportInput) => { requests.push(request); return requests.length === 1 ? first.promise : retry.promise; },
  });
  call(button(h.render(), "Ny tidrapport").props.onClick);
  call(marker(h.render(), Form).props.onChange, { date: "2026-12-28", hours: "1", note: "LOCAL_ENTRY_DRAFT" });
  const sending = call<Promise<void>>(marker(h.render(), Form).props.onSubmit);
  h.props.accessDenied = true; let tree = h.render();
  assert.equal(marker(tree, Dialog).props.busy, true);
  call(marker(tree, Dialog).props.onClose); assert.equal(marker(h.render(), Dialog).props.open, true);
  first.resolve({ status: "error", code: "SERVER_ERROR", message: "Synthetic unknown", uncertain: true }); await sending;
  tree = h.render(); assert.equal(marker(tree, Dialog).props.busy, true);
  assert.equal(button(tree, "Kontrollera åtkomst").props.disabled, false);
  call(button(tree, "Kontrollera åtkomst").props.onClick); await flush();
  assert.equal(requests.length, 1);
  h.props.accessDenied = false;
  const repeated = call<Promise<void>>(marker(h.render(), Form).props.onRetry);
  assert.equal(requests.length, 2); assert.equal(requests[1], requests[0]); assert.equal(h.ids(), 1);
  retry.resolve({ status: "success", reportId: "synthetic-confirmed" }); await repeated;
  assert.equal((marker(h.render(), Form).props.state as { status: string }).status, "confirmed");
});

test("form redacts stored selectors but retains its local note node and stops denied handlers", () => {
  let changes = 0, submissions = 0;
  const draft = { date: "2026-12-28", hours: "1", note: "LOCAL_NOTE", bookingId: null, jobId: "old-job" };
  const h = mount("TimeReportForm", { draft, state: { status: "draft" }, jobs: [{ id: "old-job", label: "OLD_JOB_LABEL" }],
    onChange: () => { changes++; }, onSubmit: () => { submissions++; }, onRetry: () => { submissions++; } });
  const original = h.render(); assert.match(words(original), /OLD_JOB_LABEL/);
  h.props.accessDenied = true; const denied = h.render();
  assert.equal((denied as Element).type, (original as Element).type);
  assert.equal(textarea(denied).type, textarea(original).type);
  assert.equal(textarea(denied).props.value, "LOCAL_NOTE");
  assert.doesNotMatch(words(denied), /OLD_JOB_LABEL/);
  call(textarea(denied).props.onChange, { target: { value: "BAD" } });
  call((denied as Element).props.onSubmit, { preventDefault() {} });
  assert.equal(changes + submissions, 0);
});

test("review withholds server facts and unedited text while preserving changed and cleared local notes", () => {
  for (const edited of [null, "LOCAL_REVIEW_DRAFT", ""] as const) {
    const h = mount("TimeReportReview", { report, canReview: true, accessDenied: false });
    if (edited !== null) call(textarea(h.render()).props.onChange, { target: { value: edited } });
    const original = h.render(); h.props.accessDenied = true; const denied = h.render();
    assert.equal(textarea(denied).type, textarea(original).type);
    assert.equal(textarea(denied).props.value, edited ?? "");
    assert.equal(textarea(denied).props.disabled, true);
    assert.doesNotMatch(words(denied), /SERVER_REPORT_NOTE|SERVER_PERSON_LABEL|SERVER_REVIEWER/);
    assert.equal(nodes(denied).some(node => node.type === Links), false);
  }
});

test("review unknown has internal recovery and explicitly retries only the same frozen attempt", async () => {
  const first = deferred<TimeReportMutationResult>(), retry = deferred<TimeReportMutationResult>();
  const requests: AnnotationInput[] = [];
  const h = mount("TimeReportReview", { report, canReview: true, accessDenied: false, canReconcile: false,
    onCheckAccess: async () => "changed", onAnnotate: (request: AnnotationInput) => { requests.push(request); return requests.length === 1 ? first.promise : retry.promise; } });
  call(textarea(h.render()).props.onChange, { target: { value: "LOCAL_REVIEW_DRAFT" } });
  const form = nodes(h.render()).find(node => node.type === "form")!;
  const sending = call<Promise<void>>(form.props.onSubmit, { preventDefault() {} });
  h.props.accessDenied = true; h.render();
  first.resolve({ status: "error", code: "SERVER_ERROR", message: "Synthetic unknown", uncertain: true }); await sending;
  let tree = h.render();
  assert.equal(button(tree, "Försök igen med samma försök").props.disabled, true);
  assert.equal(button(tree, "Kontrollera åtkomst").props.disabled, false);
  call(button(tree, "Kontrollera åtkomst").props.onClick); await flush();
  tree = h.render(); assert.equal(button(tree, "Försök igen med samma försök").props.disabled, true, "Read callback alone is insufficient");
  h.props.canReconcile = true; tree = h.render();
  const repeated = call<Promise<void>>(button(tree, "Försök igen med samma försök").props.onClick);
  call(button(tree, "Försök igen med samma försök").props.onClick);
  assert.equal(requests.length, 2); assert.equal(requests[1], requests[0]); assert.equal(requests[1].expectedRevision, 1); assert.equal(h.ids(), 1);
  retry.resolve({ status: "error", code: "SERVER_ERROR", message: "Synthetic unknown", uncertain: true }); await repeated;
  assert.equal(button(h.render(), "Försök igen med samma försök").props.disabled, true, "Fresh check is consumed once");
});

test("newer-record adoption asks the same discard question and cancel retains a cleared note", () => {
  let refreshed = 0;
  const h = mount("TimeReportReview", { report, canReview: true, accessDenied: false, canReconcile: true, onRefresh: () => { refreshed++; } });
  call(textarea(h.render()).props.onChange, { target: { value: "" } });
  h.props.accessDenied = true; let tree = h.render();
  h.confirm(false); call(button(tree, "Läs in aktuella uppgifter").props.onClick);
  assert.equal(refreshed, 0); assert.equal(textarea(h.render()).props.value, "");
  h.confirm(true); tree = h.render(); call(button(tree, "Läs in aktuella uppgifter").props.onClick);
  assert.equal(refreshed, 1); assert.equal(h.confirmations(), 2);
});


test("initial denied review has a reachable explicit own read with no filters and no duplicate request", async () => {
  const read = deferred<TimeReportReadResult>();
  const queries: TimeReportQuery[] = [];
  const h = mount("TimeReportWorkspace", { initial: failed,
    initialQuery: { weekStart: "2026-12-28", mode: "review", personId: "stale-person", jobId: "stale-job" },
    readAction: (query: TimeReportQuery) => { queries.push(query); return read.promise; } });
  let tree = h.render();
  assert.equal(nodes(tree).some(node => node.type === Entry), false);
  const retry = button(tree, "Kontrollera åtkomst till min vecka");
  call(retry.props.onClick); call(retry.props.onClick);
  assert.equal(queries.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(queries[0])), { weekStart: "2026-12-28", mode: "own" });
  const current = success([], false);
  assert.ok(current.ok);
  read.resolve({ ...current, data: { ...current.data, jobs: [], people: [] } });
  await read.promise; await flush(); tree = h.render();
  assert.equal(marker(tree, Entry).props.accessDenied, false);
  assert.equal(nodes(tree).some(node => node.props.role === "tab"), false);
  assert.doesNotMatch(words(tree), /OLD_PERSON_LABEL|OLD_JOB_LABEL/);
});

test("lost review permission recovers own mode without rebinding a retained entry to another actor", async () => {
  for (const actor of ["actor-one", "different-actor"]) {
    const queue = [deferred<TimeReportReadResult>(), deferred<TimeReportReadResult>()];
    const queries: TimeReportQuery[] = [];
    const h = mount("TimeReportWorkspace", { initial: success(),
      initialQuery: { weekStart: "2026-12-28", mode: "review", personId: "stale-person", jobId: "stale-job" },
      readAction: (query: TimeReportQuery) => { queries.push(query); return queue[queries.length - 1].promise; } });
    let tree = h.render();
    call(button(tree, "Uppdatera").props.onClick);
    queue[0].resolve(failed); await queue[0].promise; await flush(); tree = h.render();
    assert.equal(marker(tree, Entry).props.accessDenied, true);
    assert.equal(marker(tree, Dialog).props.open, false);
    call(button(tree, "Kontrollera åtkomst till min vecka").props.onClick);
    const current = success([], false); assert.ok(current.ok);
    queue[1].resolve({ ...current, data: { ...current.data, userId: actor, jobs: [], people: [] } });
    await queue[1].promise; await flush(); tree = h.render();
    assert.deepEqual(JSON.parse(JSON.stringify(queries[1])), { weekStart: "2026-12-28", mode: "own" });
    assert.equal(marker(tree, Entry).props.accessDenied, actor !== "actor-one");
    assert.doesNotMatch(words(tree), /OLD_PERSON_LABEL|OLD_JOB_LABEL/);
    assert.equal(nodes(tree).some(node => node.props.role === "tab"), false);
    const personal = marker(tree, Personal);
    assert.equal((personal.props.result as TimeReportReadResult).ok, true, "Fresh own result is a read, not old-attempt authority");
  }
});
