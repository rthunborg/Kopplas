import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    // Private comparison builds only. Never merge or promote.
    const e = process.env;
    if (e.VERCEL !== "1" || e.VERCEL_ENV !== "preview" || e.VERCEL_TARGET_ENV !== "preview" ||
        e.VERCEL_PROJECT_ID !== "prj_QYRxEeUBlCStlPL0YZd72y8245rg" ||
        e.VERCEL_GIT_REPO_OWNER !== "rthunborg" || e.VERCEL_GIT_REPO_SLUG !== "Kopplas" ||
        e.VERCEL_GIT_REPO_ID !== "1269069679" ||
        !/^codex\/compare-(crm|kalkyl)-[0-9]{8}$/.test(e.VERCEL_GIT_COMMIT_REF ?? "") ||
        !/^[a-f0-9]{40}$/.test(e.VERCEL_GIT_COMMIT_SHA ?? "") ||
        !/^dpl_[a-zA-Z0-9]{12,64}$/.test(e.VERCEL_DEPLOYMENT_ID ?? "") ||
        e.NEXT_PUBLIC_SUPABASE_URL !== "https://wmqmzznmwpheswjjozhq.supabase.co") {
      throw new Error("Comparison build refused");
    }
    return [{
      source: "/login",
      headers: [
        { key: "X-Kopplas-Compare-Build", value: "v1." + e.VERCEL_DEPLOYMENT_ID + "." + e.VERCEL_GIT_COMMIT_SHA },
        { key: "Cache-Control", value: "private, no-store" },
        { key: "CDN-Cache-Control", value: "no-store" },
        { key: "Vercel-CDN-Cache-Control", value: "no-store" },
      ],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
  // HSTS remains Vercel-owned. CSP needs a separately verified nonce policy
  // for Next hydration; see ADR-B010 for the owned exception.
};

export default nextConfig;
