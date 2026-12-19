"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

// Capture only the ordinary seeded administrator UI. The caller owns the
// disposable app/database lifecycle; no database or auth shortcut exists here.
module.exports = async function captureCrm(browser) {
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
    const { adminA, tenantA, crm } = fixture;
    if (![adminA?.email, adminA?.password, tenantA?.name,
      crm?.company?.id, crm?.company?.displayName, crm?.facilityId, crm?.fileId]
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
    const mark = require('./phase.cjs');
    if (blocked) { mark('crm-record-network'); throw new Error("record capture"); }
    if (page.url() !== origin + href) { mark('crm-record-route'); throw new Error("record capture"); }
    const files = page.getByTestId("entity-file-panel");
    const upload = files.locator('form:has([data-testid="file-input"])');
    const owner = upload.locator('input[name="owner_id"]');
    mark('crm-files-owner');
    try {
      await expect(owner).toHaveValue(crm.company.id);
    } catch (error) {
      // Only after refusal. Distinguish missing/ambiguous targets without printing values.
      if (await files.count() !== 1) mark('crm-files-panel-count');
      else if (await owner.count() !== 1) mark('crm-files-owner-count');
      throw error;
    }
    await expect(upload.locator('input[name="owner_type"]')).toHaveValue("customer");
    mark('crm-files-archive');
    // The seeded company has one document. Verify its separate form without submitting it.
    const archive = files.locator('form:has([data-testid="archive-file"])');
    await expect(archive.locator('input[name="file_id"]')).toHaveValue(crm.fileId);
    await expect(archive.locator('input[name="owner_type"]')).toHaveValue("customer");
    await expect(archive.locator('input[name="owner_id"]')).toHaveValue(crm.company.id);
    mark('crm-files-scroll');
    await files.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
    mark('crm-files-viewport');
    await expect(files.getByRole("heading",{name:"Filer",exact:true})).toBeInViewport();
    mark('crm-files-capture');
    const appFiles = await page.screenshot({type:"png",animations:"disabled",fullPage:false});
    if (blocked) { mark('crm-files-network'); throw new Error("record changed"); }
    if (page.url() !== origin + href) { mark('crm-files-route'); throw new Error("record changed"); }
    mark('crm-record-complete');
    return { summary: png, detail, appFiles };
  } catch {
    // Playwright errors can include input values. Never propagate raw errors.
    throw new Error(`CRM comparison capture failed (${stage})`);
  } finally {
    if (context) {
      try { await context.close(); }
      catch { require('./phase.cjs')('crm-context-close'); throw new Error("CRM context cleanup failed"); }
    }
  }
};
