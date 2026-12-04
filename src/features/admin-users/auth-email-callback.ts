/**
 * Select a same-origin destination after the browser has consumed an Auth email
 * callback. The callback route never forwards an arbitrary `next` URL.
 */
export function resolveAuthEmailCallbackDestination(input: {
  type: string | null;
  membershipId: string | null;
  attempt: string | null;
}): string {
  if (input.type === "recovery") return "/password/update";

  const target = new URL("/invite/accept", "http://kopplas.local");
  if (input.membershipId) target.searchParams.set("membershipId", input.membershipId);
  if (input.attempt) target.searchParams.set("attempt", input.attempt);
  return `${target.pathname}${target.search}`;
}

/** A deployment-owned origin prevents a request Host header from receiving an email fragment. */
export function resolveTrustedAuthEmailCallbackOrigin(
  configuredAppUrl: string | undefined,
  requestOrigin: string,
  isProduction: boolean,
): string | null {
  if (configuredAppUrl) {
    try {
      const configured = new URL(configuredAppUrl);
      if (configured.protocol === "http:" || configured.protocol === "https:") return configured.origin;
    } catch {
      // Production must fail closed below; non-production retains the request
      // origin for the documented local callback runner.
    }
  }
  return isProduction ? null : requestOrigin;
}


export const INVITATION_PURPOSE = "membership-invitation-v1";
export const INVITATION_AUTH_PURPOSE = "membership-invitation-auth-v1";
const invitationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const invitationAttempt = /^[A-Za-z0-9_-]{43}$/;

/** Presentation grammar only; database acceptance remains the token/identity authority. */
export function isInvitationContext(membershipId: unknown, attempt: unknown): membershipId is string {
  return typeof membershipId === "string" && invitationUuid.test(membershipId)
    && typeof attempt === "string" && invitationAttempt.test(attempt);
}

/** Preserve the DB's UTC microseconds, not a new clock calculated at delivery. */
export function normalizeInvitationDeadline(value: unknown, now = Date.now()): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(value);
  if (!match) return null;
  const whole = Date.parse(`${match[1]}.000Z`);
  if (!Number.isFinite(whole) || new Date(whole).toISOString() !== `${match[1]}.000Z`) return null;
  const deadline = `${match[1]}.${(match[2] ?? "").padEnd(6, "0")}Z`;
  return Date.parse(deadline) > now ? deadline : null;
}

/** Deployment-owned origin only. Never accept a caller's next/Host/redirect origin. */
export function invitationOrigin(configured: string, production: boolean): string | null {
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol === "https:") return url.origin;
    if (!production && url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return url.origin;
  } catch { /* fail closed */ }
  return null;
}

export function invitationLandingUrl(input: {
  origin: string; membershipId: string; attempt: string; deadline: unknown; production: boolean;
}): string | null {
  const origin = invitationOrigin(input.origin, input.production);
  const deadline = normalizeInvitationDeadline(input.deadline);
  if (!origin || !deadline || !isInvitationContext(input.membershipId, input.attempt)) return null;
  // Fixed initial prefix and fixed-width27 UTC deadline slot are the template projection.
  const result = new URL("/invite/accept", origin);
  result.searchParams.set("purpose", INVITATION_PURPOSE);
  result.searchParams.set("deadline", deadline);
  result.searchParams.set("membershipId", input.membershipId);
  result.searchParams.set("attempt", input.attempt);
  // Keep the UTC slot literal for bounded Go slice rendering; other fields stay encoded.
  return result.toString().replace(encodeURIComponent(deadline), deadline);
}

export function invitationAuthenticationUrl(configured: string, production: boolean): string | null {
  const origin = invitationOrigin(configured, production);
  return origin ? `${origin}/invite/accept?purpose=${INVITATION_AUTH_PURPOSE}` : null;
}


export type InvitationAuthClient = { auth: {
  signInWithOtp: (input: { email: string; options: { shouldCreateUser: false; emailRedirectTo: string } }) => Promise<{ error: unknown }>;
  verifyOtp: (input: { email: string; token: string; type: "email" }) => Promise<{ error: unknown }>;
  getUser: () => Promise<{ error: unknown; data: { user: { email?: string | null; email_confirmed_at?: string | null } | null } }>;
} };

function invitationEmail(value: unknown): string | null {
  return typeof value === "string" && value.length <= 254 && /^\S+@\S+\.\S+$/.test(value)
    ? value.trim().toLowerCase() : null;
}

/** Existing public Auth transport only; never resolves a recipient through privileged data. */
export async function requestInvitationAuthentication(input: { membershipId: unknown; attempt: unknown; email: unknown; configuredOrigin: string; production: boolean }, client: InvitationAuthClient): Promise<string | null> {
  const email = invitationEmail(input.email);
  const target = invitationAuthenticationUrl(input.configuredOrigin, input.production);
  if (!isInvitationContext(input.membershipId, input.attempt) || !email || !target) return null;
  try {
    await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: target } });
  } catch { /* No app-level account/delivery oracle; explicit retry remains available. */ }
  return email;
}

export async function verifyInvitationAuthentication(input: { membershipId: unknown; attempt: unknown; email: unknown; code: unknown }, client: InvitationAuthClient): Promise<boolean> {
  const email = invitationEmail(input.email);
  if (!isInvitationContext(input.membershipId, input.attempt) || !email || typeof input.code !== "string" || !/^\d{6,10}$/.test(input.code)) return false;
  try {
    const { error } = await client.auth.verifyOtp({ email, token: input.code, type: "email" });
    if (error) return false;
    const verified = await client.auth.getUser();
    return !verified.error && Boolean(verified.data.user?.email_confirmed_at)
      && verified.data.user?.email?.toLowerCase() === email;
  } catch { return false; }
}

export async function hasConfirmedInvitationSession(client: InvitationAuthClient): Promise<boolean> {
  try {
    const verified = await client.auth.getUser();
    return !verified.error && Boolean(verified.data.user?.email_confirmed_at);
  } catch { return false; }
}


export type InvitationMetadata = { deadline: string; status: "current" | "expired" };

/** Authenticated presentation only; SQL independently binds actual confirmed identity and attempt. */
export async function readInvitationMetadata(input: { membershipId: unknown; tokenHash: unknown }, client: InvitationAuthClient & {
  rpc: (name: string, input: { p_membership_id: string; p_token_hash: string }) => PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<InvitationMetadata | null> {
  if (typeof input.membershipId !== "string" || !invitationUuid.test(input.membershipId)
      || typeof input.tokenHash !== "string" || !/^[0-9a-f]{64}$/.test(input.tokenHash)) return null;
  try {
    if (!await hasConfirmedInvitationSession(client)) return null;
    const result = await client.rpc("read_current_membership_invitation", { p_membership_id: input.membershipId, p_token_hash: input.tokenHash });
    if (result.error || !result.data || typeof result.data !== "object" || Array.isArray(result.data)) return null;
    const row = result.data as Record<string, unknown>;
    if (Object.keys(row).sort().join(",") !== "deadline,status" || (row.status !== "current" && row.status !== "expired")) return null;
    const deadline = normalizeInvitationDeadline(row.deadline, Number.NEGATIVE_INFINITY);
    return deadline ? { deadline, status: row.status } : null;
  } catch { return null; }
}

export type InvitationContinuationState = {
  phase: "email" | "code" | "authenticated";
  status: "idle" | "success" | "error";
  message: string;
  email?: string;
  metadata?: InvitationMetadata;
  revision: number;
};

type InvitationContinuationOperations = {
  request: (state: { status: "idle"; message: string }, form: FormData) => Promise<{ status: "idle" | "success" | "error"; message: string; email?: string }>;
  verify: (state: { status: "idle"; message: string }, form: FormData) => Promise<{ status: "idle" | "success" | "error"; message: string }>;
  existing: (state: { status: "idle"; message: string }, form: FormData) => Promise<{ status: "idle" | "success" | "error"; message: string }>;
  inspect: (form: FormData) => Promise<InvitationMetadata | null>;
};

/** Closed UI state only; no supplied phase authenticates, renews or accepts an invitation. */
export async function resolveInvitationContinuation(previous: InvitationContinuationState, form: FormData, operations: InvitationContinuationOperations): Promise<InvitationContinuationState> {
  const initial = { status: "idle" as const, message: "" };
  const revision = Number.isSafeInteger(previous.revision) && previous.revision >= 0 && previous.revision < 1_000_000 ? previous.revision + 1 : 1;
  const inspected = async (): Promise<InvitationContinuationState> => {
    const metadata = await operations.inspect(form);
    return metadata
      ? { phase: "authenticated", status: "success", metadata, message: metadata.status === "expired"
        ? "Inbjudan har gått ut. Ett nytt godkännande måste begäras från den som bjöd in dig."
        : "Inbjudan har kontrollerats. Åtkomsten kontrolleras på nytt när du aktiverar den.", revision }
      : { phase: "authenticated", status: "error", message: "Inbjudan kunde inte bekräftas för den här inloggningen. Kontrollera igen eller börja om med rätt e-postadress.", revision };
  };
  if (form.get("intent") === "request") {
    const result = await operations.request(initial, form);
    // Every explicit request clears prior verification/errors and remounts the code input.
    return { phase: result.status === "success" ? "code" : "email", ...result, revision };
  }
  if (form.get("intent") === "verify") {
    const result = await operations.verify(initial, form);
    if (result.status === "success") return inspected();
    const email = invitationEmail(form.get("email"));
    return { ...result, phase: "code", ...(email ? { email } : {}), revision: previous.revision };
  }
  if (form.get("intent") === "existing") {
    const result = await operations.existing(initial, form);
    return result.status === "success" ? inspected() : { ...result, phase: "email", revision };
  }
  if (form.get("intent") === "inspect") return inspected();
  return { phase: "email", status: "error", message: "Verifieringen kunde inte påbörjas.", revision };
}
