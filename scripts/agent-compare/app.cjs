/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

// Capture only the ordinary seeded administrator UI. The caller owns the
// disposable app/database lifecycle; no database or auth shortcut exists here.
module.exports = async function captureApp(browser) {
  const scenario = require('./scenarios.cjs').get(process.env.TARGET);
  if (!['legacy-crm','legacy-kalkyl'].includes(scenario.recipe)) return require('./registered-app.cjs')(browser);
  const origin = "http://127.0.0.1:3000";
  const allowedOrigins = new Set([
    origin,
    "http://127.0.0.1:54321",
    "http://localhost:54321",
  ]);
  let context;
  let stage = "fixture";
  let blocked = false;
  let signedIn = false;
  try {
    const fixture = JSON.parse(readFileSync(path.join(process.cwd(),
      "tests/e2e/.auth/fixture.json"), "utf8"));
    const { adminA, tenantA, crm, acceptedJob, calc } = fixture;
    const required = process.env.TARGET === 'crm'
      ? [crm?.company?.id, crm?.company?.displayName, crm?.facilityId]
      : [acceptedJob?.jobId, acceptedJob?.quoteId, acceptedJob?.sentVersionId,
         calc?.id, calc?.sectionId, calc?.rowIds?.[0], calc?.rowIds?.[1]];
    if (![adminA?.email, adminA?.password, tenantA?.name, ...required]
      .every(value => typeof value === "string" && value.length > 0)) {
      throw new Error("fixture shape");
    }
    context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      deviceScaleFactor: 1,
      locale: "sv-SE",
      timezoneId: "Europe/Stockholm",
      reducedMotion: "reduce",
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    context.setDefaultTimeout(20000);
    context.setDefaultNavigationTimeout(30000);
    await context.route("**/*", async route => {
      let permitted = false;
      try { permitted = allowedOrigins.has(new URL(route.request().url()).origin) && (!signedIn || ["GET","HEAD"].includes(route.request().method())); }
      catch { /* malformed/external URLs fail closed */ }
      if (!permitted) {
        blocked = true;
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
    await context.routeWebSocket("**/*", socket => {
      blocked = true;
      socket.close();
    });
    const page = await context.newPage();
    require('./phase.cjs')('login');
    stage = "login";
    await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
    const submit = page.getByRole("button", { name: "Logga in", exact: true });
    await submit.waitFor({ state: "visible" });
    // Same hydration criterion as the protected ordinary-login E2E contract.
    // Never submit an unhydrated native GET form containing credentials.
    await page.waitForFunction(() => Array.from(document.querySelectorAll("button"))
      .some(el => el.textContent.trim() === "Logga in"
        && Object.keys(el).some(key => key.startsWith("__react"))),
    undefined, { timeout: 20000 });
    await page.getByLabel("E-post", { exact: true }).fill(adminA.email);
    await page.getByLabel("Lösenord", { exact: true }).fill(adminA.password);
    require('./phase.cjs')('login-submit');
    await submit.click();
    await page.waitForURL(url => url.origin === origin && url.pathname === "/dashboard");
    signedIn = true;

    if (process.env.TARGET === 'crm') {
      require('./phase.cjs')('crm-navigation');
      stage = "customers";
      await page.goto(`${origin}/customers`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "Kunder", exact: true, level: 1 })
        .waitFor({ state: "visible" });
      require('./phase.cjs')('crm-tenant');
      await page.waitForFunction(expected => {
        const tenant = document.querySelector('[data-testid="tenant-context"]');
        return tenant?.textContent.trim() === expected;
      }, tenantA.name, { timeout: 20000 });
      const selected = page.getByRole("checkbox", {
        name: `Välj ${crm.company.displayName}`, exact: true,
      });
      require('./phase.cjs')('crm-select');
      await selected.check();
      require('./phase.cjs')('crm-render');
      const facilities = page.getByRole("region", { name: "Anläggning", exact: true });
      await facilities.getByRole("button").first().waitFor({ state: "visible" });
      const summary = page.getByRole("region", { name: "Kundkort", exact: true });
      const name = crm.company.displayName;
      const title = summary.getByRole("heading", { level: 2 }).getByText(name, { exact: true });
      await title.waitFor({ state: "visible" });
      await summary.getByRole("heading", { name: "Grunduppgifter", exact: true }).waitFor({ state: "visible" });
      if (!await selected.isChecked() || page.url() !== `${origin}/customers` || blocked) {
        throw new Error("capture prerequisites");
      }
      await page.evaluate(async () => { await document.fonts.ready; });
      require('./phase.cjs')('crm-capture');
      stage = "capture";
      const png = await page.screenshot({ type: "png", animations: "disabled", fullPage: false });
      if (blocked) throw new Error("unexpected network");
      require('./phase.cjs')('crm-link');
      const href = "/customers/" + crm.company.id;
      const link = page.getByTestId("customers-table-body").getByRole("link", { name, exact: true });
      if (await link.getAttribute("href") !== href) throw new Error("customer link");
      await link.click();
      await page.waitForURL(origin + href);
      require('./phase.cjs')('crm-record');
      const heading = page.getByRole("heading", { level: 1, name, exact: true });
      await heading.waitFor({ state: "visible" });
      const back = page.getByRole("link", { name: "Tillbaka till kunder", exact: true });
      await back.waitFor({ state: "visible" });
      if (await back.getAttribute("href") !== "/customers" ||
          await page.getByTestId("tenant-context").innerText().then(s => s.trim()) !== tenantA.name ||
          await summary.count() !== 0 || blocked) throw new Error("record prerequisites");
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.getByText(/^Kundkort\s*·/i).evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
      const { expect } = require("@playwright/test");
      await expect(heading).toBeInViewport();
      for (const name of ["Grunduppgifter", "Kontakt"]) {
        await expect(page.getByRole("heading", { name, exact: true, level: 2 })).toBeInViewport();
      }
      require('./phase.cjs')('crm-record-capture');
      const detail = await page.screenshot({ type: "png", animations: "disabled", fullPage: false });
      if (blocked || page.url() !== origin + href) throw new Error("record capture");
      return { summary: png, detail };
    } else {
      require('./phase.cjs')('kalkyl-navigation');
      stage = "jobs";
      const { expect } = require("@playwright/test");
      await page.goto(`${origin}/jobs`, { waitUntil: "domcontentloaded" });
      require('./phase.cjs')('kalkyl-tenant');
      await page.waitForFunction(expected => {
        const tenant = document.querySelector('[data-testid="tenant-context"]');
        return tenant?.textContent.trim() === expected;
      }, tenantA.name, { timeout: 20000 });
      require('./phase.cjs')('kalkyl-select');
      const job = `/jobs/${acceptedJob.jobId}`;
      await page.locator(`a[data-testid="job-row"][href="${job}"]`).click();
      await page.waitForURL(origin + job);
      const tab = page.getByTestId("job-stage-calculation");
      await expect.poll(() => tab.evaluate(el => Object.keys(el).some(key => key.startsWith("__react")))).toBe(true);
      await tab.click();
      require('./phase.cjs')('kalkyl-render');
      const url = origin + job + "?tab=calculation";
      await page.waitForURL(url);
      require('./phase.cjs')('kalkyl-linkage');
      await expect(tab).toHaveAttribute("aria-current", "step");
      await expect(page.getByTestId("job-stage-quote")).toHaveAttribute("href",
        `/quotes/${acceptedJob.quoteId}/versions/${acceptedJob.sentVersionId}`);
      const panel = page.getByTestId("job-calculation-panel");
      await expect(panel).toBeVisible();
      await expect(panel.getByTestId("calculation-header").locator('input[name="id"]')).toHaveValue(calc.id);
      const section = panel.getByTestId("section-editor");
      await expect(section).toHaveCount(1);
      require('./phase.cjs')('kalkyl-rows');
      const forms = section.getByTestId("row-edit-form");
      await expect(forms).toHaveCount(2);
      for (const [index, id] of calc.rowIds.entries()) {
        const row = forms.nth(index);
        await expect(row.locator('input[name="id"]')).toHaveValue(id);
        await expect(row).toHaveAttribute("data-editor-ready", "true");
        await expect(row).toHaveAttribute("data-editor-protected", "false");
      }
      require('./phase.cjs')('kalkyl-section');
      // Each list item has sibling forms. Only the reorder form carries the section.
      const grips = section.getByTestId("row-grip");
      await expect(grips).toHaveCount(2);
      for (const [index, id] of calc.rowIds.entries()) {
        const grip = grips.nth(index);
        const item = grip.locator("xpath=ancestor::li[1]");
        await expect(item).toHaveAttribute("data-order-row", id);
        await expect(item.getByTestId("row-edit-form").locator('input[name="id"]')).toHaveValue(id);
        const reorder = grip.locator("xpath=ancestor::form[1]");
        await expect(reorder.locator('input[name="section_id"]')).toHaveValue(calc.sectionId);
        await expect(reorder.locator('input[name="calculation_id"]')).toHaveValue(calc.id);
      }
      require('./phase.cjs')('kalkyl-totals');
      await expect(panel.getByTestId("totals-summary").filter({visible:true})
        .getByTestId("summary-gross")).toHaveText("2750,00 kr");
      require('./phase.cjs')('kalkyl-viewport');
      await expect(grips.first()).toBeInViewport();
      require('./phase.cjs')('kalkyl-picker');
      const pickers = forms.locator('select[name="row_source_ref"]');
      await expect(pickers).toHaveCount(2);
      for (const picker of [pickers.first(), pickers.last()]) {
        await expect(picker.locator("option:checked")).toHaveText("Manuell rad (ingen källa)");
        await expect(picker).toBeInViewport();
      }
      await expect(section.getByText("Visa på offert", { exact: false }).first()).toBeInViewport();
      if (page.url() !== url || blocked) throw new Error("capture prerequisites");
      await page.evaluate(async () => { await document.fonts.ready; });
      require('./phase.cjs')('kalkyl-capture');
      stage = "capture";
      const png = await page.screenshot({ type: "png", animations: "disabled", fullPage: false });
      if (blocked) throw new Error("unexpected network");
      return png;
    }
  } catch {
    // Playwright errors can include input values. Never propagate raw errors.
    throw new Error(`App comparison capture failed (${stage})`);
  } finally {
    if (context) await context.close();
  }
};
