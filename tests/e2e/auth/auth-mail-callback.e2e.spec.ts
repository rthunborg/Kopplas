/**
 * Real local Auth-mail proof for Story 11.3's browser completion handoff.
 * Mailpit receives the provider mail; no callback URL or Auth token is logged.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { witness } from "./native-recipient-case-diagnostic.mjs";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { createClient } from "@supabase/supabase-js";
import { adminQuery } from "../../../../app/tests/factories/admin-sql";
import {
  assertLocalStack,
  LOCAL_SUPABASE_ANON_KEY,
  LOCAL_SUPABASE_SERVICE_ROLE_KEY,
  LOCAL_SUPABASE_URL,
} from "../../../../app/tests/support/test-env";

const MAILPIT_URL = process.env.SUPABASE_TEST_MAILPIT_URL ?? "http://127.0.0.1:54324";

// One-time links may contain credentials in fragments. Never retain them in a
// trace, including Playwright's retry trace.
test.use({ trace: "off" });

type MailMessage = { ID?: string; To?: Array<{ Address?: string }> };
type Fixture = { tenantA: { id: string }; adminA: { id: string } };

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

async function confirmationUrl(address: string): Promise<string> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${MAILPIT_URL}/api/v1/messages`, { signal: AbortSignal.timeout(2_000) });
    if (!response.ok) throw new Error(`Mailpit list failed: ${response.status}`);
    const messages = (await response.json() as { messages?: MailMessage[] }).messages ?? [];
    const message = messages.find((item) => item.To?.some((to) => to.Address === address));
    if (message?.ID) {
      const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${encodeURIComponent(message.ID)}`, { signal: AbortSignal.timeout(2_000) });
      if (!detail.ok) throw new Error(`Mailpit detail failed: ${detail.status}`);
      for (const candidate of stringsWithin(await detail.json()).flatMap((text) => [text, htmlDecoded(text)])) {
        const match = candidate.match(/https?:[^"'\s<>]+/);
        if (match && htmlDecoded(match[0]).startsWith(`${LOCAL_SUPABASE_URL}/auth/v1/verify`)) return htmlDecoded(match[0]);
      }
      throw new Error("Mailpit receipt did not contain a Supabase Auth verification URL.");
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

test("[P0] local Auth invitation establishes a session then activates the matching membership", async ({ page }, testInfo) => {
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1: callback evidence must not silently skip.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");

  const marker = randomUUID();
  const email = `auth-callback-invite-${marker}@example.test`;
  const membershipId = randomUUID();
  const attempt = randomUUID().replaceAll("-", "");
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
    await page.getByRole("button", { name: "Aktivera åtkomst" }).click();
    await expect(page.getByRole("status")).toHaveText("Åtkomsten är aktiverad.");
    const [membership] = await adminQuery<{ user_id: string | null; status: string }>(
      "select user_id, status from public.tenant_memberships where id = $1",
      [membershipId],
    );
    expect(membership).toEqual({ user_id: userId, status: "active" });
  } finally {
    if (userId) await auth.auth.admin.deleteUser(userId);
  }
});

test("[P0] local Auth recovery email establishes a recovery session and persists the new password", async ({ page }, testInfo) => {
  if (process.env.SUPABASE_TEST_REQUIRED !== "1") throw new Error("Set SUPABASE_TEST_REQUIRED=1: callback evidence must not silently skip.");
  assertLocalStack();
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(MAILPIT_URL)) throw new Error("Mail proof must use a loopback SMTP sink.");

  const marker = randomUUID();
  const email = `auth-callback-recovery-${marker}@example.test`;
  const updatedPassword = `Updated-${marker}-Aa1!`;
  const auth = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  let userId: string | undefined;
  try {
    const created = await auth.auth.admin.createUser({ email, password: `Initial-${marker}-Aa1!`, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(`Local Auth user setup failed: ${created.error?.message ?? "no user"}`);
    userId = created.data.user.id;
    const reset = await auth.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl(testInfo) });
    if (reset.error) throw new Error(`Local Auth reset failed: ${reset.error.message}`);

    await page.context().clearCookies();
    await page.goto(await confirmationUrl(email));
    await expect.poll(() => pathname(page.url())).toBe("/password/update");
    await page.getByLabel("New password").fill(updatedPassword);
    await page.getByLabel("Confirm password").fill(updatedPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByRole("status")).toHaveText("Your password has been updated. You can now continue to the app.");

    const verifier = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const verified = await verifier.auth.signInWithPassword({ email, password: updatedPassword });
    expect(verified.error).toBeNull();
    expect(verified.data.user?.id).toBe(userId);
  } finally {
    if (userId) await auth.auth.admin.deleteUser(userId);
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

/** Native real local Auth + DB supplement, not the passive/unissued render cases. */
test.describe("Era native recipient first-admin supplement", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const mode of ["renewed-current", "legacy-expired"] as const) {
    test(`[P0] ${mode}: native short code, guarded deadline and intended first-admin outcome`, async ({ page }, testInfo) => {
      test.setTimeout(mode === "renewed-current" ? 360_000 : 180_000);
      await witness(test, "CASE_ENTRY");
      await witness(test, "PRETRY_GUARDS_ENTERED");
      assertLocalStack();
      if (process.env.SUPABASE_TEST_REQUIRED !== "1" || process.env.TENANT_PROVISIONING_ENABLED !== "true" || process.env.INVITATION_SEVEN_DAY_TEMPLATES_READY !== "true"
          || !/^http:\/\/127\.0\.0\.1(?::\d+)?$/.test(MAILPIT_URL)) throw new Error("NATIVE_RECIPIENT_RUNTIME_NOT_QUALIFIED");
      await witness(test, "PRETRY_ORIGIN_ENTERED");
      const configured = testInfo.project.use.baseURL;
      if (typeof configured !== "string") throw new Error("NATIVE_RECIPIENT_HTTPS_ORIGIN_REQUIRED");
      const app = new URL(configured);
      if (app.protocol !== "https:" || app.hostname !== "127.0.0.1" || app.username || app.password || app.search || app.hash
          || app.pathname !== "/" || process.env.NEXT_PUBLIC_APP_URL !== app.origin) throw new Error("NATIVE_RECIPIENT_HTTPS_ORIGIN_REQUIRED");
      await witness(test, "PRETRY_FACTORY_IMPORT_ENTERED");
      const { createNativeRecipientFirstAdminFixture } = await import("../../factories/platform-operators");
      const email = "era-seven-day-capture-20261204@example.test";
      const captured = new Set<string>();
      let stage = "SETUP", failedStage: string | null = null, cleanupFailed = false;
      let cookieCleanupFailed = false, ownedCleanupFailed = false;
      let diagnosticCaptureCleanupFailed = false;
      let owned: Awaited<ReturnType<typeof createNativeRecipientFirstAdminFixture>> | undefined;
      const json = async (suffix: string, init?: RequestInit): Promise<unknown> => {
        const response = await fetch(`${MAILPIT_URL}${suffix}`, { ...init, redirect: "error", signal: AbortSignal.timeout(3_000) });
        if (!response.ok) throw new Error("NATIVE_CAPTURE_API_UNAVAILABLE");
        const chunks: Uint8Array[] = []; let size = 0;
        if (response.body) { const reader = response.body.getReader(); try { for (;;) { const next = await reader.read(); if (next.done) break;
          size += next.value.length; if (size > 131_072) throw new Error("NATIVE_CAPTURE_CAP"); chunks.push(next.value); } } finally { reader.releaseLock(); } }
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
      };
      const messages = async () => {
        const body = await json("/api/v1/messages") as { total?: number; messages?: MailMessage[] };
        if (!Array.isArray(body.messages) || body.messages.length > 20 || body.total !== body.messages.length) throw new Error("NATIVE_CAPTURE_INVENTORY_UNAVAILABLE");
        return body.messages;
      };
      await witness(test, "PRETRY_BASELINE_ENTERED");
      const baseline = new Set((await messages()).map(item => item.ID));
      await witness(test, "PRETRY_BASELINE_PASSED");
      const detail = async (item: MailMessage) => {
        if (!item.ID || !/^[A-Za-z0-9-]{1,128}$/.test(item.ID) || baseline.has(item.ID)) throw new Error("NATIVE_CAPTURE_CUSTODY");
        const body = await json(`/api/v1/message/${item.ID}`) as { To?: Array<{ Address?: string }>; Text?: string };
        if (body.To?.length !== 1 || body.To[0].Address !== email) throw new Error("NATIVE_CAPTURE_RECIPIENT");
        captured.add(item.ID); if (captured.size > 6) throw new Error("NATIVE_CAPTURE_COUNT");
        return body;
      };
      const codeAfter = async (before: Set<string | undefined>) => {
        const until = Date.now() + 15_000;
        while (Date.now() < until) {
          const matches = (await messages()).filter(item => item.ID && !before.has(item.ID) && item.To?.some(to => to.Address === email));
          if (matches.length > 1) throw new Error("NATIVE_CAPTURE_AMBIGUOUS_CODE");
          if (matches[0]) {
            const body = await detail(matches[0]);
            const codes = [...String(body.Text ?? "").matchAll(/(?:^|\D)(\d{8})(?!\d)/g)];
            if (codes.length !== 1) throw new Error("NATIVE_CAPTURE_CODE_TEMPLATE_UNAVAILABLE");
            return codes[0][1];
          }
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        throw new Error("NATIVE_CAPTURE_CODE_UNAVAILABLE");
      };
      // Secret arguments are transient evaluation inputs. No fill log, trace,
      // video, automatic failure screenshot, or attached code/email is retained.
      const enter = async (label: string, value: string) => {
        await page.getByLabel(label, { exact: true }).evaluate((element, input) => {
          if (!(element instanceof HTMLInputElement)) throw new Error("NATIVE_INPUT_UNAVAILABLE");
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          if (!setter) throw new Error("NATIVE_INPUT_UNAVAILABLE");
          setter.call(element, input); element.dispatchEvent(new Event("input", { bubbles: true }));
          element.dispatchEvent(new Event("change", { bubbles: true }));
        }, value);
      };
      await witness(test, "PRETRY_LOCATORS_ENTERED");
      const main = page.getByRole("main");
      const shot = async (state: "code-error" | "code-entry" | "current" | "expired") => {
        // Every allowed capture has no visible actual code or recipient address.
        expect(await main.locator('input[type="email"]').count() === 0).toBe(true);
        const code = main.getByLabel("Verifieringskod", { exact: true });
        expect(await code.count() === 0 || await code.inputValue() === "").toBe(true);
        for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "phone", width: 360, height: 640 }] as const) {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await expect(main.getByRole("heading", { name: "Bekräfta inbjudan", exact: true })).toBeVisible();
          await testInfo.attach(`era-native-recipient-${state}-${viewport.name}`, { body: await page.screenshot(), contentType: "image/png" });
        }
      };
      try {
        await witness(test, "BODY_ENTER_SETUP");
        owned = await createNativeRecipientFirstAdminFixture(app.origin, mode);
        expect(owned.legacyTimelineControlled).toBe(true);
        expect(owned.renewedSameUnconfirmedIdentity === (mode === "renewed-current")).toBe(true);
        for (const item of await messages()) if (item.ID && !baseline.has(item.ID) && item.To?.some(to => to.Address === email)) await detail(item);
        stage = "NATIVE_CODE_ENTRY";
        await witness(test, "BODY_ENTER_NATIVE_CODE_ENTRY");
        // Real configured one-minute provider spacing; no global TTL/time change.
        await new Promise(resolve => setTimeout(resolve, 65_000));
        await page.goto(owned.landingUrl).catch(() => { throw new Error("NATIVE_LANDING_NAVIGATION_UNAVAILABLE"); });
        await expect(main.getByRole("heading", { name: "Bekräfta inbjudan", exact: true })).toBeVisible();
        await expect(main.locator("time")).toHaveCount(0);
        const firstBefore = new Set((await messages()).map(item => item.ID));
        await enter("E-postadressen som fick inbjudan", email);
        await main.getByRole("button", { name: "Begär verifieringskod", exact: true }).click();
        await expect(main.getByLabel("Verifieringskod", { exact: true })).toBeVisible();
        let freshCode = await codeAfter(firstBefore);
        if (mode === "renewed-current") {
          stage = "REAL_NONMATCHING_CODE_REFUSAL";
          await witness(test, "BODY_ENTER_REAL_NONMATCHING_CODE_REFUSAL");
          const wrong = freshCode === "00000000" ? "11111111" : "00000000";
          freshCode = "";
          await enter("Verifieringskod", wrong);
          await main.getByRole("button", { name: "Verifiera inloggning", exact: true }).click();
          await expect(main.getByRole("alert")).toHaveText("Verifieringen kunde inte bekräftas.");
          await expect(main.getByRole("button", { name: "Begär en ny kod", exact: true })).toBeEnabled();
          await expect(main.getByRole("button", { name: "Börja om med en annan e-postadress", exact: true })).toBeEnabled();
          await enter("Verifieringskod", ""); await shot("code-error");
          stage = "EXPLICIT_NEW_CODE_CLEARS_STALE_ERROR";
          await witness(test, "BODY_ENTER_EXPLICIT_NEW_CODE_CLEARS_STALE_ERROR");
          const prior = await owned.read();
          await main.getByRole("button", { name: "Begär en ny kod", exact: true }).click();
          await expect(main.getByRole("alert")).toHaveCount(0);
          expect(await main.getByLabel("Verifieringskod", { exact: true }).inputValue() === "").toBe(true);
          const after = await owned.read();expect(after.deadline === prior.deadline && !after.active && !after.ready).toBe(true);
          await shot("code-entry");
          // Neutral request UI is not a claim that the rate-limited provider sent.
          stage = "RESTART_CLEARS_NATIVE_ATTEMPT";
          await witness(test, "BODY_ENTER_RESTART_CLEARS_NATIVE_ATTEMPT");
          await main.getByRole("button", { name: "Börja om med en annan e-postadress", exact: true }).click();
          await expect(main.getByRole("alert")).toHaveCount(0);await expect(main.locator("time")).toHaveCount(0);
          await expect(main.getByLabel("Verifieringskod", { exact: true })).toHaveCount(0);
          expect(await main.getByLabel("E-postadressen som fick inbjudan", { exact: true }).inputValue() === "").toBe(true);
          await new Promise(resolve => setTimeout(resolve, 65_000));
          const before = new Set((await messages()).map(item => item.ID));
          await enter("E-postadressen som fick inbjudan", email);
          await main.getByRole("button", { name: "Begär verifieringskod", exact: true }).click();
          freshCode = await codeAfter(before);
        }
        stage = "ACTUAL_CODE_VERIFIED_GUARDED_METADATA";
        await witness(test, "BODY_ENTER_ACTUAL_CODE_VERIFIED_GUARDED_METADATA");
        await enter("Verifieringskod", freshCode);freshCode = "";
        await main.getByRole("button", { name: "Verifiera inloggning", exact: true }).click();
        await expect(main.locator("time")).toHaveCount(1);
        const metadata = await owned.read();
        expect(await main.locator("time").getAttribute("datetime") === metadata.deadline).toBe(true);
        await main.getByRole("button", { name: "Kontrollera inbjudan igen", exact: true }).click();
        expect(await main.locator("time").getAttribute("datetime") === metadata.deadline).toBe(true);
        if (mode === "legacy-expired") {
          stage = "VERIFIED_EXPIRED_NO_ACTIVATION";
          await witness(test, "BODY_ENTER_VERIFIED_EXPIRED_NO_ACTIVATION");
          await expect(main.getByText("Inbjudan har gått ut. Ett nytt godkännande måste begäras från den som bjöd in dig.", { exact: true })).toBeVisible();
          await expect(main.getByRole("button", { name: "Aktivera åtkomst", exact: true })).toHaveCount(0);
          expect(metadata.expired && !metadata.active && !metadata.intendedIdentity && metadata.intendedRole && !metadata.ready).toBe(true);
          await shot("expired");
        } else {
          stage = "VERIFIED_CURRENT_INTENDED_FIRST_ADMIN";
          await witness(test, "BODY_ENTER_VERIFIED_CURRENT_INTENDED_FIRST_ADMIN");
          expect(!metadata.expired && !metadata.active && metadata.intendedRole && !metadata.ready).toBe(true);
          await expect(main.getByRole("button", { name: "Aktivera åtkomst", exact: true })).toBeEnabled();
          await shot("current");
          stage = "FINAL_ACCEPT_REVALIDATES_ROLE_IDENTITY_AND_READY";
          await witness(test, "BODY_ENTER_FINAL_ACCEPT_REVALIDATES_ROLE_IDENTITY_AND_READY");
          await main.getByRole("button", { name: "Aktivera åtkomst", exact: true }).click();
          await expect(main.getByRole("status").filter({ hasText: "Åtkomsten är aktiverad." })).toBeVisible();
          const active = await owned.read();expect(active.active && active.intendedIdentity && active.intendedRole && active.ready).toBe(true);
        }
        await witness(test, "BODY_PATH_COMPLETED");
      } catch (failure) { failedStage = stage;
        await witness(test, `BODY_FAILURE_${stage}`);
        if (!owned && (!(failure instanceof Error) || failure.message !== "NATIVE_RECIPIENT_SETUP_FAILED")) cleanupFailed = true;
      }
      finally {
        await witness(test, "COOKIE_CLEANUP_ENTERED");
        try { await page.context().clearCookies(); } catch { cookieCleanupFailed = true; }
        await witness(test, cookieCleanupFailed ? "COOKIE_CLEANUP_FAILED" : "COOKIE_CLEANUP_PASSED");
        await witness(test, "OWNED_CLEANUP_ENTERED");
        try { if (owned) await owned.cleanup(); } catch { ownedCleanupFailed = true; }
        await witness(test, ownedCleanupFailed ? "OWNED_CLEANUP_FAILED" : owned ? "OWNED_CLEANUP_PASSED" : "OWNED_CLEANUP_NOT_CREATED");
        await witness(test, "CAPTURE_CLEANUP_ENTERED");
        try {
          for (const item of await messages()) if (item.ID && !baseline.has(item.ID) && item.To?.some(to => to.Address === email)) await detail(item);
          const ids = [...captured];
          if (ids.length) {
            if (ids.length > 6 || new Set(ids).size !== ids.length || ids.some(id => baseline.has(id) || !/^[A-Za-z0-9-]{1,128}$/.test(id))) throw new Error("NATIVE_CAPTURE_CLEANUP_CUSTODY");
            const removed = await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ IDs: ids }), redirect: "error", signal: AbortSignal.timeout(3_000) });
            if (!removed.ok || (await messages()).some(item => item.ID && captured.has(item.ID))) throw new Error("NATIVE_CAPTURE_CLEANUP_UNVERIFIED");
          }
        } catch { cleanupFailed = true; diagnosticCaptureCleanupFailed = true; }
        await witness(test, diagnosticCaptureCleanupFailed ? "CAPTURE_CLEANUP_FAILED" : "CAPTURE_CLEANUP_PASSED");
      }
      // Preserve native failure and cleanup failure independently without raw
      // Auth errors, callback URLs, emails, codes or DOM input values in reports.
      const failures = [failedStage ? new Error(`NATIVE_RECIPIENT_DOM_${failedStage}`) : null,
        cookieCleanupFailed ? new Error("NATIVE_RECIPIENT_BROWSER_COOKIE_CLEANUP_UNVERIFIED") : null,
        ownedCleanupFailed ? new Error("NATIVE_RECIPIENT_FIXTURE_CLEANUP_UNVERIFIED") : null,
        cleanupFailed ? new Error("NATIVE_RECIPIENT_CLEANUP_UNVERIFIED") : null].filter((value): value is Error => value !== null);
      if (failures.length) throw new AggregateError(failures, "NATIVE_RECIPIENT_PROOF_FAILED");
      await witness(test, "CASE_RETURNED");
    });
  }
});
