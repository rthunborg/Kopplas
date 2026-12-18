import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { getSupabasePublicEnv } from "@/server/db/supabase-env";

// Comparison builds only. This is a freshness marker, never authorization.
export const dynamic = "force-dynamic";

export default async function LoginLayout({ children }: { children: ReactNode }) {
  const h = await headers();
  const e = process.env;
  const nonce = h.get("x-kopplas-compare-challenge");
  if (e.VERCEL !== "1" || e.VERCEL_ENV !== "preview" || e.VERCEL_TARGET_ENV !== "preview" ||
      e.VERCEL_PROJECT_ID !== "prj_QYRxEeUBlCStlPL0YZd72y8245rg" ||
      !/^codex\/compare-(crm|kalkyl)-[0-9]{8}$/.test(e.VERCEL_GIT_COMMIT_REF ?? "") ||
      !/^dpl_[a-zA-Z0-9]{12,64}$/.test(e.VERCEL_DEPLOYMENT_ID ?? "") ||
      !/^[a-f0-9]{40}$/.test(e.VERCEL_GIT_COMMIT_SHA ?? "") ||
      !/^[a-z0-9-]+\.vercel\.app$/.test(e.VERCEL_URL ?? "") ||
      h.get("host") !== e.VERCEL_URL ||
      (h.has("origin") && h.get("origin") !== "https://" + e.VERCEL_URL) ||
      h.has("cookie") || h.has("authorization") || h.has("next-action") || h.has("rsc") ||
      !nonce || !/^[a-f0-9]{64}$/.test(nonce)) return children;
  try {
    // Both pinned parents throw before returning any other destination.
    getSupabasePublicEnv();
    const proof = createHash("sha256").update([
      "kopplas-resolver-v1", e.VERCEL_DEPLOYMENT_ID, e.VERCEL_GIT_COMMIT_SHA,
      e.VERCEL_URL, "/login", nonce, "true",
    ].join("\n")).digest("hex");
    return <><meta name="kopplas-resolver-v1" content={proof} />{children}</>;
  } catch {
    return children;
  }
}
