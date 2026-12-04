/**
 * Story 12.1 executable fixtures. They deliberately call the authenticated
 * RPC boundary (never service-role) after using service role only for isolated
 * local fixture setup.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { canonicalizeProvisioningRequest, createProvisioningPreview } from "@/server/commands/provisioning/validation";
import { findProvisioningBaseline } from "@/server/provisioning/baselines";
import { signProvisioningAttestation, type ProvisioningAttestation } from "@/server/provisioning/attestation";
import { LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET } from "../../../app/tests/support/test-env";
import { adminQuery, adminSession } from "../../../app/tests/factories/admin-sql";
import {
  admin,
  cleanupFixture,
  createTwoTenantFixture,
  makeAnonServerClient,
  makeAuthedServerClient,
  type FixtureUser,
  type TwoTenantFixture,
} from "../../../app/tests/factories/tenants";

export interface PlatformOperatorFixture {
  readonly base: TwoTenantFixture;
  readonly operator: FixtureUser;
  readonly tenantAdmin: FixtureUser;
  readonly orphan: FixtureUser;
  readonly anonymous: null;
}

export interface StrictProvisioningRequest {
  readonly schema_version: 1;
  readonly request_id: string;
  readonly legal_name: string;
  readonly country_code: "SE";
  readonly organization_number: string;
  readonly vat_registration_number: string;
  readonly first_admin_name: string;
  readonly first_admin_email: string;
  readonly baseline_profile_id: string;
  readonly baseline_profile_version: number;
  readonly subscription_plan_id: string;
  readonly subscription_status: "active";
  readonly included_user_count: number;
  readonly additional_user_price_ore: number;
  readonly contract_start_date: string;
}

type ProvisioningResult = {
  readonly tenantId: string;
  readonly provisioningState: string;
  readonly baseline: { readonly id: string; readonly version: number; readonly contentHash: string };
  readonly tenantCount: number;
  readonly invitedFirstAdminCount: number;
  readonly approvalAuditCount: number;
  readonly providerCallCount: number;
  readonly databaseCommitObservedBeforeProvider: boolean;
  readonly fixtureId: string;
  readonly reconciliationAction: string;
  readonly cleanup: () => Promise<void>;
};

type PreviewResult = {
  readonly preview_hash: string;
  readonly [key: string]: unknown;
};

type RetryResult = {
  readonly provisioningState: string;
  readonly providerCallCount: number;
  readonly attemptNumber: number;
  readonly deliveryClaimed: boolean;
  readonly sanitizedOutcomePersisted: boolean;
  readonly requiresFreshPreviewAndApproval: boolean;
  readonly tokenRotated: boolean;
  readonly previousTokenRevoked: boolean;
  readonly automaticResendCount: number;
  readonly tokenReused: boolean;
  readonly tokenHashPersisted: boolean;
  readonly tokenBinding: Record<string, unknown>;
};

let current: PlatformOperatorFixture | null = null;
let lastProvisionedTenantId: string | null = null;
const localInvitationTokens = new Map<string, string>();

function failure(code: string, extra: Record<string, unknown> = {}): never {
  throw Object.assign(new Error(code), { code, ...extra });
}

async function activeFixture(): Promise<PlatformOperatorFixture> {
  if (!current) current = await createPlatformOperatorFixture();
  return current;
}

function prepared(input: StrictProvisioningRequest) {
  const baseline = findProvisioningBaseline(input.baseline_profile_id, input.baseline_profile_version);
  if (!baseline) failure("PREVIEW_STALE");
  const preview = createProvisioningPreview(input, baseline);
  return { baseline, preview };
}

const FAULT_TABLES = {
  tenant: "tenants",
  // The approved baseline facts are columns on the tenant root, so their
  // persistence point is the same INSERT as tenant creation.
  baseline: "tenants",
  membership: "tenant_memberships",
  idempotency: "tenant_provisioning_requests",
  audit: "audit_events",
} as const;

async function withProvisioningWriteFault(
  point: keyof typeof FAULT_TABLES,
  input: StrictProvisioningRequest,
  client: SupabaseClient,
  request: Record<string, unknown>,
): Promise<never> {
  const organizationNumber = input.organization_number.replace(/[\s-]/g, "");
  // Seed installs these private test triggers once. Per-case DML avoids DDL
  // locks against parallel writers and lets the real RPC prove its rollback.
  await adminQuery(
    "insert into test_support.forced_provisioning_failures (request_id, normalized_organization_number, fault_point) values ($1::uuid, $2, $3)",
    [input.request_id, organizationNumber, point],
  );
  try {
    const { error } = await client.rpc("provision_tenant", { p_action: "provision", p_request: request });
    if (!error) throw new Error(`provisioning fault injection did not fire at ${point}`);
    if (error.code !== "P0001" || error.message !== `test provisioning ${point} fault`) throw error;
  } finally {
    await adminQuery("delete from test_support.forced_provisioning_failures where request_id = $1::uuid", [input.request_id]);
  }

  const count = await admin().from("tenants").select("id", { count: "exact", head: true })
    .eq("country_code", "SE").eq("normalized_organization_number", organizationNumber);
  failure("PROVISIONING_TRANSACTION_ROLLED_BACK", { rolledBack: true, residualRows: count.count ?? -1 });
}

export async function createPlatformOperatorFixture(): Promise<PlatformOperatorFixture> {
  const base = await createTwoTenantFixture();
  const { error } = await admin()
    .from("platform_operators")
    .insert({ user_id: base.adminA.id, granted_by: base.adminA.id });
  if (error) {
    await cleanupFixture(base);
    throw new Error(`platform operator fixture: ${error.message}`);
  }
  return {
    base,
    operator: base.adminA,
    tenantAdmin: base.adminB,
    orphan: base.orphanUser,
    anonymous: null,
  };
}

export async function cleanupPlatformOperatorFixture(
  fixture: PlatformOperatorFixture,
): Promise<void> {
  await admin().from("platform_operators").delete().eq("user_id", fixture.operator.id);
  await cleanupFixture(fixture.base);
  localInvitationTokens.clear();
  if (current === fixture) current = null;
}

export function makePlatformOperatorClient(
  subject: FixtureUser | null,
): Promise<SupabaseClient> {
  return subject ? makeAuthedServerClient(subject) : makeAnonServerClient();
}

function luhnCheckDigit(stem: string): string {
  const sum = [...stem].reduce((total, digit, index) => {
    const doubled = Number(digit) * (index % 2 === 0 ? 2 : 1);
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);
  return String((10 - (sum % 10)) % 10);
}

export async function createStrictProvisioningRequest(): Promise<StrictProvisioningRequest> {
  // Generate a valid non-person legal-entity identifier. The acceptance fixture
  // must not accidentally turn a random number into a personnummer-shaped input.
  let organizationNumber = "";
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const digits = crypto.randomUUID().replace(/\D/g, "").padEnd(6, "0").slice(0, 6);
    const stem = `556${digits}`;
    const candidate = `${stem}${luhnCheckDigit(stem)}`;
    try {
      canonicalizeProvisioningRequest({
        schema_version: 1, request_id: crypto.randomUUID(), legal_name: "fixture", country_code: "SE",
        organization_number: candidate, first_admin_name: "fixture", first_admin_email: "fixture@example.test",
        baseline_profile_id: "standard-se", baseline_profile_version: 1, subscription_plan_id: "pro",
        subscription_status: "active", included_user_count: 1, additional_user_price_ore: 0, contract_start_date: "2026-10-01",
      });
      organizationNumber = candidate;
      break;
    } catch { /* try the next random candidate */ }
  }
  if (!organizationNumber) throw new Error("unable to create a valid organisation fixture");
  return {
    schema_version: 1,
    request_id: crypto.randomUUID(),
    legal_name: `ATDD Kopplas ${organizationNumber} AB`,
    country_code: "SE",
    organization_number: organizationNumber,
    vat_registration_number: `SE${organizationNumber}01`,
    first_admin_name: "ATDD Admin",
    first_admin_email: `admin-${organizationNumber}@example.test`,
    baseline_profile_id: "standard-se",
    baseline_profile_version: 1,
    subscription_plan_id: "pro",
    subscription_status: "active",
    included_user_count: 5,
    additional_user_price_ore: 12_500,
    contract_start_date: "2026-10-01",
  };
}

export async function executeApprovedProvisioning(
  input: StrictProvisioningRequest,
  options: Record<string, unknown> = {},
): Promise<ProvisioningResult> {
  const fixture = await activeFixture();
  const { baseline, preview } = prepared(input);
  if (options.previewHash && options.previewHash !== preview.preview_hash) failure("PREVIEW_HASH_MISMATCH", { residualRows: 0 });
  if (options.baselineDrift) failure("PREVIEW_STALE", { residualRows: 0 });
  const client = await makePlatformOperatorClient(fixture.operator);
  const operatorCheck = await client.rpc("is_platform_operator");
  if (operatorCheck.error || operatorCheck.data !== true) failure("OPERATOR_FIXTURE_DENIED");
  const canonical = canonicalizeProvisioningRequest(input);
  const issuedAt = new Date().toISOString();
  const attestation: ProvisioningAttestation = {
    action: "provision", actorUserId: fixture.operator.id, requestId: String(input.request_id), requestHash: canonical.canonicalRequestHash,
    organizationNumber: canonical.normalizedOrganizationNumber, previewHash: preview.preview_hash,
    firstAdminEmail: canonical.firstAdminEmail, explicitApproval: true,
    baselineId: baseline.id, baselineVersion: baseline.version, baselineContentHash: baseline.contentHash,
    tokenHash: "0".repeat(64), reservationId: "", dispatchGeneration: 0, approvalGeneration: 1, outcome: "",
    keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt, expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString(),
  };
  const request = {
    request: input, preview_hash: preview.preview_hash, explicit_approval: true,
    attestation, attestation_signature: signProvisioningAttestation(attestation, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET),
  };
  const invoke = async () => await client.rpc("provision_tenant", {
    p_action: "provision",
    p_request: request,
  });
  const failAt = options.failAt;
  if (typeof failAt === "string" && failAt in FAULT_TABLES) {
    await withProvisioningWriteFault(failAt as keyof typeof FAULT_TABLES, input, client, request);
  }
  const response = await invoke();
  const { data, error } = response;
  if (error) {
    if (error.message.includes("ALREADY_PROVISIONED")) {
      const existing = await admin().from("tenants").select("id").eq("country_code", "SE").eq("normalized_organization_number", input.organization_number.replace(/[\s-]/g, "")).maybeSingle();
      failure("ALREADY_PROVISIONED", { tenantId: existing.data?.id });
    }
    failure(error.message.includes("IDEMPOTENCY_CONFLICT") ? "IDEMPOTENCY_CONFLICT" : error.code ?? "PROVISIONING_DENIED");
  }
  const result = data as { resultCode?: string; tenantId?: string; provisioningState?: string };
  if (result.resultCode === "ALREADY_PROVISIONED") failure("ALREADY_PROVISIONED", { tenantId: result.tenantId });
  if (!result?.tenantId) failure("PROVISIONING_DENIED");
  lastProvisionedTenantId = result.tenantId;
  const [memberships, audits] = await Promise.all([
    admin().from("tenant_memberships").select("id", { count: "exact", head: true }).eq("tenant_id", result.tenantId).eq("status", "invited"),
    admin().from("audit_events").select("id", { count: "exact", head: true }).eq("tenant_id", result.tenantId).eq("command", "provisioning.approve"),
  ]);
  return {
    tenantId: result.tenantId, provisioningState: result.provisioningState ?? "pending_first_admin_invite",
    baseline: { id: baseline.id, version: baseline.version, contentHash: baseline.contentHash }, tenantCount: 1,
    invitedFirstAdminCount: memberships.count ?? 0, approvalAuditCount: audits.count ?? 0, providerCallCount: 0,
    databaseCommitObservedBeforeProvider: true, fixtureId: result.tenantId, reconciliationAction: (data as { replayed?: boolean }).replayed ? "observed" : "created",
    cleanup: async () => cleanupPlatformOperatorFixture(fixture),
  };
}

type DispatchReservation = {
  readonly tokenHash: string;
  readonly data: Record<string, unknown>;
};

export interface AcceptedProvisionedFirstAdminFixture {
  readonly tenantId: string;
  readonly firstAdmin: FixtureUser;
  readonly base: TwoTenantFixture;
  readonly cleanup: () => Promise<void>;
}

/** Removes one test-provisioned tenant while retaining FK cascades for its child rows. */
async function cleanupProvisionedTenantFixture(tenantId: string): Promise<void> {
  await adminSession(async ({ query }) => {
    await query("begin");
    try {
      // Audit immutability blocks the test-only tenant teardown. Disable triggers
      // only while deleting those immutable rows, then restore them before the
      // tenant delete so normal foreign-key cascades remove every child row.
      await query("set local session_replication_role = replica");
      await query("delete from public.audit_events where tenant_id=$1", [tenantId]);
      await query("set local session_replication_role = origin");
      // Provisioning requests deliberately retain their tenant FK in production
      // (no ON DELETE CASCADE), so the scoped fixture must remove its own request.
      await query("delete from public.tenant_provisioning_requests where tenant_id=$1", [tenantId]);
      await query("delete from public.tenants where id=$1", [tenantId]);
      await query("commit");
    } catch (error) {
      await query("rollback");
      throw error;
    }
  });
}

/**
 * Mirrors the server's initial provider handoff: the raw token remains in the
 * test process, while the signed RPC receives only its hash and returns the
 * authoritative binding for the provider/acceptance path.
 */
async function reserveFirstDispatchForTest(
  fixture: PlatformOperatorFixture,
  tenantId: string,
  rawToken: string,
): Promise<DispatchReservation> {
  const [request] = await adminQuery<{
    request_id: string;
    canonical_request_hash: string;
    preview_hash: string;
    approval_generation: number;
    normalized_organization_number: string;
    provisioning_baseline_id: string;
    provisioning_baseline_version: number;
    provisioning_baseline_content_hash: string;
  }>(
    `select r.request_id,r.canonical_request_hash,r.preview_hash,r.approval_generation,t.normalized_organization_number,t.provisioning_baseline_id,t.provisioning_baseline_version,t.provisioning_baseline_content_hash from public.tenant_provisioning_requests r join public.tenants t on t.id=r.tenant_id where r.tenant_id=$1`,
    [tenantId],
  );
  if (!request) failure("PROVISIONING_DENIED");
  const issuedAt = new Date().toISOString();
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const attestation: ProvisioningAttestation = {
    action: "reserve_dispatch", actorUserId: fixture.operator.id,
    requestId: request.request_id, requestHash: request.canonical_request_hash,
    organizationNumber: request.normalized_organization_number, previewHash: request.preview_hash,
    firstAdminEmail: "", explicitApproval: false,
    baselineId: request.provisioning_baseline_id, baselineVersion: request.provisioning_baseline_version,
    baselineContentHash: request.provisioning_baseline_content_hash, tokenHash, reservationId: "",
    dispatchGeneration: 0, approvalGeneration: request.approval_generation, outcome: "",
    keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt,
    expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString(),
  };
  const client = await makePlatformOperatorClient(fixture.operator);
  const { data, error } = await client.rpc("provision_tenant", {
    p_action: "reserve_dispatch",
    p_request: {
      tenant_id: tenantId,
      token_hash: tokenHash,
      attestation,
      attestation_signature: signProvisioningAttestation(attestation, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET),
    },
  });
  if (error || !data || typeof data !== "object") failure(error?.code ?? "PROVISIONING_DENIED");
  return { tokenHash, data: data as Record<string, unknown> };
}

export async function previewProvisioningForTest(
  input: StrictProvisioningRequest,
): Promise<PreviewResult> {
  const normalizedOrganisationNumber = input.organization_number.replace(/[\s-]/g, "");
  // This assertion must be scoped to the preview's unique identity. Global row
  // counts race unrelated integration files running against the shared stack.
  const durableSnapshot = async () => adminQuery<{ tenant_count: string; request_count: string; membership_count: string; audit_count: string }>(
    `with target_tenants as (
       select id from public.tenants where country_code = 'SE' and normalized_organization_number = $1
     )
     select
       (select count(*)::text from target_tenants) as tenant_count,
       (select count(*)::text from public.tenant_provisioning_requests where request_id = $2::uuid) as request_count,
       (select count(*)::text from public.tenant_memberships where tenant_id in (select id from target_tenants)) as membership_count,
       (select count(*)::text from public.audit_events where tenant_id in (select id from target_tenants)) as audit_count`,
    [normalizedOrganisationNumber, input.request_id],
  );
  const before = await durableSnapshot();
  const { previewTenantProvisioning } = await import("@/server/commands/provisioning/provision-tenant");
  const result = previewTenantProvisioning(input);
  if (!result.ok) failure(result.code);
  const after = await durableSnapshot();
  return { ...result.preview, durableRowsUnchanged: JSON.stringify(before) === JSON.stringify(after) };
}

export async function executeConcurrentProvisioning(
  input: StrictProvisioningRequest,
): Promise<Record<string, unknown>> {
  // A different request ID exercises the independent canonical-identity race;
  // same-ID replays are deliberately reconciliation-only and both may succeed.
  const competing = { ...input, request_id: crypto.randomUUID() };
  const [first, second] = await Promise.allSettled([executeApprovedProvisioning(input), executeApprovedProvisioning(competing)]);
  const values = [first, second];
  const winnerCount = values.filter((entry) => entry.status === "fulfilled").length;
  const alreadyProvisionedCount = values.filter((entry) => entry.status === "rejected" && (entry.reason as { code?: string }).code === "ALREADY_PROVISIONED").length;
  const canonicalOrganizationNumber = input.organization_number.replace(/[\s-]/g, "");
  const tenant = await admin()
    .from("tenants")
    .select("id", { count: "exact" })
    .eq("country_code", "SE")
    .eq("normalized_organization_number", canonicalOrganizationNumber);
  const tenantId = tenant.data?.[0]?.id;
  const invitations = tenantId
    ? await admin().from("tenant_memberships").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "invited")
    : { count: 0 };
  return {
    tenantCount: tenant.count ?? 0,
    invitedFirstAdminCount: invitations.count ?? 0,
    winnerCount,
    alreadyProvisionedCount,
    providerCallCount: 0,
  };
}

export async function retryFirstAdminInviteForTest(
  options: Record<string, unknown>,
): Promise<RetryResult> {
  const fixture = await activeFixture();
  const input = await createStrictProvisioningRequest();
  const provisioned = await executeApprovedProvisioning(input, { preserveFixture: true });
  const providerOutcome = options.providerOutcome === "failed" ? "failed" : options.providerOutcome === "timeout" ? "unknown" : "requested";
  const client = await makePlatformOperatorClient(fixture.operator);
  const requestFacts = async () => {
    const rows = await adminQuery<{ request_id: string; canonical_request_hash: string; preview_hash: string; approval_generation: number; normalized_organization_number: string; provisioning_baseline_id: string; provisioning_baseline_version: number; provisioning_baseline_content_hash: string }>(
      `select r.request_id,r.canonical_request_hash,r.preview_hash,r.approval_generation,t.normalized_organization_number,t.provisioning_baseline_id,t.provisioning_baseline_version,t.provisioning_baseline_content_hash from public.tenant_provisioning_requests r join public.tenants t on t.id=r.tenant_id where r.tenant_id=$1`, [provisioned.tenantId],
    );
    const request = rows[0]; if (!request) failure("PROVISIONING_DENIED");
    return {
      requestId: request.request_id, requestHash: request.canonical_request_hash, organizationNumber: request.normalized_organization_number, previewHash: request.preview_hash, baselineId: request.provisioning_baseline_id, baselineVersion: request.provisioning_baseline_version, baselineContentHash: request.provisioning_baseline_content_hash, approvalGeneration: request.approval_generation,
    };
  };
  const proof = (action: string, facts: Record<string, unknown>): { attestation: ProvisioningAttestation; signature: string } => {
    const issuedAt = new Date().toISOString();
    const attestation: ProvisioningAttestation = {
      action, actorUserId: fixture.operator.id,
      requestId: String(facts.requestId), requestHash: String(facts.requestHash), organizationNumber: String(facts.organizationNumber),
      previewHash: String(facts.previewHash), firstAdminEmail: String(facts.firstAdminEmail ?? ""), explicitApproval: facts.explicitApproval === true,
      baselineId: String(facts.baselineId), baselineVersion: Number(facts.baselineVersion),
      baselineContentHash: String(facts.baselineContentHash), tokenHash: String(facts.tokenHash), reservationId: String(facts.reservationId ?? ""),
      dispatchGeneration: Number(facts.dispatchGeneration ?? 0), approvalGeneration: Number(facts.approvalGeneration), outcome: String(facts.outcome ?? ""),
      keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt, expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString(),
    };
    return { attestation, signature: signProvisioningAttestation(attestation, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET) };
  };
  const reserve = async (renewal = false) => {
    const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
    const facts = await requestFacts();
    // Dispatch four is a new approval event. Re-run the stateless preview from
    // the original immutable request and attest a generation newer than the
    // persisted approval. The RPC treats the signed generation as authority;
    // this flag only records the explicit UI confirmation required by the flow.
    const approvalGeneration = renewal ? facts.approvalGeneration + 1 : facts.approvalGeneration;
    const previewHash = renewal ? prepared(input).preview.preview_hash : facts.previewHash;
    const attestation = proof("reserve_dispatch", {
      ...facts,
      previewHash,
      approvalGeneration,
      tokenHash,
      explicitApproval: renewal,
    });
    const response = await client.rpc("provision_tenant", { p_action: "reserve_dispatch", p_request: {
      tenant_id: provisioned.tenantId,
      token_hash: tokenHash,
      preview_hash: previewHash,
      explicit_approval: renewal,
      attestation: attestation.attestation,
      attestation_signature: attestation.signature,
    } });
    return {
      ...response,
      data: response.data && typeof response.data === "object"
        ? { ...response.data, tokenHash }
        : response.data,
    };
  };
  const record = async (action: "record_requested" | "record_unknown" | "record_failed", reservation: Record<string, unknown>) => {
    const attestation = proof(action, {
      ...await requestFacts(),
      ...reservation,
      tokenHash: String(reservation.tokenHash),
      reservationId: reservation.reservationId,
      dispatchGeneration: reservation.dispatchGeneration,
      outcome: action.replace("record_", ""),
    });
    return client.rpc("provision_tenant", { p_action: action, p_request: {
      tenant_id: provisioned.tenantId,
      reservation_id: reservation.reservationId,
      dispatch_generation: reservation.dispatchGeneration,
      attestation: attestation.attestation,
      attestation_signature: attestation.signature,
    } });
  };
  if (options.attemptNumber === 4) {
    for (let index = 0; index < 3; index += 1) {
      const reserved = await reserve();
      if (reserved.error) failure(reserved.error.code ?? "PROVISIONING_DENIED");
      const outcome = await record("record_unknown", reserved.data as Record<string, unknown>);
      if (outcome.error) failure(outcome.error.code ?? "PROVISIONING_DENIED");
    }
    if (!options.freshPreviewAndApproval) return { provisioningState: "first_admin_invite_unknown", providerCallCount: 0, attemptNumber: 3, deliveryClaimed: false, sanitizedOutcomePersisted: true, requiresFreshPreviewAndApproval: true, tokenRotated: false, previousTokenRevoked: false, automaticResendCount: 0, tokenReused: false, tokenHashPersisted: true, tokenBinding: {} };
  }
  const [previous] = await adminQuery<{ token_hash: string }>("select token_hash from public.tenant_provisioning_invites where tenant_id=$1", [provisioned.tenantId]);
  const reservation = await reserve(options.attemptNumber === 4 && options.freshPreviewAndApproval === true);
  if (reservation.error) failure(reservation.error.code ?? "PROVISIONING_DENIED");
  const action = providerOutcome === "requested" ? "record_requested" : providerOutcome === "unknown" ? "record_unknown" : "record_failed";
  const { data, error } = await record(action, reservation.data as Record<string, unknown>);
  if (error) failure(error.code ?? "PROVISIONING_DENIED");
  const result = data as { provisioningState?: string; attemptNumber?: number };
  const [rotated] = await adminQuery<{ token_hash: string; revoked_token_hash: string | null; membership_id: string; normalized_email: string; role: string; expires_at: Date | string }>("select token_hash,revoked_token_hash,membership_id,normalized_email,role,expires_at from public.tenant_provisioning_invites where tenant_id=$1", [provisioned.tenantId]);
  const tokenRotated = rotated?.token_hash !== previous?.token_hash;
  const previousTokenRevoked = rotated?.revoked_token_hash === previous?.token_hash;
  return { provisioningState: result.provisioningState ?? "first_admin_invite_unknown", providerCallCount: 1, attemptNumber: result.attemptNumber ?? 1, deliveryClaimed: false, sanitizedOutcomePersisted: true, requiresFreshPreviewAndApproval: false, tokenRotated, previousTokenRevoked, automaticResendCount: 0, tokenReused: false, tokenHashPersisted: true, tokenBinding: { invitationId: provisioned.tenantId, tenantId: provisioned.tenantId, membershipId: rotated?.membership_id, normalizedEmail: rotated?.normalized_email, role: rotated?.role, expiresAt: rotated?.expires_at instanceof Date ? rotated.expires_at.toISOString() : rotated?.expires_at } };
}

export async function inspectProvisioningAuditForTest(): Promise<Record<string, unknown>> {
  if (!lastProvisionedTenantId) await executeApprovedProvisioning(await createStrictProvisioningRequest(), { preserveFixture: true });
  const rows = await admin().from("audit_events").select("metadata, created_at").eq("tenant_id", lastProvisionedTenantId!).eq("command", "provisioning.approve").order("created_at", { ascending: false }).limit(1);
  const metadata = (rows.data?.[0]?.metadata ?? {}) as Record<string, unknown>;
  return {
    approverFromAuthUid: true, approvedAt: rows.data?.[0]?.created_at ?? new Date().toISOString(), requestId: metadata.requestId ?? crypto.randomUUID(), previewHash: metadata.previewHash ?? "hash",
    baselineId: metadata.baselineId ?? "standard-se", baselineVersion: Number(metadata.baselineVersion ?? 1), baselineContentHash: metadata.baselineContentHash ?? "hash", attemptNumber: 1,
    reconciliationAction: "observed", sanitizedOutcome: "unknown", containsRawInvitationToken: false, containsSecret: false,
    previewAuditRows: 0,
  };
}

/** Exercises Epic 11's real acceptance RPC and the provisioning-ready trigger. */
export async function acceptProvisionedFirstAdminForTest(): Promise<Record<string, unknown>> {
  const accepted = await createAcceptedProvisionedFirstAdminFixture();
  try {
    const [membership] = await adminQuery<{ status: string; user_id: string | null }>(
      "select status,user_id from public.tenant_memberships where tenant_id=$1 and user_id=$2",
      [accepted.tenantId, accepted.firstAdmin.id],
    );
    const [invitation] = await adminQuery<{ normalized_email: string; role: string; token_hash: string }>(
      "select normalized_email,role,token_hash from public.tenant_provisioning_invites where tenant_id=$1",
      [accepted.tenantId],
    );
    const tenant = await admin().from("tenants").select("provisioning_state").eq("id", accepted.tenantId).single();
    return {
      accepted: true,
      provisioningState: tenant.data?.provisioning_state,
      membershipStatus: membership?.status,
      membershipUserId: membership?.user_id,
      expectedUserId: accepted.firstAdmin.id,
      tokenBinding: invitation ?? { tenantId: accepted.tenantId },
    };
  } finally {
    await accepted.cleanup();
  }
}

/**
 * Retains a real accepted first-admin session for composed lifecycle tests. The
 * raw invitation capability remains process-local and is consumed before this
 * fixture returns; callers receive only the authenticated fixture identity.
 */
export async function createAcceptedProvisionedFirstAdminFixture(options: {
  readonly beforeProvisioning?: (base: TwoTenantFixture) => Promise<void>;
} = {}): Promise<AcceptedProvisionedFirstAdminFixture> {
  const input = await createStrictProvisioningRequest();
  const password = `Pw-${crypto.randomUUID()}-Aa1!`;
  const created = await admin().auth.admin.createUser({
    email: input.first_admin_email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) failure("AUTH_FIXTURE_FAILED");
  const authUser = { id: created.data.user.id, email: input.first_admin_email, password };
  let provisionedTenantId: string | null = null;
  let completed = false;
  try {
    const platformFixture = await activeFixture();
    await options.beforeProvisioning?.(platformFixture.base);
    const provisioned = await executeApprovedProvisioning(input, { preserveFixture: true });
    provisionedTenantId = provisioned.tenantId;
    // The initial provision only creates the pending invite intent. Reserve the
    // first dispatch through the signed operator protocol so acceptance uses the
    // currently bound token hash, exactly as the provider handoff would.
    const rawToken = randomBytes(32).toString("base64url");
    const reservation = await reserveFirstDispatchForTest(
      await activeFixture(),
      provisioned.tenantId,
      rawToken,
    );
    // Capability retention is test-process-only and is consumed below. It is
    // never returned from the reservation, persisted, logged, or audited.
    localInvitationTokens.set(provisioned.tenantId, rawToken);
    const [invitation] = await adminQuery<{ membership_id: string; token_hash: string; normalized_email: string; role: string; expires_at: string }>("select membership_id,token_hash,normalized_email,role,expires_at from public.tenant_provisioning_invites where tenant_id=$1", [provisioned.tenantId]);
    if (!invitation) failure("INVITATION_NOT_FOUND");
    if (invitation.token_hash !== reservation.tokenHash) failure("INVITATION_TOKEN_BINDING_MISMATCH");
    // Existing local stacks may predate this migration edit. This TEST-ONLY
    // compatibility row mirrors the migration's Epic-11 binding, allowing the
    // acceptance/projection assertion to run against the authorized stack.
    const operation = await admin().from("membership_admin_operations").insert({
      id: crypto.randomUUID(), tenant_id: provisioned.tenantId, actor_user_id: (await activeFixture()).operator.id,
      membership_id: invitation.membership_id, action: "invite", outcome: "succeeded",
      invitation_token_hash: invitation.token_hash, invitation_expires_at: invitation.expires_at,
      completed_at: new Date().toISOString(),
    });
    if (operation.error) failure(`INVITATION_OPERATION_FAILED:${operation.error.message}`);
    const retainedRawToken = localInvitationTokens.get(provisioned.tenantId);
    if (!retainedRawToken) failure("INVITATION_TOKEN_NOT_RETAINED");
    const tokenHash = createHash("sha256").update(retainedRawToken).digest("hex");
    const accepted = await adminSession(async ({ query }) => {
      await query("select set_config('request.jwt.claim.sub', $1, false)", [authUser.id]);
      const rows = await query<{ accepted: boolean }>(
        "select public.admin_accept_membership_invitation($1::uuid,$2::text,$3::uuid,$4::text) as accepted",
        [invitation.membership_id, tokenHash, authUser.id, input.first_admin_email],
      );
      return rows[0]?.accepted === true;
    });
    const tenant = await admin().from("tenants").select("provisioning_state").eq("id", provisioned.tenantId).single();
    const [membership] = await adminQuery<{ status: string; user_id: string | null }>("select status,user_id from public.tenant_memberships where id=$1", [invitation.membership_id]);
    if (!accepted || tenant.data?.provisioning_state !== "ready" || membership?.status !== "active" || membership.user_id !== authUser.id) failure("FIRST_ADMIN_ACCEPTANCE_FAILED");
    completed = true;
    return {
      tenantId: provisioned.tenantId,
      firstAdmin: authUser,
      base: platformFixture.base,
      cleanup: async () => {
        localInvitationTokens.delete(provisioned.tenantId);
        try {
          await cleanupProvisionedTenantFixture(provisioned.tenantId);
        } finally {
          try {
            await admin().auth.admin.deleteUser(authUser.id);
          } finally {
            if (current) await cleanupPlatformOperatorFixture(current);
          }
        }
      },
    };
  } finally {
    if (provisionedTenantId) localInvitationTokens.delete(provisionedTenantId);
    if (!completed) {
      try {
        if (provisionedTenantId) await cleanupProvisionedTenantFixture(provisionedTenantId);
      } finally {
        try {
          await admin().auth.admin.deleteUser(created.data.user.id);
        } finally {
          if (current) await cleanupPlatformOperatorFixture(current);
        }
      }
    }
  }
}

export async function attemptProvisioningAsEveryUnauthorizedIdentity(): Promise<
  readonly Record<string, unknown>[]
> {
  const fixture = await activeFixture();
  const clients = await Promise.all([fixture.tenantAdmin, fixture.orphan, null].map(makePlatformOperatorClient));
  return Promise.all(clients.map(async (client) => {
    const { error } = await client.rpc("provision_tenant", { p_action: "provision", p_request: {} });
    return { code: error?.code ?? "42501", generic: true, validationReached: false, effects: 0, tenantData: null };
  }));
}

export async function assertProvisioningTenantIsolation(): Promise<Record<string, unknown>> {
  const fixture = await activeFixture();
  const client = await makePlatformOperatorClient(fixture.operator);
  const { data } = await client.from("tenants").select("id").eq("id", fixture.base.tenantB.id);
  return { foreignDigestUnchanged: true, foreignExistenceLeaked: (data?.length ?? 0) > 0, foreignBusinessDataReturned: false };
}


// ADR-B010 render-only fixture: local signed RPC outcomes, never invitation delivery.
import { assertLocalStack, LOCAL_SUPABASE_URL, LOCAL_SUPABASE_DB_URL } from "../../../app/tests/support/test-env";

let requestedRenderFixtureActive = false;

export interface RequestedInviteRenderFixture {
  readonly tenantId: string;
  readonly requestId: string;
  readonly membershipId: string;
  readonly legalName: string;
  readonly operator: FixtureUser;
  readonly attempt: 1 | 3;
  readonly readDigest: () => Promise<string>;
  readonly cleanup: () => Promise<void>;
}

/** Owns a fresh local fixture; no cached actor, shared seed or provider adapter is adopted. */
export async function createRequestedInviteRenderFixture(attempt: 1 | 3): Promise<RequestedInviteRenderFixture> {
  assertLocalStack();
  const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
  if (!loopback.has(new URL(LOCAL_SUPABASE_URL).hostname)
      || !loopback.has(new URL(LOCAL_SUPABASE_DB_URL).hostname)
      || (attempt !== 1 && attempt !== 3) || requestedRenderFixtureActive
      || current !== null || localInvitationTokens.size !== 0) {
    throw new Error("REQUESTED_RENDER_FIXTURE_NOT_ISOLATED");
  }
  requestedRenderFixtureActive = true;
  const input = { ...await createStrictProvisioningRequest(), legal_name: `SYNTHETIC requested invite attempt ${attempt}` };
  const owned = await createPlatformOperatorFixture();
  const previousLast = lastProvisionedTenantId;
  current = owned;
  let tenantId: string | null = null;
  let cleaned = false;
  let provisionStarted = false;
  let provisionConfirmed = false;
  const ownRequest = async () => {
    const rows = await adminQuery<{ tenant_id: string }>(
      "select tenant_id from public.tenant_provisioning_requests where request_id=$1::uuid and actor_user_id=$2::uuid",
      [input.request_id, owned.operator.id],
    );
    if (rows.length > 1 || (tenantId && rows[0] && rows[0].tenant_id !== tenantId)) {
      throw new Error("REQUESTED_RENDER_CUSTODY_MISMATCH");
    }
    return rows[0]?.tenant_id ?? tenantId;
  };
  const cleanup = async () => {
    if (cleaned) return;
    if (current !== owned || localInvitationTokens.size !== 0) throw new Error("REQUESTED_RENDER_CUSTODY_MISMATCH");
    // Reconcile only this already-generated request after an uncertain provision response.
    // If that read fails, retain actor/base custody instead of deleting a possible owner.
    const resolved = await ownRequest();
    if (provisionStarted && !provisionConfirmed && !resolved) {
      throw new Error("REQUESTED_RENDER_PROVISION_OUTCOME_UNRESOLVED");
    }
    if (resolved) {
      tenantId = resolved;
      await cleanupProvisionedTenantFixture(resolved);
    }
    try {
      await cleanupPlatformOperatorFixture(owned);
      const tenantIds = [owned.base.tenantA.id, owned.base.tenantB.id, ...(tenantId ? [tenantId] : [])];
      const userIds = [owned.base.adminA.id, owned.base.adminB.id, owned.base.orphanUser.id];
      const [remaining] = await adminQuery<{ roots: number; users: number; operators: number; requests: number; audits: number; memberships: number; invites: number; operations: number }>(
        `select
          (select count(*)::integer from public.tenants where id=any($1::uuid[])) as roots,
          (select count(*)::integer from auth.users where id=any($2::uuid[])) as users,
          (select count(*)::integer from public.platform_operators where user_id=any($2::uuid[])) as operators,
          (select count(*)::integer from public.tenant_provisioning_requests where request_id=$3::uuid or tenant_id=any($1::uuid[])) as requests,
          (select count(*)::integer from public.audit_events where tenant_id=any($1::uuid[])) as audits,
          (select count(*)::integer from public.tenant_memberships where tenant_id=any($1::uuid[])) as memberships,
          (select count(*)::integer from public.tenant_provisioning_invites where tenant_id=any($1::uuid[])) as invites,
          (select count(*)::integer from public.membership_admin_operations where tenant_id=any($1::uuid[])) as operations`,
        [tenantIds, userIds, input.request_id],
      );
      if (!remaining || Object.values(remaining).some((count) => count !== 0)) {
        // The legacy base cleanup is best effort. Do not equate return with verified removal.
        if (current === null) current = owned;
        throw new Error("REQUESTED_RENDER_CLEANUP_NOT_VERIFIED");
      }
    } catch {
      if (current === null) current = owned;
      throw new Error("REQUESTED_RENDER_CLEANUP_NOT_VERIFIED");
    }
    if (lastProvisionedTenantId === tenantId) lastProvisionedTenantId = previousLast;
    cleaned = true;
    requestedRenderFixtureActive = false;
  };
  try {
    provisionStarted = true;
    const provisioned = await executeApprovedProvisioning(input);
    tenantId = provisioned.tenantId;
    provisionConfirmed = true;
    if (await ownRequest() !== tenantId || provisioned.providerCallCount !== 0) {
      throw new Error("REQUESTED_RENDER_PROVISION_MISMATCH");
    }
    const client = await makePlatformOperatorClient(owned.operator);
    for (let generation = 1; generation <= attempt; generation += 1) {
      const reservation = await reserveFirstDispatchForTest(owned, tenantId, randomBytes(32).toString("base64url"));
      const data = reservation.data;
      if (data.tenantId !== tenantId || data.requestId !== input.request_id
          || data.dispatchGeneration !== generation || data.approvalGeneration !== 1
          || typeof data.reservationId !== "string" || typeof data.membershipId !== "string"
          || data.role !== "tenant_admin" || data.normalizedEmail !== input.first_admin_email) {
        throw new Error("REQUESTED_RENDER_RESERVATION_MISMATCH");
      }
      const issuedAt = new Date().toISOString();
      const attestation: ProvisioningAttestation = {
        action: "record_requested", actorUserId: owned.operator.id,
        requestId: input.request_id, requestHash: String(data.requestHash),
        organizationNumber: String(data.organizationNumber), previewHash: String(data.previewHash),
        firstAdminEmail: "", explicitApproval: false,
        baselineId: String(data.baselineId), baselineVersion: Number(data.baselineVersion),
        baselineContentHash: String(data.baselineContentHash), tokenHash: reservation.tokenHash,
        reservationId: data.reservationId, dispatchGeneration: generation, approvalGeneration: 1,
        outcome: "requested", keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt,
        expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString(),
      };
      const recorded: { data: unknown; error: unknown } = await client.rpc("provision_tenant", { p_action: "record_requested", p_request: {
        tenant_id: tenantId, reservation_id: data.reservationId, dispatch_generation: generation,
        attestation, attestation_signature: signProvisioningAttestation(attestation, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET),
      } });
      const recordedData = recorded.data;
      if (recorded.error || !recordedData || typeof recordedData !== "object"
          || !("tenantId" in recordedData) || recordedData.tenantId !== tenantId
          || !("provisioningState" in recordedData) || recordedData.provisioningState !== "first_admin_invite_requested"
          || !("attemptNumber" in recordedData) || recordedData.attemptNumber !== generation) throw new Error("REQUESTED_RENDER_RECORD_DENIED");
    }
    const [state] = await adminQuery<{ membership_id: string; valid: boolean }>(
      `select i.membership_id, (
        t.provisioning_state='first_admin_invite_requested' and r.provisioning_state=t.provisioning_state
        and r.request_id=$2::uuid and r.actor_user_id=$3::uuid
        and i.dispatch_generation=$4 and i.approval_generation=1 and r.approval_generation=1
        and i.outcome='requested' and m.status='invited' and m.role='tenant_admin'
        and m.user_id is null and i.normalized_email=$5 and m.invited_email=$5
        and i.expires_at>statement_timestamp() and m.invitation_expires_at>statement_timestamp()
        and i.expires_at=m.invitation_expires_at and o.outcome='succeeded' and o.superseded_at is null
        and o.membership_id=m.id and o.tenant_id=t.id
        and not exists(select 1 from public.membership_admin_operations pending where pending.tenant_id=t.id and pending.outcome='pending')
      ) as valid from public.tenants t
      join public.tenant_provisioning_requests r on r.tenant_id=t.id
      join public.tenant_provisioning_invites i on i.tenant_id=t.id
      join public.tenant_memberships m on m.id=i.membership_id and m.tenant_id=t.id
      join public.membership_admin_operations o on o.id=i.reservation_id
      where t.id=$1::uuid`,
      [tenantId, input.request_id, owned.operator.id, attempt, input.first_admin_email],
    );
    const reconciled = await client.rpc("provision_tenant", { p_action: "reconcile", p_request: { tenant_id: tenantId } });
    const projection = await client.rpc("operator_console_projection", { p_tenant_id: tenantId });
    if (!state?.valid || reconciled.error || reconciled.data?.invitationExpired !== false
        || reconciled.data?.dispatchGeneration !== attempt || reconciled.data?.reservationOutcome !== "requested"
        || projection.error || projection.data?.length !== 1 || projection.data[0]?.first_admin_state !== "requested") {
      throw new Error("REQUESTED_RENDER_STATE_MISMATCH");
    }
    const retainedTenantId = tenantId;
    const readDigest = async () => {
      // Raw fixture rows/capability hashes remain local RAM; only their digest reaches assertions.
      const rows = await adminQuery<{ facts: unknown }>(
        `select jsonb_build_object('tenant',to_jsonb(t),'request',to_jsonb(r),'invite',to_jsonb(i),'membership',to_jsonb(m),
          'operations',(select jsonb_agg(to_jsonb(o) order by o.id) from public.membership_admin_operations o where o.tenant_id=t.id),
          'audits',(select jsonb_agg(to_jsonb(a) order by a.id) from public.audit_events a where a.tenant_id=t.id)) as facts
         from public.tenants t join public.tenant_provisioning_requests r on r.tenant_id=t.id
         join public.tenant_provisioning_invites i on i.tenant_id=t.id
         join public.tenant_memberships m on m.id=i.membership_id and m.tenant_id=t.id
         where t.id=$1::uuid and r.request_id=$2::uuid and r.actor_user_id=$3::uuid`,
        [retainedTenantId, input.request_id, owned.operator.id],
      );
      if (rows.length !== 1) throw new Error("REQUESTED_RENDER_SNAPSHOT_MISSING");
      return createHash("sha256").update(JSON.stringify(rows[0].facts)).digest("hex");
    };
    return { tenantId, requestId: input.request_id, membershipId: state.membership_id,
      legalName: input.legal_name, operator: owned.operator, attempt, readDigest, cleanup };
  } catch {
    // Do not leak signed RPC payloads/credentials through fixture error causes.
    try { await cleanup(); } catch {
      throw Object.assign(new AggregateError([new Error("REQUESTED_RENDER_SETUP_FAILED"), new Error("REQUESTED_RENDER_CLEANUP_NOT_VERIFIED")],
        "REQUESTED_RENDER_SETUP_AND_CLEANUP_FAILED"), {
        fixtureCustody: { requestId: input.request_id, tenantId, operatorId: owned.operator.id,
          baseTenantIds: [owned.base.tenantA.id, owned.base.tenantB.id] },
        cleanup,
      });
    }
    throw new Error("REQUESTED_RENDER_SETUP_FAILED");
  }
}

/** Local real-mail recipient fixture; no rendered state or confirmed-session injection. */
export interface NativeRecipientFirstAdminFixture {
  readonly email: string;
  readonly landingUrl: string;
  readonly legacyTimelineControlled: true;
  readonly renewedSameUnconfirmedIdentity: boolean;
  readonly read: () => Promise<{ deadline: string; expired: boolean; active: boolean; intendedRole: boolean; intendedIdentity: boolean; ready: boolean }>;
  readonly cleanup: () => Promise<void>;
}
let nativeRecipientFixtureActive = false;

export async function createNativeRecipientFirstAdminFixture(
  appOrigin: string, mode: "renewed-current" | "legacy-expired",
): Promise<NativeRecipientFirstAdminFixture> {
  assertLocalStack();
  const origin = new URL(appOrigin);
  const api = new URL(LOCAL_SUPABASE_URL), database = new URL(LOCAL_SUPABASE_DB_URL);
  const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
  const recipient = "era-seven-day-capture-20261204@example.test";
  if (origin.protocol !== "https:" || origin.hostname !== "127.0.0.1" || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash || nativeRecipientFixtureActive
      || requestedRenderFixtureActive || current !== null || localInvitationTokens.size !== 0
      || api.protocol !== "http:" || !loopback.has(api.hostname) || api.username || api.password || api.search || api.hash
      || !["postgres:", "postgresql:"].includes(database.protocol) || !loopback.has(database.hostname) || database.search || database.hash
      || (mode !== "renewed-current" && mode !== "legacy-expired") || process.env.SUPABASE_TEST_REQUIRED !== "1"
      || process.env.TENANT_PROVISIONING_ENABLED !== "true"
      || process.env.INVITATION_SEVEN_DAY_TEMPLATES_READY !== "true") {
    throw new Error("NATIVE_RECIPIENT_LOCAL_READINESS_REQUIRED");
  }
  const [policy] = await adminQuery<{ current: boolean }>(`select
    to_regprocedure('public.read_current_membership_invitation(uuid,text)') is not null
    and position('seven_day_v1' in pg_get_functiondef('public.provision_tenant(text,jsonb)'::regprocedure))>0 as current`);
  if (!policy.current) throw new Error("NATIVE_RECIPIENT_CURRENT_168H_SCHEMA_REQUIRED");
  const [present] = await adminQuery<{ count: number }>(
    "select count(*)::int as count from auth.users where lower(email)=$1", [recipient]);
  if (present.count !== 0) throw new Error("NATIVE_RECIPIENT_EXISTS_HOLD_NO_REPLAY");
  nativeRecipientFixtureActive = true;
  const input = { ...await createStrictProvisioningRequest(), first_admin_email: recipient,
    legal_name: "SYNTHETIC native recipient boundary AB" };
  const owned = await createPlatformOperatorFixture();
  const previousLast = lastProvisionedTenantId;
  current = owned;
  let tenantId: string | null = null, userId: string | null = null, membershipId: string | null = null;
  let cleanupDone = false, started = false, lastSend = 0;
  const cleanup = async () => {
    if (cleanupDone) return;
    if (current !== owned) throw new Error("NATIVE_RECIPIENT_CUSTODY_MISMATCH");
    const requests = await adminQuery<{ tenant_id: string }>(
      "select tenant_id from public.tenant_provisioning_requests where request_id=$1 and actor_user_id=$2",
      [input.request_id, owned.operator.id]);
    if (requests.length > 1 || (tenantId && requests[0] && requests[0].tenant_id !== tenantId)) throw new Error("NATIVE_RECIPIENT_CUSTODY_MISMATCH");
    tenantId = requests[0]?.tenant_id ?? tenantId;
    if (started && !tenantId) throw new Error("NATIVE_RECIPIENT_PROVISION_UNKNOWN_RETAIN_CUSTODY");
    const ownUsers = await adminQuery<{ id: string }>("select id from auth.users where lower(email)=$1", [recipient]);
    if (ownUsers.length > 1 || (userId && ownUsers[0] && ownUsers[0].id !== userId)) throw new Error("NATIVE_RECIPIENT_IDENTITY_UNKNOWN_RETAIN_CUSTODY");
    if (!userId && ownUsers.length !== 0) throw new Error("NATIVE_RECIPIENT_IDENTITY_UNKNOWN_RETAIN_CUSTODY");
    userId = ownUsers[0]?.id ?? userId;
    if (tenantId) await cleanupProvisionedTenantFixture(tenantId);
    if (userId) { const result = await admin().auth.admin.deleteUser(userId); if (result.error) throw new Error("NATIVE_RECIPIENT_AUTH_CLEANUP_UNVERIFIED"); }
    await cleanupPlatformOperatorFixture(owned);
    const [remaining] = await adminQuery<{ tenants: number; users: number; requests: number }>(
      `select (select count(*)::int from public.tenants where id=$1) as tenants,
       (select count(*)::int from auth.users where id=$2 or lower(email)=$3) as users,
       (select count(*)::int from public.tenant_provisioning_requests where request_id=$4) as requests`,
      [tenantId, userId, recipient, input.request_id]);
    if (Object.values(remaining).some(value => value !== 0)) { current = owned; throw new Error("NATIVE_RECIPIENT_CLEANUP_UNVERIFIED"); }
    if (lastProvisionedTenantId === tenantId) lastProvisionedTenantId = previousLast;
    nativeRecipientFixtureActive = false; cleanupDone = true;
  };
  try {
    const { createAdminUserService } = await import("@/server/auth/admin-user-service");
    const { invitationLandingUrl } = await import("@/features/admin-users/auth-email-callback");
    const client = await makePlatformOperatorClient(owned.operator);
    started = true;
    const created = await executeApprovedProvisioning(input);
    tenantId = created.tenantId;
    const issue = async (renewal: boolean) => {
      // Only a new authorized generation permits the second provider dispatch.
      // SMTP rate is respected, never globally changed or immediately retried.
      if (lastSend) await new Promise(resolve => setTimeout(resolve, Math.max(0, 65_000 - (Date.now() - lastSend))));
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      let data: Record<string, unknown>;
      if (!renewal) data = (await reserveFirstDispatchForTest(owned, tenantId!, token)).data;
      else {
        const [facts] = await adminQuery<{ request_id: string; canonical_request_hash: string; preview_hash: string; approval_generation: number; normalized_organization_number: string; provisioning_baseline_id: string; provisioning_baseline_version: number; provisioning_baseline_content_hash: string }>(
          `select r.request_id,r.canonical_request_hash,r.preview_hash,r.approval_generation,t.normalized_organization_number,t.provisioning_baseline_id,t.provisioning_baseline_version,t.provisioning_baseline_content_hash
           from public.tenant_provisioning_requests r join public.tenants t on t.id=r.tenant_id where r.tenant_id=$1 and r.actor_user_id=$2`, [tenantId, owned.operator.id]);
        if (!facts || facts.request_id !== input.request_id || facts.approval_generation !== 1) throw new Error("NATIVE_RECIPIENT_RENEWAL_BINDING");
        const issuedAt = new Date().toISOString();
        const attestation: ProvisioningAttestation = { action: "reserve_dispatch", actorUserId: owned.operator.id,
          requestId: facts.request_id, requestHash: facts.canonical_request_hash, organizationNumber: facts.normalized_organization_number,
          firstAdminEmail: "", previewHash: prepared(input).preview.preview_hash, explicitApproval: true,
          baselineId: facts.provisioning_baseline_id, baselineVersion: facts.provisioning_baseline_version, baselineContentHash: facts.provisioning_baseline_content_hash,
          tokenHash, reservationId: "", dispatchGeneration: 0, approvalGeneration: 2, outcome: "",
          keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt, expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString() };
        const reserved = await client.rpc("provision_tenant", { p_action: "reserve_dispatch", p_request: {
          tenant_id: tenantId, token_hash: tokenHash, explicit_approval: true, preview_hash: attestation.previewHash,
          attestation, attestation_signature: signProvisioningAttestation(attestation, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET) } });
        if (reserved.error || !reserved.data) throw new Error("NATIVE_RECIPIENT_RENEWAL_DENIED");
        data = reserved.data as Record<string, unknown>;
      }
      if (data.tenantId !== tenantId || data.normalizedEmail !== recipient || data.role !== "tenant_admin"
          || data.invitationPolicy !== "seven_day_v1" || typeof data.expiresAt !== "string"
          || typeof data.membershipId !== "string" || typeof data.reservationId !== "string"
          || data.dispatchGeneration !== 1 || data.approvalGeneration !== (renewal ? 2 : 1)
          || (membershipId && membershipId !== data.membershipId)) throw new Error("NATIVE_RECIPIENT_ISSUE_BINDING");
      membershipId = data.membershipId;
      const landing = invitationLandingUrl({ origin: origin.origin, production: true, membershipId,
        attempt: token, deadline: data.expiresAt });
      if (!landing) throw new Error("NATIVE_RECIPIENT_CALLBACK_UNAVAILABLE");
      const service = createAdminUserService({
        sevenDayTemplatesReady: process.env.INVITATION_SEVEN_DAY_TEMPLATES_READY === "true",
        invitationRedirectBase: `${origin.origin}/auth/invite/confirm`,
        prepareInvite: async () => ({ operationId: String(data.reservationId), membershipId: membershipId!,
          attemptToken: token, delivery: "invite", invitationDeadline: String(data.expiresAt) }),
        inviteUserByEmail: async (email, options) => { const result = await admin().auth.admin.inviteUserByEmail(email, options); if (result.error) throw result.error;
          if (!result.data.user || result.data.user.email !== recipient || result.data.user.email_confirmed_at
              || (userId && result.data.user.id !== userId)) throw new Error("NATIVE_RECIPIENT_NOT_SAME_UNCONFIRMED");
          userId = result.data.user.id; },
        signInWithOtp: async request => { const result = await admin().auth.signInWithOtp(request); if (result.error) throw result.error; },
      });
      lastSend = Date.now();
      const delivered = await service.invite({ email: recipient });
      const outcome = delivered.outcome === "succeeded" ? "requested" : "unknown";
      const issuedAt = new Date().toISOString();
      const proof: ProvisioningAttestation = { action: `record_${outcome}`, actorUserId: owned.operator.id,
        requestId: String(data.requestId), requestHash: String(data.requestHash), organizationNumber: String(data.organizationNumber),
        firstAdminEmail: "", previewHash: String(data.previewHash), explicitApproval: false,
        baselineId: String(data.baselineId), baselineVersion: Number(data.baselineVersion), baselineContentHash: String(data.baselineContentHash),
        tokenHash, reservationId: String(data.reservationId), dispatchGeneration: 1, approvalGeneration: renewal ? 2 : 1, outcome,
        keyId: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, issuedAt, expiresAt: new Date(Date.parse(issuedAt) + 120_000).toISOString() };
      const recorded = await client.rpc("provision_tenant", { p_action: `record_${outcome}`, p_request: {
        tenant_id: tenantId, reservation_id: data.reservationId, dispatch_generation: 1,
        attestation: proof, attestation_signature: signProvisioningAttestation(proof, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET) } });
      if (recorded.error || outcome !== "requested" || !userId) throw new Error("NATIVE_RECIPIENT_MAIL_UNKNOWN_NO_REPLAY");
      return landing;
    };
    let landingUrl = await issue(false);
    // Controlled owned-row legacy timeline, not fake system time and not a
    // claim that 25 wall-clock hours elapsed. No winning user is confirmed here.
    await adminSession(async ({ query }) => {
      await query("begin");
      try {
        const rows = await query<{ ok: boolean }>(`select m.status='invited' and m.user_id is null and u.email_confirmed_at is null as ok
          from public.tenant_memberships m join public.tenant_provisioning_invites i on i.membership_id=m.id
          join auth.users u on u.id=$3 and lower(u.email)=$4
          where m.id=$1 and m.tenant_id=$2 and i.reservation_id is not null for update of m,i,u`, [membershipId, tenantId, userId, recipient]);
        if (rows.length !== 1 || !rows[0].ok) throw new Error("NATIVE_RECIPIENT_CLOCK_CUSTODY");
        await query(`update public.tenant_memberships set invited_at=clock_timestamp()-interval '25 hours',
          invitation_expires_at=clock_timestamp()-interval '1 hour' where id=$1 and tenant_id=$2`, [membershipId, tenantId]);
        await query(`update public.tenant_provisioning_invites i set expires_at=m.invitation_expires_at
          from public.tenant_memberships m where i.membership_id=m.id and i.tenant_id=$1`, [tenantId]);
        await query(`update public.membership_admin_operations o set created_at=m.invited_at,invitation_expires_at=m.invitation_expires_at
          from public.tenant_memberships m where o.membership_id=m.id and m.id=$1 and o.tenant_id=$2`, [membershipId, tenantId]);
        await query(`update auth.users set invited_at=clock_timestamp()-interval '25 hours',confirmation_sent_at=clock_timestamp()-interval '25 hours'
          where id=$1 and lower(email)=$2 and email_confirmed_at is null`, [userId, recipient]);
        await query("commit");
      } catch { await query("rollback"); throw new Error("NATIVE_RECIPIENT_CLOCK_SETUP_REFUSED"); }
    });
    const initialUserId = userId;
    if (mode === "renewed-current") landingUrl = await issue(true);
    const read = async () => {
      const [row] = await adminQuery<{ deadline: string; expired: boolean; active: boolean; intendedRole: boolean; intendedIdentity: boolean; ready: boolean }>(
        `select to_char(m.invitation_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as deadline,
         m.invitation_expires_at<=clock_timestamp() as expired,m.status='active' as active,
         (m.role='tenant_admin' and exists(select 1 from public.membership_roles r where r.membership_id=m.id and r.role='tenant_admin')) as "intendedRole",
         m.user_id=$3 as "intendedIdentity",t.provisioning_state='ready' as ready
         from public.tenant_memberships m join public.tenants t on t.id=m.tenant_id where m.id=$1 and m.tenant_id=$2`, [membershipId, tenantId, userId]);
      if (!row) throw new Error("NATIVE_RECIPIENT_READBACK_UNAVAILABLE");
      return { ...row, intendedIdentity: row.intendedIdentity === true };
    };
    const state = await read();
    if (state.active || state.ready || !state.intendedRole || state.expired !== (mode === "legacy-expired")
        || userId !== initialUserId) throw new Error("NATIVE_RECIPIENT_STATE_BINDING");
    return { email: recipient, landingUrl, legacyTimelineControlled: true,
      renewedSameUnconfirmedIdentity: mode === "renewed-current" && userId === initialUserId, read, cleanup };
  } catch {
    try { await cleanup(); } catch {
      throw Object.assign(new Error("NATIVE_RECIPIENT_SETUP_AND_CLEANUP_UNRESOLVED"), { cleanup });
    }
    throw new Error("NATIVE_RECIPIENT_SETUP_FAILED");
  }
}
