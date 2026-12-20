import { resolveTenantContext, type ResolveTenantContextOptions } from "@/server/auth/resolve-tenant-context";
import type { TenantRole } from "@/server/authz/roles";
import { jobAccess, resolveJobRouteAdmission } from "@/server/authz/job-access";
import { canAccessPhaseARoute } from "@/server/authz/phase-a-surface";
import { readJobLeadAdmission } from "@/server/read-models/job-members";
import type { JobDetail } from "./types";

export type JobSourceLinks = {
  readonly calculationId: string | null;
  readonly calculationHref: string | null;
  readonly quoteHref: string | null;
  readonly unavailable: boolean;
};

const empty: JobSourceLinks = { calculationId: null, calculationHref: null, quoteHref: null, unavailable: false };
const failed: JobSourceLinks = { ...empty, unavailable: true };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Server-only, after workspace admission. An accepted version is the only
 * source of a calculation link. Never infer one from a customer or latest quote. */
export async function readJobSourceLinks(
  detail: Pick<JobDetail, "id" | "quoteAcceptanceId" | "quoteVersionId" | "quoteId" | "entitlement">,
  injectedClient?: ResolveTenantContextOptions["client"],
): Promise<JobSourceLinks> {
  const { id, quoteAcceptanceId, quoteVersionId, quoteId } = detail;
  if (quoteAcceptanceId === null && quoteVersionId === null) return empty;
  if (!quoteAcceptanceId || !quoteVersionId || ![id, quoteAcceptanceId, quoteVersionId].every(value => uuid.test(value))) return failed;
  if (quoteId === null) return empty; // The job projection can withhold the quote.
  if (!uuid.test(quoteId)) return failed;

  let quoteHref: string | null = null;
  try {
    const client = injectedClient ?? await (await import("@/server/db/supabase-server-client")).createSupabaseServerClient();
    const context = await resolveTenantContext({ client });
    if (!context.ok) return context.code === "SERVER_ERROR" ? failed : empty;
    const { roles, tenantId } = context.data;
    if (!canAccessPhaseARoute(roles, "/quotes")) return empty;
    const access = jobAccess(roles);
    if (!access.viewAll && !access.viewAssigned) {
      const admission = resolveJobRouteAdmission(roles, await readJobLeadAdmission(tenantId, client));
      if (admission !== "allowed") return admission === "unavailable" ? failed : empty;
    }

    // Recheck the selected job under current RLS, including the immutable
    // acceptance/version pair. A general lead admission never admits a row.
    const job = await client.from("jobs").select("id")
      .eq("tenant_id", tenantId).eq("id", id).eq("quote_acceptance_id", quoteAcceptanceId)
      .eq("quote_version_id", quoteVersionId).is("archived_at", null).maybeSingle();
    if (job.error) return failed;
    if (!job.data) return empty;
    if (job.data.id !== id) return failed;

    // Calculations.View protects inline costs and margins. Sales-only readers
    // retain their quote access without even projecting the calculation ID.
    const canReadCalculation = detail.entitlement?.protectedMoney === true && canAccessPhaseARoute(roles, "/calculations");
    const [quote, version] = await Promise.all([
      client.from("quotes").select("id").eq("tenant_id", tenantId).eq("id", quoteId).is("archived_at", null).maybeSingle(),
      canReadCalculation
        ? client.from("quote_versions").select("id, calculation_id")
          .eq("tenant_id", tenantId).eq("id", quoteVersionId).eq("quote_id", quoteId).is("archived_at", null).maybeSingle()
        : client.from("quote_versions").select("id")
          .eq("tenant_id", tenantId).eq("id", quoteVersionId).eq("quote_id", quoteId).is("archived_at", null).maybeSingle(),
    ]);
    if (quote.error || version.error) return failed;
    if (!quote.data || !version.data) return empty;
    if (quote.data.id !== quoteId || version.data.id !== quoteVersionId) return failed;
    quoteHref = `/quotes/${quoteId}/versions/${quoteVersionId}`;
    if (!canReadCalculation) return { ...empty, quoteHref };

    const calculationId = "calculation_id" in version.data ? version.data.calculation_id : undefined;
    if (calculationId === null) return { ...empty, quoteHref };
    if (typeof calculationId !== "string" || !uuid.test(calculationId)) return { ...failed, quoteHref };
    const calculation = await client.from("calculations").select("id")
      .eq("tenant_id", tenantId).eq("id", calculationId).is("archived_at", null).maybeSingle();
    if (calculation.error) return { ...failed, quoteHref };
    if (!calculation.data) return { ...empty, quoteHref };
    if (calculation.data.id !== calculationId) return { ...failed, quoteHref };
    return { calculationId, calculationHref: `/calculations/${calculationId}`, quoteHref, unavailable: false };
  } catch {
    // A calculation read failure does not invalidate an already verified quote.
    return { ...failed, quoteHref };
  }
}

/** Only offer the independent directory when both the route and job permit it.
 * A withheld or failed lookup must not be described as a missing record. */
export function jobCalculationHelp(
  detail: Pick<JobDetail, "quoteAcceptanceId" | "quoteVersionId" | "quoteId" | "entitlement">,
  sources: JobSourceLinks,
  roles: readonly TenantRole[],
): "standalone" | "quote" | null {
  if (sources.unavailable || sources.calculationId || sources.calculationHref
    || detail.entitlement?.protectedMoney !== true || !canAccessPhaseARoute(roles, "/calculations")) return null;
  if (detail.quoteAcceptanceId === null && detail.quoteVersionId === null && detail.quoteId === null) return "standalone";
  return sources.quoteHref ? "quote" : null;
}
