/** Actual catalogue readers with fabricated PromiseLike queries; no SDK or service. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/features/pricing/read.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const generic = "Ett tillfälligt fel inträffade. Försök igen om en stund.";
const specs = [
  { fn: "readWorkRoles", table: "work_roles", active: true, key: "workRoles", primary: "display_name",
    columns: "id,write_revision,display_name,cost_rate_ore,sell_rate_ore,is_active" },
  { fn: "readArchivedWorkRoles", table: "work_roles", active: false, key: "workRoles", primary: "display_name",
    columns: "id,write_revision,display_name,cost_rate_ore,sell_rate_ore,is_active" },
  { fn: "readArticles", table: "articles", active: true, key: "articles", primary: "name",
    columns: "id,write_revision,name,sku,unit,unit_price_ore,is_active" },
  { fn: "readArchivedArticles", table: "articles", active: false, key: "articles", primary: "name",
    columns: "id,write_revision,name,sku,unit,unit_price_ore,is_active" },
] as const;
type Spec = typeof specs[number];
type Row = Record<string, unknown> & { id: string; write_revision: string; is_active: boolean };
type QueryResult = { data: unknown; error: unknown; count: unknown };
type ReadResult = { workRoles?: Row[]; articles?: Row[]; error: string | null };
type Request = {
  table: string;
  columns: string;
  exact: boolean;
  active: boolean | null;
  order: Array<{ name: string; ascending: boolean }>;
  range: [number, number] | null;
};
type Options = {
  count?: unknown;
  initial?: "error" | "throw" | "null" | "object" | "empty" | "duplicate" | "bad-id";
  later?: "error" | "throw" | "count" | "null" | "object" | "empty" | "short" | "duplicate" | "bad-id";
  replacePrefix?: boolean;
};

function rowsOf(spec: Spec, count: number): Row[] {
  return Array.from({ length: count }, (_, n) => ({
    id: `row-${String(n + 1).padStart(6, "0")}`,
    write_revision: String(n + 1), is_active: spec.active,
    name: "Synthetic equal name", display_name: "Synthetic equal name",
    sku: null, unit: null, unit_price_ore: 0, cost_rate_ore: 0, sell_rate_ore: 0,
    unselected: "SYNTHETIC_PRIVATE_SENTINEL",
  }));
}

function setup(spec: Spec, count: number, options: Options = {}) {
  const records = rowsOf(spec, count).reverse();
  const requests: Request[] = [];
  const factories: unknown[][] = [];
  const scoped = [...records, { ...rowsOf(spec, 1)[0], id: "opposite-state", is_active: !spec.active }];
  class Builder {
    readonly request: Request;
    constructor(table: string) {
      this.request = { table, columns: "", exact: false, active: null, order: [], range: null };
    }
    select(columns: string, value?: { count: string }) {
      this.request.columns = columns.replaceAll(" ", "");
      this.request.exact = value?.count === "exact";
      return this;
    }
    eq(name: string, value: boolean) {
      assert.equal(name, "is_active");
      this.request.active = value;
      return this;
    }
    order(name: string, value: { ascending: boolean }) {
      this.request.order.push({ name, ascending: value.ascending });
      return this;
    }
    range(from: number, to: number) {
      this.request.range = [from, to];
      return this;
    }
    result(): QueryResult {
      const request = this.request;
      requests.push({ ...request, order: [...request.order] });
      let ordered = scoped.filter(row => row.is_active === request.active);
      if (request.order.some(item => item.name === "id" && item.ascending)) {
        ordered = ordered.slice().sort((a, b) => a.id.localeCompare(b.id));
      }
      const initial = request.range === null;
      if (options.replacePrefix && !initial) ordered = [...ordered.slice(1), { ...ordered[0], id: "row-999999" }];
      const from = request.range?.[0] ?? 0;
      const to = request.range?.[1] ?? 999;
      const fields = request.columns.split(",");
      let data: unknown = ordered.slice(from, to + 1).map(row => Object.fromEntries(fields.map(field => [field, row[field]])));
      const fault = initial ? options.initial : from === 500 ? options.later : undefined;
      if (fault === "throw") throw new Error("SYNTHETIC_RAW_DO_NOT_DISPLAY");
      if (fault === "null") data = null;
      if (fault === "object") data = {};
      if (fault === "empty") data = [];
      if (fault === "short") data = (data as Row[]).slice(1);
      if (fault === "duplicate") {
        data = initial ? [{ id: "duplicate" }, { id: "duplicate" }]
          : ordered.slice(0, 500).map(row => Object.fromEntries(fields.map(field => [field, row[field]])));
      }
      if (fault === "bad-id") data = [{ id: null }, ...(data as Row[]).slice(1)];
      return { data,
        count: options.count === undefined ? count + (fault === "count" ? 1 : 0) : options.count,
        error: fault === "error" ? { message: "SYNTHETIC_RAW_DO_NOT_DISPLAY" } : null };
    }
    then<TResult1 = QueryResult, TResult2 = never>(
      onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.result()).then(onfulfilled, onrejected);
    }
  }
  const client = { from: (table: string) => new Builder(table) };
  const sandboxModule = { exports: {} as Record<Spec["fn"], () => Promise<ReadResult>> };
  runInNewContext(compiled, { module: sandboxModule, exports: sandboxModule.exports, require(name: string) {
    assert.equal(name, "@/server/db/supabase-server-client");
    return { createSupabaseServerClient: async (...args: unknown[]) => { factories.push(args); return client; } };
  } }, { timeout: 1000 });
  return {
    requests, records,
    async run() {
      const result = await sandboxModule.exports[spec.fn]();
      const rows = result[spec.key];
      assert.ok(rows);
      return { rows, error: result.error };
    },
    proof() {
      assert.equal(factories.length, 1, "One request-scoped client for the whole read");
      assert.deepEqual(factories[0], []);
      for (const request of requests) {
        assert.equal(request.table, spec.table);
        assert.equal(request.columns, spec.columns);
        assert.equal(request.exact, true);
        assert.equal(request.active, spec.active);
        assert.deepEqual(request.order, [{ name: spec.primary, ascending: true }, { name: "id", ascending: true }]);
        if (request.range !== null) assert.equal(request.range[1] - request.range[0], 499);
      }
    },
  };
}

function fails(result: { rows: Row[]; error: string | null }) {
  assert.equal(result.error, generic);
  assert.equal(result.rows.length, 0);
  assert.doesNotMatch(JSON.stringify(result), /SYNTHETIC_RAW|SYNTHETIC_PRIVATE|Synthetic equal name/);
}

for (const spec of specs) {
  test(`${spec.fn}: ordinary empty and complete lists use one counted request`, async () => {
    for (const count of [0, 3, 1000]) {
      const h = setup(spec, count);
      const result = await h.run();
      assert.equal(result.error, null);
      assert.equal(result.rows.length, count);
      assert.equal(h.requests.length, 1);
      assert.equal(h.requests[0].range, null);
      h.proof();
    }
  });

  test(`${spec.fn}: recover cap+1 and tied names in stable complete pages`, async () => {
    for (const count of [1001, 1500, 1501]) {
      const h = setup(spec, count);
      const result = await h.run();
      assert.equal(result.error, null);
      assert.equal(result.rows.length, count);
      assert.equal(new Set(result.rows.map(row => row.id)).size, count);
      assert.deepEqual(Array.from(result.rows, row => row.id), rowsOf(spec, count).map(row => row.id));
      assert.equal(h.requests.length, 1 + Math.ceil(count / 500));
      assert.deepEqual(h.requests.slice(1).map(request => request.range),
        Array.from({ length: Math.ceil(count / 500) }, (_, n) => [n * 500, n * 500 + 499]));
      h.proof();
    }
  });

  test(`${spec.fn}: projections, IDs, revisions and inert stored values stay untouched`, async () => {
    const h = setup(spec, 3);
    const result = await h.run();
    const fields = spec.columns.split(",");
    const expected = rowsOf(spec, 3).map(row => Object.fromEntries(fields.map(field => [field, row[field]])));
    assert.deepEqual(JSON.parse(JSON.stringify(result.rows)), expected);
    assert.equal(result.rows.some(row => row.id === "opposite-state"), false);
    assert.doesNotMatch(JSON.stringify(result.rows), /SYNTHETIC_PRIVATE/);
    h.proof();
  });

  test(`${spec.fn}: invalid or incomplete initial metadata never becomes an empty success`, async () => {
    const options: Options[] = [
      { count: null }, { count: "3" }, { count: Number.NaN }, { count: Number.POSITIVE_INFINITY },
      { count: -1 }, { count: 1.5 }, { count: 100001 }, { count: 1 },
      ...(["error", "throw", "null", "object", "empty", "duplicate", "bad-id"] as const).map(initial => ({ initial })),
    ];
    for (const option of options) {
      const h = setup(spec, 3, option);
      fails(await h.run());
      assert.equal(h.requests.length, 1);
      h.proof();
    }
  });

  test(`${spec.fn}: later failures, overlap and drift withhold every prefix`, async () => {
    for (const later of ["error", "throw", "count", "null", "object", "empty", "short", "duplicate", "bad-id"] as const) {
      const h = setup(spec, 1001, { later });
      fails(await h.run());
      assert.equal(h.requests.length, 3);
      h.proof();
    }
    const h = setup(spec, 1001, { replacePrefix: true });
    fails(await h.run());
    assert.equal(h.requests.length, 4);
    h.proof();
  });
}
