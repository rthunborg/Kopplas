import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { adminQuery, adminSession } from "../../../../app/tests/factories/admin-sql";
import { assertLocalStack, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL } from "../../../../app/tests/support/test-env";

const AUTH = "http://127.0.0.1:54321";
const issuerMarker = "kopplas_onboarding_fixture_issuer";

export type OnboardingIssuer = {
  tenantA: { id: string; name: string };
  adminA: { id: string; email: string; password: string };
};

type IssuerCleanup = {
  status: "NO_WRITE" | "VERIFIED_ABSENT" | "UNKNOWN";
  tenantAbsent: boolean | null;
  actorAbsent: boolean | null;
};

/** Local test only. The caller owns the enrollment before the first mutation. */
export function enrollOnboardingIssuer() {
  assertLocalStack();
  if (LOCAL_SUPABASE_URL !== AUTH) throw new Error("ONBOARDING_ISSUER_LOCAL_BINDING");
  const marker = randomUUID();
  const tenantA = { id: randomUUID(), name: `Onboarding fixture ${marker}` };
  const membershipId = randomUUID();
  const email = `onboarding-issuer-${marker}@example.test`;
  const password = `Onboarding-issuer-${randomUUID()}-Aa1!`;
  const service = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  let actorId: string | null = null;
  let phase: "NEW" | "PREFLIGHT" | "AUTH" | "TENANT" | "READY" | "CLOSED" = "NEW";
  let setupResult: Promise<OnboardingIssuer> | undefined;
  let cleanupResult: Promise<IssuerCleanup> | undefined;

  const actorRows = () => adminQuery<{ id: string; owned: boolean }>(`select id,
    (lower(email)=$1 and raw_app_meta_data->>($2::text)=$3 and ($4::uuid is null or id=$4::uuid)) as owned
    from auth.users where lower(email)=$1 or raw_app_meta_data->>($2::text)=$3 or id=$4::uuid limit 2`,
  [email, issuerMarker, marker, actorId]);

  async function provision(): Promise<OnboardingIssuer> {
    phase = "PREFLIGHT";
    const [available] = await adminQuery<{ available: boolean }>(`select
      not exists(select 1 from public.tenants where id=$1 or name=$2)
      and not exists(select 1 from public.tenant_memberships where id=$3 or tenant_id=$1) as available`,
    [tenantA.id, tenantA.name, membershipId]);
    if (!available?.available || (await actorRows()).length) throw new Error("ONBOARDING_ISSUER_PREEXISTING");

    phase = "AUTH";
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true,
      app_metadata: { [issuerMarker]: marker } });
    const user = created.data.user;
    if (created.error || user?.email?.toLowerCase() !== email || !user.email_confirmed_at
        || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(user.id)
        || user.app_metadata?.[issuerMarker] !== marker) throw new Error("ONBOARDING_ISSUER_AUTH_SETUP");
    actorId = user.id;

    phase = "TENANT";
    await adminSession(async ({ query }) => {
      await query("begin");
      try {
        await query("set local statement_timeout = '5000ms'");
        await query("insert into public.tenants (id,name) values ($1,$2)", [tenantA.id, tenantA.name]);
        await query(`insert into public.tenant_memberships (id,tenant_id,user_id,role,status)
          values ($1,$2,$3,'tenant_admin','active')`, [membershipId, tenantA.id, actorId]);
        await query("commit");
      } catch (failure) {
        await query("rollback");
        throw failure;
      }
    });
    phase = "READY";
    return { tenantA, adminA: { id: user.id, email, password } };
  }

  async function reconcile(): Promise<IssuerCleanup> {
    const ended = phase;
    phase = "CLOSED";
    if (ended === "NEW" || ended === "PREFLIGHT") return { status: "NO_WRITE", tenantAbsent: null, actorAbsent: null };
    let cleanupFailed = false;
    let tenantAbsent: boolean | null = null;
    let actorAbsent: boolean | null = null;

    if (ended === "TENANT" || ended === "READY") {
      try {
        await adminSession(async ({ query }) => {
          await query("begin");
          try {
            await query("set local statement_timeout = '5000ms'");
            const [root] = await query<{ name: string }>("select name from public.tenants where id=$1 for update", [tenantA.id]);
            if (root && root.name !== tenantA.name) throw new Error("ONBOARDING_ISSUER_TENANT_CUSTODY");
            if (root) {
              // Scope the established append-only audit teardown exception to this proven synthetic tenant.
              await query("set local session_replication_role = replica");
              await query("delete from public.audit_events where tenant_id=$1", [tenantA.id]);
              await query("set local session_replication_role = origin");
              await query("delete from public.membership_admin_operations where tenant_id=$1", [tenantA.id]);
              await query("delete from public.tenants where id=$1 and name=$2", [tenantA.id, tenantA.name]);
            }
            await query("commit");
          } catch (failure) {
            await query("rollback");
            throw failure;
          }
        });
      } catch { cleanupFailed = true; }
    }

    try {
      const observed = await actorRows();
      if (observed.length > 1 || (observed[0] && observed[0].owned !== true)) throw new Error("ONBOARDING_ISSUER_AUTH_CUSTODY");
      if (observed[0]) {
        actorId = observed[0].id;
        if ((await service.auth.admin.deleteUser(actorId)).error) throw new Error("ONBOARDING_ISSUER_AUTH_CLEANUP");
      }
    } catch { cleanupFailed = true; }

    try {
      const [observed] = await adminQuery<{ absent: boolean }>(`select
        not exists(select 1 from public.tenants where id=$1 or name=$2)
        and not exists(select 1 from public.tenant_memberships where id=$3 or tenant_id=$1)
        and not exists(select 1 from public.membership_roles where tenant_id=$1)
        and not exists(select 1 from public.membership_admin_operations where tenant_id=$1)
        and not exists(select 1 from public.audit_events where tenant_id=$1) as absent`,
      [tenantA.id, tenantA.name, membershipId]);
      tenantAbsent = observed?.absent ?? null;
    } catch { cleanupFailed = true; }
    try { actorAbsent = (await actorRows()).length === 0; } catch { cleanupFailed = true; }

    // A snapshot does not settle a lost write response, even when both rows are currently absent.
    const status = ended === "READY" && !cleanupFailed && tenantAbsent === true && actorAbsent === true
      ? "VERIFIED_ABSENT" : "UNKNOWN";
    return { status, tenantAbsent, actorAbsent };
  }

  return {
    provision() {
      if (setupResult || cleanupResult) throw new Error("ONBOARDING_ISSUER_ALREADY_USED");
      setupResult = provision();
      return setupResult;
    },
    cleanup() {
      cleanupResult ??= (async () => {
        try { await setupResult; } catch { /* The caller retains the original setup failure. */ }
        return reconcile();
      })();
      return cleanupResult;
    },
  };
}
