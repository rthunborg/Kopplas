import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import { resolveCapability } from "@/server/authz/permission-matrix";
import type { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { parseUtcInstant, validateLocalDate } from "@/features/scheduling/time-zone";
import type { JobStatus } from "@/features/jobs/types";

const ACTIVE_STATUSES = ["created", "in_progress"] as const satisfies readonly JobStatus[];
const DISPLAY_LIMIT = 5;
const READ_LIMIT = DISPLAY_LIMIT + 1;
const JOB_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export interface DashboardActiveJob {
  readonly id: string;
  readonly title: string | null;
  readonly status: (typeof ACTIVE_STATUSES)[number];
  readonly plannedStartDate: string | null;
  readonly plannedEndDate: string | null;
  readonly updatedAt: string;
}

export type DashboardActiveJobsResult =
  | { readonly ok: true; readonly data: { readonly rows: readonly DashboardActiveJob[]; readonly hasMore: boolean } }
  | { readonly ok: false; readonly code: "SERVER_ERROR"; readonly message: string };

export const activeJobsUnavailable = (): DashboardActiveJobsResult => ({
  ok: false, code: "SERVER_ERROR", message: "Kunde inte läsa aktiva jobb",
});

interface ActiveJobsDeps {
  readonly client?: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  readonly resolveContext?: typeof resolveTenantContext;
}

type ActiveJobsResponse = { readonly data: unknown; readonly error: unknown };
type ActiveJobsQuery = {
  eq(column: string, value: string): ActiveJobsQuery;
  is(column: string, value: null): ActiveJobsQuery;
  in(column: string, values: readonly string[]): ActiveJobsQuery;
  order(column: string, options: { ascending: boolean }): ActiveJobsQuery;
  limit(count: number): PromiseLike<ActiveJobsResponse>;
};

type ActiveJobsClient = {
  from(table: "jobs"): { select(columns: string): ActiveJobsQuery };
};

/** Null means no authority. A failure from the authorized jobs read is card-local. */
export async function readDashboardActiveJobs(deps: ActiveJobsDeps = {}): Promise<DashboardActiveJobsResult | null> {
  const context = await (deps.resolveContext ?? resolveTenantContext)({ client: deps.client });
  if (!context.ok) return null;
  const { roles, tenantId } = context.data;
  if (!resolveCapability({ roles, module: "dashboard", capability: "Dashboard.View" }).granted ||
      !resolveCapability({ roles, module: "jobs", capability: "Jobs.ViewAll" }).granted) return null;

  try {
    const client = deps.client ?? await (await import("@/server/db/supabase-server-client")).createSupabaseServerClient();
    const { data, error } = await (client as unknown as ActiveJobsClient)
      .from("jobs")
      .select("id,title,status,planned_start_date,planned_end_date,updated_at")
      .eq("tenant_id", tenantId)
      .is("archived_at", null)
      .in("status", ACTIVE_STATUSES)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(READ_LIMIT);
    return error ? activeJobsUnavailable() : projectActiveJobs(data);
  } catch {
    return activeJobsUnavailable();
  }
}

function plannedDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string") throw new Error("Invalid planned date");
  validateLocalDate(value);
  return value;
}

function projectActiveJobs(data: unknown): DashboardActiveJobsResult {
  if (!Array.isArray(data) || data.length > READ_LIMIT) return activeJobsUnavailable();

  const rows: DashboardActiveJob[] = [];
  const seen = new Set<string>();
  let previous: { id: string; updatedAt: bigint } | undefined;
  for (const value of data) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return activeJobsUnavailable();
    const { id, title, status, planned_start_date, planned_end_date, updated_at } = value as Record<string, unknown>;
    if (typeof id !== "string" || !JOB_ID.test(id) || seen.has(id) ||
        (typeof title !== "string" && title !== null) ||
        (status !== "created" && status !== "in_progress") ||
        typeof updated_at !== "string") return activeJobsUnavailable();

    // Postgres timestamps retain microseconds. Millisecond-only comparison can misorder live rows.
    const updatedAt = parseUtcInstant(updated_at);
    if (previous && (updatedAt > previous.updatedAt ||
        (updatedAt === previous.updatedAt && id <= previous.id))) return activeJobsUnavailable();
    seen.add(id);
    previous = { id, updatedAt };
    rows.push({ id, title, status, updatedAt: updated_at,
      plannedStartDate: plannedDate(planned_start_date), plannedEndDate: plannedDate(planned_end_date) });
  }
  return { ok: true, data: { rows: rows.slice(0, DISPLAY_LIMIT), hasMore: rows.length === READ_LIMIT } };
}
