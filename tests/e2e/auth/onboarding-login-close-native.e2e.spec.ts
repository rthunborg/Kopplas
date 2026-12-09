import { randomUUID } from "node:crypto";
import { errors, type Browser, type BrowserContext, type Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adminQuery } from "../../../../app/tests/factories/admin-sql";
import { assertLocalStack, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL } from "../../../../app/tests/support/test-env";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { qualifyOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";
import { enrollOnboardingIssuer } from "./onboarding-owned-issuer";
import { armOwnedOnboardingPage, ownsOnboardingRootRequest } from "./native-recipient-auth-page-guard.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { onboardingCases, createLoginCloseObserver } from "./onboarding-login-close-cases.mjs";

const APP = "https://localhost:58343";
const AUTH = "http://127.0.0.1:54321";
const ADMIN_RECIPIENT = "era-password-admin-reset-20261207@example.test";
const CALLBACK = `${APP}/auth/invite/confirm`;
const authCookie = /^sb-.*-auth-token(?:\.\d+)?$/;
type Mode = "login" | "recovery";
type ArmPage = typeof armOwnedOnboardingPage;
type ArmedPage = Awaited<ReturnType<ArmPage>>;

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  storageState: { cookies: [], origins: [] }, ignoreHTTPSErrors: false });

async function proved(marker: string) {
  await test.step(`ERA_LOGIN_CLOSE_PROVED:${marker}`, async () => {});
}

function assertHarness(info: TestInfo) {
  requireOnboardingGuardAdmission();
  assertLocalStack();
  if (info.project.use.baseURL !== APP || LOCAL_SUPABASE_URL !== AUTH
      || process.env.NEXT_PUBLIC_APP_URL !== APP || process.env.SUPABASE_TEST_REQUIRED !== "1"
      || info.retry !== 0 || info.project.retries !== 0) throw new Error("ISOLATED_LOGIN_CLOSE_HARNESS_REFUSED");
}

async function guardedContext(browser: Browser, mode: Mode, expectedEmail: string, arm: ArmPage, memberPath?: string, purpose: "DEFAULT" | "UPDATED_PASSWORD_RECIPIENT" = "DEFAULT") {
  const updatedPasswordRecipient = purpose === "UPDATED_PASSWORD_RECIPIENT";
  if (purpose !== "DEFAULT" && !(updatedPasswordRecipient && mode === "login" && expectedEmail === ADMIN_RECIPIENT)) {
    throw new Error("ONBOARDING_RECIPIENT_VIEWPORT_PURPOSE");
  }
  const policy = loadOnboardingBuildPolicy();
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] },
    ignoreHTTPSErrors: false, serviceWorkers: "block", acceptDownloads: false,
    ...(updatedPasswordRecipient || mode === "login" && /^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(expectedEmail)
      ? { viewport: { width: 360, height: 640 } } : {}) });
  let forbidden = false;
  let verify: string | null = null;
  let verifyIssued = false;
  let authPostCount = 0;
  let armedGuard: ArmedPage | undefined;
  let page: Page | undefined, exposed = false;
  try {
    await context.routeWebSocket(/.*/, socket => { forbidden = true; socket.close(); });
    await context.route("**/*", async route => {
      const request = route.request();
      if (!exposed || !ownsOnboardingRootRequest(request, page)) {
        forbidden = true;
        return route.abort("blockedbyclient");
      }
      const url = new URL(request.url()), method = request.method();
      if (!url.username && !url.password && url.origin === APP
          && onboardingAppRequestAllowed({ url: request.url(), method }, policy, memberPath)) return route.continue();
      if (!url.username && !url.password && url.origin === AUTH) {
        if (mode === "recovery" && method === "GET" && request.isNavigationRequest() && url.href === verify) {
          verify = null;
          return route.continue();
        }
        const login = mode === "login" && url.pathname === "/auth/v1/token" && url.searchParams.size === 1
          && url.searchParams.get("grant_type") === "password";
        const recovery = mode === "recovery" && url.pathname === "/auth/v1/recover" && url.searchParams.size === 1
          && url.searchParams.get("redirect_to") === CALLBACK;
        if ((login || recovery) && request.headers().origin === APP) {
          if (method === "OPTIONS" && request.headers()["access-control-request-method"] === "POST") return route.continue();
          if (method === "POST" && ++authPostCount === 1) {
            try {
              const body = request.postDataJSON() as { email?: unknown } | null;
              if (body?.email === expectedEmail) return route.continue();
            } catch { /* The request is refused below. */ }
          }
        }
      }
      forbidden = true;
      return route.abort("blockedbyclient");
    });
    page = await context.newPage();
    if (page.url() !== "about:blank") throw new Error("ONBOARDING_RECOVERY_CONTEXT_NOT_BLANK");
    const armed = await arm({ context, page, mode, expectedEmail, memberPath });
    if (typeof armed?.allowOwnedRecovery !== "function" || typeof armed.beginClose !== "function" || typeof armed.requireClosed !== "function") {
      throw new Error("ONBOARDING_RECOVERY_CARRIER_GUARD");
    }
    armedGuard = armed;
    exposed = true;
    return {
      context, page,
      authCounts: () => ({ post: authPostCount, verifyIssued, verifyPending: verify !== null }),
      issuerAdminNavigation: () => armed.issuerAdminNavigation(), recipientAdminNavigation: () => armed.recipientAdminNavigation(),
      async allowOwnedRecovery(href: string) {
        if (mode !== "recovery" || verifyIssued) throw new Error("ONBOARDING_RECOVERY_LINK_REUSE");
        await armed.allowOwnedRecovery(href);
        verifyIssued = true;
        verify = href;
      },
      async close(recordFreshClose?: (point: string) => void) {
        const record = updatedPasswordRecipient ? recordFreshClose : undefined;
        const observe = (point: string) => { try { record?.(point); } catch { /* Preserve native closure. */ } };
        if (record) observe("POST_SAVE_FRESH_CLOSE_ENTERED");
        let failure = "POST_SAVE_FRESH_CLOSE_UNAVAILABLE";
        try {
          exposed = false;
          armed.beginClose();
          failure = "POST_SAVE_FRESH_CLOSE_CONTEXT_REJECTED";
          await context.close();
          failure = "POST_SAVE_FRESH_CLOSE_UNAVAILABLE";
          await armed.requireClosed(record ? (point: string) => { failure = point; } : undefined, record !== undefined);
          if (forbidden || verify !== null) {
            if (forbidden) failure = "POST_SAVE_FRESH_CLOSE_OUTER_FORBIDDEN";
            throw new Error("ONBOARDING_RECOVERY_CONTEXT_POLICY");
          }
        } catch (error) {
          if (record) observe(failure);
          throw error;
        }
      },
    };
  } catch {
    exposed = false;
    armedGuard?.beginClose();
    await context.close();
    await armedGuard?.requireClosed();
    throw new Error("ONBOARDING_RECOVERY_CONTEXT_SETUP");
  }
}

type OwnedContext = Awaited<ReturnType<typeof guardedContext>>;

async function ready(locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await expect.poll(() => locator.evaluate(element => Object.keys(element).some(key => key.startsWith("__react")))).toBe(true);
}

async function enter(input: Locator, secret: string) {
  await input.evaluate((element, value) => {
    if (!(element instanceof HTMLInputElement)) throw new Error("ONBOARDING_RECOVERY_INPUT");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error("ONBOARDING_RECOVERY_INPUT");
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, secret);
}

async function signedOut(context: BrowserContext, page: Page) {
  expect((await context.cookies()).length).toBe(0);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Logga in", exact: true })).toBeVisible();
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(false);
}

async function loginByUi(own: OwnedContext, email: string, password: string, company: string, admin: boolean, issuerPoint?: (value: string) => void) {
  const { context, page } = own;
  await signedOut(context, page);
  issuerPoint?.("ISSUER_SIGNED_OUT");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await ready(submit);
  issuerPoint?.("ISSUER_SUBMIT_READY");
  await enter(page.getByLabel("E-post", { exact: true }), email);
  await enter(page.getByLabel("Lösenord", { exact: true }), password);
  issuerPoint?.("ISSUER_INPUTS_READY");
  await submit.click();
  issuerPoint?.("ISSUER_CLICK_RETURNED");
  await expect.poll(() => pathname(page.url())).toBe(admin ? "/dashboard" : "/my-day");
  issuerPoint?.("ISSUER_LANDING");
  await expect.poll(async () => await page.getByTestId("tenant-context").textContent() === company).toBe(true);
  issuerPoint?.("ISSUER_TENANT");
  await expect.poll(async () => await page.getByTestId("current-user").textContent() === email).toBe(true);
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(true);
  issuerPoint?.("ISSUER_IDENTITY");
  if (issuerPoint && /^onboarding-issuer-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example\.test$/.test(email)) return;
  try {
    await page.goto("/admin/users");
  } catch (error) {
    // Closed diagnostic only; recording failure must not replace the original throw.
    try {
      const outcome = error instanceof errors.TimeoutError ? "TIMEOUT" : "OTHER_REJECTION";
      const decision = email === ADMIN_RECIPIENT ? own.recipientAdminNavigation() : own.issuerAdminNavigation();
      issuerPoint?.(email === ADMIN_RECIPIENT && outcome === "OTHER_REJECTION" ? `FRESH_RECIPIENT_ADMIN_${decision}` : `ISSUER_ADMIN_${outcome}_${decision}`);
    } catch { /* Preserve native failure and existing cleanup. */ }
    throw error;
  }
  issuerPoint?.("ISSUER_ADMIN_NAVIGATION");
  await expect(page.getByRole("heading", { name: admin ? "Användare & roller" : "Ingen åtkomst", exact: true })).toBeVisible();
  issuerPoint?.("ISSUER_ADMIN_HEADING");
}

const pathname = (url: string) => new URL(url).pathname;

async function activeRecipient(userId: string, membershipId: string, tenantId: string) {
  const [row] = await adminQuery<{ ok: boolean }>(`select count(*)=1 and bool_and(
    m.tenant_id=$3 and m.id=$4 and m.status='active' and m.role='tenant_admin'
    and lower(m.invited_email)=$2 and u.email_confirmed_at is not null
    and array(select r.role from public.membership_roles r where r.membership_id=m.id order by r.role)
      =array['tenant_admin']::text[]) as ok from auth.users u
    join public.tenant_memberships m on m.user_id=u.id where u.id=$1 and lower(u.email)=$2`,
  [userId, ADMIN_RECIPIENT, tenantId, membershipId]);
  expect(row?.ok === true).toBe(true);
}

async function requireNoRecipient(id?: string, membershipId?: string) {
  const [row] = await adminQuery<{ clean: boolean }>(`select
    not exists(select 1 from auth.users where lower(email)=$1 or id=$2::uuid)
    and not exists(select 1 from public.tenant_memberships
      where lower(invited_email)=$1 or user_id=$2::uuid or id=$3::uuid)
    and not exists(select 1 from admin_recovery_private.intents where user_id=$2::uuid or membership_id=$3::uuid)
    and not exists(select 1 from public.membership_admin_operations where membership_id=$3::uuid) as clean`,
  [ADMIN_RECIPIENT,id ?? null,membershipId ?? null]);
  if (row?.clean !== true) throw new Error("RENEWAL_RECIPIENT_ABSENCE_REFUSED");
}

test(onboardingCases[0].id, async ({ browser, context }, info) => {
  test.setTimeout(240_000);
  expect(context.pages().length).toBe(0);
  assertHarness(info);
  await qualifyOnboardingDefaultDenial(browser);

  const marker = randomUUID();
  const membershipId = randomUUID();
  const password = `Updated-${randomUUID()}-Aa1!`;
  const service = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const enrollment = enrollOnboardingIssuer();
  let userId: string | undefined;
  let fresh: OwnedContext | undefined;
  let primaryFailed = false;
  let primary: unknown;
  let cleanupFailed = false;

  try {
    await requireNoRecipient(undefined, membershipId);
    const fixture = await enrollment.provision();
    const created = await service.auth.admin.createUser({ email: ADMIN_RECIPIENT, password, email_confirm: true,
      app_metadata: { kopplas_renewal_fixture: marker } });
    const recipient = created.data.user;
    if (recipient?.email?.toLowerCase() === ADMIN_RECIPIENT && recipient.app_metadata?.kopplas_renewal_fixture === marker
        && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(recipient.id)) userId = recipient.id;
    if (created.error || !userId || !recipient?.email_confirmed_at) throw new Error("ISOLATED_LOGIN_CLOSE_SEED_REFUSED");

    await adminQuery(`insert into public.tenant_memberships (id,tenant_id,user_id,role,status,invited_email)
      values ($1,$2,$3,'tenant_admin','active',$4)`, [membershipId,fixture.tenantA.id,userId,ADMIN_RECIPIENT]);
    await adminQuery(`insert into public.membership_roles(tenant_id,membership_id,role)
      values ($1,$2,'tenant_admin')`, [membershipId,fixture.tenantA.id]);
    await activeRecipient(userId,membershipId,fixture.tenantA.id);
    expect(fixture.adminA.id !== userId && fixture.adminA.email !== ADMIN_RECIPIENT).toBe(true);
    await proved("FIXTURE_SEEDED");

    fresh = await guardedContext(browser,"login",ADMIN_RECIPIENT,armOwnedOnboardingPage,
      `/admin/users/${membershipId}`,"UPDATED_PASSWORD_RECIPIENT");
    await loginByUi(fresh,ADMIN_RECIPIENT,password,fixture.tenantA.name,true);
    await activeRecipient(userId,membershipId,fixture.tenantA.id);
    await proved("LOGIN_AND_ROLE_VERIFIED");
    const onFirstClose = createLoginCloseObserver(info);
    await fresh.close(onFirstClose);
    fresh = undefined;
    await proved("GUARDED_CLOSE_RETURNED");
  } catch (error) {
    primaryFailed = true;
    primary = error;
  } finally {
    if (fresh) {
      try { await fresh.close(); }
      catch { cleanupFailed = true; }
    }
    let fixtureClosed = userId !== undefined;
    try {
      if ((await enrollment.cleanup()).status === "UNKNOWN") fixtureClosed = false;
    } catch { fixtureClosed = false; }
    try {
      if (userId && (await service.auth.admin.deleteUser(userId)).error) fixtureClosed = false;
      await requireNoRecipient(userId,membershipId);
    } catch { fixtureClosed = false; }
    if (fixtureClosed) {
      try { await proved("OWNED_FIXTURE_ABSENT"); }
      catch { cleanupFailed = true; }
    } else cleanupFailed = true;
  }
  if (primaryFailed) throw primary;
  if (cleanupFailed) throw new Error("ISOLATED_LOGIN_CLOSE_CLEANUP_UNVERIFIED");
});
