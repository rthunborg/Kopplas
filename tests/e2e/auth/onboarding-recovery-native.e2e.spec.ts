import { createOnboardingProgramPoint } from "./onboarding-native-cases.mjs";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { qualifyOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";
import { createHash, randomUUID, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser, BrowserContext, Locator, Response as PageResponse } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adminQuery } from "../../../../app/tests/factories/admin-sql";
import {
  assertLocalStack, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL,
} from "../../../../app/tests/support/test-env";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { appLocations } from "./native-recipient-exact-app.mjs";
import { runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { enrollOnboardingIssuer, type OnboardingIssuer } from "./onboarding-owned-issuer";
import { ownsOnboardingRootRequest } from "./native-recipient-auth-page-guard.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";

const APP = "https://127.0.0.1:58343";
const AUTH = "http://127.0.0.1:54321";
const MAIL = "http://127.0.0.1:54324";
const ADMIN_RECIPIENT = "era-password-admin-reset-20261207@example.test";
const SELF_RECIPIENT = "era-password-self-reset-20261207@example.test";
const CALLBACK = `${APP}/auth/invite/confirm`;
const ADMIN_INGRESS = "/auth/admin-recovery";
const ADMIN_UPDATE = "/password/admin-recovery";
const UPDATE = "/password/update";
const authCookie = /^sb-.*-auth-token(?:\.\d+)?$/;
const mailIdShape = /^[A-Za-z0-9-]{1,128}$/;
type Recipient = typeof ADMIN_RECIPIENT | typeof SELF_RECIPIENT;
type MailHeader = { ID?: string; To?: Array<{ Address?: string }> };
type MailBody = MailHeader & { Text?: string; HTML?: string };
type Mode = "login" | "recovery";
type Marker = "ADMIN_NATIVE_MAIL" | "ADMIN_NATIVE_ORIGIN" | "ADMIN_AMBIENT_SESSION_PRESERVED"
  | "ADMIN_ONE_DURABLE_SAVE_AND_REPLAY_REFUSED" | "SELF_SIGNED_OUT_AND_RELOAD_VERIFIER"
  | "SELF_PASSWORD_SAVED" | "FRESH_UI_LOGIN_COMPANY_ROLE" | "OWNED_FIXTURE_CLOSED"
  | "OWNED_MAIL_CLOSED" | "OWNED_CONTEXTS_CLOSED";

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  storageState: { cookies: [], origins: [] }, ignoreHTTPSErrors: false });

async function proved(marker: Marker) {
  await test.step(`ERA_ONBOARDING_RECOVERY_PROVED:${marker}`, async () => {});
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
  beginClose(): void;
  requireClosed(): Promise<void>;
};
type ArmPage = (input: { context: BrowserContext; page: Page; mode: Mode; expectedEmail: string; memberPath?: string }) => Promise<ArmedPage>;

async function loadCarrierGuard(): Promise<ArmPage> {
  requireOnboardingGuardAdmission();
  // The carrier binds this exact module. A missing guard refuses before fixture or mail access.
  try {
    const guardPath = pathToFileURL(join(appLocations().tooling, "tests/e2e/auth/native-recipient-auth-page-guard.mjs")).href;
    const carrier = await import(guardPath) as { armOwnedOnboardingPage?: ArmPage };
    if (typeof carrier.armOwnedOnboardingPage === "function") return carrier.armOwnedOnboardingPage;
  } catch { /* Missing or unbound carrier is refused below. */ }
  throw new Error("ONBOARDING_RECOVERY_CARRIER_GUARD");
}

async function guardedContext(browser: Browser, mode: Mode, expectedEmail: string, arm: ArmPage, memberPath?: string) {
  const policy = loadOnboardingBuildPolicy();
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] },
    ignoreHTTPSErrors: false, serviceWorkers: "block", acceptDownloads: false });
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
      async allowOwnedRecovery(href: string) {
        if (mode !== "recovery" || verifyIssued) throw new Error("ONBOARDING_RECOVERY_LINK_REUSE");
        await armed.allowOwnedRecovery(href);
        verifyIssued = true;
        verify = href;
      },
      async close() {
        exposed = false;
        armed.beginClose();
        await context.close();
        await armed.requireClosed();
        if (forbidden || verify !== null) throw new Error("ONBOARDING_RECOVERY_CONTEXT_POLICY");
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

async function loginByUi(own: OwnedContext, email: string, password: string, company: string, admin: boolean) {
  const { context, page } = own;
  await signedOut(context, page);
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await ready(submit);
  await enter(page.getByLabel("E-post", { exact: true }), email);
  await enter(page.getByLabel("Lösenord", { exact: true }), password);
  await submit.click();
  await expect.poll(() => pathname(page.url())).toBe(admin ? "/dashboard" : "/my-day");
  await expect.poll(async () => await page.getByTestId("tenant-context").textContent() === company).toBe(true);
  await expect.poll(async () => await page.getByTestId("current-user").textContent() === email).toBe(true);
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(true);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: admin ? "Användare & roller" : "Ingen åtkomst", exact: true })).toBeVisible();
}

const pathname = (url: string) => new URL(url).pathname;

async function fillPassword(page: Page, password: string) {
  const save = page.getByRole("button", { name: "Spara lösenord", exact: true });
  await ready(save);
  await enter(page.getByLabel("Nytt lösenord", { exact: true }), password);
  await enter(page.getByLabel("Bekräfta lösenord", { exact: true }), password);
  await save.click();
}

async function nullOriginStatus(tag: string, handoff: string): Promise<number> {
  if (!/^[a-f0-9]{32}$/.test(tag) || !/^[a-f0-9]{64}\.[a-f0-9]{56}$/.test(handoff)) {
    throw new Error("ONBOARDING_RECOVERY_ORIGIN_PROBE_BINDING");
  }
  const root = runtimeRoot();
  const cert = new X509Certificate(readFileSync(join(root, "loopback.cer")));
  const manifest = JSON.parse(readFileSync(join(root, "certificate.json"), "utf8")) as { spki?: string };
  const spki = createHash("sha256").update(cert.publicKey.export({ type: "spki", format: "der" })).digest("base64");
  if (spki !== manifest.spki || !cert.checkIP("127.0.0.1")) throw new Error("ONBOARDING_RECOVERY_ORIGIN_PROBE_TLS");
  const body = new URLSearchParams({ handoff: tag }).toString();
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error("ONBOARDING_RECOVERY_ORIGIN_PROBE_UNAVAILABLE"));
    const request = httpsRequest(`${APP}${ADMIN_INGRESS}`, { method: "POST", ca: cert.toString(),
      timeout: 3_000, rejectUnauthorized: true, agent: false,
      checkServerIdentity: (_hostname, peer) => peer.raw.equals(cert.raw)
        ? undefined : new Error("ONBOARDING_RECOVERY_ORIGIN_PROBE_TLS"), headers: {
        origin: "null", cookie: `kopplas-admin-recovery-handoff=${handoff}`,
        "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body),
      } }, response => {
      response.destroy(); // The probe observes status only and never follows a redirect.
      resolve(response.statusCode ?? 0);
    });
    request.on("error", fail);
    request.on("timeout", () => { request.destroy(); fail(); });
    request.end(body);
  });
}

async function confirmAdminRecovery(page: Page, callback: URL, confirmation: PageResponse | null) {
  const ingress = await confirmation?.request().redirectedFrom()?.response();
  expect(await ingress?.headerValue("referrer-policy") === "no-referrer").toBe(true);
  const form = new URL(page.url());
  expect(form.origin === APP && form.pathname === `${ADMIN_INGRESS}/confirm`
    && form.searchParams.size === 1 && form.searchParams.has("handoff") && form.hash === "").toBe(true);
  expect(["intent", "token_hash"].every(key => {
    const credential = callback.searchParams.get(key);
    return !!credential && !form.href.includes(credential);
  })).toBe(true);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "origin");
  const handoff = (await page.context().cookies(`${APP}${ADMIN_INGRESS}`))
    .find(cookie => cookie.name === "kopplas-admin-recovery-handoff");
  expect(handoff?.httpOnly === true && handoff.secure === true && handoff.path === ADMIN_INGRESS).toBe(true);
  expect(await nullOriginStatus(form.searchParams.get("handoff") ?? "", handoff?.value ?? "")).toBe(400);

  const submitted = page.waitForRequest(request => request.method() === "POST"
    && new URL(request.url()).origin === APP && pathname(request.url()) === ADMIN_INGRESS);
  await page.getByRole("button", { name: "Fortsätt", exact: true }).click();
  const native = await submitted;
  expect(await native.headerValue("origin") === APP).toBe(true);
  expect(await native.headerValue("referer") === `${APP}/`).toBe(true);
}

type Mailbox = Awaited<ReturnType<typeof ownedMailbox>>;
type CaseScope = {
  fixture: OnboardingIssuer;
  email: Recipient;
  userId: string;
  membershipId: string;
  initial: string;
  updated: string;
  mail: Mailbox;
  open(mode: Mode, expectedEmail: string): Promise<OwnedContext>;
  close(context: OwnedContext): Promise<void>;
};

async function requireExactActiveRecipient(scope: CaseScope) {
  const [actual] = await adminQuery<{ eligible: boolean }>(`select count(*)=1 and bool_and(
    m.tenant_id=$3 and m.id=$4 and m.status='active' and m.role='montor'
    and lower(m.invited_email)=$2
    and array(select r.role from public.membership_roles r where r.membership_id=m.id order by r.role)=array['montor']::text[]
  ) as eligible from auth.users u join public.tenant_memberships m on m.user_id=u.id
  where u.id=$1 and lower(u.email)=$2`,
  [scope.userId, scope.email, scope.fixture.tenantA.id, scope.membershipId]);
  expect(actual?.eligible === true).toBe(true);
}

async function proveAdmin(scope: CaseScope) {
  const { fixture, email, userId, membershipId, initial, updated, mail, open, close } = scope;
  const actor = fixture.adminA;
  expect(actor.id !== userId && actor.email !== email).toBe(true);
  const issuer = await open("login", actor.email);
  await loginByUi(issuer, actor.email, actor.password, fixture.tenantA.name, true);
  await issuer.page.goto(`/admin/users/${membershipId}`);
  await issuer.page.getByRole("button", { name: "Återställ inloggning", exact: true }).click();
  await expect(issuer.page.getByText("Ändringen har bekräftats.", { exact: true })).toBeVisible();
  const href = nativeLink(await mail.take(), true);
  await proved("ADMIN_NATIVE_MAIL");
  await close(issuer);

  const recipient = await open("login", actor.email);
  const { context, page } = recipient;
  await loginByUi(recipient, actor.email, actor.password, fixture.tenantA.name, true);
  const ambient = async () => (await context.cookies(`${APP}${UPDATE}`))
    .filter(({ name }) => authCookie.test(name)).map(({ name, value }) => [name, value])
    .sort(([left], [right]) => left.localeCompare(right));
  const before = JSON.stringify(await ambient());
  expect(before !== "[]").toBe(true);
  const sameAmbient = async () => expect(JSON.stringify(await ambient()) === before).toBe(true);

  await confirmAdminRecovery(page, href, await page.goto(href.href));
  await proved("ADMIN_NATIVE_ORIGIN");
  await expect.poll(() => pathname(page.url())).toBe(ADMIN_UPDATE);
  const clean = new URL(page.url()), flow = clean.searchParams.get("flow") ?? "";
  expect(clean.origin === APP && /^[0-9a-f]{32}$/.test(flow) && clean.searchParams.size === 1).toBe(true);
  const authKey = `kopplas-admin-recovery-session-${flow}`;
  const strict = (name: string) => name.startsWith("kopplas-admin-recovery-");
  const scopedAuth = (name: string) => name === authKey || name.startsWith(`${authKey}.`);
  const cookies = await context.cookies(page.url());
  const strictCookies = cookies.filter(({ name }) => strict(name));
  expect(strictCookies.some(({ name }) => name === `kopplas-admin-recovery-binding-${flow}`)).toBe(true);
  expect(strictCookies.some(({ name }) => name === `kopplas-admin-recovery-form-${flow}`)).toBe(true);
  expect(strictCookies.some(({ name }) => scopedAuth(name))).toBe(true);
  expect(strictCookies.every(({ httpOnly, secure, path }) => httpOnly && secure && path === ADMIN_UPDATE)).toBe(true);
  expect(cookies.some(({ name }) => name === "kopplas-password-recovery")).toBe(false);
  expect((await context.cookies(`${APP}${UPDATE}`)).some(({ name }) => strict(name))).toBe(false);
  expect(await page.evaluate(() => document.cookie.includes("kopplas-admin-recovery-"))).toBe(false);
  await sameAmbient();
  await page.reload();

  await fillPassword(page, initial);
  await expect(page.getByRole("alert")).toContainText("Välj ett annat lösenord");
  expect((await context.cookies(page.url())).some(({ name }) => scopedAuth(name))).toBe(true);
  await sameAmbient();
  await fillPassword(page, updated);
  await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
  expect((await context.cookies(page.url())).some(({ name }) => strict(name))).toBe(false);
  await sameAmbient();
  await proved("ADMIN_AMBIENT_SESSION_PRESERVED");
  await page.reload();
  await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);

  const verifier = createClient(AUTH, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const changed = await verifier.auth.signInWithPassword({ email, password: updated });
  expect(!changed.error && changed.data.user?.id === userId).toBe(true);
  const old = await verifier.auth.signInWithPassword({ email, password: initial });
  expect(old.error?.code === "invalid_credentials").toBe(true);
  const [durable] = await adminQuery<{ sends: number; claims: number }>(`select count(*)::int as sends,
    count(i.session_id)::int as claims from public.membership_admin_operations op
    join admin_recovery_private.intents i on i.operation_id=op.id
    where op.tenant_id=$1 and op.membership_id=$2 and op.actor_user_id=$3 and i.user_id=$4
      and op.action='reset' and op.outcome='succeeded' and i.save_digest is not null`,
  [fixture.tenantA.id, membershipId, actor.id, userId]);
  expect(durable?.sends === 1 && durable.claims === 1).toBe(true);
  await context.clearCookies();
  await page.goto(href.href);
  await page.getByRole("button", { name: "Fortsätt", exact: true }).click();
  await expect.poll(() => pathname(page.url()) === ADMIN_UPDATE
    && new URL(page.url()).searchParams.get("link") === "invalid").toBe(true);
  await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);
  await proved("ADMIN_ONE_DURABLE_SAVE_AND_REPLAY_REFUSED");
  await close(recipient);
}

async function proveSelf(scope: CaseScope) {
  const { email, userId, updated, mail, open, close } = scope;
  const browser = await open("recovery", email);
  const { context, page } = browser;
  await signedOut(context, page);
  await page.goto(UPDATE);
  await expect(page.getByRole("alert")).toContainText("Du behöver en giltig återställningslänk.");
  await expect(page.getByLabel("Nytt lösenord")).toHaveCount(0);
  await page.goto("/login");
  await page.getByRole("link", { name: "Glömt lösenord?", exact: true }).click();
  const request = page.getByRole("button", { name: "Begär återställningslänk", exact: true });
  await ready(request);
  await enter(page.getByLabel("E-post", { exact: true }), email);
  await request.click();
  await expect(page.getByRole("status")).toContainText("Om e-postadressen hör till ett konto");
  const href = nativeLink(await mail.take(), false);
  await page.reload();
  await browser.allowOwnedRecovery(href.href);
  await page.goto(href.href);
  await expect.poll(() => {
    const url = new URL(page.url());
    return url.origin === APP && url.pathname === UPDATE && !url.search && !url.hash;
  }).toBe(true);
  await expect(page.getByLabel("Nytt lösenord", { exact: true })).toBeVisible();
  await proved("SELF_SIGNED_OUT_AND_RELOAD_VERIFIER");
  await fillPassword(page, updated);
  await expect(page.getByRole("status")).toContainText("Lösenordet är uppdaterat.");
  const verifier = createClient(AUTH, LOCAL_SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const result = await verifier.auth.signInWithPassword({ email, password: updated });
  expect(!result.error && result.data.user?.id === userId).toBe(true);
  await proved("SELF_PASSWORD_SAVED");
  await close(browser);
}

async function requireNoRecipient(email: Recipient, id?: string, membershipId?: string) {
  const [clean] = await adminQuery<{ clean: boolean }>(`select
    not exists(select 1 from auth.users where lower(email)=$1 or id=$2::uuid)
    and not exists(select 1 from public.tenant_memberships
      where lower(invited_email)=$1 or user_id=$2::uuid or id=$3::uuid)
    and not exists(select 1 from admin_recovery_private.intents where user_id=$2::uuid or membership_id=$3::uuid)
    and not exists(select 1 from public.membership_admin_operations where membership_id=$3::uuid) as clean`,
  [email, id ?? null, membershipId ?? null]);
  if (!clean?.clean) throw new Error("ONBOARDING_RECOVERY_RECIPIENT_ABSENCE");
}

async function proveCase(browser: Browser, info: TestInfo, admin: boolean) {
  const point = createOnboardingProgramPoint(info);
  point("ENTRY_HARNESS");
  assertHarness(info);
  point("ENTRY_DENIAL");
  await qualifyOnboardingDefaultDenial(browser);
  point("ENTRY_GUARD");
  const arm = await loadCarrierGuard();
  const email = admin ? ADMIN_RECIPIENT : SELF_RECIPIENT;
  const initial = `Initial-${randomUUID()}-Aa1!`;
  const updated = `Updated-${randomUUID()}-Aa1!`;
  const membershipId = randomUUID();
  const service = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const contexts = new Set<OwnedContext>();
  const cleanupFailures: string[] = [];
  let opened = 0;
  const open = async (mode: Mode, expectedEmail: string) => {
    try {
      const owned = await guardedContext(browser, mode, expectedEmail, arm, `/admin/users/${membershipId}`);
      contexts.add(owned);
      opened += 1;
      return owned;
    } catch (failure) {
      cleanupFailures.push("CONTEXT_SETUP");
      throw failure;
    }
  };
  const close = async (context: OwnedContext) => {
    await context.close();
    contexts.delete(context);
  };
  let mail: Mailbox | undefined;
  let fixture: OnboardingIssuer | undefined;
  let issuerEnrollment: ReturnType<typeof enrollOnboardingIssuer> | undefined;
  let userId: string | undefined;
  let failedStage: string | undefined;
  let stage = "SETUP";
  point(stage);
  try {
    point("RECIPIENT_ABSENCE");
    await requireNoRecipient(email, undefined, membershipId);
    point("MAILBOX_OPEN");
    mail = await ownedMailbox(email);
    point("ISSUER_ENROLL");
    issuerEnrollment = enrollOnboardingIssuer();
    fixture = await issuerEnrollment.provision();
    point("RECIPIENT_CREATE");
    const created = await service.auth.admin.createUser({ email, password: initial, email_confirm: true });
    const user = created.data.user;
    if (user?.email?.toLowerCase() === email) userId = user.id;
    if (created.error || !userId || !user?.email_confirmed_at) throw new Error("ONBOARDING_RECOVERY_RECIPIENT_CREATION");
    point("MEMBERSHIP_SETUP");
    await adminQuery(`insert into public.tenant_memberships (id, tenant_id, user_id, role, status, invited_email)
      values ($1,$2,$3,'montor','active',$4)`, [membershipId, fixture.tenantA.id, userId, email]);
    await adminQuery(`insert into public.membership_roles (tenant_id, membership_id, role)
      values ($1,$2,'montor') on conflict do nothing`, [fixture.tenantA.id, membershipId]);
    const scope = { fixture, email, userId, membershipId, initial, updated, mail, open, close } satisfies CaseScope;
    await requireExactActiveRecipient(scope);
    stage = admin ? "ADMIN_RESET" : "SELF_RESET";
    point(stage);
    if (admin) await proveAdmin(scope);
    else await proveSelf(scope);

    stage = "FRESH_UI_LOGIN";
    point(stage);
    const fresh = await open("login", email);
    await loginByUi(fresh, email, updated, fixture.tenantA.name, false);
    await requireExactActiveRecipient(scope);
    await proved("FRESH_UI_LOGIN_COMPANY_ROLE");
    await close(fresh);
    point("BODY_COMPLETE");
  } catch { failedStage = stage; }
  finally {
    for (const context of contexts) {
      try { await close(context); } catch { cleanupFailures.push("CONTEXT"); }
    }
    const contextsClosed = opened > 0 && !cleanupFailures.includes("CONTEXT") && !cleanupFailures.includes("CONTEXT_SETUP");
    const beforeFixture = cleanupFailures.length;
    if (issuerEnrollment) {
      try {
        if ((await issuerEnrollment.cleanup()).status === "UNKNOWN") cleanupFailures.push("FIXTURE_OWNERSHIP_UNKNOWN");
      } catch { cleanupFailures.push("FIXTURE_OWNERSHIP_UNKNOWN"); }
    }
    if (userId) {
      try {
        if ((await service.auth.admin.deleteUser(userId)).error) throw new Error("ONBOARDING_RECOVERY_RECIPIENT_DELETE");
      } catch { cleanupFailures.push("RECIPIENT_DELETE"); }
    }
    if (mail) {
      try { await requireNoRecipient(email, userId, membershipId); } catch { cleanupFailures.push("RECIPIENT_READBACK"); }
    }
    const fixturesClosed = Boolean(fixture && userId) && cleanupFailures.length === beforeFixture;
    let mailClosed = false;
    if (mail) {
      try { await mail.cleanup(); mailClosed = true; } catch { cleanupFailures.push("MAIL"); }
    }
    if (contextsClosed) await proved("OWNED_CONTEXTS_CLOSED");
    if (fixturesClosed) await proved("OWNED_FIXTURE_CLOSED");
    if (mailClosed) await proved("OWNED_MAIL_CLOSED");
  }
  if (failedStage || cleanupFailures.length) {
    throw new Error(`ONBOARDING_RECOVERY_NATIVE_FAILED:${failedStage ?? "COMPLETED"}:${cleanupFailures.join(",")}`);
  }
}

test("ADMIN_RESET_FRESH_RECIPIENT_LOGIN", async ({ browser, context }, info) => {
  test.setTimeout(180_000);
  expect(context.pages().length).toBe(0);
  await proveCase(browser, info, true);
});

test("SELF_RESET_NO_OLD_SESSION_LOGIN", async ({ browser, context }, info) => {
  test.setTimeout(180_000);
  expect(context.pages().length).toBe(0);
  await proveCase(browser, info, false);
});
