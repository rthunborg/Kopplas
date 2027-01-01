import { resolveTenantContext, type ResolveTenantContextOptions } from "@/server/auth/resolve-tenant-context";
import { canAccessPhaseARoute } from "@/server/authz/phase-a-surface";
import { jobAccess, resolveJobRouteAdmission } from "@/server/authz/job-access";
import { readJobLeadAdmission } from "@/server/read-models/job-members";
import { readMyJobs } from "@/server/read-models/my-jobs";
import { JOB_STATUSES, type JobStatus } from "@/features/jobs/types";
import type { CustomerListReadResult } from "./read";

type Client = NonNullable<ResolveTenantContextOptions["client"]>;
export type DirectoryFacility = {
  id: string;
  customerId: string;
  name: string;
  address: string;
};
export type DirectoryJob = {
  id: string;
  customerId: string;
  facilityId: string;
  title: string | null;
  status: JobStatus;
};
export type DirectoryJobs =
  | { state: "ready"; rows: DirectoryJob[] }
  | { state: "denied" | "failed" };
export type CustomerDirectory = CustomerListReadResult & {
  facilities: DirectoryFacility[] | null;
  jobs: DirectoryJobs;
};

const failed: CustomerDirectory = {
  rows: [], facilities: null, jobs: { state: "failed" },
  error: "Ett tillfälligt fel inträffade. Försök igen om en stund.",
};

// Keep PostgREST ID filters bounded without issuing a separate query per row.
async function readBatches<T>(ids: string[], load: (batch: string[]) => PromiseLike<{
  data: T[] | null; error: unknown; count: number | null;
}>) {
  const rows: T[] = [];
  for (let offset = 0; offset < ids.length; offset += 80) {
    const result = await load(ids.slice(offset, offset + 80));
    if (result.error || !result.data || result.count !== result.data.length) {
      throw new Error("Incomplete CRM directory");
    }
    rows.push(...result.data);
  }
  return rows;
}

async function readDirectoryJobs(
  client: Client, tenantId: string, roles: readonly string[], facilities: DirectoryFacility[],
): Promise<DirectoryJobs> {
  try {
    const access = jobAccess(roles);
    if (!access.viewAll && !access.viewAssigned) {
      const admission = resolveJobRouteAdmission(roles, await readJobLeadAdmission(tenantId, client));
      if (admission !== "allowed") return { state: admission === "denied" ? "denied" : "failed" };
    }
    if (!facilities.length) return { state: "ready", rows: [] };
    const owners = new Map(facilities.map(f => [f.id, f.customerId]));
    // Same personal scope as /jobs. The public job-list DTO omits facility IDs,
    // so intersect its IDs with a fresh, narrow RLS read of the actual relation.
    // Keep readMyJobs' membership resolution and personal RPC. A capped SETOF
    // response cannot prove that a facility has zero jobs.
    const countedClient = {
      auth: client.auth,
      from: client.from.bind(client),
      async rpc(name: string, args?: Record<string, unknown>) {
        const { data, error, count } = await client.rpc(name, args, { count: "exact" });
        if (error || !Array.isArray(data) || count !== data.length) throw new Error("Incomplete personal jobs");
        return { data, error: null };
      },
    };
    const personal = access.viewAll ? null : await readMyJobs(countedClient);
    if (personal?.error) return { state: "failed" };
    const allowed = personal && new Map(personal.rows.map(job => [job.id, job.customerId]));
    const records = await readBatches(allowed ? [...allowed.keys()] : [...owners.keys()], ids =>
      client.from("jobs")
        .select("id,customer_id,facility_id,title,status", { count: "exact" })
        .eq("tenant_id", tenantId).is("archived_at", null)
        .in(allowed ? "id" : "facility_id", ids).order("updated_at", { ascending: false }));
    const rows: DirectoryJob[] = [];
    for (const job of records) {
      if (!job.facility_id || !job.customer_id || owners.get(job.facility_id) !== job.customer_id) continue;
      if (allowed && allowed.get(job.id) !== job.customer_id) continue;
      if (!JOB_STATUSES.includes(job.status)) return { state: "failed" };
      rows.push({ id: job.id, customerId: job.customer_id, facilityId: job.facility_id,
        title: job.title, status: job.status });
    }
    return { state: "ready", rows };
  } catch {
    return { state: "failed" };
  }
}

/** Server only. Keep the existing fault-controlled list query intact and intersect
 * its results with the request's active company before returning any client props. */
export async function readCustomerWorkspace(
  readList: () => Promise<CustomerListReadResult>, injectedClient?: Client,
): Promise<{ tenantId: string | null; directory: CustomerDirectory }> {
  try {
    const client = injectedClient ?? await (await import("@/server/db/supabase-server-client")).createSupabaseServerClient();
    const context = await resolveTenantContext({ client });
    if (!context.ok || !canAccessPhaseARoute(context.data.roles, "/customers")) {
      return { tenantId: null, directory: failed };
    }
    const { tenantId, roles } = context.data;
    const list = await readList();
    if (list.error) return { tenantId, directory: failed };
    const active = await client.from("customers").select("id", { count: "exact" })
      .eq("tenant_id", tenantId).is("archived_at", null);
    const maxActiveCustomers = 100_000;
    const activeIds = (records: readonly unknown[]): Set<string> | null => {
      const ids = new Set<string>();
      for (const record of records) {
        if (typeof record !== "object" || record === null || !("id" in record)
          || typeof record.id !== "string" || record.id.trim().length === 0 || ids.has(record.id)) return null;
        ids.add(record.id);
      }
      return ids;
    };
    if (active.error || !Array.isArray(active.data) || typeof active.count !== "number"
      || !Number.isSafeInteger(active.count) || active.count < 0 || active.count > maxActiveCustomers
      || active.data.length > active.count) return { tenantId, directory: failed };
    const activeCount = active.count;
    const initialIds = activeIds(active.data);
    if (!initialIds) return { tenantId, directory: failed };
    let customerIds = initialIds;
    if (active.data.length !== activeCount) {
      if (active.data.length === 0) return { tenantId, directory: failed };
      // Discard the capped prefix; only a complete, stable ID read may admit rows.
      customerIds = new Set<string>();
      let previousId: string | null = null;
      for (let from = 0; from < activeCount; from += 500) {
        const page = await client.from("customers").select("id", { count: "exact" })
          .eq("tenant_id", tenantId).is("archived_at", null)
          .order("id", { ascending: true }).range(from, from + 499);
        if (page.error || !Array.isArray(page.data) || page.count !== activeCount
          || page.data.length !== Math.min(500, activeCount - from)) return { tenantId, directory: failed };
        const pageIds = activeIds(page.data);
        if (!pageIds) return { tenantId, directory: failed };
        for (const id of pageIds) {
          if (customerIds.has(id) || (previousId !== null && id <= previousId)) return { tenantId, directory: failed };
          customerIds.add(id);
          previousId = id;
        }
      }
      if (customerIds.size !== activeCount || [...initialIds].some(id => !customerIds.has(id))) {
        return { tenantId, directory: failed };
      }
    }
    const rows = list.rows.filter(row => customerIds.has(row.id) && row.archived_at === null);
    if (new Set(rows.map(row => row.id)).size !== rows.length) return { tenantId, directory: failed };
    if (rows.length !== customerIds.size) return { tenantId, directory: failed };
    let facilities: DirectoryFacility[];
    try {
      const records = await readBatches([...customerIds], ids =>
        client.from("facilities")
          .select("id,customer_id,name,address_line1,address_line2,postal_code,city", { count: "exact" })
          .eq("tenant_id", tenantId).is("archived_at", null).in("customer_id", ids).order("name"));
      facilities = records.filter(f => customerIds.has(f.customer_id)).map(f => ({
        id: f.id, customerId: f.customer_id, name: f.name,
        address: [f.address_line1, f.address_line2, [f.postal_code, f.city].filter(Boolean).join(" ")]
          .filter(Boolean).join(", "),
      }));
    } catch {
      return { tenantId, directory: { ...failed, rows, error: null } };
    }
    const jobs = await readDirectoryJobs(client, tenantId, roles ?? [context.data.role], facilities);
    return { tenantId, directory: { rows, error: null, facilities, jobs } };
  } catch {
    return { tenantId: null, directory: failed };
  }
}
