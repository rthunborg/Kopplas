import { createHash } from "node:crypto";
import { isInvitationCredential, normalizeAuthEmail, readInvitationMetadata, type InvitationMetadataClient } from "@/features/admin-users/auth-email-callback";

type User = { id: string; email?: string | null; email_confirmed_at?: string | null };
type AuthResult<T> = Promise<{ data: T; error: { code?: string } | null }>;
type PasswordClient = Pick<InvitationMetadataClient, "rpc"> & { auth: InvitationMetadataClient["auth"] & {
  signInWithPassword: (input: { email: string; password: string }) => AuthResult<{ user: User | null; session: unknown }>;
} };

const signInError = "Inloggningen kunde inte bekräftas. Kontrollera e-post och lösenord eller återställ lösenordet.";

/** This path authenticates a saved password. Password establishment stays in the recovery flow. */
export async function authenticateInvitationPassword(form: FormData, client: PasswordClient): Promise<string | null> {
  const membershipId = form.get("membershipId");
  const attempt = form.get("attempt");
  const intent = form.get("intent");
  const password = form.get("password");
  if (!isInvitationCredential(membershipId, attempt) || typeof attempt !== "string"
      || intent !== "password"
      || typeof password !== "string" || password.length === 0 || password.length > 4096) return signInError;

  const invitation = { membershipId, tokenHash: createHash("sha256").update(attempt).digest("hex") };
  const email = normalizeAuthEmail(form.get("email"));
  if (!email) return signInError;
  try {
    const signedIn = await client.auth.signInWithPassword({ email, password });
    const user = signedIn.data.user;
    if (signedIn.error || !signedIn.data.session || !user?.email_confirmed_at
        || normalizeAuthEmail(user.email) !== email) {
      return signInError;
    }
    // The RPC rebinds the newly established identity to the current invitation.
    const metadata = await readInvitationMetadata(invitation, client, user.id);
    if (metadata?.status !== "current" || !metadata.passwordAuthenticated) {
      return "Inbjudan kunde inte bekräftas för den här inloggningen. Öppna den aktuella inbjudan och använd e-postadressen som fick den.";
    }
    return null;
  } catch {
    return signInError;
  }
}
