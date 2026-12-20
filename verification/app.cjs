"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

// Capture only the ordinary seeded administrator UI. The caller owns the
// disposable app/database lifecycle; no database or auth shortcut exists here.
module.exports = async function captureKalkyl(browser) {
  const origin = "http://127.0.0.1:3000";
  const allowedOrigins = new Set([
    origin,
    "http://127.0.0.1:54321",
    "http://localhost:54321",
  ]);
  let context;
  let stage = "fixture";
  let blocked = false;
  try {
    const fixture = JSON.parse(readFileSync(path.join(process.cwd(),
      "tests/e2e/.auth/fixture.json"), "utf8"));
    const { adminA, tenantA, acceptedJob, calc } = fixture;
    if (![adminA?.email, adminA?.password, tenantA?.name,
      acceptedJob?.jobId, acceptedJob?.quoteId, acceptedJob?.sentVersionId,
      calc?.id, calc?.customerId, calc?.sectionId, calc?.rowIds?.[0], calc?.rowIds?.[1]]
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
      try { permitted = allowedOrigins.has(new URL(route.request().url()).origin); }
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
    require('./phase.cjs')('job-overview');
    const overviewTab = page.getByTestId("job-stage-overview");
    await expect(overviewTab).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("job-members-panel")).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect(tab).toBeInViewport();
    const frame = () => page.screenshot({ type: "png", animations: "disabled", fullPage: false });
    const overview = await frame();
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
    const picker = pickers.first();
    const verifyLabel = async selector => {
      const shown = await picker.evaluate((el, selector) => {
        const field = el.closest("[title]");
        const label = el.selectedOptions[0]?.textContent;
        if (!field || !label || field.title !== label || !el.matches(selector)) return false;
        const after = getComputedStyle(field, "::after");
        return after.display === "block" && after.content === JSON.stringify(label);
      }, selector);
      if (!shown) throw new Error("label");
    };
    require('./phase.cjs')('kalkyl-hover');
    await picker.hover();
    await verifyLabel(":hover");
    const hover = await page.screenshot({type:"png",animations:"disabled",fullPage:false});
    require('./phase.cjs')('kalkyl-focus');
    await page.mouse.move(1,1);
    await picker.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(picker).toBeFocused();
    await verifyLabel(":focus-visible");
    const focus = await page.screenshot({type:"png",animations:"disabled",fullPage:false});
    if (page.url() !== url || blocked) throw new Error("editor changed");
    // Create a separate unlinked job only on the owned synthetic stack.
    require('./phase.cjs')('standalone-create');
    await page.goto(origin + "/jobs", {waitUntil:"domcontentloaded"});
    await expect(page.getByTestId("tenant-context")).toHaveText(tenantA.name);
    const create = page.getByTestId("new-job-button");
    await expect.poll(() => create.evaluate(el => Object.keys(el).some(key => key.startsWith("__react")))).toBe(true);
    await create.click();
    const form = page.getByTestId("new-job-form");
    await form.locator('select[name="customer_id"]').selectOption({value:calc.customerId});
    await form.locator('input[name="title"]').fill("Demo · Byta glödlampa");
    await form.getByRole("button", {name:"Skapa jobb", exact:true}).click();
    await page.waitForURL(u => u.origin === origin && /^[/]jobs[/][a-f0-9-]{36}$/.test(u.pathname) && u.pathname !== job);
    const standaloneUrl = page.url();
    require('./phase.cjs')('standalone-guide');
    await expect(page.getByTestId("job-workspace-header")).toContainText("Demo · Byta glödlampa");
    await expect(page.locator("#job-calculation-help")).toContainText("Jobbet är fristående");
    await expect(tab).toBeEnabled();
    await tab.press("Enter");
    const directory = page.getByRole("link", {name:"Öppna kalkyllistan", exact:true});
    await expect(directory).toBeFocused();
    await expect(directory).toHaveAttribute("href", "/calculations");
    await expect(overviewTab).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("job-calculation-panel")).toHaveCount(0);
    const standalone = await frame();
    if (page.url() !== standaloneUrl || blocked) throw new Error("standalone changed");
    return {png,hover,focus,overview,standalone};
  } catch {
    // Playwright errors can include input values. Never propagate raw errors.
    throw new Error(`Kalkyl comparison capture failed (${stage})`);
  } finally {
    if (context) await context.close();
  }
};
