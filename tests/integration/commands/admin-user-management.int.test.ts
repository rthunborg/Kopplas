import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, test } from "vitest";
import {
  isLocalStackReachable,
  LOCAL_SUPABASE_ANON_KEY,
  LOCAL_SUPABASE_SERVICE_ROLE_KEY,
  LOCAL_SUPABASE_URL,
} from "../../support/test-env";
import { skipUnlessStack } from "../../support/stack-gate";

describe("Admin user management commands (Story 11.3)", () => {
  test("[P0] serialized last-Admin lifecycle changes are rejected without audit side effects", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture();
    try {
      const [member] = await adminQuery<{ id: string }>("select id from public.tenant_memberships where tenant_id=$1 and user_id=$2", [fixture.tenantA.id, fixture.adminA.id]);
      const [before] = await adminQuery<{ count: number }>("select count(*)::int as count from public.audit_events where tenant_id=$1", [fixture.tenantA.id]); const client = await makeAuthedServerClient(fixture.adminA);
      for (const [action, roles] of [["disable", []], ["end", []], ["re_role", ["montor"]]] as const) {
        const { error } = await client.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: member.id, p_action: action, p_roles: roles, p_reason: "test", p_operation_id: crypto.randomUUID() }); expect(error?.code).toBe("42501");
      }
      const [afterMember] = await adminQuery<{ status: string }>("select status from public.tenant_memberships where id=$1", [member.id]); const [after] = await adminQuery<{ count: number }>("select count(*)::int as count from public.audit_events where tenant_id=$1", [fixture.tenantA.id]);
      expect(afterMember.status).toBe("active"); expect(after.count).toBe(before.count);
    } finally { await cleanupFixture(fixture); }
  });

  test("[P1] ending a shared account removes only this tenant membership and preserves history", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture();
    try {
      const membershipId = crypto.randomUUID(); await adminQuery("insert into public.tenant_memberships (id,tenant_id,user_id,role,status) values ($1,$2,$3,'montor','active')", [membershipId, fixture.tenantA.id, fixture.adminB.id]); await adminQuery("insert into public.membership_roles (tenant_id,membership_id,role) values ($1,$2,'montor')", [fixture.tenantA.id, membershipId]);
      const client = await makeAuthedServerClient(fixture.adminA); const { error } = await client.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: membershipId, p_action: "end", p_roles: [], p_reason: null, p_operation_id: crypto.randomUUID() });
      const rows = await adminQuery<{ tenant_id: string; status: string }>("select tenant_id,status from public.tenant_memberships where user_id=$1 order by tenant_id", [fixture.adminB.id]); expect(error).toBeNull(); expect(rows).toContainEqual({ tenant_id: fixture.tenantA.id, status: "ended" }); expect(rows).toContainEqual({ tenant_id: fixture.tenantB.id, status: "active" });
    } finally { await cleanupFixture(fixture); }
  });

  test("[P0] reconciliation reads one durable uncertain operation without mutation", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture(); const operationId = crypto.randomUUID();
    try {
      await adminQuery("insert into public.membership_admin_operations (id,tenant_id,actor_user_id,action,outcome) values ($1,$2,$3,'invite','uncertain')", [operationId, fixture.tenantA.id, fixture.adminA.id]); const client = await makeAuthedServerClient(fixture.adminA);
      const first = await client.rpc("admin_reconcile_membership_operation", { p_operation_id: operationId }); const second = await client.rpc("admin_reconcile_membership_operation", { p_operation_id: operationId }); expect(first.error).toBeNull(); expect(second.error).toBeNull(); expect(second.data).toEqual(first.data);
    } finally { await cleanupFixture(fixture); }
  });

  test("[P0] only the reset tenant Admin can create, reconcile, and finalize its durable operation", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture();
    const operationId = crypto.randomUUID();
    try {
      const [membership] = await adminQuery<{ id: string }>("select id from public.tenant_memberships where tenant_id=$1 and user_id=$2 and status='active'", [fixture.tenantA.id, fixture.adminA.id]);
      const tenantAAdmin = await makeAuthedServerClient(fixture.adminA);
      const tenantBAdmin = await makeAuthedServerClient(fixture.adminB);
      const [auditBefore] = await adminQuery<{ count: number }>("select count(*)::int as count from public.audit_events where tenant_id=$1", [fixture.tenantA.id]);

      const deniedCreate = await tenantBAdmin.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: membership.id, p_action: "reset", p_roles: [], p_reason: null, p_operation_id: crypto.randomUUID() });
      expect(deniedCreate.error?.code).toBe("42501");
      const created = await tenantAAdmin.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: membership.id, p_action: "reset", p_roles: [], p_reason: null, p_operation_id: operationId });
      expect(created.error).toBeNull(); expect(created.data).toMatchObject({ membershipId: membership.id, outcome: "pending" });

      const deniedReconcile = await tenantBAdmin.rpc("admin_reconcile_membership_operation", { p_operation_id: operationId });
      const deniedFinalize = await tenantBAdmin.rpc("admin_finalize_membership_operation", { p_operation_id: operationId, p_outcome: "succeeded" });
      expect(deniedReconcile.error?.code).toBe("42501"); expect(deniedFinalize.error?.code).toBe("42501");
      const [beforeFinalize] = await adminQuery<{ outcome: string; completed_at: string | null }>("select outcome,completed_at from public.membership_admin_operations where id=$1", [operationId]);
      expect(beforeFinalize).toEqual({ outcome: "pending", completed_at: null });
      const reconciled = await tenantAAdmin.rpc("admin_reconcile_membership_operation", { p_operation_id: operationId });
      const finalized = await tenantAAdmin.rpc("admin_finalize_membership_operation", { p_operation_id: operationId, p_outcome: "uncertain" });
      expect(reconciled.data).toMatchObject({ operationId, outcome: "pending" }); expect(finalized.error).toBeNull();
      const [after] = await adminQuery<{ outcome: string; completed_at: string | null }>("select outcome,completed_at from public.membership_admin_operations where id=$1", [operationId]);
      const [auditAfter] = await adminQuery<{ count: number }>("select count(*)::int as count from public.audit_events where tenant_id=$1", [fixture.tenantA.id]);
      expect(after.outcome).toBe("uncertain"); expect(after.completed_at).not.toBeNull(); expect(auditAfter.count).toBe(auditBefore.count + 1);
    } finally { await cleanupFixture(fixture); }
  });

  test("[P0] an expired invitation can be superseded by a fresh attempt or terminally revoked only by its tenant Admin", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture();
    const seedExpired = async (email: string) => {
      const membershipId = crypto.randomUUID();
      await adminQuery(
        `insert into public.tenant_memberships (id,tenant_id,user_id,role,status,invited_email,invited_at,invitation_expires_at)
         values ($1,$2,null,'montor','expired',$3,statement_timestamp() - interval '2 hours',statement_timestamp() - interval '1 hour')`,
        [membershipId, fixture.tenantA.id, email],
      );
      await adminQuery("insert into public.membership_roles (tenant_id,membership_id,role) values ($1,$2,'montor')", [fixture.tenantA.id, membershipId]);
      return membershipId;
    };
    try {
      const tenantAAdmin = await makeAuthedServerClient(fixture.adminA);
      const tenantBAdmin = await makeAuthedServerClient(fixture.adminB);
      const email = `expired-${crypto.randomUUID()}@example.test`;
      const expiredForResend = await seedExpired(email);
      const fresh = await tenantAAdmin.rpc("admin_prepare_membership_invitation", {
        p_tenant_id: fixture.tenantA.id, p_email: email, p_roles: ["montor"], p_operation_id: crypto.randomUUID(), p_token_hash: crypto.randomUUID().replaceAll("-", ""), p_expiry: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(fresh.error).toBeNull(); expect((fresh.data as { fresh?: boolean }).fresh).toBe(true);
      const replacementId = (fresh.data as { membershipId?: string }).membershipId;
      const replaced = await adminQuery<{ id: string; status: string }>("select id,status from public.tenant_memberships where id = any($1::uuid[]) order by id", [[expiredForResend, replacementId]]);
      expect(replaced).toContainEqual({ id: expiredForResend, status: "expired" }); expect(replaced).toContainEqual({ id: replacementId, status: "invited" });

      const uncertainOperationId = crypto.randomUUID();
      const uncertainEmail = `uncertain-${crypto.randomUUID()}@example.test`;
      const uncertain = await tenantAAdmin.rpc("admin_prepare_membership_invitation", {
        p_tenant_id: fixture.tenantA.id, p_email: uncertainEmail, p_roles: ["montor"], p_operation_id: uncertainOperationId, p_token_hash: crypto.randomUUID().replaceAll("-", ""), p_expiry: new Date(Date.now() + 60_000).toISOString(),
      });
      const uncertainMembershipId = (uncertain.data as { membershipId?: string }).membershipId;
      await tenantAAdmin.rpc("admin_finalize_membership_operation", { p_operation_id: uncertainOperationId, p_outcome: "uncertain" });
      const replay = await tenantAAdmin.rpc("admin_prepare_membership_invitation", {
        p_tenant_id: fixture.tenantA.id, p_email: uncertainEmail, p_roles: ["montor"], p_operation_id: uncertainOperationId, p_token_hash: crypto.randomUUID().replaceAll("-", ""), p_expiry: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(replay.error).toBeNull(); expect(replay.data).toMatchObject({ membershipId: uncertainMembershipId, outcome: "uncertain", fresh: false });
      const observed = await tenantAAdmin.rpc("admin_reconcile_membership_operation", { p_operation_id: uncertainOperationId });
      expect(observed.data).toMatchObject({ operationId: uncertainOperationId, outcome: "uncertain" });
      const freshRetry = await tenantAAdmin.rpc("admin_prepare_membership_invitation", {
        p_tenant_id: fixture.tenantA.id, p_email: uncertainEmail, p_roles: ["montor"], p_operation_id: crypto.randomUUID(), p_token_hash: crypto.randomUUID().replaceAll("-", ""), p_expiry: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(freshRetry.data).toMatchObject({ outcome: "pending", fresh: true }); expect((freshRetry.data as { membershipId?: string }).membershipId).not.toBe(uncertainMembershipId);

      const expiredForRevoke = await seedExpired(`revoke-${crypto.randomUUID()}@example.test`);
      const crossTenant = await tenantBAdmin.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: expiredForRevoke, p_action: "revoke", p_roles: [], p_reason: null, p_operation_id: crypto.randomUUID() });
      expect(crossTenant.error?.code).toBe("42501");
      const revoked = await tenantAAdmin.rpc("admin_manage_membership", { p_tenant_id: fixture.tenantA.id, p_membership_id: expiredForRevoke, p_action: "revoke", p_roles: [], p_reason: null, p_operation_id: crypto.randomUUID() });
      expect(revoked.error).toBeNull();
      const [afterRevoke] = await adminQuery<{ status: string }>("select status from public.tenant_memberships where id=$1", [expiredForRevoke]); expect(afterRevoke).toEqual({ status: "revoked" });
    } finally { await cleanupFixture(fixture); }
  });

  test("[P0] direct invitation RPC binds the current token to the confirmed authenticated Auth identity", async (testCtx) => {
    const up = await isLocalStackReachable(); if (skipUnlessStack(testCtx, up)) return;
    const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants"); const { adminQuery } = await import("../../factories/admin-sql"); const fixture = await createTwoTenantFixture();
    const hash = (token: string) => createHash("sha256").update(token).digest("hex");
    const seed = async (overrides: { email?: string; status?: string; expiry?: string; superseded?: boolean } = {}) => {
      const membershipId = crypto.randomUUID(); const operationId = crypto.randomUUID(); const token = crypto.randomUUID();
      await adminQuery(
        `insert into public.tenant_memberships (id,tenant_id,user_id,role,status,invited_email,invited_at,invitation_expires_at)
         values ($1,$2,null,'montor',$3,$4,statement_timestamp(),$5)`,
        [membershipId, fixture.tenantA.id, overrides.status ?? "invited", overrides.email ?? fixture.orphanUser.email, overrides.expiry ?? new Date(Date.now() + 60_000).toISOString()],
      );
      await adminQuery("insert into public.membership_roles (tenant_id,membership_id,role) values ($1,$2,'montor')", [fixture.tenantA.id, membershipId]);
      await adminQuery(
        `insert into public.membership_admin_operations (id,tenant_id,actor_user_id,membership_id,action,outcome,invitation_token_hash,invitation_expires_at,superseded_at,completed_at)
         values ($1,$2,$3,$4,'invite','succeeded',$5,$6,$7,statement_timestamp())`,
        [operationId, fixture.tenantA.id, fixture.adminA.id, membershipId, hash(token), overrides.expiry ?? new Date(Date.now() + 60_000).toISOString(), overrides.superseded ? new Date().toISOString() : null],
      );
      return { membershipId, token };
    };
    try {
      const client = await makeAuthedServerClient(fixture.orphanUser);
      const current = await seed();
      const mismatchedClient = await makeAuthedServerClient(fixture.adminB);
      const [auditBefore] = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.audit_events where tenant_id=$1 and target_id=$2",
        [fixture.tenantA.id, current.membershipId],
      );
      const rolesBefore = await adminQuery<{ membership_id: string; role: string }>(
        "select membership_id,role from public.membership_roles where membership_id=$1 order by role",
        [current.membershipId],
      );
      const [operationBefore] = await adminQuery<{ id: string; outcome: string; completed_at: string | null; superseded_at: string | null }>(
        "select id,outcome,completed_at,superseded_at from public.membership_admin_operations where membership_id=$1",
        [current.membershipId],
      );
      const tenantBStateBefore = await adminQuery<{ membership_id: string; status: string; role: string }>(
        `select m.id as membership_id,m.status,r.role
           from public.tenant_memberships m
           join public.membership_roles r on r.membership_id=m.id
          where m.tenant_id=$1 and m.user_id=$2
          order by r.role`,
        [fixture.tenantB.id, fixture.adminB.id],
      );
      const mismatched = await mismatchedClient.rpc("admin_accept_membership_invitation", {
        p_membership_id: current.membershipId,
        p_token_hash: hash(current.token),
        p_user_id: fixture.adminB.id,
        // This is the pre-fix exploit: a caller controls this value while using a
        // valid invitation for a different Auth identity.
        p_email: fixture.orphanUser.email,
      });
      expect(mismatched.error).toBeNull(); expect(mismatched.data).toBe(false);
      const [afterMismatch] = await adminQuery<{ status: string; user_id: string | null }>("select status,user_id from public.tenant_memberships where id=$1", [current.membershipId]);
      const [auditAfterMismatch] = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.audit_events where tenant_id=$1 and target_id=$2",
        [fixture.tenantA.id, current.membershipId],
      );
      const tenantBMembershipInTenantA = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.tenant_memberships where tenant_id=$1 and user_id=$2 and status='active'",
        [fixture.tenantA.id, fixture.adminB.id],
      );
      const rolesAfterMismatch = await adminQuery<{ membership_id: string; role: string }>(
        "select membership_id,role from public.membership_roles where membership_id=$1 order by role",
        [current.membershipId],
      );
      const [operationAfterMismatch] = await adminQuery<{ id: string; outcome: string; completed_at: string | null; superseded_at: string | null }>(
        "select id,outcome,completed_at,superseded_at from public.membership_admin_operations where membership_id=$1",
        [current.membershipId],
      );
      const tenantBStateAfter = await adminQuery<{ membership_id: string; status: string; role: string }>(
        `select m.id as membership_id,m.status,r.role
           from public.tenant_memberships m
           join public.membership_roles r on r.membership_id=m.id
          where m.tenant_id=$1 and m.user_id=$2
          order by r.role`,
        [fixture.tenantB.id, fixture.adminB.id],
      );
      expect(afterMismatch).toEqual({ status: "invited", user_id: null });
      expect(auditAfterMismatch.count).toBe(auditBefore.count);
      expect(tenantBMembershipInTenantA[0]?.count).toBe(0);
      expect(rolesAfterMismatch).toEqual(rolesBefore);
      expect(operationAfterMismatch).toEqual(operationBefore);
      expect(tenantBStateAfter).toEqual(tenantBStateBefore);

      // p_email is deliberately false: successful acceptance proves this
      // compatibility argument no longer controls the database identity check.
      const accepted = await client.rpc("admin_accept_membership_invitation", { p_membership_id: current.membershipId, p_token_hash: hash(current.token), p_user_id: fixture.orphanUser.id, p_email: "caller-controlled@example.test" });
      expect(accepted.error).toBeNull(); expect(accepted.data).toBe(true);
      const [active] = await adminQuery<{ status: string; user_id: string }>("select status,user_id from public.tenant_memberships where id=$1", [current.membershipId]); expect(active).toEqual({ status: "active", user_id: fixture.orphanUser.id });
      const [auditAfterAccept] = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.audit_events where tenant_id=$1 and target_id=$2",
        [fixture.tenantA.id, current.membershipId],
      );
      expect(auditAfterAccept.count).toBe(auditBefore.count + 1);
      const replay = await client.rpc("admin_accept_membership_invitation", { p_membership_id: current.membershipId, p_token_hash: hash(current.token), p_user_id: fixture.orphanUser.id, p_email: fixture.orphanUser.email });
      const [auditAfterReplay] = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.audit_events where tenant_id=$1 and target_id=$2",
        [fixture.tenantA.id, current.membershipId],
      );
      expect(replay.error).toBeNull(); expect(replay.data).toBe(false);
      expect(auditAfterReplay.count).toBe(auditAfterAccept.count);

      const unconfirmedEmail = `unconfirmed-${crypto.randomUUID()}@example.test`;
      const unconfirmedPassword = `Pw-${crypto.randomUUID()}-Aa1!`;
      const serviceClient = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data: created, error: createError } = await serviceClient.auth.admin.createUser({ email: unconfirmedEmail, password: unconfirmedPassword, email_confirm: true });
      expect(createError).toBeNull(); expect(created.user).toBeDefined();
      try {
        const unconfirmedClient = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
        const { error: signInError } = await unconfirmedClient.auth.signInWithPassword({ email: unconfirmedEmail, password: unconfirmedPassword });
        expect(signInError).toBeNull();
        // Preserve a real authenticated session, then revoke confirmation in the
        // Auth row to prove the definer procedure reads current trusted identity
        // state rather than relying on a stale JWT or any RPC email argument.
        await adminQuery("update auth.users set email_confirmed_at=null where id=$1", [created.user!.id]);
        const [unconfirmedAuthRow] = await adminQuery<{ email_confirmed_at: string | null }>(
          "select email_confirmed_at from auth.users where id=$1",
          [created.user!.id],
        );
        expect(unconfirmedAuthRow?.email_confirmed_at).toBeNull();
        const unconfirmedAttempt = await seed({ email: unconfirmedEmail });
        const unconfirmed = await unconfirmedClient.rpc("admin_accept_membership_invitation", {
          p_membership_id: unconfirmedAttempt.membershipId,
          p_token_hash: hash(unconfirmedAttempt.token),
          p_user_id: created.user!.id,
          p_email: unconfirmedEmail,
        });
        const [unconfirmedMembership] = await adminQuery<{ status: string; user_id: string | null }>("select status,user_id from public.tenant_memberships where id=$1", [unconfirmedAttempt.membershipId]);
        expect(unconfirmed.error).toBeNull(); expect(unconfirmed.data).toBe(false);
        expect(unconfirmedMembership).toEqual({ status: "invited", user_id: null });
      } finally {
        if (created.user) await serviceClient.auth.admin.deleteUser(created.user.id);
      }
      const events = await adminQuery<{ count: number }>(
        "select count(*)::int as count from public.audit_events where target_id=$1 and event_type='membership_activated'",
        [current.membershipId],
      );
      expect(events[0]?.count).toBe(1);
      for (const rejected of [
        { expiry: new Date(Date.now() - 60_000).toISOString() },
        { status: "revoked" },
        { superseded: true },
        { email: `wrong-${fixture.orphanUser.email}` },
      ]) {
        const attempt = await seed(rejected);
        const result = await client.rpc("admin_accept_membership_invitation", { p_membership_id: attempt.membershipId, p_token_hash: hash(attempt.token), p_user_id: fixture.orphanUser.id, p_email: fixture.orphanUser.email });
        expect(result.error).toBeNull(); expect(result.data).toBe(false);
        const [unchanged] = await adminQuery<{ status: string; user_id: string | null }>("select status,user_id from public.tenant_memberships where id=$1", [attempt.membershipId]); expect(unchanged.status).not.toBe("active"); expect(unchanged.user_id).toBeNull();
        await adminQuery("update public.tenant_memberships set status='expired' where id=$1 and status='invited'", [attempt.membershipId]);
      }
    } finally { await cleanupFixture(fixture); }
  });
});


test("[P0] new invitations use one DB-issued 168-hour deadline while replay and legacy rows do not extend", async (testCtx) => {
  if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
  const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants");
  const { adminQuery } = await import("../../factories/admin-sql");
  const fixture = await createTwoTenantFixture();
  try {
    const client = await makeAuthedServerClient(fixture.adminA);
    const legacyId = crypto.randomUUID();
    await adminQuery(`insert into public.tenant_memberships
      (id,tenant_id,user_id,role,status,invited_email,invited_at,invitation_expires_at)
      values ($1,$2,null,'montor','expired',$3,statement_timestamp()-interval '2 hours',statement_timestamp()-interval '1 hour')`,
      [legacyId, fixture.tenantA.id, `legacy-${legacyId}@example.test`]);
    const legacy = await adminQuery("select to_jsonb(m) as row from public.tenant_memberships m where id=$1", [legacyId]);
    const operationId = crypto.randomUUID();
    const email = `new-${operationId}@example.test`;
    const prepare = (id: string, token: string, hint: string) => client.rpc("admin_prepare_membership_invitation", {
      p_tenant_id: fixture.tenantA.id, p_email: email, p_roles: ["montor"], p_operation_id: id,
      p_token_hash: token, p_expiry: hint,
    });
    const [issueFloor] = await adminQuery<{ at: string }>("select clock_timestamp()::text as at");
    const first = await prepare(operationId, "1".repeat(64), new Date(Date.now() + 60_000).toISOString());
    expect(first.data).toMatchObject({ invitationPolicy: "seven_day_v1" });
    expect(first.error).toBeNull();
    const membershipId = first.data.membershipId as string;
    const snapshot = () => adminQuery<{ issued: string; expires: string; issue_live: boolean; aligned: boolean }>(
      `select m.invited_at::text as issued,m.invitation_expires_at::text as expires,
        m.invitation_expires_at between $3::timestamptz+interval '168 hours' and clock_timestamp()+interval '168 hours' as issue_live,
        m.invitation_expires_at=o.invitation_expires_at as aligned
       from public.tenant_memberships m join public.membership_admin_operations o on o.membership_id=m.id
       where m.id=$1 and o.id=$2`, [membershipId, operationId, issueFloor.at]);
    const original = await snapshot();
    expect(original).toHaveLength(1);
    expect(original[0]).toMatchObject({ issue_live: true, aligned: true });
    expect((await client.rpc("admin_finalize_membership_operation", { p_operation_id: operationId, p_outcome: "uncertain" })).error).toBeNull();
    const replay = await prepare(operationId, "2".repeat(64), new Date(Date.now() + 30 * 86_400_000).toISOString());
    expect(replay.error).toBeNull();
    expect(replay.data).toMatchObject({ membershipId, fresh: false, outcome: "uncertain" });
    expect(await snapshot()).toEqual(original);
    const nextId = crypto.randomUUID();
    const next = await prepare(nextId, "3".repeat(64), new Date(Date.now() + 30 * 86_400_000).toISOString());
    expect(next.error).toBeNull();
    expect(next.data.membershipId === membershipId).toBe(false);
    const [rotated] = await adminQuery<{ old_revoked: boolean; old_superseded: boolean; issue_live: boolean; aligned: boolean }>(
      `select old.status='revoked' as old_revoked,previous.superseded_at is not null as old_superseded,
        fresh.invitation_expires_at between $5::timestamptz+interval '168 hours' and clock_timestamp()+interval '168 hours' as issue_live,
        fresh.invitation_expires_at=operation.invitation_expires_at as aligned
       from public.tenant_memberships old join public.membership_admin_operations previous on previous.id=$2
       cross join public.tenant_memberships fresh join public.membership_admin_operations operation on operation.id=$4 and operation.membership_id=fresh.id
       where old.id=$1 and fresh.id=$3`, [membershipId, operationId, next.data.membershipId, nextId, issueFloor.at]);
    expect(rotated).toEqual({ old_revoked: true, old_superseded: true, issue_live: true, aligned: true });
    expect(await adminQuery("select to_jsonb(m) as row from public.tenant_memberships m where id=$1", [legacyId])).toEqual(legacy);
  } finally { await cleanupFixture(fixture); }
});


// Recipient metadata is an advisory snapshot; only the unchanged locked accept RPC grants access.
async function createRecipientReadScenario() {
  const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants");
  const { adminQuery } = await import("../../factories/admin-sql");
  const fixture = await createTwoTenantFixture();
  try {
    const membershipId = crypto.randomUUID();
    const operationId = crypto.randomUUID();
    const tokenHash = createHash("sha256").update(crypto.randomUUID()).digest("hex");
    await adminQuery(`insert into public.tenant_memberships
      (id,tenant_id,user_id,role,status,invited_email,invited_at,invitation_expires_at)
      values ($1,$2,null,'montor','invited',$3,clock_timestamp(),clock_timestamp()+interval '168 hours')`,
      [membershipId, fixture.tenantA.id, fixture.orphanUser.email]);
    await adminQuery("insert into public.membership_roles(tenant_id,membership_id,role) values($1,$2,'montor')", [fixture.tenantA.id, membershipId]);
    await adminQuery(`insert into public.membership_admin_operations
      (id,tenant_id,actor_user_id,membership_id,action,outcome,invitation_token_hash,invitation_expires_at,created_at)
      select $1,tenant_id,$2,id,'invite','succeeded',$3,invitation_expires_at,clock_timestamp()
      from public.tenant_memberships where id=$4`, [operationId, fixture.adminA.id, tokenHash, membershipId]);
    const client = await makeAuthedServerClient(fixture.orphanUser);
    const read = (hash = tokenHash, id = membershipId) => client.rpc("read_current_membership_invitation", { p_membership_id: id, p_token_hash: hash });
    const snapshot = () => adminQuery(`select jsonb_build_object(
      'memberships',(select jsonb_agg(to_jsonb(m) order by m.id) from public.tenant_memberships m where tenant_id=any($1::uuid[])),
      'operations',(select jsonb_agg(to_jsonb(o) order by o.id) from public.membership_admin_operations o where tenant_id=any($1::uuid[])),
      'roles',(select jsonb_agg(to_jsonb(r) order by r.membership_id,r.role) from public.membership_roles r where tenant_id=any($1::uuid[])),
      'audit',(select jsonb_agg(to_jsonb(a) order by a.id) from public.audit_events a where tenant_id=any($1::uuid[])),
      'auth',(select jsonb_build_object('id',id,'email',email,'confirmed',email_confirmed_at,'updated',updated_at) from auth.users where id=$2)
    ) as state`, [[fixture.tenantA.id, fixture.tenantB.id], fixture.orphanUser.id]);
    return { fixture, cleanupFixture, makeAuthedServerClient, adminQuery, membershipId, operationId, tokenHash, client, read, snapshot };
  } catch (error) {
    await cleanupFixture(fixture);
    throw error;
  }
}

describe("recipient-only current membership invitation metadata", () => {
  test("[P0] only password authentication activates an ordinary invitation even when the recipient already has a password", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      const options = { auth: { autoRefreshToken: false, persistSession: false } };
      const admin = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, options);
      const emailSession = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, options);
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email: s.fixture.orphanUser.email });
      expect(link.error).toBeNull();
      const verified = await emailSession.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties!.hashed_token });
      expect(verified.error).toBeNull();
      expect(verified.data.user?.id).toBe(s.fixture.orphanUser.id);
      const editable = await emailSession.auth.updateUser({ data: { amr: [{ method: "password" }], passwordAuthenticated: true } });
      expect(editable.error).toBeNull();

      const target = { p_membership_id: s.membershipId, p_token_hash: s.tokenHash };
      const accept = { ...target, p_user_id: s.fixture.orphanUser.id, p_email: s.fixture.orphanUser.email };
      const metadata = await emailSession.rpc("read_current_membership_invitation", target);
      expect(metadata.error).toBeNull();
      expect(metadata.data).toMatchObject({ status: "current" });
      expect((await emailSession.rpc("read_current_membership_invitation", { ...target, p_token_hash: "0".repeat(64) })).data).toBeNull();
      const anon = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, options);
      const before = await s.snapshot();
      for (const unauthenticated of [anon, admin]) {
        const denied = await unauthenticated.rpc("admin_accept_membership_invitation", accept);
        // Existing effective grants can differ by environment. A caller
        // without the signed recipient proof must never be able to activate.
        if (denied.error) expect(denied.data).toBeNull();
        else expect(denied.data).toBe(false);
      }
      const denied = await emailSession.rpc("admin_accept_membership_invitation", accept);
      expect(denied.error).toBeNull();
      expect(denied.data).toBe(false);
      expect(await s.snapshot()).toEqual(before);
      const passwordSession = await s.makeAuthedServerClient(s.fixture.orphanUser);
      const accepted = await passwordSession.rpc("admin_accept_membership_invitation", accept);
      expect(accepted.error).toBeNull();
      expect(accepted.data).toBe(true);
      expect((await passwordSession.rpc("admin_accept_membership_invitation", accept)).data).toBe(false);
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] confirmed recipient without any active tenant reads only deadline/status with no writes", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      const [active] = await s.adminQuery<{ count: number }>("select count(*)::int as count from public.tenant_memberships where user_id=$1 and status='active'", [s.fixture.orphanUser.id]);
      expect(active.count).toBe(0);
      const before = await s.snapshot();
      const result = await s.read();
      expect(result.error).toBeNull();
      expect(Object.keys(result.data).sort()).toEqual(["deadline", "status"]);
      const [stored] = await s.adminQuery<{ deadline: string }>(`select to_char(invitation_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as deadline from public.tenant_memberships where id=$1`, [s.membershipId]);
      expect(result.data).toEqual({ deadline: stored.deadline, status: "current" });
      expect((await s.read()).data).toEqual(result.data);
      expect(await s.snapshot()).toEqual(before);
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] wrong identity/hash/member and current unconfirmed Auth state give generic absence", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      const before = await s.snapshot();
      const foreign = await s.makeAuthedServerClient(s.fixture.adminB);
      for (const result of [await s.read("0".repeat(64)), await s.read("bad"), await s.read(s.tokenHash, crypto.randomUUID()), await foreign.rpc("read_current_membership_invitation", { p_membership_id: s.membershipId, p_token_hash: s.tokenHash })]) {
        expect(result.error).toBeNull(); expect(result.data).toBeNull();
      }
      const anon = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
      const denied = await anon.rpc("read_current_membership_invitation", { p_membership_id: s.membershipId, p_token_hash: s.tokenHash });
      expect(denied.error).not.toBeNull(); expect(denied.data).toBeNull();
      expect(await s.snapshot()).toEqual(before);
      const [original] = await s.adminQuery<{ confirmed: string }>("select email_confirmed_at::text as confirmed from auth.users where id=$1", [s.fixture.orphanUser.id]);
      await s.adminQuery("update auth.users set email_confirmed_at=null where id=$1", [s.fixture.orphanUser.id]);
      try {
        const unconfirmedBefore = await s.snapshot();
        const unconfirmed = await s.read();
        expect(unconfirmed.error).toBeNull(); expect(unconfirmed.data).toBeNull();
        expect(await s.snapshot()).toEqual(unconfirmedBefore);
      } finally { await s.adminQuery("update auth.users set email_confirmed_at=$2 where id=$1", [s.fixture.orphanUser.id, original.confirmed]); }
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] revoked active disabled ended and mismatched recipient states disclose no metadata", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      for (const status of ["revoked", "active", "disabled", "ended"]) {
        await s.adminQuery("update public.tenant_memberships set status=$2,user_id=$3 where id=$1", [s.membershipId, status, status === "active" ? s.fixture.orphanUser.id : null]);
        const before = await s.snapshot();
        const result = await s.read();
        expect(result.error).toBeNull(); expect(result.data).toBeNull(); expect(await s.snapshot()).toEqual(before);
      }
      await s.adminQuery("update public.tenant_memberships set status='invited',user_id=null,invited_email=$2 where id=$1", [s.membershipId, s.fixture.adminB.email]);
      const before = await s.snapshot();
      expect((await s.read()).data).toBeNull(); expect(await s.snapshot()).toEqual(before);
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] only the unique latest unsuperseded succeeded/uncertain issuance can match", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      for (const outcome of ["pending", "failed"]) {
        await s.adminQuery("update public.membership_admin_operations set outcome=$2 where id=$1", [s.operationId, outcome]);
        const before = await s.snapshot(); expect((await s.read()).data).toBeNull(); expect(await s.snapshot()).toEqual(before);
      }
      await s.adminQuery("update public.membership_admin_operations set outcome='uncertain' where id=$1", [s.operationId]);
      expect((await s.read()).data.status).toBe("current");
      await s.adminQuery("update public.membership_admin_operations set superseded_at=clock_timestamp() where id=$1", [s.operationId]);
      expect((await s.read()).data).toBeNull();
      await s.adminQuery("update public.membership_admin_operations set superseded_at=null where id=$1", [s.operationId]);
      const replacementId = crypto.randomUUID(); const replacementHash = "f".repeat(64);
      await s.adminQuery(`insert into public.membership_admin_operations
        (id,tenant_id,actor_user_id,membership_id,action,outcome,invitation_token_hash,created_at)
        select $1,tenant_id,actor_user_id,membership_id,'resend','pending',$2,created_at+interval '1 second'
        from public.membership_admin_operations where id=$3`, [replacementId, replacementHash, s.operationId]);
      // Even if an inconsistent old row was not superseded, its hash cannot win.
      expect((await s.read()).data).toBeNull();
      await s.adminQuery("update public.membership_admin_operations set outcome='succeeded' where id=$1", [replacementId]);
      expect((await s.read()).data).toBeNull(); expect((await s.read(replacementHash)).data.status).toBe("current");
      await s.adminQuery("update public.membership_admin_operations set created_at=(select created_at from public.membership_admin_operations where id=$2) where id=$1", [replacementId, s.operationId]);
      expect((await s.read()).data).toBeNull(); expect((await s.read(replacementHash)).data).toBeNull();
      await s.adminQuery("update public.membership_admin_operations set created_at=created_at+interval '1 second',tenant_id=$2 where id=$1", [replacementId, s.fixture.tenantB.id]);
      expect((await s.read(replacementHash)).data).toBeNull();
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] finite deadline and exact clock boundary classify without changing invitation state", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      for (const expression of ["null", "'infinity'::timestamptz", "'-infinity'::timestamptz"]) {
        await s.adminQuery(`update public.tenant_memberships set invitation_expires_at=${expression} where id=$1`, [s.membershipId]);
        const before = await s.snapshot(); expect((await s.read()).data).toBeNull(); expect(await s.snapshot()).toEqual(before);
      }
      for (const expression of ["clock_timestamp()-interval '1 microsecond'", "clock_timestamp()", "clock_timestamp()+interval '1 day'"]) {
        await s.adminQuery(`update public.tenant_memberships set invitation_expires_at=${expression} where id=$1`, [s.membershipId]);
        const before = await s.snapshot(); const result = await s.read();
        expect(result.error).toBeNull(); expect(result.data.status).toBe(expression.endsWith("'1 day'") ? "current" : "expired");
        expect(await s.snapshot()).toEqual(before);
      }
      await s.adminQuery("update public.tenant_memberships set status='expired' where id=$1", [s.membershipId]);
      expect((await s.read()).data.status).toBe("expired");
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] prior metadata never authorizes accept after expiry or supersession", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const s = await createRecipientReadScenario();
    try {
      expect((await s.read()).data.status).toBe("current");
      await s.adminQuery("update public.tenant_memberships set invitation_expires_at=clock_timestamp() where id=$1", [s.membershipId]);
      const accept = () => s.client.rpc("admin_accept_membership_invitation", { p_membership_id: s.membershipId, p_token_hash: s.tokenHash, p_user_id: s.fixture.orphanUser.id, p_email: s.fixture.orphanUser.email });
      const expired = await accept(); expect(expired.error).toBeNull(); expect(expired.data).toBe(false);
      await s.adminQuery("update public.tenant_memberships set status='invited',invitation_expires_at=clock_timestamp()+interval '1 day' where id=$1", [s.membershipId]);
      expect((await s.read()).data.status).toBe("current");
      await s.adminQuery("update public.membership_admin_operations set superseded_at=clock_timestamp() where id=$1", [s.operationId]);
      const superseded = await accept(); expect(superseded.error).toBeNull(); expect(superseded.data).toBe(false);
      const [row] = await s.adminQuery<{ status: string; user_id: string | null }>("select status,user_id from public.tenant_memberships where id=$1", [s.membershipId]);
      expect(row).toEqual({ status: "invited", user_id: null });
    } finally { await s.cleanupFixture(s.fixture); }
  });

  test("[P0] deadline reader reuses established managed postgres authority without role or ACL expansion", async (testCtx) => {
    if (skipUnlessStack(testCtx, await isLocalStackReachable())) return;
    const { adminQuery } = await import("../../factories/admin-sql");
    const [catalogue] = await adminQuery<{
      owner: string; bypasses_rls: boolean; definer: boolean; config: string[];
      volatility: string; anon_execute: boolean; auth_execute: boolean;
      service_execute: boolean; public_execute: boolean; owner_confirmation_read: boolean;
      auth_table_owner: string; accept_owner: string; accept_definer: boolean;
      accept_config: string[]; accept_body_md5: string; accept_header_qualified: boolean;
    }>(`select r.rolname as owner,r.rolbypassrls as bypasses_rls,
      p.prosecdef as definer,p.proconfig as config,p.provolatile as volatility,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_execute,
      has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute,
      exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE') as public_execute,
      has_column_privilege(r.oid,'auth.users','email_confirmed_at','SELECT') as owner_confirmation_read,
      (select pg_get_userbyid(relowner) from pg_class where oid='auth.users'::regclass) as auth_table_owner,
      pg_get_userbyid(accept.proowner) as accept_owner,
      accept.prosecdef as accept_definer,accept.proconfig as accept_config,
      has_function_privilege('authenticated',accept.oid,'EXECUTE') as accept_auth_execute,
      coalesce((select bool_or(a.grantee=0 and a.privilege_type='EXECUTE')
        from aclexplode(coalesce(accept.proacl,acldefault('f',accept.proowner))) a),false) as accept_public_execute,
      md5(replace(accept.prosrc,chr(13)||chr(10),chr(10))) as accept_body_md5,
      coalesce(accept.pronamespace='public'::regnamespace and accept.proname='admin_accept_membership_invitation'
        and accept.prokind='f' and accept.prolang=(select oid from pg_language where lanname='plpgsql')
        and accept.pronargs=4 and accept.proargtypes[0]='pg_catalog.uuid'::regtype
        and accept.proargtypes[1]='pg_catalog.text'::regtype and accept.proargtypes[2]='pg_catalog.uuid'::regtype
        and accept.proargtypes[3]='pg_catalog.text'::regtype
        and accept.proargnames=array['p_membership_id','p_token_hash','p_user_id','p_email']::text[]
        and accept.proallargtypes is null and accept.proargmodes is null
        and accept.pronargdefaults=0 and accept.proargdefaults is null and accept.provariadic=0
        and accept.prorettype='pg_catalog.bool'::regtype and not accept.proretset
        and accept.prosecdef and not accept.proleakproof and not accept.proisstrict
        and accept.provolatile='v' and accept.proparallel='u' and accept.proconfig=array['search_path=""']::text[]
        and accept.procost=100 and accept.prorows=0 and accept.prosupport=0
        and accept.protrftypes is null and accept.prosqlbody is null,false) as accept_header_qualified
      from pg_proc p join pg_roles r on r.oid=p.proowner
      cross join pg_proc accept
      where p.oid='public.read_current_membership_invitation(uuid,text)'::regprocedure
        and accept.oid='public.admin_accept_membership_invitation(uuid,text,uuid,text)'::regprocedure`);
    const expectedCatalogue = {
      owner: "postgres", bypasses_rls: true, definer: true, config: ['search_path=""'],
      volatility: "v", anon_execute: false, auth_execute: true, service_execute: false,
      public_execute: false, owner_confirmation_read: true, auth_table_owner: "supabase_auth_admin",
      accept_owner: "postgres", accept_definer: true, accept_config: ['search_path=""'],
      accept_auth_execute: true, accept_public_execute: false,
      accept_body_md5: "c7d5a86f18b2baf150c367029253cf62",
      // Reversing the signed-AMR check restores the prior body exactly (f8d47c60f3bc94612d620a71e5feb50d).
      // Managed full-definition MD5 b22f17590f52b58156b8416f899f9709 remains release evidence.
      // Its local difference is not attributed to whitespace; exact body and effective header are required.
      accept_header_qualified: true,
    };
    try {
      // Preserve the exact composite assertion; only its failure rendering changes.
      expect(catalogue).toEqual(expectedCatalogue);
    } catch {
      // Fixed field IDs only: never emit actual catalogue values, unknown keys or the raw diff.
      const safeFields = () => {
        try {
          if (!catalogue || typeof catalogue !== "object" || Array.isArray(catalogue)) return "ROW_SHAPE";
          const fields = [
            ["owner", "OWNER"],
            ["bypasses_rls", "BYPASSES_RLS"],
            ["definer", "DEFINER"],
            ["config", "CONFIG"],
            ["volatility", "VOLATILITY"],
            ["anon_execute", "ANON_EXECUTE"],
            ["auth_execute", "AUTH_EXECUTE"],
            ["service_execute", "SERVICE_EXECUTE"],
            ["public_execute", "PUBLIC_EXECUTE"],
            ["owner_confirmation_read", "OWNER_CONFIRMATION_READ"],
            ["auth_table_owner", "AUTH_TABLE_OWNER"],
            ["accept_owner", "ACCEPT_OWNER"],
            ["accept_definer", "ACCEPT_DEFINER"],
            ["accept_config", "ACCEPT_CONFIG"],
            ["accept_auth_execute", "ACCEPT_AUTH_EXECUTE"],
            ["accept_public_execute", "ACCEPT_PUBLIC_EXECUTE"],
            ["accept_body_md5", "ACCEPT_BODY_MD5"],
            ["accept_header_qualified", "ACCEPT_HEADER_QUALIFIED"],
          ] as const;
          const descriptors = Object.getOwnPropertyDescriptors(catalogue), failed: string[] = [];
          if (Reflect.ownKeys(descriptors).length !== fields.length || !fields.every(([key]) => Object.hasOwn(descriptors, key))) failed.push("ROW_SHAPE");
          for (const [key, tag] of fields) {
            const descriptor = descriptors[key];
            if (!descriptor) { failed.push(tag); continue; }
            if (!("value" in descriptor)) return "UNAVAILABLE";
            const actual: unknown = descriptor.value, expected: unknown = expectedCatalogue[key];
            if (Array.isArray(expected)) {
              if (!Array.isArray(actual)) { failed.push(tag); continue; }
              const parts = Object.getOwnPropertyDescriptors<object>(actual);
              if (Reflect.ownKeys(parts).length !== expected.length + 1 || parts.length.value !== expected.length
                  || !expected.every((value, index) => Object.hasOwn(parts, String(index)) && "value" in parts[String(index)] && Object.is(parts[String(index)].value, value))) failed.push(tag);
            } else if (!Object.is(actual, expected)) failed.push(tag);
          }
          return failed.length ? failed.join(",") : "UNCLASSIFIED";
        } catch { return "UNAVAILABLE"; }
      };
      throw new Error(`INVITATION_CATALOGUE_V2:${safeFields()}`);
    }
    const [unchanged] = await adminQuery<{ role_count: number; policy_count: number; grant_count: number }>(`select
      (select count(*)::int from pg_roles where rolname='membership_invitation_reader') as role_count,
      (select count(*)::int from pg_policies where policyname like 'membership_invitation_reader_%') as policy_count,
      (select count(*)::int from information_schema.column_privileges where grantee='membership_invitation_reader') as grant_count`);
    expect(unchanged).toEqual({ role_count: 0, policy_count: 0, grant_count: 0 });
  });
});
