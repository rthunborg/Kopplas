import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test, type TestContext } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { projectConsoleRow, projectProvisioningConfirmation } from "@/features/operator-console/projection";
import { deriveWizardState } from "@/features/operator-console/wizard-state";
import { operatorPreviewGrantCryptoTestHooks, samePreviewGrantActor } from "@/server/provisioning/operator-preview-grant-crypto";
import { requestFromOperatorConsoleForm } from "@/features/operator-console/provisioning-request";
import { previewTenantProvisioning } from "@/server/commands/provisioning/provision-tenant";
import { resolvePlatformOperator } from "@/server/auth/resolve-platform-operator";

function signerCaseEnvironment(t: TestContext, overrides: Record<string, string | undefined> = {}) {
  const now = Date.now();
  const configuration = {
    caseId: "fb004f30-89aa-48f9-a841-ae9a1d4e4ae3",
    projectRef: "abcdefghijklmnopqrst",
    vercelProjectId: "prj_SyntheticPairing",
    gitSha: "3".repeat(40),
    environment: "production",
    keyId: "test_v1",
    caseNotBefore: new Date(now - 1000).toISOString(),
    caseExpiresAt: new Date(now + 300_000).toISOString(),
  };
  const values: Record<string, string | undefined> = {
    NODE_ENV: "production",
    TENANT_PROVISIONING_ENABLED: "false",
    TENANT_PROVISIONING_SIGNER_VERIFICATION_CASE: JSON.stringify(configuration),
    TENANT_PROVISIONING_ATTESTATION_KEY_ID: configuration.keyId,
    TENANT_PROVISIONING_ATTESTATION_HMAC_SECRET: "local-test-only-pairing-secret-with-32-bytes",
    NEXT_PUBLIC_SUPABASE_URL: `https://${configuration.projectRef}.supabase.co`,
    VERCEL_PROJECT_ID: configuration.vercelProjectId,
    VERCEL_GIT_COMMIT_SHA: configuration.gitSha,
    VERCEL_ENV: configuration.environment,
    VERCEL_DEPLOYMENT_ID: "dpl_SyntheticPairing",
    ...overrides,
  };
  const environment = process.env as Record<string, string | undefined>;
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, environment[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete environment[key]; else environment[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete environment[key]; else environment[key] = value;
    }
  });
  return configuration;
}

function pairingClient(t: TestContext, options: { allowed?: boolean; matched?: boolean; unavailable?: boolean; user?: boolean; wrongBinding?: boolean } = {}) {
  const calls: string[] = [];
  const receipts: unknown[][] = [];
  let envelope: { proof: Record<string, string>; signature: string } | undefined;
  t.mock.method(console, "info", (...args: unknown[]) => { receipts.push(args); });
  const client = {
    auth: { getUser: async () => ({ data: { user: options.user === false ? null : { id: "6494394c-f29f-4b6b-b604-8b2cff4bfbb4" } }, error: null }) },
    rpc: async (name: string, args?: { p_action: string; p_request: { proof: Record<string, string>; signature: string } }) => {
      calls.push(name);
      if (name === "is_platform_operator") return { data: options.allowed !== false, error: null };
      assert.equal(name, "provision_tenant");
      assert.equal(args?.p_action, "verify_signer_pairing");
      envelope = args!.p_request;
      const { caseId, projectRef, vercelProjectId, deploymentId, gitSha, environment, keyId, caseNotBefore, caseExpiresAt } = envelope.proof;
      return {
        data: { matched: options.matched !== false, caseId, projectRef, vercelProjectId, deploymentId: options.wrongBinding ? "dpl_Other" : deploymentId, gitSha, environment, keyId, caseNotBefore, caseExpiresAt },
        error: options.unavailable ? { message: "PRIVATE-PROVIDER-ERROR" } : null,
      };
    },
  } as unknown as SupabaseClient;
  return { client, calls, receipts, envelope: () => envelope };
}

test("[P0] ADR-B010 pairing verifies the signed dedicated envelope but keeps disabled operator access denied", async (t) => {
  const configuration = signerCaseEnvironment(t);
  const mock = pairingClient(t);
  assert.deepEqual(await resolvePlatformOperator({ client: mock.client }), { ok: false, code: "OPERATOR_ACCESS_DENIED" });
  assert.deepEqual(mock.calls, ["is_platform_operator", "provision_tenant"]);
  const envelope = mock.envelope()!;
  const proof = envelope.proof;
  assert.equal(proof.domain, "kopplas.provisioning.signer-pairing.v1");
  assert.equal(proof.actorUserId, "6494394c-f29f-4b6b-b604-8b2cff4bfbb4");
  assert.equal(proof.deploymentId, "dpl_SyntheticPairing");
  assert.ok(Date.parse(proof.expiresAt) - Date.parse(proof.issuedAt) <= 120_000);
  const fields = [proof.domain, proof.action, proof.actorUserId, proof.caseId, proof.projectRef,
    proof.vercelProjectId, proof.deploymentId, proof.gitSha, proof.environment, proof.keyId,
    proof.caseNotBefore, proof.caseExpiresAt, proof.issuedAt, proof.expiresAt];
  const expected = createHmac("sha256", process.env.TENANT_PROVISIONING_ATTESTATION_HMAC_SECRET!)
    .update(fields.map((value) => `${Buffer.byteLength(value, "utf8")}:${value}`).join(""), "utf8").digest("hex");
  assert.equal(envelope.signature, expected);
  assert.equal(mock.receipts.length, 1);
  assert.deepEqual(mock.receipts[0].slice(0, 1), ["tenant_provisioning_signer_verification"]);
  assert.deepEqual(Object.keys(mock.receipts[0][1] as object).sort(), ["result", ...Object.keys(configuration), "deploymentId", "observedAt"].sort());
  assert.equal((mock.receipts[0][1] as { result: string }).result, "MATCH");
  assert.doesNotMatch(JSON.stringify(mock.receipts), /local-test-only-pairing-secret|actorUserId|signature|domain|PRIVATE-PROVIDER/);
});

for (const options of [{ matched: false }, { unavailable: true }, { wrongBinding: true }]) {
  test(`[P0] ADR-B010 pairing retains generic denial and closed evidence for ${JSON.stringify(options)}`, async (t) => {
    signerCaseEnvironment(t);
    const mock = pairingClient(t, options);
    assert.deepEqual(await resolvePlatformOperator({ client: mock.client }), { ok: false, code: "OPERATOR_ACCESS_DENIED" });
    assert.equal((mock.receipts[0][1] as { result: string }).result, options.matched === false ? "MISMATCH" : "UNAVAILABLE");
    assert.doesNotMatch(JSON.stringify(mock.receipts), /PRIVATE-PROVIDER|signature|actorUserId|local-test-only/);
  });
}

for (const options of [{ allowed: false }, { user: false }]) {
  test(`[P0] ADR-B010 pairing requires the current authenticated allow-listed operator for ${JSON.stringify(options)}`, async (t) => {
    signerCaseEnvironment(t);
    const mock = pairingClient(t, options);
    assert.deepEqual(await resolvePlatformOperator({ client: mock.client }), { ok: false, code: "OPERATOR_ACCESS_DENIED" });
    assert.equal(mock.calls.includes("provision_tenant"), false);
    assert.equal(mock.receipts.length, 0);
  });
}

for (const overrides of [
  { TENANT_PROVISIONING_SIGNER_VERIFICATION_CASE: undefined },
  { VERCEL_PROJECT_ID: "prj_Other" },
  { VERCEL_GIT_COMMIT_SHA: "4".repeat(40) },
  { VERCEL_ENV: "preview" },
  { VERCEL_DEPLOYMENT_ID: undefined },
  { NEXT_PUBLIC_SUPABASE_URL: "https://other.example.test" },
  { TENANT_PROVISIONING_ATTESTATION_KEY_ID: "other" },
]) {
  test(`[P0] ADR-B010 pairing refuses missing or mismatched trusted configuration ${Object.keys(overrides).join(",")}`, async (t) => {
    signerCaseEnvironment(t, overrides);
    const client = new Proxy({}, { get() { assert.fail("invalid case touched the client"); } }) as SupabaseClient;
    assert.deepEqual(await resolvePlatformOperator({ client }), { ok: false, code: "OPERATOR_ACCESS_DENIED" });
  });
}

test("[P0] ADR-B010 pairing expires without a redeployment and never widens the enabled operator path", async (t) => {
  const configuration = signerCaseEnvironment(t);
  const mock = pairingClient(t);
  process.env.TENANT_PROVISIONING_SIGNER_VERIFICATION_CASE = JSON.stringify({
    ...configuration,
    caseNotBefore: new Date(Date.now() - 600_000).toISOString(),
    caseExpiresAt: new Date(Date.now() - 300_000).toISOString(),
  });
  assert.deepEqual(await resolvePlatformOperator({ client: mock.client }), { ok: false, code: "OPERATOR_ACCESS_DENIED" });
  assert.equal(mock.calls.length, 0);
  process.env.TENANT_PROVISIONING_ENABLED = "true";
  assert.deepEqual(await resolvePlatformOperator({ client: mock.client }), { ok: true, userId: "6494394c-f29f-4b6b-b604-8b2cff4bfbb4" });
  assert.deepEqual(mock.calls, ["is_platform_operator"]);
  assert.equal(mock.receipts.length, 0);
});

type ConsoleDto = {
  readonly tenantName: string;
  readonly canonicalOrganisationIdentity: string;
  readonly provisioningState: string;
  readonly createdAt: string;
  readonly firstAdminState: string;
};

/**
 * Story 12.2 red-phase seam. Replace this typed placeholder with the public
 * read-model/wizard-state test hook as the named implementation task lands.
 */
const consoleTarget = { projectConsoleRow, deriveWizardState };

test("[P0] 12.2-UNIT-001 projects the exact safe console DTO and excludes nested, aliased, business, and protocol canaries", () => {
  // Given a backing row that contains both allowed fields and forbidden facts.
  const dto = consoleTarget.projectConsoleRow({
    tenant_name: "Canary El AB",
    canonical_organisation_identity: "556123-4567",
    provisioning_state: "first_admin_invite_unknown",
    created_at: "2026-09-20T10:00:00.000Z",
    first_admin_state: "unknown",
    customer_name: "CUSTOMER-CANARY-A",
    quote_total_ore: 912345,
    file_object_path: "files/canary.pdf",
    token_hash: "token-canary",
    preview_hash: "preview-canary",
    audit_metadata: { nested_canary: "AUDIT-CANARY" },
    alias: { contact_email: "secret@example.test" },
  });

  // Then only the contract allow-list remains in keys and serialized values.
  assert.deepEqual(dto, {
    tenantName: "Canary El AB",
    canonicalOrganisationIdentity: "556123-4567",
    provisioningState: "first_admin_invite_unknown",
    createdAt: "2026-09-20T10:00:00.000Z",
    firstAdminState: "unknown",
  });
  assert.deepEqual(Object.keys(dto).sort(), [
    "canonicalOrganisationIdentity",
    "createdAt",
    "firstAdminState",
    "provisioningState",
    "tenantName",
  ]);
  assert.doesNotMatch(
    JSON.stringify(dto),
    /CUSTOMER-CANARY-A|912345|canary\.pdf|token-canary|preview-canary|AUDIT-CANARY|secret@example/i,
  );
});

test("[P1] 12.2-UNIT-002 derives every wizard/resume affordance from durable server state", () => {
  // Given persisted states reconstructed in a fresh browser context.
  const fresh = consoleTarget.deriveWizardState({ lifecycle: "fresh" });
  const previewed = consoleTarget.deriveWizardState({ lifecycle: "preview_validated" });
  const unknown = consoleTarget.deriveWizardState({ lifecycle: "first_admin_invite_unknown", attempt: 2 });
  const failed = consoleTarget.deriveWizardState({ lifecycle: "first_admin_invite_failed", attempt: 3 });
  const replay = consoleTarget.deriveWizardState({ lifecycle: "already_provisioned" });

  // Then browser history never creates authority or a duplicate success.
  assert.deepEqual(fresh, { step: "company", canApprove: false });
  assert.deepEqual(previewed, { step: "baseline", canApprove: true });
  assert.deepEqual(unknown, { requiresReconciliation: true, canRetry: false });
  assert.deepEqual(failed, { canRetry: true, requiresFreshApprovalForAttempt: 4 });
  assert.deepEqual(replay, { duplicateCreateSuccess: false });
  assert.deepEqual(consoleTarget.deriveWizardState({ lifecycle: "first_admin_invite_requested" }), { step: "first-admin", canApprove: false });
});

test("[P0] 12.2-UNIT-003 encrypts the short-lived approval grant so request and preview hashes never enter browser UI state", () => {
  const encryptionKey = Buffer.alloc(32, 7);
  const rawRequest = { request_id: "6bc018da-ff18-4796-b0d7-742a3f5e8445", legal_name: "Canary El AB", first_admin_email: "canary@example.test" };
  const previewHash = "a".repeat(64);
  const encoded = operatorPreviewGrantCryptoTestHooks.encode({ actorUserId: "a5a1a4d3-8ad9-4374-9228-92c6b6e1fb43", request: rawRequest, previewHash, expiresAt: Date.now() + 30_000 }, encryptionKey);

  assert.ok(encoded);
  assert.doesNotMatch(encoded, /Canary El|canary@example|a{32}/i);
  assert.deepEqual(operatorPreviewGrantCryptoTestHooks.decode(encoded, encryptionKey), {
    actorUserId: "a5a1a4d3-8ad9-4374-9228-92c6b6e1fb43",
    request: rawRequest,
    previewHash,
    expiresAt: operatorPreviewGrantCryptoTestHooks.decode(encoded, encryptionKey)?.expiresAt,
  });
  assert.equal(operatorPreviewGrantCryptoTestHooks.decode(`${encoded}x`, encryptionKey), null);
  assert.equal(operatorPreviewGrantCryptoTestHooks.decode(operatorPreviewGrantCryptoTestHooks.encode({ actorUserId: "other", request: rawRequest, previewHash, expiresAt: Date.now() - 1 }, encryptionKey)!, encryptionKey), null);
  assert.equal(samePreviewGrantActor("operator-A", "operator-B"), false);
});

test("[P1] 12.2-UNIT-004 accepts the E2E console company identity through the closed zero-write preview request", () => {
  const form = new FormData();
  form.set("legalName", "E2E Operatör AB");
  // This is a valid organisation number and deliberately cannot look like a
  // Swedish personnummer to the shared provisioning validator.
  form.set("organizationNumber", "5566778899");
  form.set("contractStartDate", "2026-10-01");
  form.set("firstAdminName", "E2E Admin");
  form.set("firstAdminEmail", "e2e-admin@example.test");

  const request = requestFromOperatorConsoleForm(form);
  assert.ok(request);
  const preview = previewTenantProvisioning(request);
  assert.equal(preview.ok, true);
  if (preview.ok) assert.equal(preview.preview.writes, 0);
});

test("[P0] 12.2-UNIT-005 consumes both opaque grants at their /operator cookie path", () => {
  for (const file of ["operator-preview-grant.ts", "operator-reconciliation-grant.ts"]) {
    const source = readFileSync(path.join(process.cwd(), "src", "server", "provisioning", file), "utf8");
    assert.match(source, /store\.delete\(\{ (?:name: cookieName|name), path: "\/operator" \}\)/);
  }
});

test("[P0] 12.2-UNIT-006 builds a closed request and ignores browser attempts to override server-owned fields", () => {
  const clean = new FormData();
  clean.set("legalName", "Closed Form El AB");
  clean.set("organizationNumber", "5566778899");
  clean.set("contractStartDate", "2026-10-01");
  clean.set("firstAdminName", "Closed Admin");
  clean.set("firstAdminEmail", "closed-admin@example.test");

  const browserSupplied = new FormData();
  for (const [key, value] of clean) browserSupplied.set(key, value);
  browserSupplied.set("schema_version", "999");
  browserSupplied.set("request_id", "browser-chosen-id");
  browserSupplied.set("baseline_profile_id", "browser-baseline");
  browserSupplied.set("baseline_profile_version", "99");
  browserSupplied.set("subscription_plan_id", "enterprise");
  browserSupplied.set("subscription_status", "suspended");
  browserSupplied.set("included_user_count", "999");
  browserSupplied.set("additional_user_price_ore", "1");
  browserSupplied.set("country_code", "US");

  assert.deepEqual(requestFromOperatorConsoleForm(browserSupplied), requestFromOperatorConsoleForm(clean));
});

test("[P1] 12.2-UNIT-007 gives equivalent organisation formatting one request identity and a distinct canonical organisation another", () => {
  const request = (organizationNumber: string) => {
    const form = new FormData();
    form.set("legalName", "Identity El AB");
    form.set("organizationNumber", organizationNumber);
    form.set("contractStartDate", "2026-10-01");
    form.set("firstAdminName", "Identity Admin");
    form.set("firstAdminEmail", "identity-admin@example.test");
    return requestFromOperatorConsoleForm(form);
  };

  const canonical = request("5566778899");
  const formatted = request("5566-778899");
  const different = request("5566778800");

  assert.ok(canonical);
  assert.ok(formatted);
  assert.ok(different);
  assert.equal(canonical.request_id, formatted.request_id);
  assert.notEqual(canonical.request_id, different.request_id);
});

test("[P1] 12.2-UNIT-008 derives the complete wizard step from the durable ready state", () => {
  assert.deepEqual(consoleTarget.deriveWizardState({ lifecycle: "ready" }), { step: "complete" });
});

test("[P0] 12.2-UNIT-009 retains recovery feedback while durable handoff state advances", () => {
  const source = readFileSync(path.join(process.cwd(), "src", "app", "operator", "[tenantId]", "page.tsx"), "utf8");
  assert.match(source, /resume && <HandoffRecovery tenantId=\{resume\.tenantId\} requiresReconciliation=\{Boolean\(state\.requiresReconciliation\)\} canRetry=\{Boolean\(state\.canRetry && !state\.requiresFreshApprovalForAttempt\)\}/);
});

test("[P0] 12.2-UNIT-010 exposes retry only through a server-bound detail action", () => {
  const source = readFileSync(path.join(process.cwd(), "src", "features", "operator-console", "actions.ts"), "utf8");
  assert.doesNotMatch(source, /retryOperatorFirstAdminInvite(?:Form)?Action/);
  assert.doesNotMatch(source, /form\.get\("tenantId"\)/);
});

test("[P0] PR72 pending handoff and expired invitations always expose recovery", () => {
  assert.deepEqual(deriveWizardState({ lifecycle: "pending_first_admin_invite", attempt: 0 }), { requiresReconciliation: true, canRetry: false });
  for (const lifecycle of ["pending_first_admin_invite", "first_admin_invite_requested", "first_admin_invite_failed", "first_admin_invite_unknown"]) {
    assert.equal(deriveWizardState({ lifecycle, invitationExpired: true, attempt: 1 }).requiresFreshApproval, true);
  }
  assert.equal(deriveWizardState({ lifecycle: "first_admin_invite_unknown", attempt: 3 }).requiresFreshApprovalForAttempt, 4);
});

test("[P0] PR72 approval projects every material commercial value and excludes protocol canaries", () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({ legalName: "Review AB", organizationNumber: "5566778899", contractStartDate: "2026-10-01", firstAdminName: "Admin", firstAdminEmail: "admin@example.test" })) form.set(key, value);
  const result = previewTenantProvisioning(requestFromOperatorConsoleForm(form));
  assert.ok(result.ok);
  const preview = { ...result.preview, proposed_values: { ...result.preview.proposed_values, tokenHash: "TOKEN-CANARY", canonicalRequestHash: "REQUEST-CANARY" }, warnings: ["Review terms"] };
  const projection = projectProvisioningConfirmation(preview);
  assert.deepEqual(projection, {
    legalName: "Review AB", normalizedIdentity: "SE:5566778899", contractStartDate: "2026-10-01",
    subscriptionPlan: "standard", subscriptionStatus: "active", includedUsers: 5, additionalUserPriceOre: 12500,
    firstAdminName: "Admin", firstAdminEmail: "admin@example.test",
    baseline: { id: preview.baseline.id, version: preview.baseline.version, contentHash: preview.baseline.content_hash },
    proposedAction: "CREATE", warnings: ["Review terms"],
  });
  assert.doesNotMatch(JSON.stringify(projection), /TOKEN-CANARY|REQUEST-CANARY|preview_hash|request_id/);
  assert.equal(projectProvisioningConfirmation(preview, true).proposedAction, "RENEW_INVITATION");
});

test("[P0] PR72 encrypted renewal grant retains tenant and observed approval generation", () => {
  const key = Buffer.alloc(32, 7);
  const grant = { actorUserId: "operator", request: { legal_name: "Review AB" }, previewHash: "a".repeat(64), expiresAt: Date.now() + 30000, renewal: { tenantId: crypto.randomUUID(), expectedApprovalGeneration: 2 } };
  const encoded = operatorPreviewGrantCryptoTestHooks.encode(grant, key)!;
  assert.deepEqual(operatorPreviewGrantCryptoTestHooks.decode(encoded, key), grant);
  assert.doesNotMatch(encoded, /tenantId|expectedApprovalGeneration|Review AB/);
});


test("[P0] ADR-B010 requested unexpired durable attempts 1 and 2 expose only the guarded retry", () => {
  for (const attempt of [1, 2]) {
    assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired: false, attempt }), {
      step: "first-admin", canApprove: false, canRetry: true,
    });
  }
});

test("[P0] ADR-B010 requested attempt 3 or later exposes fresh approval instead of plain retry", () => {
  for (const attempt of [3, 4, 10, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired: false, attempt }), {
      step: "first-admin", canApprove: false, canRetry: false, requiresFreshApprovalForAttempt: 4,
    });
  }
});

test("[P0] ADR-B010 requested recovery refuses missing zero and invalid durable attempts", () => {
  const noAffordance = { step: "first-admin", canApprove: false };
  for (const attempt of [undefined, null, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, "1", true, {}]) {
    assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired: false, attempt }), noAffordance);
  }
  // Without a durable resume count, even otherwise known fields give no action.
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired: false }), noAffordance);
});

test("[P0] ADR-B010 requested recovery requires explicit unexpired and matching first-admin state", () => {
  const noAffordance = { step: "first-admin", canApprove: false };
  for (const invitationExpired of [undefined, null, "false", 0]) {
    assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired, attempt: 1 }), noAffordance);
  }
  for (const firstAdminState of [undefined, null, "pending", "unknown", "failed", "ready", 1]) {
    assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState, invitationExpired: false, attempt: 1 }), noAffordance);
  }
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_requested", firstAdminState: "requested", invitationExpired: true, attempt: 1 }), {
    canRetry: false, requiresFreshApproval: true, requiresReconciliation: false,
  });
});

test("[P0] ADR-B010 requested retry correction preserves all other recovery branches", () => {
  assert.deepEqual(deriveWizardState({ lifecycle: "fresh", attempt: 1, invitationExpired: false }), { step: "company", canApprove: false });
  assert.deepEqual(deriveWizardState({ lifecycle: "preview_validated", attempt: 1, invitationExpired: false }), { step: "baseline", canApprove: true });
  assert.deepEqual(deriveWizardState({ lifecycle: "pending_first_admin_invite", attempt: 1, invitationExpired: false }), { requiresReconciliation: true, canRetry: false });
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_unknown", attempt: 2, invitationExpired: false }), { requiresReconciliation: true, canRetry: false });
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_unknown", attempt: 3, invitationExpired: false }), { requiresReconciliation: true, canRetry: false, requiresFreshApprovalForAttempt: 4 });
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_failed", attempt: 2, invitationExpired: false }), { canRetry: true });
  assert.deepEqual(deriveWizardState({ lifecycle: "first_admin_invite_failed", attempt: 3, invitationExpired: false }), { canRetry: true, requiresFreshApprovalForAttempt: 4 });
  assert.deepEqual(deriveWizardState({ lifecycle: "already_provisioned", attempt: 1, invitationExpired: false }), { duplicateCreateSuccess: false });
  assert.deepEqual(deriveWizardState({ lifecycle: "ready", attempt: 1, invitationExpired: true }), { step: "complete" });
  assert.deepEqual(deriveWizardState({ lifecycle: "unrecognized", attempt: 1, invitationExpired: false }), { step: "first-admin", canApprove: false });
});
