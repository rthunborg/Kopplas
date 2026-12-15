/**
 * Story 2.1 — E2E acceptance (browser journeys), GREEN as of the Playwright runner
 * (TEA testarch-framework). Closes foundation gaps G-2 (UI active-tenant-context
 * display) and G-3 (anonymous route redirect).
 *
 * Seeded by `tests/e2e/global-setup.ts`: adminA has an active `tenant_admin` membership
 * in tenantA; orphanUser has none. The app runs against the local Supabase stack
 * (`playwright.config.ts` webServer).
 *
 * COVERAGE (test-design-epic-2-foundation-consolidated.md):
 *   AC3 → anonymous → protected route redirects to /login (G-3, P1)
 *   AC1 → tenant_admin signs in → lands in the (app) shell
 *   AC1 → top bar shows the resolved tenant/company context + current user (G-2, P1)
 *   AC2 → authenticated user WITHOUT active membership → user-safe no-access, zero tenant data
 *   round-trip → sign out → /login, and a protected route redirects again (AC1 + AC3)
 */
import { test, expect } from "../dashboard/guarded-test";
import type { Page, Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

// Credential values must not become trace/video/screenshot artifacts.
test.use({ trace: "off", video: "off", screenshot: "off" });

interface FixtureCreds {
  readonly tenantA: { readonly name: string };
  readonly adminA: { readonly email: string; readonly password: string };
  readonly orphanUser: { readonly email: string; readonly password: string };
}

const fixture: FixtureCreds = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"),
    "utf8",
  ),
);

/**
 * Wait until a control is React-HYDRATED before interacting. The login form + sign-out
 * are client islands; clicking before hydration triggers the browser's NATIVE submit
 * (a GET that puts credentials in the URL) or a no-op, racing the JS handler. React
 * attaches `__reactFiber$`/`__reactProps$` keys to a DOM node once it has hydrated —
 * poll for that as a deterministic readiness signal (more reliable than networkidle,
 * which Next dev's HMR socket never reaches).
 */
async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () =>
          Object.keys(el).some((k) => k.startsWith("__react"));
        const tick = () => (ready() ? resolve() : requestAnimationFrame(tick));
        tick();
      }),
  );
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit); // the whole form hydrates with its submit control
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(password);
  await submit.click();
}

// Strict login behavior from the retired visual feedback job. Typing alone
// must leave the anonymous context free of session cookies on both viewports.
for (const viewport of [{ width: 1280, height: 720 }, { width: 360, height: 640 }]) {
  test(`Typing credentials without submitting leaves login anonymous at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const response = await page.goto("/login");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Logga in", exact: true })).toBeVisible();
    // DOM input alone can succeed on unhydrated HTML. Wait for React's actual
    // client attachment before checking controlled inputs and keyboard order.
    await expect.poll(() => page.locator("form").evaluate(form => Object.keys(form).some(key => key.startsWith("__reactFiber$")))).toBe(true);
    const email = page.getByLabel("E-post", { exact: true });
    const password = page.getByLabel("Lösenord", { exact: true });
    await email.focus();
    await page.keyboard.type("entry-feedback@example.invalid");
    await expect(email).toHaveValue("entry-feedback@example.invalid");
    await page.keyboard.press("Tab");
    await expect(password).toBeFocused();
    await page.keyboard.type("synthetic-feedback-only");
    await expect(password).toHaveValue("synthetic-feedback-only");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Logga in", exact: true })).toBeFocused();
    await email.clear();
    await password.clear();
    expect(errors).toEqual([]);
    expect(await page.context().cookies()).toEqual([]);
  });
}

test.describe("Login + tenant-context display (Story 2.1 E2E — G-2/G-3)", () => {
  test("AC3: an anonymous visitor to a protected (app) route is redirected to /login", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test("AC1: a tenant_admin can sign in with email + password and lands in the (app) shell", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("AC1/G-2: after sign-in, the top bar displays the resolved active tenant/company context and current user", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId("tenant-context")).toContainText(
      fixture.tenantA.name,
    );
    await expect(page.getByTestId("current-user")).toContainText(
      fixture.adminA.email,
    );
  });

  test("AC2: an authenticated user WITHOUT active membership sees a user-safe no-access state and ZERO tenant data", async ({
    page,
  }) => {
    await signIn(page, fixture.orphanUser.email, fixture.orphanUser.password);
    // Authenticated-but-no-membership renders NoTenantAccess (role="alert") INSTEAD of
    // the shell — a generic denial that never reveals whether a tenant/user exists.
    // Scope to user-facing application content: after a client navigation, Next injects
    // `#__next-route-announcer__` (also role="alert") beside the application root and
    // gives it the route title, so denial text alone is no longer unique.
    await expect(
      page.locator("main").getByRole("alert").filter({ hasText: "Ingen åtkomst" }),
    ).toBeVisible();
    // ZERO tenant data: the shell's tenant-context anchor must not be present at all.
    await expect(page.getByTestId("tenant-context")).toHaveCount(0);
  });

  test("login/logout loop: signing out returns to /login and a protected route again redirects (AC1 + AC3 round-trip)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await expect(page).toHaveURL(/\/dashboard/);

    const signOut = page.getByRole("button", { name: "Logga ut" });
    await waitForHydrated(signOut); // client island — wait before clicking
    await signOut.click();
    await expect(page).toHaveURL(/\/login(\?|$)/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });
});

/**
 * Story 35.2 actual login caller and foundation coverage.
 * Existing five Story 2.1 cases above remain active and unchanged.
 *
 * E35-2-T-AC1/2/4/5: bounded rendered login foundation/focus/reflow evidence.
 * E35-2-T-AC3/6/7: real credential rejection -> explicit keyboard retry ->
 * cookie-bound server landing. State aliases: E35-2-T-validation/denied/
 * error-retry/loaded/confirmed (and corresponding E35-2-STATE-* IDs).
 * Deterministic loading/submitting/connection-required/unknown and router order
 * belong to the actual-handler unit seam, not simulated browser Auth responses.
 * Existing role/orphan/logout cases supply inherited authority coverage; this
 * does not create another role matrix or a dialog/file flow.
 */
test.describe("Story 35.2 — real login and accessible foundations", () => {
  test.describe("Native credential privacy before JavaScript hydration", () => {
    test.use({ javaScriptEnabled: false });

    test("[P1] E35-2-T-AC3/7: native submission uses POST without credentials in the URL", async ({ page }) => {
      const nativeEmail = "native-form@example.invalid";
      const nativePassword = "synthetic-native-form-password-35-2";
      await page.goto("/login");
      await page.getByLabel("E-post", { exact: true }).fill(nativeEmail);
      await page.getByLabel("Lösenord", { exact: true }).fill(nativePassword);
      const requestPromise = page.waitForRequest(request =>
        request.isNavigationRequest() && new URL(request.url()).pathname === "/login");
      await page.getByRole("button", { name: "Logga in", exact: true }).click();
      const request = await requestPromise;
      expect(request.method()).toBe("POST");
      // Verify the credentials actually participated in native form submission,
      // without printing the synthetic body or retaining a trace/screenshot.
      const body = new URLSearchParams(request.postData() ?? "");
      expect(body.get("email") === nativeEmail).toBe(true);
      expect(body.get("password") === nativePassword).toBe(true);
      for (const url of [request.url(), page.url()]) {
        expect(url.includes(nativeEmail) || url.includes(encodeURIComponent(nativeEmail))).toBe(false);
        expect(url.includes(nativePassword) || url.includes(encodeURIComponent(nativePassword))).toBe(false);
        expect(new URL(url).search).toBe("");
      }
      await expect(page.getByTestId("tenant-context")).toHaveCount(0);
      // No JavaScript means no SDK Auth call or supported login completion.
      // This case proves native method/privacy only, not successful sign-in.
    });
  });

  const viewports = [
    { width: 360, height: 640 },
    { width: 1440, height: 900 },
  ] as const;

  for (const viewport of viewports) {
    test(`[P0] E35-2-T-AC7; [P1] E35-2-T-AC3/4/6: invalid then corrected keyboard sign-in confirms current tenant/user at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      const main = page.getByRole("main");
      const email = main.getByLabel("E-post", { exact: true });
      const password = main.getByLabel("Lösenord", { exact: true });
      const submit = main.getByRole("button", { name: "Logga in", exact: true });
      await waitForHydrated(submit);

      // Source-associated labels are exercised via keyboard, not only locator fills.
      await email.focus();
      await expect(email).toBeFocused();
      await email.fill(fixture.adminA.email);
      await page.keyboard.press("Tab");
      await expect(password).toBeFocused();
      const invalidPassword = `${fixture.adminA.password}-invalid-35-2`;
      await password.fill(invalidPassword);
      await page.keyboard.press("Tab");
      await expect(submit).toBeFocused();
      await page.keyboard.press("Enter");

      // E35-2-STATE-validation/denied/error-retry: this is a real Auth failure,
      // not a mocked token response and not evidence of authenticated membership.
      const error = main.getByRole("alert");
      await expect(error).toHaveText("Fel e-post eller lösenord. Försök igen.");
      await expect(error).toBeFocused();
      await expect(email).toHaveAttribute("aria-describedby", "login-error");
      await expect(password).toHaveAttribute("aria-describedby", "login-error");
      await expect(page).toHaveURL(/\/login(\?|$)/);
      await expect(email).toHaveValue(fixture.adminA.email);
      expect(await password.inputValue() === invalidPassword, "Rejected input remains in memory").toBe(true);
      await expect(submit).toBeEnabled();
      await expect(page.getByTestId("tenant-context")).toHaveCount(0);
      await expect(page.getByTestId("current-user")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Huvudnavigation" })).toHaveCount(0);

      // adminA is the active tenant_admin fixture with the approved office landing.
      // Assert that exact contract through the real cookie-bound server flow;
      // root/protected layout still decide access, not this browser expectation.
      const expectedLanding = "/dashboard";
      await password.focus();
      await password.fill(fixture.adminA.password);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL((url) => url.pathname === expectedLanding);
      await expect(page.getByTestId("tenant-context")).toContainText(fixture.tenantA.name);
      await expect(page.getByTestId("current-user")).toContainText(fixture.adminA.email);

      // E35-2-STATE-loaded/confirmed: reloading rechecks server authority with
      // the actual persisted cookie; UI text or an SDK response alone is insufficient.
      await page.reload();
      await expect(page).toHaveURL((url) => url.pathname === expectedLanding);
      await expect(page.getByTestId("tenant-context")).toContainText(fixture.tenantA.name);
      await expect(page.getByTestId("current-user")).toContainText(fixture.adminA.email);
    });

    test(`[P1] E35-2-T-loading/submitting/confirmed; E35-2-T-AC2/3/6: delayed real Auth rejects duplicate form submissions at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      const main = page.getByRole("main");
      const submit = main.getByRole("button", { name: "Logga in", exact: true });
      await waitForHydrated(submit);
      await main.getByLabel("E-post").fill(fixture.adminA.email);
      await main.getByLabel("Lösenord").fill(fixture.adminA.password);
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      let dispatched = 0;
      await page.route("**/auth/v1/token?grant_type=password", async route => {
        dispatched++;
        await held;
        await route.continue();
      });
      try {
        await submit.click();
        const pending = main.getByRole("button", { name: "Loggar in…", exact: true });
        await expect(pending).toBeDisabled();
        await main.getByLabel("Lösenord").press("Enter");
        // Also exercise actual submit events that bypass the disabled button,
        // including two gestures in one browser turn before a React render.
        await main.locator("form").evaluate((form: HTMLFormElement) => {
          form.requestSubmit();
          form.requestSubmit();
        });
        await expect.poll(() => dispatched).toBe(1);
        await expect(page).toHaveURL(/\/login(\?|$)/);
        await expect(page.getByTestId("tenant-context")).toHaveCount(0);
      } finally {
        release();
      }
      await expect(page).toHaveURL(/\/dashboard/);
      expect(dispatched, "Only one real Auth request was dispatched").toBe(1);
      await expect(page.getByTestId("current-user")).toContainText(fixture.adminA.email);
    });

    test(`[P1] E35-2-T-connection-required/error-retry/unknown; E35-2-T-AC3/6: actual SDK transport failure retains input until explicit retry at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      const main = page.getByRole("main");
      const submit = main.getByRole("button", { name: "Logga in", exact: true });
      await waitForHydrated(submit);
      const email = main.getByLabel("E-post");
      const password = main.getByLabel("Lösenord");
      await email.fill(fixture.adminA.email);
      await password.fill(fixture.adminA.password);
      let dispatched = 0;
      await page.route("**/auth/v1/token?grant_type=password", async route => {
        dispatched++;
        await route.abort("connectionfailed");
      });
      await submit.click();
      const error = main.getByRole("alert");
      await expect(error).toHaveText("Inloggningen kunde inte bekräftas. Kontrollera inloggningen innan du försöker igen.");
      await expect(error).toBeFocused();
      await expect(error).toBeInViewport();
      await expect(submit).toBeDisabled();
      await expect(email).toHaveValue(fixture.adminA.email);
      expect(await password.inputValue() === fixture.adminA.password, "Unsent values remain only in memory").toBe(true);
      expect(dispatched, "No automatic credential replay").toBe(1);
      await expect(page).toHaveURL(/\/login(\?|$)/);
      await expect(page.getByTestId("tenant-context")).toHaveCount(0);
      await main.locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit());
      expect(dispatched, "Unconfirmed outcome cannot be blindly resubmitted").toBe(1);
      // Aborting a request proves failure feedback, not whether a provider issued
      // a session after response loss. Cookie-bound reload is covered separately.
      await page.unroute("**/auth/v1/token?grant_type=password");
      await main.getByRole("link", { name: "Kontrollera inloggningen" }).click();
      await expect(page).toHaveURL(/\/login(\?|$)/);
      await waitForHydrated(page.getByRole("button", { name: "Logga in", exact: true }));
      await page.getByLabel("E-post").fill(fixture.adminA.email);
      await page.getByLabel("Lösenord").fill(fixture.adminA.password);
      await page.getByLabel("Lösenord").press("Enter");
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.getByTestId("current-user")).toContainText(fixture.adminA.email);
    });
  }
});
