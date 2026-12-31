import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import { evaluateOnboardingChecklist, type OnboardingChecklistFacts } from "@/features/onboarding/checklist-state";
import { readAdditionalRoleBearingMember } from "./onboarding-memberships";

export type OnboardingChecklistReadResult =
  | { readonly visible: false }
  | {
      readonly visible: true;
      readonly dismissedAt: string | null;
      readonly checklist: ReturnType<typeof evaluateOnboardingChecklist>;
    };

const emptyFacts: OnboardingChecklistFacts = {
  companyName: null, companyOrganizationNumber: null, tenantOrganizationNumber: null,
  vatDisplay: null, vatRateBasisPoints: null, termsText: null, termsApprovedAt: null,
  activeWorkRoles: 0, additionalRoleBearingMembers: 0,
};

/** Reads only the current RLS-scoped tenant; failures intentionally produce no checklist. */
export async function readOnboardingChecklist(): Promise<OnboardingChecklistReadResult> {
  try {
    const client = await createSupabaseServerClient();
    const context = await resolveTenantContext({ client });
    if (!context.ok || context.data.role !== "tenant_admin") return { visible: false };
    const tenant = await client.from("tenants").select("provisioning_state, normalized_organization_number").eq("id", context.data.tenantId).maybeSingle();
    if (tenant.error || !tenant.data || tenant.data.provisioning_state !== "ready") return { visible: false };
    const currentMembership = await client.from("tenant_memberships")
      .select("id, onboarding_checklist_dismissed_at")
      .eq("tenant_id", context.data.tenantId).eq("user_id", context.data.userId).eq("role", "tenant_admin").eq("status", "active").maybeSingle();
    if (currentMembership.error || !currentMembership.data || typeof currentMembership.data.id !== "string") return { visible: false };
    const membership = currentMembership.data;
    const [company, terms, roles, additionalMember] = await Promise.all([
      client.from("company_settings").select("company_name, org_nr, default_vat_display, vat_rate_bp").eq("tenant_id", context.data.tenantId).maybeSingle(),
      client.from("quote_terms").select("terms_text, approved_at").eq("tenant_id", context.data.tenantId).maybeSingle(),
      client.from("work_roles").select("id").eq("tenant_id", context.data.tenantId).eq("is_active", true),
      readAdditionalRoleBearingMember({
        readMembershipPage: (tenantId, from, to) => client.from("tenant_memberships")
          .select("id, tenant_id, status, invitation_expires_at", { count: "exact" })
          .eq("tenant_id", tenantId).in("status", ["active", "invited"])
          .order("id", { ascending: true }).range(from, to),
        readRoleBatch: (tenantId, ids) => client.from("membership_roles")
          .select("tenant_id, membership_id", { count: "exact" })
          .eq("tenant_id", tenantId).in("membership_id", [...ids]),
      }, context.data.tenantId, membership.id),
    ]);
    if (company.error || terms.error || roles.error || !additionalMember.ok) return { visible: false };
    const facts: OnboardingChecklistFacts = {
      ...emptyFacts,
      companyName: company.data?.company_name ?? null,
      companyOrganizationNumber: company.data?.org_nr ?? null,
      tenantOrganizationNumber: tenant.data.normalized_organization_number ?? null,
      vatDisplay: company.data?.default_vat_display ?? null,
      vatRateBasisPoints: company.data?.vat_rate_bp ?? null,
      termsText: terms.data?.terms_text ?? null,
      termsApprovedAt: terms.data?.approved_at ?? null,
      activeWorkRoles: (roles.data ?? []).length,
      additionalRoleBearingMembers: additionalMember.exists ? 1 : 0,
    };
    return { visible: true, dismissedAt: membership.onboarding_checklist_dismissed_at ?? null, checklist: evaluateOnboardingChecklist(facts) };
  } catch { return { visible: false }; }
}
