/**
 * Story 13.4: resolved recipient-read errors must not look like complete data.
 * Executes the actual GET under fabricated query/context ports only. No Next
 * server, Auth, permission implementation, database, network or delivery runs.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Row = Record<string, unknown>;
type Table = "quote_versions" | "quotes" | "customers" | "contacts";
type ReadResult = { data: Row[] | null; error: unknown };
type PendingResult = { data: boolean | null; error: unknown };
type Response = { status: number; body: unknown };
type QueryCall = {
  table: Table;
  columns: string;
  filters: [string, unknown][];
  archived: [string, unknown][];
  limit: number | null;
};
type Fixture = {
  reads: Record<Table, ReadResult>;
  pending: PendingResult;
  contextOk: boolean;
  capabilityGranted: boolean;
  omitRoles: boolean;
  rejectAt?: Table | "pending" | "factory";
};

const TENANT = "synthetic-tenant";
const USER = "synthetic-user";
const VERSION = "synthetic-version";
const QUOTE = "synthetic-quote";
const CUSTOMER = "synthetic-customer";
const CONTACT = "synthetic-contact";
const CUSTOMER_ROW = { id: CUSTOMER, display_name: "Synthetic customer", email: "customer@example.invalid" };
const CONTACT_ROW = { id: CONTACT, name: "Synthetic contact", email: "contact@example.invalid" };
const CANDIDATES = [
  { sourceType: "customer", sourceId: CUSTOMER, label: CUSTOMER_ROW.display_name, email: CUSTOMER_ROW.email },
  { sourceType: "contact", sourceId: CONTACT, label: CONTACT_ROW.name, email: CONTACT_ROW.email },
];
const FAILED_READ = { error: "Could not load delivery recipients" };
const SOURCE = readFileSync(new URL("../../../../src/app/api/quotes/[quoteVersionId]/delivery-recipients/route.ts", import.meta.url), "utf8");
const COMPILED = ts.transpileModule(SOURCE, {
  fileName: "delivery-recipients/route.ts",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
});
assert.equal((COMPILED.diagnostics ?? []).filter((row) => row.category === ts.DiagnosticCategory.Error).length, 0);

function fixture(): Fixture {
  return {
    reads: {
      quote_versions: { data: [{ quote_id: QUOTE }], error: null },
      quotes: { data: [{ customer_id: CUSTOMER }], error: null },
      customers: { data: [CUSTOMER_ROW], error: null },
      contacts: { data: [CONTACT_ROW], error: null },
    },
    pending: { data: true, error: null },
    contextOk: true,
    capabilityGranted: true,
    omitRoles: false,
  };
}

function plain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

function bindGet(input: Fixture) {
  const calls = {
    context: 0,
    capability: [] as unknown[],
    factory: 0,
    queries: [] as QueryCall[],
    pending: [] as { name: string; args: unknown }[],
  };
  const rejection = new Error("Synthetic dependency rejection");

  class Query implements PromiseLike<ReadResult> {
    private readonly call: QueryCall;
    constructor(table: Table) {
      this.call = { table, columns: "", filters: [], archived: [], limit: null };
    }
    select(columns: string): this { this.call.columns = columns; return this; }
    eq(column: string, value: unknown): this { this.call.filters.push([column, value]); return this; }
    is(column: string, value: unknown): this { this.call.archived.push([column, value]); return this; }
    limit(count: number): this { this.call.limit = count; return this; }
    then<T = ReadResult, E = never>(
      fulfilled?: ((value: ReadResult) => T | PromiseLike<T>) | null,
      rejected?: ((reason: unknown) => E | PromiseLike<E>) | null,
    ): PromiseLike<T | E> {
      calls.queries.push(this.call);
      const result = input.rejectAt === this.call.table
        ? Promise.reject<ReadResult>(rejection)
        : Promise.resolve(input.reads[this.call.table]);
      return result.then(fulfilled, rejected);
    }
  }

  const db = {
    from(table: string) {
      assert.ok(["quote_versions", "quotes", "customers", "contacts"].includes(table));
      return new Query(table as Table);
    },
    rpc(name: string, args: unknown) {
      calls.pending.push({ name, args });
      return input.rejectAt === "pending" ? Promise.reject(rejection) : Promise.resolve(input.pending);
    },
  };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (body: unknown, options?: { status?: number }): Response => ({ body, status: options?.status ?? 200 }) } },
    "@/server/auth/resolve-tenant-context": {
      resolveTenantContext: async () => {
        calls.context += 1;
        return input.contextOk ? { ok: true, data: {
          tenantId: TENANT, userId: USER, role: "tenant_admin",
          ...(input.omitRoles ? {} : { roles: ["tenant_admin"] }),
        } } : { ok: false };
      },
    },
    "@/server/authz/permission-matrix": {
      resolveCapability: (value: unknown) => {
        calls.capability.push(value);
        return { granted: input.capabilityGranted };
      },
    },
    "@/server/db/supabase-server-client": {
      createSupabaseServerClient: async () => {
        calls.factory += 1;
        if (input.rejectAt === "factory") throw rejection;
        return db;
      },
    },
  };
  const compiledModule = { exports: {} };
  runInNewContext(COMPILED.outputText, {
    module: compiledModule,
    exports: compiledModule.exports,
    require: (name: string) => {
      if (!Object.hasOwn(modules, name)) throw new Error("Unlisted GET import");
      return modules[name];
    },
  }, { timeout: 1_000 });
  const get = (compiledModule.exports as {
    GET: (request: undefined, context: { params: Promise<{ quoteVersionId: string }> }) => Promise<Response>;
  }).GET;
  return {
    invoke: () => get(undefined, { params: Promise.resolve({ quoteVersionId: VERSION }) }),
    calls,
    rejection,
  };
}

function assertFailedRead(response: Response) {
  assert.equal(response.status, 500);
  assert.deepEqual(plain(response.body), FAILED_READ);
  // Neither partial candidates, false pending state nor adapter error detail is published.
  assert.doesNotMatch(JSON.stringify(response.body), /candidate|pendingDelivery|synthetic-dependency-detail|example[.]invalid/);
}

for (const pending of [true, false, null]) {
  test(`13.4 recipient GET: complete successful data preserves pending ${pending}`, async () => {
    const input = fixture();
    input.pending.data = pending;
    const bound = bindGet(input);
    const response = await bound.invoke();
    assert.equal(response.status, 200);
    assert.deepEqual(plain(response.body), { candidates: CANDIDATES, pendingDelivery: pending === true });
  });
}

for (const emptySource of ["quotes", "customers", "contacts", "both", "no-email"] as const) {
  test(`13.4 recipient GET: genuine successful empty ${emptySource} remains success`, async () => {
    const input = fixture();
    if (emptySource === "both") {
      input.reads.customers.data = []; input.reads.contacts.data = [];
    } else if (emptySource === "no-email") {
      input.reads.customers.data = [{ ...CUSTOMER_ROW, email: null }];
      input.reads.contacts.data = [{ ...CONTACT_ROW, email: "" }];
    } else input.reads[emptySource].data = [];
    const expected = emptySource === "customers" ? [CANDIDATES[1]] : emptySource === "contacts" ? [CANDIDATES[0]] : [];
    const response = await bindGet(input).invoke();
    assert.equal(response.status, 200);
    assert.deepEqual(plain(response.body), { candidates: expected, pendingDelivery: true });
  });
}

for (const pending of [false, null]) {
  test(`13.4 recipient GET: no customer and successful pending ${pending} remain successful empty`, async () => {
    const input = fixture(); input.reads.quotes.data = []; input.pending.data = pending;
    const bound = bindGet(input);
    const response = await bound.invoke();
    assert.equal(response.status, 200);
    assert.deepEqual(plain(response.body), { candidates: [], pendingDelivery: false });
    assert.deepEqual(bound.calls.queries.map((call) => call.table), ["quote_versions", "quotes"]);
    assert.equal(bound.calls.pending.length, 1);
  });
}

for (const table of ["quotes", "customers", "contacts"] as const) {
  for (const partialData of [false, true]) {
    test(`13.4 recipient GET: resolved ${table} error with partial data ${partialData} is sanitized failure`, async () => {
      const input = fixture();
      input.reads[table] = {
        data: partialData ? input.reads[table].data : null,
        error: { message: "synthetic-dependency-detail" },
      };
      const bound = bindGet(input);
      assertFailedRead(await bound.invoke());
      if (table === "quotes") assert.equal(bound.calls.pending.length, 0);
    });
  }
}

for (const customerPresent of [true, false]) {
  for (const partialData of [false, true]) {
    test(`13.4 recipient GET: resolved pending error, customer ${customerPresent}, partial data ${partialData} is sanitized failure`, async () => {
      const input = fixture();
      if (!customerPresent) input.reads.quotes.data = [];
      input.pending = { data: partialData ? true : null, error: { message: "synthetic-dependency-detail" } };
      assertFailedRead(await bindGet(input).invoke());
    });
  }
}

test("13.4 recipient GET: source errors never publish a partial set even when pending legitimately returns false", async () => {
  const input = fixture(); input.pending.data = false;
  input.reads.customers.error = { message: "synthetic-dependency-detail" };
  input.reads.contacts.error = { message: "synthetic-dependency-detail" };
  assertFailedRead(await bindGet(input).invoke());
});

for (const versionResult of [
  { data: [], error: null },
  { data: null, error: { message: "synthetic-dependency-detail" } },
  { data: [{ quote_id: QUOTE }], error: { message: "synthetic-dependency-detail" } },
]) {
  test(`13.4 recipient GET: version unavailable/error preserves generic404 (${versionResult.data?.length ?? "null"})`, async () => {
    const input = fixture(); input.reads.quote_versions = versionResult;
    const bound = bindGet(input);
    const response = await bound.invoke();
    assert.equal(response.status, 404);
    assert.deepEqual(plain(response.body), { error: "Quote unavailable" });
    assert.deepEqual(bound.calls.queries.map((call) => call.table), ["quote_versions"]);
    assert.equal(bound.calls.pending.length, 0);
  });
}

for (const denial of ["context", "capability"] as const) {
  test(`13.4 recipient GET: ${denial} denial stays generic403 before DB factory`, async () => {
    const input = fixture();
    if (denial === "context") input.contextOk = false; else input.capabilityGranted = false;
    const bound = bindGet(input);
    const response = await bound.invoke();
    assert.equal(response.status, 403);
    assert.deepEqual(plain(response.body), { error: "Not authorized" });
    assert.equal(bound.calls.factory, 0);
    assert.equal(bound.calls.queries.length, 0);
    assert.equal(bound.calls.pending.length, 0);
    assert.equal(bound.calls.capability.length, denial === "context" ? 0 : 1);
  });
}

for (const omitRoles of [false, true]) {
  test(`13.4 recipient GET: own linked read predicates and send capability are preserved, fallback roles ${omitRoles}`, async () => {
    const input = fixture(); input.omitRoles = omitRoles;
    const bound = bindGet(input); await bound.invoke();
    assert.deepEqual(plain(bound.calls.capability), [{ roles: ["tenant_admin"], module: "quotes", capability: "Quotes.Send" }]);
    assert.deepEqual(plain(bound.calls.queries), [
      { table: "quote_versions", columns: "quote_id", filters: [["tenant_id", TENANT], ["id", VERSION]], archived: [], limit: 1 },
      { table: "quotes", columns: "customer_id", filters: [["tenant_id", TENANT], ["id", QUOTE]], archived: [], limit: 1 },
      { table: "customers", columns: "id,display_name,email", filters: [["tenant_id", TENANT], ["id", CUSTOMER]], archived: [["archived_at", null]], limit: 1 },
      { table: "contacts", columns: "id,name,email", filters: [["tenant_id", TENANT], ["customer_id", CUSTOMER]], archived: [["archived_at", null]], limit: null },
    ]);
    assert.deepEqual(plain(bound.calls.pending), [{ name: "has_pending_quote_email_delivery", args: { p_tenant_id: TENANT, p_quote_version_id: VERSION } }]);
  });
}

for (const rejectAt of ["quote_versions", "quotes", "customers", "contacts", "pending", "factory"] as const) {
  test(`13.4 recipient GET: thrown ${rejectAt} dependency remains rejected, never success data`, async () => {
    const input = fixture(); input.rejectAt = rejectAt;
    const bound = bindGet(input);
    // This preserves the existing handler rejection contract. It does not assert
    // an exact Next/framework HTTP status or body for a thrown dependency.
    await assert.rejects(bound.invoke(), (error) => error === bound.rejection);
  });
}
