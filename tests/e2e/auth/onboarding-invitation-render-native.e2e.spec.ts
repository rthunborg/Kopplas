import { observeRenderBootstrap } from "./onboarding-render-bootstrap-observer.mjs";
import type { Browser, BrowserContext } from "@playwright/test";
import { expect, test, type Page } from "./native-recipient-network-fixture";
import { loadOnboardingBuildPolicy, onboardingAppRequestAllowed } from "./onboarding-build-policy.mjs";
import { qualifyOnboardingDefaultDenial } from "./onboarding-root-denial.mjs";
import { createOnboardingProgramPoint } from "./onboarding-native-cases.mjs";
import { armOwnedOnboardingPage, ownsOnboardingRootRequest } from "./native-recipient-auth-page-guard.mjs";
const APP = "https://127.0.0.1:58343";
const AUTH = "http://127.0.0.1:54321";
const CALLBACK = `${APP}/auth/invite/confirm`;
const authCookie = /^sb-.*-auth-token(?:\.\d+)?$/;
test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  permissions: [], acceptDownloads: false, ignoreHTTPSErrors: false });
const proved = async (value: string) => { await test.step(`ERA_INVITATION_RENDER_PROVED:${value}`, async () => {}); };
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
    return { context, page, bindFirstAdminBootstrapTerminalCohort: installed.bindFirstAdminBootstrapTerminalCohort, firstAdminRecoveryPredicate() { try { return installed.firstAdminRecoveryPredicate(); } catch { return {method:"UNAVAILABLE",reason:"UNAVAILABLE"}; } }, recoveryGuardDecision() { try { return installed.recoveryGuardDecision(); } catch { return "UNAVAILABLE"; } }, async allowOwnedRecovery(href: string) {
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

async function initialSignedOut(context: BrowserContext, page: Page) {
  expect((await context.cookies()).length).toBe(0);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Logga in", exact: true })).toBeVisible();
  expect((await context.cookies()).some(cookie => authCookie.test(cookie.name))).toBe(false);
}

test("INVITATION_SIGNED_OUT_RENDER_ONLY", async ({ browser }, info) => {
  await qualifyOnboardingDefaultDenial(browser);
  let own: OwnedContext | undefined;
  let primaryFailure: unknown;
  let cleanupFailure: unknown;
  let stopBootstrapObservation: (() => void) | undefined;
  const closePoint = createOnboardingProgramPoint(info);
  try {
    // This is a fixed guard identity, not an account lookup or account creation.
    own = await guardedContext(browser, "app", "era-seven-day-capture-20261204@example.test");
    stopBootstrapObservation = observeRenderBootstrap(own.page, info, own.bindFirstAdminBootstrapTerminalCohort);
    await initialSignedOut(own.context, own.page);
    await proved("SIGNED_OUT");
    const synthetic = new URL("/invite/accept", APP);
    synthetic.searchParams.set("membershipId", "11111111-2222-4333-8444-555555555555");
    synthetic.searchParams.set("attempt", "A".repeat(43));
    synthetic.searchParams.set("purpose", "membership-invitation-v1");
    synthetic.searchParams.set("deadline", new Date(Date.now() + 168 * 60 * 60 * 1000).toISOString());
    const response = await own.page.goto(synthetic.href);
    expect(response?.status()).toBe(200);
    const landing = new URL(own.page.url());
    expect(landing.origin === APP && landing.pathname === "/invite/accept").toBe(true);
    await proved("SYNTHETIC_LANDING");
    const signIn = own.page.getByRole("button", { name: "Logga in med lösenord", exact: true });
    await signIn.waitFor({ state: "visible" });
    await proved("BUTTON_VISIBLE");
    const restart = own.page.getByRole("button", { name: "Börja om med en annan e-postadress", exact: true });
    await restart.waitFor({ state: "visible" });
    expect(await restart.getAttribute("type")).toBe("button");
    await proved("RESTART_BUTTON_VISIBLE");
    const email = own.page.getByLabel("E-post", { exact: true });
    await email.waitFor({ state: "visible" });
    const previousInput = await email.elementHandle();
    if (!previousInput) throw new Error("RENDER_INPUT_NOT_BOUND");
    const previousDocument = await previousInput.evaluateHandle(element => element.ownerDocument);
    const previousFrame = own.page.mainFrame();
    await proved("INPUT_BOUND");
    await restart.click();
    await proved("RESTART_CLICK_RETURNED");
    expect(await previousDocument.evaluate(doc => doc === document)).toBe(true);
    expect(own.page.mainFrame() === previousFrame && new URL(own.page.url()).origin === APP
      && new URL(own.page.url()).pathname === "/invite/accept").toBe(true);
    await proved("FRAME_UNCHANGED");
    await expect.poll(() => previousInput.evaluate(element => !element.isConnected)).toBe(true);
    await proved("INPUT_REMOUNTED");
    await email.waitFor({ state: "visible" });
    expect(await email.inputValue()).toBe("");
    expect(await previousDocument.evaluate(doc => doc === document)).toBe(true);
    expect(own.page.mainFrame() === previousFrame && new URL(own.page.url()).origin === APP
      && new URL(own.page.url()).pathname === "/invite/accept").toBe(true);
    await proved("FRESH_INPUT_EMPTY");
  } catch (error) { primaryFailure = error; }
  finally {
    try { stopBootstrapObservation?.(); } catch { /* Optional evidence cannot replace native failure or prevent close. */ }
    if (own) {
      try { await own.close(closePoint); await proved("OWNED_CONTEXT_CLOSED"); }
      catch (error) { cleanupFailure = error; }
    }
  }
  if (primaryFailure !== undefined) throw primaryFailure;
  if (cleanupFailure !== undefined) throw cleanupFailure;
});
