import { recordFirstAdminPredicate } from "./onboarding-first-admin-profile.mjs";
import { createOnboardingProgramPoint, observeFirstAdminRecoveryTransport, recordFirstAdminRecoveryGuardDecision, observeFirstAdminFreshLoginTransport } from "./onboarding-native-cases.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { qualifyOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";
import { createHash, randomUUID } from "node:crypto";
import type { Browser, BrowserContext, Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createNativeRecipientFirstAdminFixture } from "../../factories/platform-operators";
import { adminQuery } from "../../../../app/tests/factories/admin-sql";
import { assertLocalStack, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL } from "../../../../app/tests/support/test-env";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { enrollOnboardingIssuer, type OnboardingIssuer } from "./onboarding-owned-issuer";
import { armOwnedOnboardingPage, ownsOnboardingRootRequest } from "./native-recipient-auth-page-guard.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";

const APP = "https://127.0.0.1:58343";
const AUTH = "http://127.0.0.1:54321";
const MAIL = "http://127.0.0.1:54324";
const FIRST_ADMIN = "era-seven-day-capture-20261204@example.test";
const PROJECT_LEAD = "era-password-projektledare-20261207@example.test";
const CALLBACK = `${APP}/auth/invite/confirm`;
const authCookie = /^sb-.*-auth-token(?:\.\d+)?$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const idShape = /^[A-Za-z0-9-]{1,128}$/;

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  storageState: { cookies: [], origins: [] }, ignoreHTTPSErrors: false });

type Capture = { ID?: string; To?: Array<{ Address?: string }> };
type MailBody = Capture & { Text?: string; HTML?: string };
type Marker = "ISSUED_REAL_INVITE" | "VERIFIED_PROVIDER_OTP" | "SAVED_PASSWORD_WHILE_PENDING"
  | "RESUMED_UNCHANGED_INVITATION" | "EXPLICIT_SINGLE_ACTIVATION" | "FRESH_UI_LOGIN_COMPANY_ROLE"
  | "OWNED_FIXTURE_CLOSED" | "OWNED_MAIL_CLOSED" | "OWNED_CONTEXTS_CLOSED";

async function proved(marker: Marker) {
  await test.step(`ERA_ONBOARDING_PROVED:${marker}`, async () => {});
}

function assertHarness(info: TestInfo) {
  assertLocalStack();
  if (info.project.use.baseURL !== APP || LOCAL_SUPABASE_URL !== AUTH
      || (process.env.SUPABASE_TEST_MAILPIT_URL ?? MAIL) !== MAIL
      || process.env.NEXT_PUBLIC_APP_URL !== APP || process.env.SUPABASE_TEST_REQUIRED !== "1"
      || process.env.INVITATION_SEVEN_DAY_TEMPLATES_READY !== "true"
      || process.env.TENANT_PROVISIONING_ENABLED !== "true" || info.retry !== 0
      || info.project.retries !== 0) throw new Error("ONBOARDING_HARNESS_BINDING");
}

async function fetchMail(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${MAIL}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(3_000) });
  if (!response.ok) throw new Error("ONBOARDING_MAIL_API");
  return response;
}

async function mailJson(path: string): Promise<unknown> {
  const response = await fetchMail(path);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("ONBOARDING_MAIL_BODY");
  const pieces: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const piece = await reader.read();
      if (piece.done) break;
      bytes += piece.value.length;
      if (bytes > 131_072) { await reader.cancel(); throw new Error("ONBOARDING_MAIL_CAP"); }
      pieces.push(piece.value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(pieces).toString("utf8"));
}

async function captures(): Promise<Capture[]> {
  const inventory = await mailJson("/api/v1/messages") as { total?: number; messages?: Capture[] };
  if (!Array.isArray(inventory.messages) || inventory.messages.length > 20
      || inventory.total !== inventory.messages.length) throw new Error("ONBOARDING_MAIL_INVENTORY");
  return inventory.messages;
}

async function ownedMailbox(email: typeof FIRST_ADMIN | typeof PROJECT_LEAD, limit: 3 | 4) {
  const initial = await captures();
  if (initial.some(item => item.To?.some(to => to.Address === email))) throw new Error("ONBOARDING_MAIL_PREEXISTING");
  const baseline = new Set(initial.map(item => item.ID));
  const seen = new Set<string>();

  async function selected(): Promise<string[]> {
    const mine = (await captures()).filter(item => item.To?.some(to => to.Address === email));
    if (mine.length > limit) throw new Error("ONBOARDING_MAIL_BUDGET");
    const ids = mine.map(item => {
      if (!item.ID || !idShape.test(item.ID) || baseline.has(item.ID)
          || item.To?.length !== 1 || item.To[0].Address !== email) throw new Error("ONBOARDING_MAIL_CUSTODY");
      return item.ID;
    });
    if (new Set(ids).size !== ids.length) throw new Error("ONBOARDING_MAIL_CUSTODY");
    return ids;
  }

  async function take(count: 1 | 2): Promise<MailBody[]> {
    const until = Date.now() + 15_000;
    while (Date.now() < until) {
      const ids = (await selected()).filter(id => !seen.has(id));
      if (ids.length > count) throw new Error("ONBOARDING_MAIL_AMBIGUOUS");
      if (ids.length === count) {
        const messages: MailBody[] = [];
        for (const id of ids) {
          const item = await mailJson(`/api/v1/message/${id}`) as MailBody;
          if (item.To?.length !== 1 || item.To[0].Address !== email) throw new Error("ONBOARDING_MAIL_CUSTODY");
          seen.add(id);
          messages.push(item);
        }
        return messages;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error("ONBOARDING_MAIL_NOT_RECEIVED");
  }

  return {
    take,
    async cleanup() {
      let failed = false;
      try { failed = (await selected()).some(id => !seen.has(id)); } catch { failed = true; }
      // Only exact details already verified by take are eligible for deletion.
      const ids = [...seen];
      if (ids.length > 0) {
        try {
          await fetchMail("/api/v1/messages", { method: "DELETE", headers: { "content-type": "application/json" },
            body: JSON.stringify({ IDs: ids }) });
        } catch { failed = true; }
      }
      const remaining = await captures();
      const stillPresent = remaining.some(item => (item.ID && seen.has(item.ID))
        || item.To?.some(to => to.Address === email));
      if (failed || stillPresent) throw new Error("ONBOARDING_MAIL_CLEANUP");
    },
  };
}

function mailLinks(body: MailBody): URL[] {
  const text = `${body.Text ?? ""}\n${body.HTML ?? ""}`;
  const candidates = new Map<string, URL>();
  for (const textUrl of text.match(/https?:\/\/[^"'\s<>]+/g) ?? []) {
    try {
      const url = new URL(textUrl.replaceAll("&amp;", "&"));
      if (!url.username && !url.password && !url.hash) candidates.set(url.href, url);
    } catch { /* Non-URL mail text is not provider proof. */ }
  }
  return [...candidates.values()];
}

function invitation(url: URL) {
  const membershipId = url.searchParams.get("membershipId");
  const attempt = url.searchParams.get("attempt");
  const deadline = url.searchParams.get("deadline");
  if (url.origin !== APP || url.pathname !== "/invite/accept" || url.searchParams.size !== 4
      || url.searchParams.get("purpose") !== "membership-invitation-v1"
      || !membershipId || !uuid.test(membershipId) || !attempt || !/^[A-Za-z0-9_-]{43}$/.test(attempt)
      || !deadline || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(deadline)) return null;
  return { href: url.href, membershipId, deadline, tokenHash: createHash("sha256").update(attempt).digest("hex") };
}

function onlyInvitation(messages: MailBody[], expected?: string) {
  const current = expected ? new URL(expected).href : undefined;
  const matches = messages.flatMap(mailLinks).map(invitation)
    .filter((link): link is NonNullable<typeof link> => !!link && (!current || link.href === current));
  if (matches.length !== 1) throw new Error("ONBOARDING_ISSUED_INVITATION_NOT_UNIQUE");
  return matches[0];
}

function recoveryHref(message: MailBody): string {
  const links = mailLinks(message).filter(url => url.origin === AUTH && url.pathname === "/auth/v1/verify"
    && url.searchParams.get("type") === "recovery" && url.searchParams.get("redirect_to") === CALLBACK
    && /^pkce_[a-f0-9]{56}$/i.test(url.searchParams.get("token") ?? "") && url.searchParams.size === 3);
  if (links.length !== 1) throw new Error("ONBOARDING_RECOVERY_LINK_NOT_UNIQUE");
  return links[0].href;
}

/** Reuse the carrier's guarded TLS preflight, then close each isolated context explicitly. */
async function guardedContext(browser: Browser, allow: "login" | "recovery" | "app", expectedEmail: string) {
  const policy = loadOnboardingBuildPolicy();
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] },
    ignoreHTTPSErrors: false, serviceWorkers: "block", acceptDownloads: false });
  let refused = false;
  let recoveryVerify: string | null = null;
  let authPostCount = 0;
  let page: Page | undefined, armed = false;
  let guard: Awaited<ReturnType<typeof armOwnedOnboardingPage>> | undefined;
  try {
    await context.routeWebSocket(/.*/, socket => { refused = true; socket.close(); });
    await context.route("**/*", async route => {
      const request = route.request();
      if (!armed || !ownsOnboardingRootRequest(request, page)) {
        refused = true;
        return route.abort("blockedbyclient");
      }
      const url = new URL(request.url());
      const method = request.method();
      if (!url.username && !url.password && url.origin === APP
          && onboardingAppRequestAllowed({ url: request.url(), method }, policy, undefined)) return route.continue();
      if (url.origin === AUTH && !url.username && !url.password) {
        if (allow === "recovery" && method === "GET" && request.isNavigationRequest() && url.href === recoveryVerify) {
          recoveryVerify = null;
          return route.continue();
        }
        const login = allow === "login" && url.pathname === "/auth/v1/token"
          && url.searchParams.size === 1 && url.searchParams.get("grant_type") === "password";
        const recover = allow === "recovery" && url.pathname === "/auth/v1/recover"
          && url.searchParams.size === 1 && url.searchParams.get("redirect_to") === CALLBACK;
        if ((login || recover) && request.headers().origin === APP) {
          if (method === "OPTIONS" && request.headers()["access-control-request-method"] === "POST") return route.continue();
          if (method === "POST" && ++authPostCount === 1) {
            try {
              const body = request.postDataJSON() as { email?: unknown } | null;
              if (body?.email === expectedEmail) return route.continue();
            } catch { /* Invalid request body is refused below. */ }
          }
        }
      }
      refused = true;
      return route.abort("blockedbyclient");
    });
    page = await context.newPage();
    const installed = await armOwnedOnboardingPage({ context, page, mode: allow, expectedEmail });
    guard = installed;
    armed = true;
    return { context, page, firstAdminRecoveryPredicate() { try { return installed.firstAdminRecoveryPredicate(); } catch { return {method:"UNAVAILABLE",reason:"UNAVAILABLE"}; } }, recoveryGuardDecision() { try { return installed.recoveryGuardDecision(); } catch { return "UNAVAILABLE"; } }, async allowOwnedRecovery(href: string) {
        await installed.allowOwnedRecovery(href);
        recoveryVerify = href;
      },
      async close(point?: ReturnType<typeof createOnboardingProgramPoint>) {
        const observe = (value: string) => { try { point?.(value); } catch { /* Preserve original close behavior. */ } };
        armed = false;
        installed.beginClose();
        observe("ACCEPTANCE_CLOSE_CONTEXT");
        await context.close();
        observe("ACCEPTANCE_CLOSE_GUARD");
        try { await installed.requireClosed(); }
        catch (error) {
          try { observe(`ACCEPTANCE_CLOSE_GUARD_${installed.firstAdminAcceptanceCloseOutcome()}`); } catch { /* Preserve original guard failure. */ }
          throw error;
        }
        observe("ACCEPTANCE_CLOSE_OUTER");
        if (refused || recoveryVerify !== null) throw new Error("ONBOARDING_CONTEXT_POLICY");
      } };
  } catch {
    armed = false;
    guard?.beginClose();
    await context.close();
    await guard?.requireClosed();
    throw new Error("ONBOARDING_CONTEXT_SETUP");
  }
}

type OwnedContext = Awaited<ReturnType<typeof guardedContext>>;

async function ready(locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await expect.poll(() => locator.evaluate(element => Object.keys(element).some(key => key.startsWith("__react")))).toBe(true);
}

/** Avoid Playwright fill logs containing synthetic credentials or a one-time code. */
async function enter(input: Locator, secret: string) {
  await input.evaluate((element, value) => {
    if (!(element instanceof HTMLInputElement)) throw new Error("ONBOARDING_INPUT");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error("ONBOARDING_INPUT");
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, secret);
}

async function initialSignedOut(context: BrowserContext, page: Page) {
  expect((await context.cookies()).length).toBe(0);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Logga in", exact: true })).toBeVisible();
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(false);
}

async function loginByUi(own: OwnedContext, email: string, password: string, company: string, isAdmin: boolean, point?: ReturnType<typeof createOnboardingProgramPoint>) {
  const { page, context } = own;
  await initialSignedOut(context, page);
  point?.("FRESH_SIGNED_OUT");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await ready(submit);
  point?.("FRESH_FORM_READY");
  await enter(page.getByLabel("E-post", { exact: true }), email);
  await enter(page.getByLabel("Lösenord", { exact: true }), password);
  point?.("FRESH_INPUTS_READY");
  await submit.click();
  point?.("FRESH_SUBMIT_RETURNED");
  await expect.poll(async () => await page.getByTestId("tenant-context").textContent() === company).toBe(true);
  point?.("FRESH_TENANT_CONFIRMED");
  await expect.poll(async () => await page.getByTestId("current-user").textContent() === email).toBe(true);
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(true);
  point?.("FRESH_ACTOR_COOKIE_CONFIRMED");
  await page.goto("/admin/users");
  point?.("FRESH_ADMIN_NAVIGATION");
  await expect(page.getByRole("heading", { name: isAdmin ? "Användare & roller" : "Ingen åtkomst", exact: true })).toBeVisible();
  point?.("FRESH_ROLE_CONFIRMED");
}

async function establishPassword(own: OwnedContext, link: CapturedInvitation, email: string, password: string,
    mailbox: Awaited<ReturnType<typeof ownedMailbox>>, point: ReturnType<typeof createOnboardingProgramPoint>) {
  const { page, context } = own;
  expect((await context.cookies()).length).toBe(0);
  // Keep the configured one-minute provider mail spacing before each explicit send.
  await new Promise(resolve => setTimeout(resolve, 65_000));
  await page.goto(link.href);
  const request = page.getByRole("button", { name: "Begär verifieringskod", exact: true });
  await ready(request);
  await enter(page.getByLabel("E-postadressen som fick inbjudan", { exact: true }), email);
  await request.click();
  const [otp] = await mailbox.take(1);
  const codes = [...(otp.Text ?? "").matchAll(/(?:^|\D)(\d{8})(?!\d)/g)];
  if (codes.length !== 1) throw new Error("ONBOARDING_OTP_NOT_UNIQUE");
  await enter(page.getByLabel("Verifieringskod", { exact: true }), codes[0][1]);
  await page.getByRole("button", { name: "Verifiera inloggning", exact: true }).click();
  const deadline = page.getByRole("main").locator("time");
  await expect(deadline).toHaveCount(1);
  expect(await deadline.getAttribute("datetime") === link.deadline).toBe(true);
  await expect(page.getByRole("button", { name: "Aktivera åtkomst", exact: true })).toHaveCount(0);
  await proved("VERIFIED_PROVIDER_OTP");
  point("OTP_WAIT");
  await new Promise(resolve => setTimeout(resolve, 65_000));
  point("RESET_PAGE_NAVIGATION");
  await page.getByRole("link", { name: "Välj eller återställ lösenord", exact: true }).click();
  point("RESET_FORM_READY");
  const recover = page.getByRole("button", { name: "Begär återställningslänk", exact: true });
  await ready(recover);
  await enter(page.getByLabel("E-post", { exact: true }), email);
  point("RESET_REQUEST");
  const stopRecoveryObservation = email === FIRST_ADMIN ? observeFirstAdminRecoveryTransport(page, test.info()) : () => {};
  try {
  await recover.click();
  await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
  point("RESET_REQUEST_ACK");
  point("RECOVERY_MAIL");
  const [reset] = await mailbox.take(1);
  point("RECOVERY_MAIL_RECEIVED");
  const href = recoveryHref(reset);
  point("FRESH_VERIFY");
  await own.allowOwnedRecovery(href);
  await page.goto(href);
  await expect.poll(() => {
    const url = new URL(page.url());
    return url.origin === APP && url.pathname === "/password/update" && !url.search;
  }).toBe(true);
  point("FRESH_VERIFIED");
  point("PASSWORD_FORM");
  const save = page.getByRole("button", { name: "Spara lösenord", exact: true });
  await ready(save);
  await enter(page.getByLabel("Nytt lösenord", { exact: true }), password);
  await enter(page.getByLabel("Bekräfta lösenord", { exact: true }), password);
  point("PASSWORD_SAVE");
  await save.click();
  await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
  point("PASSWORD_SAVED");
  } finally { if (email === FIRST_ADMIN) { recordFirstAdminRecoveryGuardDecision(test.info(), own.recoveryGuardDecision()); recordFirstAdminPredicate(test.info(), own.firstAdminRecoveryPredicate()); } stopRecoveryObservation(); }
}

type CapturedInvitation = ReturnType<typeof onlyInvitation>;
type Membership = { company: string; tenantId: string; uid: string; deadline: string; invited: boolean;
  active: boolean; intendedIdentity: boolean; intendedRole: boolean; ready: boolean; matchingAttempt: number; activations: number };

async function readMembership(link: CapturedInvitation, email: string, role: "tenant_admin" | "projektledare") {
  const rows = await adminQuery<Membership>(`select t.name as company,m.tenant_id as "tenantId",u.id as uid,
    to_char(m.invitation_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as deadline,
    (m.status='invited' and m.user_id is null and m.invitation_expires_at>clock_timestamp()) as invited,
    m.status='active' as active, coalesce(m.user_id=u.id,false) as "intendedIdentity",
    (m.role=$3 and array(select r.role from public.membership_roles r where r.membership_id=m.id order by r.role)=array[$3]::text[]) as "intendedRole",
    coalesce(t.provisioning_state='ready',false) as ready,
    (select count(*)::int from public.membership_admin_operations o where o.tenant_id=m.tenant_id
     and o.membership_id=m.id and o.action in ('invite','resend') and o.superseded_at is null
     and o.invitation_token_hash=$4 and o.outcome in ('succeeded','uncertain')) as "matchingAttempt",
    (select count(*)::int from public.audit_events a where a.tenant_id=m.tenant_id
     and a.target_id=m.id and a.event_type='membership_activated') as activations
    from public.tenant_memberships m join public.tenants t on t.id=m.tenant_id
    join auth.users u on lower(u.email)=$2 where m.id=$1 and lower(m.invited_email)=$2`,
  [link.membershipId, email, role, link.tokenHash]);
  if (rows.length !== 1 || !rows[0].company || rows[0].matchingAttempt !== 1
      || !rows[0].intendedRole || rows[0].deadline !== link.deadline) throw new Error("ONBOARDING_MEMBERSHIP_BINDING");
  return rows[0];
}

function stillPending(readback: Membership, issued: Membership, first: boolean) {
  expect(readback.invited && !readback.active && !readback.intendedIdentity && readback.activations === 0
    && (!first || !readback.ready) && readback.uid === issued.uid && readback.tenantId === issued.tenantId).toBe(true);
}

async function activate(own: OwnedContext, link: CapturedInvitation, email: string, password: string,
    verifyPending: () => Promise<void>, interrupted: boolean,
    point?: (value: "ACCEPTANCE_SIGNED_OUT" | "ACCEPTANCE_LANDING" | "ACCEPTANCE_FORM_READY" | "ACCEPTANCE_EMAIL_ENTERED" | "ACCEPTANCE_REAUTH" | "ACCEPTANCE_ACTIVATE" | "ACCEPTANCE_READBACK") => void) {
  await initialSignedOut(own.context, own.page);
  point?.("ACCEPTANCE_SIGNED_OUT");
  await own.page.goto(link.href);
  point?.("ACCEPTANCE_LANDING");
  const signIn = own.page.getByRole("button", { name: "Logga in med lösenord", exact: true });
  await ready(signIn);
  point?.("ACCEPTANCE_FORM_READY");
  await enter(own.page.getByLabel("E-post", { exact: true }), email);
  point?.("ACCEPTANCE_EMAIL_ENTERED");
  await enter(own.page.getByLabel("Lösenord", { exact: true }), password);
  point?.("ACCEPTANCE_REAUTH");
  await signIn.click();
  const activateButton = own.page.getByRole("button", { name: "Aktivera åtkomst", exact: true });
  await expect(activateButton).toBeEnabled();
  await verifyPending();
  if (interrupted) await proved("RESUMED_UNCHANGED_INVITATION");
  point?.("ACCEPTANCE_ACTIVATE");
  await activateButton.click();
  await expect(own.page.getByText("Åtkomsten är aktiverad.", { exact: true })).toBeVisible();
  point?.("ACCEPTANCE_READBACK");
}

async function requireNoRecipient(email: string, id?: string) {
  const [row] = await adminQuery<{ clean: boolean }>(`select
    not exists(select 1 from auth.users where lower(email)=$1 or id=$2::uuid)
    and not exists(select 1 from public.tenant_memberships where lower(invited_email)=$1 or user_id=$2::uuid) as clean`,
  [email, id ?? null]);
  if (!row?.clean) throw new Error("ONBOARDING_RECIPIENT_PREEXISTING");
}

async function proveCase(browser: Browser, info: TestInfo, first: boolean) {
  const point = createOnboardingProgramPoint(info);
  point("ENTRY_HARNESS");
  requireOnboardingGuardAdmission();
  assertHarness(info);
  point("ENTRY_DENIAL");
  await qualifyOnboardingDefaultDenial(browser);
  const email = first ? FIRST_ADMIN : PROJECT_LEAD;
  const role = first ? "tenant_admin" : "projektledare";
  const password = `Onboarding-${randomUUID()}-Aa1!`;
  const contexts = new Set<OwnedContext>();
  let firstOwned: Awaited<ReturnType<typeof createNativeRecipientFirstAdminFixture>> | undefined;
  let firstCleanup: (() => Promise<void>) | undefined;
  let ordinary: OnboardingIssuer | undefined;
  let issuerEnrollment: ReturnType<typeof enrollOnboardingIssuer> | undefined;
  let mail: Awaited<ReturnType<typeof ownedMailbox>> | undefined;
  let recipientAdmitted = false;
  let opened = 0;
  let recipientId: string | undefined;
  let stage = "SETUP";
  point(stage);
  let failedStage: string | undefined;
  const cleanupFailures: string[] = [];
  const open = async (policy: Parameters<typeof guardedContext>[1], sessionEmail: string = email) => {
    const context = await guardedContext(browser, policy, sessionEmail);
    contexts.add(context);
    opened += 1;
    return context;
  };
  const close = async (context: OwnedContext, point?: ReturnType<typeof createOnboardingProgramPoint>) => {
    await context.close(point);
    contexts.delete(context);
  };
  try {
    point("RECIPIENT_ABSENCE");
    await requireNoRecipient(email);
    point("MAILBOX_OPEN");
    mail = await ownedMailbox(email, first ? 4 : 3);
    recipientAdmitted = true;
    let link: CapturedInvitation;
    point("INVITATION_ISSUE");
    if (first) {
      try {
        firstOwned = await createNativeRecipientFirstAdminFixture(APP, "renewed-current");
        firstCleanup = firstOwned.cleanup;
      } catch (failure) {
        if (failure instanceof Error && Object.getOwnPropertyDescriptor(failure, "message")?.value
            === "NATIVE_RECIPIENT_SETUP_AND_CLEANUP_UNRESOLVED") {
          const cleanup: unknown = Object.getOwnPropertyDescriptor(failure, "cleanup")?.value;
          if (typeof cleanup === "function" && cleanup.length === 0) {
            firstCleanup = async () => { await cleanup(); };
          } else {
            cleanupFailures.push("FIRST_ADMIN_CUSTODY");
          }
        }
        throw failure;
      }
      expect(firstOwned.renewedSameUnconfirmedIdentity && firstOwned.email === email).toBe(true);
      link = onlyInvitation(await mail.take(2), firstOwned.landingUrl);
    } else {
      point("ISSUER_ENROLL");
      issuerEnrollment = enrollOnboardingIssuer();
      ordinary = await issuerEnrollment.provision();
      point("ISSUER_LOGIN");
      const issuer = await open("login", ordinary.adminA.email);
      await loginByUi(issuer, ordinary.adminA.email, ordinary.adminA.password, ordinary.tenantA.name, true);
      point("INVITATION_ISSUE");
      await issuer.page.getByRole("button", { name: "Bjud in användare", exact: true }).click();
      const dialog = issuer.page.getByRole("dialog", { name: "Bjud in användare", exact: true });
      await enter(dialog.getByLabel("E-post", { exact: true }), email);
      await dialog.getByLabel("Projektledare", { exact: true }).check();
      expect(await dialog.getByRole("checkbox", { checked: true }).count()).toBe(1);
      await dialog.getByRole("button", { name: "Skicka inbjudan", exact: true }).click();
      await expect(dialog.getByRole("status")).toHaveText("Inbjudan har förberetts.");
      link = onlyInvitation(await mail.take(1));
      await close(issuer);
    }
    const issued = await readMembership(link, email, role);
    if (ordinary) expect(issued.tenantId === ordinary.tenantA.id).toBe(true);
    recipientId = issued.uid;
    stillPending(issued, issued, first);
    await proved("ISSUED_REAL_INVITE");

    stage = "PASSWORD";
    point(stage);
    const onboarding = await open("recovery");
    await establishPassword(onboarding, link, email, password, mail, point);
    point("PENDING_MEMBERSHIP_READ");
    stillPending(await readMembership(link, email, role), issued, first);
    await proved("SAVED_PASSWORD_WHILE_PENDING");
    await close(onboarding);

    stage = "ACCEPTANCE";
    point(stage);
    const acceptance = await open("app");
    await activate(acceptance, link, email, password, async () => {
      stillPending(await readMembership(link, email, role), issued, first);
    }, !first, first ? point : undefined);
    const active = await readMembership(link, email, role);
    expect(active.active && active.intendedIdentity && active.uid === issued.uid && active.tenantId === issued.tenantId
      && active.activations === 1 && (!first || active.ready)).toBe(true);
    if (firstOwned) {
      const readback = await firstOwned.read();
      expect(readback.active && readback.intendedIdentity && readback.intendedRole && readback.ready).toBe(true);
    }
    await proved("EXPLICIT_SINGLE_ACTIVATION");
    await close(acceptance, first ? point : undefined);

    stage = "FRESH_UI_LOGIN";
    point(stage);
    const returning = await open("login");
    if (first) point("FRESH_CONTEXT_READY");
    const stopFreshLoginObservation = first ? observeFirstAdminFreshLoginTransport(returning.page, info, FIRST_ADMIN) : () => {};
    try { await loginByUi(returning, email, password, issued.company, first, first ? point : undefined); }
    finally { stopFreshLoginObservation(); }
    const final = await readMembership(link, email, role);
    expect(final.active && final.intendedIdentity && final.activations === 1 && final.uid === issued.uid).toBe(true);
    await proved("FRESH_UI_LOGIN_COMPANY_ROLE");
    await close(returning);
    point("BODY_COMPLETE");
  } catch { failedStage = stage; }
  finally {
    for (const context of contexts) {
      try { await close(context); } catch { cleanupFailures.push("CONTEXT"); }
    }
    const contextsClosed = opened > 0 && !cleanupFailures.includes("CONTEXT");
    const beforeFixture = cleanupFailures.length;
    if (firstCleanup) {
      try { await firstCleanup(); } catch { cleanupFailures.push("FIXTURE"); }
    }
    let ownedRecipientId: string | undefined;
    if (ordinary) {
      // Read exact recipient custody before issuer cleanup removes the invitation evidence.
      try {
        const users = await adminQuery<{ id: string; owned: boolean }>(`select u.id,
          exists(select 1 from public.tenant_memberships m join public.membership_admin_operations o on o.membership_id=m.id
            where m.tenant_id=$2 and lower(m.invited_email)=$1 and o.tenant_id=m.tenant_id
              and o.actor_user_id=$3 and o.action='invite' and (m.user_id is null or m.user_id=u.id)) as owned
          from auth.users u where lower(u.email)=$1`, [email, ordinary.tenantA.id, ordinary.adminA.id]);
        if (users.length > 1 || (users[0] && (!users[0].owned || (recipientId && users[0].id !== recipientId)))) {
          throw new Error("ONBOARDING_RECIPIENT_CLEANUP_CUSTODY");
        }
        ownedRecipientId = users[0]?.id;
        recipientId ??= ownedRecipientId;
      } catch { cleanupFailures.push("RECIPIENT_CUSTODY"); }
    }
    if (issuerEnrollment) {
      try {
        if ((await issuerEnrollment.cleanup()).status === "UNKNOWN") cleanupFailures.push("FIXTURE_OWNERSHIP_UNKNOWN");
      } catch { cleanupFailures.push("FIXTURE_OWNERSHIP_UNKNOWN"); }
    }
    if (ownedRecipientId) {
      try {
        const admin = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
        if ((await admin.auth.admin.deleteUser(ownedRecipientId)).error) throw new Error("ONBOARDING_RECIPIENT_CLEANUP");
      } catch { cleanupFailures.push("RECIPIENT_DELETE"); }
    }
    if (recipientAdmitted) {
      try { await requireNoRecipient(email, recipientId); } catch { cleanupFailures.push("RECIPIENT_READBACK"); }
    }
    const fixturesClosed = Boolean(firstCleanup || ordinary) && cleanupFailures.length === beforeFixture;
    let mailClosed = false;
    if (mail) {
      try { await mail.cleanup(); mailClosed = true; } catch { cleanupFailures.push("MAIL"); }
    }
    if (contextsClosed) await proved("OWNED_CONTEXTS_CLOSED");
    if (fixturesClosed) await proved("OWNED_FIXTURE_CLOSED");
    if (mailClosed) await proved("OWNED_MAIL_CLOSED");
  }
  if (failedStage || cleanupFailures.length) throw new Error(`ONBOARDING_NATIVE_FAILED:${failedStage ?? "COMPLETED"}:${cleanupFailures.join(",")}`);
}

test("FIRST_ADMIN_PASSWORD_LOGIN", async ({ browser, context }, info) => {
  test.setTimeout(360_000);
  expect(context.pages().length).toBe(0);
  await proveCase(browser, info, true);
});

test("PROJEKTLEDARE_INTERRUPTED_PASSWORD_LOGIN", async ({ browser, context }, info) => {
  test.setTimeout(300_000);
  expect(context.pages().length).toBe(0);
  await proveCase(browser, info, false);
});
