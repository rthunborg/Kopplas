import assert from "node:assert/strict";
import { test } from "node:test";
import { readDashboardActiveJobs } from "@/server/read-models/dashboard-active-jobs";
import type { ResolveTenantContextResult } from "@/server/auth/resolve-tenant-context-core";
import type { TenantRole } from "@/server/authz/roles";

const tenantId = "00000000-0000-0000-0000-000000000001";
const instant = "2026-12-11T12:15:00.123456+00:00";
const planned = "2026-12-14";
const validId = (id: number) => `10000000-0000-0000-0000-${id.toString(16).padStart(12, "0")}`;
const row = (id: number, overrides: Record<string, unknown> = {}) => ({
  id: validId(id), title: "Testjobb", status: "created", planned_start_date: null,
  planned_end_date: null, updated_at: instant, ...overrides,
});

function signedClient(reply: () => { data?: unknown; error?: unknown }) {
  const calls: unknown[][] = [];
  const query = {
    eq(...args: unknown[]) { calls.push(["eq", ...args]); return query; },
    is(...args: unknown[]) { calls.push(["is", ...args]); return query; },
    in(...args: unknown[]) { calls.push(["in", ...args]); return query; },
    order(...args: unknown[]) { calls.push(["order", ...args]); return query; },
    async limit(...args: unknown[]) { calls.push(["limit", ...args]); return reply(); },
  };
  const client = {
    from(table: string) {
      calls.push(["from", table]);
      return { select(columns: string) { calls.push(["select", columns]); return query; } };
    },
  };
  return { calls, client: client as unknown as NonNullable<Parameters<typeof readDashboardActiveJobs>[0]>["client"] };
}

function context(roles: TenantRole[]): ResolveTenantContextResult {
  return { ok: true, data: { tenantId, userId: validId(90), role: roles[0], roles,
    status: "active", userEmail: null, tenantName: null } };
}

async function read(data: unknown) {
  const { client } = signedClient(() => ({ data, error: null }));
  return readDashboardActiveJobs({ client, resolveContext: async () => context(["tenant_admin"]) });
}

test("applies trusted tenant, archive, active-status and stable-order predicates before limit six", async () => {
  const source = [
    ...Array.from({ length: 1_001 }, (_, n) => row(n + 50, {
      status: n % 2 === 0 ? "done" : "cancelled", updated_at: "2026-12-12T12:00:00Z",
    })),
    row(40, { archived_at: instant, updated_at: "2026-12-12T12:00:00Z" }),
    row(1, { planned_start_date: planned }),
  ].map(value => ({ ...value, tenant_id: tenantId }));
  const { calls, client } = signedClient(() => {
    assert.deepEqual(calls, [
      ["authority"], ["from", "jobs"], ["select", "id,title,status,planned_start_date,planned_end_date,updated_at"],
      ["eq", "tenant_id", tenantId], ["is", "archived_at", null], ["in", "status", ["created", "in_progress"]],
      ["order", "updated_at", { ascending: false }], ["order", "id", { ascending: true }], ["limit", 6],
    ]);
    // Simulate the filtered source response. The separate RLS case exercises PostgreSQL.
    return { data: source.filter(value => !("archived_at" in value) && value.status === "created").slice(0, 6), error: null };
  });
  const result = await readDashboardActiveJobs({ client, resolveContext: async options => {
    assert.equal(options?.client, client);
    calls.push(["authority"]);
    return context(["montor", "projektledare"]);
  } });
  assert.equal(result?.ok, true);
  assert.deepEqual(result?.ok && result.data.rows.map(value => value.id), [validId(1)]);
});

test("ineligible roles and invalidated authority cannot access the jobs query", async () => {
  const { calls, client } = signedClient(() => { throw new Error("Must not query"); });
  for (const role of ["montor", "saljare", "ekonomi"] as const) {
    assert.equal(await readDashboardActiveJobs({ client, resolveContext: async () => context([role]) }), null);
  }
  assert.equal(await readDashboardActiveJobs({ client, resolveContext: async () => ({
    ok: false, code: "TENANT_MEMBERSHIP_REQUIRED", message: "No membership",
  }) }), null);
  assert.deepEqual(calls, []);
});

test("returns five allowlisted rows and keeps valid microsecond ordering and nullable dates", async () => {
  const result = await read([
    row(8, { title: null, status: "in_progress" }),
    row(1, { status: "in_progress", planned_end_date: planned, updated_at: "2026-12-11T12:15:00.123455Z" }),
    row(2, { planned_start_date: planned, updated_at: "2026-12-11T12:15:00.123455+00:00" }),
    row(3, { planned_start_date: planned, planned_end_date: planned, updated_at: "2026-12-11T12:15:00.123454Z",
      accepted_value_ore: 312345678, contact_email: "private@example.test", card_outcomes: { private: true } }),
    row(4, { updated_at: "2026-12-11T12:15:00.123453Z" }),
    row(5, { updated_at: "2026-12-11T12:15:00.123452Z" }),
  ]);
  assert.ok(result?.ok);
  assert.equal(result.data.hasMore, true);
  assert.deepEqual(result.data.rows.map(value => value.id), [8, 1, 2, 3, 4].map(validId));
  assert.deepEqual(result.data.rows.map(value => [value.plannedStartDate, value.plannedEndDate]),
    [[null, null], [null, planned], [planned, null], [planned, planned], [null, null]]);
  assert.equal(result.data.rows[0].title, null);
  assert.equal(result.data.rows[0].updatedAt, instant);
  assert.doesNotMatch(JSON.stringify(result), /private|312345678/);
});

test("zero and exactly five valid rows remain successful without an invented total", async () => {
  assert.deepEqual(await read([]), { ok: true, data: { rows: [], hasMore: false } });
  const five = await read([1, 2, 3, 4, 5].map(id => row(id)));
  assert.ok(five?.ok);
  assert.equal(five.data.hasMore, false);
  assert.equal(five.data.rows.length, 5);
});

test("refuses any malformed, duplicate or out-of-order row, including the lookahead", async () => {
  const five = [1, 2, 3, 4, 5].map(id => row(id));
  for (const data of [
    null, undefined, {}, [null], [...five, row(6), row(7)],
    [row(1, { id: "../stale" })], [row(1, { title: 200 })],
    [row(1, { updated_at: "2026-02-31T12:00:00Z" })], [row(1, { updated_at: "2026-12-11" })],
    [row(1), row(1)], [row(2), row(1)], [row(1), row(2, { updated_at: "2026-12-12T12:00:00Z" })],
    [...five, row(6, { status: "done" })], [...five, row(6, { status: "cancelled" })],
    [...five, row(6, { planned_end_date: "2026-02-30" })],
    [...five, row(6, { planned_start_date: undefined })],
  ]) assert.equal((await read(data))?.ok, false);
});

test("query error and exception yield the same generic retry with no partial rows", async () => {
  for (const reply of [
    () => ({ data: [row(1)], error: { message: "private SQL" } }),
    () => { throw new Error("private exception"); },
  ]) {
    const { client } = signedClient(reply);
    assert.deepEqual(await readDashboardActiveJobs({ client, resolveContext: async () => context(["tenant_admin"]) }), {
      ok: false, code: "SERVER_ERROR", message: "Kunde inte läsa aktiva jobb",
    });
  }
});
