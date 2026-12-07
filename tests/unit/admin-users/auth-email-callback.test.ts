import assert from "node:assert/strict";
import test from "node:test";
import { passwordRecoveryCallbackUrl, resolveAuthEmailCallbackDestination, resolveTrustedAuthEmailCallbackOrigin } from "@/features/admin-users/auth-email-callback";

test("an unsigned recovery hint only leads to a fresh request", () => {
  assert.equal(resolveAuthEmailCallbackDestination({ type: "recovery", membershipId: "ignored", attempt: "ignored" }), "/password/update?link=invalid");
});

test("auth email callback preserves only invitation context on the same-origin acceptance route", () => {
  assert.equal(
    resolveAuthEmailCallbackDestination({ type: "invite", membershipId: "member id", attempt: "attempt/value" }),
    "/invite/accept?membershipId=member+id&attempt=attempt%2Fvalue",
  );
});

test("auth email callback uses the deployment-owned origin and fails closed for a missing production configuration", () => {
  assert.equal(resolveTrustedAuthEmailCallbackOrigin("https://app.example.test/path", "https://host-header.example.test", true), "https://app.example.test");
  assert.equal(resolveTrustedAuthEmailCallbackOrigin(undefined, "http://127.0.0.1:3000", false), "http://127.0.0.1:3000");
  assert.equal(resolveTrustedAuthEmailCallbackOrigin(undefined, "https://host-header.example.test", true), null);
  assert.equal(passwordRecoveryCallbackUrl("http://insecure.example.test", "https://host-header.example.test", true), null);
  assert.equal(passwordRecoveryCallbackUrl("https://app.example.test", "https://host-header.example.test", true), "https://app.example.test/auth/invite/confirm");
  assert.equal(passwordRecoveryCallbackUrl("http://127.0.0.1:3100", "http://127.0.0.1:3100", true), null);
  assert.equal(passwordRecoveryCallbackUrl("http://127.0.0.1:3100", "http://127.0.0.1:3100", true, "https://managed.supabase.co"), null);
  assert.equal(passwordRecoveryCallbackUrl("http://127.0.0.1:3100", "http://127.0.0.1:3100", true, "http://127.0.0.1:54321"), "http://127.0.0.1:3100/auth/invite/confirm");
  assert.equal(passwordRecoveryCallbackUrl("http://127.0.0.1:3100", "https://host-header.example.test", true, "http://127.0.0.1:54321"), null);
});


test("invitation deadline is lossless UTC source data and never a new delivery clock", async () => {
  const { normalizeInvitationDeadline, invitationLandingUrl } = await import("@/features/admin-users/auth-email-callback");
  assert.equal(normalizeInvitationDeadline("2099-12-11T12:34:56.123456+00:00"), "2099-12-11T12:34:56.123456Z");
  assert.equal(normalizeInvitationDeadline("2099-12-11T12:34:56Z"), "2099-12-11T12:34:56.000000Z");
  for (const bad of [null, "", "2099-02-30T00:00:00Z", "2099-12-11T12:34:56.1234567Z", "2099-12-11T12:34:56+01:00", "2000-01-01T00:00:00Z"]) assert.equal(normalizeInvitationDeadline(bad), null);
  assert.equal(invitationLandingUrl({ origin: "http://remote.example.test", production: true, membershipId: "aa15496b-1ca0-4fda-a126-47527539325e", attempt: "A".repeat(43), deadline: "2099-12-11T12:34:56Z" }), null);
});

test("invitation fresh Auth uses public existing-user flow and exact same-origin return only", async () => {
  const { requestInvitationAuthentication, verifyInvitationAuthentication, hasConfirmedInvitationSession } = await import("@/features/admin-users/auth-email-callback");
  const context = { membershipId: "aa15496b-1ca0-4fda-a126-47527539325e", attempt: "A".repeat(43) };
  const calls: unknown[] = [];
  const client = { auth: {
    signInWithOtp: async (input: unknown) => { calls.push(input); return { error: null }; },
    verifyOtp: async (input: unknown) => { calls.push(input); return { error: null }; },
    getUser: async () => ({ error: null, data: { user: { email: "synthetic@example.test", email_confirmed_at: "2026-01-01" } } }),
  } };
  assert.equal(await requestInvitationAuthentication({ ...context, email: "synthetic@example.test", configuredOrigin: "https://app.example.test/path", production: true }, client), "synthetic@example.test");
  assert.deepEqual(calls[0], { email: "synthetic@example.test", options: { shouldCreateUser: false, emailRedirectTo: "https://app.example.test/invite/accept?purpose=membership-invitation-auth-v1" } });
  for (const code of ["123456", "1234567", "12345678", "123456789", "1234567890"]) assert.equal(await verifyInvitationAuthentication({ ...context, email: "synthetic@example.test", code }, client), true);
  assert.equal(await hasConfirmedInvitationSession(client), true);
  assert.equal(await verifyInvitationAuthentication({ ...context, email: "wrong@example.test", code: "12345678" }, client), false);
  assert.equal(await hasConfirmedInvitationSession({ auth: { ...client.auth, getUser: async () => ({ error: null, data: { user: { email: "synthetic@example.test", email_confirmed_at: null } } }) } }), false);
  const before = calls.length;
  assert.equal(await requestInvitationAuthentication({ ...context, attempt: "invalid", email: "synthetic@example.test", configuredOrigin: "https://app.example.test", production: true }, client), null);
  for (const code of ["", "12345", "12345678901", "not-a-code"]) assert.equal(await verifyInvitationAuthentication({ ...context, email: "synthetic@example.test", code }, client), false);
  assert.equal(calls.length, before);
});

test("invitation Auth transport errors have neutral request results and never grant membership", async () => {
  const { requestInvitationAuthentication, verifyInvitationAuthentication } = await import("@/features/admin-users/auth-email-callback");
  const context = { membershipId: "aa15496b-1ca0-4fda-a126-47527539325e", attempt: "A".repeat(43), email: "synthetic@example.test" };
  let verifies = 0;
  const client = { auth: {
    signInWithOtp: async () => { throw new Error("private provider detail"); },
    verifyOtp: async () => { verifies += 1; return { error: { message: "private provider detail" } }; },
    getUser: async () => { throw new Error("must not verify identity after refused code"); },
  } };
  assert.equal(await requestInvitationAuthentication({ ...context, configuredOrigin: "https://app.example.test", production: true }, client), context.email);
  assert.equal(await verifyInvitationAuthentication({ ...context, code: "12345678" }, client), false);
  assert.equal(verifies, 1);
});


test("invitation code requests do not add an account or delivery oracle or invoke invite activation", async () => {
  const { requestInvitationAuthentication } = await import("@/features/admin-users/auth-email-callback");
  const input = { membershipId: "aa15496b-1ca0-4fda-a126-47527539325e", attempt: "A".repeat(43), email: "synthetic@example.test", configuredOrigin: "https://app.example.test", production: true };
  for (const outcome of ["success", "account-rejected", "rate-limited", "response-lost"]) {
    let sends = 0; let invitationWrites = 0; let acceptance = 0;
    const client = { rpc: async () => { invitationWrites += 1; }, accept: async () => { acceptance += 1; }, auth: {
      signInWithOtp: async () => { sends += 1; if (outcome === "response-lost") throw new Error("private"); return { error: outcome === "success" ? null : { message: "private" } }; },
      verifyOtp: async () => { throw new Error("not part of request"); }, getUser: async () => { throw new Error("not part of request"); },
    } };
    assert.equal(await requestInvitationAuthentication(input, client), input.email);
    assert.equal(sends, 1); assert.equal(invitationWrites, 0); assert.equal(acceptance, 0);
  }
});

test("expired or rejected code can explicitly request fresh proof without retaining verified state", async () => {
  const { resolveInvitationContinuation } = await import("@/features/admin-users/auth-email-callback");
  const initial = { phase: "email" as const, status: "idle" as const, message: "", revision: 0 };
  let requests = 0; let verifies = 0; let operations = 0;
  const actions = {
    request: async () => { requests += 1; return { status: "success" as const, email: "synthetic@example.test", message: "Neutral request" }; },
    verify: async () => { verifies += 1; return { status: "error" as const, message: "Code expired or rejected" }; },
    existing: async () => { operations += 1; throw new Error("not selected"); },
    password: async () => { throw new Error("not selected"); },
    inspect: async () => { throw new Error("not selected after rejected code"); },
  };
  const form = (intent: string) => { const data = new FormData(); data.set("intent", intent); data.set("email", "synthetic@example.test"); return data; };
  const code = await resolveInvitationContinuation(initial, form("request"), actions);
  const rejected = await resolveInvitationContinuation(code, form("verify"), actions);
  assert.equal(rejected.phase, "code"); assert.equal(rejected.status, "error");
  const fresh = await resolveInvitationContinuation(rejected, form("request"), actions);
  assert.equal(fresh.phase, "code"); assert.equal(fresh.status, "success");
  assert.equal(fresh.revision, rejected.revision + 1); assert.equal(fresh.message, "Neutral request");
  assert.equal(fresh.email, "synthetic@example.test");
  assert.equal(requests, 2); assert.equal(verifies, 1); assert.equal(operations, 0);
});

test("wrong-account verification may restart and new request never inherits authentication", async () => {
  const { resolveInvitationContinuation } = await import("@/features/admin-users/auth-email-callback");
  const initial = { phase: "email" as const, status: "idle" as const, message: "", revision: 0 };
  const data = new FormData(); data.set("intent", "verify"); data.set("email", "other-existing@example.test");
  let existing = 0;
  const actions = {
    request: async () => ({ status: "success" as const, email: "intended@example.test", message: "Neutral request" }),
    verify: async () => ({ status: "success" as const, message: "Auth verified; membership not accepted" }),
    existing: async () => { existing += 1; return { status: "error" as const, message: "No existing session" }; },
    password: async () => { throw new Error("not selected"); },
    inspect: async () => null,
  };
  const authenticated = await resolveInvitationContinuation(initial, data, actions);
  assert.equal(authenticated.phase, "authenticated");
  assert.equal(authenticated.status, "error");
  assert.equal(authenticated.metadata, undefined);
  // Final membership acceptance is separate and can deny this other identity.
  // The actual component's unconditional keyed restart control resets to this initial state.
  const restarted = { ...initial };
  data.set("intent", "request"); data.set("email", "intended@example.test");
  const next = await resolveInvitationContinuation(restarted, data, actions);
  assert.equal(next.phase, "code"); assert.equal(next.email, "intended@example.test");
  assert.equal(next.status, "success"); assert.equal(existing, 0);
  data.set("intent", "unrecognized");
  assert.equal((await resolveInvitationContinuation(authenticated, data, actions)).phase, "email");
});


test("invitation metadata derives password readiness from the same signed identity", async () => {
  const { readInvitationMetadata } = await import("@/features/admin-users/auth-email-callback");
  const input = { membershipId: "aa15496b-1ca0-4fda-a126-47527539325e", tokenHash: "a".repeat(64) };
  let reads = 0; let sends = 0; let writes = 0;
  const deadline = "2099-12-11T12:34:56.123456Z";
  const userId = "f1d969c2-9c2a-49fa-9d6f-d2ede4ceb54a";
  let claims = { sub: userId, amr: [{ method: "otp" }] };
  let data: unknown = { deadline, status: "current" };
  const client = { auth: {
    signInWithOtp: async () => { sends += 1; return { error: null }; },
    verifyOtp: async () => { sends += 1; return { error: null }; },
    getUser: async () => ({ error: null, data: { user: { id: userId, email: "synthetic@example.test", email_confirmed_at: "2026-01-01" } } }),
    getClaims: async () => ({ error: null, data: { claims } }),
  }, rpc: async (name: string, args: unknown) => {
    reads += 1; assert.equal(name, "read_current_membership_invitation");
    assert.deepEqual(args, { p_membership_id: input.membershipId, p_token_hash: input.tokenHash }); return { data, error: null };
  }, accept: async () => { writes += 1; } };
  assert.deepEqual(await readInvitationMetadata(input, client), { deadline, status: "current", passwordAuthenticated: false });
  claims = { sub: userId, amr: [{ method: "password" }] };
  assert.deepEqual(await readInvitationMetadata(input, client), { deadline, status: "current", passwordAuthenticated: true });
  claims = { sub: "wrong-subject", amr: [{ method: "password" }] };
  assert.deepEqual(await readInvitationMetadata(input, client), { deadline, status: "current", passwordAuthenticated: false });
  assert.equal(await readInvitationMetadata(input, client, "wrong-subject"), null);
  data = { deadline: "2000-01-01T00:00:00Z", status: "expired" };
  assert.deepEqual(await readInvitationMetadata(input, client), { deadline: "2000-01-01T00:00:00.000000Z", status: "expired", passwordAuthenticated: false });
  for (const invalid of [null, [], { deadline: "invalid", status: "current" }, { deadline, status: "active" }, { deadline, status: "current", email: "unexpected@example.test" }]) {
    data = invalid; assert.equal(await readInvitationMetadata(input, client), null);
  }
  const before = reads;
  assert.equal(await readInvitationMetadata(input, { ...client, auth: { ...client.auth, getUser: async () => ({ error: null, data: { user: null } }) } }), null);
  assert.equal(await readInvitationMetadata({ ...input, tokenHash: "bad" }, client), null);
  assert.equal(reads, before); assert.equal(sends, 0); assert.equal(writes, 0);
});

test("metadata absence cannot promote authentication to an invitation grant and can be rechecked", async () => {
  const { resolveInvitationContinuation } = await import("@/features/admin-users/auth-email-callback");
  const state = { phase: "email" as const, status: "idle" as const, message: "", revision: 0 };
  let inspections = 0;
  const metadata = { deadline: "2099-01-01T00:00:00.000000Z", status: "current" as const, passwordAuthenticated: false };
  const operations = {
    request: async () => ({ status: "success" as const, email: "synthetic@example.test", message: "Neutral" }),
    verify: async () => ({ status: "success" as const, message: "Auth only" }),
    existing: async () => ({ status: "success" as const, message: "Auth only" }),
    password: async () => { throw new Error("not selected"); },
    inspect: async () => { inspections += 1; return inspections === 1 ? null : metadata; },
  };
  const form = new FormData(); form.set("intent", "existing");
  const missing = await resolveInvitationContinuation(state, form, operations);
  assert.equal(missing.phase, "authenticated"); assert.equal(missing.status, "error"); assert.equal(missing.metadata, undefined);
  form.set("intent", "inspect");
  const checked = await resolveInvitationContinuation(missing, form, operations);
  assert.deepEqual(checked.metadata, metadata); assert.equal(checked.status, "success");
  assert.equal(inspections, 2);
});
