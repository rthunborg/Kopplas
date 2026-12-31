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
async function readBatches<T extends { id: string }>(ids: string[], load: (batch: string[], range?: { from: number; to: number }) => PromiseLike<{
  data: T[] | null; error: unknown; count: number | null;
}>) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let continuationPages = 0;
  const append = (data: T[]) => {
    for (const row of data) {
      if (!row || typeof row.id !== "string" || !row.id || seen.has(row.id)) throw new Error("Incomplete CRM directory");
      seen.add(row.id);
    }
    rows.push(...data);
  };
  for (let offset = 0; offset < ids.length; offset += 80) {
    const batch = ids.slice(offset, offset + 80);
    const result = await load(batch);
    if (result.error || !Array.isArray(result.data) || typeof result.count !== "number"
      || !Number.isSafeInteger(result.count) || result.count < result.data.length) {
      throw new Error("Incomplete CRM directory");
    }
    const count = result.count;
    let received = result.data.length;
    if (received === 0 && count !== 0) throw new Error("Incomplete CRM directory");
    if (count - received > (200 - continuationPages) * 500) throw new Error("Incomplete CRM directory");
    append(result.data);
    while (received < count) {
      if (continuationPages >= 200) throw new Error("Incomplete CRM directory");
      const to = Math.min(received + 499, count - 1);
      const page = await load(batch, { from: received, to });
      continuationPages += 1;
      if (page.error || !Array.isArray(page.data) || page.count !== count || page.data.length !== to - received + 1) {
        throw new Error("Incomplete CRM directory");
      }
      append(page.data);
      received += page.data.length;
    }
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
    const records = await readBatches(allowed ? [...allowed.keys()] : [...owners.keys()], (ids, range) => {
      const query = client.from("jobs")
        .select("id,customer_id,facility_id,title,status", { count: "exact" })
        .eq("tenant_id", tenantId).is("archived_at", null)
        .in(allowed ? "id" : "facility_id", ids).order("updated_at", { ascending: false }).order("id", { ascending: false });
      return range ? query.range(range.from, range.to) : query;
    });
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
    if (active.error || !active.data || active.count !== active.data.length) return { tenantId, directory: failed };
    const customerIds = new Set(active.data.map(row => row.id));
    const rows = list.rows.filter(row => customerIds.has(row.id) && row.archived_at === null);
    if (rows.length !== customerIds.size) return { tenantId, directory: failed };
    let facilities: DirectoryFacility[];
    try {
      const records = await readBatches([...customerIds], (ids, range) => {
        const query = client.from("facilities")
          .select("id,customer_id,name,address_line1,address_line2,postal_code,city", { count: "exact" })
          .eq("tenant_id", tenantId).is("archived_at", null).in("customer_id", ids).order("name").order("id");
        return range ? query.range(range.from, range.to) : query;
      });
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
