import type { Locator, Page } from "@playwright/test";
import { SCOPE_MANIFEST } from "../../../src/scope/manifest";
import { withBrowserFixture, type BrowserFixture as Fixture } from "../../support/dashboard-active-jobs-browser";
import { test as base, expect } from "./guarded-test";
import { armReadPlan, releaseRead } from "./read-plan";

// Credentials and ephemeral payload observations must not enter Playwright artifacts.
const test = base.extend({ trace: "off", video: "off", screenshot: "off" });
test.beforeEach(async ({ trace, video, screenshot }) => {
  if (trace !== "off" || video !== "off" || screenshot !== "off") {
    throw new Error("Dashboard privacy options must remain off");
  }
});

const enrolled = SCOPE_MANIFEST.modules.some(module =>
  module.id === "jobs" && module.status === "active" && module.widgets.includes("active-jobs"));
const activeJobs = (page: Page) => page.getByRole("region", { name: "Aktiva jobb", exact: true });
const pipeline = (page: Page) => page.getByRole("region", { name: "Offertpipeline", exact: true });

async function login(page: Page, fixture: Fixture, user = fixture.adminA) {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await submit.waitFor();
  await submit.evaluate(element => new Promise<void>(resolve => {
    const tick = () => Object.keys(element).some(key => key.startsWith("__react"))
      ? resolve() : requestAnimationFrame(tick);
    tick();
  }));
  await page.getByLabel("E-post").fill(user.email);
  await page.getByLabel("Lösenord").fill(user.password);
  await submit.click();
  await page.waitForURL(/\/dashboard$/, { waitUntil: "commit" });
}

async function assertReady(card: Locator) {
  await expect(card.getByRole("listitem")).toHaveCount(5);
  await expect(card.getByText("Visar de 5 senast uppdaterade")).toBeVisible();
  await expect(card.getByText("Syntetiskt jobb 6", { exact: true })).toHaveCount(0);
  for (const text of ["Planerad start och planerat slut saknas", "Planerad start saknas", "Planerat slut saknas"]) {
    await expect(card.getByText(text, { exact: true }).first()).toBeVisible();
  }
}

async function assertChecklist(page: Page) {
  await expect(page.getByRole("heading", { name: "Kom igång", exact: true })).toBeVisible();
  const steps = page.getByRole("list", { name: "Kom igång-steg", exact: true });
  await expect(steps).toBeVisible();
  await expect(steps.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Dölj tills vidare", exact: true })).toBeVisible();
}

type PausedDashboardResponse = {
  requestId: string;
  request: { url: string; method: string };
  responseStatusCode?: number;
  responseHeaders?: { name: string; value: string }[];
};

/** Inspect real bytes in RAM, then continue the original response unchanged. */
async function observeDeniedDashboard(page: Page, forbidden: readonly string[]) {
  const baseURL = test.info().project.use.baseURL;
  if (typeof baseURL !== "string") throw new Error("Dashboard observation origin unavailable");
  const target = new URL("/dashboard", baseURL);
  if (target.protocol !== "http:" || target.hostname !== "127.0.0.1" ||
      forbidden.length !== 12 || forbidden.some(value => typeof value !== "string" || !value)) {
    throw new Error("Dashboard observation input refused");
  }
  const session = await page.context().newCDPSession(page).catch(() => {
    throw new Error("Dashboard observation session unavailable");
  });
  const pending: Promise<void>[] = [];
  let failed = false;
  type FailureCategory = "RESPONSE_ADMISSION" | "REQUEST_OR_STATUS" | "CONTENT_TYPE" |
    "BODY_SHAPE" | "BODY_BOUNDS" | "DASHBOARD_MARKER" | "SURFACE_MARKER" |
    "EXCLUDED_DATA" | "INSPECTION_EXCEPTION" | "CONTINUE_RESPONSE" |
    "DISABLE_OBSERVATION" | "DETACH_SESSION" | "RESPONSE_LIMIT" | "HTML_MISSING" | "RSC_MISSING";
  const failures = new Set<FailureCategory>();
  const fail = (category: FailureCategory) => { failed = true; failures.add(category); };
  let closing = false;
  let closed = false;
  let html = 0;
  let rsc = 0;
  let totalBytes = 0;
  session.on("Fetch.requestPaused", (paused: PausedDashboardResponse) => {
    const inspect = !closing && pending.length < 8;
    if (!inspect) fail("RESPONSE_ADMISSION");
    const work = (async () => {
      let text = "";
      try {
        if (!inspect) return;
        const url = new URL(paused.request.url);
        if (url.origin !== target.origin || url.pathname !== "/dashboard" ||
            paused.request.method !== "GET" || paused.responseStatusCode !== 200) {
          fail("REQUEST_OR_STATUS");
          return;
        }
        const types = (paused.responseHeaders ?? []).filter(header => header.name.toLowerCase() === "content-type");
        const type = types.length === 1 ? types[0].value.split(";", 1)[0].trim().toLowerCase() : "";
        if (type !== "text/html" && type !== "text/x-component") {
          fail("CONTENT_TYPE");
          return;
        }
        const body = await session.send("Fetch.getResponseBody", { requestId: paused.requestId });
        if (typeof body.body !== "string" || typeof body.base64Encoded !== "boolean") {
          fail("BODY_SHAPE");
          return;
        }
        const bytes = Buffer.from(body.body, body.base64Encoded ? "base64" : "utf8");
        totalBytes += bytes.length;
        if (bytes.length === 0 || bytes.length > 1_048_576 || totalBytes > 4_194_304) {
          fail("BODY_BOUNDS");
          return;
        }
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (!text.includes("Dashboard")) {
          fail("DASHBOARD_MARKER");
          return;
        }
        if (!(type === "text/html" ? text.includes("Offertpipeline") : text.includes("sentCount"))) {
          fail("SURFACE_MARKER");
          return;
        }
        if (forbidden.some(value => text.includes(value))) {
          fail("EXCLUDED_DATA");
          return;
        }
        if (type === "text/html") html += 1;
        else rsc += 1;
      } catch {
        fail("INSPECTION_EXCEPTION");
      } finally {
        text = "";
        // Never fulfill/substitute the body, headers, cookies, status or request.
        try { await session.send("Fetch.continueResponse", { requestId: paused.requestId }); }
        catch { fail("CONTINUE_RESPONSE"); }
      }
    })();
    pending.push(work);
  });
  try {
    await session.send("Fetch.enable", { patterns: [{
      urlPattern: target.href + "*", requestStage: "Response",
    }] });
  } catch {
    await session.detach().catch(() => undefined);
    throw new Error("Dashboard observation setup refused");
  }
  return {
    close: async () => {
      if (closed) throw new Error("Dashboard observation already closed");
      closing = true;
      await Promise.all(pending);
      try { await session.send("Fetch.disable"); } catch { fail("DISABLE_OBSERVATION"); }
      await Promise.all(pending);
      try { await session.detach(); } catch { fail("DETACH_SESSION"); }
      closed = true;
      // Fixed nonsecret facts only. Raw bodies are never returned, attached or logged.
      if (pending.length > 8) failures.add("RESPONSE_LIMIT");
      if (html === 0) failures.add("HTML_MISSING");
      if (rsc === 0) failures.add("RSC_MISSING");
      return { valid: !failed && pending.length <= 8 && html > 0 && rsc > 0, htmlObserved: html > 0, rscObserved: rsc > 0,
        failureCategories: [...failures].sort() };
    },
  };
}

for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 800 }]) {
  test.describe(`Aktiva jobb at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    test.skip(!enrolled, "Slice A manifest activation is a separate shared integration step");

    test("distinguishes empty from top-five and keeps the existing dashboard", async ({ page }) => {
      await withBrowserFixture(async fixture => {
        try {
          await login(page, fixture);
          const card = activeJobs(page);
          await expect(card.getByText("Inga aktiva jobb")).toBeVisible();
          await expect(pipeline(page)).toBeVisible();
          const jobs = await fixture.seedJobs();
          await page.reload({ waitUntil: "commit" });
          await assertReady(card);
          const first = jobs.find(job => job.title === "Syntetiskt jobb 1");
          if (!first) throw new Error("Missing first owned synthetic job");
          await expect(card.getByRole("link", { name: first.title })).toHaveAttribute("href", "/jobs/" + first.id);
          await expect(card.getByRole("link", { name: "Visa jobb" })).toHaveAttribute("href", "/jobs");
          await expect(card.locator("time").first()).toHaveAttribute("datetime", /^2026-12-11T12:14:00/);
          await expect(pipeline(page)).toBeVisible();

          const origin = new URL(page.url()).origin;
          const allJobs = card.getByRole("link", { name: "Visa jobb", exact: true });
          await allJobs.focus();
          await expect(allJobs).toBeFocused();
          await allJobs.press("Enter");
          await expect(page).toHaveURL(new URL("/jobs", origin).href);
          await expect(page.getByRole("heading", { name: "Jobb/Order", exact: true })).toBeVisible();
          const table = page.getByRole("region", { name: "Jobbtabell", exact: true });
          await expect(table).toBeVisible();
          await expect(table.getByRole("link", { name: first.title, exact: true }))
            .toHaveAttribute("href", "/jobs/" + first.id);
          await expect(page.getByTestId("job-list-error")).toHaveCount(0);

          await page.goBack({ waitUntil: "commit" });
          await expect(page).toHaveURL(new URL("/dashboard", origin).href);
          await assertReady(card);
          const job = card.getByRole("link", { name: first.title, exact: true });
          await job.focus();
          await expect(job).toBeFocused();
          await job.press("Enter");
          await expect(page).toHaveURL(new URL("/jobs/" + first.id, origin).href);
          const workspace = page.getByTestId("job-workspace");
          await expect(workspace).toBeVisible();
          await expect(workspace.getByTestId("job-workspace-header")
            .getByRole("heading", { name: first.title, exact: true })).toBeVisible();
          const overview = workspace.getByRole("tabpanel", { name: "Översikt", exact: true });
          await expect(overview.getByTestId("job-detail")).toBeVisible();
          await expect(overview.getByTestId("job-standalone-origin")).toBeVisible();
          await expect(page.getByTestId("job-detail-failed")).toHaveCount(0);
          await expect(page.getByRole("region", { name: "Jobbtabell", exact: true })
            .getByRole("link", { name: first.title, exact: true })).toHaveAttribute("aria-current", "page");
          await expect(page.getByRole("region", { name: "Läser jobb…", exact: true })).toHaveCount(0);
          await expect(page.getByRole("region", { name: "Läser jobbtabell…", exact: true })).toHaveCount(0);
        } finally {
          // Finish this page's reads before the owned fixture starts deleting its rows.
          await page.close();
        }
      });
    });

    test("streams a local skeleton, shows a retry after the jobs read fails, and keeps pipeline available", async ({ page }) => {
      test.skip(process.env.DASHBOARD_PROXY_PORT === undefined, "Requires the admitted local dashboard read proxy");
      await withBrowserFixture(async fixture => {
        let revision: string | undefined;
        try {
          await fixture.seedJobs();
          revision = armReadPlan(fixture.adminA.id, { jobs: [{ outcome: "error", hold: true }, { outcome: "pass" }] });
          await login(page, fixture);
          const card = activeJobs(page);
          await expect(card).toHaveAttribute("aria-busy", "true");
          await expect(pipeline(page)).not.toHaveAttribute("aria-busy", "true");
          await expect(pipeline(page).getByText("Hämtad")).toBeVisible();
          await assertChecklist(page);
          releaseRead(revision);
          await expect(card.getByRole("alert")).toContainText("Kunde inte läsa aktiva jobb");
          await expect(card.getByText("Inga aktiva jobb")).toHaveCount(0);
          await assertChecklist(page);
          const retry = card.getByRole("button", { name: "Försök igen" });
          await retry.focus();
          await expect(retry).toBeFocused();
          await retry.press("Enter");
          await assertReady(card);
          await expect(pipeline(page)).toBeVisible();
          await assertChecklist(page);
        } finally {
          try {
            if (revision !== undefined) releaseRead(revision);
          } finally {
            await page.close();
          }
        }
      }, "ready-checklist");
    });

    test("withholds known nonempty jobs from a seller in DOM, HTML and RSC", async ({ page }) => {
      await withBrowserFixture(async fixture => {
        let observed: Awaited<ReturnType<typeof observeDeniedDashboard>> | undefined;
        try {
          const jobs = await fixture.seedJobs();
          expect(jobs.length, "Owned nonempty fixture must have six checked rows").toBe(6);
          const viewer = fixture.deniedViewer;
          if (!viewer) throw new Error("Dedicated denied viewer unavailable");
          await login(page, fixture, viewer);
          const forbidden = jobs.flatMap(job => [job.id, job.title]);
          observed = await observeDeniedDashboard(page, forbidden);
          await page.goto("/dashboard", { waitUntil: "load" });
          const origin = new URL(page.url()).origin;
          await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
          await expect(pipeline(page).getByText("Hämtad")).toBeVisible();
          await expect(activeJobs(page)).toHaveCount(0);
          const domClean = await page.locator("body").evaluate((body, excluded) =>
            !excluded.some(value => body.textContent?.includes(value)), forbidden);
          expect(domClean, "Excluded jobs must not appear in delivered DOM").toBe(true);

          const quotes = pipeline(page).getByRole("link", { name: "Visa offerter", exact: true });
          await quotes.focus();
          await expect(quotes).toBeFocused();
          await quotes.press("Enter");
          await expect(page).toHaveURL(new URL("/quotes", origin).href);
          if (viewport.width < 768) {
            const menu = page.getByRole("button", { name: "Öppna meny", exact: true });
            await expect.poll(() => menu.evaluate(element =>
              Object.keys(element).some(key => key.startsWith("__react")))).toBe(true);
            await menu.focus();
            await menu.press("Enter");
          }
          const overview = page.getByRole("navigation", { name: "Huvudnavigation", exact: true })
            .getByRole("link", { name: "Översikt", exact: true });
          await expect.poll(() => overview.evaluate(element =>
            Object.keys(element).some(key => key.startsWith("__react")))).toBe(true);
          await overview.focus();
          await expect(overview).toBeFocused();
          await overview.press("Enter");
          await expect(page).toHaveURL(new URL("/dashboard", origin).href);
          await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
          await expect(pipeline(page).getByText("Hämtad")).toBeVisible();
          await expect(activeJobs(page)).toHaveCount(0);
          const laterDomClean = await page.locator("body").evaluate((body, excluded) =>
            !excluded.some(value => body.textContent?.includes(value)), forbidden);
          expect(laterDomClean, "Excluded jobs must remain absent after returning").toBe(true);
          const observation = observed;
          observed = undefined;
          const facts = await observation.close();
          expect(facts.htmlObserved, "Actual same-origin dashboard HTML must be observed").toBe(true);
          expect(facts.rscObserved, "Actual same-origin dashboard RSC must be observed").toBe(true);
          expect(facts.valid, "Dashboard delivery observation must be complete and clean: " + facts.failureCategories.join(",")).toBe(true);
        } finally {
          try { if (observed) await observed.close(); }
          finally { await page.close(); }
        }
      }, "denied-seller");
    });

    test("revoked sole membership replaces the allowed card after a fresh document", async ({ page }) => {
      await withBrowserFixture(async fixture => {
        try {
          const jobs = await fixture.seedJobs();
          await login(page, fixture);
          const card = activeJobs(page);
          await assertReady(card);
          await expect(pipeline(page).getByText("Hämtad")).toBeVisible();
          const first = jobs.find(job => job.title === "Syntetiskt jobb 1");
          if (!first) throw new Error("Missing owned revocation job");
          await expect(card.getByRole("link", { name: first.title, exact: true }))
            .toHaveAttribute("href", "/jobs/" + first.id);
          const origin = new URL(page.url()).origin;
          const revoke = fixture.revokeOwnAdminMembership;
          if (!revoke) throw new Error("Owned membership revocation unavailable");
          await revoke();

          // A real full document reruns the protected layout without changing Auth cookies.
          const response = await page.reload({ waitUntil: "load" });
          if (!response) throw new Error("Fresh denial document unavailable");
          const request = response.request();
          expect(request.isNavigationRequest() && request.resourceType() === "document" && request.method() === "GET",
            "Revocation requires a real document GET").toBe(true);
          expect(response.status() === 200, "Fresh denial document must complete successfully").toBe(true);
          expect(await response.finished() === null, "Fresh denial body must settle").toBe(true);
          const contentType = await response.headerValue("content-type");
          expect(contentType?.split(";", 1)[0].trim().toLowerCase() === "text/html",
            "Fresh denial must be an HTML document").toBe(true);
          await expect(page).toHaveURL(new URL("/dashboard", origin).href);
          await expect(page.getByRole("heading", { name: "Ingen åtkomst", exact: true })).toBeVisible();
          const denialMessage = "Ditt konto har ingen aktiv behörighet till ett företag. Kontakta din administratör.";
          const denialAlert = page.getByRole("alert")
            .filter({ has: page.getByRole("heading", { name: "Ingen åtkomst", exact: true }) })
            .filter({ has: page.getByText(denialMessage, { exact: true }) });
          await expect(denialAlert).toHaveCount(1);
          await expect(denialAlert).toContainText(denialMessage);
          await expect(activeJobs(page)).toHaveCount(0);
          await expect(pipeline(page)).toHaveCount(0);
          await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toHaveCount(0);
          await expect(page.getByRole("navigation", { name: "Huvudnavigation", exact: true })).toHaveCount(0);
          const excluded = jobs.flatMap(job => [job.id, job.title]);
          const clean = await page.locator("body").evaluate((body, values) =>
            !values.some(value => body.textContent?.includes(value)), excluded);
          expect(clean, "Previously allowed jobs must not remain in the current denial DOM").toBe(true);
        } finally {
          await page.close();
        }
      }, "revocable-admin");
    });
  });
}
