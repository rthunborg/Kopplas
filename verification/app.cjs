"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

// Capture only the ordinary seeded administrator UI. The caller owns the
// disposable app/database lifecycle; no database or auth shortcut exists here.
module.exports = async function captureWorkOrders(browser) {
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

    require('./phase.cjs')('jobs-navigation');
    stage = "jobs";
    const { expect } = require("@playwright/test");
    await page.goto(`${origin}/jobs`, { waitUntil: "domcontentloaded" });
    require('./phase.cjs')('jobs-tenant');
    await page.waitForFunction(expected => {
      const tenant = document.querySelector('[data-testid="tenant-context"]');
      return tenant?.textContent.trim() === expected;
    }, tenantA.name, { timeout: 20000 });
    require('./phase.cjs')('jobs-select');
    const job = `/jobs/${acceptedJob.jobId}`;
    await page.locator(`a[data-testid="job-row"][href="${job}"]`).click();
    await page.waitForURL(origin + job);
    const mark = require('./phase.cjs');
    const capture = async (size) => {
      stage = size + '-tab';
      mark(stage);
      const tab = page.getByRole("tab", {name:"Arbetsorder", exact:true});
      await expect.poll(() => tab.evaluate(el => Object.keys(el).some(key => key.startsWith("__react")))).toBe(true);
      await expect(page.getByTestId("job-stage-overview")).toHaveAttribute("aria-current","step");
      await tab.click();
      const url = origin + job + "?tab=work-orders";
      await expect(page).toHaveURL(url);
      await expect(tab).toHaveAttribute("aria-selected","true");
      const panel = page.getByTestId("job-work-orders-panel");
      const pane = panel.getByTestId("work-order-pane");
      const button = name => panel.getByRole("button",{name,exact:true});
      const add = button("Ny arbetsorder");
      await expect(add).toBeEnabled();
      await expect(panel.getByText("Inga arbetsorder ännu.",{exact:true})).toBeVisible();
      await expect(pane).toHaveCount(0);
      const snap = async anchor => {
        await page.evaluate(async () => { await document.fonts.ready; });
        await anchor.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
        await expect(anchor).toBeInViewport();
        await expect(page).toHaveURL(url);
        if (blocked) throw Error("blocked");
        return page.screenshot({type:"png",animations:"disabled",fullPage:false});
      };
      const list = await snap(add);
      stage = size + "-create";
      mark(stage);
      await add.focus();
      await add.press("Enter");
      const title = pane.getByLabel("Rubrik",{exact:true});
      await expect(title).toBeFocused();
      await expect(title).toBeEditable();
      await expect(title).toHaveValue("");
      await expect(button("Skapa arbetsorder")).toBeEnabled();
      const create = await snap(title);
      stage = size + "-close";
      mark(stage);
      await button("Stäng arbetsorder").click();
      await expect(pane).toHaveCount(0);
      await expect(add).toBeEnabled();
      await expect(panel.getByText("Inga arbetsorder ännu.",{exact:true})).toBeVisible();
      await expect(page).toHaveURL(url);
      return {list,create};
    };
    const desktop = await capture("desktop");
    await page.setViewportSize({width:360,height:640});
    await page.goto(origin+"/jobs");
    await page.locator('a[data-testid="job-row"][href="'+job+'"]').click();
    await page.waitForURL(origin+job);
    const small = await capture("mobile");
    if (blocked) throw Error("blocked");
    return {...desktop,smallList:small.list,smallCreate:small.create};

  } catch {
    // Playwright errors can include input values. Never propagate raw errors.
    throw new Error(`Arbetsorder comparison capture failed (${stage})`);
  } finally {
    if (context) await context.close();
  }
};
