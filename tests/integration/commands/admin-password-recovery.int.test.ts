import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "vitest";
import { skipUnlessStack } from "../../support/stack-gate";
import {
  isLocalStackReachable, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL,
} from "../../support/test-env";

const secret = () => randomBytes(32).toString("hex");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const authOptions = { auth: { autoRefreshToken: false, persistSession: false } };

test("[P0] live Auth can claim an admin intent once and reserve only one password save", async (ctx) => {
  if (skipUnlessStack(ctx, await isLocalStackReachable())) return;
  const { createTwoTenantFixture, cleanupFixture, makeAuthedServerClient } = await import("../../factories/tenants");
  const { adminQuery } = await import("../../factories/admin-sql");
  const fixture = await createTwoTenantFixture();
  const service = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, authOptions);
  const anonymous = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, authOptions);
  const operationId = randomUUID();
  const membershipId = randomUUID();
  try {
    await adminQuery("insert into public.tenant_memberships (id, tenant_id, user_id, role, status) values ($1,$2,$3,'montor','active')",
      [membershipId, fixture.tenantA.id, fixture.orphanUser.id]);
    const actor = await makeAuthedServerClient(fixture.adminA);
    const reserved = await actor.rpc("admin_manage_membership", {
      p_tenant_id: fixture.tenantA.id, p_membership_id: membershipId, p_action: "reset",
      p_roles: [], p_reason: null, p_operation_id: operationId,
    });
    expect(reserved.error).toBeNull();
    expect(reserved.data).toMatchObject({ outcome: "pending", membershipId });
    const linkSecret = secret();
    const prepare = {
      p_tenant_id: fixture.tenantA.id, p_membership_id: membershipId, p_actor_id: fixture.adminA.id,
      p_operation_id: operationId, p_token_digest: digest(linkSecret),
    };
    expect((await actor.rpc("admin_prepare_password_recovery", prepare)).error).not.toBeNull();
    expect((await service.rpc("admin_prepare_password_recovery", { ...prepare, p_tenant_id: fixture.tenantB.id })).data).toBeNull();
    const prepareRace = await Promise.all([
      service.rpc("admin_prepare_password_recovery", prepare),
      service.rpc("admin_prepare_password_recovery", prepare),
    ]);
    expect(prepareRace.every(({ error }) => !error)).toBe(true);
    expect(prepareRace.filter(({ data }) => data === fixture.orphanUser.email)).toHaveLength(1);
    expect((await service.rpc("admin_prepare_password_recovery", prepare)).data).toBeNull();
    const confirmationDigest = digest(secret());
    const confirmation = { p_action: "reserve", p_token_digest: digest(linkSecret), p_confirmation_digest: confirmationDigest };
    expect((await service.rpc("admin_password_recovery_confirmation", confirmation)).data).toBe("pending");
    expect((await actor.rpc("admin_password_recovery_confirmation", confirmation)).error).not.toBeNull();
    await adminQuery("update admin_recovery_private.intents set prepared_at = prepared_at - interval '10 seconds' where operation_id = $1", [operationId]);
    const ack = { p_operation_id: operationId, p_token_digest: digest(linkSecret) };
    expect((await actor.rpc("admin_acknowledge_password_recovery", ack)).error).not.toBeNull();
    expect((await service.rpc("admin_acknowledge_password_recovery", { ...ack, p_token_digest: digest(secret()) })).data).toBe(false);
    expect((await service.rpc("admin_acknowledge_password_recovery", ack)).data).toBe(true);
    expect((await service.rpc("admin_acknowledge_password_recovery", ack)).data).toBe(true);
    const [window] = await adminQuery<{ seconds: number; afterPreparation: boolean }>(
      `select extract(epoch from (expires_at - accepted_at))::int as seconds,
        accepted_at > prepared_at + interval '10 seconds' as "afterPreparation"
        from admin_recovery_private.intents where operation_id = $1`, [operationId],
    );
    expect(window).toEqual({ seconds: 3600, afterPreparation: true });
    const confirmations = await Promise.all([
      service.rpc("admin_password_recovery_confirmation", confirmation),
      service.rpc("admin_password_recovery_confirmation", confirmation),
    ]);
    expect(confirmations.every(({ error }) => !error)).toBe(true);
    expect(confirmations.map(({ data }) => data).sort()).toEqual(["invalid", "reserved"]);

    async function providerOtp(email: string) {
      const link = await service.auth.admin.generateLink({ type: "recovery", email });
      if (link.error || !link.data.properties?.hashed_token) throw new Error("Synthetic recovery issuance failed.");
      const client = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, authOptions);
      const otp = await client.auth.verifyOtp({ type: "recovery", token_hash: link.data.properties.hashed_token });
      if (otp.error || !otp.data.session) throw new Error("Synthetic OTP verification failed.");
      return client;
    }

    const formSecret = secret();
    const claim = { p_action: "claim", p_secret: linkSecret, p_form_digest: digest(formSecret), p_confirmation_digest: confirmationDigest };
    expect((await anonymous.rpc("admin_password_recovery_transition", claim)).error).not.toBeNull();
    expect((await service.rpc("admin_password_recovery_transition", claim)).error).not.toBeNull();
    expect((await actor.rpc("admin_password_recovery_transition", claim)).data).toBeNull();
    const wrong = await providerOtp(fixture.adminB.email);
    expect((await wrong.rpc("admin_password_recovery_transition", claim)).data).toBeNull();
    const recipient = await providerOtp(fixture.orphanUser.email);
    expect((await recipient.rpc("admin_password_recovery_transition", { ...claim, p_secret: secret() })).data).toBeNull();
    expect((await recipient.rpc("admin_password_recovery_transition", { ...claim, p_confirmation_digest: digest(secret()) })).data).toBeNull();
    const results = await Promise.all([
      recipient.rpc("admin_password_recovery_transition", claim),
      recipient.rpc("admin_password_recovery_transition", claim),
    ]);
    expect(results.every(({ error }) => !error)).toBe(true);
    expect(results.filter(({ data }) => data !== null)).toHaveLength(1);
    const replacementSession = await providerOtp(fixture.orphanUser.email);
    expect((await replacementSession.rpc("admin_password_recovery_transition", claim)).data).toBeNull();
    expect((await replacementSession.rpc("admin_password_recovery_transition", {
      p_action: "read", p_secret: formSecret,
    })).data).toBeNull();

    const attempt = secret();
    const begin = { p_action: "begin", p_secret: formSecret, p_save_secret: attempt };
    const competing = await Promise.all([
      recipient.rpc("admin_password_recovery_transition", begin),
      recipient.rpc("admin_password_recovery_transition", begin),
    ]);
    expect(competing.every(({ error }) => !error)).toBe(true);
    expect(competing.filter(({ data }) => data !== null)).toHaveLength(1);
    expect((await recipient.rpc("admin_password_recovery_transition", { ...begin, p_action: "retry", p_save_secret: secret() })).data).toBeNull();
    expect((await recipient.rpc("admin_password_recovery_transition", { ...begin, p_action: "retry" })).data).not.toBeNull();

    const disabled = await actor.rpc("admin_manage_membership", {
      p_tenant_id: fixture.tenantA.id, p_membership_id: membershipId, p_action: "disable",
      p_roles: [], p_reason: null, p_operation_id: randomUUID(),
    });
    expect(disabled.error).toBeNull();
    expect((await recipient.rpc("admin_password_recovery_transition", begin)).data).toBeNull();
    const [acl] = await adminQuery<{ exposed: boolean; rls: boolean }>(`
      select (has_table_privilege('authenticated','admin_recovery_private.intents','select')
           or has_table_privilege('anon','admin_recovery_private.intents','select')
           or has_table_privilege('service_role','admin_recovery_private.intents','select')) as exposed,
        (select relrowsecurity from pg_class where oid = 'admin_recovery_private.intents'::regclass) as rls
    `);
    expect(acl).toEqual({ exposed: false, rls: true });
  } finally {
    await adminQuery("delete from public.membership_admin_operations where tenant_id = $1 and membership_id = $2",
      [fixture.tenantA.id, membershipId]);
    await cleanupFixture(fixture);
  }
});

test("[P0] strict reset SQL exposes no legacy Auth timestamp or audit fallback", async (ctx) => {
  if (skipUnlessStack(ctx, await isLocalStackReachable())) return;
  const { adminQuery } = await import("../../factories/admin-sql");
  const [catalogue] = await adminQuery<{ legacyRpc: boolean; providerTimestampRead: boolean }>(`
    select to_regprocedure('public.admin_legacy_password_recovery_available(timestamptz)') is not null as "legacyRpc",
      exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'admin_recovery_private'
          or (n.nspname = 'public' and p.proname in ('admin_prepare_password_recovery', 'admin_password_recovery_transition',
            'admin_acknowledge_password_recovery', 'admin_password_recovery_confirmation')))
          and p.prosrc ~* 'recovery_sent_at'
      ) as "providerTimestampRead"
  `);
  expect(catalogue).toEqual({ legacyRpc: false, providerTimestampRead: false });
});

test("[P0] pinned Auth still accepts the native recovery token just inside 3600 seconds", async (ctx) => {
  if (skipUnlessStack(ctx, await isLocalStackReachable())) return;
  const { createTwoTenantFixture, cleanupFixture } = await import("../../factories/tenants");
  const { adminQuery } = await import("../../factories/admin-sql");
  const fixture = await createTwoTenantFixture();
  const service = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, authOptions);
  try {
    for (const [user, age, allowed] of [[fixture.adminA, 3590, true], [fixture.adminB, 3601, false]] as const) {
      const link = await service.auth.admin.generateLink({ type: "recovery", email: user.email });
      if (link.error || !link.data.properties?.hashed_token) throw new Error("Synthetic recovery issuance failed.");
      // Move only the disposable provider fixture's issuance date. Do not alter
      // shared Auth configuration or substitute this timestamp for app proof.
      await adminQuery("update auth.users set recovery_sent_at = clock_timestamp() - make_interval(secs => $2) where id = $1", [user.id, age]);
      const client = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, authOptions);
      const result = await client.auth.verifyOtp({ type: "recovery", token_hash: link.data.properties.hashed_token });
      expect(!result.error && result.data.user?.id === user.id).toBe(allowed);
      if (!allowed) expect(result.error?.code).toBe("otp_expired");
    }
  } finally {
    await cleanupFixture(fixture);
  }
});
