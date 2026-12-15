import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isTenantProvisioningEnabled } from "./tenant-provisioning-enabled";

export const OPERATOR_ACCESS_DENIED = "OPERATOR_ACCESS_DENIED" as const;

export type PlatformOperatorResolution =
  | { readonly ok: true; readonly userId: string }
  | { readonly ok: false; readonly code: typeof OPERATOR_ACCESS_DENIED };

const PAIRING_DOMAIN = "kopplas.provisioning.signer-pairing.v1";
const PAIRING_ACTION = "verify_signer_pairing";
const MAX_CASE_MS = 30 * 60_000;
const MAX_PROOF_MS = 2 * 60_000;

type SignerVerificationCase = {
  caseId: string;
  projectRef: string;
  vercelProjectId: string;
  deploymentId: string;
  gitSha: string;
  environment: "production" | "preview";
  keyId: string;
  caseNotBefore: string;
  caseExpiresAt: string;
};

/** Only this server deployment's sealed configuration can select a case. */
function signerVerificationCase(now: number): SignerVerificationCase | null {
  const raw = process.env.TENANT_PROVISIONING_SIGNER_VERIFICATION_CASE;
  if (!raw || raw.length > 2048 || process.env.NODE_ENV !== "production"
    || process.env.TENANT_PROVISIONING_ENABLED !== "false") return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const configured = value as Record<string, unknown>;
    const keys = ["caseId", "projectRef", "vercelProjectId", "gitSha", "environment", "keyId", "caseNotBefore", "caseExpiresAt"];
    if (Object.keys(configured).length !== keys.length
      || keys.some((key) => typeof configured[key] !== "string")) return null;
    const current = configured as Omit<SignerVerificationCase, "deploymentId">;
    const start = Date.parse(current.caseNotBefore);
    const end = Date.parse(current.caseExpiresAt);
    const deploymentId = process.env.VERCEL_DEPLOYMENT_ID;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(current.caseId)
      || !/^[a-z]{20}$/.test(current.projectRef)
      || !/^prj_[A-Za-z0-9]+$/.test(current.vercelProjectId)
      || !/^[0-9a-f]{40}$/.test(current.gitSha)
      || !/^[A-Za-z0-9_-]{1,64}$/.test(current.keyId)
      || !deploymentId || !/^dpl_[A-Za-z0-9]+$/.test(deploymentId)
      || !["production", "preview"].includes(current.environment)
      || !Number.isFinite(start) || !Number.isFinite(end)
      || new Date(start).toISOString() !== current.caseNotBefore
      || new Date(end).toISOString() !== current.caseExpiresAt
      || end <= start || end - start > MAX_CASE_MS || now < start || now >= end
      || process.env.VERCEL_PROJECT_ID !== current.vercelProjectId
      || process.env.VERCEL_ENV !== current.environment
      || process.env.VERCEL_GIT_COMMIT_SHA !== current.gitSha
      || process.env.NEXT_PUBLIC_SUPABASE_URL !== `https://${current.projectRef}.supabase.co`
      || process.env.TENANT_PROVISIONING_ATTESTATION_KEY_ID !== current.keyId) return null;
    return { ...current, deploymentId };
  } catch {
    return null;
  }
}

/** Proofs stay in server memory. Only the closed result enters private logs. */
async function observeSignerPairing(client: SupabaseClient, actorUserId: string, verification: SignerVerificationCase) {
  const secret = process.env.TENANT_PROVISIONING_ATTESTATION_HMAC_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) return;
  const now = Date.now();
  if (now < Date.parse(verification.caseNotBefore) || now >= Date.parse(verification.caseExpiresAt)) return;
  const proof = {
    domain: PAIRING_DOMAIN,
    action: PAIRING_ACTION,
    actorUserId,
    ...verification,
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(Math.min(now + MAX_PROOF_MS, Date.parse(verification.caseExpiresAt))).toISOString(),
  };
  const fields = [proof.domain, proof.action, proof.actorUserId, proof.caseId,
    proof.projectRef, proof.vercelProjectId, proof.deploymentId, proof.gitSha,
    proof.environment, proof.keyId, proof.caseNotBefore, proof.caseExpiresAt,
    proof.issuedAt, proof.expiresAt];
  const payload = fields.map((field) => `${Buffer.byteLength(field, "utf8")}:${field}`).join("");
  const signature = createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  let result: "MATCH" | "MISMATCH" | "UNAVAILABLE" = "UNAVAILABLE";
  try {
    const { data, error } = await client.rpc("provision_tenant", {
      p_action: PAIRING_ACTION, p_request: { proof, signature },
    });
    if (!error && data && typeof data === "object" && !Array.isArray(data)) {
      const observed = data as Record<string, unknown>;
      const keys = ["matched", ...Object.keys(verification)];
      const bound = Object.keys(observed).length === keys.length
        && Object.entries(verification).every(([key, value]) => observed[key] === value);
      if (bound && typeof observed.matched === "boolean" && Date.now() < Date.parse(verification.caseExpiresAt)) {
        result = observed.matched ? "MATCH" : "MISMATCH";
      }
    }
  } catch {
    // Transport/provider detail is deliberately excluded from the receipt.
  }
  console.info("tenant_provisioning_signer_verification", {
    result, ...verification, observedAt: new Date().toISOString(),
  });
}

/**
 * Revalidates the cookie-bound identity and checks the database allow-list for
 * every platform entry. Metadata and JWT claims are deliberately not authority.
 */
export async function resolvePlatformOperator(options: { client?: SupabaseClient } = {}): Promise<PlatformOperatorResolution> {
  const enabled = isTenantProvisioningEnabled();
  const verification = enabled ? null : signerVerificationCase(Date.now());
  if (!enabled && !verification) return { ok: false, code: OPERATOR_ACCESS_DENIED };
  try {
    const client = options.client ?? await (await import("@/server/db/supabase-server-client")).createSupabaseServerClient();
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return { ok: false, code: OPERATOR_ACCESS_DENIED };

    const { data, error } = await client.rpc("is_platform_operator");
    if (error || data !== true) return { ok: false, code: OPERATOR_ACCESS_DENIED };
    if (!enabled) {
      if (verification) await observeSignerPairing(client, userData.user.id, verification);
      return { ok: false, code: OPERATOR_ACCESS_DENIED };
    }
    return { ok: true, userId: userData.user.id };
  } catch {
    return { ok: false, code: OPERATOR_ACCESS_DENIED };
  }
}
