import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");

type RawRow = {
  id: string; title: string; status: string; updated_at: string; archived_at: string | null;
  customers: { display_name: string | null } | { display_name: string | null }[] | null;
  internal: string;
};
type Model = { rows: { id: string; title: string; status: string; updated_at: string; customer_display_name: string | null }[]; error: string | null };
type PageResponse = { data: RawRow[] | null; error: unknown | null };
type Call = {
  table: string; select: string | null; filters: [string, unknown][];
  order: [string, boolean][]; from: number | null; to: number | null; completed: number;
};
const genericError = "Ett tillfälligt fel inträffade. Försök igen om en stund.";
const root = new URL("../../../../src/", import.meta.url);
const snapshot = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
function rows(count: number): RawRow[] {
  return Array.from({ length: count }, (_,index) => ({
    id: `synthetic-${String(index).padStart(6, "0")}`, title: index === 0 ? "Older searchable calculation" : "Synthetic calculation",
    status: "draft", updated_at: "2026-01-02T12:00:00Z", archived_at: null,
    customers: { display_name: "Synthetic customer" }, internal: "SYNTHETIC_PRIVATE_DETAIL",
  }));
}

/** Actual reader + actual shared pagination only. The client factory and lazy
 * PostgREST builder are fabricated; no server resolver, SDK or real query loads. */
function setup(source: RawRow[], failure?: { page: number; kind: "error" | "throw" }) {
  const calls: Call[] = [];
  let clients = 0;
  class Query {
    readonly call: Call;
    readonly page: number;
    constructor(call: Call, page: number) { this.call = call; this.page = page; }
    select(value: string) { this.call.select = value; return this; }
    is(column: string, value: unknown) { this.call.filters.push([column, value]); return this; }
    order(column: string, options: { ascending: boolean }) { this.call.order.push([column, options.ascending]); return this; }
    range(from: number, to: number) { this.call.from = from; this.call.to = to; return this; }
    async execute(): Promise<PageResponse> {
      this.call.completed += 1;
      if (failure?.page === this.page) {
        if (failure.kind === "throw") throw new Error("SYNTHETIC_PRIVATE_DETAIL");
        return { data: null, error: { message: "SYNTHETIC_PRIVATE_DETAIL" } };
      }
      let visible = source.filter(row => this.call.filters.every(([column, value]) => column === "archived_at" && row.archived_at === value));
      visible = [...visible].sort((a,b) => {
        for (const [column,ascending] of this.call.order) {
          assert.ok(column === "updated_at" || column === "id");
          const comparison = a[column].localeCompare(b[column]);
          if (comparison) return ascending ? comparison : -comparison;
        }
        return 0;
      });
      // Model the configured cap on an unranged baseline request. A ranged
      // request returns its exact inclusive window, no fabricated total/count.
      const from = this.call.from ?? 0, to = this.call.to ?? 999;
      return { data: visible.slice(from, to + 1), error: null };
    }
    then(fulfilled: (value: PageResponse) => unknown, rejected?: (reason: unknown) => unknown) {
      return this.execute().then(fulfilled, rejected);
    }
  }
  const client = { from(table: string) {
    assert.equal(table, "calculations"); assert.ok(calls.length < 16, "Finite synthetic query budget");
    const call: Call = { table, select: null, filters: [], order: [], from: null, to: null, completed: 0 };
    const page = calls.length; calls.push(call); return new Query(call, page);
  } };
  function load(relative: string, imports: Record<string, unknown> = {}) {
    assert.ok(relative === "features/calculations/read.ts" || relative === "server/read-models/pagination.ts");
    const code = ts.transpileModule(readFileSync(new URL(relative, root), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const holder = { exports: {} as Record<string, unknown> };
    runInNewContext(code, { module: holder, exports: holder.exports, require(name: string) {
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error("Unapproved calculation completeness test import");
    } }, { timeout: 1000 });
    return holder.exports;
  }
  const pagination = load("server/read-models/pagination.ts");
  const reader = load("features/calculations/read.ts", {
    "@/server/read-models/pagination": pagination,
    "@/server/db/supabase-server-client": { createSupabaseServerClient: async () => { clients += 1; return client; } },
  });
  return { read: reader.readCalculationList as () => Promise<Model>, calls, clients: () => clients };
}
function assertPages(h: ReturnType<typeof setup>, count: number) {
  assert.equal(h.clients(), 1, "One request-scoped client for the whole read");
  assert.equal(h.calls.length, count);
  h.calls.forEach((call,index) => {
    assert.equal(call.table, "calculations");
    assert.equal(call.select, "id, title, status, updated_at, customers(display_name)");
    assert.deepEqual(call.filters, [["archived_at", null]]);
    assert.deepEqual(call.order, [["updated_at", false], ["id", false]]);
    assert.equal(call.from, index * 500); assert.equal(call.to, index * 500 + 499);
    assert.equal(call.completed, 1, "Each lazy page is completed exactly once");
  });
}

test("complete active list retains an older searchable option beyond the first1000 rows", async () => {
  const input = rows(1201), before = JSON.stringify(input);
  const h = setup(input); const model = await h.read();
  assert.equal(model.error, null); assert.equal(model.rows.length, 1201); assertPages(h, 3);
  assert.equal(model.rows[1200].id, "synthetic-000000");
  assert.equal(model.rows[1200].title, "Older searchable calculation");
  assert.equal(model.rows[1200].customer_display_name, "Synthetic customer");
  assert.equal(new Set(model.rows.map(row => row.id)).size, 1201);
  assert.equal(JSON.stringify(input), before); assert.ok(!JSON.stringify(model).includes("SYNTHETIC_PRIVATE_DETAIL"));
});

test("tied update timestamps use descending unique ids across every page and exclude archived rows", async () => {
  const input = rows(1001).reverse();
  input.push({ ...rows(1)[0], id: "synthetic-archived", archived_at: "2026-01-01T00:00:00Z" });
  const h = setup(input); const model = await h.read(); assertPages(h, 3);
  assert.equal(model.error, null); assert.equal(model.rows.length, 1001);
  const expected = input.filter(row => row.archived_at === null).map(row => row.id).sort().reverse();
  assert.deepEqual(snapshot(model.rows.map(row => row.id)), expected);
  assert.equal(model.rows.some(row => row.id === "synthetic-archived"), false);
});

test("empty, short and exactly full pages stop only after the actual short final page", async () => {
  for (const count of [0, 1, 499, 500, 1000, 1001]) {
    const h = setup(rows(count)); const model = await h.read();
    assert.equal(model.error, null); assert.equal(model.rows.length, count);
    assertPages(h, Math.floor(count / 500) + 1);
  }
});

test("customer object, array, null and empty relationship shapes keep the exact display-only DTO", async () => {
  const input = rows(5);
  input[0].customers = { display_name: "Object customer" };
  input[1].customers = [{ display_name: "Array customer" }, { display_name: "Ignored second customer" }];
  input[2].customers = null; input[3].customers = []; input[4].customers = { display_name: null };
  const h = setup(input); const model = await h.read(); assertPages(h, 1);
  assert.equal(model.error, null);
  const names = ["Object customer", "Array customer", null, null, null];
  assert.deepEqual(snapshot(model.rows), [...input].reverse().map(row => ({
    id: row.id, title: row.title, status: row.status, updated_at: row.updated_at,
    customer_display_name: names[Number(row.id.slice(-6))],
  })));
  assert.ok(!JSON.stringify(model).includes("SYNTHETIC_PRIVATE_DETAIL"));
});

for (const kind of ["error", "throw"] as const) {
  test(`later ${kind} after a successful page withholds the entire prefix and uses only generic feedback`, async () => {
    const h = setup(rows(1001), { page: 1, kind }); const model = await h.read();
    assertPages(h, 2);
    assert.deepEqual(snapshot(model), { rows: [], error: genericError });
    assert.ok(!JSON.stringify(model).includes("SYNTHETIC_PRIVATE_DETAIL"));
    assert.ok(!JSON.stringify(model).includes("Older searchable calculation"));
  });
}

test("an initial query error returns the same generic failed state without any follow-on page", async () => {
  const h = setup(rows(1001), { page: 0, kind: "error" }); const model = await h.read();
  assertPages(h, 1); assert.deepEqual(snapshot(model), { rows: [], error: genericError });
});
