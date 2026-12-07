import { clearAuthCookiesAtScopes } from "@supabase/ssr";
import { cookies } from "next/headers";
import {
  adminRecoveryBindingCookie, adminRecoveryFormCookie, adminRecoveryUpdatePath,
  isHandoffTag, isRecoverySecret, recoveryHandoffTag,
} from "./admin-recovery-intent";
import { recoveryWindowSeconds } from "./password-recovery";
import { scopedServerAuthCookies, type ServerAuthCookieScope } from "../db/supabase-cookie-scope";

export function adminRecoverySession(flow: unknown) {
  if (!isHandoffTag(flow)) return null;
  const secure = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").protocol === "https:";
  const scope: ServerAuthCookieScope = {
    name: "kopplas-admin-recovery-session-" + flow,
    path: adminRecoveryUpdatePath,
    maxAge: recoveryWindowSeconds,
    secure,
    httpOnly: true,
    sameSite: "lax",
  };
  return {
    flow,
    scope,
    bindingCookie: adminRecoveryBindingCookie + "-" + flow,
    formCookie: adminRecoveryFormCookie + "-" + flow,
  };
}

type AdminRecoverySession = NonNullable<ReturnType<typeof adminRecoverySession>>;

export async function readAdminRecoverySession(flow: unknown) {
  const session = adminRecoverySession(flow);
  if (!session) return null;
  const store = await cookies();
  const value = store.get(session.bindingCookie)?.value;
  const formSecret = store.get(session.formCookie)?.value;
  if (!value || !isRecoverySecret(formSecret) || recoveryHandoffTag(formSecret) !== session.flow) return null;
  return { ...session, value, formSecret };
}

export async function clearAdminRecoverySession(session: AdminRecoverySession) {
  const store = await cookies();
  const { name: storageKey, ...options } = session.scope;
  const scoped = scopedServerAuthCookies(store, session.scope);
  // Expire only this continuation's local cookies. No provider logout.
  await clearAuthCookiesAtScopes({ ...scoped, storageKey, scopes: [options] });
  store.set(session.bindingCookie, "", { ...options, maxAge: 0 });
  store.set(session.formCookie, "", { ...options, maxAge: 0 });
}
