type RecoveryUser = { id: string; email_confirmed_at?: string | null };
type RecoveryClaims = { sub: string; session_id?: unknown; is_anonymous?: boolean; amr?: unknown };
export type RecoveryAuth = {
  getSession: () => Promise<{ data: { session: { access_token: string } | null }; error: unknown }>;
  getClaims: (token: string) => Promise<{ data: { claims: RecoveryClaims } | null; error: unknown }>;
  getUser: (token: string) => Promise<{ data: { user: RecoveryUser | null }; error: unknown }>;
};
type RecoveryUpdateAuth = RecoveryAuth & {
  updateUser: (input: { password: string }) => Promise<{ data: { user: RecoveryUser | null }; error: { code?: string } | null }>;
};

export const recoveryBindingCookie = "kopplas-password-recovery";
export const recoveryWindowSeconds = 3600;

export type RecoveryPasswordState = {
  status: "idle" | "lost" | "error" | "saved";
  message: string;
  reason?: "write_unconfirmed";
};

export const recoverySessionLost: RecoveryPasswordState = {
  status: "lost",
  message: "Återställningssessionen saknas, har gått ut eller har ändrats. Begär en ny återställningslänk.",
};
const retry: RecoveryPasswordState = {
  status: "error",
  message: "Lösenordet kunde inte bekräftas. Försök igen eller begär en ny återställningslänk.",
};
const unconfirmed: RecoveryPasswordState = {
  status: "lost",
  reason: "write_unconfirmed",
  message: "Det gick inte att bekräfta om lösenordet sparades. Prova att logga in med lösenordet du angav, eller begär en ny återställningslänk.",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Match the same provider-verified JWT and Auth user; browser purpose hints are never evidence. */
export async function verifyRecoveryBinding(
  auth: RecoveryAuth, callbackAccessToken?: string, method: "recovery" | "otp" = "recovery",
) {
  try {
    const stored = callbackAccessToken ? null : await auth.getSession();
    const token = callbackAccessToken ?? stored?.data.session?.access_token;
    if (!token || stored?.error) return null;
    const verified = await auth.getClaims(token);
    const claims = verified.data?.claims;
    if (verified.error || !claims || !uuid.test(claims.sub) || typeof claims.session_id !== "string"
        || !uuid.test(claims.session_id) || claims.is_anonymous) return null;

    const now = Math.floor(Date.now() / 1000);
    const recovery = Array.isArray(claims.amr) && claims.amr.some((entry) =>
      entry?.method === method && Number.isSafeInteger(entry.timestamp)
      && entry.timestamp <= now && now - entry.timestamp < recoveryWindowSeconds);
    if (!recovery) return null;
    const { data, error } = await auth.getUser(token);
    if (error || data.user?.id !== claims.sub || !data.user.email_confirmed_at) return null;
    return { value: `${claims.sub}:${claims.session_id}`, userId: claims.sub };
  } catch {
    return null;
  }
}

/** A stale tab must not be able to apply its form to a later authenticated account or session. */
export async function saveRecoveryPassword(input: {
  renderedBinding: string | null;
  callbackBinding?: string;
  form: FormData;
}, auth: RecoveryUpdateAuth, options?: {
  method?: "otp";
  begin: () => Promise<boolean>;
  retry?: () => Promise<boolean>;
}): Promise<RecoveryPasswordState> {
  if (!input.renderedBinding || input.renderedBinding !== input.callbackBinding) return recoverySessionLost;
  const live = await verifyRecoveryBinding(auth, undefined, options?.method);
  if (live?.value !== input.renderedBinding) return recoverySessionLost;

  const password = input.form.get("password");
  if (typeof password !== "string" || password.length < 8 || password.length > 4096
      || password !== input.form.get("passwordConfirmation")) {
    return { status: "error", message: "Ange samma lösenord i båda fälten. Lösenordet måste innehålla minst 8 tecken." };
  }
  if (options) {
    try {
      if (!await options.begin()) return recoverySessionLost;
    } catch {
      // The reservation response can be lost, but no password write was sent.
      return recoverySessionLost;
    }
  }
  try {
    const result = await auth.updateUser({ password });
    if (result.error?.code === "weak_password" || result.error?.code === "same_password") {
      if (options?.retry) {
        try {
          if (!await options.retry()) return recoverySessionLost;
        } catch {
          return recoverySessionLost;
        }
      }
      return result.error.code === "weak_password"
        ? { status: "error", message: "Lösenordet uppfyller inte kraven. Välj ett starkare lösenord." }
        : { status: "error", message: "Välj ett annat lösenord än ditt nuvarande." };
    }
    if (result.error || result.data.user?.id !== live.userId) return options ? unconfirmed : retry;
    return { status: "saved", message: "Lösenordet är uppdaterat. Logga in med ditt nya lösenord. Om du följde en företagsinbjudan kan du öppna den igen för att aktivera åtkomsten." };
  } catch {
    return options ? unconfirmed : retry;
  }
}
