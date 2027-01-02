import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import React from "react";
import ts from "typescript";

const root = new URL("../../../../", import.meta.url);
type Row = Record<string, unknown>;
type Result = { rows: Row[]; error: string | null; followUpsUnavailable?: boolean };
type ViewProps = { rows: readonly Row[]; loadError: string | null; followUpsUnavailable?: boolean; canStartQuoteFromCalculation: boolean };
const forbidden = () => { throw new Error("An inert presentation test cannot cross this boundary"); };

function load(path: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const filename = fileURLToPath(new URL(path, root));
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  const context = vm.createContext({ ...globals, module: compiled, exports: compiled.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only explicit inert dependencies are allowed");
      return imports[name];
    },
  });
  new vm.Script(code).runInContext(context, { timeout: 1000 });
  return compiled.exports;
}

const business = load("src/lib/datetime/business-date.ts", {});
const dates = load("src/features/quotes/follow-up-dates.ts", { "@/lib/datetime/business-date": business });
const reader = load("src/features/quotes/read.ts", {
  "@/server/db/supabase-server-client": { createSupabaseServerClient: forbidden },
  "@/lib/money": { isDeductionClassification: forbidden, isVatType: forbidden },
  "@/lib/quote-snapshot": { adaptQuoteTaxSnapshot: forbidden },
  "@/server/storage/lifecycle": { isAccessEligibleLifecycle: forbidden },
  "@/server/read-models/pagination": load("src/server/read-models/pagination.ts", {}),
  "./terminal-status": load("src/features/quotes/terminal-status.ts", {}),
  "./follow-up-dates": dates,
}).readQuoteList as (deps: { client: unknown }) => Promise<Result>;

function records(count = 1, status = "sent") {
  const today = (business.stockholmBusinessDate as (now: Date) => string)(new Date());
  const earlier = new Date(`${today}T12:00:00Z`);
  earlier.setUTCDate(earlier.getUTCDate() - 2);
  const roots = Array.from({ length: count }, (_, index) => ({
    id: `synthetic-quote-${index}`, updated_at: "synthetic-order", customers: { display_name: "Synthetic" },
  }));
  return {
    quotes: roots,
    quote_versions: roots.map((row) => ({ id: `version-${row.id}`, quote_id: row.id, version_number: 1, status, quote_number: null })),
    quote_follow_ups: roots.map((row) => ({ quote_id: row.id, due_date: earlier.toISOString().slice(0, 10), status: "open" })),
    quote_lost_reasons: [],
  } as Record<string, Row[]>;
}

function client(data: Record<string, Row[]>, fault?: { table: string; batch?: number; throws?: boolean }) {
  let followUpBatch = 0;
  return {
    rpc: forbidden,
    from(table: string) {
      assert.ok(Object.hasOwn(data, table));
      let ids: readonly string[] | undefined;
      let column = "";
      let bounds = [0, 499];
      const query = {
        select() { return query; }, is() { return query; }, eq() { return query; }, order() { return query; },
        in(name: string, values: readonly string[]) { column = name; ids = [...values]; return query; },
        range(from: number, to: number) { bounds = [from, to]; return query; },
        then(resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve().then(() => {
            if (table === "quote_follow_ups") followUpBatch += 1;
            if (fault?.table === table && (fault.batch === undefined || fault.batch === followUpBatch)) {
              if (fault.throws) throw new Error("unsafe synthetic detail");
              return { data: null, error: { message: "unsafe synthetic detail" } };
            }
            const rows = data[table].filter((row) => !ids || ids.includes(String(row[column])));
            return { data: rows.slice(bounds[0], bounds[1] + 1), error: null };
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test("a healthy follow-up projection and a successful empty read remain distinct from unavailable", async () => {
  const data = records();
  const healthy = await reader({ client: client(data) });
  assert.equal(healthy.error, null);
  assert.equal(healthy.followUpsUnavailable, undefined);
  assert.equal(healthy.rows[0].has_open_follow_up, true);
  assert.equal(healthy.rows[0].overdue_follow_up, true);
  data.quote_follow_ups = [];
  const empty = await reader({ client: client(data) });
  assert.equal(empty.followUpsUnavailable, undefined);
  assert.equal(empty.rows[0].has_open_follow_up, false);
  assert.equal(empty.rows[0].overdue_follow_up, false);
});

for (const batch of [1, 2]) for (const throws of [false, true]) {
  test(`follow-up batch ${batch} ${throws ? "rejection" : "error"} preserves ordinary rows and withholds every partial flag`, async () => {
    const data = records(51);
    const healthy = await reader({ client: client(data) });
    const unavailable = await reader({ client: client(data, { table: "quote_follow_ups", batch, throws }) });
    assert.equal(unavailable.error, null);
    assert.equal(unavailable.followUpsUnavailable, true);
    assert.equal(unavailable.rows.length, 51);
    assert.ok(unavailable.rows.every((row) => row.has_open_follow_up === false && row.overdue_follow_up === false));
    const ordinary = (rows: readonly Row[]) => rows.map((row) => {
      const copy = { ...row };
      delete copy.has_open_follow_up;
      delete copy.overdue_follow_up;
      return copy;
    });
    assert.deepEqual(JSON.parse(JSON.stringify(ordinary(unavailable.rows))), JSON.parse(JSON.stringify(ordinary(healthy.rows))));
    assert.ok(!JSON.stringify(unavailable).includes("unsafe synthetic detail"));
    const recovered = await reader({ client: client(data) });
    assert.equal(recovered.followUpsUnavailable, undefined);
    assert.ok(recovered.rows.every((row) => row.has_open_follow_up === true && row.overdue_follow_up === true));
  });
}

for (const table of ["quotes", "quote_versions"]) for (const throws of [false, true]) {
  test(`${table} ${throws ? "rejection" : "error"} retains the existing whole-list failure`, async () => {
    const result = await reader({ client: client(records(), { table, throws }) });
    assert.equal(result.rows.length, 0);
    assert.equal(result.error, "Ett tillfälligt fel inträffade. Försök igen om en stund.");
    assert.equal(result.followUpsUnavailable, undefined);
  });
}

test("terminal follow-ups and genuinely empty roots keep their existing successful behavior", async () => {
  for (const status of ["accepted", "lost", "rejected", "expired", "superseded"]) {
    const result = await reader({ client: client(records(1, status)) });
    assert.equal(result.followUpsUnavailable, undefined);
    assert.equal(result.rows[0].latest_status, status);
    assert.equal(result.rows[0].has_open_follow_up, false);
    assert.equal(result.rows[0].overdue_follow_up, false);
  }
  const empty = await reader({ client: client(records(0)) });
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.error, null);
  assert.equal(empty.followUpsUnavailable, undefined);
});

type Frame = { values: unknown[]; cursor: number };
type Node = { type: string; props: Record<string, unknown>; text: string };
function view(initial: ViewProps) {
  let props = initial;
  let frame: Frame | null = null;
  const frames = new Map<string, Frame>();
  let effects: (() => void)[] = [];
  let transitions: (() => void)[] = [];
  const navigator = { onLine: true };
  const refreshCalls: unknown[][] = [];
  const hooks = {
    ...React,
    useState(initialValue: unknown): [unknown, (next: unknown) => void] {
      assert.ok(frame);
      const owner = frame, index = owner.cursor++;
      if (!Object.hasOwn(owner.values, index)) owner.values[index] = typeof initialValue === "function" ? initialValue() : initialValue;
      return [owner.values[index], (next) => {
        owner.values[index] = typeof next === "function" ? next(owner.values[index]) : next;
      }];
    },
    useRef(initialValue: unknown) {
      assert.ok(frame);
      const index = frame.cursor++;
      if (!Object.hasOwn(frame.values, index)) frame.values[index] = { current: initialValue };
      return frame.values[index];
    },
    useEffect(effect: () => void, deps: readonly unknown[]) {
      assert.ok(frame);
      const index = frame.cursor++;
      const previous = frame.values[index] as readonly unknown[] | undefined;
      if (!previous || deps.some((value, offset) => !Object.is(value, previous[offset]))) effects.push(effect);
      frame.values[index] = deps;
    },
    useTransition() {
      const [pending, setPending] = hooks.useState(false);
      return [pending, (callback: () => void) => { setPending(true); callback(); transitions.push(() => setPending(false)); }];
    },
  };
  const globals = { React: hooks, navigator };
  const button = load("src/components/ui/Button.tsx", {}, globals);
  const component = load("src/components/quotes/QuoteList.tsx", {
    react: hooks, "@/components/ui/Button": button, "next/link": { default: "a" },
    "next/navigation": { useRouter: () => ({ refresh: (...args: unknown[]) => { refreshCalls.push(args); } }) },
    "./StatusBadge": { StatusBadge: () => React.createElement("span") },
    "./status": { lostOutcomeLabel: () => "Synthetic outcome", lostCategoryLabel: () => "Synthetic category", followUpToneLabel: () => "Overdue", followUpToneColor: () => "" },
  }, globals).QuoteList as (value: ViewProps) => unknown;
  function invoke(fn: (input: Record<string, unknown>) => unknown, input: Record<string, unknown>, key: string, visited: Set<string>) {
    visited.add(key);
    if (!frames.has(key)) frames.set(key, { values: [], cursor: 0 });
    const previous = frame;
    frame = frames.get(key)!; frame.cursor = 0;
    try { return fn(input); } finally { frame = previous; }
  }
  function render() {
    const nodes: Node[] = [], visited = new Set<string>();
    effects = [];
    function walk(value: unknown, key: string): string {
      if (value === null || value === undefined || typeof value === "boolean") return "";
      if (typeof value === "string" || typeof value === "number") return String(value);
      if (Array.isArray(value)) return value.map((child, index) => walk(child, `${key}.${index}`)).join("");
      assert.ok(React.isValidElement<Record<string, unknown>>(value));
      if (value.type === React.Fragment) return walk(value.props.children, `${key}.fragment`);
      if (typeof value.type === "function") return walk(invoke(value.type as (input: Record<string, unknown>) => unknown, value.props, key, visited), `${key}.view`);
      assert.equal(typeof value.type, "string");
      const node = { type: value.type as string, props: value.props, text: "" }; nodes.push(node);
      node.text = walk(value.props.children, `${key}.children`);
      return node.text;
    }
    walk(invoke(component as unknown as (input: Record<string, unknown>) => unknown, props as unknown as Record<string, unknown>, "root", visited), "view");
    for (const key of frames.keys()) if (!visited.has(key)) frames.delete(key);
    for (const effect of effects) effect();
    return nodes;
  }
  function find(nodes: Node[], id: string) {
    const matches = nodes.filter((node) => node.props["data-testid"] === id);
    assert.equal(matches.length, 1, id); return matches[0];
  }
  function click(nodes: Node[], id: string) {
    const node = find(nodes, id); assert.notEqual(node.props.disabled, true);
    assert.equal(typeof node.props.onClick, "function"); (node.props.onClick as () => void)();
  }
  return { render, find, click, navigator, refreshCalls,
    update(next: ViewProps) { props = next; },
    settle() { const pending = transitions; transitions = []; pending.forEach((finish) => finish()); },
  };
}

const visibleRows = [
  { id: "synthetic-sent", latest_status: "sent", has_open_follow_up: true, overdue_follow_up: true },
  { id: "synthetic-lost", latest_status: "lost", has_open_follow_up: false, overdue_follow_up: false, lost_reason: { outcome: "lost", category: "price" } },
];
const ready: ViewProps = { rows: visibleRows, loadError: null, canStartQuoteFromCalculation: false };
const count = (nodes: Node[], id: string) => nodes.filter((node) => node.props["data-testid"] === id).length;

test("unavailable follow-ups keep ordinary and status-only rows, suppress badges and disable unsupported choices", () => {
  const ui = view({ ...ready, followUpsUnavailable: true }); let nodes = ui.render();
  assert.equal(count(nodes, "quote-list-row"), 2);
  assert.equal(count(nodes, "quote-row-overdue-follow-up-badge"), 0);
  assert.equal(ui.find(nodes, "quote-filter-has-follow-up").props.disabled, true);
  assert.equal(ui.find(nodes, "quote-filter-overdue-follow-up").props.disabled, true);
  assert.equal(ui.find(nodes, "quote-list-error").text, "Uppföljningar kunde inte läsas in. Försök igen.");
  assert.equal(count(nodes, "quote-list-retry"), 1);
  (ui.find(nodes, "quote-status-filter").props.onChange as (event: unknown) => void)({ target: { value: "lost" } });
  nodes = ui.render(); assert.equal(count(nodes, "quote-list-lost-table"), 1);
  assert.ok(nodes.some((node) => node.text.includes("Synthetic category")));
});

for (const filter of ["has", "overdue"]) test(`selected ${filter} filter survives unavailable/recovery without an unsupported empty result`, () => {
  const ui = view(ready); let nodes = ui.render();
  const id = filter === "has" ? "quote-filter-has-follow-up" : "quote-filter-overdue-follow-up";
  ui.click(nodes, id); nodes = ui.render(); assert.equal(count(nodes, "quote-list-row"), 1);
  ui.update({ ...ready, followUpsUnavailable: true }); nodes = ui.render();
  assert.equal(ui.find(nodes, id).props["aria-pressed"], true);
  assert.notEqual(ui.find(nodes, id).props.disabled, true);
  assert.equal(count(nodes, "quote-list-row"), 0);
  assert.equal(count(nodes, "quote-list-empty"), 0);
  assert.equal(count(nodes, "quote-row-overdue-follow-up-badge"), 0);
  assert.equal(ui.refreshCalls.length, 0);
  ui.update(ready); nodes = ui.render();
  assert.equal(ui.find(nodes, id).props["aria-pressed"], true);
  assert.equal(count(nodes, "quote-list-row"), 1);
  ui.update({ ...ready, followUpsUnavailable: true }); nodes = ui.render();
  ui.click(nodes, id); nodes = ui.render(); assert.equal(count(nodes, "quote-list-row"), 2);
});

test("follow-up retry remains manual, offline-safe, same-tick guarded, pending and rearmed after settlement", () => {
  const ui = view({ ...ready, followUpsUnavailable: true }); let nodes = ui.render();
  assert.equal(ui.refreshCalls.length, 0);
  ui.navigator.onLine = false; ui.click(nodes, "quote-list-retry"); nodes = ui.render();
  assert.equal(ui.refreshCalls.length, 0);
  assert.ok(nodes.some((node) => node.text.includes("Du verkar vara offline.")));
  ui.navigator.onLine = true; assert.equal(ui.refreshCalls.length, 0);
  const retry = ui.find(nodes, "quote-list-retry").props.onClick as () => void;
  retry(); retry(); assert.equal(ui.refreshCalls.length, 1);
  assert.deepEqual(ui.refreshCalls[0], []);
  nodes = ui.render(); assert.equal(ui.find(nodes, "quote-list-retry").props.disabled, true);
  assert.ok(nodes.some((node) => node.text.includes("Läser uppföljningar igen…")));
  ui.settle(); nodes = ui.render(); assert.notEqual(ui.find(nodes, "quote-list-retry").props.disabled, true);
  assert.ok(nodes.some((node) => node.text.includes("Kunde fortfarande inte läsa uppföljningarna.")));
  ui.click(nodes, "quote-list-retry"); assert.equal(ui.refreshCalls.length, 2);
});

test("successful recovery removes unavailable feedback and a later unavailable episode starts clean", () => {
  const ui = view({ ...ready, followUpsUnavailable: true }); let nodes = ui.render();
  ui.navigator.onLine = false; ui.click(nodes, "quote-list-retry"); nodes = ui.render();
  assert.ok(nodes.some((node) => node.text.includes("Du verkar vara offline.")));
  ui.update(ready); nodes = ui.render(); assert.equal(count(nodes, "quote-list-error"), 0);
  ui.update({ ...ready, followUpsUnavailable: true }); nodes = ui.render();
  assert.equal(count(nodes, "quote-list-retry"), 1);
  assert.ok(!nodes.some((node) => node.text.includes("Du verkar vara offline.")));
  assert.equal(ui.refreshCalls.length, 0);
});
