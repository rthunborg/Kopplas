import { cleanupOwnedTimeReports, seedCheckedReport } from "../../support/time-reports-atdd";
import { seedBookingReadRows } from "../../support/bookings-atdd";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildEffectivePermissions } from "@/server/authz/role-catalogue";
import { roleCatalogueForAdminUsers, type AdminUserRow } from "@/features/admin-users/read";
import { TENANT_ROLES, type TenantRole } from "@/server/authz/roles";
import { activeRoleHarnessObligations, buildRoleHarnessCases, isScopedJobHarnessCommand, runCommandHarnessProbe, tableRlsProjectionAdapter } from "../../support/authz/role-harness";
import type { TenantTableName } from "./tenant-table-inventory";
import { assertRecoveryReadDenied } from "./admin-recovery-isolation";
import { adminInsertAuditEvent } from "../../factories/audit-events";
import {
  adminInsertArticle, adminInsertCalculation, adminInsertCompanySettings, adminInsertContact,
  adminInsertCustomer, adminInsertFacility, adminInsertFile, adminInsertFileLink,
  adminInsertJob, adminInsertJobEvent, adminInsertMembership, adminInsertQuote,
  adminInsertQuoteAcceptance, adminInsertQuoteEvent, adminInsertQuoteFollowUp,
  adminInsertQuoteLostReason, adminInsertQuoteReviewAuthorization, adminInsertQuoteTerms,
  adminInsertQuoteVersion, adminInsertQuoteVersionAttachment, adminInsertSection,
  adminInsertTenantCounter, adminInsertWorkRole, adminInsertRow, adminSelectQuoteVersionLines,
  adminUpdateQuoteVersionStatus, cleanupRoleAwarePhaseAFixture, createRoleAwarePhaseAFixture,
  makeAuthedServerClient, type RoleAwarePhaseAFixture, type TestServerClient,
} from "../../factories/tenants";
import { adminQuery, adminSession, closeAdminPool } from "../../factories/admin-sql";
import { isLocalStackReachable } from "../../support/test-env";
import { skipUnlessStack } from "../../support/stack-gate";

const recoveryOperationIds: string[] = [];
let stackUp = false;
let fixture: RoleAwarePhaseAFixture;
let clients: Record<TenantRole, TestServerClient>;
let ownTableIds: Record<TenantTableName, string>;
let foreignTableIds: Record<TenantTableName, string>;
let selfTableIds: Record<TenantRole, Pick<Record<TenantTableName, string>, "tenant_memberships" | "membership_roles">>;
let bookingTableIds: Record<TenantRole, Record<"bookings" | "booking_assignees" | "booking_conflicts", string>>;
let reportIds: Partial<Record<TenantRole,string>>;
let personalTableIds: Record<TenantRole, Pick<Record<TenantTableName, string>, "notifications" | "notification_preferences">>;

beforeAll(async () => {
  stackUp = await isLocalStackReachable();
  if (!stackUp) return;
  fixture = await createRoleAwarePhaseAFixture();
  await adminQuery("update public.tenant_memberships set invitation_expires_at = now() - interval '1 day' where tenant_id = $1 and user_id = $2", [fixture.base.tenantA.id, fixture.invitedUser.id]);
  await Promise.all([
    adminInsertMembership({ tenant_id: fixture.base.tenantA.id, user_id: fixture.base.adminB.id, role: "montor", status: "revoked", invited_email: fixture.base.adminB.email }),
    adminInsertMembership({ tenant_id: fixture.base.tenantA.id, user_id: fixture.base.orphanUser.id, role: "ekonomi", status: "ended", invited_email: fixture.base.orphanUser.email }),
  ]);
  clients = Object.fromEntries(await Promise.all(TENANT_ROLES.map(async (role) => [role, await makeAuthedServerClient(fixture.users[role])] as const))) as Record<TenantRole, TestServerClient>;
  selfTableIds = Object.fromEntries(await Promise.all(TENANT_ROLES.map(async (role) => {
    const membership = (await adminQuery<{ id: string }>("select id from public.tenant_memberships where tenant_id = $1 and user_id = $2", [fixture.base.tenantA.id, fixture.users[role].id]))[0]?.id;
    if (!membership) throw new Error(`role harness seed: ${role} membership missing`);
    const membershipRole = (await adminQuery<{ id: string }>(
      "insert into public.membership_roles (tenant_id, membership_id, role) values ($1, $2, $3) on conflict (membership_id, role) do update set role = excluded.role returning id",
      [fixture.base.tenantA.id, membership, role],
    ))[0]?.id;
    if (!membershipRole) throw new Error(`role harness seed: ${role} membership role missing`);
    return [role, { tenant_memberships: membership, membership_roles: membershipRole }] as const;
  }))) as Record<TenantRole, Pick<Record<TenantTableName, string>, "tenant_memberships" | "membership_roles">>;
  ownTableIds = await seedEveryTenantTable(fixture.base.tenantA.id, fixture.base.adminA.id);
  foreignTableIds = await seedEveryTenantTable(fixture.base.tenantB.id, fixture.base.adminB.id);
  bookingTableIds = Object.fromEntries(await Promise.all(TENANT_ROLES.map(async (role) => {
    const [profile] = await adminQuery<{id:string}>("insert into public.person_profiles(tenant_id,membership_id) values($1,$2) on conflict(membership_id) do update set membership_id=excluded.membership_id returning id", [fixture.base.tenantA.id,selfTableIds[role].tenant_memberships]);
    if (role === "montor") {
      await adminQuery("insert into public.job_members(tenant_id,job_id,person_profile_id) values($1,$2,$3)", [fixture.base.tenantA.id,ownTableIds.jobs,profile.id]);
      // Typed-edge raw reads require both actual endpoints, not just the dependent job.
      await adminQuery("insert into public.job_members(tenant_id,job_id,person_profile_id) select tenant_id,prerequisite_job_id,$2 from public.work_order_dependencies where id=$1", [ownTableIds.work_order_dependencies,profile.id]);
    }
    return [role, await seedBookingReadRows(fixture.base.tenantA.id,profile.id)] as const;
  }))) as typeof bookingTableIds;
  reportIds = Object.fromEntries(await Promise.all((["tenant_admin", "projektledare", "montor"] as const).map(async role =>
    [role, await seedCheckedReport(fixture.base.tenantA.id, fixture.users[role].id)] as const)));
  personalTableIds = Object.fromEntries(await Promise.all(TENANT_ROLES.map(async (role) => {
    const userId = fixture.users[role].id;
    const notification = (await adminQuery<{ id: string }>("insert into public.notifications (tenant_id, recipient_user_id, category, title, body, route, logical_subject_id, logical_period) values ($1, $2, 'quote.follow_up_due', 'Role harness', 'Personal notification', '/notifications', gen_random_uuid(), current_date) returning id", [fixture.base.tenantA.id, userId]))[0]?.id;
    const preference = (await adminQuery<{ id: string }>("insert into public.notification_preferences (tenant_id, user_id, category, channel, enabled) values ($1, $2, 'quote.follow_up_due', 'in_app', true) on conflict (tenant_id,user_id,category,channel) do update set enabled = excluded.enabled returning id", [fixture.base.tenantA.id, userId]))[0]?.id;
    if (!notification || !preference) throw new Error(`role harness seed: personal notification rows missing for ${role}`);
    return [role, { notifications: notification, notification_preferences: preference }] as const;
  }))) as Record<TenantRole, Pick<Record<TenantTableName, string>, "notifications" | "notification_preferences">>;
});
afterAll(async () => {
  if (stackUp && fixture) {
    // Delete only our two reset operations with normal FK cascades before fixture teardown.
    await adminQuery(
      "delete from public.membership_admin_operations where id = any($1::uuid[]) and tenant_id = any($2::uuid[]) and action = 'reset'",
      [recoveryOperationIds, [fixture.base.tenantA.id, fixture.base.tenantB.id]],
    );
    await adminSession(async ({query})=>{await query("begin");try{await query("set local session_replication_role=replica");await query("delete from public.booking_conflict_resolutions where tenant_id=any($1::uuid[])",[[fixture.base.tenantA.id,fixture.base.tenantB.id]]);await query("commit");}catch(e){await query("rollback");throw e;}});
    await cleanupOwnedTimeReports([fixture.base.tenantA.id,fixture.base.tenantB.id]);
    await cleanupRoleAwarePhaseAFixture(fixture);
  }
  if (stackUp) await closeAdminPool();
});


async function seedEveryTenantTable(tenantId: string, actorId: string): Promise<Record<TenantTableName, string>> {
  const customer = await adminInsertCustomer({ tenant_id: tenantId, customer_type: "company", display_name: `role-harness ${crypto.randomUUID()}` });
  const facility = await adminInsertFacility({ tenant_id: tenantId, customer_id: customer, name: "role-harness facility" });
  const contact = await adminInsertContact({ tenant_id: tenantId, customer_id: customer, facility_id: facility, name: "role-harness contact" });
  const companySettings = await adminInsertCompanySettings({ tenant_id: tenantId, company_name: `Role harness ${crypto.randomUUID()}` });
  const settingsPricingOperationId = crypto.randomUUID();
  const settingsPricingOperation = (await adminQuery<{ id: string }>(
    "insert into public.settings_pricing_operations (id,tenant_id,actor_user_id,operation_kind,request_digest,target_id,committed_revision,committed_at,approved_at,correlation_id) select $1,$2,$3,'company.save',$4,id,write_revision,clock_timestamp(),null,$1 from public.company_settings where id=$5 and tenant_id=$2 returning id",
    [settingsPricingOperationId, tenantId, actorId, "0".repeat(64), companySettings],
  ))[0]?.id;
  if (!settingsPricingOperation) throw new Error("role harness seed: settings/pricing receipt missing");
  const quoteTerms = await adminInsertQuoteTerms({ tenant_id: tenantId, terms_text: "Role harness terms" });
  const workRole = await adminInsertWorkRole({ tenant_id: tenantId, display_name: "Role harness work role" });
  const article = await adminInsertArticle({ tenant_id: tenantId, name: "Role harness article" });
  const calculation = await adminInsertCalculation({ tenant_id: tenantId, customer_id: customer, title: "Role harness calculation" });
  const calculationSection = await adminInsertSection({ tenant_id: tenantId, calculation_id: calculation, title: "Role harness section" });
  const calculationRow = await adminInsertRow({ tenant_id: tenantId, section_id: calculationSection, row_type: "labor", unit_cost_ore: 100, unit_sell_ore: 200 });
  const file = await adminInsertFile({ tenant_id: tenantId, display_name: "role-harness.pdf", lifecycle_state: "linked" });
  const fileLink = await adminInsertFileLink({ tenant_id: tenantId, file_id: file, owner_type: "customer", owner_id: customer, purpose: "crm_document" });
  const counter = await adminInsertTenantCounter({ tenant_id: tenantId, counter_name: `role_harness_${crypto.randomUUID()}`, current_value: 1 });
  const quote = await adminInsertQuote({ tenant_id: tenantId, customer_id: customer });
  const quoteVersion = await adminInsertQuoteVersion({ tenant_id: tenantId, quote_id: quote, calculation_id: calculation, company_name: "Role harness", accepted_price_ore: 125_000 });
  const quoteVersionLine = String((await adminSelectQuoteVersionLines(quoteVersion))[0]?.id ?? "");
  if (!quoteVersionLine) throw new Error("role harness seed: quote version line missing");
  const quoteVersionAttachment = await adminInsertQuoteVersionAttachment({ tenant_id: tenantId, quote_version_id: quoteVersion, file_id: file, display_name: "role-harness.pdf" });
  const quoteEvent = await adminInsertQuoteEvent({ tenant_id: tenantId, quote_id: quote, quote_version_id: quoteVersion, event_type: "created" });
  const quoteReviewAuthorization = await adminInsertQuoteReviewAuthorization({ tenant_id: tenantId, actor_user_id: actorId, quote_id: quote, quote_version_id: quoteVersion });
  await adminUpdateQuoteVersionStatus(quoteVersion, "sent");
  const quoteAcceptance = await adminInsertQuoteAcceptance({ tenant_id: tenantId, quote_id: quote, quote_version_id: quoteVersion, accepted_price_ore: 125_000, source_sent_total_ore: 125_000 });
  const quoteLostReason = await adminInsertQuoteLostReason({ tenant_id: tenantId, quote_id: quote, quote_version_id: quoteVersion, outcome: "forlorad", category: "pris" });
  const quoteFollowUp = await adminInsertQuoteFollowUp({ tenant_id: tenantId, quote_id: quote, quote_version_id: quoteVersion, due_date: "2026-12-31", note: "role harness", status: "open" });
  const job = await adminInsertJob({ tenant_id: tenantId, quote_acceptance_id: quoteAcceptance, quote_version_id: quoteVersion, customer_id: customer, title: "Role harness job" });
  const jobEvent = await adminInsertJobEvent({ tenant_id: tenantId, job_id: job, event_type: "created" });
  const auditEvent = await adminInsertAuditEvent({ tenant_id: tenantId, actor_user_id: actorId, command: "role.harness.seed", event_type: "seeded", target_type: "tenant", target_id: tenantId, correlation_id: crypto.randomUUID(), metadata: {} });
  const jobRun = (await adminQuery<{ id: string }>("insert into public.job_runs (tenant_id, producer, window_started_at, started_at, finished_at, outcome, correlation_id) values ($1, 'notifications.runner', now(), now(), now(), 'completed', gen_random_uuid()) returning id", [tenantId]))[0]?.id;
  if (!jobRun) throw new Error("role harness seed: job run missing");
  const notification = (await adminQuery<{ id: string }>("insert into public.notifications (tenant_id, recipient_user_id, category, title, body, route) values ($1, $2, 'quote.follow_up_due', 'Role harness', 'Notification seed', '/notifications') returning id", [tenantId, actorId]))[0]?.id;
  const notificationPreference = (await adminQuery<{ id: string }>("insert into public.notification_preferences (tenant_id, user_id, category, channel, enabled) values ($1, $2, 'quote.follow_up_due', 'in_app', true) returning id", [tenantId, actorId]))[0]?.id;
  if (!notification || !notificationPreference) throw new Error("role harness seed: notification rows missing");
  const emailOutbox = (await adminQuery<{ id: string }>(
    "insert into public.email_outbox (tenant_id, recipient_hash, category, subject_type, subject_id, logical_period, template_key, template_version, template_params) values ($1, repeat('a', 64), 'quote.follow_up_due', 'quote_follow_up', gen_random_uuid(), current_date, 'role-harness', 1, '{\"recipientUserId\":\"system\",\"displayName\":\"Role harness\",\"locale\":\"sv-SE\"}'::jsonb) returning id",
    [tenantId],
  ))[0]?.id;
  if (!emailOutbox) throw new Error("role harness seed: email outbox row missing");
  const emailDeliveryEvent = (await adminQuery<{ id: string }>(
    "insert into public.email_delivery_events (tenant_id, outbox_id, event_type) values ($1, $2, 'queued') returning id",
    [tenantId, emailOutbox],
  ))[0]?.id;
  const emailSuppression = (await adminQuery<{ id: string }>(
    "insert into public.email_suppressions (tenant_id, recipient_hash, category) values ($1, repeat('b', 64), 'quote.follow_up_due') returning id",
    [tenantId],
  ))[0]?.id;
  const emailDeliveryArtifact = (await adminQuery<{ id: string }>(
    "insert into public.email_delivery_artifacts (tenant_id, outbox_id, quote_version_id, content_fingerprint, pdf_checksum_sha256, pdf_bytes) values ($1, $2, $3, repeat('d', 64), encode(extensions.digest(decode('25504446', 'hex'), 'sha256'), 'hex'), decode('25504446', 'hex')) returning id",
    [tenantId, emailOutbox, quoteVersion],
  ))[0]?.id;
  const emailDeliveryRecovery = (await adminQuery<{ id: string }>(
    "insert into public.email_delivery_recoveries (tenant_id, quote_version_id, correlation_id, failure_stage, recovery_state) values ($1, $2, gen_random_uuid(), 'artifact_preparation', 'orphaned') returning id",
    [tenantId, quoteVersion],
  ))[0]?.id;
  const emailUnsubscribeToken = (await adminQuery<{ id: string }>("insert into public.email_unsubscribe_tokens (tenant_id, token_hash, recipient_hash, category) values ($1, encode(gen_random_bytes(32), 'hex'), repeat('e', 64), 'quote.delivery') returning id", [tenantId]))[0]?.id;
  const emailUnsubscribeRateLimit = (await adminQuery<{ id: string }>("insert into public.email_unsubscribe_rate_limits (tenant_id, token_hash, ip_hash, window_started_at) values ($1, encode(gen_random_bytes(32), 'hex'), repeat('f', 64), now()) returning id", [tenantId]))[0]?.id;
  if (!emailDeliveryEvent || !emailSuppression || !emailDeliveryArtifact || !emailDeliveryRecovery || !emailUnsubscribeToken || !emailUnsubscribeRateLimit) throw new Error("role harness seed: email support rows missing");
  const membership = (await adminQuery<{ id: string }>("select id from public.tenant_memberships where tenant_id = $1 and user_id = $2", [tenantId, actorId]))[0]?.id;
  if (!membership) throw new Error("role harness seed: actor membership missing");
  const membershipRole = (await adminQuery<{ id: string }>(
    "insert into public.membership_roles (tenant_id, membership_id, role) values ($1, $2, 'tenant_admin') on conflict (membership_id, role) do update set role = excluded.role returning id",
    [tenantId, membership],
  ))[0]?.id;
  if (!membershipRole) throw new Error("role harness seed: membership role missing");
  const membershipOperation = (await adminQuery<{ id: string }>("insert into public.membership_admin_operations (id, tenant_id, actor_user_id, membership_id, action, outcome) values (gen_random_uuid(), $1, $2, $3, 'invite', 'succeeded') returning id", [tenantId, actorId, membership]))[0]?.id;
  if (!membershipOperation) throw new Error("role harness seed: membership operation missing");
  const [recovery] = await adminQuery<{ operation_id: string }>(
    `with reset_op as (
       insert into public.membership_admin_operations (id, tenant_id, actor_user_id, membership_id, action, outcome)
       values (gen_random_uuid(), $1, $2, $3, 'reset', 'pending')
       returning id, tenant_id, membership_id, actor_user_id
     )
     insert into admin_recovery_private.intents (operation_id, tenant_id, membership_id, user_id, token_digest, prepared_at)
     select id, tenant_id, membership_id, actor_user_id, encode(extensions.gen_random_bytes(32), 'hex'), statement_timestamp()
     from reset_op returning operation_id`,
    [tenantId, actorId, membership],
  );
  if (!recovery?.operation_id) throw new Error("role harness seed: recovery intent missing");
  recoveryOperationIds.push(recovery.operation_id);
  const provisioningRequest = (await adminQuery<{ request_id: string }>("insert into public.tenant_provisioning_requests (request_id, canonical_request_hash, tenant_id, actor_user_id, preview_hash) values (gen_random_uuid(), repeat('a',64), $1, $2, repeat('b',64)) returning request_id", [tenantId, actorId]))[0]?.request_id;
  const provisioningInvite = (await adminQuery<{ tenant_id: string }>("insert into public.tenant_provisioning_invites (tenant_id, membership_id, token_hash, normalized_email) values ($1, $2, repeat('c',64), 'role-harness@example.test') returning tenant_id", [tenantId, membership]))[0]?.tenant_id;
  if (!provisioningRequest || !provisioningInvite) throw new Error("role harness seed: provisioning rows missing");
  const personProfile = (await adminQuery<{ id: string }>("insert into public.person_profiles (tenant_id, membership_id) values ($1, $2) returning id", [tenantId, membership]))[0]?.id;
  const personWorkHours = personProfile && (await adminQuery<{ id: string }>("insert into public.person_work_hours (tenant_id, person_profile_id, entry_kind, weekday, starts_at, ends_at) values ($1, $2, 'weekly_shift', 1, '07:00', '16:00') returning id", [tenantId, personProfile]))[0]?.id;
  const calendarDay = (await adminQuery<{ id: string }>("insert into public.tenant_calendar_days (tenant_id, local_date, variant) values ($1, '2099-01-01', 'closed') returning id", [tenantId]))[0]?.id;
  if (!personProfile || !personWorkHours || !calendarDay) throw new Error("role harness seed: resource rows missing");
  const bookingRows = await seedBookingReadRows(tenantId, personProfile);
  const [{id:bookingSeries}] = await adminQuery<{id:string}>("insert into public.booking_series(id,tenant_id,rule,defaults) values(gen_random_uuid(),$1,'{}','{}') returning id", [tenantId]);
  const [jobMember] = await adminQuery<{id:string}>("insert into public.job_members(tenant_id,job_id,person_profile_id) values($1,$2,$3) returning id", [tenantId,job,personProfile]);
  const [jobRole] = await adminQuery<{id:string}>("insert into public.job_required_work_roles(tenant_id,job_id,work_role_id) values($1,$2,$3) returning id", [tenantId,job,workRole]);
  const [jobWindow] = await adminQuery<{id:string}>("insert into public.job_access_windows(tenant_id,job_id,starts_at,ends_at) values($1,$2,'2026-10-12T06:00:00Z','2026-10-12T07:00:00Z') returning id", [tenantId,job]);
  const [{id: prerequisite}] = await adminQuery<{id:string}>("insert into public.jobs(tenant_id,customer_id,title) values($1,$2,'Prerequisite') returning id", [tenantId,customer]);
  const [jobDependency] = await adminQuery<{id:string}>("insert into public.job_dependencies(tenant_id,job_id,prerequisite_job_id) values($1,$2,$3) returning id", [tenantId,job,prerequisite]);
  const [{id:resolution}] = await adminQuery<{id:string}>("insert into public.booking_conflict_resolutions(tenant_id,actor_id,command_id,booking_id,request_digest,action,outcome,target_keys,affected_booking_ids,result) values($1,$2,gen_random_uuid(),$3,repeat('a',64),'accept','accepted','[]',array[$3::uuid],'{}') returning id",[tenantId,actorId,bookingRows.bookings]);
  const timeReport = await seedCheckedReport(tenantId, actorId);
  const [{id:feedToken}] = await adminQuery<{id:string}>("insert into public.calendar_feed_tokens(tenant_id,membership_id,token_hash,revision,attempt_id,action,expected_revision) values($1,$2,encode(extensions.gen_random_bytes(32),'hex'),1,gen_random_uuid(),'create',0) returning id",[tenantId,membership]);
  const [{id: workOrder}] = await adminQuery<{id:string}>("insert into public.work_orders(tenant_id,job_id,title) values($1,$2,'Harness work order') returning id",[tenantId,job]);
  const [{id: workOrderAssignee}] = await adminQuery<{id:string}>("insert into public.work_order_assignees(tenant_id,job_id,work_order_id,person_profile_id) values($1,$2,$3,$4) returning id",[tenantId,job,workOrder,personProfile]);
  const [{id: workOrderDependency}] = await adminQuery<{id:string}>("insert into public.work_order_dependencies(tenant_id,dependent_job_id,dependent_work_order_id,prerequisite_job_id) values($1,$2,$3,$4) returning id",[tenantId,job,workOrder,prerequisite]);
  const calculationEditorOperation = (await adminQuery<{ operation_id: string }>(
    "insert into public.calculation_editor_operations (operation_id,tenant_id,actor_user_id,operation_kind,form_kind,protocol_version,request_digest,status,terminal_code,committed_at) values (gen_random_uuid(),$1,$2,'calculation.update','calculation',1,repeat('a',64),'closed','COMMAND_CONFLICT',clock_timestamp()) returning operation_id",
    [tenantId, actorId],
  ))[0]?.operation_id;
  if (!calculationEditorOperation) throw new Error("role harness seed: calculation editor proof missing");
  return {
    "admin_recovery_private.intents": recovery.operation_id,
    calculation_editor_operations: calculationEditorOperation,
    calendar_feed_tokens: feedToken,
    time_reports: timeReport,
    booking_conflict_resolutions:resolution,
    ...bookingRows,
    booking_series: bookingSeries,
    work_orders: workOrder, work_order_assignees: workOrderAssignee, work_order_dependencies: workOrderDependency,
    tenants: tenantId, tenant_memberships: membership, membership_roles: membershipRole,
    membership_admin_operations: membershipOperation, audit_events: auditEvent, job_runs: jobRun,
    notifications: notification, notification_preferences: notificationPreference,
    email_outbox: emailOutbox, email_delivery_events: emailDeliveryEvent, email_suppressions: emailSuppression,
    email_delivery_artifacts: emailDeliveryArtifact, email_delivery_recoveries: emailDeliveryRecovery, email_unsubscribe_tokens: emailUnsubscribeToken,
    email_unsubscribe_rate_limits: emailUnsubscribeRateLimit,
    customers: customer, facilities: facility, contacts: contact, company_settings: companySettings,
    settings_pricing_operations: settingsPricingOperation, quote_terms: quoteTerms, work_roles: workRole, articles: article, calculations: calculation,
    calculation_sections: calculationSection, calculation_rows: calculationRow, files: file,
    file_links: fileLink, tenant_counters: counter, quotes: quote, quote_versions: quoteVersion,
    quote_version_lines: quoteVersionLine, quote_version_attachments: quoteVersionAttachment,
    quote_events: quoteEvent, quote_review_authorizations: quoteReviewAuthorization,
    quote_acceptances: quoteAcceptance, quote_lost_reasons: quoteLostReason,
    quote_follow_ups: quoteFollowUp, jobs: job, job_events: jobEvent,
    job_members: jobMember.id, job_required_work_roles: jobRole.id, job_access_windows: jobWindow.id, job_dependencies: jobDependency.id,
    tenant_provisioning_requests: provisioningRequest, tenant_provisioning_invites: provisioningInvite,
    person_profiles: personProfile, person_work_hours: personWorkHours, tenant_calendar_days: calendarDay,
  };
}

describe("Story 11.4 role harness", () => {
  test("[P0] derives unique seeded-role × active table/command obligations", () => {
    const obligations = activeRoleHarnessObligations();
    const cases = buildRoleHarnessCases();
    expect(obligations.length).toBeGreaterThan(0);
    expect(cases).toHaveLength(TENANT_ROLES.length * obligations.length);
    expect(new Set(obligations.map((entry) => entry.id)).size).toBe(obligations.length);
    expect(new Set(cases.map((entry) => `${entry.role}:${entry.id}`)).size).toBe(cases.length);
  });

  test("[P0] every generated table � role case executes its seeded safe RLS projection and rejects a concrete foreign row", async (ctx) => {
    if (skipUnlessStack(ctx, stackUp)) return;
    const tableCases = buildRoleHarnessCases().filter((entry) => entry.kind === "table");
    expect(tableCases).toHaveLength(TENANT_ROLES.length * Object.keys(ownTableIds).length);
    for (const obligation of tableCases) {
      const table = obligation.id.split(":").at(-1)! as TenantTableName;
      const adapter = tableRlsProjectionAdapter(table);
      const ownId = table === "tenant_memberships" || table === "membership_roles"
        ? selfTableIds[obligation.role][table]
        : table === "notifications" || table === "notification_preferences"
          ? personalTableIds[obligation.role][table]
        : table === "bookings" || table === "booking_assignees" || table === "booking_conflicts"
          ? bookingTableIds[obligation.role][table]
        : table === "time_reports" ? reportIds[obligation.role] ?? ownTableIds.time_reports
        : ownTableIds[table];
      if ("privateSql" in adapter) {
        expect(obligation.id).toBe("table:rbac:admin_recovery_private.intents");
        expect(obligation.expected).toBe("denied");
        expect(ownId).not.toBe(foreignTableIds[table]);
        const userId = fixture.users[obligation.role].id;
        await assertRecoveryReadDenied(userId, ownId);
        await assertRecoveryReadDenied(userId, foreignTableIds[table]);
        continue;
      }
      const own = await adapter.read(clients[obligation.role] as never, ownId);
      if (adapter.directReadDenied) {
        expect(own.error, obligation.id).not.toBeNull();
        const foreign = await adapter.read(clients[obligation.role] as never, foreignTableIds[table]);
        expect(foreign.error, `${obligation.id}:foreign`).not.toBeNull();
        continue;
      }
      expect(own.error, obligation.id).toBeNull();
      expect((own.data ?? []).length > 0, obligation.id).toBe(obligation.expected === "allowed");
      const foreign = await adapter.read(clients[obligation.role] as never, foreignTableIds[table]);
      expect(foreign.error, `${obligation.id}:foreign`).toBeNull();
      expect(foreign.data ?? [], `${obligation.id}:foreign`).toEqual([]);
    }
  });

  test("[P0] 15.4 reporting-capable roles read own reports; only reviewers read a concrete peer", async ctx => {
    if (skipUnlessStack(ctx, stackUp)) return;
    const peer = ownTableIds.time_reports;
    for (const role of TENANT_ROLES) {
      const result = await tableRlsProjectionAdapter("time_reports").read(clients[role] as never, peer);
      expect(result.error).toBeNull();
      expect((result.data ?? []).length).toBe(["tenant_admin","projektledare"].includes(role) ? 1 : 0);
      if (reportIds[role]) {
        const own = await tableRlsProjectionAdapter("time_reports").read(clients[role] as never, reportIds[role]!);
        expect(own.error).toBeNull(); expect(own.data).toHaveLength(1);
      }
    }
  });

  test("[P0] each seeded role has an authenticated RLS membership boundary", async (ctx) => {
    if (skipUnlessStack(ctx, stackUp)) return;
    for (const role of TENANT_ROLES) {
      const result = await clients[role].from("tenant_memberships").select("id, tenant_id").eq("tenant_id", fixture.base.tenantA.id);
      expect(result.error).toBeNull();
      const rows = result.data ?? [];
      if (role === "tenant_admin") expect(rows.length).toBeGreaterThanOrEqual(TENANT_ROLES.length);
      else expect(rows).toHaveLength(1);
    }
  });

  // Each role is a separate bounded obligation. Keep every command probe and the
  // unchanged 30-second budget; cumulative module growth must not turn a single
  // all-role loop into a timeout under normal cross-file parallelism.
  test.for(TENANT_ROLES)("[P0] generated command boundaries for %s execute through the production envelope without denied audit effects", async (role, ctx) => {
    if (skipUnlessStack(ctx, stackUp)) return;
    const before = await adminQuery<{ count: string }>("select count(*)::text as count from public.audit_events where tenant_id = $1", [fixture.base.tenantA.id]);
    for (const obligation of buildRoleHarnessCases().filter((entry) => entry.kind === "command" && entry.role === role)) {
      const result = await runCommandHarnessProbe({ command: obligation.id.slice("command:".length), client: clients[obligation.role] as never });
      expect(result.ok, obligation.id).toBe(obligation.expected === "allowed");
      if (!result.ok) expect(result.code, obligation.id).toBe(isScopedJobHarnessCommand(obligation.id.slice("command:".length)) ? "TENANT_ACCESS_DENIED" : "PERMISSION_DENIED");
    }
    const after = await adminQuery<{ count: string }>("select count(*)::text as count from public.audit_events where tenant_id = $1", [fixture.base.tenantA.id]);
    expect(after[0]?.count).toBe(before[0]?.count);
  });

  test("[P1] database lifecycle rows project exact active-only role counts and deterministic effective unions", async (ctx) => {
    if (skipUnlessStack(ctx, stackUp)) return;
    const memberships = await clients.tenant_admin.from("tenant_memberships").select("id, invited_email, status, role, created_at").eq("tenant_id", fixture.base.tenantA.id);
    expect(memberships.error).toBeNull();
    const ids = (memberships.data ?? []).map((row) => row.id);
    const roleRows = await clients.tenant_admin.from("membership_roles").select("membership_id, role").in("membership_id", ids);
    expect(roleRows.error).toBeNull();
    const rolesByMembership = new Map<string, string[]>();
    for (const row of roleRows.data ?? []) rolesByMembership.set(row.membership_id, [...(rolesByMembership.get(row.membership_id) ?? []), row.role]);
    const rows: AdminUserRow[] = (memberships.data ?? []).map((row) => ({ id: row.id, email: row.invited_email, status: row.status, role: row.role, roles: rolesByMembership.get(row.id) ?? [row.role], createdAt: row.created_at }));
    const catalogue = roleCatalogueForAdminUsers(rows);
    expect(catalogue.roles.map((role) => role.activeMemberLabel)).toEqual(Array(5).fill("Aktiva medlemmar"));
    expect(Object.fromEntries(catalogue.roles.map((role) => [role.role, role.activeMemberCount]))).toEqual({ tenant_admin: 2, projektledare: 2, montor: 1, saljare: 2, ekonomi: 1 });
    const grants = buildEffectivePermissions(["saljare", "projektledare", "saljare"]);
    expect(new Set(grants.map((grant) => `${grant.module}:${grant.capability}`)).size).toBe(grants.length);
    expect(grants.every((grant) => grant.grantingRoles.join("|") === [...grant.grantingRoles].sort((a, b) => a.localeCompare(b, "sv")).join("|"))).toBe(true);
    const foreign = await clients.tenant_admin.from("tenant_memberships").select("id").eq("tenant_id", fixture.base.tenantB.id);
    expect(foreign.error).toBeNull();
    expect(foreign.data ?? []).toEqual([]);
  });
});


test("[P0] 16.2 existing role fixture lead exception reaches only its job and child rows", async (testCtx) => {
  if (skipUnlessStack(testCtx, stackUp)) return;
  const [profile] = await adminQuery<{id: string}>(`select p.id from public.person_profiles p
    join public.tenant_memberships m on m.id=p.membership_id and m.tenant_id=p.tenant_id
    where m.tenant_id=$1 and m.user_id=$2`, [fixture.base.tenantA.id, fixture.users.saljare.id]);
  expect(profile).toBeDefined();
  const client = clients.saljare;
  await adminQuery(`insert into public.job_members(tenant_id,job_id,person_profile_id,designation)
    values($1,$2,$3,'arbetsledare') on conflict(tenant_id,job_id,person_profile_id) do update set designation='arbetsledare',archived_at=null`,
    [fixture.base.tenantA.id, ownTableIds.jobs, profile.id]);
  try {
    const own = await client.from("job_required_work_roles").select("id").eq("id", ownTableIds.job_required_work_roles);
    expect(own.data?.map((r) => r.id)).toEqual([ownTableIds.job_required_work_roles]);
    const foreign = await client.from("job_members").select("id").eq("id", foreignTableIds.job_members);
    expect(foreign.data ?? []).toEqual([]);
    const admitted = await client.rpc("job_is_current_lead", {p_tenant_id: fixture.base.tenantA.id, p_job_id: ownTableIds.jobs});
    expect(admitted.error).toBeNull(); expect(admitted.data).toBe(true);
    const unrelated = await client.rpc("job_is_current_lead", {p_tenant_id: fixture.base.tenantB.id, p_job_id: foreignTableIds.jobs});
    expect(unrelated.data).toBe(false);
  } finally {
    await adminQuery("delete from public.job_members where tenant_id=$1 and job_id=$2 and person_profile_id=$3", [fixture.base.tenantA.id, ownTableIds.jobs, profile.id]);
  }
});
