import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import { readResourcePages, resourceReadError, type ResourceReadResult } from "./resource-pages";
export type { ResourceProfileRead, ResourceReadResult } from "./resource-pages";

/** Reads only RLS-visible tenant data; membership id is never treated as tenant authority. */
export async function readResourceForMembership(membershipId: string): Promise<ResourceReadResult> {
  try {
    const client = await createSupabaseServerClient();
    const context = await resolveTenantContext({ client });
    if (!context.ok) return resourceReadError();
    return await readResourcePages({
      readProfile: (tenantId, targetMembershipId) => client.from("person_profiles")
        .select("id, tenant_id, membership_id, default_work_role_id, employment_percentage")
        .eq("tenant_id", tenantId).eq("membership_id", targetMembershipId).maybeSingle(),
      readProfileHours: (tenantId, profileId, from, to) => client.from("person_work_hours")
        .select("id, tenant_id, person_profile_id, weekday, starts_at, ends_at, entry_kind, local_date, exception_kind", { count: "exact" })
        .eq("tenant_id", tenantId).eq("person_profile_id", profileId)
        .order("id", { ascending: true }).range(from, to),
      readTemplateHours: (tenantId, from, to) => client.from("person_work_hours")
        .select("id, tenant_id, person_profile_id, weekday, starts_at, ends_at, entry_kind, local_date, exception_kind", { count: "exact" })
        .eq("tenant_id", tenantId).is("person_profile_id", null)
        .order("id", { ascending: true }).range(from, to),
      readWorkRoles: (tenantId, from, to) => client.from("work_roles")
        .select("id, tenant_id, display_name, is_active", { count: "exact" })
        .eq("tenant_id", tenantId).eq("is_active", true)
        .order("display_name", { ascending: true }).order("id", { ascending: true }).range(from, to),
      readCalendarDays: (tenantId, from, to) => client.from("tenant_calendar_days")
        .select("id, tenant_id, local_date, variant, reduction_percent", { count: "exact" })
        .eq("tenant_id", tenantId).order("local_date", { ascending: true })
        .order("id", { ascending: true }).range(from, to),
    }, context.data.tenantId, membershipId);
  } catch { return resourceReadError(); }
}
