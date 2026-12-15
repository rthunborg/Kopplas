/** Story 11.2 browser ATDD against the real server-derived navigation and local role fixture. */
import { expect, test } from "../dashboard/guarded-test";
import type { Locator, Page, Request, Route, TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

type RoleFixture = {
  readonly email: string;
  readonly password: string;
};
type Fixture = {
  readonly tenantA: { readonly id: string; readonly name: string };
  readonly roleAware: {
    readonly saljare: RoleFixture;
    readonly montor: RoleFixture;
  };
};

const fixture: Fixture = JSON.parse(
  readFileSync(path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"), "utf8"),
);

const SALJARE_GRANTED_NAV = ["/dashboard", "/customers", "/quotes"];

// Login credentials must never enter a trace, video or automatic failure image.
test.use({ trace: "off", video: "off", screenshot: "off" });

async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const ready = () => Object.keys(element).some((key) => key.startsWith("__react"));
        const tick = () => (ready() ? resolve() : requestAnimationFrame(tick));
        tick();
      }),
  );
}

async function logIn(
  page: Page,
  credentials: RoleFixture,
  expectedLanding: "/dashboard" | "/my-day",
): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit);
  await page.getByLabel("E-post").fill(credentials.email);
  await page.getByLabel("Lösenord").fill(credentials.password);
  await submit.click();
  // Login writes the cookie in the client-side callback before routing. Wait for
  // the server-confirmed landing before a test performs a direct navigation, or
  // that navigation can race the cookie write and be redirected back to /login.
  await expect(page).toHaveURL((url) => url.pathname === expectedLanding);
}

test.describe("Story 11.2 rollstyrda Phase A-ytor", () => {
  test("[P0] Säljare receives only matrix-granted server navigation and lands on dashboard", async ({ page }) => {
    await logIn(page, fixture.roleAware.saljare, "/dashboard");

    await expect(page).toHaveURL(/\/dashboard$/);
    const nav = page.getByRole("navigation", { name: "Huvudnavigation" }).first();
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(SALJARE_GRANTED_NAV.length);
    await expect(
      nav.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    ).resolves.toEqual(SALJARE_GRANTED_NAV);
  });

  test("[P0] Montör direct navigation to active but ungranted settings has one generic denial and no data", async ({ page }) => {
    await logIn(page, fixture.roleAware.montor, "/my-day");
    await expect(page).toHaveURL((url) => url.pathname === "/my-day");
    await page.goto("/settings");

    const denial = page.getByRole("heading", { name: "Ingen åtkomst" });
    await expect(denial).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Ingen åtkomst" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Huvudnavigation" }).first();
    await expect(nav.getByRole("link", { name: "Inställningar" })).toHaveCount(0);
    const main = page.getByRole("main");
    await expect(main.getByRole("table")).toHaveCount(0);
    await expect(main.getByRole("textbox")).toHaveCount(0);
  });

  test("[P0] Montör lands on Min dag with monetary values withheld", async ({ page }) => {
    await logIn(page, fixture.roleAware.montor, "/my-day");

    await expect(page).toHaveURL((url) => url.pathname === "/my-day");
    const main = page.getByRole("main");
    await expect(main).toBeVisible();
    await expect(main.getByText(/SEK|kr/)).toHaveCount(0);
    await expect(main.getByText(/omsättning|marginal|intäkt/i)).toHaveCount(0);
  });

  test("[P1] Säljare can open its matrix-granted customers route without receiving cost or margin", async ({ page }) => {
    await logIn(page, fixture.roleAware.saljare, "/dashboard");
    await page.goto("/customers");

    await expect(page).toHaveURL(/\/customers$/);
    const main = page.getByRole("main");
    await expect(main).toBeVisible();
    await expect(main.getByText(/självkostnad|täckningsbidrag|marginal/i)).toHaveCount(0);
  });

  test("[P0] Säljare is never offered calculation-origin quote creation", async ({ page }) => {
    await logIn(page, fixture.roleAware.saljare, "/dashboard");
    await page.goto("/quotes");

    await expect(page).toHaveURL(/\/quotes$/);
    await expect(page.getByTestId("new-quote-button")).toHaveCount(0);
    // The existing quote detail keeps the approved customer-visible successor flow;
    // this only removes the forbidden calculation-route affordance.
    await expect(page.getByRole("link", { name: /kalkyler/i })).toHaveCount(0);
  });
});

/**
 * Story 35.5 acceptance journeys use the real server-derived role projection.
 * The original five Story 11.2 authority assertions above remain unchanged.
 * Execution against the configured local production server is required for coverage.
 * playwright-utils two-gate mandate is inactive: configured true, package absent.
 * Keep the existing guarded test import and local factories; add no harness/dependency.
 */
const MONTOR_GRANTED_NAV = ["/dashboard", "/jobs", "/scheduling", "/my-day", "/time-reports"];
const SHELL_VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "phone", size: { width: 360, height: 640 } },
] as const;

async function assertNavOrder(nav: Locator, expected: readonly string[], current: string): Promise<void> {
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(expected.length);
  await expect(nav.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href"))))
    .resolves.toEqual(expected);
  const currentPage = nav.locator('a[aria-current="page"]');
  await expect(currentPage).toHaveCount(1);
  await expect(currentPage).toHaveAttribute("href", current);
  // Exact complete href equality also denies extra pending/unbuilt destinations.
  expect(await nav.getByRole("link").evaluateAll(links => links.every(link =>
    link.tagName === "A" && Boolean(link.getAttribute("href")) && link.getAttribute("role") !== "button",
  ))).toBe(true);
}

async function assertShellIdentity(page: Page, email: string): Promise<void> {
  await expect(page.getByTestId("tenant-context")).toBeVisible();
  await expect(page.getByTestId("tenant-context")).toHaveText(fixture.tenantA.name);
  // The phone shell must retain the real server-resolved identity as text.
  await expect(page.getByTestId("current-user")).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText(email);
}

async function assertPhoneControl(control: Locator): Promise<void> {
  await expect(control).toBeVisible();
}

test.describe("Story 35.5 authorized responsive shell", () => {
  for (const viewport of SHELL_VIEWPORTS) {
    for (const role of ["saljare", "montor"] as const) {
      test(`[P1] E35-5-T-AC1 E35-5-T-AC3 E35-5-T-AC6 E35-5-T-AC7 E35-5-T-loaded ${role} ${viewport.name} retains supplied order, identity and real utility destinations`, async ({ page }) => {
        await page.setViewportSize(viewport.size);
        const credentials = fixture.roleAware[role];
        const landing = role === "montor" ? "/my-day" : "/dashboard";
        const expected = role === "montor" ? MONTOR_GRANTED_NAV : SALJARE_GRANTED_NAV;
        await logIn(page, credentials, landing);
        await assertShellIdentity(page, credentials.email);

        // Existing consumers, ordinary supplied destinations; no invented shell API.
        const bell = page.getByRole("button", { name: /^Notiser(?:,|$)/ });
        await waitForHydrated(bell);
        await bell.click();
        const notifications = page.getByRole("dialog", { name: "Notiser", exact: true });
        await expect(notifications).toBeVisible();
        await expect(notifications.getByRole("link", { name: "Visa alla" })).toHaveAttribute("href", "/notifications");
        if (viewport.name === "phone") {
          // The always-present destination and any actual delivered item links
          // must be touch targets; do not manufacture notifications for this check.
          await assertPhoneControl(notifications.getByRole("link", { name: "Visa alla", exact: true }));
          for (const itemLink of await notifications.getByRole("list").getByRole("link").all()) {
            await itemLink.scrollIntoViewIfNeeded();
            await assertPhoneControl(itemLink);
          }
        }
        await notifications.getByRole("link", { name: "Visa alla" }).click();
        await expect(page).toHaveURL(url => url.pathname === "/notifications");
        await expect(page.getByRole("main").getByRole("heading", { name: "Notiser", exact: true })).toBeVisible();

        await page.getByRole("button", { name: "Profil", exact: true }).click();
        const preferences = page.getByRole("link", { name: "Notisinställningar", exact: true });
        await expect(preferences).toHaveAttribute("href", "/settings/notifications");
        const calendar = page.getByRole("link", { name: "Min kalender", exact: true });
        if (role === "montor") await expect(calendar).toHaveAttribute("href", "/settings/calendar");
        else await expect(calendar).toHaveCount(0);
        await preferences.click();
        await expect(page).toHaveURL(url => url.pathname === "/settings/notifications");
        await expect(page.getByRole("heading", { name: "Notisinställningar", exact: true })).toBeVisible();

        await page.goto(landing);
        await assertShellIdentity(page, credentials.email);
        await expect(page.getByRole("main")).toBeVisible();
        if (viewport.name === "phone") {
          const trigger = page.getByRole("button", { name: "Öppna meny", exact: true });
          await waitForHydrated(trigger);
          await trigger.click();
          const drawer = page.getByRole("dialog", { name: "Huvudmeny", exact: true });
          await expect(drawer).toHaveAttribute("aria-modal", "true");
          await assertNavOrder(drawer.getByRole("navigation", { name: "Huvudnavigation" }), expected, landing);
          // A real ordinary anchor performs navigation; no router/history shim.
          await drawer.getByRole("link", { name: role === "montor" ? "Dashboard" : "Kunder", exact: true }).click();
          await expect(drawer).toHaveCount(0);
        } else {
          await assertNavOrder(page.getByRole("navigation", { name: "Huvudnavigation" }), expected, landing);
          await page.getByRole("navigation", { name: "Huvudnavigation" })
            .getByRole("link", { name: role === "montor" ? "Dashboard" : "Kunder", exact: true }).click();
        }
        const destination = role === "montor" ? "/dashboard" : "/customers";
        await expect(page).toHaveURL(url => url.pathname === destination);
        await assertShellIdentity(page, credentials.email);
        await expect(page.getByRole("main")).toBeVisible();
        // Return to the same menu and verify the new current-page projection.
        if (viewport.name === "phone") {
          await page.getByRole("button", { name: "Öppna meny", exact: true }).click();
          await assertNavOrder(page.getByRole("dialog", { name: "Huvudmeny" }).getByRole("navigation", { name: "Huvudnavigation" }), expected, destination);
        } else await assertNavOrder(page.getByRole("navigation", { name: "Huvudnavigation" }), expected, destination);
      });
    }
  }

  test("[P0] E35-5-T-AC3 E35-5-T-AC6 E35-5-T-AC7 E35-5-T-revoked rendered Säljare link cannot override current isolated Montör authority", async ({ page, context }) => {
    // Load the local-only factory for this test; never mutate the run-wide fixture.
    const { createRoleAwarePhaseAFixture, cleanupRoleAwarePhaseAFixture } = await import("../../factories/tenants/core");
    const { adminQuery } = await import("../../factories/admin-sql");
    const isolated = await createRoleAwarePhaseAFixture();
    let deniedPage: Page | undefined;
    let fresh: Page | undefined;
    try {
      const user = isolated.users.saljare;
      await page.setViewportSize({ width: 1280, height: 800 });
      await logIn(page, user, "/dashboard");
      await expect(page.getByTestId("tenant-context")).toHaveText(isolated.base.tenantA.name);
      await expect(page.getByTestId("current-user")).toHaveText(user.email);
      const staleLink = page.getByRole("navigation", { name: "Huvudnavigation" }).getByRole("link", { name: "Kunder", exact: true });
      await expect(staleLink).toHaveAttribute("href", "/customers");
      const staleHref = await staleLink.getAttribute("href");
      expect(staleHref).toBe("/customers");
      // Exact existing setRoles fixture semantics (time-reports-atdd.ts:98–102),
      // without importing its unrelated application-command dependency graph.
      // The original call's supplemental default is [], so its insert loop is empty.
      const tenantId = isolated.base.tenantA.id, userId = user.id, primary = "montor", status = "active";
      await adminQuery("update public.tenant_memberships set role=$3,status=$4 where tenant_id=$1 and user_id=$2", [tenantId, userId, primary, status]);
      await adminQuery("delete from public.membership_roles where tenant_id=$1 and membership_id in(select id from public.tenant_memberships where tenant_id=$1 and user_id=$2)", [tenantId, userId]);
      await expect(staleLink).toHaveAttribute("href", staleHref!);
      // Request the exact rendered stale destination as a fresh real document in
      // the same cookie context. This tests current server authority independently
      // of native popup delivery and does not certify same-tab prefetched navigation.
      deniedPage = await context.newPage();
      const deniedResponse = await deniedPage.goto(staleHref!, { waitUntil: "domcontentloaded" });
      expect(deniedResponse?.request().isNavigationRequest()).toBe(true);
      expect(deniedResponse?.request().resourceType()).toBe("document");
      await expect(deniedPage).toHaveURL(url => url.pathname === "/customers");
      await expect(deniedPage.getByRole("heading", { name: "Ingen åtkomst", exact: true })).toBeVisible();
      await expect(deniedPage.getByRole("alert").filter({ hasText: "Ingen åtkomst" })).toHaveCount(1);
      await expect(deniedPage.getByRole("main").getByRole("table")).toHaveCount(0);
      await expect(deniedPage.getByRole("main").getByRole("textbox")).toHaveCount(0);
      await expect(deniedPage.getByRole("navigation", { name: "Huvudnavigation" }).getByRole("link", { name: "Kunder", exact: true })).toHaveCount(0);

      // Fresh server projection independently keeps identity but removes old grants.
      fresh = await context.newPage();
      await fresh.goto("/my-day", { waitUntil: "domcontentloaded" });
      await expect(fresh).toHaveURL(url => url.pathname === "/my-day");
      await expect(fresh.getByTestId("tenant-context")).toHaveText(isolated.base.tenantA.name);
      await expect(fresh.getByTestId("current-user")).toHaveText(user.email);
      await assertNavOrder(fresh.getByRole("navigation", { name: "Huvudnavigation" }), MONTOR_GRANTED_NAV, "/my-day");
      await expect(fresh.getByRole("main").getByText(/självkostnad|täckningsbidrag|marginal/i)).toHaveCount(0);
    } finally {
      await deniedPage?.close();
      await fresh?.close();
      await cleanupRoleAwarePhaseAFixture(isolated);
    }
  });

  for (const viewport of SHELL_VIEWPORTS) {
    test(`[P1] E35-5-T-AC3 E35-5-T-AC4 E35-5-T-AC6 E35-5-T-error-retry ${viewport.name} actual sign-out rejection retains server identity and same-command real retry logs out`, async ({ page, context }, testInfo) => {
      await page.setViewportSize(viewport.size);
      // Observe only URL/status of the actual configured browser Auth request.
      // The dashboard runner builds against a local proxy rather than its upstream;
      // both login and sign-out use the existing createSupabaseBrowserClient factory.
      const passwordLogin = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "POST" && url.pathname === "/auth/v1/token"
          && url.searchParams.get("grant_type") === "password";
      });
      await logIn(page, fixture.roleAware.saljare, "/dashboard");
      await assertShellIdentity(page, fixture.roleAware.saljare.email);
      const originalUrl = page.url();
      const signedIn = await passwordLogin;
      expect(signedIn.status()).toBe(200);
      const auth = new URL(signedIn.url());
      expect(["127.0.0.1", "localhost", "[::1]"]).toContain(auth.hostname);
      expect(["http:", "https:"]).toContain(auth.protocol);
      const isLogoutUrl = (url: URL) => url.origin === auth.origin && url.pathname === "/auth/v1/logout";
      const isLogoutRequest = (request: Request) => request.method() === "POST" && isLogoutUrl(new URL(request.url()));
      const matched: { method: string; origin: string; pathname: string; query: string }[] = [];
      const failBeforeDispatch = async (route: Route) => {
        const request = route.request();
        if (!isLogoutRequest(request)) { await route.continue(); return; }
        const url = new URL(request.url());
        matched.push({ method: request.method(), origin: url.origin, pathname: url.pathname, query: url.search });
        // Definite controlled rejection BEFORE any forwarding; not provider rejection,
        // response loss, a cleared session, or synthetic success. Never 401/403/404.
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "unexpected_failure", msg: "Controlled local ATDD rejection" }) });
      };
      // playwright-utils inactive (package absent): network-first native interception.
      await page.route(isLogoutUrl, failBeforeDispatch);
      let confirmation: Page | undefined;
      try {
        const signOut = page.getByRole("button", { name: "Logga ut", exact: true });
        await waitForHydrated(signOut);
        const failure = page.waitForResponse(response => isLogoutRequest(response.request()));
        await signOut.click();
        const rejected = await failure;
        expect(rejected.status()).toBe(500); // Playwright HTTP Response, not APIResponse/toBeOK.
        expect(rejected.headers()["content-type"]).toContain("application/json");
        expect(isLogoutRequest(rejected.request())).toBe(true);
        expect(matched.length).toBeGreaterThan(0);
        const error = page.getByRole("alert").filter({ hasText: "Utloggningen misslyckades. Försök igen." });
        await expect(error).toHaveText("Utloggningen misslyckades. Försök igen.");
        await expect(error).toBeVisible();
        await error.scrollIntoViewIfNeeded();
        await expect(error).toBeInViewport();
        await expect(page).toHaveURL(originalUrl);
        await assertShellIdentity(page, fixture.roleAware.saljare.email);
        await expect(signOut).toBeEnabled();
        await signOut.scrollIntoViewIfNeeded();
        await expect(signOut).toBeInViewport();
        if (viewport.name === "phone") await assertPhoneControl(signOut);

        // A new real document in the SAME cookie context independently resolves
        // server authority while the failed page stays mounted and visibly failed.
        confirmation = await context.newPage();
        await confirmation.setViewportSize({ width: 1280, height: 800 });
        const confirmed = await confirmation.goto("/dashboard", { waitUntil: "domcontentloaded" });
        expect(confirmed?.status()).toBe(200);
        await expect(confirmation).toHaveURL(url => url.pathname === "/dashboard");
        await assertShellIdentity(confirmation, fixture.roleAware.saljare.email);
        await expect(error).toBeVisible();
        await expect(page).toHaveURL(originalUrl);
        await expect(signOut).toBeEnabled();

        await page.unroute(isLogoutUrl, failBeforeDispatch);
        const realRetry = page.waitForResponse(response => isLogoutRequest(response.request()));
        await signOut.click(); // Explicit SAME command retries against real local Auth.
        const accepted = await realRetry;
        expect(accepted.status()).toBeGreaterThanOrEqual(200);
        expect(accepted.status()).toBeLessThan(300);
        await expect(page).toHaveURL(url => url.pathname === "/login");
        await confirmation.goto("/dashboard", { waitUntil: "domcontentloaded" });
        await expect(confirmation).toHaveURL(url => url.pathname === "/login");
        await expect(confirmation.getByTestId("tenant-context")).toHaveCount(0);
        const retryUrl = new URL(accepted.url());
        // Preserve actual query verbatim without inventing an expected scope query.
        // No headers, request bodies, cookies or credentials are captured.
        await testInfo.attach("local-auth-outcome", { contentType: "application/json", body: JSON.stringify({ controlledFailure: { requests: matched, status: rejected.status() }, realRetry: { method: accepted.request().method(), origin: retryUrl.origin, pathname: retryUrl.pathname, query: retryUrl.search, status: accepted.status() } }) });
      } finally {
        await page.unroute(isLogoutUrl, failBeforeDispatch);
        await confirmation?.close();
      }
      // No response.finished()/RSC EOF, fabricated logout success or client-only
      // session inference. Matcher/installed SDK/runtime remain UNVERIFIED until run.
    });
  }
});

type OwnedShellFixture = Awaited<ReturnType<typeof import("../../factories/tenants/core").createRoleAwarePhaseAFixture>>;
type CaptureViewport = { readonly width: number; readonly height: number };
type ConnectedCaptureRoute = "scheduling" | "my-day" | "preferences";
type ConnectedCaptureStep = "entry" | "response" | "identity" | "heading" | "empty-defaults" | "alert" | "capture";
type OwnedCaptureStage = "fixture" | "context" | "login" | "loaded" | "profile" | "representatives"
  | "bell-empty" | "bell-seed" | "bell-populated" | "bell-error" | "logout-rejection" | "logout-session"
  | "logout-retry" | "login-blank" | "revocation" | "denied" | "reduced-nav" | "context-close"
  | "auth-delete" | "fixture-cleanup" | "publish" | "profile-admission" | "profile-cleanup"
  | `connected-${ConnectedCaptureRoute}-${ConnectedCaptureStep}`;
type OwnedCaptureErrorClass = "none" | "assertion" | "timeout" | "type" | "range" | "error" | "other" | "unknown" | "gate";
type OwnedCaptureScope = {
  fixture: OwnedShellFixture;
  context: import("@playwright/test").BrowserContext;
  page: Page;
  origin: string;
  stage: (stage: OwnedCaptureStage) => void;
  admitOwnAdminProfile: () => Promise<void>;
  checkContext: (page: Page) => Promise<void>;
};

async function assertOwnedShellIdentity(page: Page, owned: OwnedShellFixture, email: string): Promise<void> {
  await expect(page.getByTestId("tenant-context")).toBeVisible();
  await expect(page.getByTestId("tenant-context")).toHaveText(owned.base.tenantA.name);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText(email);
}

/** Classify only fixed structural tags, without reading messages, causes or matcher values. */
function ownedCaptureErrorClass(failure: unknown): OwnedCaptureErrorClass {
  try {
    if ((typeof failure !== "object" || failure === null) && typeof failure !== "function") return "unknown";
    if (Object.getOwnPropertyDescriptor(failure, "matcherResult")) return "assertion";
    const ownName = Object.getOwnPropertyDescriptor(failure, "name");
    const prototype = Object.getPrototypeOf(failure);
    const inheritedName = prototype ? Object.getOwnPropertyDescriptor(prototype, "name") : undefined;
    const name = ownName && Object.hasOwn(ownName, "value") ? ownName.value
      : inheritedName && Object.hasOwn(inheritedName, "value") ? inheritedName.value : undefined;
    if (name === "TimeoutError") return "timeout";
    if (name === "TypeError") return "type";
    if (name === "RangeError") return "range";
    if (name === "Error") return "error";
    return typeof name === "string" ? "other" : "unknown";
  } catch { return "unknown"; }
}

async function withOwnedShell(
  browser: import("@playwright/test").Browser,
  testInfo: TestInfo,
  viewport: CaptureViewport,
  run: (scope: OwnedCaptureScope) => Promise<void>,
): Promise<void> {
  let core: typeof import("../../factories/tenants/core") | undefined;
  let owned: OwnedShellFixture | undefined;
  let context: import("@playwright/test").BrowserContext | undefined;
  let ownedIds: string[] = [];
  let ownedProfileId: string | undefined;
  let ownProfileCleanupPassed = true;
  let stage: OwnedCaptureStage = "fixture";
  let failed: OwnedCaptureStage | undefined;
  let errorClass: OwnedCaptureErrorClass = "none";
  let authDeleted = false, cleanupCompleted = false;
  const cleanupDeadline = Date.now() + testInfo.timeout - 5_000;
  try {
    core = await import("../../factories/tenants/core");
    owned = await core.createRoleAwarePhaseAFixture();
    // Exactly base adminA/adminB/orphan plus the seven returned extras; never globals.
    ownedIds = [...new Set([owned.base.adminA.id, owned.base.adminB.id, owned.base.orphanUser.id,
      ...owned.extraUsers.map(user => user.id)])];
    if (ownedIds.length !== 10) throw new Error("Owned fixture identity count");
    stage = "context";
    const app = new URL(testInfo.project.use.baseURL ?? "");
    if (!(["127.0.0.1", "localhost", "[::1]"].includes(app.hostname)
      && ["http:", "https:"].includes(app.protocol))) throw new Error("Local capture origin required");
    context = await browser.newContext({ baseURL: app.origin, viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const ownedFixture = owned;
    await run({ fixture: owned, context, page, origin: app.origin, stage: next => { stage = next; }, admitOwnAdminProfile: async () => {
      stage = "profile-admission";
      if (ownedProfileId) throw new Error("Only one owned profile is admitted");
      const { adminQuery } = await import("../../factories/admin-sql");
      const tenantId = ownedFixture.base.tenantA.id, user = ownedFixture.base.adminA;
      // Exact existing bookings-atdd.ts:194–198 seedProfile query pattern.
      const [membership] = await adminQuery<{ id: string }>(
        "select id from public.tenant_memberships where tenant_id=$1 and user_id=$2", [tenantId, user.id]);
      if (!membership) throw new Error("Owned membership required");
      const id = crypto.randomUUID();
      ownedProfileId = id; // Register before dispatch, including an uncertain insert failure.
      ownProfileCleanupPassed = false;
      await adminQuery("insert into public.person_profiles(id,tenant_id,membership_id) values($1,$2,$3)", [id, tenantId, membership.id]);
    }, checkContext: async target => {
      if (target.context() !== context || new URL(target.url()).origin !== app.origin)
        throw new Error("Owned shell context required");
    } });
  } catch (failure) {
    // No original error/cause, expected email, generated suffix, API body or header
    // may escape. Only fixed stage/class tags are reported.
    failed = stage;
    errorClass = ownedCaptureErrorClass(failure);
  } finally {
    if (context) {
      try { await context.close(); } catch (failure) {
        if (!failed) { failed = "context-close"; errorClass = ownedCaptureErrorClass(failure); }
      }
    }
    if (owned && core) {
      if (ownedProfileId) {
        try {
          // Membership FK is RESTRICT: remove only this registered own profile
          // after context closure and BEFORE attempting all ten strict Auth deletes.
          // Exact existing my-day.e2e.spec.ts:780 tenant+profile cleanup pattern.
          const { adminQuery } = await import("../../factories/admin-sql");
          await adminQuery("delete from public.person_profiles where tenant_id=$1 and id=$2", [owned.base.tenantA.id, ownedProfileId]);
          ownProfileCleanupPassed = true;
        } catch (failure) {
          if (!failed) { failed = "profile-cleanup"; errorClass = ownedCaptureErrorClass(failure); }
        }
      }
      // Existing strict helper checks returned/thrown Auth errors, in redacted mode.
      // Attempt ALL unique owned IDs and inspect every result before completion.
      const deleted = await Promise.allSettled(ownedIds.map(id => core!.deleteAuthUser(id, "redacted")));
      authDeleted = ownedIds.length === 10 && deleted.every(result => result.status === "fulfilled");
      if (!authDeleted && !failed) { failed = "auth-delete"; errorClass = "gate"; }
      try {
        // Paired best-effort tenant cleanup is additional cleanup, never proof of
        // the strict Auth deletion above or a stronger tenant-deletion guarantee.
        await core.cleanupRoleAwarePhaseAFixture(owned);
        cleanupCompleted = true;
      } catch (failure) {
        if (!failed) { failed = "fixture-cleanup"; errorClass = ownedCaptureErrorClass(failure); }
      }
    }
  }
  if (!ownProfileCleanupPassed) failed ??= "profile-cleanup";
  if (!authDeleted) failed ??= "auth-delete";
  if (!cleanupCompleted) failed ??= "fixture-cleanup";
  if (testInfo.errors.length > 0 || Date.now() >= cleanupDeadline) failed ??= "publish";
  if (failed) {
    if (errorClass === "none") errorClass = "gate";
    throw new Error(`Owned shell validation failed [stage=${failed};error-class=${errorClass};auth-delete=${authDeleted ? "passed" : "failed"};cleanup=${cleanupCompleted ? "completed" : "incomplete"}]`);
  }
}

test.describe("Story 35.5 owned sessions with strict Auth deletion", () => {
  test.describe.configure({ retries: 0 });
  // Inherit the existing file-level OFF privacy options. Re-declaring these
  // worker-scoped options inside a describe is rejected during collection.

  for (const viewport of SHELL_VIEWPORTS) {
    test(`[P1] E35-5-CAP-owned-shell ${viewport.name} real loaded/profile/drawer identity`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, fixture: owned } = scope;
        scope.stage("login");
        await logIn(page, owned.base.adminA, "/dashboard");
        await assertOwnedShellIdentity(page, owned, owned.base.adminA.email);
        scope.stage("loaded");
        await expect(page.locator("#main-content").getByRole("heading", { name: "Dashboard", exact: true, level: 1 })).toBeVisible();
        await expect(page.getByText("Inga offerthändelser under perioden", { exact: true })).toBeVisible();
        await scope.checkContext(page);
        if (viewport.name === "phone") {
          const trigger = page.getByRole("button", { name: "Öppna meny", exact: true });
          await waitForHydrated(trigger);
          await trigger.click();
          const drawer = page.getByRole("dialog", { name: "Huvudmeny", exact: true });
          await expect(drawer).toHaveAttribute("aria-modal", "true");
          await expect(drawer.getByRole("link", { name: "Dokument", exact: true })).toHaveAttribute("href", "/files");
          await expect(drawer.getByRole("button", { name: "Stäng meny", exact: true })).toBeFocused();
          await scope.checkContext(page);
          await drawer.getByRole("button", { name: "Stäng meny", exact: true }).click();
          await expect(trigger).toBeFocused();
        }
        scope.stage("profile");
        const profile = page.getByRole("button", { name: "Profil", exact: true });
        await waitForHydrated(profile);
        await profile.click();
        await expect(profile).toHaveAttribute("aria-expanded", "true");
        await expect(page.getByRole("link", { name: "Notisinställningar", exact: true })).toHaveAttribute("href", "/settings/notifications");
        await expect(page.getByRole("link", { name: "Min kalender", exact: true })).toHaveAttribute("href", "/settings/calendar");
        await scope.checkContext(page);
      });
    });

    test(`[P1] E35-5-CAP-owned-record-context ${viewport.name} actual empty customers/files/jobs`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, fixture: owned } = scope;
        scope.stage("login");
        await logIn(page, owned.base.adminA, "/dashboard");
        scope.stage("representatives");
        for (const destination of [
          { href: "/customers", heading: "Kunder", marker: "customers-empty", state: "customers-real-empty" },
          { href: "/files", heading: "Dokument", marker: "file-index-empty", state: "files-real-empty" },
          { href: "/jobs", heading: "Jobb/Order", marker: "job-list-empty", state: "jobs-real-empty" },
        ]) {
          await page.goto(destination.href, { waitUntil: "domcontentloaded" });
          await expect(page).toHaveURL(url => url.pathname === destination.href);
          await assertOwnedShellIdentity(page, owned, owned.base.adminA.email);
          await expect(page.locator("#main-content").getByRole("heading", { name: destination.heading, exact: true, level: 1 })).toBeVisible();
          await expect(page.getByTestId(destination.marker)).toBeVisible();
          await scope.checkContext(page);
        }
      });
    });

    test(`[P1] E35-5-CAP-owned-connected-context ${viewport.name} actual scheduling/my-day/preferences`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, fixture: owned } = scope;
        scope.stage("login");
        await logIn(page, owned.base.adminA, "/dashboard");
        scope.stage("representatives");
        for (const destination of [
          { code: "scheduling", href: "/scheduling", heading: "Planering", empty: "Inga bokningar matchar perioden och filtren.", state: "scheduling-real-empty" },
          { code: "my-day", href: "/my-day", heading: "Min dag", empty: "inga bokningar ännu", state: "my-day-real-empty" },
          { code: "preferences", href: "/settings/notifications", heading: "Notisinställningar", empty: null, state: "notification-preferences-real-defaults" },
        ] as const) {
          // read_my_day requires a linked active own profile even for an empty day.
          // Admit only this existing owned admin, with no additional Auth identity.
          if (destination.code === "my-day") await scope.admitOwnAdminProfile();
          scope.stage(`connected-${destination.code}-entry`);
          const preferencesRead = destination.href === "/settings/notifications" ? page.waitForResponse(response =>
            response.request().method() === "GET" && new URL(response.url()).origin === scope.origin
            && new URL(response.url()).pathname === "/api/notifications/preferences") : undefined;
          await page.goto(destination.href, { waitUntil: "domcontentloaded" });
          if (preferencesRead) {
            scope.stage(`connected-${destination.code}-response`);
            expect((await preferencesRead).status()).toBe(200);
          }
          await expect(page).toHaveURL(url => url.pathname === destination.href);
          scope.stage(`connected-${destination.code}-identity`);
          await assertOwnedShellIdentity(page, owned, owned.base.adminA.email);
          const main = page.locator("#main-content");
          scope.stage(`connected-${destination.code}-heading`);
          await expect(main.getByRole("heading", { name: destination.heading, exact: true, level: 1 })).toBeVisible();
          scope.stage(`connected-${destination.code}-empty-defaults`);
          if (destination.empty) await expect(main.getByText(destination.empty, { exact: true })).toBeVisible();
          else await expect(main.getByRole("group", { name: "Notiskategorier", exact: true })).toBeVisible();
          scope.stage(`connected-${destination.code}-alert`);
          await expect(main.getByRole("alert")).toHaveCount(0);
          scope.stage(`connected-${destination.code}-capture`);
          await scope.checkContext(page);
        }
      });
    });

    test(`[P1] E35-5-CAP-owned-bell ${viewport.name} actual empty/populated and controlled local failure`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, fixture: owned } = scope;
        const isRead = (request: Request) => request.method() === "GET"
          && new URL(request.url()).origin === scope.origin && new URL(request.url()).pathname === "/api/notifications";
        scope.stage("login");
        const initialRead = page.waitForResponse(response => isRead(response.request()));
        await logIn(page, owned.base.adminA, "/dashboard");
        expect((await initialRead).status()).toBe(200);
        await assertOwnedShellIdentity(page, owned, owned.base.adminA.email);
        const bell = page.getByRole("button", { name: /^Notiser(?:,|$)/ });
        scope.stage("bell-empty");
        await waitForHydrated(bell);
        await bell.click();
        const panel = page.getByRole("dialog", { name: "Notiser", exact: true });
        await expect(panel.getByText("Inga olästa notiser", { exact: true })).toBeVisible();
        await expect(panel.getByRole("list").getByRole("link")).toHaveCount(0);
        await expect(panel.getByRole("alert")).toHaveCount(0);
        await scope.checkContext(page);
        await bell.click();
        scope.stage("bell-seed");
        const { admin } = await import("../../factories/tenants/core");
        const { adminInsertCustomer } = await import("../../factories/tenants/crm");
        const { adminInsertQuote } = await import("../../factories/tenants/quotes");
        const customerId = await adminInsertCustomer({ tenant_id: owned.base.tenantA.id, customer_type: "company", display_name: "Syntetisk bildgranskningskund" });
        const quoteId = await adminInsertQuote({ tenant_id: owned.base.tenantA.id, customer_id: customerId });
        const title = "Syntetisk offertuppföljning för bildgranskning";
        // Approved global-setup.ts:996–1010 personal-row columns/category/current
        // UTC date meaning, now bound to a real owned quote instead of a dangling ID.
        const { error } = await admin().from("notifications").insert({
          tenant_id: owned.base.tenantA.id, recipient_user_id: owned.base.adminA.id,
          category: "quote.follow_up_due", title, body: "Syntetisk uppföljning för dagens bildgranskning.",
          route: `/quotes/${quoteId}`, logical_subject_id: quoteId, logical_period: new Date().toISOString().slice(0, 10),
        });
        if (error) throw new Error("Owned notification seed refused");
        scope.stage("bell-populated");
        const populatedRead = page.waitForResponse(response => isRead(response.request()));
        await page.reload({ waitUntil: "domcontentloaded" });
        expect((await populatedRead).status()).toBe(200);
        await waitForHydrated(bell);
        await bell.click();
        await expect(panel.getByRole("link", { name: title, exact: true })).toHaveAttribute("href", `/quotes/${quoteId}`);
        await expect(panel.getByRole("list").getByRole("link")).toHaveCount(1);
        await expect(panel.getByRole("alert")).toHaveCount(0);
        await scope.checkContext(page);
        scope.stage("bell-error");
        const isReadUrl = (url: URL) => url.origin === scope.origin && url.pathname === "/api/notifications";
        const rejectRead = async (route: Route) => {
          if (!isRead(route.request())) { await route.continue(); return; }
          await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Controlled owned local read failure" }) });
        };
        await page.route(isReadUrl, rejectRead);
        const rejectedRead = page.waitForResponse(response => isRead(response.request()));
        await page.reload({ waitUntil: "domcontentloaded" });
        expect((await rejectedRead).status()).toBe(500);
        await waitForHydrated(bell);
        await bell.click();
        await expect(panel.getByRole("alert")).toHaveText("Notiser kunde inte hämtas. Försök igen.");
        await scope.checkContext(page);
        await page.unroute(isReadUrl, rejectRead);
      });
    });

    test(`[P1] E35-5-CAP-owned-signout ${viewport.name} actual failure/session proof/real retry/blank login`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, context, fixture: owned } = scope;
        const user = owned.users.saljare;
        scope.stage("login");
        const signedIn = page.waitForResponse(response => response.request().method() === "POST"
          && new URL(response.url()).pathname === "/auth/v1/token"
          && new URL(response.url()).searchParams.get("grant_type") === "password");
        await logIn(page, user, "/dashboard");
        await assertOwnedShellIdentity(page, owned, user.email);
        const loginResponse = await signedIn;
        expect(loginResponse.status()).toBe(200);
        const auth = new URL(loginResponse.url());
        expect(["127.0.0.1", "localhost", "[::1]"]).toContain(auth.hostname);
        expect(["http:", "https:"]).toContain(auth.protocol);
        const originalUrl = page.url();
        const isLogoutUrl = (url: URL) => url.origin === auth.origin && url.pathname === "/auth/v1/logout";
        const isLogout = (request: Request) => request.method() === "POST" && isLogoutUrl(new URL(request.url()));
        const reject = async (route: Route) => {
          if (!isLogout(route.request())) { await route.continue(); return; }
          await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "unexpected_failure", msg: "Controlled owned local rejection" }) });
        };
        scope.stage("logout-rejection");
        await page.route(isLogoutUrl, reject);
        const command = page.getByRole("button", { name: "Logga ut", exact: true });
        await waitForHydrated(command);
        const rejection = page.waitForResponse(response => isLogout(response.request()));
        await command.click();
        const rejected = await rejection;
        expect(rejected.status()).toBe(500);
        const alert = page.getByRole("alert").filter({ hasText: "Utloggningen misslyckades. Försök igen." });
        await expect(alert).toHaveText("Utloggningen misslyckades. Försök igen.");
        await expect(alert).toBeVisible();
        await expect(page).toHaveURL(originalUrl);
        await assertOwnedShellIdentity(page, owned, user.email);
        await expect(command).toBeEnabled();
        scope.stage("logout-session");
        const confirmation = await context.newPage();
        const confirmed = await confirmation.goto("/dashboard", { waitUntil: "domcontentloaded" });
        expect(confirmed?.status()).toBe(200);
        await expect(confirmation).toHaveURL(url => url.pathname === "/dashboard");
        await assertOwnedShellIdentity(confirmation, owned, user.email);
        await expect(alert).toBeVisible();
        await expect(command).toBeEnabled();
        await scope.checkContext(page);
        scope.stage("logout-retry");
        await page.unroute(isLogoutUrl, reject);
        const retry = page.waitForResponse(response => isLogout(response.request()));
        await command.click();
        const accepted = await retry;
        expect(accepted.status()).toBeGreaterThanOrEqual(200);
        expect(accepted.status()).toBeLessThan(300);
        expect(new URL(accepted.url()).search).toBe(new URL(rejected.url()).search);
        await expect(page).toHaveURL(url => url.pathname === "/login");
        await confirmation.goto("/dashboard", { waitUntil: "domcontentloaded" });
        await expect(confirmation).toHaveURL(url => url.pathname === "/login");
        scope.stage("login-blank");
        await expect(page.getByTestId("tenant-context")).toHaveCount(0);
        await expect(page.getByLabel("E-post")).toHaveValue("");
        await expect(page.getByLabel("Lösenord")).toHaveValue("");
        await expect(page.getByRole("button", { name: "Logga in", exact: true })).toBeVisible();
        const loginViewport = viewport.name === "desktop" ? { width: 1440, height: 900 } : viewport.size;
        await page.setViewportSize(loginViewport);
        await scope.checkContext(page);
      });
    });

    test(`[P0] E35-5-CAP-owned-revoked ${viewport.name} actual revoked denial and current reduced navigation`, async ({ browser }, testInfo) => {
      await withOwnedShell(browser, testInfo, viewport.size, async scope => {
        const { page, context, fixture: owned } = scope;
        const user = owned.users.saljare;
        scope.stage("login");
        await logIn(page, user, "/dashboard");
        await assertOwnedShellIdentity(page, owned, user.email);
        let sourceNavigation = page.getByRole("navigation", { name: "Huvudnavigation", exact: true });
        if (viewport.name === "phone") {
          const trigger = page.getByRole("button", { name: "Öppna meny", exact: true });
          await waitForHydrated(trigger);
          await trigger.click();
          sourceNavigation = page.getByRole("dialog", { name: "Huvudmeny", exact: true }).getByRole("navigation", { name: "Huvudnavigation", exact: true });
        }
        const staleLink = sourceNavigation.getByRole("link", { name: "Kunder", exact: true });
        await expect(staleLink).toHaveAttribute("href", "/customers");
        const staleHref = await staleLink.getAttribute("href");
        expect(staleHref).toBe("/customers");
        scope.stage("revocation");
        const { adminQuery } = await import("../../factories/admin-sql");
        // Exact already-approved setRoles statements/inputs; no new query semantics.
        const tenantId = owned.base.tenantA.id, userId = user.id, primary = "montor", status = "active";
        await adminQuery("update public.tenant_memberships set role=$3,status=$4 where tenant_id=$1 and user_id=$2", [tenantId, userId, primary, status]);
        await adminQuery("delete from public.membership_roles where tenant_id=$1 and membership_id in(select id from public.tenant_memberships where tenant_id=$1 and user_id=$2)", [tenantId, userId]);
        await expect(staleLink).toHaveAttribute("href", staleHref!);
        scope.stage("denied");
        const denied = await context.newPage();
        const response = await denied.goto(staleHref!, { waitUntil: "domcontentloaded" });
        expect(response?.request().isNavigationRequest()).toBe(true);
        expect(response?.request().resourceType()).toBe("document");
        await expect(denied).toHaveURL(url => url.pathname === "/customers");
        await assertOwnedShellIdentity(denied, owned, user.email);
        await expect(denied.getByRole("heading", { name: "Ingen åtkomst", exact: true })).toBeVisible();
        await expect(denied.getByRole("alert").filter({ hasText: "Ingen åtkomst" })).toHaveCount(1);
        await expect(denied.locator("#main-content").getByRole("table")).toHaveCount(0);
        await expect(denied.locator("#main-content").getByRole("textbox")).toHaveCount(0);
        await expect(denied.getByRole("navigation", { name: "Huvudnavigation" }).getByRole("link", { name: "Kunder", exact: true })).toHaveCount(0);
        await scope.checkContext(denied);
        scope.stage("reduced-nav");
        const fresh = await context.newPage();
        await fresh.goto("/my-day", { waitUntil: "domcontentloaded" });
        await expect(fresh).toHaveURL(url => url.pathname === "/my-day");
        await assertOwnedShellIdentity(fresh, owned, user.email);
        await expect(fresh.locator("#main-content").getByText(/självkostnad|täckningsbidrag|marginal/i)).toHaveCount(0);
        if (viewport.name === "phone") {
          const trigger = fresh.getByRole("button", { name: "Öppna meny", exact: true });
          await waitForHydrated(trigger);
          await trigger.click();
          await assertNavOrder(fresh.getByRole("dialog", { name: "Huvudmeny", exact: true }).getByRole("navigation", { name: "Huvudnavigation" }), MONTOR_GRANTED_NAV, "/my-day");
        } else await assertNavOrder(fresh.getByRole("navigation", { name: "Huvudnavigation" }), MONTOR_GRANTED_NAV, "/my-day");
        await scope.checkContext(fresh);
      });
    });
  }
});
