import { randomUUID } from "node:crypto";
import type { Browser, BrowserContext, Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adminQuery } from "../../../../app/tests/factories/admin-sql";
import { assertLocalStack, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_SUPABASE_URL } from "../../../../app/tests/support/test-env";
import { expect, test, type Page, type TestInfo } from "./native-recipient-network-fixture";
import { enrollOnboardingIssuer } from "./onboarding-owned-issuer";
import { witnessLegacyTrace } from "./legacy-recovery-closed.mjs";

const APP = "https://127.0.0.1:58343", AUTH = "http://127.0.0.1:54321", MAIL = "http://127.0.0.1:54324";
const CALLBACK = `${APP}/auth/invite/confirm`, COMPLETE = "/auth/invite/complete";
const RECIPIENT = "era-legacy-passwordless-recovery-20261207@example.test";
const OWNER_FIELD = "kopplas_legacy_recovery_fixture";
const COOKIE = /^sb-.*-auth-token(?:\.\d+)?$/;
const INPUT_CAP = 131_072;

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block", ignoreHTTPSErrors: false,
  storageState: { cookies: [], origins: [] }, acceptDownloads: false });

function assertHarness(info: TestInfo) {
  assertLocalStack();
  if (process.env.SUPABASE_TEST_REQUIRED !== "1" || process.env.NEXT_PUBLIC_APP_URL !== APP
      || LOCAL_SUPABASE_URL !== AUTH || process.env.SUPABASE_TEST_MAILPIT_URL !== MAIL
      || info.project.use.baseURL !== APP || info.project.retries !== 0 || info.retry !== 0) throw new Error("LEGACY_HARNESS_BINDING");
}

type Header = { ID?: string; To?: Array<{ Address?: string }> };
type MailBody = Header & { Text?: string; HTML?: string };
function matches(mail: Header) { return mail.To?.some(item => item.Address === RECIPIENT) === true; }
async function mailRequest(path: string, init?: RequestInit) {
  const result = await fetch(`${MAIL}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(3_000) });
  if (!result.ok) throw new Error("LEGACY_MAIL_REQUEST");
  return result;
}
async function mailJson(path: string): Promise<unknown> {
  const reader = (await mailRequest(path)).body?.getReader();
  if (!reader) throw new Error("LEGACY_MAIL_BODY");
  let length = 0;
  const parts: Uint8Array[] = [];
  try {
    for (;;) {
      const read = await reader.read();
      if (read.done) break;
      length += read.value.length;
      if (length > INPUT_CAP) { await reader.cancel(); throw new Error("LEGACY_MAIL_CAP"); }
      parts.push(read.value);
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } finally { reader.releaseLock(); }
}
async function captureList(): Promise<Header[]> {
  const body = await mailJson("/api/v1/messages") as { total?: number; messages?: Header[] };
  if (!Array.isArray(body.messages) || body.messages.length > 20 || body.total !== body.messages.length) throw new Error("LEGACY_MAIL_LIST");
  return body.messages;
}
async function ownedMailbox() {
  const baseline = await captureList();
  if (baseline.some(matches)) throw new Error("LEGACY_MAIL_OCCUPIED");
  const earlier = new Set(baseline.map(item => item.ID)), owned = new Set<string>(), contradicted = new Set<string>();
  async function selected() {
    const inventory = await captureList();
    const occurrences = new Map<string, number>();
    for (const item of inventory) if (item.ID) occurrences.set(item.ID, (occurrences.get(item.ID) ?? 0) + 1);
    const eligible = (item: Header) => matches(item) && item.To?.length === 1 && typeof item.ID === "string"
      && /^[A-Za-z0-9-]{1,128}$/.test(item.ID) && !earlier.has(item.ID);
    for (const item of inventory) {
      if (item.ID && owned.has(item.ID) && (!eligible(item) || occurrences.get(item.ID) !== 1)) contradicted.add(item.ID);
    }
    const mine = inventory.filter(matches), ids: string[] = [];
    let badCustody = false, duplicate = false, cleanupCap = false;
    // Bind only unique exact-recipient rows from this bounded listing before reading details or refusing the batch.
    for (const item of mine) {
      const id = item.ID;
      if (!id || !eligible(item) || contradicted.has(id)) { badCustody = true; continue; }
      if (occurrences.get(id) !== 1) { duplicate = true; continue; }
      if (!owned.has(id) && owned.size >= 20) { cleanupCap = true; continue; }
      owned.add(id);
      ids.push(id);
    }
    if (mine.length > 2) throw new Error("LEGACY_MAIL_BUDGET");
    if (badCustody) throw new Error("LEGACY_MAIL_CUSTODY");
    if (duplicate) throw new Error("LEGACY_MAIL_DUPLICATE");
    if (cleanupCap) throw new Error("LEGACY_MAIL_BUDGET");
    return ids;
  }
  return {
    async take(): Promise<MailBody> {
      if (owned.size >= 2) throw new Error("LEGACY_MAIL_BUDGET");
      const by = Date.now() + 15_000;
      while (Date.now() < by) {
        const previous = new Set(owned);
        const fresh = (await selected()).filter(id => !previous.has(id));
        if (fresh.length > 1) throw new Error("LEGACY_MAIL_AMBIGUOUS");
        if (fresh.length === 1) {
          const item = await mailJson(`/api/v1/message/${fresh[0]}`) as MailBody;
          if (!matches(item) || item.To?.length !== 1 || (item.ID !== undefined && item.ID !== fresh[0])) {
            contradicted.add(fresh[0]);
            throw new Error("LEGACY_MAIL_CUSTODY");
          }
          return item;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error("LEGACY_MAIL_ABSENT");
    },
    async close() {
      let failed = false;
      const previous = new Set(owned);
      try { failed = (await selected()).some(id => !previous.has(id)) || contradicted.size > 0; } catch { failed = true; }
      const deleteIds = [...owned].filter(id => !contradicted.has(id));
      if (deleteIds.length) {
        try {
          await mailRequest("/api/v1/messages", { method: "DELETE", headers: { "content-type": "application/json" },
            body: JSON.stringify({ IDs: deleteIds }) });
        } catch { failed = true; }
      }
      const remaining = await captureList();
      if (failed || remaining.some(item => matches(item) || (item.ID && owned.has(item.ID)))) throw new Error("LEGACY_MAIL_CLEANUP");
    },
  };
}

function confirmationLink(mail: MailBody) {
  const unique = new Map<string, URL>();
  const content = `${mail.Text ?? ""}\n${mail.HTML ?? ""}`;
  for (const raw of content.match(/https?:\/\/[^"'\s<>]+/g) ?? []) {
    let url: URL;
    try { url = new URL(raw.replaceAll("&amp;", "&")); } catch { continue; }
    if (url.origin === AUTH && url.pathname === "/auth/v1/verify" && !url.username && !url.password && !url.hash
        && url.searchParams.size === 3 && url.searchParams.get("type") === "recovery"
        && url.searchParams.get("redirect_to") === CALLBACK && /^[a-f0-9]{56}$/i.test(url.searchParams.get("token") ?? "")) unique.set(url.href, url);
  }
  if (unique.size !== 1) throw new Error("LEGACY_STANDARD_CONFIRMATION_LINK_MISSING");
  return [...unique.values()][0];
}

function classifyCallback(url: URL) {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const fields = { access: fragment.has("access_token"), refresh: fragment.has("refresh_token"),
    code: url.searchParams.has("code"), error: fragment.has("error") || url.searchParams.has("error"),
    typeRecovery: fragment.get("type") === "recovery" };
  const branch = fields.error ? "PROVIDER_ERROR" : fields.code ? "CODE"
    : fields.access && fields.refresh && fields.typeRecovery ? "IMPLICIT_RECOVERY" : "OTHER";
  return { branch, fields };
}

type ContextMode = "password-login" | "legacy-recovery";
async function openContext(browser: Browser, mode: ContextMode, expectedEmail: string) {
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] },
    serviceWorkers: "block", ignoreHTTPSErrors: false, acceptDownloads: false });
  let page: Page | undefined, refused = false, credentialPosts = 0, updates = 0, reads = 0;
  try {
    await context.routeWebSocket(/.*/, route => { refused = true; route.close(); });
    await context.route("**/*", async route => {
      try {
        const request = route.request(), url = new URL(request.url()), method = request.method();
        if (!page || request.frame() !== page.mainFrame() || request.serviceWorker() || url.username || url.password) throw new Error("LEGACY_FRAME_POLICY");
        if (url.origin === APP) { await route.continue(); return; }
        if (url.origin !== AUTH || request.headers().origin !== APP) throw new Error("LEGACY_AUTH_ORIGIN");
        const login = mode === "password-login" && url.pathname === "/auth/v1/token" && url.searchParams.size === 1
          && url.searchParams.get("grant_type") === "password";
        const user = mode === "legacy-recovery" && url.pathname === "/auth/v1/user" && !url.search;
        const preflight = request.headers()["access-control-request-method"];
        const valid = (login && method === "OPTIONS" && preflight === "POST")
          || (login && method === "POST" && ++credentialPosts === 1 && request.postDataJSON()?.email === expectedEmail)
          || (user && method === "OPTIONS" && ["GET", "PUT"].includes(preflight))
          || (user && method === "GET" && ++reads <= 4) || (user && method === "PUT" && ++updates === 1);
        if (!valid) throw new Error("LEGACY_AUTH_PATH");
        const upstream = await route.fetch({ timeout: 5_000, maxRedirects: 0, maxRetries: 0 });
        try {
          if (upstream.status() >= 300 && upstream.status() < 400) throw new Error("LEGACY_AUTH_REDIRECT");
          await route.fulfill({ response: upstream });
        } finally { await upstream.dispose(); }
      } catch {
        refused = true;
        await route.abort("blockedbyclient").catch(() => undefined);
      }
    });
    page = await context.newPage();
    return { context, page, async close() {
      await context.close();
      if (refused) throw new Error("LEGACY_CONTEXT_POLICY");
    } };
  } catch { await context.close(); throw new Error("LEGACY_CONTEXT_SETUP"); }
}
type OwnedContext = Awaited<ReturnType<typeof openContext>>;

async function signedOut(context: BrowserContext, page: Page) {
  expect((await context.cookies()).length).toBe(0);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Logga in", exact: true })).toBeVisible();
  expect((await context.cookies()).some(item => COOKIE.test(item.name))).toBe(false);
}
async function ready(locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await expect.poll(() => locator.evaluate(element => Object.keys(element).some(key => key.startsWith("__react")))).toBe(true);
}
async function enter(input: Locator, secret: string) {
  await input.evaluate((element, value) => {
    if (!(element instanceof HTMLInputElement)) throw new Error("LEGACY_INPUT");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!set) throw new Error("LEGACY_INPUT");
    set.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, secret);
}
async function loginByUi(own: OwnedContext, email: string, password: string, company: string, landing: "/dashboard" | "/my-day") {
  const { page, context } = own;
  await signedOut(context, page);
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await ready(submit);
  await enter(page.getByLabel("E-post", { exact: true }), email);
  await enter(page.getByLabel("Lösenord", { exact: true }), password);
  await submit.click();
  await expect.poll(() => new URL(page.url()).pathname === landing).toBe(true);
  await expect.poll(async () => await page.getByTestId("tenant-context").textContent() === company).toBe(true);
  await expect.poll(async () => await page.getByTestId("current-user").textContent() === email).toBe(true);
}

type RecipientRow = { id: string; owned: boolean; confirmed: boolean; hasPassword: boolean;
  confirmedAtMs: number | null; recoverySentAtMs: number | null };
async function recipientRows(marker: string, id?: string): Promise<RecipientRow[]> {
  return adminQuery<RecipientRow>(`select id,
    (lower(email)=$1 and raw_user_meta_data->>($2::text)=$3 and ($4::uuid is null or id=$4::uuid)) as owned,
    email_confirmed_at is not null as confirmed, coalesce(length(encrypted_password)>0,false) as "hasPassword",
    floor(extract(epoch from email_confirmed_at)*1000)::double precision as "confirmedAtMs",
    floor(extract(epoch from recovery_sent_at)*1000)::double precision as "recoverySentAtMs"
    from auth.users where lower(email)=$1 or raw_user_meta_data->>($2::text)=$3 or id=$4::uuid limit 2`,
  [RECIPIENT, OWNER_FIELD, marker, id ?? null]);
}
async function boundRecipient(marker: string, id?: string) {
  const rows = await recipientRows(marker, id);
  if (rows.length !== 1 || rows[0].owned !== true) throw new Error("LEGACY_RECIPIENT_CUSTODY");
  return rows[0];
}

async function followProvider(link: URL, trace: Trace) {
  const upstream = await fetch(link, { redirect: "manual", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(5_000) });
  const location = upstream.headers.get("location");
  await upstream.body?.cancel();
  if (![302, 303, 307, 308].includes(upstream.status) || !location || location.length > 10_000) throw new Error("LEGACY_PROVIDER_REDIRECT");
  const target = new URL(location);
  trace.providerStatus = upstream.status;
  trace.callback = classifyCallback(target);
  if (target.origin !== APP || target.pathname !== "/auth/invite/confirm" || target.username || target.password
      || target.search || trace.callback.branch !== "IMPLICIT_RECOVERY") throw new Error("LEGACY_CALLBACK_NOT_CONFIRMED");
  return location;
}

function newTrace() {
  return { schemaVersion: 1, kind: "ERA_LEGACY_PASSWORDLESS_RECOVERY_CHARACTERIZATION", failedAt: null as string | null,
    unconfirmedBeforeOtp: false, confirmedWithoutPassword: false, activeMembershipVerified: false,
    adminResetRecorded: false, standardMailLink: false, recipientStartedSignedOut: false,
    providerStatus: null as number | null, callback: null as ReturnType<typeof classifyCallback> | null,
    completePage: null as { access: boolean; refresh: boolean; recovery: boolean } | null,
    passwordPageClean: false, passwordSaved: false, appSaveRejected: false, freshPasswordUiLogin: false,
    confirmedAtMs: null as number | null, recoverySentAtMs: null as number | null,
    otpElapsedMs: null as number | null, clickElapsedMs: null as number | null, saveElapsedMs: null as number | null,
    browserClosed: false, issuerClosed: false, recipientAbsent: false, captureClosed: false };
}
type Trace = ReturnType<typeof newTrace>;

async function observeCompletion(own: OwnedContext, trace: Trace) {
  await own.page.exposeBinding("observeLegacyFields", ({ page, frame }, observed: unknown) => {
    if (page !== own.page || frame !== page.mainFrame() || trace.completePage || !observed || typeof observed !== "object") return;
    const url = new URL(frame.url());
    if (url.origin !== APP || url.pathname !== COMPLETE) return;
    const facts = observed as Record<string, unknown>;
    if (Object.keys(facts).length !== 3 || ![facts.access, facts.refresh, facts.recovery].every(item => typeof item === "boolean")) return;
    trace.completePage = { access: facts.access === true, refresh: facts.refresh === true, recovery: facts.recovery === true };
  });
  await own.page.addInitScript(expected => {
    if (location.origin !== expected.origin || location.pathname !== expected.path) return;
    const fragment = new URLSearchParams(location.hash.slice(1));
    const emit = (window as unknown as { observeLegacyFields?: (facts: object) => Promise<void> }).observeLegacyFields;
    void emit?.({ access: fragment.has("access_token"), refresh: fragment.has("refresh_token"), recovery: fragment.get("type") === "recovery" });
  }, { origin: APP, path: COMPLETE });
}

test("LEGACY_ADMIN_RESET_PASSWORDLESS_OTP_RECIPIENT", async ({ browser, context }, info) => {
  test.setTimeout(240_000);
  await witnessLegacyTrace(test, "BODY_ENTERED");
  assertHarness(info);
  await witnessLegacyTrace(test, "HARNESS_PASSED");
  expect(context.pages().length).toBe(0);
  await witnessLegacyTrace(test, "ENTRY_GUARDS_PASSED");
  const trace = newTrace(), marker = randomUUID(), membershipId = randomUUID();
  const password = `New-${randomUUID()}-Aa1!`;
  const provider = createClient(AUTH, LOCAL_SUPABASE_ANON_KEY, { auth: { flowType: "implicit", autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const service = createClient(AUTH, LOCAL_SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const contexts = new Set<OwnedContext>();
  const open = async (mode: ContextMode, email: string) => {
    try {
      const own = await openContext(browser, mode, email);
      contexts.add(own);
      return own;
    } catch (failure) { contextFault = true; throw failure; }
  };
  const close = async (own: OwnedContext) => { await own.close(); contexts.delete(own); };
  let mail: Awaited<ReturnType<typeof ownedMailbox>> | undefined;
  let issuer: ReturnType<typeof enrollOnboardingIssuer> | undefined;
  let recipientId: string | undefined, setupAttempted = false, setupAcknowledged = false, opened = false, contextFault = false;
  let stage = "PREFLIGHT";
  try {
    await witnessLegacyTrace(test, "PROTECTED_BODY_ENTERED");
    if ((await recipientRows(marker)).length) throw new Error("LEGACY_PREEXISTING_RECIPIENT");
    mail = await ownedMailbox();
    issuer = enrollOnboardingIssuer();
    const fixture = await issuer.provision();
    stage = "OTP_ACTIVATION";
    setupAttempted = true;
    // GoTrue creates an unconfirmed passwordless user here without delivering the generated invite.
    const { data: { user: created }, error: createError } = await service.auth.admin.generateLink({ type: "invite", email: RECIPIENT,
      options: { redirectTo: CALLBACK, data: { [OWNER_FIELD]: marker } } });
    if (createError || !created || created.email !== RECIPIENT || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(created.id)) throw new Error("LEGACY_PASSWORDLESS_SEED");
    recipientId = created.id;
    setupAcknowledged = true;
    const before = await boundRecipient(marker, recipientId);
    trace.unconfirmedBeforeOtp = !before.confirmed && !before.hasPassword;
    expect(trace.unconfirmedBeforeOtp).toBe(true);
    const otpStart = performance.now();
    // Invite verification would assign a temporary password. Native recovery verification confirms this user without one.
    if ((await provider.auth.resetPasswordForEmail(RECIPIENT, { redirectTo: CALLBACK })).error) throw new Error("LEGACY_OTP_SEND");
    const firstRecoveryAck = performance.now();
    const verified = await provider.auth.verifyOtp({ type: "recovery", token_hash: confirmationLink(await mail.take()).searchParams.get("token")! });
    expect(!verified.error && verified.data.session?.user.id === recipientId && verified.data.user?.id === recipientId).toBe(true);
    trace.otpElapsedMs = Math.round(performance.now() - otpStart);
    const confirmed = await boundRecipient(marker, recipientId);
    trace.confirmedWithoutPassword = confirmed.confirmed && !confirmed.hasPassword;
    trace.confirmedAtMs = confirmed.confirmedAtMs;
    expect(trace.confirmedWithoutPassword && Number.isSafeInteger(trace.confirmedAtMs)).toBe(true);

    stage = "MEMBERSHIP";
    await adminQuery(`insert into public.tenant_memberships (id,tenant_id,user_id,role,status,invited_email)
      values ($1,$2,$3,'montor','active',$4)`, [membershipId, fixture.tenantA.id, recipientId, RECIPIENT]);
    await adminQuery(`insert into public.membership_roles (tenant_id,membership_id,role)
      values ($1,$2,'montor') on conflict do nothing`, [fixture.tenantA.id, membershipId]);
    const [active] = await adminQuery<{ exact: boolean }>(`select exists(select 1 from public.tenant_memberships m
      where m.id=$1 and m.tenant_id=$2 and m.user_id=$3 and m.status='active' and m.role='montor'
      and array(select r.role from public.membership_roles r where r.membership_id=m.id order by r.role)=array['montor']::text[]) as exact`,
    [membershipId, fixture.tenantA.id, recipientId]);
    trace.activeMembershipVerified = active?.exact === true;
    expect(trace.activeMembershipVerified).toBe(true);

    stage = "ADMIN_RESET";
    const sender = await open("password-login", fixture.adminA.email);
    opened = true;
    await loginByUi(sender, fixture.adminA.email, fixture.adminA.password, fixture.tenantA.name, "/dashboard");
    await sender.page.goto(`/admin/users/${membershipId}`);
    const reset = sender.page.getByRole("button", { name: "Återställ inloggning", exact: true });
    await ready(reset);
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 65_000 - (performance.now() - firstRecoveryAck))));
    const resetStarted = performance.now();
    await reset.click();
    await expect(sender.page.getByText("Ändringen har bekräftats.", { exact: true })).toBeVisible();
    const [operation] = await adminQuery<{ exact: boolean }>(`select count(*)=1 and bool_and(outcome='succeeded') as exact
      from public.membership_admin_operations where tenant_id=$1 and membership_id=$2 and actor_user_id=$3 and action='reset'`,
    [fixture.tenantA.id, membershipId, fixture.adminA.id]);
    trace.adminResetRecorded = operation?.exact === true;
    expect(trace.adminResetRecorded).toBe(true);
    const sent = await boundRecipient(marker, recipientId);
    trace.recoverySentAtMs = sent.recoverySentAtMs;
    expect(!sent.hasPassword && sent.confirmed && Number.isSafeInteger(sent.recoverySentAtMs)
      && sent.recoverySentAtMs !== confirmed.recoverySentAtMs && sent.recoverySentAtMs! > confirmed.confirmedAtMs!).toBe(true);
    const captured = confirmationLink(await mail.take());
    trace.standardMailLink = true;
    await close(sender);

    stage = "LEGACY_CALLBACK";
    const recovery = await open("legacy-recovery", RECIPIENT);
    await signedOut(recovery.context, recovery.page);
    trace.recipientStartedSignedOut = true;
    await observeCompletion(recovery, trace);
    const redirect = await followProvider(captured, trace);
    trace.clickElapsedMs = Math.round(performance.now() - resetStarted);
    await recovery.page.goto(redirect);
    await expect.poll(() => {
      const current = new URL(recovery.page.url());
      return current.origin === APP && current.pathname === "/password/update" && !current.search && !current.hash;
    }).toBe(true);
    await expect.poll(() => trace.completePage?.access === true && trace.completePage.refresh && trace.completePage.recovery).toBe(true);
    trace.passwordPageClean = true;

    stage = "PASSWORD_SAVE";
    const save = recovery.page.getByRole("button", { name: "Update password", exact: true });
    await ready(save);
    await enter(recovery.page.getByLabel("New password", { exact: true }), password);
    await enter(recovery.page.getByLabel("Confirm password", { exact: true }), password);
    const savingAt = performance.now();
    await save.click();
    await expect(recovery.page.getByRole("status")).toHaveText(/^(Your password has been updated\. You can now continue to the app\.|Unable to update your password\. Request another reset link and try again\.)$/);
    trace.saveElapsedMs = Math.round(performance.now() - savingAt);
    trace.appSaveRejected = (await recovery.page.getByRole("status").textContent()) === "Unable to update your password. Request another reset link and try again.";
    const after = await boundRecipient(marker, recipientId);
    trace.passwordSaved = !trace.appSaveRejected && after.confirmed && after.hasPassword;
    expect(trace.passwordSaved).toBe(true);
    await close(recovery);

    stage = "FRESH_PASSWORD_LOGIN";
    const fresh = await open("password-login", RECIPIENT);
    await loginByUi(fresh, RECIPIENT, password, fixture.tenantA.name, "/my-day");
    trace.freshPasswordUiLogin = true;
    await close(fresh);
  } catch { trace.failedAt = stage; }
  finally {
    await witnessLegacyTrace(test, "CLEANUP_ENTERED");
    for (const own of contexts) { try { await close(own); } catch { contextFault = true; } }
    trace.browserClosed = opened && !contextFault && contexts.size === 0;
    if (issuer) {
      try { trace.issuerClosed = (await issuer.cleanup()).status === "VERIFIED_ABSENT"; } catch { /* No cleanup proof. */ }
    }
    if (setupAttempted) {
      let failed = false;
      try {
        const rows = await recipientRows(marker, recipientId);
        if (rows.length > 1 || (rows[0] && rows[0].owned !== true)) throw new Error("LEGACY_RECIPIENT_CLEANUP_CUSTODY");
        if (rows[0]) {
          recipientId = rows[0].id;
          if ((await service.auth.admin.deleteUser(recipientId)).error) throw new Error("LEGACY_RECIPIENT_DELETE");
        }
      } catch { failed = true; }
      try {
        const readback = await recipientRows(marker, recipientId);
        const [clean] = await adminQuery<{ absent: boolean }>(`select
          not exists(select 1 from public.tenant_memberships where id=$1 or user_id=$2::uuid or lower(invited_email)=$3)
          and not exists(select 1 from public.membership_admin_operations where membership_id=$1) as absent`,
        [membershipId, recipientId ?? null, RECIPIENT]);
        trace.recipientAbsent = setupAcknowledged && !failed && readback.length === 0 && clean?.absent === true;
      } catch { /* No cleanup proof. */ }
    }
    if (mail) { try { await mail.close(); trace.captureClosed = true; } catch { /* No capture proof. */ } }
    await witnessLegacyTrace(test, "TRACE_ATTACH_ENTERED");
    const raw = JSON.stringify(trace);
    if (Buffer.byteLength(raw) > 2048) throw new Error("LEGACY_CLOSED_TRACE_CAP");
    await info.attach("legacy-passwordless-recovery-closed.json", { body: Buffer.from(raw), contentType: "application/json" });
    await witnessLegacyTrace(test, "TRACE_ATTACH_RETURNED");
  }
  if (trace.failedAt || !trace.browserClosed || !trace.issuerClosed || !trace.recipientAbsent || !trace.captureClosed) {
    throw new Error(`LEGACY_NATIVE_PROOF_INCOMPLETE:${trace.failedAt ?? "CLEANUP"}`);
  }
});
