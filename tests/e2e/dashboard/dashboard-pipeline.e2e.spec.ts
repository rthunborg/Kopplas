/**
 * Story 19.1 production-server acceptance with local RLS fixtures and subject-bound read proxy.
 * Vanilla Playwright: configured utilities are absent (two-gate mandate).
 * Binding copy comes from the approved story; semantic names are provisional
 * accessible contracts, not an observed browser snapshot. No API route mocks.
 * The dedicated setup seeds isolated scenarios and filesystem-armed proxy plans.
 * Browser time is bounded against the real server completion instant; deterministic
 * period/completion-clock coverage is in unit tests. No production fault switch.
 */
import { test, expect } from "./guarded-test";
import type { Locator, Page, Request, TestInfo } from "@playwright/test";
import { armReadPlan, releaseRead } from "./read-plan";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { adminQuery } from "../../factories/admin-sql";
import { aggregateQuotePipeline, resolvePipelinePeriod, type PipelineEventRow } from "../../../src/server/read-models/quote-pipeline-aggregate";
import { formatOreAsKronor } from "../../../src/lib/money";

// Only the genuine RSC transport case suppresses capture; other cases retain lane/CLI options.
const lateResultTest = test.extend({ trace: "off", video: "off", screenshot: "off" });


/** Preserve full-page context and attach an explicitly whole-viewport original. */
async function attachDashboardView(page: Page, testInfo: TestInfo, name: string, wholeViewportOnly = false) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Dashboard capture requires an explicit viewport");
  if (wholeViewportOnly) {
    await testInfo.attach(name, { body: await page.screenshot({ fullPage: false }), contentType: "image/png" });
    return;
  }
  const context = await page.screenshot({ fullPage: true });
  await testInfo.attach(name, { body: context, contentType: "image/png" });
  // Reuse the original when its actual PNG dimensions already equal the viewport.
  const whole = context.readUInt32BE(16) === viewport.width && context.readUInt32BE(20) === viewport.height
    ? context : await page.screenshot({ fullPage: false });
  await testInfo.attach(`${name}-whole-viewport-${viewport.width}x${viewport.height}`, { body: whole, contentType: "image/png" });
}

type User = { id: string; email: string; password: string };
type Scenario = {
  user: User; tenantId: string; boundaryNow: string;
  plan: string;
  acceptedSentinelOre: number; frozenSentTotalOre: number;
};
type Fixture = {
  adminA: User; roleAware: { saljare: User; montor: User };
  notifications: { projectManager: User; finance: User };
  adminUserManagement: { sharedAccount: User };
  dashboard19?: Record<string, Scenario>;
};
function fixture(): Fixture {
  return JSON.parse(readFileSync(path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"), "utf8")) as Fixture;
}
function scenario(name: string): Scenario {
  const value = fixture().dashboard19?.[name];
  if (!value) throw new Error("Missing dashboard19." + name + " fixture and contained actual server-read harness; see ATDD fixture_needs");
  return value;
}
async function hydrated(locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(element => new Promise<void>(resolve => {
    const tick = () => Object.keys(element).some(key => key.startsWith("__react")) ? resolve() : requestAnimationFrame(tick);
    tick();
  }));
}
async function login(page: Page, user: User, expectedLanding: "/dashboard" | "/my-day" = "/dashboard") {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await hydrated(submit);
  await page.getByLabel("E-post").fill(user.email);
  await page.getByLabel("Lösenord").fill(user.password);
  await submit.click();
  await page.waitForURL(expectedLanding === "/my-day" ? /\/my-day$/ : /\/dashboard$/, { waitUntil: "commit" });
  // The known sole-Montör fixture lands on Min dag; this suite then inspects Dashboard.
  if (expectedLanding === "/my-day") await page.goto("/dashboard");
}
const card = (page: Page) => page.getByRole("region", { name: "Offertpipeline", exact: true });
async function source(data: Scenario) {
  // Trusted LOCAL test oracle only: the application's reads still use RLS.
  const events = await adminQuery<PipelineEventRow>(
    "select quote_version_id,event_type,occurred_at::text from public.quote_events where tenant_id=$1 and event_type in ('sent','accepted','lost') order by occurred_at,id", [data.tenantId]);
  const prices = await adminQuery<{ quote_version_id: string; accepted_price_ore: string }>(
    "select quote_version_id,accepted_price_ore::text from public.quote_acceptances where tenant_id=$1 order by quote_version_id,id", [data.tenantId]);
  return aggregateQuotePipeline({ events, acceptedVersions: prices.map(row => ({
    quote_version_id: row.quote_version_id, accepted_price_ore: Number(row.accepted_price_ore),
  })), followUps: [] }, resolvePipelinePeriod(data.boundaryNow), data.boundaryNow);
}
async function mutations(tenantId: string) {
  return adminQuery<{ table_name: string; rows: string }>(
    "select 'events' as table_name,coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]'::jsonb)::text as rows from public.quote_events e where tenant_id=$1 union all select 'acceptances',coalesce(jsonb_agg(to_jsonb(a) order by a.id),'[]'::jsonb)::text from public.quote_acceptances a where tenant_id=$1 union all select 'follow_ups',coalesce(jsonb_agg(to_jsonb(f) order by f.id),'[]'::jsonb)::text from public.quote_follow_ups f where tenant_id=$1 order by table_name", [tenantId]);
}
type PausedResponse = { requestId: string; responseStatusCode?: number;
  responseHeaders?: { name: string; value: string }[] };
/** Read real server bytes before the client can cancel/discard a consumed streamed response. */
async function observePayloads(page: Page) {
  const bodies: Promise<{ type: string; text: string; captureError: boolean }>[] = [];
  const session = await page.context().newCDPSession(page);
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("Payload observation requires the configured application origin");
  session.on("Fetch.requestPaused", (paused: PausedResponse) => {
    bodies.push((async () => {
      const type = paused.responseHeaders?.find(header => header.name.toLowerCase() === "content-type")?.value ?? "";
      let text = "";
      let captureError = paused.responseStatusCode !== 200;
      try {
        const body = await session.send("Fetch.getResponseBody", { requestId: paused.requestId });
        text = body.base64Encoded ? Buffer.from(body.body, "base64").toString("utf8") : body.body;
      } catch { captureError = true; }
      finally {
        // Resume the original response without substituting bytes, headers, status or cookies.
        try { await session.send("Fetch.continueResponse", { requestId: paused.requestId }); }
        catch { captureError = true; }
      }
      return { type, text, captureError };
    })());
  });
  await session.send("Fetch.enable", { patterns: [{
    urlPattern: new URL("/dashboard", baseURL).href + "*", requestStage: "Response",
  }] });
  return { bodies, close: async () => {
    await Promise.all(bodies);
    await session.send("Fetch.disable");
    await session.detach();
  } };
}
test.describe("19.1-E2E-001 current roles and live card set", () => {
  for (const role of ["tenant_admin", "projektledare", "saljare", "multi-role"] as const) {
    // Contract: new card absent; uses EXISTING per-run role fixtures.
    test("[P0] " + role + " has one pipeline card and quotes deep link [AC2]", async ({ page }) => {
      const f = fixture();
      const users = { tenant_admin: f.adminA, projektledare: f.notifications.projectManager,
        saljare: f.roleAware.saljare, "multi-role": f.adminUserManagement.sharedAccount };
      await login(page, users[role]);
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expect(card(page)).toHaveCount(1);
      await expect(card(page).getByRole("heading", { name: "Offertpipeline", exact: true })).toBeVisible();
      const link = card(page).getByRole("link", { name: "Visa offerter", exact: true });
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", "/quotes");
      await expect(page.getByRole("region").filter({ hasText: /Kommer snart|Låst widget/ })).toHaveCount(0);
    });
  }
  for (const role of ["montor", "ekonomi"] as const) {
    // Contract: new eligibility contract; uses EXISTING per-run role fixtures.
    test("[P0] " + role + " has no pipeline, skeleton, false totals or deep link [AC2]", async ({ page }, testInfo) => {
      const f = fixture();
      await login(page, role === "montor" ? f.roleAware.montor : f.notifications.finance, role === "montor" ? "/my-day" : "/dashboard");
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expect(page.getByText("Detta är din operativa startvy.", { exact: false })).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Visa offerter", exact: true })).toHaveCount(0);
      await expect(page.getByText(/Kunde inte läsa offertpipeline|Inga offerthändelser under perioden/)).toHaveCount(0);
      if (role === "ekonomi") {
        for (const viewport of [{ name: "phone", width: 360, height: 640 }, { name: "desktop", width: 1280, height: 900 }]) {
          await page.setViewportSize(viewport);
          await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
          await expect(card(page)).toHaveCount(0);
          await expect(page.getByRole("link", { name: "Visa offerter", exact: true })).toHaveCount(0);
          await attachDashboardView(page, testInfo, `dashboard-denied-pipeline-${viewport.name}-whole-viewport-${viewport.width}x${viewport.height}`, true);
        }
      }
    });
  }
});

test.describe("19.1 actual source consistency and money delivery", () => {
  // Contract: card absent; pinned real source-history/clock fixture required.
  test("[P1] 19.1-E2E-002 source counts, adjusted commitment, dates, rate and read time [AC3,9]", async ({ page }, testInfo) => {
    const startedAt = Date.now();
    const data = scenario("source-history");
    const expected = await source(data);
    await login(page, data.user);
    const pipeline = card(page);
    await expect(pipeline.getByLabel("Skickade", { exact: true })).toHaveText(String(expected.sentCount));
    await expect(pipeline.getByLabel("Accepterade", { exact: true })).toHaveText(String(expected.acceptedCount));
    await expect(pipeline.getByLabel("Förlorade", { exact: true })).toHaveText(String(expected.lostCount));
    await expect(pipeline.getByText(expected.period.from, { exact: false })).toBeVisible();
    await expect(pipeline.getByText(expected.period.to, { exact: false })).toBeVisible();
    await expect(pipeline.getByText("Accepterade / (accepterade + förlorade)", { exact: true })).toBeVisible();
    expect(expected.hitRate).not.toBeNull();
    const rate = await pipeline.getByLabel("Träffgrad", { exact: true }).innerText();
    expect(Number(rate.replace(/\s|%/g, "").replace(",", ".")) / 100).toBeCloseTo(expected.hitRate!, 2);
    await expect(pipeline.getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(expected.acceptedValueOre));
    expect(expected.acceptedValueOre).toBe(data.acceptedSentinelOre);
    expect(expected.acceptedValueOre).not.toBe(data.frozenSentTotalOre);
    // Semantic <time datetime> is a proposed accessible presentation seam.
    const completed = Date.parse((await pipeline.locator("time").getAttribute("datetime"))!);
    expect(completed).toBeGreaterThanOrEqual(startedAt);
    expect(completed).toBeLessThanOrEqual(Date.now());
    await expect(pipeline.getByText(/^Hämtad /)).toBeVisible();
    await expect(pipeline.getByText(/realtid|senast ändrad/i)).toHaveCount(0);
    // Capture the same verified source facts only after all existing functional assertions.
    for (const viewport of [{ width: 360, height: 640 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await pipeline.getByRole("heading", { name: "Offertpipeline", exact: true }).scrollIntoViewIfNeeded();
      await attachDashboardView(page, testInfo, `dashboard-permitted-loaded-${viewport.width}`);
    }
  });
  // Contract: dedicated actual accepted-value sentinel + seller fixture required.
  test("[P0] 19.1-E2E-003 seller amount absent in initial HTML, RSC, DOM/attributes [AC4]", async ({ page }) => {
    const data = scenario("seller-sentinel");
    expect((await source(data)).acceptedValueOre).toBe(data.acceptedSentinelOre);
    expect(data.acceptedSentinelOre).toBeGreaterThan(0);
    const observed = await observePayloads(page);
    try {
      await login(page, data.user);
      const initialNavigationResponses = observed.bodies.length;
      const response = await page.goto("/dashboard");
      expect(response?.status()).toBe(200);
      const initialBodies = await Promise.all(observed.bodies);
      expect(initialBodies.every(body => !body.captureError), "Initial server bodies must be captured").toBe(true);
      const htmlBodies = initialBodies.filter(body => body.type.includes("text/html"));
      expect(htmlBodies.length, "Explicit HTML navigation must supply an observed document body").toBeGreaterThan(0);
      const initialHtml = htmlBodies.at(-1)!.text;
      await expect(card(page).getByText("Dold", { exact: true })).toBeVisible();
      await expect(card(page).getByText("Dolt för din roll", { exact: true })).toBeAttached();
      for (const html of [initialHtml, await page.content()]) {
        expect(html).not.toContain(String(data.acceptedSentinelOre));
        expect(html).not.toContain(formatOreAsKronor(data.acceptedSentinelOre));
        // A withheld LIST entry is permitted; a serialized money PROPERTY is not.
        expect(html).not.toMatch(/(?:\\?")acceptedValueOre(?:\\?")\s*:/);
      }
      await card(page).getByRole("link", { name: "Visa offerter", exact: true }).click();
      await expect(page).toHaveURL(/\/quotes$/);
      await page.getByRole("navigation", { name: "Huvudnavigation" }).first()
        .getByRole("link", { name: "Dashboard", exact: true }).click();
      await expect(card(page).getByText("Dold", { exact: true })).toBeVisible();
      const delivered = await Promise.all(observed.bodies);
      expect(delivered.slice(initialNavigationResponses).some(body => body.type.includes("text/x-component"))).toBe(true);
      console.info("19.1 seller payload evidence", { initialNavigationResponses, htmlResponses: htmlBodies.length,
        observedDashboardResponses: delivered.length, laterRscResponses: delivered.slice(initialNavigationResponses).filter(body => body.type.includes("text/x-component")).length });
      for (const body of delivered) {
        expect(body.captureError, "Every required dashboard response must be captured").toBe(false);
        expect(body.text).not.toContain(String(data.acceptedSentinelOre));
        expect(body.text).not.toContain(formatOreAsKronor(data.acceptedSentinelOre));
        expect(body.text).not.toMatch(/(?:\\?")acceptedValueOre(?:\\?")\s*:/);
      }
      const mask = card(page).getByRole("button", { name: "Dolt för din roll", exact: true });
      await mask.focus();
      await expect(mask).toBeFocused();
      await mask.hover();
      await expect(page.getByRole("tooltip", { name: "Din roll ser inte belopp", exact: true })).toBeVisible();
    } finally { await observed.close(); }
  });
  // Contract: equivalent entitled synthetic membership and new card required.
  test("[P0] 19.1-E2E-003 entitled control shows actual accepted sentinel [AC4]", async ({ page }) => {
    const data = scenario("entitled-sentinel");
    await login(page, data.user);
    await expect(card(page).getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(data.acceptedSentinelOre));
    await expect(card(page).getByText("Dold", { exact: true })).toHaveCount(0);
  });
  for (const name of ["empty-entitled", "empty-withheld", "sent-only", "entitled-zero"] as const) {
    // Contract: state UI/isolated source fixture absent. Source is real, not route-stubbed.
    test("[P1] 19.1-E2E-004 " + name + " has honest period/zero/null-rate copy [AC4,5]", async ({ page }) => {
      const data = scenario(name);
      const expected = await source(data);
      await login(page, data.user);
      const pipeline = card(page);
      await expect(pipeline.getByText("Kunde inte läsa offertpipeline")).toHaveCount(0);
      await expect(pipeline.getByText("Ingen träffgrad ännu", { exact: true })).toBeVisible();
      await expect(pipeline.getByText(/inga offerter finns|0\s*%/i)).toHaveCount(0);
      await expect(pipeline.getByText("Inga offerthändelser under perioden", { exact: true })).toHaveCount(name.startsWith("empty") ? 1 : 0);
      await expect(pipeline.getByLabel("Skickade", { exact: true })).toHaveText(String(expected.sentCount));
      await expect(pipeline.getByText("Dold", { exact: true })).toHaveCount(name === "empty-withheld" ? 1 : 0);
      if (name !== "empty-withheld") {
        expect(expected.acceptedValueOre).toBe(0);
        await expect(pipeline.getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(0));
      }
      await expect(pipeline.getByText(/^Hämtad /)).toBeVisible();
    });
  }
});

test.describe("19.1 real server-failure recovery and current authority", () => {
  // Contract: contained server-fault fixture absent; browser interception is not DB proof.
  test("[P0] 19.1-E2E-005 failure remains local and keeps heading/checklist usable [AC6]", async ({ page }) => {
    const data = scenario("failure-isolation");
    await login(page, data.user);
    const pipeline = card(page);
    await expect(pipeline.getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
    await expect(pipeline.getByRole("button", { name: "Försök igen", exact: true })).toBeEnabled();
    await expect(pipeline.getByText(/Hämtad|Inga offerthändelser|Skickade|Accepterat värde|0,00/)).toHaveCount(0);
    await expect(pipeline.getByText(/SQLSTATE|quote_acceptances|stack|PostgREST/i)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Kom igång-steg", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Dölj tills vidare", exact: true })).toBeEnabled();
  });
  for (const outcome of ["recovery", "failure"] as const) {
    // Contract: harness must hold actual retry read through observable loading, then
    // release its prearmed result. Harness orchestration is still a setup gap.
    test("[P1] 19.1-E2E-006 retry " + outcome + " announces loading without side effects [AC7]", async ({ page }) => {
      const data = scenario("retry-" + outcome);
      const before = await mutations(data.tenantId);
      await login(page, data.user);
      await expect(card(page).getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
      const retry = card(page).getByRole("button", { name: "Försök igen", exact: true });
      await hydrated(retry);
      await retry.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
      await expect(card(page).getByRole("status")).toHaveAttribute("aria-live", "polite");
      await expect(card(page)).toHaveAttribute("aria-busy", "true");
      await expect(card(page).getByText(/^Hämtad /)).toHaveCount(0);
      const completedAfter = Date.now();
      releaseRead(data.plan);
      if (outcome === "recovery") {
        await expect(card(page).getByRole("alert")).toHaveCount(0);
        await expect(card(page).locator("time")).toBeVisible();
        expect(Date.parse((await card(page).locator("time").getAttribute("datetime"))!)).toBeGreaterThanOrEqual(completedAfter);
        await expect(card(page).getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(data.acceptedSentinelOre));
      } else {
        await expect(card(page).getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
        await expect(card(page).getByText(/Hämtad|Skickade|0,00|Inga offerthändelser/)).toHaveCount(0);
      }
      expect(await mutations(data.tenantId)).toEqual(before);
    });
  }
  for (const revoked of ["quote", "money"] as const) {
    // Contract: success→real failure→retry plan and unique membership fixture required.
    test("[P0] 19.1-E2E-007 " + revoked + " revoked in same session before retry [AC7]", async ({ page }, testInfo) => {
      const data = scenario("revoke-" + revoked);
      const memberships = await adminQuery<{ id: string; role: string }>(
        "select id,role from public.tenant_memberships where tenant_id=$1 and user_id=$2 and status='active'", [data.tenantId, data.user.id]);
      expect(memberships).toHaveLength(1);
      const roles = await adminQuery<{ role: string }>(
        "select role from public.membership_roles where tenant_id=$1 and membership_id=$2 order by role", [data.tenantId, memberships[0].id]);
      await login(page, data.user);
      await expect(card(page).getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(data.acceptedSentinelOre));
      await page.reload(); // harness fails this actual read and discards prior success
      await expect(card(page).getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
      await expect(card(page).getByText(/^Hämtad /)).toHaveCount(0);
      const role = revoked === "quote" ? "montor" : "saljare";
      try {
        await adminQuery("update public.tenant_memberships set role=$3 where tenant_id=$1 and id=$2", [data.tenantId, memberships[0].id, role]);
        await adminQuery("delete from public.membership_roles where tenant_id=$1 and membership_id=$2", [data.tenantId, memberships[0].id]);
        await adminQuery("insert into public.membership_roles (tenant_id,membership_id,role) values ($1,$2,$3)", [data.tenantId, memberships[0].id, role]);
        const observed = await observePayloads(page);
        try {
          await card(page).getByRole("button", { name: "Försök igen", exact: true }).click();
          if (revoked === "quote") {
            await expect(card(page)).toHaveCount(0);
            await expect(page.getByRole("link", { name: "Visa offerter", exact: true })).toHaveCount(0);
          } else {
            await expect(card(page).getByText("Dold", { exact: true })).toBeVisible();
            await expect(card(page).getByText("Dolt för din roll", { exact: true })).toBeAttached();
          }
          const delivered = await Promise.all(observed.bodies);
          expect(delivered.length).toBeGreaterThan(0);
          for (const body of delivered) {
            expect(body.captureError, "Every required dashboard response must be captured").toBe(false);
            expect(body.text).not.toContain(String(data.acceptedSentinelOre));
            expect(body.text).not.toContain(formatOreAsKronor(data.acceptedSentinelOre));
          }
          expect(await page.content()).not.toContain(formatOreAsKronor(data.acceptedSentinelOre));
          await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
          if (revoked === "quote") {
            for (const viewport of [{ name: "phone", width: 360, height: 640 }, { name: "desktop", width: 1280, height: 900 }]) {
              await page.setViewportSize(viewport);
              await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
              await expect(card(page)).toHaveCount(0);
              await expect(page.getByRole("link", { name: "Visa offerter", exact: true })).toHaveCount(0);
              await attachDashboardView(page, testInfo, `dashboard-quote-revoked-pipeline-${viewport.name}-whole-viewport-${viewport.width}x${viewport.height}`, true);
            }
          }
        } finally { await observed.close(); }
      } finally {
        await adminQuery("update public.tenant_memberships set role=$3 where tenant_id=$1 and id=$2", [data.tenantId, memberships[0].id, memberships[0].role]);
        await adminQuery("delete from public.membership_roles where tenant_id=$1 and membership_id=$2", [data.tenantId, memberships[0].id]);
        for (const row of roles) await adminQuery("insert into public.membership_roles (tenant_id,membership_id,role) values ($1,$2,$3)", [data.tenantId, memberships[0].id, row.role]);
      }
    });
  }
  // Contract: actual failure scenario required; invalidate actual browser session.
  test("[P0] 19.1-E2E-007 session lost before retry returns safely to login [AC7]", async ({ page, context }) => {
    const data = scenario("retry-session-lost");
    await login(page, data.user);
    await expect(card(page).getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
    await context.clearCookies();
    await card(page).getByRole("button", { name: "Försök igen", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(card(page)).toHaveCount(0);
    expect(await page.content()).not.toContain(String(data.acceptedSentinelOre));
  });
});

test.describe("19.1 onboarding composition and accessible responsive layout", () => {
  for (const outcome of ["success", "error"] as const) {
    for (const onboarding of ["undismissed", "dismissed", "completed", "non-admin", "invisible", "read-failure"] as const) {
      // Contract: isolated reader-state fixtures needed. Reuse existing full dismiss/
      // restore/completion regression, do not duplicate its mutation journey.
      test("[P1] 19.1-E2E-008 " + outcome + " preserves " + onboarding + " onboarding [AC8]", async ({ page }) => {
        const data = scenario("onboarding-" + onboarding + "-" + outcome);
        await login(page, data.user);
        await expect(card(page)).toHaveCount(1);
        await expect(card(page).getByText("Kunde inte läsa offertpipeline")).toHaveCount(outcome === "error" ? 1 : 0);
        await expect(page.getByRole("heading", { name: "Kom igång", exact: true })).toHaveCount(onboarding === "undismissed" ? 1 : 0);
        await expect(page.getByRole("button", { name: "Visa checklistan igen", exact: true })).toHaveCount(onboarding === "dismissed" ? 1 : 0);
        await expect(page.getByRole("list", { name: "Kom igång-steg", exact: true })).toHaveCount(onboarding === "undismissed" ? 1 : 0);
        await expect(page.getByText("Offertvillkoren är sparade men saknar fortfarande juridiskt godkännande.", { exact: true })).toHaveCount(onboarding === "undismissed" ? 1 : 0);
        await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      });
    }
  }
  // Contract: new mask absent; only EXISTING seller credentials needed.
  test("[P1] 19.1-E2E-009 keyboard reaches mask explanation and authorized quotes [AC9]", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page, fixture().roleAware.saljare);
    const mask = card(page).getByRole("button", { name: "Dolt för din roll", exact: true });
    await hydrated(mask);
    await mask.focus();
    await expect(mask).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("tooltip", { name: "Din roll ser inte belopp", exact: true })).toBeVisible();
    await attachDashboardView(page, testInfo, "dashboard-open-role-tooltip-desktop-whole-viewport-1280x900", true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    const link = card(page).getByRole("link", { name: "Visa offerter", exact: true });
    await expect(link).toHaveCount(1);
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/quotes$/);
    await expect(page.getByRole("heading", { name: "Offerter", exact: true })).toBeVisible();
  });
  test("[P1] 19.1-E2E-009 tooltip retains real pointer passage into its explanation [AC4,9]", async ({ page }) => {
    await login(page, fixture().roleAware.saljare);
    const mask = card(page).getByRole("button", { name: "Dolt för din roll", exact: true });
    await hydrated(mask);
    await mask.hover();
    const tooltip = page.getByRole("tooltip", { name: "Din roll ser inte belopp", exact: true });
    await expect(tooltip).toBeVisible();
    const from = (await mask.boundingBox())!;
    const to = (await tooltip.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.move(to.x + Math.min(from.width / 2, to.width / 2), to.y + to.height / 2, { steps: 12 });
    await expect(tooltip).toBeVisible();
    await page.mouse.move(0, 0, { steps: 12 });
    await expect(tooltip).toHaveCount(0);
  });
  test("[P1] 19.1-E2E-009 hover tooltip dismisses Escape while focus remains elsewhere [AC4,9]", async ({ page }) => {
    await login(page, fixture().roleAware.saljare);
    const elsewhere = card(page).getByRole("link", { name: "Visa offerter", exact: true });
    const mask = card(page).getByRole("button", { name: "Dolt för din roll", exact: true });
    await hydrated(mask);
    await elsewhere.focus();
    await expect(elsewhere).toBeFocused();
    await mask.hover();
    await expect(elsewhere).toBeFocused();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(elsewhere).toBeFocused();
  });
  // Contract: new mask absent; clock controls gesture duration, not server read clock.
  test("[P1] 19.1-E2E-009 mobile long press shows role explanation [AC4,9]", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await login(page, fixture().roleAware.saljare);
    const mask = card(page).getByRole("button", { name: "Dolt för din roll", exact: true });
    await hydrated(mask);
    await page.clock.install();
    await mask.scrollIntoViewIfNeeded();
    await mask.dispatchEvent("pointerdown", { pointerType: "touch", pointerId: 1, isPrimary: true, button: 0, buttons: 1 });
    await page.clock.fastForward(1000); // controlled user gesture timer, no sleep
    await mask.dispatchEvent("pointerup", { pointerType: "touch", pointerId: 1, isPrimary: true, button: 0, buttons: 0 });
    await expect(page.getByRole("tooltip", { name: "Din roll ser inte belopp", exact: true })).toBeVisible();
    await expect(card(page).getByText("Dold", { exact: true })).toBeVisible();
    await attachDashboardView(page, testInfo, "dashboard-open-role-tooltip-phone");
  });
  for (const viewport of [
    { name: "mobile", width: 360, height: 640 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "desktop", width: 1440, height: 900 },
  ]) {
    // Contract: live widget absent; only EXISTING role credentials needed.
    test("[P1] 19.1-E2E-010 " + viewport.name + " live full-width row fits [AC9]", async ({ page }, testInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await login(page, fixture().roleAware.saljare);
      await expect(card(page)).toBeVisible();
      await expect(card(page).getByRole("link", { name: "Visa offerter", exact: true })).toBeVisible();
      const header = page.getByRole("banner");
      const controls = [header.getByRole("button", { name: /^Notiser/ }),
        header.getByRole("button", { name: "Profil", exact: true }),
        header.getByRole("button", { name: "Logga ut", exact: true })];
      if (viewport.name === "mobile") controls.push(header.getByRole("button", { name: "Öppna meny", exact: true }));
      for (const control of [...controls, header.getByTestId("tenant-context")]) {
        await expect(control).toBeVisible();
        const bounds = await control.boundingBox();
        expect(bounds!.width).toBeGreaterThan(0);
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
      }
      const bell = header.getByRole("button", { name: /^Notiser/ });
      await hydrated(bell);
      await bell.click();
      const notifications = header.getByRole("dialog", { name: "Notiser", exact: true });
      await expect(notifications).toBeVisible();
      const notificationBounds = (await notifications.boundingBox())!;
      expect(notificationBounds.width).toBeGreaterThan(0);
      expect(notificationBounds.x).toBeGreaterThanOrEqual(0);
      expect(notificationBounds.x + notificationBounds.width).toBeLessThanOrEqual(viewport.width);
      const allNotifications = notifications.getByRole("link", { name: "Visa alla", exact: true });
      await expect(allNotifications).toBeVisible();
      await expect(allNotifications).toHaveAttribute("href", "/notifications");
      await allNotifications.click({ trial: true });
      await page.keyboard.press("Escape");
      await expect(notifications).toHaveCount(0);
      await expect(bell).toBeFocused();
      const profile = header.getByRole("button", { name: "Profil", exact: true });
      await hydrated(profile);
      await profile.click();
      const preferences = header.getByRole("link", { name: "Notisinställningar", exact: true });
      await expect(preferences).toBeVisible();
      const menuBounds = (await preferences.boundingBox())!;
      expect(menuBounds.x).toBeGreaterThanOrEqual(0);
      expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(viewport.width);
      const finishMobileBox = viewport.name === "mobile" ? startDashboardMobileBoxObserver(page, testInfo) : undefined;
      try {
      await profile.click();
      await expect(profile).toHaveAttribute("aria-expanded", "false");
      await expect(preferences).toHaveCount(0);
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(card(page)).toBeVisible();
      const box = await card(page).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
      const widths = await card(page).evaluate(element => ({
        card: element.getBoundingClientRect().width, grid: element.parentElement!.getBoundingClientRect().width }));
      expect(Math.abs(widths.grid - widths.card)).toBeLessThanOrEqual(2);
      } finally {
        finishMobileBox?.();
      }
    });
    for (const state of ["loading", "error", "empty", "withheld"] as const) {
      // Contract: contained state fixture required, including a held actual loading read.
      test("[P1] 19.1-E2E-010 " + viewport.name + " " + state + " fits with useful dimensions [AC9]", async ({ page }, testInfo) => {
        const data = scenario("layout-" + state);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await login(page, data.user);
        let heldPlan: string | undefined;
        if (state === "loading") {
          heldPlan = armReadPlan(data.user.id, { quote_events: [{ outcome: "pass", hold: true }] });
          await page.reload({ waitUntil: "commit" });
        }
        await expect(card(page)).toBeVisible();
        const box = await card(page).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThan(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await expect(card(page).getByText("Kunde inte läsa offertpipeline")).toHaveCount(state === "error" ? 1 : 0);
        await expect(card(page).getByText("Inga offerthändelser under perioden")).toHaveCount(state === "empty" ? 1 : 0);
        await expect(card(page).getByText("Dold", { exact: true })).toHaveCount(state === "withheld" ? 1 : 0);
        // Real production UI with synthetic fixtures; fault states are controlled source failures.
        await attachDashboardView(page, testInfo, `dashboard-source-${state}-${viewport.name}`);
        if (state === "loading") {
          await expect(card(page)).toHaveAttribute("aria-busy", "true");
          await expect(card(page).getByRole("status")).toHaveAttribute("aria-live", "polite");
          await expect(card(page).getByText(/^Hämtad /)).toHaveCount(0);
          releaseRead(heldPlan!);
          await expect(card(page).locator("time")).toBeVisible();
        }
      });
    }
  }
});

test("[P1] 19.1-E2E-011 successive failed retries recover in the same session [AC7]", async ({ page }, testInfo) => {
  const data = scenario("retry-failure");
  const expected = await source(data);
  const before = await mutations(data.tenantId);
  // Fresh revisions make this independent of the earlier retry-failure case and repeat-each.
  armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  try {
    await login(page, data.user);
    const pipeline = card(page);
    const retry = pipeline.getByRole("button", { name: "Försök igen", exact: true });
    await expect(pipeline.getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
    for (const outcome of ["error", "error", "pass"] as const) {
      await expect(retry).toBeEnabled();
      await hydrated(retry);
      // The root-owned proxy holds the actual server read, not a browser response mock.
      const revision = armReadPlan(data.user.id, { quote_events: [{ outcome, hold: true }] });
      let releasedAt = 0;
      try {
        await retry.click();
        await expect(pipeline).toHaveAttribute("aria-busy", "true");
        await expect(pipeline.getByRole("status")).toHaveAttribute("aria-live", "polite");
        await expect(pipeline.getByRole("status")).toContainText("Läser offertpipeline");
        await expect(pipeline.getByRole("alert")).toHaveCount(0);
        await expect(pipeline.getByRole("button", { name: "Försök igen", exact: true })).toHaveCount(0);
        await expect(pipeline.locator("time")).toHaveCount(0);
        await expect(pipeline.getByText(/Hämtad|Inga offerthändelser|Skickade|Accepterat värde/)).toHaveCount(0);
      } finally {
        releasedAt = Date.now();
        releaseRead(revision);
      }
      if (outcome === "error") {
        await expect(pipeline.getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
        await expect(retry).toBeEnabled();
        await expect(pipeline).not.toHaveAttribute("aria-busy", "true");
        await expect(pipeline.locator("time")).toHaveCount(0);
        await expect(pipeline.getByText(/Hämtad|Inga offerthändelser|Skickade|Accepterat värde|0,00/)).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      } else {
        await expect(pipeline.getByRole("alert")).toHaveCount(0);
        await expect(retry).toHaveCount(0);
        await expect(pipeline).not.toHaveAttribute("aria-busy", "true");
        await expect(pipeline.getByLabel("Skickade", { exact: true })).toHaveText(String(expected.sentCount));
        await expect(pipeline.getByLabel("Accepterade", { exact: true })).toHaveText(String(expected.acceptedCount));
        await expect(pipeline.getByLabel("Förlorade", { exact: true })).toHaveText(String(expected.lostCount));
        await expect(pipeline.getByLabel("Accepterat värde", { exact: true })).toContainText(formatOreAsKronor(expected.acceptedValueOre));
        await expect(pipeline.getByText(/^Hämtad /)).toBeVisible();
        const completed = Date.parse((await pipeline.locator("time").getAttribute("datetime"))!);
        expect(completed).toBeGreaterThanOrEqual(releasedAt);
        expect(completed).toBeLessThanOrEqual(Date.now());
        await attachDashboardView(page, testInfo, "dashboard-recovered-retry");
      }
    }
    expect(await mutations(data.tenantId)).toEqual(before);
    await page.setViewportSize({ width: 360, height: 640 });
    await pipeline.getByRole("heading", { name: "Offertpipeline", exact: true }).scrollIntoViewIfNeeded();
    await attachDashboardView(page, testInfo, "dashboard-recovered-retry-phone");
  } finally {
    // Keep this synthetic subject unavailable for any later repeat without retaining a hold.
    armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  }
});
// 35.14 presentation extension; existing source/role/payload oracles above remain unchanged.
test("E35-14-T-AC4 E35-14-T-AC6 E35-14-T-connection-required disconnected retry stays honest and explicitly recovers", async ({ page, context }) => {
  const data = scenario("retry-failure");
  await page.setViewportSize({ width: 360, height: 640 });
  armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  await login(page, data.user);
  const pipeline = card(page);
  const retry = pipeline.getByRole("button", { name: "Försök igen", exact: true });
  await expect(pipeline.getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
  await hydrated(retry);
  await context.setOffline(true);
  try {
    await retry.click();
    await expect(pipeline.getByRole("alert")).toContainText("Kunde inte läsa offertpipeline");
    await expect(retry).toBeEnabled();
    await expect(pipeline.locator("time")).toHaveCount(0);
    await expect(pipeline.getByLabel("Skickade", { exact: true })).toHaveCount(0);
    const bounds = (await retry.boundingBox())!;
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.width).toBeGreaterThanOrEqual(44);
  } finally {
    await context.setOffline(false);
  }
  armReadPlan(data.user.id, { quote_events: [{ outcome: "pass" }] });
  await retry.click();
  await expect(pipeline.getByRole("alert")).toHaveCount(0);
  await expect(pipeline.locator("time")).toBeVisible();
  await expect(pipeline.getByRole("link", { name: "Visa offerter", exact: true })).toHaveAttribute("href", "/quotes");
});

test("E35-14-T-AC4 E35-14-T-error-retry enlarged phone error retains keyboard recovery", async ({ page }, testInfo) => {
  const data = scenario("retry-failure");
  await page.setViewportSize({ width: 360, height: 640 });
  armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  try {
    await login(page, data.user);
    const pipeline = card(page);
    const alert = pipeline.getByRole("alert");
    const retry = pipeline.getByRole("button", { name: "Försök igen", exact: true });
    await expect(alert).toContainText("Kontrollera anslutningen och försök igen.");
    await hydrated(retry);
    const rootSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const initialFontSize = await retry.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
    await page.addStyleTag({ content: `html { font-size: ${rootSize * 2}px !important; }` });
    expect(await retry.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeCloseTo(initialFontSize * 2, 1);
    await expect(alert).toBeVisible();
    await retry.scrollIntoViewIfNeeded();
    await retry.click({ trial: true });
    const bounds = (await retry.boundingBox())!;
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await retry.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    expect(await retry.evaluate(element => {
      const style = getComputedStyle(element);
      return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    })).toBe(true);
    await attachDashboardView(page, testInfo, "dashboard-enlarged-error-phone");
    armReadPlan(data.user.id, { quote_events: [{ outcome: "pass" }] });
    await page.keyboard.press("Enter");
    await expect(alert).toHaveCount(0);
    await expect(retry).toHaveCount(0);
    await expect(pipeline.locator("time")).toBeVisible();
    await expect(pipeline.getByRole("link", { name: "Visa offerter", exact: true })).toHaveAttribute("href", "/quotes");
  } finally {
    armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  }
});

lateResultTest("E35-14-T-AC6 E35-14-T-late-result completed refresh cannot replace newer quote navigation", async ({ page }, testInfo) => {
  const data = scenario("retry-failure");
  await page.setViewportSize({ width: 1280, height: 900 });
  armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] });
  type ObserverResult = { cloneFinished: boolean; bytes: number; reason: "complete" | "fetch-failed" | "redirect" | "missing-body" | "size-limit" | "deadline" | "cleanup" | "reader-failed" };
  type ResponseObserver = {
    binding: (expected: { url: string; get: boolean; rsc: boolean; routerStatePresent: boolean; prefetch: boolean; segmentPrefetch: boolean }) => { unique: boolean; exactRequest: boolean; redirected: boolean };
    restore: () => boolean;
    cancel: () => void;
    done: Promise<ObserverResult>;
  };
  let observerInstalled = false;
  let cloneResult: ObserverResult | undefined;
  let armed = false;
  let heldRequestId: number | null = null;
  let heldRequest: Request | undefined;
  let heldPlan: string | undefined;
  let heldSince = 0;
  let readFinished = false;
  let readFailed = false;
  let releasedAt = 0;
  type ReadCompletion = { transportSucceeded: boolean; status: number | null; successfulResult: boolean; freshCompletion: boolean };
  let readWork: Promise<ReadCompletion> | undefined;
  type RequestFacts = { requestId: number; path: string | null; afterArm: boolean; get: boolean; rsc: boolean; routerStatePresent: boolean; prefetch: boolean; segmentPrefetch: boolean };
  const requestFacts = new Map<Request, RequestFacts>();
  const lifecycle: (RequestFacts & { phase: string; status?: number; category?: string })[] = [];
  const observedPath = (value: string) => {
    const pathname = new URL(value).pathname;
    return pathname === "/dashboard" || pathname === "/quotes" ? pathname : null;
  };
  const facts = (request: Request): RequestFacts => {
    const existing = requestFacts.get(request);
    if (existing) return existing;
    const headers = request.headers();
    const value = { requestId: requestFacts.size + 1, path: observedPath(request.url()), afterArm: armed,
      get: request.method() === "GET", rsc: headers["rsc"] === "1",
      routerStatePresent: "next-router-state-tree" in headers,
      prefetch: "next-router-prefetch" in headers, segmentPrefetch: "next-router-segment-prefetch" in headers };
    requestFacts.set(request, value);
    return value;
  };
  const record = (request: Request, phase: string, status?: number, category?: string) => {
    const value = facts(request);
    if (value.path) lifecycle.push({ ...value, phase, ...(status === undefined ? {} : { status }), ...(category === undefined ? {} : { category }) });
  };
  let settleRead!: () => void;
  const readSettled = new Promise<void>(resolve => { settleRead = resolve; });
  const onRequest = (request: Request) => {
    record(request, "start");
    const value = facts(request);
    if (heldRequest || !value.afterArm || !value.get || value.path !== "/dashboard" || !value.rsc || !value.routerStatePresent || value.prefetch || value.segmentPrefetch) return;
    heldRequest = request;
    heldRequestId = value.requestId;
    record(request, "selected-live-refresh");
    // Observe before completion. Keep real body/header values memory-only and failures bounded.
    readWork = (async (): Promise<ReadCompletion> => {
      try {
        const response = await request.response();
        await readSettled;
        if (!response || readFailed || !readFinished) return { transportSucceeded: false, status: response?.status() ?? null, successfulResult: false, freshCompletion: false };
        const transportSucceeded = await response.finished() === null;
        if (!transportSucceeded) return { transportSucceeded: false, status: response.status(), successfulResult: false, freshCompletion: false };
        const body = await response.body();
        const completion = /"completedAt":"([^"\\]+)"/.exec(body.toString("utf8"));
        const completedAt = completion ? Date.parse(completion[1]) : NaN;
        return { transportSucceeded, status: response.status(),
          successfulResult: response.ok() && new URL(response.url()).pathname === "/dashboard" &&
            body.includes(Buffer.from('"ok":true')) && body.includes(Buffer.from('"descriptor":')) && Number.isFinite(completedAt),
          freshCompletion: releasedAt > 0 && Number.isFinite(completedAt) && completedAt >= releasedAt && completedAt <= Date.now() };
      } catch {
        return { transportSucceeded: false, status: null, successfulResult: false, freshCompletion: false };
      }
    })();
  };
  const onResponse = (response: import("@playwright/test").Response) => record(response.request(), "status", response.status());
  const onFinished = (request: Request) => {
    record(request, "finish");
    if (request === heldRequest) { readFinished = true; settleRead(); }
  };
  const onFailed = (request: Request) => {
    record(request, "failure", undefined, request.failure()?.errorText.includes("ABORTED") ? "aborted" : "transport-failed");
    if (request === heldRequest) { readFailed = true; settleRead(); }
  };
  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("requestfinished", onFinished);
  page.on("requestfailed", onFailed);
  let sameDocumentBeforeRelease: boolean | null = null;
  let quoteHeadingBeforeRelease: boolean | null = null;
  let nonce: string | undefined;
  const failures: unknown[] = [];
  try {
    await login(page, data.user);
    const retry = card(page).getByRole("button", { name: "Försök igen", exact: true });
    await expect(retry).toBeVisible();
    await hydrated(retry);
    // Existing proxy holds the actual widget read BELOW Suspense; shared RSC streams normally.
    heldPlan = armReadPlan(data.user.id, { quote_events: [{ outcome: "pass", hold: true }] });
    const heldMarker = path.join(process.cwd(), "tests/e2e/.auth/dashboard-control", heldPlan + ".held");
    // Controlled tee lifetime intervention: one native fetch, same Response returned promptly.
    // Clone EOF is an additional witness, NEVER a substitute for the original HTTP/body gates.
    await page.evaluate(() => {
      type Result = { cloneFinished: boolean; bytes: number; reason: "complete" | "fetch-failed" | "redirect" | "missing-body" | "size-limit" | "deadline" | "cleanup" | "reader-failed" };
      const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
      if (host.__dashboardLateResponseObserver) throw new Error("Late response observer already installed");
      const priorFetch = window.fetch;
      let matches = 0;
      let selectedURL: string | undefined;
      let selectedFacts: { get: boolean; rsc: boolean; routerStatePresent: boolean; prefetch: boolean; segmentPrefetch: boolean } | undefined;
      let redirected = false;
      let bytes = 0;
      let terminal = false;
      let reason: Result["reason"] = "reader-failed";
      let timer: ReturnType<typeof setTimeout> | undefined;
      let drainAbort: AbortController | undefined;
      let complete!: (result: Result) => void;
      const done = new Promise<Result>(resolve => { complete = resolve; });
      const finish = (cloneFinished: boolean, resultReason: Result["reason"]) => {
        if (terminal) return;
        terminal = true;
        if (timer) clearTimeout(timer);
        complete({ cloneFinished, bytes, reason: resultReason });
      };
      const wrapper: typeof fetch = function (this: typeof globalThis, ...args: Parameters<typeof fetch>) {
        // Preserve the actual native invocation, receiver, Request/init and signal exactly.
        const nativeResult = Reflect.apply(priorFetch, this, args) as ReturnType<typeof fetch>;
        const [input, init] = args;
        let selected = false;
        let inputURL = "";
        let inputFacts: typeof selectedFacts;
        try {
          inputURL = new URL(input instanceof Request ? input.url : String(input), location.href).href;
          const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          inputFacts = { get: method === "GET", rsc: headers.get("rsc") === "1", routerStatePresent: headers.has("next-router-state-tree"),
            prefetch: headers.has("next-router-prefetch"), segmentPrefetch: headers.has("next-router-segment-prefetch") };
          selected = new URL(inputURL).pathname === "/dashboard" && method === "GET" && headers.get("rsc") === "1" &&
            headers.has("next-router-state-tree") && !headers.has("next-router-prefetch") && !headers.has("next-router-segment-prefetch");
        } catch { /* The native request remains authoritative; missing selection fails binding. */ }
        if (!selected) return nativeResult;
        matches++;
        if (matches !== 1) return nativeResult; // Extra eligible requests fail the unique-binding assertion.
        selectedURL = inputURL;
        selectedFacts = inputFacts;
        return nativeResult.then(response => {
          redirected = response.redirected;
          if (redirected) { finish(false, "redirect"); return response; }
          try {
            const clone = response.clone();
            if (!clone.body) { finish(false, "missing-body"); return response; }
            drainAbort = new AbortController(); // Controls ONLY the owned clone drain, never native fetch.
            timer = setTimeout(() => { reason = "deadline"; drainAbort!.abort(); }, 15000);
            // Discard chunks after counting: bounded retained memory; no payload leaves this closure.
            const drain = clone.body.pipeTo(new WritableStream<Uint8Array>({
              write(chunk) {
                bytes += chunk.byteLength;
                if (bytes > 8 * 1024 * 1024) { reason = "size-limit"; throw new Error("Clone size limit"); }
              },
            }), { signal: drainAbort.signal });
            void drain.then(() => finish(true, "complete"), () => finish(false, reason));
          } catch { finish(false, "reader-failed"); }
          return response; // SAME ORIGINAL object; never await clone data or completion here.
        }, error => { finish(false, "fetch-failed"); throw error; });
      };
      window.fetch = wrapper;
      host.__dashboardLateResponseObserver = {
        binding: expected => ({ unique: matches === 1, exactRequest: selectedURL === expected.url && selectedFacts !== undefined &&
          selectedFacts.get === expected.get && selectedFacts.rsc === expected.rsc && selectedFacts.routerStatePresent === expected.routerStatePresent &&
          selectedFacts.prefetch === expected.prefetch && selectedFacts.segmentPrefetch === expected.segmentPrefetch, redirected }),
        restore: () => {
          const owned = window.fetch === wrapper;
          if (owned) window.fetch = priorFetch;
          return owned;
        },
        cancel: () => {
          if (terminal) return;
          reason = "cleanup";
          if (drainAbort) drainAbort.abort();
          else if (matches === 0) finish(false, "cleanup");
        },
        done,
      };
    });
    observerInstalled = true;
    armed = true;
    await retry.click();
    await expect(card(page)).toHaveAttribute("aria-busy", "true");
    await expect.poll(() => {
      try {
        if (readFileSync(heldMarker, "utf8") !== "held") return false;
        heldSince = statSync(heldMarker).mtimeMs;
        return true;
      } catch { return false; }
    }, { timeout: 15000, message: "The original widget read must reach its revision-specific hold" }).toBe(true);
    expect(heldRequest !== undefined).toBe(true);
    const request = heldRequest!;
    const response = await request.response(); // Headers/shared shell, never the held full body.
    expect(response !== null).toBe(true);
    expect(response?.status()).toBe(200);
    expect(readFinished || readFailed).toBe(false);
    record(request, "producer-held");
    const binding = await page.evaluate(expected => {
      const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
      return host.__dashboardLateResponseObserver?.binding(expected);
    }, { url: request.url(), ...facts(request) });
    expect(binding?.unique).toBe(true);
    expect(binding?.exactRequest).toBe(true);
    expect(binding?.redirected).toBe(false);
    nonce = `dashboard-late-result-${Date.now()}`;
    await page.evaluate(value => { document.documentElement.dataset.dashboardLateResultNonce = value; }, nonce);
    const quoteLink = page.getByRole("navigation", { name: "Huvudnavigation", exact: true })
      .getByRole("link", { name: "Offerter", exact: true });
    await hydrated(quoteLink);
    await expect(quoteLink).toHaveAttribute("href", "/quotes");
    await quoteLink.click();
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15000 }).toBe("/quotes");
    await expect(page.getByRole("heading", { name: "Offerter", exact: true })).toBeVisible();
    quoteHeadingBeforeRelease = true;
    sameDocumentBeforeRelease = await page.evaluate(value => document.documentElement.dataset.dashboardLateResultNonce === value, nonce);
    expect(sameDocumentBeforeRelease).toBe(true);
    expect(readFinished || readFailed).toBe(false);
    releasedAt = Date.now();
    expect(releasedAt - heldSince < 15000, "The real read must be released before the proxy deadline").toBe(true);
    record(request, "release-after-quotes");
    releaseRead(heldPlan);
    // Only genuine successful completion of THIS original browser request proves late delivery.
    await expect.poll(() => readFinished || readFailed, { timeout: 15000, message: "The original dashboard browser request must settle after read release" }).toBe(true);
    const completed = await readWork!;
    expect(completed.transportSucceeded).toBe(true);
    expect(completed.status).toBe(200);
    expect(completed.successfulResult).toBe(true);
    expect(completed.freshCompletion).toBe(true);
    record(request, "successful-late-result", completed.status!);
    cloneResult = await page.evaluate(async () => {
      const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
      return host.__dashboardLateResponseObserver!.done;
    });
    expect(cloneResult.cloneFinished).toBe(true);
    expect(cloneResult.reason).toBe("complete");
    expect(cloneResult.bytes > 0 && cloneResult.bytes <= 8 * 1024 * 1024).toBe(true);
    const finalBinding = await page.evaluate(expected => {
      const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
      return host.__dashboardLateResponseObserver?.binding(expected);
    }, { url: request.url(), ...facts(request) });
    expect(finalBinding?.unique && finalBinding.exactRequest && !finalBinding.redirected).toBe(true);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15000 }).toBe("/quotes");
    await expect(page.getByRole("heading", { name: "Offerter", exact: true })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.dataset.dashboardLateResultNonce)).toBe(nonce);
  } catch (error) {
    failures.push(error);
  } finally {
    if (nonce !== undefined && !page.isClosed() && sameDocumentBeforeRelease === null) {
      sameDocumentBeforeRelease = await page.evaluate(value => document.documentElement.dataset.dashboardLateResultNonce === value, nonce).catch(() => null);
      quoteHeadingBeforeRelease = await page.getByRole("heading", { name: "Offerter", exact: true }).isVisible().catch(() => null);
    }
    try { if (heldPlan) releaseRead(heldPlan); } catch { failures.push(new Error("Late read release cleanup failed")); }
    if (readWork) {
      // Give released work a bounded chance to settle; close our own page on timeout and await it.
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([readWork, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Late read cleanup did not settle")), 15000);
        })]);
      } catch {
        failures.push(new Error("Late read cleanup did not settle successfully"));
        try { await page.close(); } catch { failures.push(new Error("Late read page cleanup failed")); }
        settleRead();
        await readWork;
      } finally { if (timer) clearTimeout(timer); }
    }
    if (observerInstalled) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const restored = await page.evaluate(() => {
          const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
          const observer = host.__dashboardLateResponseObserver;
          const owned = observer?.restore() ?? false;
          observer?.cancel();
          return owned;
        });
        if (!restored) failures.push(new Error("Late response fetch restoration failed"));
        cloneResult = await Promise.race([page.evaluate(async () => {
          const host = window as typeof window & { __dashboardLateResponseObserver?: ResponseObserver };
          const result = await host.__dashboardLateResponseObserver!.done;
          delete host.__dashboardLateResponseObserver;
          return result;
        }), new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Clone cleanup deadline")), 15000);
        })]);
        if (!cloneResult.cloneFinished) failures.push(new Error("Late response clone did not finish successfully"));
      } catch {
        failures.push(new Error("Late response clone cleanup failed"));
        // Closing only our own page destroys any outstanding page-scoped reader/task.
        try { if (!page.isClosed()) await page.close(); } catch { failures.push(new Error("Clone page cleanup failed")); }
      } finally { if (timer) clearTimeout(timer); }
    }
    page.off("request", onRequest);
    page.off("response", onResponse);
    page.off("requestfinished", onFinished);
    page.off("requestfailed", onFailed);
    try {
      await testInfo.attach("late-refresh-bounded-lifecycle", {
        body: Buffer.from(JSON.stringify({ lifecycle: lifecycle.slice(0, 64), omittedEvents: Math.max(0, lifecycle.length - 64), heldRequestId,
          sameDocumentBeforeRelease, quoteHeadingBeforeRelease, readFinished, readFailed, releasedBeforeDeadline: releasedAt > 0 && heldSince > 0 && releasedAt - heldSince < 15000,
          cloneFinished: cloneResult?.cloneFinished ?? false, cloneBytes: cloneResult?.bytes ?? 0, cloneReason: cloneResult?.reason ?? "unobserved" })),
        contentType: "application/json",
      });
    } catch { failures.push(new Error("Late read bounded attachment failed")); }
    try { armReadPlan(data.user.id, { quote_events: [{ outcome: "error" }] }); }
    catch { failures.push(new Error("Late read scenario restoration failed")); }
  }
  if (failures.length) throw new AggregateError(failures, "Late-result verification or awaited cleanup failed");
});

// Temporary private diagnostic. Neither setup nor reporting waits on the renderer.
const DASHBOARD_MOBILE_BOX_BUDGET_MS = 500;
const DASHBOARD_MOBILE_BOX_MAX_SAMPLES = 24;
const DASHBOARD_MOBILE_BOX_BINDING = "__kopplasDashboardMobileBoxDiagnosticV2";

function closedDashboardMobileBoxProjection(projection: unknown): string | undefined {
  if (!projection || typeof projection !== "object") return;
  const { version, truncated, samples } = projection as Record<string, unknown>;
  if (version !== 2 || typeof truncated !== "boolean" || !Array.isArray(samples)
    || samples.length < 2 || samples.length > DASHBOARD_MOBILE_BOX_MAX_SAMPLES) return;
  const checked = samples.map((sample: unknown, index: number) => {
    const phase = index === 0 ? "start" : "mutation";
    if (!Array.isArray(sample) || sample[0] !== phase) return null;
    const [, count, continuity, connected, hidden, busy, positiveLayout] = sample;
    if (sample.length === 2 && (count === "0" || count === "2+")) return [phase, count];
    if (sample.length === 7 && count === "1"
      && ["first", "previous", "seen", "new"].includes(continuity)
      && [connected, hidden, busy, positiveLayout].every(value => typeof value === "boolean")) return [
      phase, count, continuity, connected, hidden, busy, positiveLayout,
    ];
    return null;
  });
  if (checked.includes(null)) return;
  return JSON.stringify({ version, truncated, samples: checked });
}

function startDashboardMobileBoxObserver(page: Page, testInfo: TestInfo): () => void {
  const deadline = Date.now() + DASHBOARD_MOBILE_BOX_BUDGET_MS;
  const limit = performance.now() + DASHBOARD_MOBILE_BOX_BUDGET_MS;
  let active = true;
  let projection: string | undefined;
  const withinBudget = () => active && Date.now() < deadline && performance.now() < limit;
  const timer = setTimeout(() => { active = false; projection = undefined; }, DASHBOARD_MOBILE_BOX_BUDGET_MS);
  try {
    void page.exposeBinding(DASHBOARD_MOBILE_BOX_BINDING, (source, value: unknown) => {
      if (!withinBudget() || source.page !== page || source.frame !== page.mainFrame()) return;
      projection = closedDashboardMobileBoxProjection(value);
    }).then(() => {
      if (!withinBudget()) return;
      return page.evaluate(({ binding, expires, budget, maxSamples }) => {
        type Continuity = "first" | "previous" | "seen" | "new";
        type Sample = ["start" | "mutation", "0" | "2+"] | [
          "start" | "mutation", "1", Continuity, boolean, boolean, boolean, boolean,
        ];
        const remaining = Math.min(budget, expires - Date.now());
        if (remaining <= 0) return;
        const expiry = performance.now() + remaining;
        const profile = document.querySelectorAll('button[aria-label="Profil"]');
        if (profile.length !== 1 || profile[0].getAttribute("aria-expanded") !== "true") return;
        const deliver = (window as unknown as Record<string, unknown>)[binding];
        if (typeof deliver !== "function") return;
        const samples: Sample[] = [];
        let prior = new WeakSet<Element>();
        const seen = new WeakSet<Element>();
        let sawSingleton = false;
        const sample = (phase: Sample[0]) => {
          const matches = document.querySelectorAll('section[role="region"][aria-label="Offertpipeline"]');
          if (matches.length !== 1) {
            samples.push([phase, matches.length === 0 ? "0" : "2+"]);
            prior = new WeakSet<Element>();
            return;
          }
          const node = matches[0] as HTMLElement;
          const style = window.getComputedStyle(node);
          const continuity = !sawSingleton ? "first" : prior.has(node) ? "previous" : seen.has(node) ? "seen" : "new";
          samples.push([
            phase, "1", continuity, node.isConnected,
            node.closest('[hidden],[aria-hidden="true"]') !== null || style.display === "none" || style.visibility !== "visible",
            node.getAttribute("aria-busy") === "true",
            node.getClientRects().length > 0 && node.offsetWidth > 0 && node.offsetHeight > 0,
          ]);
          sawSingleton = true;
          seen.add(node);
          prior = new WeakSet<Element>([node]);
        };
        const observer = new MutationObserver(() => {
          try {
            if (performance.now() >= expiry || Date.now() >= expires) { stop(); return; }
            sample("mutation");
            const truncated = samples.length >= maxSamples;
            if (truncated) stop();
            if (profile[0].isConnected && profile[0].getAttribute("aria-expanded") === "false") {
              void Promise.resolve(deliver({ version: 2, truncated, samples: [...samples] })).catch(() => undefined);
            }
          } catch { stop(); }
        });
        function stop() {
          observer.disconnect();
          window.clearTimeout(expiryTimer);
        }
        const expiryTimer = window.setTimeout(stop, remaining);
        try {
          sample("start");
          observer.observe(document.documentElement, {
            subtree: true, childList: true, attributes: true,
            attributeFilter: ["role", "aria-label", "aria-busy", "hidden", "aria-hidden", "class", "style", "aria-expanded"],
          });
        } catch { stop(); }
      }, { binding: DASHBOARD_MOBILE_BOX_BINDING, expires: deadline, budget: DASHBOARD_MOBILE_BOX_BUDGET_MS, maxSamples: DASHBOARD_MOBILE_BOX_MAX_SAMPLES });
    }).catch(() => { projection = undefined; });
  } catch { projection = undefined; }
  return () => {
    const completed = withinBudget() ? projection : undefined;
    active = false;
    projection = undefined;
    clearTimeout(timer);
    try {
      if (completed) testInfo.annotations.push({ type: "dashboard-mobile-box-closed-v2", description: completed });
    } catch { /* Optional evidence cannot override the native result. */ }
  };
}
