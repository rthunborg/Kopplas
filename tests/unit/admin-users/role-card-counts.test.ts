import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as catalogue from "@/server/authz/role-catalogue";
import * as roles from "@/server/authz/roles";
import * as projection from "@/features/admin-users/read-model";
import type { AdminUserRow } from "@/features/admin-users/read-model";

type ReadExports = {
  roleCatalogueForAdminUsers(rows: readonly AdminUserRow[]): ReturnType<typeof catalogue.buildRoleCatalogue>;
  readAdminUsers(): Promise<{ rows: AdminUserRow[]; error: string | null }>;
  readAdminUsersRoleSurface(): Promise<{ catalogue: ReturnType<typeof catalogue.buildRoleCatalogue> | null; error: string | null }>;
};

// Only the read.ts server ports are inert. The role resolver/catalogue, manifest,
// permission matrix, paged projection and pagination helper are actual modules.
function loadRead(client?: unknown): ReadExports {
  const filename = resolve("src/features/admin-users/read.ts");
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.equal(compiled.diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0);
  const compiledModule = { exports: {} };
  const dependencies: Record<string, unknown> = {
    "@/server/db/supabase-server-client": {
      async createSupabaseServerClient() {
        assert.ok(client, "A pure card test must not reach a server client");
        return client;
      },
    },
    "@/server/auth/resolve-tenant-context": {
      async resolveTenantContext(input: { client: unknown }) {
        assert.equal(input.client, client);
        return { ok: true, data: { tenantId: "tenant-a" } };
      },
    },
    "@/server/authz/role-catalogue": catalogue,
    "@/server/authz/roles": roles,
    "./read-model": projection,
    "./membership-history": {
      async readMembershipHistory() {
        throw new Error("This role-card test must not read membership history");
      },
    },
  };
  runInNewContext(compiled.outputText, {
    module: compiledModule,
    exports: compiledModule.exports,
    require(id: string) {
      assert.ok(Object.hasOwn(dependencies, id), "Only explicit inert ports and real pure dependencies are allowed");
      return dependencies[id];
    },
  }, { filename, timeout: 1_000 });
  return compiledModule.exports as ReadExports;
}

function member(role: string, normalized: readonly string[], status = "active", id = "member-a"): AdminUserRow {
  return { id, email: null, status, role, roles: normalized, createdAt: "2026-01-01T00:00:00Z" };
}

function counts(read: ReadExports, rows: readonly AdminUserRow[]) {
  return Object.fromEntries(read.roleCatalogueForAdminUsers(rows).roles.map(card => [card.role, card.activeMemberCount]));
}

const zero = { tenant_admin: 0, projektledare: 0, montor: 0, saljare: 0, ekonomi: 0 };

function splitReadClient(failChildren = false) {
  const events: string[] = [];
  const calls: { table: string; tenantId: string | null; from: number; to: number }[] = [];
  let committedRole = "saljare";
  const client = {
    from(table: string) {
      assert.ok(table === "tenant_memberships" || table === "membership_roles");
      let tenantId: string | null = null;
      const query = {
        select() { return query; },
        eq(column: string, value: string) {
          assert.equal(column, "tenant_id");
          tenantId = value;
          return query;
        },
        order() { return query; },
        range(from: number, to: number) {
          assert.equal(tenantId, "tenant-a");
          calls.push({ table, tenantId, from, to });
          if (table === "tenant_memberships") {
            // Capture the old root; the complete synthetic role change commits
            // before the independent child read, just like separate requests.
            const captured = [{ id: "member-a", role: committedRole, status: "active", invited_email: null, created_at: "2026-01-01T00:00:00Z" }];
            events.push("root-snapshot");
            committedRole = "montor";
            events.push("role-change-committed");
            return Promise.resolve({ data: captured.slice(from, to + 1), error: null });
          }
          events.push("normalized-child-read");
          if (failChildren) return Promise.resolve({ data: null, error: { message: "synthetic read refusal" } });
          return Promise.resolve({
            data: [{ membership_id: "member-a", role: committedRole }].slice(from, to + 1),
            error: null,
          });
        },
      };
      return query;
    },
  };
  return { client, calls, events, currentRole: () => committedRole };
}

test("[11.4] role cards agree with normalized assignments when root and child reads straddle a role change", async () => {
  const fixture = splitReadClient();
  const read = loadRead(fixture.client);

  const result = await read.readAdminUsers();

  assert.equal(result.error, null);
  assert.deepEqual(fixture.events, ["root-snapshot", "role-change-committed", "normalized-child-read"]);
  assert.equal(fixture.currentRole(), "montor");
  assert.deepEqual(result.rows.map(row => ({ role: row.role, roles: row.roles })), [{ role: "saljare", roles: ["montor"] }]);
  assert.deepEqual(counts(read, result.rows), { ...zero, montor: 1 });
  assert.deepEqual(catalogue.resolveMembershipRoles(result.rows[0]!.role, result.rows[0]!.roles), ["montor"]);
  assert.deepEqual(fixture.calls.map(call => ({ table: call.table, tenantId: call.tenantId })), [
    { table: "tenant_memberships", tenantId: "tenant-a" },
    { table: "membership_roles", tenantId: "tenant-a" },
  ]);
});

test("[11.4] valid normalized roles replace stale primary counts and duplicates count once per role", () => {
  const read = loadRead();
  const rows = [member("saljare", ["montor", "montor", "ekonomi", "unsupported"])];

  assert.deepEqual(counts(read, rows), { ...zero, montor: 1, ekonomi: 1 });
});

test("[11.4] legacy primary fallback remains when normalized roles are empty or invalid", () => {
  const read = loadRead();
  const rows = [member("saljare", []), member("montor", ["unsupported"], "active", "member-b")];

  assert.deepEqual(counts(read, rows), { ...zero, saljare: 1, montor: 1 });
});

test("[11.4] unknown primary values do not hide valid assignments or invent a role", () => {
  const read = loadRead();
  const rows = [member("unsupported", ["ekonomi"]), member("unsupported", [], "active", "member-b")];

  assert.deepEqual(counts(read, rows), { ...zero, ekonomi: 1 });
});

test("[11.4] only active memberships contribute to role card counts", () => {
  const read = loadRead();
  const rows = ["invited", "expired", "disabled", "removed", "pending"].map((status, index) =>
    member("tenant_admin", ["tenant_admin", "montor"], status, `member-${index}`));

  assert.deepEqual(counts(read, rows), zero);
});

test("[11.4] coherent repeated role values and separate members retain original counts", () => {
  const read = loadRead();
  const rows = [member("saljare", ["saljare", "saljare"]), member("saljare", ["saljare"], "active", "member-b")];

  assert.deepEqual(counts(read, rows), { ...zero, saljare: 2 });
  assert.deepEqual(counts(read, []), zero);
});

test("[11.4] failed child read still withholds the entire role surface", async () => {
  const fixture = splitReadClient(true);
  const read = loadRead(fixture.client);

  const result = await read.readAdminUsersRoleSurface();

  assert.equal(result.catalogue, null);
  assert.match(result.error ?? "", /kunde inte läsas/i);
  assert.equal(fixture.calls.length, 2);
  assert.ok(fixture.calls.every(call => call.tenantId === "tenant-a"));
});

test("[11.4] count projection leaves all grants, sensitive entitlements and role vocabulary unchanged", () => {
  const read = loadRead();
  const before = catalogue.buildRoleCatalogue();
  const after = read.roleCatalogueForAdminUsers([member("saljare", ["montor"])]);
  const withoutCounts = (value: typeof before) => value.roles.map(card => ({
    role: card.role,
    label: card.label,
    description: card.description,
    activeMemberLabel: card.activeMemberLabel,
    grants: card.grants,
    sensitiveEntitlements: card.sensitiveEntitlements,
  }));

  assert.deepEqual(withoutCounts(after), withoutCounts(before));
  assert.equal(after.arbetsledareGuidance, before.arbetsledareGuidance);
});
