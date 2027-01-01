/** Offline behavioral contract for the actual tenant-bound active-ID check. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/features/crm/workspace-read.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const tenantId = "synthetic-own-tenant";
const generic = "Ett tillfälligt fel inträffade. Försök igen om en stund.";

type Row = { id: string; archived_at: string | null; display_name: string; tenant_id: string };
type Result = { data: unknown; error: unknown; count: number | null };
type Request = {
  table: string;
  columns: string;
  exact: boolean;
  tenant: string | null;
  archive: boolean;
  orders: Array<{ column: string; ascending: boolean }>;
  range: [number, number] | null;
};
type Options = {
  contextDenied?: boolean;
  roleDenied?: boolean;
  listError?: boolean;
  firstCount?: number | null;
  firstFault?: "error" | "null" | "object" | "duplicate" | "bad-id" | "empty";
  pageFault?: "error" | "throw" | "count" | "null" | "object" | "short" | "duplicate" | "bad-id" | "order";
  replacePrefix?: boolean;
};
type Directory = {
  rows: Row[];
  error: string | null;
  facilities: unknown[] | null;
  jobs: { state: string };
};
type Read = (readList: () => Promise<{ rows: Row[]; error: string | null }>, client: unknown) =>
  Promise<{ tenantId: string | null; directory: Directory }>;

function rowsOf(count: number): Row[] {
  return Array.from({ length: count }, (_, n) => ({
    id: `customer-${String(n + 1).padStart(6, "0")}`,
    archived_at: null,
    display_name: "Synthetic name",
    tenant_id: tenantId,
  }));
}

function setup(active: Row[], supplied = active, options: Options = {}) {
  const requests: Request[] = [];
  const calls = { context: 0, admission: 0, list: 0, lead: 0, personal: 0 };
  const counters = { customer: 0 };
  const records = [...active, { ...rowsOf(1)[0], id: "foreign", tenant_id: "synthetic-other-tenant" },
    { ...rowsOf(1)[0], id: "archived", archived_at: "2026-01-01" }];
  class Builder {
    readonly request: Request;
    constructor(table: string) {
      this.request = { table, columns: "", exact: false, tenant: null, archive: false, orders: [], range: null };
    }
    select(columns: string, value: { count: string }) {
      this.request.columns = columns;
      this.request.exact = value.count === "exact";
      return this;
    }
    eq(column: string, value: string) {
      assert.equal(column, "tenant_id");
      this.request.tenant = value;
      return this;
    }
    is(column: string, value: null) {
      assert.equal(column, "archived_at");
      this.request.archive = value === null;
      return this;
    }
    order(column: string, value?: { ascending?: boolean }) {
      this.request.orders.push({ column, ascending: value?.ascending !== false });
      return this;
    }
    range(from: number, to: number) {
      this.request.range = [from, to];
      return this;
    }
    in(column: string, ids: string[]) {
      assert.equal(column, "customer_id");
      assert.ok(ids.length > 0 && ids.length <= 80);
      return this;
    }
    result(): Result {
      const request = this.request;
      requests.push({ ...request, orders: [...request.orders] });
      if (request.table === "facilities") return { data: [], count: 0, error: null };
      assert.equal(request.table, "customers");
      counters.customer++;
      const own = records.filter(row => row.tenant_id === request.tenant && (!request.archive || row.archived_at === null));
      if (request.range === null) {
        let data: unknown = own.slice(0, 1000).map(row => ({ id: row.id }));
        if (options.firstFault === "null") data = null;
        if (options.firstFault === "object") data = {};
        if (options.firstFault === "duplicate") data = [{ id: own[0].id }, { id: own[0].id }];
        if (options.firstFault === "bad-id") data = [{ id: null }];
        if (options.firstFault === "empty") data = [];
        return { data, count: options.firstCount === undefined ? own.length : options.firstCount,
          error: options.firstFault === "error" ? { message: "SYNTHETIC_RAW_DO_NOT_RENDER" } : null };
      }
      let ordered = [...own].sort((a, b) => a.id.localeCompare(b.id));
      if (options.replacePrefix) ordered = [...ordered.slice(1), { ...ordered[0], id: "customer-999999" }];
      const [from, to] = request.range;
      let data: unknown = ordered.slice(from, to + 1).map(row => ({ id: row.id }));
      if (from === 500) {
        if (options.pageFault === "throw") throw new Error("SYNTHETIC_RAW_DO_NOT_RENDER");
        if (options.pageFault === "null") data = null;
        if (options.pageFault === "object") data = {};
        if (options.pageFault === "short") data = (data as Array<{ id: string }>).slice(1);
        if (options.pageFault === "duplicate") data = ordered.slice(0, 500).map(row => ({ id: row.id }));
        if (options.pageFault === "bad-id") data = [{ id: null }, ...(data as Array<{ id: string }>).slice(1)];
        if (options.pageFault === "order") data = (data as Array<{ id: string }>).slice().reverse();
      }
      return { data, count: options.pageFault === "count" && from === 500 ? own.length + 1 : own.length,
        error: options.pageFault === "error" && from === 500 ? { message: "SYNTHETIC_RAW_DO_NOT_RENDER" } : null };
    }
    then<TResult1 = Result, TResult2 = never>(
      onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve().then(() => this.result()).then(onfulfilled, onrejected);
    }
  }
  const client = { from: (table: string) => new Builder(table) };
  const imports: Record<string, unknown> = {
    "@/server/auth/resolve-tenant-context": { resolveTenantContext: async (value: { client: unknown }) => {
      calls.context++;
      assert.equal(value.client, client);
      return options.contextDenied ? { ok: false } : { ok: true, data: { tenantId, roles: ["synthetic-admin"] } };
    } },
    "@/server/authz/phase-a-surface": { canAccessPhaseARoute: (_roles: unknown, route: string) => {
      calls.admission++;
      assert.equal(route, "/customers");
      return !options.roleDenied;
    } },
    "@/server/authz/job-access": { jobAccess: () => ({ viewAll: true, viewAssigned: true }), resolveJobRouteAdmission: () => {
      throw new Error("UNEXPECTED_ADMISSION");
    } },
    "@/server/read-models/job-members": { readJobLeadAdmission: () => { calls.lead++; throw new Error("UNEXPECTED_LEAD"); } },
    "@/server/read-models/my-jobs": { readMyJobs: () => { calls.personal++; throw new Error("UNEXPECTED_PERSONAL"); } },
    "@/features/jobs/types": { JOB_STATUSES: [] },
  };
  const sandboxModule = { exports: {} as { readCustomerWorkspace?: Read } };
  runInNewContext(output, { module: sandboxModule, exports: sandboxModule.exports, require(name: string) {
    assert.ok(Object.hasOwn(imports, name), "Only inert closed imports are allowed");
    return imports[name];
  } }, { timeout: 1000 });
  const read = sandboxModule.exports.readCustomerWorkspace;
  assert.ok(read);
  return {
    requests, calls, counters,
    run: () => read(async () => {
      calls.list++;
      return { rows: supplied, error: options.listError ? "SYNTHETIC_RAW_DO_NOT_RENDER" : null };
    }, client),
    proof() {
      assert.equal(calls.lead + calls.personal, 0);
      for (const request of requests) {
        assert.equal(request.tenant, tenantId);
        assert.equal(request.archive, true);
        assert.equal(request.exact, true);
        if (request.table !== "customers") continue;
        assert.equal(request.columns, "id");
        if (request.range === null) assert.equal(request.orders.length, 0);
        else {
          assert.deepEqual(request.orders, [{ column: "id", ascending: true }]);
          assert.equal(request.range[1] - request.range[0], 499);
        }
      }
    },
  };
}

function failed(result: { tenantId: string | null; directory: Directory }) {
  assert.equal(result.directory.error, generic);
  assert.equal(result.directory.rows.length, 0);
  assert.equal(result.directory.facilities, null);
  assert.equal(result.directory.jobs.state, "failed");
  assert.doesNotMatch(JSON.stringify(result), /SYNTHETIC_RAW|Synthetic name|foreign|archived/);
}

test("complete initial active sets preserve the original query and admission", async () => {
  for (const count of [0, 3, 1000]) {
    const h = setup(rowsOf(count));
    const result = await h.run();
    assert.equal(result.directory.error, null);
    assert.equal(result.directory.rows.length, count);
    assert.equal(h.counters.customer, 1);
    assert.deepEqual(h.calls, { context: 1, admission: 1, list: 1, lead: 0, personal: 0 });
    h.proof();
  }
});

test("capped active IDs restart at zero and recover all 1001 supplied customers", async () => {
  const active = rowsOf(1001);
  const h = setup(active);
  const result = await h.run();
  assert.equal(result.directory.error, null);
  assert.deepEqual(Array.from(result.directory.rows, row => row.id), active.map(row => row.id));
  assert.deepEqual(h.requests.filter(q => q.table === "customers").map(q => q.range), [null, [0, 499], [500, 999], [1000, 1499]]);
  h.proof();
});

test("exact full final pages stop at the count without an extra empty read", async () => {
  const h = setup(rowsOf(1500));
  const result = await h.run();
  assert.equal(result.directory.rows.length, 1500);
  assert.equal(result.directory.error, null);
  assert.deepEqual(h.requests.filter(q => q.table === "customers").map(q => q.range), [null, [0, 499], [500, 999], [1000, 1499]]);
  h.proof();
});

test("complete active IDs cannot turn incomplete or duplicate supplied lists into success", async () => {
  const active = rowsOf(1001);
  for (const supplied of [active.slice(0, 1000), [...active.slice(0, 1000), active[0]]]) {
    const h = setup(active, supplied);
    failed(await h.run());
    assert.equal(h.requests.some(q => q.table === "facilities"), false);
    h.proof();
  }
  const pair = rowsOf(2);
  const duplicate = setup(pair, [pair[0], pair[0]]);
  failed(await duplicate.run());
  duplicate.proof();
});

test("foreign and archived supplied rows remain excluded without leaking their descriptions", async () => {
  const active = rowsOf(2);
  const h = setup(active, [...active, { ...active[0], id: "foreign", tenant_id: "synthetic-other-tenant" },
    { ...active[0], id: "archived", archived_at: "2026-01-01" }]);
  const result = await h.run();
  assert.equal(result.directory.error, null);
  assert.deepEqual(Array.from(result.directory.rows, row => row.id), active.map(row => row.id));
  assert.doesNotMatch(JSON.stringify(result), /"id":"(?:foreign|archived)"/);
  h.proof();
});

test("malformed, failed or implausible initial ID observations refuse before relations", async () => {
  const faults: Options[] = [
    { firstCount: null }, { firstCount: Number.NaN }, { firstCount: -1 }, { firstCount: 1.5 },
    { firstCount: 100001 }, { firstCount: 1 },
    ...(["error", "null", "object", "duplicate", "bad-id", "empty"] as const).map(firstFault => ({ firstFault })),
  ];
  for (const options of faults) {
    const h = setup(rowsOf(2), rowsOf(2), options);
    failed(await h.run());
    assert.equal(h.requests.length, 1);
    h.proof();
  }
});

test("count, membership, ordering and malformed continuation failures never publish a prefix", async () => {
  for (const pageFault of ["error", "throw", "count", "null", "object", "short", "duplicate", "bad-id", "order"] as const) {
    const h = setup(rowsOf(1001), rowsOf(1001), { pageFault });
    failed(await h.run());
    assert.equal(h.requests.some(q => q.table === "facilities"), false);
    assert.equal(h.counters.customer, 3);
    h.proof();
  }
  const original = rowsOf(1001);
  const replacement = [...original.slice(1), { ...original[0], id: "customer-999999" }];
  const h = setup(original, replacement, { replacePrefix: true });
  failed(await h.run());
  assert.equal(h.requests.some(q => q.table === "facilities"), false);
  h.proof();
});

test("denied admission and explicit supplied-list failure issue no active-ID read", async () => {
  for (const options of [{ contextDenied: true }, { roleDenied: true }, { listError: true }]) {
    const h = setup(rowsOf(2), rowsOf(2), options);
    failed(await h.run());
    assert.equal(h.requests.length, 0);
    assert.equal(h.calls.list, options.listError ? 1 : 0);
    h.proof();
  }
});
