import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { resolveAuthEmailCallbackDestination, resolveTrustedAuthEmailCallbackOrigin } from "@/features/admin-users/auth-email-callback";
import { recoveryBindingCookie, recoveryWindowSeconds, verifyRecoveryBinding } from "@/server/auth/password-recovery";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const membershipId = url.searchParams.get("membershipId");
  const attempt = url.searchParams.get("attempt");
  const origin = resolveTrustedAuthEmailCallbackOrigin(process.env.NEXT_PUBLIC_APP_URL, url.origin,
    process.env.NODE_ENV === "production", process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!origin) return new NextResponse(null, { status: 400 });

  // Implicit links carry credentials in a fragment, which only the browser can read.
  if (!code && !(tokenHash && type)) {
    const complete = new URL("/auth/invite/complete", origin);
    if (membershipId) complete.searchParams.set("membershipId", membershipId);
    if (attempt) complete.searchParams.set("attempt", attempt);
    return NextResponse.redirect(complete);
  }

  // Token-hash verification and legacy email fragments produce generic OTP AMR.
  // A caller-supplied type alone cannot distinguish recovery from a magic link.
  if (!code && type === "recovery") {
    return NextResponse.redirect(new URL("/password/update?link=invalid", origin));
  }
  const { auth } = await createSupabaseServerClient();
  const result = code
    ? await auth.exchangeCodeForSession(code)
    : await auth.verifyOtp({ token_hash: tokenHash!, type: type as "invite" | "magiclink" | "signup" | "email_change" });
  if (result.error || !result.data.session) {
    const retry = type === "recovery" || (!membershipId && !attempt)
      ? "/password/update?link=invalid" : "/login";
    return NextResponse.redirect(new URL(retry, origin));
  }
  if (code && "redirectType" in result.data && result.data.redirectType === "recovery") {
    const binding = await verifyRecoveryBinding(auth, result.data.session.access_token);
    const path = binding ? "/password/update" : "/password/update?link=invalid";
    const response = NextResponse.redirect(new URL(path, origin));
    if (binding) response.cookies.set(recoveryBindingCookie, binding.value, {
      httpOnly: true, secure: new URL(origin).protocol === "https:", sameSite: "lax",
      path: "/password/update", maxAge: recoveryWindowSeconds,
    });
    return response;
  }
  if (type === "recovery") return NextResponse.redirect(new URL("/password/update?link=invalid", origin));
  const destination = resolveAuthEmailCallbackDestination({ type, membershipId, attempt });
  return NextResponse.redirect(new URL(destination, origin));
}
