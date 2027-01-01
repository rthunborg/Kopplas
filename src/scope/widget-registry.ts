import { SCOPE_MANIFEST } from "./manifest";
import { validateManifestCoherence, type ScopeManifest } from "./manifest-schema";
import { PERMISSION_MATRIX, resolveCapability } from "@/server/authz/permission-matrix";
import type { QuotePipelineDeps, QuotePipelineResult } from "@/server/read-models/quote-pipeline";
import type { EntitlementInput } from "@/server/read-models/entitlements";
import type { PipelinePeriod } from "@/server/read-models/quote-pipeline-aggregate";
import type { DashboardWidget } from "@/server/read-models/dashboard";

const QUOTE_PIPELINE = {
  id: "quote-pipeline", moduleId: "quotes", requiredCapability: "Quotes.View",
  title: "Offertpipeline", href: "/quotes", span: 12, order: 0,
  load: async (period?: PipelinePeriod, entitlements?: EntitlementInput, deps?: QuotePipelineDeps): Promise<QuotePipelineResult> =>
    (await import("@/server/read-models/quote-pipeline")).readQuotePipelineResult(period, entitlements, deps),
  component: async (widget: DashboardWidget) => {
    if (widget.id !== "quote-pipeline") return null;
    const { createElement } = await import("react");
    const { DashboardRetry } = await import("@/components/dashboard/DashboardRetry");
    return createElement(DashboardRetry, { result: widget.result });
  },
} as const;

const ACTIVE_JOBS = {
  id: "active-jobs", moduleId: "jobs", requiredCapability: "Jobs.ViewAll",
  title: "Aktiva jobb", href: "/jobs", span: 12, order: 1,
  load: async (deps?: Parameters<typeof import("@/server/read-models/dashboard-active-jobs").readDashboardActiveJobs>[0]) =>
    (await import("@/server/read-models/dashboard-active-jobs")).readDashboardActiveJobs(deps),
  component: async (widget: DashboardWidget) => {
    if (widget.id !== "active-jobs") return null;
    const { createElement } = await import("react");
    const { ActiveJobsRetry } = await import("@/components/dashboard/ActiveJobsWidget");
    return createElement(ActiveJobsRetry, { result: widget.result });
  },
} as const;

function widgetRegistry(manifest: ScopeManifest) {
  // Slice A's manifest entry is serialized by the Coordinator. Enroll this exact builtin only there.
  const declaresActiveJobs = manifest.modules.some(module => module.id === ACTIVE_JOBS.moduleId &&
    module.status === "active" && module.widgets.includes(ACTIVE_JOBS.id));
  return declaresActiveJobs ? [QUOTE_PIPELINE, ACTIVE_JOBS] : [QUOTE_PIPELINE];
}

/** Actual loader/presentation registrations for the deployed manifest. */
export const WIDGET_REGISTRY = widgetRegistry(SCOPE_MANIFEST);
export type DashboardWidgetId = (typeof WIDGET_REGISTRY)[number]["id"];

/** Active manifest × actual registration × current capability intersection, fail closed. */
export function eligibleWidgets(roles: readonly unknown[], manifest: ScopeManifest = SCOPE_MANIFEST) {
  if (!resolveCapability({ roles, module: "dashboard", capability: "Dashboard.View" }).granted) return [];
  const registry = manifest === SCOPE_MANIFEST ? WIDGET_REGISTRY : widgetRegistry(manifest);
  const violations = validateManifestCoherence(manifest, {
    permissionMatrix: PERMISSION_MATRIX, widgetRegistry: registry,
  });
  if (violations.length > 0) return [];
  const active = manifest.modules.filter(module => module.status === "active");
  return registry.filter(widget =>
    active.some(module => module.id === widget.moduleId && module.widgets.includes(widget.id)) &&
    resolveCapability({ roles, module: widget.moduleId, capability: widget.requiredCapability }).granted,
  ).sort((a, b) => a.order - b.order);
}
