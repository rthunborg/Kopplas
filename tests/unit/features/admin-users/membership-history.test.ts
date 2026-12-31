import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as ts from "typescript";
import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import * as roleCatalogue from "@/server/authz/role-catalogue";
import * as roles from "@/server/authz/roles";
import * as readModel from "@/features/admin-users/read-model";
import { readMembershipHistory, MEMBERSHIP_HISTORY_PAGE_BUDGET } from "@/features/admin-users/membership-history";
import { RLS_PAGE_SIZE } from "@/server/read-models/pagination";
import type { AdminUserDetail } from "@/features/admin-users/read";

const TENANT = "10000000-0000-0000-0000-000000000001";
const ACTOR = "10000000-0000-0000-0000-000000000002";
const ADMIN = "10000000-0000-0000-0000-000000000003";
const TARGET = "10000000-0000-0000-0000-000000000004";
const OTHER = "10000000-0000-0000-0000-000000000005";
const ERROR = "Användarna kunde inte läsas. Försök igen om en stund.";
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
function event(n: number, patch: Record<string, unknown> = {}) {
  return { id: id(n), event_type: "membership_re_role", created_at: "2026-12-31T12:00:00.123456+00:00", ...patch };
}
const events = (count: number) => Array.from({ length: count }, (_, i) => event(count - i));
type Reply = { data: unknown; error: unknown; count?: unknown };
type Change = (reply: Reply, from: number) => Reply | Promise<Reply>;
type Options = {
  authenticated?: boolean;
  missingTarget?: boolean;
  membershipError?: boolean;
  targetStatus?: string;
  change?: Change;
};

/** Synthetic SDK boundary. Authority/role decisions use the real unchanged production modules. */
function fixture(rows: unknown[], options: Options = {}) {
  const queries: Query[] = [];
  const ranges: [number, number][] = [];
  const sequence: string[] = [];
  let membershipSeen = false, claimsCalls = 0;
  const target = {
    id: TARGET, invited_email: "member@example.test", status: options.targetStatus ?? "disabled",
    role: "montor", created_at: "2026-01-01T12:00:00Z", invitation_expires_at: null,
  };
  class Query {
    columns = "";
    selectOptions: unknown;
    filters = new Map<string, unknown>();
    orders: [string, { ascending: boolean }][] = [];
    readonly table: string;
    constructor(table: string) { this.table = table; }
    select(columns: string, selectOptions?: unknown): this {
      this.columns = columns; this.selectOptions = selectOptions; return this;
    }
    eq(column: string, value: unknown): this { this.filters.set(column, value); return this; }
    order(column: string, value: { ascending: boolean }): this { this.orders.push([column, value]); return this; }
    async limit(size: number): Promise<Reply> {
      assert.equal(this.table, "tenant_memberships");
      assert.equal(size, 10);
      assert.equal(this.filters.get("user_id"), ACTOR);
      assert.equal(this.filters.get("status"), "active");
      sequence.push("actor_membership");
      return { data: [{ id: ADMIN, tenant_id: TENANT, status: "active", role: "tenant_admin", created_at: "2025-01-01T12:00:00Z", tenants: { name: "Synthetic" } }], error: null };
    }
    async maybeSingle(): Promise<Reply> {
      assert.equal(this.table, "tenant_memberships");
      assert.equal(this.columns, "id, invited_email, status, role, created_at, invitation_expires_at");
      assert.equal(this.filters.get("tenant_id"), TENANT);
      sequence.push("target_membership");
      membershipSeen = !options.missingTarget && !options.membershipError && this.filters.get("id") === TARGET;
      return { data: membershipSeen ? target : null, error: options.membershipError ? { message: "PRIVATE_MEMBERSHIP_ERROR" } : null };
    }
    async range(from: number, to: number): Promise<Reply> {
      assert.equal(this.table, "audit_events");
      assert.equal(membershipSeen, true);
      ranges.push([from, to]); sequence.push("history_page");
      const reply = { data: rows.slice(from, to + 1), error: null, count: rows.length };
      return options.change ? options.change(reply, from) : reply;
    }
    then(resolve: (reply: Reply) => unknown, reject?: (reason: unknown) => unknown) {
      let reply: Reply;
      if (this.table === "membership_roles") {
        assert.equal(this.filters.get("tenant_id"), TENANT);
        const membership = this.filters.get("membership_id");
        assert.ok(membership === ADMIN || membership === TARGET);
        sequence.push(membership === ADMIN ? "actor_roles" : "target_roles");
        reply = { data: [{ role: membership === ADMIN ? "tenant_admin" : "montor" }], error: null };
      } else {
        // The baseline's genuine unpaged audit request remains a valid thenable, capped at1000.
        assert.equal(this.table, "audit_events");
        assert.equal(membershipSeen, true);
        sequence.push("history_unpaged");
        reply = { data: rows.slice(0, 1000), error: null, count: rows.length };
      }
      return Promise.resolve(reply).then(resolve, reject);
    }
  }
  const client = {
    auth: { getClaims: async () => {
      claimsCalls += 1;
      return { data: options.authenticated === false ? null : { claims: { sub: ACTOR, email: "admin@example.test" } }, error: null };
    } },
    from(table: string) {
      assert.ok(["tenant_memberships", "membership_roles", "audit_events"].includes(table));
      const query = new Query(table); queries.push(query); return query;
    },
  };
  return { client, queries, ranges, sequence, target, claimsCalls: () => claimsCalls };
}

type DetailRead = (membershipId: string) => Promise<{ detail: AdminUserDetail | null; error: string | null }>;
function actualReader(createClient: () => unknown) {
  const source = readFileSync(new URL("../../../../src/features/admin-users/read.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled: { exports: { readAdminUserDetail?: DetailRead } } = { exports: {} };
  let factoryCalls = 0;
  vm.runInNewContext(output, {
    module: compiled, exports: compiled.exports,
    require(name: string) {
      if (name === "@/server/db/supabase-server-client") return {
        createSupabaseServerClient: async () => { factoryCalls += 1; return createClient(); },
      };
      if (name === "@/server/auth/resolve-tenant-context") return { resolveTenantContext };
      if (name === "@/server/authz/role-catalogue") return roleCatalogue;
      if (name === "@/server/authz/roles") return roles;
      if (name === "./read-model") return readModel;
      if (name === "./membership-history") return { readMembershipHistory };
      throw new Error("Unapproved membership-history test import");
    },
  }, { timeout: 1000 });
  const read = compiled.exports.readAdminUserDetail;
  assert.ok(read);
  return { read, factoryCalls: () => factoryCalls };
}
const collect = (rows: unknown[], change?: Change) => readMembershipHistory(async (from, to) => {
  const reply = { data: rows.slice(from, to + 1), error: null, count: rows.length };
  return change ? change(reply, from) : reply;
});

test("[P0] 11.3 detail preserves the older lifecycle event beyond1000 without metadata", async () => {
  const rows = events(1001).map(row => ({ ...row, metadata: { private: "PRIVATE_AUDIT_METADATA" }, actor_user_id: ACTOR }));
  const f = fixture(rows), reader = actualReader(() => f.client);

  const result = await reader.read(TARGET);

  assert.equal(result.error, null);
  assert.ok(result.detail);
  assert.equal(result.detail.events.length, 1001);
  assert.equal(result.detail.events.at(-1)?.id, id(1));
  assert.equal(result.detail.status, "disabled");
  assert.equal(result.detail.effectivePermissions.length, 0);
  assert.equal(reader.factoryCalls(), 1);
  assert.equal(f.claimsCalls(), 1);
  assert.deepEqual(f.ranges, [[0, 499], [500, 999], [1000, 1499]]);
  assert.ok(f.sequence.indexOf("target_membership") < f.sequence.indexOf("history_page"));
  assert.ok(f.sequence.lastIndexOf("history_page") < f.sequence.indexOf("target_roles"));
  for (const query of f.queries.filter(q => q.table === "audit_events")) {
    assert.equal(query.columns, "id, event_type, created_at");
    assert.deepEqual(JSON.parse(JSON.stringify(query.selectOptions)), { count: "exact" });
    assert.deepEqual([...query.filters], [["tenant_id", TENANT], ["target_id", TARGET]]);
    assert.deepEqual(JSON.parse(JSON.stringify(query.orders)), [["created_at", { ascending: false }], ["id", { ascending: false }]]);
  }
  assert.deepEqual(Object.keys(result.detail.events[0]!).sort(), ["createdAt", "eventType", "id"]);
  assert.equal(JSON.stringify(result.detail).includes("PRIVATE_AUDIT_METADATA"), false);
  assert.equal(Object.hasOwn(result.detail.events[0]!, "actor_user_id"), false);
});

test("[P0] empty/exact500/exact1000/short history pages stop at the proved total", async () => {
  for (const count of [0, 500, 1000, 501]) {
    const f = fixture(events(count)), reader = actualReader(() => f.client);
    const result = await reader.read(TARGET);
    assert.equal(result.error, null);
    assert.equal(result.detail?.events.length, count);
    assert.equal(f.ranges.length, Math.max(1, Math.ceil(count / RLS_PAGE_SIZE)));
  }
});

test("[P0] unauthenticated admission never queries target membership or history", async () => {
  const f = fixture(events(1), { authenticated: false });
  const result = await actualReader(() => f.client).read(TARGET);
  assert.equal(result.detail, null);
  assert.equal(result.error, ERROR);
  assert.equal(f.queries.length, 0);
  assert.equal(f.ranges.length, 0);
});

test("[P0] absent, failed or mismatched target membership refuses before audit access", async () => {
  for (const options of [{ missingTarget: true }, { membershipError: true }, {}]) {
    const f = fixture(events(1), options);
    const result = await actualReader(() => f.client).read(Object.keys(options).length ? TARGET : OTHER);
    assert.equal(result.detail, null);
    assert.equal(result.error, ERROR);
    assert.equal(f.queries.some(q => q.table === "audit_events"), false);
  }
});

test("[P0] a later history error hides the whole detail and does not continue to target roles", async () => {
  const f = fixture(events(501), { change: (reply, from) => from === 0 ? reply : {
    ...reply, error: { message: "PRIVATE_AUDIT_ERROR" },
  } });
  const result = await actualReader(() => f.client).read(TARGET);
  assert.equal(result.detail, null);
  assert.equal(result.error, ERROR);
  assert.equal(JSON.stringify(result).includes("PRIVATE_AUDIT"), false);
  assert.equal(f.sequence.includes("target_roles"), false);
  assert.equal(f.ranges.length, 2);
});

test("[P0] null/invalid later response, shorter page, count drift or rejection cannot publish history", async () => {
  const changes: Change[] = [
    (reply, from) => from === 0 ? reply : { ...reply, data: null },
    (reply, from) => from === 0 ? reply : { ...reply, data: [] },
    (reply, from) => from === 0 ? reply : { ...reply, count: 502 },
    (reply, from) => from === 0 ? reply : Promise.reject(new Error("PRIVATE_REJECTION")),
  ];
  for (const change of changes) assert.deepEqual(await collect(events(501), change), { ok: false });
  for (const count of [undefined, -1, 0.5, "0"]) {
    assert.deepEqual(await collect([], () => ({ data: [], error: null, count })), { ok: false });
  }
  assert.deepEqual(await collect([], () => ({ data: null, error: null, count: 0 })), { ok: false });
  assert.deepEqual(await collect([], () => ({ data: [], error: undefined, count: 0 })), { ok: false });
});

test("[P0] invalid selected event fields refuse instead of stringifying malformed values", async () => {
  for (const row of [null, [], event(1, { id: "bad" }), event(1, { event_type: {} }),
    event(1, { event_type: "" }), event(1, { created_at: null }), event(1, { created_at: "2026-02-30T12:00:00Z" })]) {
    assert.deepEqual(await collect([row]), { ok: false });
  }
});

test("[P0] equal timestamps have descending unique event IDs across pages", async () => {
  const rows = events(501);
  assert.equal((await collect(rows)).ok, true);
  const reversed = [...rows];
  [reversed[499], reversed[500]] = [reversed[500]!, reversed[499]!];
  assert.deepEqual(await collect(reversed), { ok: false });
  const duplicate = [...rows]; duplicate[500] = duplicate[499]!;
  assert.deepEqual(await collect(duplicate), { ok: false });
});

test("[P0] UTC-equivalent offsets retain microsecond event chronology", async () => {
  const newer = event(1, { created_at: "2026-12-31T13:00:00.000002+01:00" });
  const older = event(2, { created_at: "2026-12-31T12:00:00.000001Z" });
  assert.equal((await collect([newer, older])).ok, true);
  assert.deepEqual(await collect([older, newer]), { ok: false });
});

test("[P0] exact safety boundary completes with no probe and a known overflow fails immediately", async () => {
  const rows = events(MEMBERSHIP_HISTORY_PAGE_BUDGET * RLS_PAGE_SIZE);
  let calls = 0;
  const result = await readMembershipHistory(async (from, to) => {
    calls += 1;
    return { data: rows.slice(from, to + 1), error: null, count: rows.length };
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.length, rows.length);
  assert.equal(calls, MEMBERSHIP_HISTORY_PAGE_BUDGET);
  calls = 0;
  assert.deepEqual(await readMembershipHistory(async () => {
    calls += 1;
    return { data: rows.slice(0, RLS_PAGE_SIZE), error: null, count: rows.length + 1 };
  }), { ok: false });
  assert.equal(calls, 1);
});

test("[P0] event history cannot grant lifecycle rights or change the stored role projection", async () => {
  for (const status of ["active", "disabled", "ended"]) {
    const f = fixture([event(1, { event_type: "membership_activated" })], { targetStatus: status });
    const result = await actualReader(() => f.client).read(TARGET);
    assert.ok(result.detail);
    assert.equal(result.detail.status, status);
    assert.equal(result.detail.role, "montor");
    assert.deepEqual(Array.from(result.detail.roles), ["montor"]);
    assert.deepEqual(result.detail.effectivePermissions, roleCatalogue.effectivePermissionsForMembership(status, ["montor"]));
  }
});

test("[P0] separate traversals and client failures preserve the generic failure/healthy-empty distinction", async () => {
  assert.equal((await collect(events(1))).ok, true);
  assert.deepEqual(await collect([]), { ok: true, data: [] });
  const result = await actualReader(() => { throw new Error("PRIVATE_CLIENT_ERROR"); }).read(TARGET);
  assert.equal(result.detail, null);
  assert.equal(result.error, ERROR);
});
