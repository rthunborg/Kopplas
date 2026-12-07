/**
 * Real local Auth-mail proof for Story 11.3's browser completion handoff.
 * Mailpit receives the provider mail; no callback URL or Auth token is logged.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Response, type TestInfo } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adminQuery } from "../../factories/admin-sql";
import {
  assertLocalStack,
  LOCAL_SUPABASE_ANON_KEY,
  LOCAL_SUPABASE_SERVICE_ROLE_KEY,
  LOCAL_SUPABASE_URL,
} from "../../support/test-env";

const MAILPIT_URL = process.env.SUPABASE_TEST_MAILPIT_URL ?? "http://127.0.0.1:54324";

// One-time links may contain credentials in fragments. Never retain them in a
// trace, including Playwright's retry trace.
test.use({ trace: "off" });

type MailMessage = { ID?: string; To?: Array<{ Address?: string }> };
type Fixture = {
  tenantA: { id: string };
  adminA: { id: string };
  adminUserManagement: { tenantAdmin: { email: string; password: string } };
};

function fixture(): Fixture {
  return JSON.parse(readFileSync(path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"), "utf8")) as Fixture;
}

function callbackUrl(testInfo: TestInfo): string {
  const baseURL = testInfo.project.use.baseURL;
  if (typeof baseURL !== "string") throw new Error("Auth callback proof requires Playwright's configured base URL.");
  const base = new URL(baseURL);
  const rawPort = process.env.E2E_PORT ?? "3100", configuredPort = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
    throw new Error("Auth callback proof requires a valid configured test port.");
  }
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || !["3000", "3100", String(configuredPort)].includes(base.port)) {
    throw new Error("Auth callback proof requires a configured loopback test host.");
  }
  return new URL("/auth/invite/confirm", base).toString();
}

function htmlDecoded(value: string): string {
  // Do not URL-decode the complete verification URL. Its `redirect_to` value
  // contains an encoded query; decoding it here changes its request shape.
  return value.replaceAll("&amp;", "&");
}

function stringsWithin(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsWithin);
  if (value && typeof value === "object") return Object.values(value).flatMap(stringsWithin);
  return [];
}

async function confirmationUrl(address: string, type?: string, adminRecoveryOrigin?: string): Promise<string> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${MAILPIT_URL}/api/v1/messages`, { signal: AbortSignal.timeout(2_000) });
    if (!response.ok) throw new Error(`Mailpit list failed: ${response.status}`);
    const messages = (await response.json() as { messages?: MailMessage[] }).messages ?? [];
    for (const message of messages.filter((item) => item.To?.some((to) => to.Address === address))) {
      if (!message.ID) continue;
      const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${encodeURIComponent(message.ID)}`, { signal: AbortSignal.timeout(2_000) });
      if (!detail.ok) throw new Error(`Mailpit detail failed: ${detail.status}`);
      for (const candidate of stringsWithin(await detail.json()).flatMap((text) => [text, htmlDecoded(text)])) {
        const match = candidate.match(/https?:[^"'\s<>]+/);
        if (!match) continue;
        const href = htmlDecoded(match[0]);
        const url = new URL(href);
        if (adminRecoveryOrigin
          ? url.origin === adminRecoveryOrigin && url.pathname === "/auth/admin-recovery"
          : href.startsWith(`${LOCAL_SUPABASE_URL}/auth/v1/verify`) && (!type || url.searchParams.get("type") === type)) return href;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for the local Auth receipt.");
}

function pathname(pageUrl: string): string {
  return new URL(pageUrl).pathname;
}

type SafeCallbackRequest = { origin: string; pathname: string; queryKeys: string[] };

function observeCallbackRequests(page: Page): SafeCallbackRequest[] {
  const observed: SafeCallbackRequest[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/auth/v1/verify" || url.pathname.startsWith("/auth/invite/")) {
      observed.push({ origin: url.origin, pathname: url.pathname, queryKeys: [...url.searchParams.keys()].sort() });
    }
  });
  return observed;
}

test("[P0] new invitee chooses a password through recovery and resumes the same invitation after losing the session", async ({ page }, testInfo) => {
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1: callback evidence must not silently skip.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");

  const marker = randomUUID();
  const email = `auth-callback-invite-${marker}@example.test`;
  const membershipId = randomUUID();
  const attempt = randomUUID().replaceAll("-", "");
  const password = `New-${marker}-Aa1!`;
  const auth = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  let userId: string | undefined;
  try {
    const requests = observeCallbackRequests(page);
    const base = fixture();
    await adminQuery(
      `insert into public.tenant_memberships (id, tenant_id, role, status, invited_email, invited_at, invitation_expires_at)
       values ($1, $2, 'montor', 'invited', $3, statement_timestamp(), statement_timestamp() + interval '1 hour')`,
      [membershipId, base.tenantA.id, email],
    );
    await adminQuery(
      "insert into public.membership_roles (tenant_id, membership_id, role) values ($1, $2, 'montor')",
      [base.tenantA.id, membershipId],
    );
    await adminQuery(
      `insert into public.membership_admin_operations
         (id, tenant_id, actor_user_id, membership_id, action, outcome, invitation_token_hash, invitation_expires_at, completed_at)
       values ($1, $2, $3, $4, 'invite', 'succeeded', $5, statement_timestamp() + interval '1 hour', statement_timestamp())`,
      [randomUUID(), base.tenantA.id, base.adminA.id, membershipId, createHash("sha256").update(attempt).digest("hex")],
    );
    const invite = await auth.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${callbackUrl(testInfo)}?membershipId=${encodeURIComponent(membershipId)}&attempt=${encodeURIComponent(attempt)}`,
    });
    if (invite.error || !invite.data.user) throw new Error(`Local Auth invite failed: ${invite.error?.message ?? "no user"}`);
    userId = invite.data.user.id;

    await page.goto(await confirmationUrl(email));
    await expect.poll(() => pathname(page.url())).toBe("/invite/accept");
    // The assertion intentionally retains only request origins, paths, and
    // parameter names; callback values include one-time credentials.
    expect(requests).toContainEqual({
      origin: callbackUrl(testInfo).slice(0, callbackUrl(testInfo).indexOf("/auth/")),
      pathname: "/auth/invite/confirm",
      queryKeys: ["attempt", "membershipId"],
    });
    expect(requests).toContainEqual({
      origin: callbackUrl(testInfo).slice(0, callbackUrl(testInfo).indexOf("/auth/")),
      pathname: "/auth/invite/complete",
      queryKeys: ["attempt", "membershipId"],
    });
    await expect(page.getByRole("heading", { name: "Bekräfta inbjudan" })).toBeVisible();
    const invitationUrl = page.url();
    await page.getByRole("button", { name: "Använd befintlig inloggning" }).click();
    await expect(page.getByRole("button", { name: "Aktivera åtkomst" })).toHaveCount(0);
    await page.getByRole("link", { name: "Välj eller återställ lösenord" }).click();
    await page.getByLabel("E-post").fill(email);
    await page.getByRole("button", { name: "Begär återställningslänk" }).click();
    await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
    await page.goto(await confirmationUrl(email, "recovery"));
    await expect.poll(() => pathname(page.url())).toBe("/password/update");
    await page.getByLabel("Nytt lösenord").fill(password);
    await page.getByLabel("Bekräfta lösenord").fill(password);
    await page.getByRole("button", { name: "Spara lösenord" }).click();
    await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
    const [beforeActivation] = await adminQuery<{ status: string }>("select status from public.tenant_memberships where id=$1", [membershipId]);
    expect(beforeActivation.status).toBe("invited");

    await page.context().clearCookies();
    await page.goto(invitationUrl);
    await page.getByLabel("E-post", { exact: true }).fill(email);
    await page.getByLabel("Lösenord", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Logga in med lösenord" }).click();
    await page.getByRole("button", { name: "Aktivera åtkomst" }).click();
    await expect(page.getByText("Åtkomsten är aktiverad.", { exact: true })).toBeVisible();
    const [membership] = await adminQuery<{ user_id: string | null; status: string }>(
      "select user_id, status from public.tenant_memberships where id = $1",
      [membershipId],
    );
    expect(membership).toEqual({ user_id: userId, status: "active" });
  } finally {
    if (userId) await auth.auth.admin.deleteUser(userId);
  }
});

test("[P0] strict consumer never arms an unbound legacy reset even for the audited active recipient", async ({ page }, testInfo) => {
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1: callback evidence must not silently skip.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");

  const marker = randomUUID();
  const email = `auth-callback-recovery-${marker}@example.test`;
  const initialPassword = `Initial-${marker}-Aa1!`;
  const auth = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const synthetic = fixture();
  const membershipId = randomUUID();
  const operationId = randomUUID();
  let userId: string | undefined;
  try {
    const created = await auth.auth.admin.createUser({ email, password: initialPassword, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(`Local Auth user setup failed: ${created.error?.message ?? "no user"}`);
    userId = created.data.user.id;
    await adminQuery(
      "insert into public.tenant_memberships (id, tenant_id, user_id, role, status, invited_email) values ($1,$2,$3,'montor','active',$4)",
      [membershipId, synthetic.tenantA.id, userId, email],
    );
    await adminQuery(
      "insert into public.membership_admin_operations (id, tenant_id, actor_user_id, membership_id, action, outcome) values ($1,$2,$3,$4,'reset','succeeded')",
      [operationId, synthetic.tenantA.id, synthetic.adminA.id, membershipId],
    );
    const reset = await auth.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl(testInfo) });
    if (reset.error) throw new Error(`Local Auth reset failed: ${reset.error.message}`);

    await page.context().clearCookies();
    await page.goto(await confirmationUrl(email));
    await expect.poll(() => pathname(page.url())).toBe("/password/update");
    await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);
    await page.getByRole("link", { name: "Begär en ny återställningslänk" }).click();
    await expect(page.getByRole("heading", { name: "Återställ lösenord" })).toBeVisible();

    const verifier = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const verified = await verifier.auth.signInWithPassword({ email, password: initialPassword });
    expect(verified.error).toBeNull();
    expect(verified.data.user?.id).toBe(userId);
  } finally {
    await adminQuery("delete from public.membership_admin_operations where id = $1", [operationId]);
    await adminQuery("delete from public.tenant_memberships where id = $1", [membershipId]);
    if (userId) await auth.auth.admin.deleteUser(userId);
  }
});

test("[P0] admin reset isolates another account's ambient Auth session and commits one password update", async ({ page, browser }, testInfo) => {
  test.skip(process.env.ADMIN_RECOVERY_TEMPLATE_READY !== "true", "The exact isolated recovery template is required.");
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1 for local Auth proof.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");
  const marker = randomUUID();
  const email = `admin-recovery-${marker}@example.test`;
  const initial = `Initial-${marker}-Aa1!`;
  const updated = `Updated-${marker}-Aa1!`;
  const membershipId = randomUUID();
  const service = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const created = await service.auth.admin.createUser({ email, password: initial, email_confirm: true });
  if (created.error || !created.data.user) throw new Error("Synthetic recovery identity setup failed.");
  const userId = created.data.user.id;
  const recipient = await browser.newContext();
  const tenant = fixture();
  try {
    await adminQuery(
      "insert into public.tenant_memberships (id, tenant_id, user_id, role, status, invited_email) values ($1,$2,$3,'montor','active',$4)",
      [membershipId, tenant.tenantA.id, userId, email],
    );
    await adminQuery("insert into public.membership_roles (tenant_id, membership_id, role) values ($1,$2,'montor')",
      [tenant.tenantA.id, membershipId]);
    await page.goto("/login");
    const actor = tenant.adminUserManagement.tenantAdmin;
    await page.getByLabel("E-post").fill(actor.email);
    await page.getByLabel("Lösenord", { exact: true }).fill(actor.password);
    await page.getByRole("button", { name: "Logga in", exact: true }).click();
    await expect.poll(() => pathname(page.url())).toBe("/dashboard");
    await page.goto(`/admin/users/${membershipId}`);
    await page.getByRole("button", { name: "Återställ inloggning" }).click();
    await expect(page.getByText("Ändringen har bekräftats.", { exact: true })).toBeVisible();

    const href = await confirmationUrl(email, undefined, new URL(callbackUrl(testInfo)).origin);
    const callback = new URL(href);
    // Keep literal tokens and complete URLs out of Playwright assertion output.
    expect(callback.origin).toBe(new URL(callbackUrl(testInfo)).origin);
    expect(callback.searchParams.has("intent") && callback.searchParams.has("token_hash")).toBe(true);

    const resetPage = await recipient.newPage();
    const oldPath = new URL("/password/update", callback.origin).href;
    await resetPage.goto(new URL("/login", callback.origin).href);
    await resetPage.getByLabel("E-post").fill(actor.email);
    await resetPage.getByLabel("Lösenord", { exact: true }).fill(actor.password);
    await resetPage.getByRole("button", { name: "Logga in", exact: true }).click();
    await expect.poll(() => pathname(resetPage.url())).toBe("/dashboard");

    const ambientCookies = async () => (await recipient.cookies(oldPath))
      .filter(({ name }) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name))
      .map(({ name, value }) => [name, value])
      .sort(([left], [right]) => left.localeCompare(right));
    const priorAmbient = JSON.stringify(await ambientCookies());
    expect(priorAmbient !== "[]").toBe(true);
    // Compare in memory so assertion reports never contain cookie values.
    const expectAmbientPreserved = async () => expect(JSON.stringify(await ambientCookies()) === priorAmbient).toBe(true);

    const confirmation = await resetPage.goto(href);
    await expect.poll(() => pathname(resetPage.url())).toBe("/auth/admin-recovery/confirm");
    await submitAdminRecoveryWithOriginProof(resetPage, callback, confirmation);

    await expect.poll(() => pathname(resetPage.url())).toBe("/password/admin-recovery");
    const clean = new URL(resetPage.url());
    const flow = clean.searchParams.get("flow") ?? "";
    expect(/^[0-9a-f]{32}$/.test(flow) && clean.searchParams.size === 1).toBe(true);
    const appCookies = await recipient.cookies(resetPage.url());
    const authKey = "kopplas-admin-recovery-session-" + flow;
    const strictCookies = appCookies.filter(({ name }) => name.startsWith("kopplas-admin-recovery-"));
    expect(strictCookies.some(({ name }) => name === "kopplas-admin-recovery-binding-" + flow)).toBe(true);
    expect(strictCookies.some(({ name }) => name === "kopplas-admin-recovery-form-" + flow)).toBe(true);
    expect(strictCookies.some(({ name }) => name === authKey || name.startsWith(authKey + "."))).toBe(true);
    expect(strictCookies.every(({ httpOnly, path }) => httpOnly && path === "/password/admin-recovery")).toBe(true);
    expect(appCookies.some(({ name }) => name === "kopplas-password-recovery")).toBe(false);
    expect((await recipient.cookies(oldPath)).some(({ name }) => name.startsWith("kopplas-admin-recovery-"))).toBe(false);
    expect(await resetPage.evaluate(() => document.cookie.includes("kopplas-admin-recovery-"))).toBe(false);
    await expectAmbientPreserved();
    await resetPage.reload();
    await resetPage.getByLabel("Nytt lösenord").fill(initial);
    await resetPage.getByLabel("Bekräfta lösenord").fill(initial);
    await resetPage.getByRole("button", { name: "Spara lösenord" }).click();
    await expect(resetPage.getByRole("alert")).toContainText("Välj ett annat lösenord");
    expect((await recipient.cookies(resetPage.url())).some(({ name }) => name === authKey || name.startsWith(authKey + "."))).toBe(true);
    await expectAmbientPreserved();
    await resetPage.getByLabel("Nytt lösenord").fill(updated);
    await resetPage.getByLabel("Bekräfta lösenord").fill(updated);
    await resetPage.getByRole("button", { name: "Spara lösenord" }).click();
    await expect(resetPage.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
    expect((await recipient.cookies(resetPage.url())).some(({ name }) => name.startsWith("kopplas-admin-recovery-"))).toBe(false);
    await expectAmbientPreserved();
    await resetPage.reload();
    await expect(resetPage.getByLabel("Nytt lösenord")).toHaveCount(0);

    const verify = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const result = await verify.auth.signInWithPassword({ email, password: updated });
    expect(result.error).toBeNull();
    expect(result.data.user?.id).toBe(userId);
    const { error: oldPasswordError } = await verify.auth.signInWithPassword({ email, password: initial });
    expect(oldPasswordError?.code).toBe("invalid_credentials");
    const [durable] = await adminQuery<{ sends: number; claims: number }>(
      `select count(*)::int as sends, count(i.session_id)::int as claims
       from public.membership_admin_operations op join admin_recovery_private.intents i on i.operation_id = op.id
       where op.membership_id = $1 and op.action = 'reset' and op.outcome = 'succeeded' and i.save_digest is not null`,
      [membershipId],
    );
    expect(durable).toEqual({ sends: 1, claims: 1 });
    await recipient.clearCookies();
    await resetPage.goto(href);
    await resetPage.getByRole("button", { name: "Fortsätt" }).click();
    await expect.poll(() => pathname(resetPage.url())).toBe("/password/admin-recovery");
    expect(new URL(resetPage.url()).searchParams.get("link")).toBe("invalid");
    await expect(resetPage.getByLabel("Nytt lösenord")).toHaveCount(0);
  } finally {
    await recipient.close();
    await adminQuery("delete from public.membership_admin_operations where membership_id = $1", [membershipId]);
    await adminQuery("delete from public.tenant_memberships where id = $1", [membershipId]);
    await service.auth.admin.deleteUser(userId);
  }
});

for (const loseVerifier of [false, true]) {
  test(`[P0] self-service recovery ${loseVerifier ? "offers a fresh link after loss of the verifier" : "works after a reload in the initiating browser"}`, async ({ page }) => {
    if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1 for local Auth proof.");
    assertLocalStack();
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");
    const marker = randomUUID();
    const email = `self-service-recovery-${marker}@example.test`;
    const initial = `Initial-${marker}-Aa1!`;
    const updated = `Updated-${marker}-Aa1!`;
    const admin = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const created = await admin.auth.admin.createUser({ email, password: initial, email_confirm: true });
    if (created.error || !created.data.user) throw new Error("Local recovery identity setup failed.");
    try {
      await page.context().clearCookies();
      await page.goto("/password/update");
      await expect(page.getByRole("alert")).toContainText("Du behöver en giltig återställningslänk.");
      await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);
      await page.goto("/login");
      await page.getByRole("link", { name: "Glömt lösenord?" }).click();
      await page.getByLabel("E-post").fill(email);
      await page.getByRole("button", { name: "Begär återställningslänk" }).click();
      await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
      await page.reload();
      if (loseVerifier) await page.context().clearCookies();
      await page.goto(await confirmationUrl(email));
      await expect.poll(() => pathname(page.url())).toBe("/password/update");

      if (loseVerifier) {
        await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);
        await expect(page.getByRole("status")).toHaveCount(0);
        await page.getByRole("link", { name: "Begär en ny återställningslänk" }).click();
        await expect(page.getByRole("heading", { name: "Återställ lösenord" })).toBeVisible();
      } else {
        await page.getByLabel("Nytt lösenord").fill(updated);
        await page.getByLabel("Bekräfta lösenord").fill(updated);
        await page.getByRole("button", { name: "Spara lösenord" }).click();
        await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
      }

      const verifier = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
      const signedIn = await verifier.auth.signInWithPassword({ email, password: loseVerifier ? initial : updated });
      expect(signedIn.error).toBeNull();
      expect(signedIn.data.user?.id).toBe(created.data.user.id);
    } finally {
      await admin.auth.admin.deleteUser(created.data.user.id);
    }
  });
}

test("[P0] a stale recovery form cannot update a later signed-in account", async ({ page }) => {
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1 for local Auth proof.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");
  const marker = randomUUID();
  const password = `Initial-${marker}-Aa1!`;
  const unexpected = `Wrong-${marker}-Aa1!`;
  const admin = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const accounts: { id: string; email: string }[] = [];
  try {
    for (const suffix of ["recovery", "switched"]) {
      const email = `auth-stale-${suffix}-${marker}@example.test`;
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error("Local recovery identity setup failed.");
      accounts.push({ id: created.data.user.id, email });
    }
    await page.context().clearCookies();
    await page.goto("/password/reset");
    await page.getByLabel("E-post").fill(accounts[0].email);
    await page.getByRole("button", { name: "Begär återställningslänk" }).click();
    await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
    await page.goto(await confirmationUrl(accounts[0].email, "recovery"));
    await page.getByLabel("Nytt lösenord").fill(unexpected);
    await page.getByLabel("Bekräfta lösenord").fill(unexpected);

    const other = await page.context().newPage();
    try {
      await other.goto("/login");
      await other.getByLabel("E-post").fill(accounts[1].email);
      await other.getByLabel("Lösenord", { exact: true }).fill(password);
      await other.getByRole("button", { name: "Logga in", exact: true }).click();
      await expect.poll(() => pathname(other.url())).not.toBe("/login");
    } finally { await other.close(); }

    await page.getByRole("button", { name: "Spara lösenord" }).click();
    await expect(page.getByRole("alert")).toContainText("Begär en ny återställningslänk.");
    await expect(page.getByText("Lösenordet är uppdaterat.", { exact: false })).toHaveCount(0);

    for (const account of accounts) {
      const verifier = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
      const result = await verifier.auth.signInWithPassword({ email: account.email, password });
      expect(result.error).toBeNull();
      expect(result.data.user?.id).toBe(account.id);
    }
  } finally {
    for (const account of accounts) await admin.auth.admin.deleteUser(account.id);
  }
});

// Presentation-only coverage. This context is intentionally unissued: no fixture
// membership, recipient or Auth account is created, queried, sent to or activated.
test.describe("Era anonymous durable invitation rendering", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const scenario of ["landing", "invalid-context"] as const) {
    test(`[P1] ${scenario} is passive and nonprivileged at desktop and phone`, async ({ page }, testInfo) => {
      assertLocalStack();
      const target = new URL("/invite/accept", callbackUrl(testInfo));
      target.searchParams.set("purpose", "membership-invitation-v1");
      target.searchParams.set("membershipId", scenario === "landing" ? randomUUID() : "invalid-context");
      target.searchParams.set("attempt", scenario === "landing" ? "A".repeat(43) : "invalid-context");
      // A caller-supplied date must never become a pre-auth deadline claim.
      target.searchParams.set("deadline", "1999-01-01T00:00:00.000000Z");
      expect((await page.context().cookies()).length).toBe(0);
      let guardedPosts = 0;
      const observe = (request: import("@playwright/test").Request) => {
        const url = new URL(request.url());
        if (request.method() === "POST" && (url.pathname === "/invite/accept"
          || url.pathname.startsWith("/auth/invite/") || ["/auth/v1/otp", "/auth/v1/verify"].includes(url.pathname))) guardedPosts += 1;
      };
      page.on("request", observe);
      try {
        for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "phone", width: 360, height: 640 }] as const) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.goto(target.toString());
          const main = page.getByRole("main");
          await expect(main.getByRole("heading", { name: "Bekräfta inbjudan", exact: true })).toBeVisible();
          await expect(main.locator("time")).toHaveCount(0);
          await expect(main.getByText("1999-01-01", { exact: false })).toHaveCount(0);
          await expect(main.getByRole("button", { name: "Aktivera åtkomst", exact: true })).toHaveCount(0);
          await expect(main.getByLabel("Verifieringskod", { exact: true })).toHaveCount(0);
          if (scenario === "landing") {
            await expect(main.getByLabel("E-postadressen som fick inbjudan", { exact: true })).toBeVisible();
            await expect(main.getByRole("button", { name: "Begär verifieringskod", exact: true })).toBeEnabled();
            await expect(main.getByRole("button", { name: "Använd befintlig inloggning", exact: true })).toBeVisible();
            await expect(main.getByRole("button", { name: "Börja om med en annan e-postadress", exact: true })).toBeVisible();
            await expect(main.getByRole("alert")).toHaveCount(0);
          } else {
            await expect(main.getByRole("alert")).toHaveText("Inbjudan kan inte bekräftas.");
            await expect(main.getByRole("textbox")).toHaveCount(0);
            await expect(main.getByRole("button", { name: "Begär verifieringskod", exact: true })).toHaveCount(0);
            await expect(main.getByRole("button", { name: "Använd befintlig inloggning", exact: true })).toHaveCount(0);
          }
          expect(guardedPosts).toBe(0);
          expect((await page.context().cookies()).filter((cookie) => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name)).length).toBe(0);
          await testInfo.attach(`era-invite-anonymous-${scenario}-${viewport.name}`, {
            body: await page.screenshot(), contentType: "image/png",
          });
        }
      } finally { page.off("request", observe); }
    });
  }
});

async function submitAdminRecoveryWithOriginProof(page: Page, callback: URL, confirmation: Response | null) {
  const ingress = await confirmation?.request().redirectedFrom()?.response();
  expect(await ingress?.headerValue("referrer-policy")).toBe("no-referrer");
  const formUrl = new URL(page.url());
  expect([...formUrl.searchParams.keys()]).toEqual(["handoff"]);
  expect(formUrl.hash === "" && ["intent", "token_hash"].every((key) => {
    const credential = callback.searchParams.get(key);
    return !!credential && !formUrl.href.includes(credential);
  })).toBe(true);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "origin");

  const nullOrigin = await page.request.post(new URL(callback.pathname, callback.origin).href, {
    headers: { origin: "null" },
    form: { handoff: formUrl.searchParams.get("handoff") ?? "" },
    maxRedirects: 0,
  });
  expect(nullOrigin.status()).toBe(400);

  const submitted = page.waitForRequest((request) =>
    request.method() === "POST" && pathname(request.url()) === "/auth/admin-recovery");
  await page.getByRole("button", { name: "Fortsätt" }).click();
  const nativeSubmit = await submitted;
  expect(await nativeSubmit.headerValue("origin") === callback.origin).toBe(true);
  // Compare as a boolean so an unexpected raw referrer cannot enter assertion output.
  expect(await nativeSubmit.headerValue("referer") === `${callback.origin}/`).toBe(true);
}
