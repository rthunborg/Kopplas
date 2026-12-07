import { createHash, randomBytes } from "node:crypto";

export const adminRecoveryParameter = "intent";
export const adminRecoveryTokenParameter = "token_hash";
export const adminRecoveryHandoffCookie = "kopplas-admin-recovery-handoff";
export const adminRecoveryBindingCookie = "kopplas-admin-recovery-binding";
export const adminRecoveryFormCookie = "kopplas-admin-recovery-form";
export const adminRecoveryHandoffPath = "/auth/admin-recovery";
export const adminRecoveryUpdatePath = "/password/admin-recovery";

const secretPattern = /^[0-9a-f]{64}$/;
const nativeRecoveryTokenPattern = /^[0-9a-f]{56}$/;
const handoffTagPattern = /^[0-9a-f]{32}$/;

export const newRecoverySecret = () => randomBytes(32).toString("hex");
export const isRecoverySecret = (value: unknown): value is string =>
  typeof value === "string" && secretPattern.test(value);
export const isNativeRecoveryToken = (value: unknown): value is string =>
  typeof value === "string" && nativeRecoveryTokenPattern.test(value);
export const isHandoffTag = (value: unknown): value is string =>
  typeof value === "string" && handoffTagPattern.test(value);
export const recoverySecretDigest = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex");
export const recoveryHandoffTag = (handoff: string) => recoverySecretDigest(handoff).slice(0, 32);

export function readRecoveryHandoff(handoff: string | undefined, tag: unknown) {
  if (!handoff || !isHandoffTag(tag) || recoveryHandoffTag(handoff) !== tag) return null;
  const [intent, nativeToken, ...extra] = handoff.split(".");
  if (extra.length || !isRecoverySecret(intent) || !isNativeRecoveryToken(nativeToken)) return null;
  return { intent, nativeToken };
}

type RecoveryRpc = { rpc: (procedure: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

export async function adminRecoveryTransition(
  client: RecoveryRpc,
  action: "read" | "begin" | "retry" | "claim",
  secret: string,
  options?: { formDigest?: string; saveSecret?: string; confirmationDigest?: string },
) {
  if (!isRecoverySecret(secret)) return null;
  const result = await client.rpc("admin_password_recovery_transition", {
    p_action: action,
    p_secret: secret,
    p_form_digest: options?.formDigest ?? null,
    p_save_secret: options?.saveSecret ?? null,
    p_confirmation_digest: options?.confirmationDigest ?? null,
  });
  if (result.error) throw new Error("Admin recovery transition unavailable");
  if (typeof result.data !== "string") return null;
  const expiresAt = Date.parse(result.data);
  return Number.isFinite(expiresAt) ? expiresAt : null;
}

/** Providers are contacted only after the accepted one-time confirmation is reserved. */
export async function exchangeAdminRecovery<T>(steps: {
  reserve: () => Promise<"pending" | "reserved" | "invalid">;
  exchange: () => Promise<T | null>;
  claim: (session: T) => Promise<boolean>;
  release: () => Promise<unknown>;
  install: (session: T) => Promise<boolean>;
}): Promise<"pending" | "ready" | "invalid"> {
  try {
    const state = await steps.reserve();
    if (state !== "reserved") return state;
    const session = await steps.exchange();
    if (!session || !await steps.claim(session)) {
      await steps.release();
      return "invalid";
    }
    if (!await steps.install(session)) return "invalid";
    return "ready";
  } catch {
    // Unknown provider or storage outcomes do not release an in-flight claim.
    return "invalid";
  }
}
