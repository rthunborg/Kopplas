import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";

type ScanStatus = { kind: "hidden" | "never" | "failed" }
  | { kind: "elapsed"; elapsedMinutes: number; partial?: true };
type Model = { items: { id: string; readAt: string | null }[]; unreadCount: number; unavailable: boolean; scanStatus: ScanStatus };
type Response = { data: unknown; error: unknown };
type Operation = { table: string; method: string; args: unknown[] };
const now = Date.parse("2026-01-02T12:00:00Z");
const finished = "2026-01-02T11:58:00Z";
const tenant = "synthetic-own-tenant";
const recipient = "synthetic-own-recipient";
const rawItem = { id: "synthetic-notice", category: "quote.follow_up_due", title: "Synthetic reminder", body: "Synthetic body", route: "/quotes/synthetic", read_at: null, created_at: finished };
const partialCopy = "Den senaste skanningen är inte slutförd.";

/** Actual read model + formatter + permission matrix and roles. Only the context and
 * query/client boundaries are fabricated. No real resolver, SDK, API or provider import. */
function setup(options: {
  authenticated?: boolean; role?: string; roles?: readonly string[]; omitRoles?: boolean;
  run?: Record<string, unknown> | null; runError?: boolean; notificationError?: boolean;
  items?: Record<string, unknown>[];
} = {}) {
  const operations: Operation[] = [];
  const calls = { client: 0, context: 0 };
  const response = (table: string): Response => table === "notifications"
    ? { data: options.items ?? [rawItem], error: options.notificationError ? { message: "SYNTHETIC_PRIVATE_ERROR" } : null }
    : { data: options.run === undefined ? { outcome: "completed", finished_at: finished } : options.run,
      error: options.runError ? { message: "SYNTHETIC_PRIVATE_ERROR" } : null };
  function builder(table: string) {
    const record = (method: string, ...args: unknown[]) => { operations.push({ table, method, args }); return query; };
    const query = {
      select: (...args: unknown[]) => record("select", ...args),
      eq: (...args: unknown[]) => record("eq", ...args),
      order: (...args: unknown[]) => record("order", ...args),
      limit: (...args: unknown[]) => record("limit", ...args),
      maybeSingle: async () => { record("maybeSingle"); return response(table); },
      then: (fulfilled: (value: Response) => unknown) => Promise.resolve(response(table)).then(fulfilled),
    };
    return query;
  }
  const client = { from: (table: string) => {
    assert.ok(table === "notifications" || table === "job_runs", "Only existing fixed tables are admitted");
    operations.push({ table, method: "from", args: [] }); return builder(table);
  } };
  class FixedDate extends Date { static now() { return now; } }
  function load(relative: string, imports: Record<string, unknown> = {}) {
    const source = readFileSync(resolve(process.cwd(), relative), "utf8");
    const compiled = ts.transpileModule(source, { fileName: relative, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    const loadedModule = { exports: {} as Record<string, unknown> };
    runInNewContext(compiled, {
      module: loadedModule, exports: loadedModule.exports, Date: FixedDate,
      require: (id: string) => {
        if (Object.hasOwn(imports, id)) return imports[id];
        throw new Error("Unapproved scan test import");
      },
    }, { timeout: 1000 });
    return loadedModule.exports;
  }
  const roles = load("src/server/authz/roles.ts");
  const permissions = load("src/server/authz/permission-matrix.ts", { "./roles": roles });
  const businessDate = load("src/lib/datetime/business-date.ts");
  const presentation = load("src/components/notifications/notification-presentation.ts", {
    "@/lib/datetime/business-date": businessDate,
  });
  const reader = load("src/server/notifications/read-model.ts", {
    "@/server/db/supabase-server-client": { createSupabaseServerClient: async () => { calls.client += 1; return client; } },
    "@/server/auth/resolve-tenant-context": { resolveTenantContext: async () => {
      calls.context += 1;
      return options.authenticated === false ? { ok: false, code: "TENANT_MEMBERSHIP_REQUIRED" } : {
        ok: true, data: { tenantId: tenant, userId: recipient, role: options.role ?? "tenant_admin",
          ...(options.omitRoles ? {} : { roles: options.roles ?? ["tenant_admin"] }) },
      };
    } },
    "@/server/authz/permission-matrix": permissions,
  });
  return {
    read: reader.readPersonalNotifications as () => Promise<Model>,
    format: presentation.formatNotificationScanStatus as (status: ScanStatus) => string | null,
    calls, operations,
  };
}
function snapshot(value: unknown): unknown { return JSON.parse(JSON.stringify(value)); }

for (const minutes of [2, 121]) {
  test(`persisted partial at ${minutes} minutes remains elapsed-compatible but visibly incomplete`, async () => {
    const h = setup({ run: { outcome: "partial", finished_at: new Date(now - minutes * 60_000).toISOString(),
      cursor: "SYNTHETIC_CURSOR_MUST_NOT_LEAK", error_summary: "SYNTHETIC_PRIVATE_ERROR", tenant_id: tenant } });
    const model = await h.read();
    assert.deepEqual(snapshot(model.scanStatus), { kind: "elapsed", elapsedMinutes: minutes, partial: true });
    assert.equal(h.format(model.scanStatus), partialCopy);
    assert.equal(model.unavailable, false); assert.equal(model.unreadCount, 1);
    assert.deepEqual(snapshot(model.items.map(item => item.id)), [rawItem.id]);
    assert.deepEqual(Object.keys(model.scanStatus).sort(), ["elapsedMinutes", "kind", "partial"]);
    assert.ok(!JSON.stringify(model).includes("SYNTHETIC_CURSOR_MUST_NOT_LEAK"));
    assert.ok(!JSON.stringify(model).includes("SYNTHETIC_PRIVATE_ERROR"));
    assert.ok(!JSON.stringify(model.scanStatus).includes(tenant));
  });
}

test("same real reader retains exact current-tenant/recipient/producer query boundaries", async () => {
  const h = setup({ run: { outcome: "partial", finished_at: finished } });
  await h.read();
  const select = h.operations.filter(op => op.method === "select");
  assert.deepEqual(select.map(op => [op.table, op.args[0]]), [
    ["notifications", "id,category,title,body,route,read_at,created_at"], ["job_runs", "finished_at,outcome"],
  ]);
  assert.deepEqual(h.operations.filter(op => op.method === "eq").map(op => [op.table, ...op.args]), [
    ["notifications", "tenant_id", tenant], ["notifications", "recipient_user_id", recipient],
    ["job_runs", "tenant_id", tenant], ["job_runs", "producer", "quotes.follow-up-reminders"],
  ]);
  const limits = h.operations.filter(op => op.method === "limit");
  assert.deepEqual(limits.map(op => [op.table, ...op.args]), [["notifications", 100], ["job_runs", 1]]);
  const ordering = h.operations.filter(op => op.method === "order");
  assert.deepEqual(ordering.map(op => [op.table, op.args[0], (op.args[1] as { ascending: boolean }).ascending]), [
    ["notifications", "created_at", false], ["job_runs", "finished_at", false],
  ]);
});

for (const minutes of [2, 121]) {
  test(`completed scan at ${minutes} minutes keeps original exact payload and copy`, async () => {
    const h = setup({ run: { outcome: "completed", finished_at: new Date(now - minutes * 60_000).toISOString() } });
    const model = await h.read();
    assert.deepEqual(snapshot(model.scanStatus), { kind: "elapsed", elapsedMinutes: minutes });
    assert.equal(Object.hasOwn(model.scanStatus, "partial"), false);
    assert.equal(h.format(model.scanStatus), minutes < 60
      ? "Senaste skanning: mindre än en timme sedan." : "Senaste skanning: Skannad för 2 tim sedan.");
  });
}

test("later completed result clears the optional partial flag rather than retaining stale status", async () => {
  const pending = setup({ run: { outcome: "partial", finished_at: finished } });
  const complete = setup({ run: { outcome: "completed", finished_at: finished } });
  assert.equal(pending.format((await pending.read()).scanStatus), partialCopy);
  const status = (await complete.read()).scanStatus;
  assert.equal(Object.hasOwn(status, "partial"), false);
  assert.equal(complete.format(status), "Senaste skanning: mindre än en timme sedan.");
});

test("failed outcome retains failure copy rather than partial or elapsed success", async () => {
  const h = setup({ run: { outcome: "failed", finished_at: finished } });
  const model = await h.read();
  assert.deepEqual(snapshot(model.scanStatus), { kind: "failed" });
  assert.equal(h.format(model.scanStatus), "Senaste skanning misslyckades. Försök igen senare.");
});
test("no persisted run retains never-scanned copy and existing personal results", async () => {
  const h = setup({ run: null }); const model = await h.read();
  assert.deepEqual(snapshot(model.scanStatus), { kind: "never" });
  assert.equal(h.format(model.scanStatus), "Ingen tidigare skanning.");
  assert.equal(model.unreadCount, 1); assert.equal(model.unavailable, false);
});
test("non-admin personal access hides scan state and never queries operational history", async () => {
  const h = setup({ role: "projektledare", roles: ["projektledare"], run: { outcome: "partial", finished_at: finished } });
  const model = await h.read();
  assert.deepEqual(snapshot(model.scanStatus), { kind: "hidden" }); assert.equal(h.format(model.scanStatus), null);
  assert.equal(model.unavailable, false); assert.equal(model.items.length, 1);
  assert.equal(h.operations.some(op => op.table === "job_runs"), false);
});
test("explicit roles stay authoritative and legacy admin role fallback is preserved", async () => {
  const explicit = setup({ role: "tenant_admin", roles: ["montor"] });
  assert.equal((await explicit.read()).scanStatus.kind, "hidden");
  assert.equal(explicit.operations.some(op => op.table === "job_runs"), false);
  const legacy = setup({ role: "tenant_admin", omitRoles: true, run: { outcome: "partial", finished_at: finished } });
  assert.equal(legacy.format((await legacy.read()).scanStatus), partialCopy);
});
test("denied tenant context stays unavailable without constructing a client or any query", async () => {
  const h = setup({ authenticated: false }); const model = await h.read();
  assert.deepEqual(snapshot(model), { items: [], unreadCount: 0, unavailable: true, scanStatus: { kind: "hidden" } });
  assert.equal(h.calls.client, 0); assert.equal(h.operations.length, 0);
});
test("notification read error withholds items and scan history rather than showing partial", async () => {
  const h = setup({ notificationError: true, run: { outcome: "partial", finished_at: finished } });
  const model = await h.read();
  assert.deepEqual(snapshot(model), { items: [], unreadCount: 0, unavailable: true, scanStatus: { kind: "hidden" } });
  assert.equal(h.operations.some(op => op.table === "job_runs"), false);
});
test("operational read denial/failure hides scan only and preserves successful personal items", async () => {
  const h = setup({ runError: true, run: { outcome: "partial", finished_at: finished } });
  const model = await h.read();
  assert.deepEqual(snapshot(model.scanStatus), { kind: "hidden" }); assert.equal(h.format(model.scanStatus), null);
  assert.equal(model.unavailable, false); assert.equal(model.items.length, 1); assert.equal(model.unreadCount, 1);
  assert.ok(!JSON.stringify(model).includes("SYNTHETIC_PRIVATE_ERROR"));
});
test("empty personal results can truthfully carry partial status without manufacturing a notification", async () => {
  const h = setup({ items: [], run: { outcome: "partial", finished_at: finished } });
  const model = await h.read();
  assert.equal(model.items.length, 0); assert.equal(model.unreadCount, 0); assert.equal(model.unavailable, false);
  assert.equal(h.format(model.scanStatus), partialCopy);
});
