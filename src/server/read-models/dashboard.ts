import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import { normalizeRoles } from "@/server/authz/roles";
import { resolveSensitiveFieldEntitlement } from "@/server/authz/permission-matrix";
import { eligibleWidgets, type DashboardWidgetId } from "@/scope/widget-registry";
import type { ScopeManifest } from "@/scope/manifest-schema";
import { activeJobsUnavailable, type DashboardActiveJobsResult } from "./dashboard-active-jobs";
import type { QuotePipelineDeps, QuotePipelineResult } from "./quote-pipeline";
import type { PipelineDescriptor } from "./entitlements";

export type DashboardDescriptor = {
  readonly data: Pick<PipelineDescriptor["data"], "period" | "sentCount" | "acceptedCount" | "lostCount" | "hitRate" | "acceptedValueOre">;
  readonly entitlements: PipelineDescriptor["entitlements"];
};
export type DashboardPipelineResult =
  | { readonly ok: true; readonly data: { readonly descriptor: DashboardDescriptor; readonly completedAt: string } }
  | { readonly ok: false; readonly code: "SERVER_ERROR"; readonly message: string };
type WidgetMetadata = { readonly title: string; readonly href: string; readonly span: number };
export type DashboardWidget = WidgetMetadata & (
  | { readonly id: "quote-pipeline"; readonly result: DashboardPipelineResult }
  | { readonly id: "active-jobs"; readonly result: DashboardActiveJobsResult }
);
export interface DashboardDeps extends QuotePipelineDeps {
  readonly resolveContext?: typeof resolveTenantContext;
  /** Server-side synthetic activation seam. The page uses the deployed manifest. */
  readonly manifest?: ScopeManifest;
  readonly readPipeline?: (period?: Parameters<typeof import("./quote-pipeline").readQuotePipelineResult>[0],
    entitlement?: Parameters<typeof import("./quote-pipeline").readQuotePipelineResult>[1],
    deps?: QuotePipelineDeps) => Promise<QuotePipelineResult>;
}
const unavailable = (): DashboardPipelineResult => ({
  ok: false, code: "SERVER_ERROR", message: "Kunde inte läsa offertpipeline",
});

/** Resolve authority for every request/refresh before selecting or invoking any loader. */
export async function readDashboard(
  deps: DashboardDeps = {}, requestedWidget?: DashboardWidgetId,
): Promise<{ readonly widgets: DashboardWidget[] }> {
  let context;
  try { context = await (deps.resolveContext ?? resolveTenantContext)({ client: deps.client }); }
  catch { return { widgets: [] }; }
  if (!context.ok) return { widgets: [] };
  const roles = normalizeRoles(context.data.roles);
  const registrations = eligibleWidgets(roles, deps.manifest)
    .filter(registration => requestedWidget === undefined || registration.id === requestedWidget);
  const widgets = await Promise.all(registrations.map(async (registration): Promise<DashboardWidget | null> => {
    const { title, href, span } = registration;
    if (registration.id === "active-jobs") {
      let result: DashboardActiveJobsResult | null;
      try {
        result = await registration.load({ client: deps.client, resolveContext: async () => context });
      } catch {
        result = activeJobsUnavailable();
      }
      return result === null ? null : { id: registration.id, title, href, span, result };
    }

    let result: DashboardPipelineResult;
    try {
      const read = deps.readPipeline ?? registration.load;
      const pipeline = await read(undefined, { roles }, { client: deps.client, now: deps.now });
      result = browserPipeline(pipeline, roles);
    } catch { result = unavailable(); }
    return { id: registration.id, title, href, span, result };
  }));
  return { widgets: widgets.filter(widget => widget !== null) };
}

/** Allowlist the actual browser DTO; sensitive authority remains server-derived. */
function browserPipeline(result: QuotePipelineResult, roles: readonly string[]): DashboardPipelineResult {
  if (!result.ok) return unavailable();
  const { descriptor, completedAt } = result.data;
  const { data } = descriptor;
  const withheld = resolveSensitiveFieldEntitlement({ roles, module: "quotes", field: "acceptedValueOre" }).withheld;
  const moneyListed = descriptor.entitlements.withheld.includes("acceptedValueOre");
  if (!Number.isFinite(Date.parse(completedAt)) ||
    [data.sentCount, data.acceptedCount, data.lostCount].some(value => !Number.isSafeInteger(value) || value < 0) ||
    (data.hitRate !== null && (!Number.isFinite(data.hitRate) || data.hitRate < 0 || data.hitRate > 1)) ||
    (!withheld && (moneyListed || !Number.isSafeInteger(data.acceptedValueOre))) ||
    (withheld && !moneyListed)) return unavailable();
  const projected: DashboardDescriptor = {
    data: {
      period: { from: data.period.from, to: data.period.to },
      sentCount: data.sentCount, acceptedCount: data.acceptedCount, lostCount: data.lostCount,
      hitRate: data.hitRate,
      ...(!withheld ? { acceptedValueOre: data.acceptedValueOre } : {}),
    },
    entitlements: { withheld: withheld ? ["acceptedValueOre"] : [] },
  };
  return { ok: true, data: { descriptor: projected, completedAt } };
}
