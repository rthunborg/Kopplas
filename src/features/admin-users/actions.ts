"use server";
import { revalidatePath } from "next/cache";
import { inviteAdminUser } from "@/server/commands/admin-users/invite";
import { acceptInvitation } from "@/server/commands/admin-users/accept-invitation";
import { changeMembershipLifecycle } from "@/server/commands/admin-users/lifecycle";
import { resendAdminUserInvitation } from "@/server/commands/admin-users/invite";
import type { AdminUsersActionState } from "./action-state";
export type InvitationAcceptanceActionState = { status: "idle" | "success" | "error"; message: string };
export async function inviteAdminUserAction(_: AdminUsersActionState, form: FormData): Promise<AdminUsersActionState> {
  const email = form.get("email"); const roles = form.getAll("roles").filter((v): v is string => typeof v === "string" && v.length > 0);
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email) || roles.length === 0) return { status: "error", message: "Ange e-post och minst en roll." };
  const result = await inviteAdminUser({ email, roles, operationId: form.get("operationId") });
  if (!result.ok) return result.code === "ADMIN_USER_ACTION_UNCERTAIN"
    ? result.reconciliation === "observed"
      ? { status: "error", message: "Leveransen är fortfarande oklar efter kontroll. Du kan nu skicka en ny inbjudan.", retryWithNewOperation: true }
      : { status: "error", message: result.reconciliation === "unavailable" ? "Leveransen är oklar och kunde inte kontrolleras. Försök igen för att kontrollera den tidigare åtgärden." : "Leveransen är oklar. Försök igen för att kontrollera den tidigare åtgärden." }
    : { status: "error", message: "Inbjudan kunde inte genomföras." };
  revalidatePath("/admin/users"); return { status: "success", message: "Inbjudan har förberetts." };
}

export async function acceptAdminInvitationAction(_: InvitationAcceptanceActionState, form: FormData): Promise<InvitationAcceptanceActionState> {
  const result = await acceptInvitation({ membershipId: form.get("membershipId"), attemptToken: form.get("attempt") });
  return result.ok ? { status: "success", message: "Åtkomsten är aktiverad." } : { status: "error", message: "Inbjudan kan inte bekräftas." };
}

export async function lifecycleAdminUserAction(_: AdminUsersActionState, form: FormData): Promise<AdminUsersActionState> {
  const action = form.get("action"); const membershipId = form.get("membershipId");
  const roles = form.getAll("roles").filter((value): value is string => typeof value === "string");
  const result = action === "resend"
    ? await resendAdminUserInvitation({ membershipId, operationId: form.get("operationId") })
    : await changeMembershipLifecycle({ action, membershipId, roles, reason: form.get("reason"), operationId: form.get("operationId") });
  if (!result.ok) return result.code === "ADMIN_USER_ACTION_UNCERTAIN"
    ? "retryWithNewOperation" in result && result.retryWithNewOperation === true
      ? { status: "error", message: action === "reset" ? "Återställningen är fortfarande oklar efter kontroll. Du kan nu skicka en ny återställning." : "Leveransen är fortfarande oklar efter kontroll. Du kan nu skicka en ny inbjudan.", retryWithNewOperation: true }
      : { status: "error", message: action === "reset" ? (result.reconciliation === "unavailable" ? "Återställningen är oklar och kunde inte kontrolleras. Försök igen för att kontrollera den tidigare åtgärden." : "Återställningen är oklar. Försök igen för att kontrollera den tidigare åtgärden.") : (result.reconciliation === "unavailable" ? "Leveransen är oklar och kunde inte kontrolleras. Försök igen för att kontrollera den tidigare åtgärden." : "Leveransen är oklar. Försök igen för att kontrollera den tidigare åtgärden.") }
    : { status: "error", message: "Ändringen kunde inte genomföras." };
  revalidatePath(`/admin/users/${membershipId}`); revalidatePath("/admin/users");
  return { status: "success", message: "Ändringen har bekräftats." };
}


export type InvitationAuthenticationState = { status: "idle" | "success" | "error"; message: string; email?: string };

/** Public Auth on explicit POST only; no invitation/recipient lookup or privileged client. */
export async function requestInvitationCodeAction(_: InvitationAuthenticationState, form: FormData): Promise<InvitationAuthenticationState> {
  const { requestInvitationAuthentication } = await import("./auth-email-callback");
  try {
    const { createSupabaseServerClient } = await import("@/server/db/supabase-server-client");
    const email = await requestInvitationAuthentication({ membershipId: form.get("membershipId"), attempt: form.get("attempt"), email: form.get("email"),
      configuredOrigin: process.env.NEXT_PUBLIC_APP_URL ?? "", production: process.env.NODE_ENV === "production" }, await createSupabaseServerClient());
    return email ? { status: "success", email, message: "Kontrollera din e-post efter en kortlivad verifieringskod. Om koden saknas eller har gått ut kan du begära en ny efter en stund. Inbjudans giltighetstid ändras inte." }
      : { status: "error", message: "Verifieringen kunde inte bekräftas. Kontrollera e-post och vänta innan ett nytt försök." };
  } catch { return { status: "error", message: "Verifieringen kunde inte bekräftas. Kontrollera e-post innan ett nytt försök." }; }
}

export async function verifyInvitationCodeAction(_: InvitationAuthenticationState, form: FormData): Promise<InvitationAuthenticationState> {
  const { verifyInvitationAuthentication } = await import("./auth-email-callback");
  try {
    const { createSupabaseServerClient } = await import("@/server/db/supabase-server-client");
    const ok = await verifyInvitationAuthentication({ membershipId: form.get("membershipId"), attempt: form.get("attempt"), email: form.get("email"), code: form.get("code") }, await createSupabaseServerClient());
    return ok ? { status: "success", message: "Din e-postadress är verifierad." }
      : { status: "error", message: "Verifieringen kunde inte bekräftas." };
  } catch { return { status: "error", message: "Verifieringen kunde inte bekräftas." }; }
}

/** Existing session reuse is an explicit POST; final RPC independently verifies matching email. */
export async function useExistingInvitationSessionAction(_: InvitationAuthenticationState, form: FormData): Promise<InvitationAuthenticationState> {
  const { isInvitationCredential, hasConfirmedInvitationSession } = await import("./auth-email-callback");
  if (!isInvitationCredential(form.get("membershipId"), form.get("attempt"))) return { status: "error", message: "Inbjudan kan inte bekräftas." };
  try {
    const { createSupabaseServerClient } = await import("@/server/db/supabase-server-client");
    return await hasConfirmedInvitationSession(await createSupabaseServerClient())
      ? { status: "success", message: "Inloggningen är bekräftad." }
      : { status: "error", message: "Ingen bekräftad inloggning kunde användas. Logga in med lösenord eller verifiera din e-postadress." };
  } catch { return { status: "error", message: "Inloggningen kunde inte bekräftas." }; }
}


export async function continueInvitationAuthenticationAction(previous: import("./auth-email-callback").InvitationContinuationState, form: FormData): Promise<import("./auth-email-callback").InvitationContinuationState> {
  const { resolveInvitationContinuation } = await import("./auth-email-callback");
  return resolveInvitationContinuation(previous, form, {
    request: requestInvitationCodeAction,
    verify: verifyInvitationCodeAction,
    existing: useExistingInvitationSessionAction,
    password: async (data) => {
      const { createSupabaseServerClient } = await import("@/server/db/supabase-server-client");
      const { authenticateInvitationPassword } = await import("@/server/commands/admin-users/invitation-password");
      try {
        return await authenticateInvitationPassword(data, await createSupabaseServerClient());
      } catch {
        return "Inloggningen kunde inte bekräftas. Försök igen.";
      }
    },
    inspect: readInvitationMetadataAction,
  });
}


/** No service role, lookup expansion or activation. Old-schema absence stays generic in durable mode. */
export async function readInvitationMetadataAction(form: FormData): Promise<import("./auth-email-callback").InvitationMetadata | null> {
  const { isInvitationCredential, readInvitationMetadata } = await import("./auth-email-callback");
  const membershipId = form.get("membershipId"); const attempt = form.get("attempt");
  if (!isInvitationCredential(membershipId, attempt) || typeof attempt !== "string") return null;
  try {
    const { createHash } = await import("node:crypto");
    const { createSupabaseServerClient } = await import("@/server/db/supabase-server-client");
    return readInvitationMetadata({ membershipId, tokenHash: createHash("sha256").update(attempt).digest("hex") }, await createSupabaseServerClient());
  } catch { return null; }
}
