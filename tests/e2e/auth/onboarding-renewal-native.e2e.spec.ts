import { requireReceiverPreflight } from "./receiver-boundary-preflight";
import { createRenewalSetupPoint, observeRenewalIssuerPasswordTransport, createRenewalFreshLoginDiagnostic } from "./onboarding-native-cases.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { qualifyOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";
import { createHash, randomUUID } from "node:crypto";
import { types as nodeUtilTypes } from "node:util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { errors, type Browser, type BrowserContext, type Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adminQuery, adminSession } from "../../../../app/tests/factories/admin-sql";
import {
  assertLocalStack, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL,
} from "../../../../app/tests/support/test-env";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { appLocations } from "./native-recipient-exact-app.mjs";
import { enrollOnboardingIssuer, type OnboardingIssuer } from "./onboarding-owned-issuer";
import { armOwnedOnboardingPage, ownsOnboardingRootRequest } from "./native-recipient-auth-page-guard.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
const APP = "https://localhost:58343";
const AUTH = "http://127.0.0.1:54321";
const MAIL = "http://127.0.0.1:54324";
const ADMIN_RECIPIENT = "era-password-admin-reset-20261207@example.test";
const CALLBACK = `${APP}/auth/invite/confirm`;
const ADMIN_INGRESS = "/auth/admin-recovery";
const UPDATE = "/password/update";
const authCookie = /^sb-.*-auth-token(?:\.\d+)?$/;
const mailIdShape = /^[A-Za-z0-9-]{1,128}$/;
type Recipient = typeof ADMIN_RECIPIENT;
type MailHeader = { ID?: string; To?: Array<{ Address?: string }> };
type MailBody = MailHeader & { Text?: string; HTML?: string };
type Mode = "login" | "recovery";
type Marker = string;

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  storageState: { cookies: [], origins: [] }, ignoreHTTPSErrors: false });

async function proved(marker: Marker) {
  await test.step(`ERA_RENEWAL_PROVED:${marker}`, async () => {});
}

function assertHarness(info: TestInfo) {
  assertLocalStack();
  if (info.project.use.baseURL !== APP || LOCAL_SUPABASE_URL !== AUTH
      || process.env.SUPABASE_TEST_MAILPIT_URL !== MAIL || process.env.NEXT_PUBLIC_APP_URL !== APP
      || process.env.SUPABASE_TEST_REQUIRED !== "1" || process.env.ADMIN_RECOVERY_TEMPLATE_READY !== "true"
      || info.retry !== 0 || info.project.retries !== 0) throw new Error("ONBOARDING_RECOVERY_HARNESS_BINDING");
}

async function mailRequest(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${MAIL}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(3_000) });
  if (!response.ok) throw new Error("ONBOARDING_RECOVERY_MAIL_API");
  return response;
}

async function mailJson(path: string): Promise<unknown> {
  const response = await mailRequest(path);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("ONBOARDING_RECOVERY_MAIL_BODY");
  const pieces: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const piece = await reader.read();
      if (piece.done) break;
      bytes += piece.value.length;
      if (bytes > 131_072) { await reader.cancel(); throw new Error("ONBOARDING_RECOVERY_MAIL_CAP"); }
      pieces.push(piece.value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(pieces).toString("utf8"));
}

async function captures(): Promise<MailHeader[]> {
  const inventory = await mailJson("/api/v1/messages") as { total?: number; messages?: MailHeader[] };
  if (!Array.isArray(inventory.messages) || inventory.messages.length > 20
      || inventory.total !== inventory.messages.length) throw new Error("ONBOARDING_RECOVERY_MAIL_INVENTORY");
  return inventory.messages;
}

async function ownedMailbox(email: Recipient) {
  const initial = await captures();
  const belongs = (message: MailHeader) => message.To?.some(to => to.Address === email) === true;
  if (initial.some(belongs)) throw new Error("ONBOARDING_RECOVERY_MAIL_PREEXISTING");
  const baseline = new Set(initial.map(message => message.ID));
  let ownedId: string | undefined;
  async function selected() {
    const mine = (await captures()).filter(belongs);
    if (mine.length > 1) throw new Error("ONBOARDING_RECOVERY_MAIL_BUDGET");
    const message = mine[0];
    if (!message) return;
    if (!message.ID || !mailIdShape.test(message.ID) || baseline.has(message.ID)
        || message.To?.length !== 1) throw new Error("ONBOARDING_RECOVERY_MAIL_CUSTODY");
    return message.ID;
  }
  return {
    async take(): Promise<MailBody> {
      if (ownedId) throw new Error("ONBOARDING_RECOVERY_MAIL_REUSE");
      const until = Date.now() + 15_000;
      while (Date.now() < until) {
        const id = await selected();
        if (id) {
          const message = await mailJson(`/api/v1/message/${id}`) as MailBody;
          if (message.To?.length !== 1 || !belongs(message)) throw new Error("ONBOARDING_RECOVERY_MAIL_CUSTODY");
          ownedId = id;
          return message;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error("ONBOARDING_RECOVERY_MAIL_MISSING");
    },
    async cleanup() {
      let failed = false;
      try { const id = await selected(); failed = id !== undefined && id !== ownedId; } catch { failed = true; }
      if (ownedId) {
        try {
          await mailRequest("/api/v1/messages", { method: "DELETE", headers: { "content-type": "application/json" },
            body: JSON.stringify({ IDs: [ownedId] }) });
        } catch { failed = true; }
      }
      const remaining = await captures();
      if (failed || remaining.some(message => (ownedId && message.ID === ownedId) || belongs(message))) {
        throw new Error("ONBOARDING_RECOVERY_MAIL_CLEANUP");
      }
    },
  };
}

function nativeLink(mail: MailBody, admin: boolean): URL {
  const text = `${mail.Text ?? ""}\n${mail.HTML ?? ""}`;
  const found = new Map<string, URL>();
  for (const raw of text.match(/https?:\/\/[^"'\s<>]+/g) ?? []) {
    let url: URL;
    try { url = new URL(raw.replaceAll("&amp;", "&")); } catch { continue; }
    if (url.username || url.password || url.hash) continue;
    const q = url.searchParams;
    const strict = url.origin === APP && url.pathname === ADMIN_INGRESS && q.size === 2
      && /^[a-f0-9]{64}$/.test(q.get("intent") ?? "") && /^[a-f0-9]{56}$/.test(q.get("token_hash") ?? "");
    const pkce = url.origin === AUTH && url.pathname === "/auth/v1/verify" && q.size === 3
      && q.get("type") === "recovery" && q.get("redirect_to") === CALLBACK
      && /^pkce_[a-f0-9]{56}$/.test(q.get("token") ?? "");
    if (admin ? strict : pkce) found.set(url.href, url);
  }
  if (found.size !== 1) throw new Error("ONBOARDING_RECOVERY_LINK_CUSTODY");
  return [...found.values()][0];
}

type ArmedPage = {
  allowOwnedRecovery(href: string): Promise<void>;
  issuerAdminNavigation(): "NOT_OBSERVED" | "ADMITTED" | "REFUSED" | "UNAVAILABLE" | "REFUSED_PRIOR_INVALID_EVENT_BUDGET" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CONTEXT_CLOSE" | "REFUSED_PRIOR_INVALID_UNEXPECTED_CDP_CLOSE" | "REFUSED_PRIOR_INVALID_NETWORK_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_ID_REJECTED" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL" | "REFUSED_PRIOR_INVALID_FETCH_TASK_FAILURE" | "REFUSED_PRIOR_INVALID_UNAVAILABLE" | "REFUSED_EVENT_BUDGET" | "REFUSED_LIFECYCLE" | "REFUSED_POLICY_FALLBACK" | "REFUSED_UNAVAILABLE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_LIFECYCLE_GATE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_FOREIGN_FRAME" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_RESPONSE_STAGE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_INVALID_URL" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_NOTIFICATIONS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LOGIN" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LANDING" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_ADMIN_USERS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_MEMBER_DETAIL" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FIXED_AUTH_ROUTE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_OTHER_PATH" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_OPTIONS" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_POST" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_OTHER" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_OUTSIDE_ORIGIN" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_UNAVAILABLE" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_OTHER_METHOD" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_EMPTY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_RSC" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_OTHER_QUERY" | "REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_OTHER_METHOD"; recipientAdminNavigation: ArmedPage["issuerAdminNavigation"];
  beginClose(): void;
  requireClosed(recordFailure?: (point: string) => void): Promise<void>;
};
type ArmPage = (input: { context: BrowserContext; page: Page; mode: Mode; expectedEmail: string; memberPath?: string }) => Promise<ArmedPage>;

async function loadCarrierGuard(): Promise<ArmPage> {
  requireOnboardingGuardAdmission();
  // Reuse the exact carrier module already bound by the static import above.
  if (typeof armOwnedOnboardingPage !== "function") throw new Error("ONBOARDING_RECOVERY_CARRIER_GUARD");
  return armOwnedOnboardingPage;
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
          await armed.requireClosed(record ? point => { failure = point; } : undefined);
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

async function fillPassword(page: Page, password: string) {
  const save = page.getByRole("button", { name: "Spara lösenord", exact: true });
  await ready(save);
  await enter(page.getByLabel("Nytt lösenord", { exact: true }), password);
  await enter(page.getByLabel("Bekräfta lösenord", { exact: true }), password);
  await save.click();
}


import { CASE, JOURNEY_FLAGS, requireFixtureAgingProof, requireRenewalJourney } from "./renewal-closed-proof.mjs";
import { requireRenewalRuntimeSource } from "./renewal-runtime-source.mjs";
const AGING_SQL_SHA256 = "55c773c4bc5c20ee3259f383032f59fe3556e3e91d5b6eb0ad23429339bea57a";
type Mailbox = Awaited<ReturnType<typeof ownedMailbox>>;
type Snapshot = { operationId: string; operationDigest: string; auditRows: Array<{id: string; digest: string}> };

async function installIsolatedStatus() {
  assertLocalStack();
  const sql = readFileSync(join(appLocations().tooling,"tests/e2e/auth/renewal-isolated-status.sql"));
  if (createHash("sha256").update(sql).digest("hex") !== "46ee1ce2eac8a62266c4a447f091941e739d29bc2c2451c09fd4f2713fd26fbe") throw new Error("RENEWAL_STATUS_SQL_PIN");
  await adminSession(async db => {
    await db.query("begin");
    try {
      const before = await db.query<{ absent: boolean }>(`select to_regprocedure('public.admin_password_recovery_link_status(text)') is null as absent`);
      if (before[0]?.absent !== true) throw new Error("RENEWAL_STATUS_ALREADY_PRESENT");
      await db.query(sql.toString("utf8"));
      const checked = await db.query<{ ok: boolean }>(`select p.prosecdef and p.proconfig=array['search_path=""']::text[]
        and not has_function_privilege('anon',p.oid,'execute')
        and not has_function_privilege('authenticated',p.oid,'execute')
        and has_function_privilege('service_role',p.oid,'execute') as ok
        from pg_proc p where p.oid='public.admin_password_recovery_link_status(text)'::regprocedure`);
      if (checked.length !== 1 || checked[0].ok !== true) throw new Error("RENEWAL_STATUS_CATALOGUE_REFUSED");
      await db.query("commit");
    } catch { await db.query("rollback"); throw new Error("RENEWAL_STATUS_INSTALL_REFUSED"); }
  });
}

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

async function snapshotOperation(userId: string, membershipId: string, tenantId: string,
    actorId: string, digest: string): Promise<Snapshot> {
  const rows = await adminQuery<Snapshot>(`select op.id as "operationId",
    md5(to_jsonb(op)::text) as "operationDigest",
    (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'digest',md5(to_jsonb(a)::text)) order by a.id),'[]'::jsonb)
      from public.audit_events a where a.tenant_id=op.tenant_id) as "auditRows"
    from public.membership_admin_operations op join admin_recovery_private.intents i on i.operation_id=op.id
    where op.tenant_id=$1 and op.membership_id=$2 and op.actor_user_id=$3 and op.action='reset'
      and op.outcome='succeeded' and op.superseded_at is null and i.user_id=$4 and i.token_digest=$5`,
  [tenantId, membershipId, actorId, userId, digest]);
  if (rows.length !== 1 || !/^[a-f0-9-]{36}$/.test(rows[0].operationId)
      || !/^[a-f0-9]{32}$/.test(rows[0].operationDigest) || !Array.isArray(rows[0].auditRows)
      || rows[0].auditRows.length > 32 || rows[0].auditRows.some(row => !/^[a-f0-9-]{36}$/.test(row.id) || !/^[a-f0-9]{32}$/.test(row.digest))) {
    throw new Error("RENEWAL_EXACT_OPERATION_REFUSED");
  }
  return rows[0];
}

async function ageOwned(userId: string, membershipId: string, tenantId: string,
    actorId: string, marker: string, oldLink: URL, before: Snapshot) {
  const digest = createHash("sha256").update(oldLink.searchParams.get("intent") ?? "").digest("hex");
  const nativeHash = oldLink.searchParams.get("token_hash") ?? "";
  assertLocalStack();
  await requireRenewalRuntimeSource();
  const template = readFileSync(join(appLocations().tooling, "tests/e2e/auth/renewal-age-owned-fixture.sql"));
  if (createHash("sha256").update(template).digest("hex") !== AGING_SQL_SHA256) {
    throw new Error("RENEWAL_FIXTURE_SOURCE_REFUSED");
  }
  await adminSession(async sql => {
    await sql.query("begin");
    try {
      await sql.query("set local kopplas_test.recovery_owned_isolated = 'on'");
      await sql.query(template.toString("utf8"));
      const rows = await sql.query<{ proof: unknown }>(`select pg_temp.age_owned_recovery_fixture(
        $1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7::text,$8::text) as proof`,
      [tenantId,userId,membershipId,before.operationId,actorId,marker,digest,nativeHash]);
      if (rows.length !== 1) throw new Error("RENEWAL_FIXTURE_RESULT_REFUSED");
      requireFixtureAgingProof(rows[0].proof);
      await sql.query("commit");
    } catch {
      await sql.query("rollback");
      throw new Error("RENEWAL_FIXTURE_TRANSACTION_REFUSED");
    }
  });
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

test(CASE, async ({ browser, context }, info) => {
  test.setTimeout(240_000);
  expect(context.pages().length).toBe(0);
  assertHarness(info);
  await qualifyOnboardingDefaultDenial(browser);
  const sourceProof = await requireRenewalRuntimeSource();
  await installIsolatedStatus();
  await requireReceiverPreflight(info);
  await proved("AUTH_SOURCE_BOUND");
  const setupPoint = createRenewalSetupPoint(info);
  setupPoint("GUARD_LOAD");
  const arm = await loadCarrierGuard();
  const marker = randomUUID(), membershipId = randomUUID();
  const initial = `Initial-${randomUUID()}-Aa1!`, updated = `Updated-${randomUUID()}-Aa1!`;
  const service = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const contexts = new Set<OwnedContext>();
  const mailboxes = new Set<Mailbox>();
  let openedContexts = 0, openedMailboxes = 0, closedMailboxes = 0;
  const flags: Record<string, boolean> = {};
  const mark = async (flag: string) => {
    if (!JOURNEY_FLAGS.includes(flag) || flags[flag]) throw new Error("RENEWAL_DUPLICATE_PROOF_REFUSED");
    flags[flag] = true;
    await proved(flag);
  };
  const open = async (mode: Mode, email: string, purpose: "DEFAULT" | "UPDATED_PASSWORD_RECIPIENT" = "DEFAULT") => {
    const own = await guardedContext(browser, mode, email, arm, `/admin/users/${membershipId}`, purpose);
    contexts.add(own); openedContexts += 1; return own;
  };
  const close = async (own: OwnedContext, recordFreshClose?: (point: string) => void) => {
    await own.close(recordFreshClose); contexts.delete(own);
  };
  const cleanupFailures: string[] = [];
  let enrollment: ReturnType<typeof enrollOnboardingIssuer> | undefined;
  let fixture: OnboardingIssuer | undefined, userId: string | undefined;
  let stage = "SETUP", failedStage: string | undefined, expiryStateBound = false;
  try {
    setupPoint("RECIPIENT_ABSENCE");
    await requireNoRecipient(undefined, membershipId);
    setupPoint("MAILBOX_OPEN");
    const firstBox = await ownedMailbox(ADMIN_RECIPIENT); mailboxes.add(firstBox); openedMailboxes += 1;
    setupPoint("ISSUER_ENROLL");
    enrollment = enrollOnboardingIssuer(); fixture = await enrollment.provision();
    setupPoint("RECIPIENT_CREATE");
    const created = await service.auth.admin.createUser({ email: ADMIN_RECIPIENT, password: initial,
      email_confirm: true, app_metadata: { kopplas_renewal_fixture: marker } });
    const user = created.data.user;
    if (user?.email?.toLowerCase() === ADMIN_RECIPIENT) userId = user.id;
    if (created.error || !userId || !user?.email_confirmed_at) throw new Error("RENEWAL_RECIPIENT_CREATION_REFUSED");
    setupPoint("MEMBERSHIP_INSERT");
    await adminQuery(`insert into public.tenant_memberships (id,tenant_id,user_id,role,status,invited_email)
      values ($1,$2,$3,'tenant_admin','active',$4)`, [membershipId,fixture.tenantA.id,userId,ADMIN_RECIPIENT]);
    setupPoint("ROLE_INSERT");
    await adminQuery(`insert into public.membership_roles(tenant_id,membership_id,role)
      values ($1,$2,'tenant_admin')`, [fixture.tenantA.id,membershipId]);
    setupPoint("ACTIVE_RECIPIENT");
    await activeRecipient(userId,membershipId,fixture.tenantA.id);
    setupPoint("ACTOR_ASSERT");
    expect(fixture.adminA.id !== userId && fixture.adminA.email !== ADMIN_RECIPIENT).toBe(true);
    await mark("ownedActorAndRecipient");
    setupPoint("SETUP_COMPLETE");

    stage = "ISSUE_ORIGINAL";
    setupPoint("ISSUER_OPEN");
    const issuer = await open("login",fixture.adminA.email);
    setupPoint("ISSUER_LOGIN");
    const stopIssuerObservation = observeRenewalIssuerPasswordTransport(issuer.page, info, fixture.adminA.email);
    try {
      await loginByUi(issuer,fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name,true,setupPoint);
    } finally { stopIssuerObservation(); }
    setupPoint("ISSUER_DETAIL");
    await issuer.page.goto(`/admin/users/${membershipId}`);
    setupPoint("DETAIL_NAV_RETURNED");
    const reset = issuer.page.getByRole("button", { name: "Återställ inloggning", exact: true });
    await ready(reset);
    setupPoint("RESET_READY");
    await reset.click();
    setupPoint("RESET_CLICK_RETURNED");
    await expect(issuer.page.getByText("Ändringen har bekräftats.", { exact: true })).toBeVisible();
    setupPoint("ACK_VISIBLE");
    const acknowledgedAt = Date.now();
    const firstMessage = await firstBox.take(), oldLink = nativeLink(firstMessage,true);
    const intentDigest = createHash("sha256").update(oldLink.searchParams.get("intent") ?? "").digest("hex");
    const before = await snapshotOperation(userId,membershipId,fixture.tenantA.id,fixture.adminA.id,intentDigest);
    await mark("firstAdminMailCaptured"); setupPoint("MAIL_AND_AUDIT_PROVED"); await close(issuer);

    stage = "AGE_OWNED";
    await ageOwned(userId,membershipId,fixture.tenantA.id,fixture.adminA.id,marker,oldLink,before);
    expiryStateBound = true; await proved("EXPIRY_STATE_BOUND");

    stage = "EXPIRED_PUBLIC_CONTINUATION";
    const recipient = await open("recovery",ADMIN_RECIPIENT), page = recipient.page;
    await signedOut(recipient.context,page);
    setupPoint("RECEIVER_SIGNED_OUT");
    const oldResponse = await page.goto(oldLink.href);
    setupPoint("RECEIVER_OLD_NAV_RETURNED");
    // ADDED PROBES: fixed verdicts from the existing returned response and URL only.
    const receiverHTTPStatus = oldResponse?.status();
    setupPoint(receiverHTTPStatus === 200 ? "RECEIVER_HTTP_200"
      : receiverHTTPStatus === undefined ? "RECEIVER_BAD_HTTP_NO_RESPONSE"
      : receiverHTTPStatus === 400 ? "RECEIVER_BAD_HTTP_400"
      : Number.isInteger(receiverHTTPStatus) && receiverHTTPStatus >= 200 && receiverHTTPStatus < 300 ? "RECEIVER_BAD_HTTP_OTHER_2XX"
      : Number.isInteger(receiverHTTPStatus) && receiverHTTPStatus >= 300 && receiverHTTPStatus < 400 ? "RECEIVER_BAD_HTTP_OTHER_3XX"
      : Number.isInteger(receiverHTTPStatus) && receiverHTTPStatus >= 400 && receiverHTTPStatus < 500 ? "RECEIVER_BAD_HTTP_OTHER_4XX"
      : Number.isInteger(receiverHTTPStatus) && receiverHTTPStatus >= 500 && receiverHTTPStatus < 600 ? "RECEIVER_BAD_HTTP_OTHER_5XX" : "RECEIVER_BAD_HTTP_UNCLASSIFIED");
    expect(receiverHTTPStatus).toBe(200);
    const oldLanding = new URL(page.url());
    const receiverOriginMatches = oldLanding.origin === APP;
    const receiverRouteMatches = receiverOriginMatches && oldLanding.pathname === "/auth/admin-recovery/confirm";
    setupPoint(receiverRouteMatches ? "RECEIVER_HTTP200_CONFIRM_ROUTE"
      : receiverOriginMatches ? "RECEIVER_HTTP200_BAD_PATH" : "RECEIVER_HTTP200_BAD_ORIGIN");
    expect(receiverRouteMatches).toBe(true);
    const receiverMain = page.getByRole("main");
    try {
      await expect(receiverMain.getByRole("alert")).toContainText("Länken för att byta lösenord har gått ut.");
    } catch (receiverGuidanceError) {
      // ADDED PROBE: one fixed local main-region classification after the original assertion fails.
      // It supplies neither the historical branch at failure time nor API/visibility/pass credit.
      let receiverReadTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_UNAVAILABLE");
        const receiverObservation = receiverMain.evaluate(main => {
          if (!(main instanceof HTMLElement) || main.tagName !== "MAIN" || !main.isConnected
            || main.ownerDocument.location.origin !== "https://localhost:58343"
            || main.ownerDocument.location.pathname !== "/auth/admin-recovery/confirm") return "AMBIGUOUS_OR_UNAVAILABLE";
          const alerts = main.querySelectorAll(':scope > p[role="alert"]');
          const forms = main.querySelectorAll(':scope > form[method="post"][action="/auth/admin-recovery"]');
          if (alerts.length > 1 || forms.length > 1 || alerts.length && forms.length) return "AMBIGUOUS_OR_UNAVAILABLE";
          if (alerts.length === 1) {
            const text = alerts[0].textContent;
            if (typeof text !== "string" || text.length > 512) return "AMBIGUOUS_OR_UNAVAILABLE";
            if (text.trim() === "Länken för att byta lösenord har gått ut. Du kan själv begära en ny länk. Ange din nuvarande e-postadress och öppna det nya mejlet i samma webbläsare.") return "EXPECTED_EXPIRED";
            if (text.trim() === "Länken kunde inte bekräftas.") return "GENERIC_INVALID";
            if (text.trim() === "Tiden för den här återställningslänken har gått ut.") return "ORIGINAL_GUIDANCE_EXPIRED";
          }
          if (forms.length === 1) {
            const buttons = forms[0].querySelectorAll("button");
            if (buttons.length === 1 && buttons[0].textContent?.trim() === "Fortsätt") return "SHORT_FORM";
          }
          return "AMBIGUOUS_OR_UNAVAILABLE";
        }, undefined, { timeout: 250 }).catch(() => "UNAVAILABLE" as const);
        // The SDK timeout bounds locator acquisition; this race bounds our wait only.
        // A late read has no marker side effect and is owned by the unchanged context cleanup.
        const receiverBranch = await Promise.race([receiverObservation, new Promise<"UNAVAILABLE">(resolve => {
          receiverReadTimer = setTimeout(() => resolve("UNAVAILABLE"), 250);
        })]);
        switch (receiverBranch) {
          case "EXPECTED_EXPIRED": setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_EXPECTED_EXPIRED"); break;
          case "GENERIC_INVALID": setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_GENERIC_INVALID"); break;
          case "ORIGINAL_GUIDANCE_EXPIRED": setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_ORIGINAL_GUIDANCE_EXPIRED"); break;
          case "SHORT_FORM": setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_SHORT_FORM"); break;
          case "AMBIGUOUS_OR_UNAVAILABLE": setupPoint("RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_AMBIGUOUS_OR_UNAVAILABLE"); break;
        }
      } catch { /* Diagnostic refusal never replaces the original guidance failure. */ }
      finally { if (receiverReadTimer) clearTimeout(receiverReadTimer); }
      throw receiverGuidanceError;
    }
    setupPoint("RECEIVER_GUIDANCE_VISIBLE");
    await mark("expiredGuidanceVisible");
    await expect(page.getByRole("button", { name: "Fortsätt", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Nytt lösenord", { exact: true })).toHaveCount(0);
    await mark("shortFormAbsent");
    expect(recipient.authCounts()).toEqual({ post: 0, verifyIssued: false, verifyPending: false });
    expect((await recipient.context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(false);
    expect((await captures()).filter(m => m.To?.some(t => t.Address === ADMIN_RECIPIENT)).length).toBe(1);
    await mark("originalLinkHasNoSessionExchange");
    const navigation = page.waitForRequest(request => request.isNavigationRequest()
      && request.method() === "GET" && request.url() === `${APP}/password/reset`);
    await page.getByRole("link", { name: "Begär en ny återställningslänk", exact: true }).click();
    const navigationRequest = await navigation;
    expect(await navigationRequest.headerValue("referer")).toBeNull();
    await mark("publicLinkNoReferrer");
    const landing = new URL(page.url());
    expect(landing.origin === APP && landing.pathname === "/password/reset" && !landing.search && !landing.hash).toBe(true);
    await mark("publicLandingNoOldContext");
    expect(recipient.authCounts()).toEqual({ post: 0, verifyIssued: false, verifyPending: false });
    expect((await captures()).filter(m => m.To?.some(t => t.Address === ADMIN_RECIPIENT)).length).toBe(1);
    await mark("passiveLandingNoAuthOrMail");
    await firstBox.cleanup(); mailboxes.delete(firstBox); closedMailboxes += 1;
    const secondBox = await ownedMailbox(ADMIN_RECIPIENT); mailboxes.add(secondBox); openedMailboxes += 1;
    await page.waitForTimeout(Math.max(0,65_000-(Date.now()-acknowledgedAt)));

    stage = "REQUEST_FRESH";
    const submit = page.getByRole("button", { name: "Begär återställningslänk", exact: true });
    await ready(submit); await enter(page.getByLabel("E-post", { exact: true }),ADMIN_RECIPIENT); await submit.click();
    await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
    expect(recipient.authCounts().post).toBe(1); await mark("oneDeliberateRecoveryRequest");
    const freshMessage = await secondBox.take();
    expect(freshMessage.ID !== firstMessage.ID).toBe(true);
    const freshLink = nativeLink(freshMessage,false);
    await mark("twoDistinctOwnedMailPhases"); await mark("freshMailBoundToCurrentRecipient");
    await page.reload();
    await recipient.allowOwnedRecovery(freshLink.href); await page.goto(freshLink.href);
    await expect.poll(() => { const url = new URL(page.url());
      return url.origin === APP && url.pathname === UPDATE && !url.search && !url.hash; }).toBe(true);
    await expect(page.getByLabel("Nytt lösenord", { exact: true })).toBeVisible();
    expect(recipient.authCounts()).toEqual({ post: 1, verifyIssued: true, verifyPending: false });
    await mark("sameBrowserPKCERetained"); await mark("oneFreshVerificationAndHttpsCallback");

    stage = "SAVE_AND_LOGIN";
    await fillPassword(page,updated);
    await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
    await mark("passwordSaved"); await close(recipient);
    setupPoint("POST_SAVE_RECIPIENT_CLOSED");
    const fresh = await open("login",ADMIN_RECIPIENT,"UPDATED_PASSWORD_RECIPIENT");
    setupPoint("POST_SAVE_FRESH_CONTEXT_OPENED");
    const freshLoginDiagnostic = createRenewalFreshLoginDiagnostic(setupPoint);
    try {
      await loginByUi(fresh,ADMIN_RECIPIENT,updated,fixture.tenantA.name,true,freshLoginDiagnostic.boundary);
    } catch (error) {
      try { freshLoginDiagnostic.failure(classifyFreshLoginFailure(error)); } catch { /* Preserve original rejection. */ }
      throw error;
    }
    setupPoint("POST_SAVE_LOGIN_RETURNED");
    await activeRecipient(userId,membershipId,fixture.tenantA.id);
    await mark("separateSignedOutPasswordLogin"); await mark("unchangedCompanyAndAdminRole"); await close(fresh, setupPoint);
    setupPoint("POST_SAVE_FRESH_CONTEXT_CLOSED");
    const rejected = await open("login",ADMIN_RECIPIENT);
    setupPoint("POST_SAVE_OLD_PASSWORD_CONTEXT_OPENED");
    await signedOut(rejected.context,rejected.page);
    const login = rejected.page.getByRole("button", { name: "Logga in", exact: true });
    await ready(login); await enter(rejected.page.getByLabel("E-post", { exact: true }),ADMIN_RECIPIENT);
    await enter(rejected.page.getByLabel("Lösenord", { exact: true }),initial);
    const rejectedResponse = rejected.page.waitForResponse(response => response.request().method()==="POST"
      && response.url()===`${AUTH}/auth/v1/token?grant_type=password`);
    await login.click();
    const denied = await rejectedResponse; expect(denied.status()).toBe(400);
    const deniedBody = await denied.json() as { error_code?: unknown };
    expect(deniedBody.error_code === "invalid_credentials").toBe(true);
    await expect(rejected.page.getByRole("alert")).toBeVisible();
    expect(pathname(rejected.page.url()) === "/login").toBe(true);
    expect((await rejected.context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(false);
    await mark("oldPasswordRejected"); await close(rejected);
    const after = await snapshotOperation(userId,membershipId,fixture.tenantA.id,fixture.adminA.id,intentDigest);
    expect(after.operationId === before.operationId && after.operationDigest === before.operationDigest
      && before.auditRows.every(old => after.auditRows.some(current => current.id === old.id && current.digest === old.digest))).toBe(true);
    await mark("identityAndAuditHistoryPreserved");
    expect(await requireRenewalRuntimeSource()).toEqual(sourceProof);
  } catch { failedStage = stage; }
  finally {
    for (const own of contexts) { try { await close(own); } catch { cleanupFailures.push("CONTEXT"); } }
    if (openedContexts > 0 && contexts.size === 0) await mark("allOwnedContextsClosed");
    for (const box of mailboxes) { try { await box.cleanup(); mailboxes.delete(box); closedMailboxes += 1; } catch { cleanupFailures.push("MAIL"); } }
    if (openedMailboxes === 2 && closedMailboxes === 2 && mailboxes.size === 0) await mark("bothOwnedMailsCleaned");
    let fixtureClosed = Boolean(enrollment && userId);
    try { if (enrollment && (await enrollment.cleanup()).status === "UNKNOWN") fixtureClosed = false; }
    catch { fixtureClosed = false; }
    try { if (userId && (await service.auth.admin.deleteUser(userId)).error) fixtureClosed = false;
      await requireNoRecipient(userId,membershipId); } catch { fixtureClosed = false; }
    if (fixtureClosed) await mark("ownedFixtureCleaned"); else cleanupFailures.push("FIXTURE");
  }
  if (failedStage || cleanupFailures.length) throw new Error(`RENEWAL_NATIVE_FAILED:${failedStage ?? "CLEANUP"}:${cleanupFailures.join(",")}`);
  requireRenewalJourney({ kind: "RENEWAL_NATIVE_JOURNEY", caseId: CASE,
    authSourceBound: sourceProof.pass === true, expiryStateBound, ...flags });
});

// Fixed exception family only: never reads message, name, stack or matcher-result values.
function classifyFreshLoginFailure(error: unknown): "TIMEOUT" | "ASSERTION" | "ERROR" | "NON_ERROR" | "UNAVAILABLE" {
  try {
    if (nodeUtilTypes.isProxy(error)) return "UNAVAILABLE";
    if (!nodeUtilTypes.isNativeError(error)) return "NON_ERROR";
    if (Object.getPrototypeOf(error) === errors.TimeoutError.prototype) return "TIMEOUT";
    const descriptor = Object.getOwnPropertyDescriptor(error, "matcherResult");
    return descriptor && Object.hasOwn(descriptor, "value") ? "ASSERTION" : "ERROR";
  } catch { return "UNAVAILABLE"; }
}
