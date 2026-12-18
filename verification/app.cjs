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
      crm?.company?.id, crm?.company?.displayName, crm?.facilityId]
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
    await page.getByRole("heading", { name: "Kundkort", exact: true })
      .waitFor({ state: "visible" });
    if (!await selected.isChecked() || page.url() !== `${origin}/customers` || blocked) {
      throw new Error("capture prerequisites");
    }
    await page.evaluate(async () => { await document.fonts.ready; });
    require('./phase.cjs')('crm-capture');
    stage = "capture";
    const png = await page.screenshot({ type: "png", animations: "disabled", fullPage: false });
    if (blocked) throw new Error("unexpected network");
    return png;
  } catch {
    // Playwright errors can include input values. Never propagate raw errors.
    throw new Error(`CRM comparison capture failed (${stage})`);
  } finally {
    if (context) await context.close();
  }
};
