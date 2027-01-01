import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { Script } from "node:vm";
import ts from "typescript";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown };
type Call = {
  name: string;
  args: Record<string, unknown>;
  orders: { column: string; ascending: boolean }[];
  range: [number, number] | null;
};
type ConsoleResult = { ok: boolean; data: Row[] | null; code?: string };
type Reader = {
  readOperatorConsole(identifier?: string): Promise<ConsoleResult>;
  readOperatorConsoleResumeState(identifier: string): Promise<unknown>;
};

const denied = { ok: false, code: "OPERATOR_ACCESS_DENIED", data: null };
const target = "00000000-0000-4000-8000-000000000001";
const rawRow = (index: number): Row => ({
  tenant_name: `Synthetic ${index}`,
  canonical_organisation_identity: `SE:${String(index).padStart(10, "0")}`,
  provisioning_state: "first_admin_invite_requested",
  created_at: "2026-01-01T00:00:00.000Z",
  first_admin_state: "requested",
  ignored_private_field: "synthetic-canary",
});

function compile(relativePath: string, imports: Record<string, unknown>) {
  const filename = resolve(process.cwd(), relativePath);
  const source = readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const moduleObject = { exports: {} };
  new Script(output, { filename }).runInNewContext({
    module: moduleObject,
    exports: moduleObject.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
  });
  return moduleObject.exports;
}

function setup(options: {
  rows?: Row[];
  allowed?: boolean;
  fault?: (call: Call, index: number) => Result | undefined;
} = {}) {
  const calls: Call[] = [];
  let gateCalls = 0;
  let clientCalls = 0;
  const sourceRows = options.rows ?? [];
  const orderedRows = new Map<string, Row[]>();
  const projection = compile("src/features/operator-console/projection.ts", {});
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      const call: Call = { name, args, orders: [], range: null };
      const query = {
        order(column: string, order: { ascending: boolean }) {
          call.orders.push({ column, ascending: order.ascending });
          return query;
        },
        range(from: number, to: number) {
          assert.ok(Number.isInteger(from) && from >= 0 && to >= from);
          call.range = [from, to];
          return query;
        },
        then(onfulfilled: (result: Result) => unknown, onrejected: (error: unknown) => unknown) {
          return Promise.resolve().then(() => {
            calls.push(call);
            const fault = options.fault?.(call, calls.length - 1);
            if (fault) return fault;
            assert.equal(name, "operator_console_projection");
            const orderKey = JSON.stringify(call.orders);
            let rows = orderedRows.get(orderKey);
            if (!rows) {
              rows = [...sourceRows];
              for (const order of [...call.orders].reverse()) {
                rows.sort((a, b) => {
                  const left = String(a[order.column]);
                  const right = String(b[order.column]);
                  return (left < right ? -1 : left > right ? 1 : 0) * (order.ascending ? 1 : -1);
                });
              }
              orderedRows.set(orderKey, rows);
            }
            const [from, to] = call.range ?? [0, 999];
            rows = rows.slice(from, Math.min(to + 1, from + 1000));
            return { data: rows, error: null };
          }).then(onfulfilled, onrejected);
        },
      };
      return query;
    },
  };
  const reader = compile("src/server/read-models/operator-console.ts", {
    "@/features/operator-console/projection": projection,
    "@/server/auth/resolve-platform-operator": {
      OPERATOR_ACCESS_DENIED: "OPERATOR_ACCESS_DENIED",
      resolvePlatformOperator: async () => {
        gateCalls++;
        return { ok: options.allowed !== false };
      },
    },
    "@/server/db/supabase-server-client": {
      createSupabaseServerClient: async () => { clientCalls++; return client; },
    },
  }) as Reader;
  return { reader, calls, gates: () => gateCalls, clients: () => clientCalls };
}

// Normalize only the VM realm; assertions inspect actual exported reader results.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("12.2 list includes the older row beyond max_rows and emits exactly five fields", async () => {
  const s = setup({ rows: Array.from({ length: 1001 }, (_, index) => rawRow(1000 - index)) });
  const result = await s.reader.readOperatorConsole();
  assert.equal(result.ok, true);
  assert.equal(result.data?.length, 1001);
  assert.equal(result.data?.at(-1)?.canonicalOrganisationIdentity, "SE:0000001000");
  assert.deepEqual(Object.keys(result.data![0]).sort(), [
    "canonicalOrganisationIdentity", "createdAt", "firstAdminState", "provisioningState", "tenantName",
  ]);
  assert.ok(!JSON.stringify(result).includes("synthetic-canary"));
  assert.equal(s.gates(), 1);
  assert.equal(s.clients(), 1);
  assert.equal(s.calls.length, 3);
  for (const [index, call] of s.calls.entries()) {
    assert.equal(call.name, "operator_console_projection");
    assert.deepEqual(plain(call.args), { p_tenant_id: null });
    assert.deepEqual(plain(call.orders), [
      { column: "created_at", ascending: false },
      { column: "canonical_organisation_identity", ascending: true },
    ]);
    assert.deepEqual(plain(call.range), [index * 500, index * 500 + 499]);
  }
});

test("12.2 list orders timestamp descending before canonical identity ties", async () => {
  const newer = { ...rawRow(5), created_at: "2026-01-02T00:00:00.000Z" };
  const s = setup({ rows: [rawRow(2), rawRow(1), newer] });
  const result = await s.reader.readOperatorConsole();
  assert.deepEqual(plain(result.data?.map(row => row.canonicalOrganisationIdentity)), [
    "SE:0000000005", "SE:0000000001", "SE:0000000002",
  ]);
});

for (const length of [0, 1, 499, 500, 501, 1000]) {
  test(`12.2 complete ${length}-row list has no omitted boundary row`, async () => {
    const s = setup({ rows: Array.from({ length }, (_, index) => rawRow(index)) });
    const result = await s.reader.readOperatorConsole();
    assert.equal(result.ok, true);
    assert.equal(result.data?.length, length);
    assert.equal(s.calls.length, Math.floor(length / 500) + 1);
  });
}

test("12.2 live denied operator never acquires the cookie-bound client or calls an RPC", async () => {
  const s = setup({ allowed: false, rows: [rawRow(1)] });
  assert.deepEqual(plain(await s.reader.readOperatorConsole()), denied);
  assert.equal(s.gates(), 1);
  assert.equal(s.clients(), 0);
  assert.equal(s.calls.length, 0);
});

const faults: Record<string, () => Result> = {
  "database error": () => ({ data: [rawRow(600)], error: { message: "synthetic-private-error" } }),
  "null response": () => ({ data: null, error: null }),
  "non-array response": () => ({ data: { rows: [] }, error: null }),
  "malformed row": () => ({ data: [{ ...rawRow(600), tenant_name: null }], error: null }),
  "null row": () => ({ data: [null], error: null }),
  "repeated page": () => ({ data: Array.from({ length: 500 }, (_, index) => rawRow(index)), error: null }),
  "overlapping row": () => ({ data: [rawRow(499)], error: null }),
  "oversized page": () => ({ data: Array.from({ length: 501 }, (_, index) => rawRow(index + 500)), error: null }),
};
for (const [label, response] of Object.entries(faults)) {
  test(`12.2 ${label} after a valid prefix refuses the whole list`, async () => {
    const s = setup({
      rows: Array.from({ length: 501 }, (_, index) => rawRow(index)),
      fault: (_call, index) => index === 1 ? response() : undefined,
    });
    assert.deepEqual(plain(await s.reader.readOperatorConsole()), denied);
    assert.equal(s.calls.length, 2);
  });
}

test("12.2 a thrown trailing read and duplicate identities in one page fail closed", async () => {
  const throwing = setup({
    rows: Array.from({ length: 501 }, (_, index) => rawRow(index)),
    fault: (_call, index) => {
      if (index === 1) throw new Error("synthetic-private-error");
      return undefined;
    },
  });
  assert.deepEqual(plain(await throwing.reader.readOperatorConsole()), denied);
  const duplicate = setup({ rows: [rawRow(1), rawRow(1)] });
  assert.deepEqual(plain(await duplicate.reader.readOperatorConsole()), denied);
});

test("12.2 implementation bound accepts a complete 100000 rows only after an empty overflow probe", async () => {
  const s = setup({ rows: Array.from({ length: 100000 }, (_, index) => rawRow(index)) });
  const result = await s.reader.readOperatorConsole();
  assert.equal(result.ok, true);
  assert.equal(result.data?.length, 100000);
  assert.equal(s.calls.length, 201);
  assert.deepEqual(plain(s.calls.at(-1)?.range), [100000, 100000]);
});

test("12.2 overflow or failed overflow probe refuses the whole list", async () => {
  for (const overflow of [{ data: [rawRow(100000)], error: null }, { data: null, error: "failure" }]) {
    const s = setup({
      rows: Array.from({ length: 100000 }, (_, index) => rawRow(index)),
      fault: call => call.range?.[0] === 100000 ? overflow : undefined,
    });
    assert.deepEqual(plain(await s.reader.readOperatorConsole()), denied);
    assert.equal(s.calls.length, 201);
  }
});

test("12.2 UUID and canonical detail paths remain single unpaged existing RPCs", async () => {
  for (const identifier of [target, "SE:0000000001"]) {
    const s = setup({ fault: () => ({ data: [rawRow(1)], error: null }) });
    const result = await s.reader.readOperatorConsole(identifier);
    assert.equal(result.ok, true);
    assert.equal(result.data?.length, 1);
    assert.equal(s.calls.length, 1);
    assert.deepEqual(plain(s.calls[0]), {
      name: identifier === target ? "operator_console_projection" : "operator_console_projection_by_identity",
      args: identifier === target ? { p_tenant_id: target } : { p_identity: identifier },
      orders: [], range: null,
    });
  }
});

test("12.2 resume retains its independently guarded target and read-only reconciliation contract", async () => {
  const s = setup({ fault: call => call.name === "operator_console_resume_target"
    ? { data: [{ tenant_id: target, first_admin_attempt: 4 }], error: null }
    : { data: { invitationExpired: true }, error: null } });
  assert.deepEqual(plain(await s.reader.readOperatorConsoleResumeState(target)), {
    tenantId: target, attempt: 4, invitationExpired: true,
  });
  assert.deepEqual(plain(s.calls), [
    { name: "operator_console_resume_target", args: { p_identity: target }, orders: [], range: null },
    { name: "provision_tenant", args: { p_action: "reconcile", p_request: { tenant_id: target } }, orders: [], range: null },
  ]);
  const blocked = setup({ allowed: false });
  assert.equal(await blocked.reader.readOperatorConsoleResumeState(target), null);
  assert.equal(blocked.clients(), 0);
});
