import { createClient } from "@supabase/supabase-js";
import { invitationLandingUrl } from "@/features/admin-users/auth-email-callback";
import { getSupabasePublicEnv } from "@/server/db/supabase-env";
import { adminRecoveryHandoffPath, adminRecoveryParameter, isRecoverySecret, newRecoverySecret, recoverySecretDigest } from "@/server/auth/admin-recovery-intent";

type ResetOperation = { operationId: string; actorId: string; tenantId: string; membershipId: string };
export type PreparedInvite = { operationId: string; membershipId: string; attemptToken: string; delivery: string; invitationDeadline?: string };
export type ReconciledAdminUserOperation = { operationId: string; outcome: string; membershipMutationCount: number; delivery?: string };
export type AdminUserServiceDependencies = {
  prepareInvite?: (input: Record<string, unknown>) => Promise<PreparedInvite>;
  inviteUserByEmail: (email: string, options: { redirectTo: string }) => Promise<unknown>;
  signInWithOtp?: (input: { email: string; options: { shouldCreateUser: false; emailRedirectTo: string } }) => Promise<unknown>;
  resetPasswordForEmail?: (email: string, options: { redirectTo: string }) => Promise<unknown>;
  prepareResetDelivery?: (input: ResetOperation & { tokenDigest: string }) => Promise<string | null>;
  acknowledgeResetDelivery?: (input: { operationId: string; tokenDigest: string }) => Promise<boolean>;
  finalizeOperation?: (input: Record<string, unknown>) => Promise<void>;
  reconcileOperation?: (input: Record<string, unknown>) => Promise<ReconciledAdminUserOperation>;
  invitationRedirectBase?: string;
  sevenDayTemplatesReady?: boolean;
};

export function createAdminUserService(deps: AdminUserServiceDependencies) {
  const redirect = (prepared: PreparedInvite) => `${deps.invitationRedirectBase ?? "/auth/invite/confirm"}?membershipId=${encodeURIComponent(prepared.membershipId)}&attempt=${encodeURIComponent(prepared.attemptToken)}`;
  return {
    async invite(input: Record<string, unknown>) {
      if (!deps.prepareInvite) throw new Error("admin user operation unavailable");
      const prepared = await deps.prepareInvite(input);
      const email = String(input.email ?? "");
      let redirectTo: string;
      if (Object.prototype.hasOwnProperty.call(prepared, "invitationDeadline")) {
        const landing = deps.sevenDayTemplatesReady === true && deps.invitationRedirectBase
          ? invitationLandingUrl({ origin: deps.invitationRedirectBase, membershipId: prepared.membershipId,
            attempt: prepared.attemptToken, deadline: prepared.invitationDeadline, production: process.env.NODE_ENV === "production" })
          : null;
        if (!landing) return { operationId: prepared.operationId, membershipId: prepared.membershipId, outcome: "uncertain" as const };
        redirectTo = landing;
      } else {
        redirectTo = redirect(prepared);
      }
      let deliveryOutcome: "succeeded" | "uncertain" = "uncertain";
      try {
        if (prepared.delivery === "magic_link") {
          if (!deps.signInWithOtp) throw new Error("admin user operation unavailable");
          await deps.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
        } else {
          try {
            await deps.inviteUserByEmail(email, { redirectTo });
          } catch (error) {
            // The Admin API rejects an already-confirmed Auth account. That
            // account must receive the standard sign-in link instead of a
            // second account invitation; unrelated provider failures remain
            // uncertain and never trigger a duplicate delivery attempt.
            const message = error instanceof Error ? error.message.toLowerCase() : "";
            if (!deps.signInWithOtp || !message.includes("already")) throw error;
            await deps.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
          }
        }
        deliveryOutcome = "succeeded";
      } catch {
        // The durable operation already exists. A response loss is deliberately
        // distinguishable from a later successful reconciliation, while callers
        // still receive no Auth-provider detail or delivery guarantee.
      }
      try {
        await deps.finalizeOperation?.({ operationId: prepared.operationId, outcome: deliveryOutcome });
      } catch {
        // Do not overwrite a failed finalization with a second outcome. The
        // prepared operation is still durable and must remain reconcilable.
        return { operationId: prepared.operationId, membershipId: prepared.membershipId, outcome: "uncertain" as const };
      }
      return { operationId: prepared.operationId, membershipId: prepared.membershipId, outcome: deliveryOutcome };
    },
    async reconcile(input: Record<string, unknown>): Promise<ReconciledAdminUserOperation> {
      if (!deps.reconcileOperation) throw new Error("admin user operation unavailable");
      return deps.reconcileOperation(input);
    },
    async reset(input: ResetOperation) {
      let deliveryOutcome: "succeeded" | "uncertain" = "uncertain";
      try {
        if (!deps.prepareResetDelivery || !deps.acknowledgeResetDelivery || !deps.resetPasswordForEmail || !deps.invitationRedirectBase) {
          throw new Error("admin user operation unavailable");
        }
        const callback = new URL(adminRecoveryHandoffPath, deps.invitationRedirectBase);
        const token = newRecoverySecret();
        const tokenDigest = recoverySecretDigest(token);
        const email = await deps.prepareResetDelivery({ ...input, tokenDigest });
        if (!email) throw new Error("admin user operation unavailable");
        callback.searchParams.set(adminRecoveryParameter, token);
        await deps.resetPasswordForEmail(email, { redirectTo: callback.toString() });
        if (!await deps.acknowledgeResetDelivery({ operationId: input.operationId, tokenDigest })) {
          throw new Error("admin reset delivery acknowledgement unavailable");
        }
        deliveryOutcome = "succeeded";
      } catch {
        // The durable operation remains the recovery boundary. A provider
        // response can be unavailable without disclosing its details.
      }
      try {
        await deps.finalizeOperation?.({ operationId: input.operationId, outcome: deliveryOutcome });
      } catch {
        // Do not attempt a contradictory second finalization after the first
        // outcome write is unavailable; replay reconciliation owns recovery.
        return { outcome: "uncertain" as const };
      }
      return { outcome: deliveryOutcome };
    },
  };
}

/** Server-only Supabase Auth administration adapter. It is never imported by a client path. */
function createServerAdminAuthClient() {
  const { url } = getSupabasePublicEnv();
  const credential = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!credential) throw new Error("admin user operation unavailable");
  return createClient(url, credential, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

export function createRuntimeAdminUserService(deps: Omit<AdminUserServiceDependencies, "inviteUserByEmail" | "signInWithOtp" | "resetPasswordForEmail" | "prepareResetDelivery" | "acknowledgeResetDelivery">) {
  const auth = createServerAdminAuthClient();
  return createAdminUserService({
    ...deps,
    sevenDayTemplatesReady: process.env.INVITATION_SEVEN_DAY_TEMPLATES_READY === "true",
    inviteUserByEmail: async (email, options) => {
      const { error } = await auth.auth.admin.inviteUserByEmail(email, { redirectTo: options.redirectTo });
      if (error) throw error;
    },
    signInWithOtp: async (input) => {
      const { error } = await auth.auth.signInWithOtp(input);
      if (error) throw error;
    },
    prepareResetDelivery: async (input) => {
      if (process.env.ADMIN_RECOVERY_TEMPLATE_READY !== "true") return null;
      const { data, error } = await auth.rpc("admin_prepare_password_recovery", {
        p_operation_id: input.operationId,
        p_actor_id: input.actorId,
        p_tenant_id: input.tenantId,
        p_membership_id: input.membershipId,
        p_token_digest: input.tokenDigest,
      });
      if (error) throw error;
      return typeof data === "string" ? data : null;
    },
    acknowledgeResetDelivery: async ({ operationId, tokenDigest }) => {
      const { data, error } = await auth.rpc("admin_acknowledge_password_recovery", {
        p_operation_id: operationId, p_token_digest: tokenDigest,
      });
      if (error) throw error;
      return data === true;
    },
    resetPasswordForEmail: async (email, options) => {
      const { error } = await auth.auth.resetPasswordForEmail(email, { redirectTo: options.redirectTo });
      if (error) throw error;
    },
  });
}

type AdminRecoveryLinkStatus = "SHORT" | "SHORT_EXPIRED_PUBLIC_RECOVERY" | "ORIGINAL_GUIDANCE_EXPIRED" | "PENDING" | "UNAVAILABLE" | "STATUS_UNAVAILABLE";

/** Read only after the confirmation page binds the original protected handoff. */
export async function readAdminRecoveryLinkStatus(intent: unknown): Promise<AdminRecoveryLinkStatus> {
  if (!isRecoverySecret(intent)) return "UNAVAILABLE";
  try {
    const { data, error } = await createServerAdminAuthClient().rpc("admin_password_recovery_link_status", {
      p_intent_digest: recoverySecretDigest(intent),
    });
    if (!error) {
      switch (data) {
        case "SHORT":
        case "SHORT_EXPIRED_PUBLIC_RECOVERY":
        case "ORIGINAL_GUIDANCE_EXPIRED":
        case "PENDING":
        case "UNAVAILABLE":
          return data;
      }
    }
  } catch { /* The existing bound short form can still attempt its own reserve. */ }
  return "STATUS_UNAVAILABLE";
}

/** Call only after the confirmation route validates its same-origin opaque handoff. */
export function createAdminRecoveryReservation(intent: string, confirmationDigest: string) {
  const client = createServerAdminAuthClient();
  const args = { p_token_digest: recoverySecretDigest(intent), p_confirmation_digest: confirmationDigest };
  return {
    reserve: async (): Promise<"pending" | "reserved" | "invalid"> => {
      const result = await client.rpc("admin_password_recovery_confirmation", { ...args, p_action: "reserve" });
      if (result.error) throw result.error;
      if (result.data === "reserved" || result.data === "pending" || result.data === "invalid") return result.data;
      throw new Error("Admin recovery confirmation unavailable");
    },
    release: async () => {
      const { error } = await client.rpc("admin_password_recovery_confirmation", { ...args, p_action: "release" });
      if (error) throw error;
    },
  } as const;
}
