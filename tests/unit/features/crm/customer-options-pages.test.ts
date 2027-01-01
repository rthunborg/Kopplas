import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/features/crm/read.ts", import.meta.url), "utf8");
const columns = "id, customer_type, display_name, org_nr, email, phone, city, archived_at, created_at";
const fields = columns.split(",").map(field => field.trim());
const genericError = "Ett tillfälligt fel inträffade. Försök igen om en stund.";
const ownTenant = "synthetic-own-tenant";

type RawRow = Record<string, unknown> & {
  id: string;
  display_name: string;
  tenant_id: string;
  archived_at: string | null;
};
type Response = { data: unknown; error: unknown; count: unknown };
type QueryRecord = {
  table: string;
  projection: string;
  count: string | undefined;
  archived: boolean;
  orders: { column: string; ascending: boolean }[];
  range: [number, number] | null;
};
type ReadResult = { rows: readonly Record<string, unknown>[]; error: string | null };
type Fault = (call: number, response: Response, query: QueryRecord) => Response;

function row(index: number, tied = false): RawRow {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    tenant_id: ownTenant,
    customer_type: "company",
    display_name: tied ? "Same name" : `Customer ${String(index).padStart(6, "0")}`,
    org_nr: null,
    email: null,
    phone: null,
    city: null,
    archived_at: null,
    created_at: "2026-01-01T00:00:00Z",
    personnummer: "EXCLUDED_SYNTHETIC_FIELD",
  };
}
function rows(size: number, tied = false) {
  return Array.from({ length: size }, (_, index) => row(index + 1, tied));
}
function project(record: RawRow): Record<string, unknown> {
  return Object.fromEntries(fields.map(field => [field, record[field]]));
}

function harness(input: RawRow[], fault?: Fault) {
  const calls: QueryRecord[] = [];
  const responses: Response[] = [];
  const orderedCache = new Map<string, RawRow[]>();
  let factoryCalls = 0;

  class Query {
    readonly record: QueryRecord;
    constructor(table: string) {
      assert.equal(table, "customers");
      this.record = { table, projection: "", count: undefined, archived: false, orders: [], range: null };
    }
    select(projection: string, options?: { count?: string }) {
      assert.equal(projection, columns);
      this.record.projection = projection;
      this.record.count = options?.count;
      return this;
    }
    is(column: string, value: unknown) {
      assert.equal(column, "archived_at");
      assert.equal(value, null);
      this.record.archived = true;
      return this;
    }
    order(column: string, options?: { ascending?: boolean }) {
      assert.ok(column === "display_name" || column === "id");
      this.record.orders.push({ column, ascending: options?.ascending !== false });
      return this;
    }
    range(from: number, to: number) {
      this.record.range = [from, to];
      return this;
    }
    then(resolve: (result: Response) => unknown, reject: (error: unknown) => unknown) {
      return Promise.resolve().then(() => {
        const query = { ...this.record, orders: this.record.orders.map(order => ({ ...order })) };
        assert.ok(query.archived);
        assert.equal(query.projection, columns);
        const cacheKey = JSON.stringify(query.orders);
        let scoped = orderedCache.get(cacheKey);
        if (!scoped) {
          // Model the existing cookie-bound client's RLS scope; this is not an RLS test.
          scoped = input.filter(record => record.tenant_id === ownTenant && record.archived_at === null);
          scoped.sort((left, right) => {
            for (const order of query.orders) {
              const a = String(left[order.column]), b = String(right[order.column]);
              if (a !== b) return (a < b ? -1 : 1) * (order.ascending ? 1 : -1);
            }
            return 0;
          });
          orderedCache.set(cacheKey, scoped);
        }
        const from = query.range?.[0] ?? 0;
        const requested = query.range ? query.range[1] - from + 1 : 1000;
        const data = scoped.slice(from, from + Math.min(requested, 1000)).map(project);
        calls.push(query);
        const response = {
          data,
          error: null,
          count: query.count === "exact" ? scoped.length : null,
        };
        const result = fault ? fault(calls.length, response, query) : response;
        responses.push(result);
        return result;
      }).then(resolve, reject);
    }
  }

  const fixtureModule = { exports: {} as { readCustomerList?: () => Promise<ReadResult> } };
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(output, {
    module: fixtureModule,
    exports: fixtureModule.exports,
    require(name: string) {
      // Preserve the existing controlled-reader import contract; no real client is loaded.
      assert.equal(name, "@/server/db/supabase-server-client");
      return {
        createSupabaseServerClient: async () => {
          factoryCalls += 1;
          return { from: (table: string) => new Query(table) };
        },
      };
    },
  });
  assert.ok(fixtureModule.exports.readCustomerList);
  return {
    read: fixtureModule.exports.readCustomerList,
    calls,
    responses,
    factoryCalls: () => factoryCalls,
  };
}

function assertFirstQuery(query: QueryRecord) {
  assert.deepEqual(query, {
    table: "customers",
    projection: columns,
    count: "exact",
    archived: true,
    orders: [{ column: "display_name", ascending: true }],
    range: null,
  });
}
function assertPage(query: QueryRecord, from: number) {
  assert.deepEqual(query, {
    table: "customers",
    projection: columns,
    count: "exact",
    archived: true,
    orders: [{ column: "display_name", ascending: true }, { column: "id", ascending: true }],
    range: [from, from + 499],
  });
}
function assertFailure(result: ReadResult) {
  assert.equal(result.error, genericError);
  assert.equal(result.rows.length, 0);
}

for (const size of [0, 999, 1000]) {
  test(`complete first response is returned intact at ${size} active customers`, async () => {
    const h = harness(rows(size));
    const result = await h.read();
    assert.equal(result.error, null);
    assert.equal(result.rows.length, size);
    assert.equal(result.rows, h.responses[0].data);
    assert.equal(h.calls.length, 1);
    assert.equal(h.factoryCalls(), 1);
    assertFirstQuery(h.calls[0]);
  });
}

for (const size of [1001, 1500]) {
  test(`discard the capped prefix and collect all ${size} customers from offset zero`, async () => {
    const h = harness(rows(size));
    const result = await h.read();
    assert.equal(result.error, null);
    assert.equal(result.rows.length, size);
    assert.equal(result.rows.at(-1)?.id, row(size).id);
    assert.equal(new Set(result.rows.map(record => record.id)).size, size);
    assert.equal(h.calls.length, 1 + Math.ceil(size / 500));
    assert.equal(h.factoryCalls(), 1);
    assertFirstQuery(h.calls[0]);
    h.calls.slice(1).forEach((query, index) => assertPage(query, index * 500));
  });
}

test("a short positive first prefix is discarded rather than used as the first stable page", async () => {
  const h = harness(rows(1001), (call, response) => call === 1
    ? { ...response, data: (response.data as unknown[]).slice(0, 100) }
    : response);
  const result = await h.read();
  assert.equal(result.error, null);
  assert.equal(result.rows.length, 1001);
  assert.equal(result.rows[0].id, row(1).id);
  assert.equal(h.calls.length, 4);
  assertPage(h.calls[1], 0);
});

test("name ties across page boundaries use ID order and never append the first prefix", async () => {
  const input = rows(1001, true).reverse();
  const h = harness(input);
  const result = await h.read();
  assert.equal(result.error, null);
  assert.equal(result.rows.length, 1001);
  assert.equal(result.rows[0].id, row(1).id);
  assert.equal(result.rows.at(-1)?.id, row(1001).id);
  assert.deepEqual(Array.from(result.rows, record => record.id), rows(1001).map(record => record.id));
  assert.equal(h.calls.length, 4);
  assertPage(h.calls[1], 0);
});

test("the exact 200-page boundary is complete without a 201st page request", async () => {
  const h = harness(rows(100000));
  const result = await h.read();
  assert.equal(result.error, null);
  assert.equal(result.rows.length, 100000);
  assert.equal(result.rows.at(-1)?.id, row(100000).id);
  assert.equal(h.calls.length, 201); // One initial query plus exactly 200 stable pages.
  assertPage(h.calls.at(-1)!, 99500);
  assert.equal(h.factoryCalls(), 1);
});

test("same client, archive predicate and selected-column privacy are retained on every page", async () => {
  const archived = { ...row(2001), display_name: "000 archived", archived_at: "2026-01-02T00:00:00Z" };
  const foreign = { ...row(2002), display_name: "000 foreign", tenant_id: "synthetic-other-tenant" };
  const h = harness([...rows(1001), archived, foreign]);
  const result = await h.read();
  assert.equal(result.error, null);
  assert.equal(result.rows.length, 1001);
  assert.ok(!result.rows.some(record => record.id === archived.id || record.id === foreign.id));
  for (const record of result.rows) assert.deepEqual(Object.keys(record).sort(), [...fields].sort());
  assert.equal(h.factoryCalls(), 1);
  assert.ok(h.calls.every(query => query.archived && query.projection === columns));
});

for (const count of [undefined, null, "1001", -1, 1001.5, Number.NaN, Number.POSITIVE_INFINITY, 100001, 999]) {
  test(`invalid or inconsistent first count ${String(count)} refuses before continuation`, async () => {
    const h = harness(rows(1001), (_call, response) => ({ ...response, count }));
    assertFailure(await h.read());
    assert.equal(h.calls.length, 1);
  });
}

const initialFaults: { name: string; fault: Fault }[] = [
  { name: "null data", fault: (_call, response) => ({ ...response, data: null }) },
  { name: "non-array data", fault: (_call, response) => ({ ...response, data: {} }) },
  { name: "no progress despite positive count", fault: (_call, response) => ({ ...response, data: [] }) },
  { name: "empty ID", fault: (_call, response) => ({ ...response, data: [{ ...project(row(1)), id: "" }] }) },
  { name: "blank ID", fault: (_call, response) => ({ ...response, data: [{ ...project(row(1)), id: "   " }] }) },
  { name: "duplicate ID", fault: (_call, response) => ({ ...response, data: [project(row(1)), project(row(1))] }) },
  { name: "malformed row", fault: (_call, response) => ({ ...response, data: [null] }) },
  { name: "query error with a prefix", fault: (_call, response) => ({ ...response, error: { message: "UNSAFE_DETAIL" } }) },
  { name: "thrown first query", fault: () => { throw Error("UNSAFE_DETAIL"); } },
];
for (const { name, fault } of initialFaults) {
  test(`first response ${name} returns only the generic error`, async () => {
    const h = harness(rows(1001), fault);
    assertFailure(await h.read());
    assert.equal(h.calls.length, 1);
  });
}

const pageFaults: { name: string; at?: number; fault: (response: Response) => Response }[] = [
  { name: "count increased", fault: response => ({ ...response, count: 1002 }) },
  { name: "count decreased", fault: response => ({ ...response, count: 1000 }) },
  { name: "missing count", fault: response => ({ ...response, count: null }) },
  { name: "query error after a page", fault: response => ({ ...response, error: { message: "UNSAFE_DETAIL" } }) },
  { name: "thrown trailing query", fault: () => { throw Error("UNSAFE_DETAIL"); } },
  { name: "null page", fault: response => ({ ...response, data: null }) },
  { name: "non-array page", fault: response => ({ ...response, data: {} }) },
  { name: "zero progress", fault: response => ({ ...response, data: [] }) },
  { name: "short positive middle page", fault: response => ({ ...response, data: (response.data as unknown[]).slice(0, 499) }) },
  { name: "oversized middle page", fault: response => ({ ...response, data: [...(response.data as unknown[]), project(row(9999))] }) },
  { name: "repeated first page", fault: response => ({ ...response, data: rows(500).map(project) }) },
  { name: "duplicate within first page", at: 2, fault: response => {
    const data = [...(response.data as Record<string, unknown>[])];
    data[1] = { ...data[1], id: data[0].id };
    return { ...response, data };
  } },
  { name: "blank page ID", fault: response => {
    const data = [...(response.data as Record<string, unknown>[])];
    data[0] = { ...data[0], id: " " };
    return { ...response, data };
  } },
  { name: "oversized final page", at: 4, fault: response => ({ ...response, data: [...(response.data as unknown[]), project(row(9999))] }) },
];
for (const { name, at = 3, fault } of pageFaults) {
  test(`continuation ${name} discards every earlier row`, async () => {
    const h = harness(rows(1001), (call, response) => call === at ? fault(response) : response);
    assertFailure(await h.read());
    assert.equal(h.calls.length, at);
    assert.equal(h.factoryCalls(), 1);
    assertFirstQuery(h.calls[0]);
    h.calls.slice(1).forEach((query, index) => assertPage(query, index * 500));
  });
}
