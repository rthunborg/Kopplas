import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { invitationOrigin } from "@/features/admin-users/auth-email-callback";
import { createAdminRecoveryReservation } from "@/server/auth/admin-user-service";
import {
  adminRecoveryHandoffCookie, adminRecoveryHandoffPath,
  adminRecoveryParameter, adminRecoveryTokenParameter, adminRecoveryTransition, adminRecoveryUpdatePath,
  exchangeAdminRecovery, isNativeRecoveryToken, isRecoverySecret,
  newRecoverySecret, readRecoveryHandoff, recoveryHandoffTag, recoverySecretDigest,
} from "@/server/auth/admin-recovery-intent";
import { adminRecoverySession, clearAdminRecoverySession } from "@/server/auth/admin-recovery-session";
import { recoveryWindowSeconds, verifyRecoveryBinding } from "@/server/auth/password-recovery";
import { getSupabasePublicEnv } from "@/server/db/supabase-env";
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const invalidPath = `${adminRecoveryUpdatePath}?link=invalid`;
const redirect = (path: string | URL, origin: string) => NextResponse.redirect(new URL(path, origin), { status: 303, headers });

function trustedOrigin(request: NextRequest) {
  const configured = invitationOrigin(process.env.NEXT_PUBLIC_APP_URL ?? "", false);
  if (!configured || configured !== request.nextUrl.origin) return null;
  if (configured.startsWith("https://")) return configured;
  // Only the disposable production-mode browser runner uses loopback HTTP.
  const provider = invitationOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", false);
  return provider?.startsWith("http://") ? configured : null;
}

function confirmPath(tag: string, origin: string, pending = false) {
  const url = new URL(`${adminRecoveryHandoffPath}/confirm`, origin);
  url.searchParams.set("handoff", tag);
  if (pending) url.searchParams.set("pending", "1");
  return url;
}

function setCookie(response: NextResponse, name: string, value: string, origin: string, path: string, maxAge: number) {
  response.cookies.set(name, value, { httpOnly: true, secure: new URL(origin).protocol === "https:",
    sameSite: "lax", path, maxAge });
}

export async function GET(request: NextRequest) {
  const origin = trustedOrigin(request);
  if (!origin) return new NextResponse(null, { status: 400, headers });
  const search = request.nextUrl.searchParams;
  const intent = search.get(adminRecoveryParameter);
  const nativeToken = search.get(adminRecoveryTokenParameter);
  if ([...search].length !== 2 || !isRecoverySecret(intent) || !isNativeRecoveryToken(nativeToken)) return redirect(invalidPath, origin);

  const handoff = `${intent}.${nativeToken}`;
  const response = redirect(confirmPath(recoveryHandoffTag(handoff), origin), origin);
  // GET only stages the email credentials. Provider verification needs a deliberate POST.
  setCookie(response, adminRecoveryHandoffCookie, handoff, origin, adminRecoveryHandoffPath, recoveryWindowSeconds);
  return response;
}

async function confirmationTag(request: NextRequest) {
  if (request.headers.get("content-type") !== "application/x-www-form-urlencoded") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(128);
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (chunk.value.length + length > buffer.length) {
      await reader.cancel();
      return null;
    }
    buffer.set(chunk.value, length);
    length += chunk.value.length;
  }
  const form = new URLSearchParams(new TextDecoder().decode(buffer.subarray(0, length)));
  return [...form].length === 1 ? form.get("handoff") : null;
}

export async function POST(request: NextRequest) {
  const origin = trustedOrigin(request);
  if (!origin || request.headers.get("origin") !== origin) return new NextResponse(null, { status: 400, headers });
  const denied = () => redirect(invalidPath, origin);
  try {
    const tag = await confirmationTag(request);
    const handoff = readRecoveryHandoff(request.cookies.get(adminRecoveryHandoffCookie)?.value, tag);
    if (!tag || !handoff) return denied();

    const confirmationDigest = recoverySecretDigest(newRecoverySecret());
    const reservation = createAdminRecoveryReservation(handoff.intent, confirmationDigest);
    const formSecret = newRecoverySecret();
    const continuation = adminRecoverySession(recoveryHandoffTag(formSecret));
    if (!continuation) return denied();
    const { url, anonKey } = getSupabasePublicEnv();
    const client = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    let expiresAt: number | null = null;
    let binding: Awaited<ReturnType<typeof verifyRecoveryBinding>> = null;
    let refusedBeforeExchange = false;
    const outcome = await exchangeAdminRecovery({
      reserve: async () => {
        const state = await reservation.reserve();
        refusedBeforeExchange = state === "invalid";
        return state;
      },
      exchange: async () => {
        const { data, error } = await client.auth.verifyOtp({ token_hash: handoff.nativeToken, type: "recovery" });
        if (error?.code === "otp_expired") return null;
        if (error || !data.session) throw new Error("Admin recovery confirmation unavailable");
        return data.session;
      },
      claim: async (session) => {
        binding = await verifyRecoveryBinding(client.auth, session.access_token, "otp");
        if (!binding) return false;
        expiresAt = await adminRecoveryTransition(client, "claim", handoff.intent, {
          formDigest: recoverySecretDigest(formSecret), confirmationDigest,
        });
        return !!expiresAt;
      },
      release: reservation.release,
      install: async (session) => {
        const server = await createSupabaseServerClient(continuation.scope);
        let installed = false;
        try {
          const result = await server.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
          if (result.error || result.data.user?.id !== binding?.userId || !result.data.session) return false;
          installed = (await verifyRecoveryBinding(server.auth, result.data.session.access_token, "otp"))?.value === binding?.value;
          return installed;
        } finally {
          if (!installed) await clearAdminRecoverySession(continuation);
        }
      },
    });
    if (outcome === "pending") return redirect(confirmPath(tag, origin, true), origin);
    if (outcome === "invalid" && refusedBeforeExchange) return redirect(confirmPath(tag, origin), origin);
    // The transaction's expiration, not either cookie's duration, is authoritative.
    const claimed = binding as Awaited<ReturnType<typeof verifyRecoveryBinding>>;
    if (outcome !== "ready" || !expiresAt || !claimed) return denied();
    const completion = new URL(adminRecoveryUpdatePath, origin);
    completion.searchParams.set("flow", continuation.flow);
    const response = redirect(completion, origin);
    setCookie(response, continuation.bindingCookie, claimed.value, origin, adminRecoveryUpdatePath, recoveryWindowSeconds);
    setCookie(response, continuation.formCookie, formSecret, origin, adminRecoveryUpdatePath, recoveryWindowSeconds);
    setCookie(response, adminRecoveryHandoffCookie, "", origin, adminRecoveryHandoffPath, 0);
    return response;
  } catch {
    return denied();
  }
}
