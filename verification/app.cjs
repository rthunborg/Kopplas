"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

// Capture only the ordinary seeded administrator UI. The caller owns the
// disposable app/database lifecycle; no database or auth shortcut exists here.
async function view(browser, scenario, SchedulingViewsHarness, bookingEditor, small) {
  const origin = "http://127.0.0.1:3000";
  const allowedOrigins = new Set([
    origin,
    "http://127.0.0.1:54321",
    "http://localhost:54321",
  ]);
  let context;
  let blocked = false;
  try {
    const fixture = JSON.parse(readFileSync(path.join(process.cwd(),
      "tests/e2e/.auth/fixture.json"), "utf8"));
    const {adminA, tenantA} = fixture;
    if (![adminA?.email, adminA?.password, tenantA?.name, tenantA?.id, scenario.assigneeIds[0], scenario.workRoleId]
      .every(x => typeof x === "string" && x.length) || scenario.tenantId !== tenantA.id ||
      scenario.actorUserId !== adminA.id) throw Error("fixture");
    context = await browser.newContext({
      viewport: small ? {width:360,height:640} : {width:1440,height:1000},
      hasTouch: small,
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
      const req = route.request();
      const save = req.method() === "POST" && (req.postData() || "").includes("editorReview");
      if (!permitted || save) {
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

    const mark = require("./phase.cjs");
    const { expect } = require("@playwright/test");
    const size = small ? "mobile" : "desktop";
    mark(size + "-schedule");
    await page.goto(origin + "/scheduling", {waitUntil:"domcontentloaded"});
    await expect(page.getByTestId("tenant-context")).toHaveText(tenantA.name);
    // Reuse AC4 navigation only. No fault injection, SQL or synthetic save in this page.
    const h = new SchedulingViewsHarness(page, bookingEditor);
    await h.settle();
    await h.open("Schema", "day", "2026-10-12");
    const editor = h.editor;
    const person = scenario.assigneeIds[0];
    let initialDesktop = false;
    const breadcrumb = phase => { if (initialDesktop) mark(phase); };
    const start = "2026-10-12T14:30", end = "2026-10-12T15:00";
    const snap = async () => {
      breadcrumb("desktop-snapshot-fonts");
      await page.evaluate(async () => { await document.fonts.ready; });
      breadcrumb("desktop-snapshot-scope");
      if (blocked || !await page.evaluate(() => document.fonts.check("14px Inter")) ||
          page.url() !== origin + "/scheduling") throw Error("scope");
      breadcrumb("desktop-snapshot-tenant");
      await expect(page.getByTestId("tenant-context")).toHaveText(tenantA.name);
      breadcrumb("desktop-screenshot");
      return page.screenshot({type:"png", animations:"disabled", fullPage:false});
    };
    let interval;
    if (small) {
      mark("mobile-interval");
      const workspace = page.getByTestId("scheduling-workspace");
      await expect(workspace.getByLabel("Datum", {exact:true})).toHaveValue("2026-10-12");
      await expect(workspace.getByLabel("Period", {exact:true})).toHaveValue("day");
      mark("mobile-agenda-shape");
      // The conflict-free seed has no rows. Its mobile grid can be zero-height.
      const agenda = workspace.locator('section[aria-label="Schema"] > [data-focus-instance="schema-agenda"][aria-label="Agenda"]');
      await expect(agenda).toHaveCount(1);
      await expect(agenda).toHaveCSS("display","grid");
      await expect(agenda).toHaveCSS("visibility","visible");
      await expect(agenda).toBeEmpty();
      mark("mobile-agenda-empty");
      await expect(workspace.getByText("Inga bokningar matchar perioden och filtren.",{exact:true})).toBeVisible();
      mark("mobile-trigger");
      await page.getByRole("button",{name:"Välj intervall",exact:true}).click();
      mark("mobile-dialog");
      const dlg = page.getByRole("dialog",{name:"Välj bokningsintervall"});
      await expect(dlg).toBeVisible();
      mark("mobile-start");
      await dlg.getByLabel("Intervall start").fill(start);
      mark("mobile-end");
      await dlg.getByLabel("Intervall slut").fill(end);
      mark("mobile-person");
      await dlg.getByLabel("Intervall person").selectOption(person);
      mark("mobile-focus");
      const open = dlg.getByRole("button",{name:"Öppna bokningseditor",exact:true});
      await open.focus();
      await expect(open).toBeInViewport();
      mark("mobile-snapshot");
      interval = await snap();
      mark("mobile-open");
      await open.click();
    } else {
      mark("desktop-slot");
      await h.filter("Person",person);
      const slot = h.slot("Schema",start,person,person);
      await expect(slot).toHaveAttribute("aria-disabled","false");
      await slot.click();
    }
    mark(size + "-editor");
    initialDesktop = !small;
    breadcrumb("desktop-fixture-labels");
    const shortPerson = scenario.assigneeIds[1];
    if (!shortPerson || shortPerson === person || scenario.assigneeLabels[1] !== "ida@a.test" ||
        !scenario.assigneeLabels[0].startsWith("booking-e2e-")) throw Error("labels");
    const close = editor.getByRole("button", {name:"Stäng",exact:true});
    const check = async (id = person) => {
      breadcrumb("desktop-visible");
      await expect(editor).toBeVisible();
      breadcrumb("desktop-start");
      await expect(editor.getByTestId("booking-start")).toHaveValue(start);
      breadcrumb("desktop-end");
      await expect(editor.getByTestId("booking-end")).toHaveValue(end);
      breadcrumb("desktop-assignee");
      await expect(editor.getByTestId("booking-assignee-option-" + id)).toBeChecked();
      breadcrumb("desktop-count");
      await expect(editor.locator('[data-testid^="booking-assignee-option-"]:checked')).toHaveCount(1);
      breadcrumb("desktop-unsent");
      await expect(editor.getByTestId("booking-unsent")).toBeVisible();
      const heading = editor.locator("h2");
      breadcrumb("desktop-time");
      await expect(heading).toContainText("14:30–15:00");
      breadcrumb("desktop-name");
      await expect(heading).toContainText(scenario.assigneeLabels[id === person ? 0 : 1]);
      breadcrumb("desktop-close-viewport");
      await expect(close).toBeInViewport({ratio:0.99});
      breadcrumb("desktop-close-trial");
      await close.click({trial:true});
      breadcrumb("desktop-fonts");
      await page.evaluate(async () => { await document.fonts.ready; });
      breadcrumb("desktop-geometry");
      const fit = await editor.evaluate(dialog => {
        const name = dialog.querySelector("h2 > span > span:first-child");
        const time = dialog.querySelector("h2 > span > span:last-child");
        const x = dialog.querySelector('button[aria-label="Stäng"]');
        if (!name || !time || !x || name === time) return false;
        const b = x.getBoundingClientRect();
        const a = name.getBoundingClientRect(), t = time.getBoundingClientRect();
        return dialog.scrollWidth === dialog.clientWidth && b.left - Math.max(a.right,t.right) >= 7 &&
          a.width > 0 && a.height > 0 && a.height <= 2 * parseFloat(getComputedStyle(name).lineHeight) + 1 &&
          t.width > 0 && t.height > 0 && time.scrollWidth <= time.clientWidth &&
          x.contains(document.elementFromPoint(b.left + b.width / 2,b.top + b.height / 2));
      });
      if (!fit) throw Error("heading geometry");
    };
    await check();
    breadcrumb("desktop-scroll");
    await editor.getByTestId("booking-start").scrollIntoViewIfNeeded();
    breadcrumb("desktop-start-viewport");
    await expect(editor.getByTestId("booking-start")).toBeInViewport();
    const initial = await snap();
    initialDesktop = false;
    mark(size + "-ready");
    await editor.getByTestId("booking-description").fill("Syntetisk bokning");
    await editor.getByTestId("booking-work-role").selectOption(scenario.workRoleId);
    await expect(editor.getByTestId("booking-availability")).toBeVisible();
    await expect(editor.getByTestId("booking-conflict-free")).toBeVisible();
    const save = editor.getByTestId("booking-save");
    await expect(save).toHaveText("Spara bokning");
    await expect(save).toBeEnabled();
    await editor.getByTestId("booking-close").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(save).toBeFocused();
    await expect(save).toBeInViewport({ratio:0.98});
    await check();
    await expect(save).toBeEnabled();
    await expect(editor.getByTestId("booking-conflict-free")).toBeVisible();
    const ready = await snap();
    mark(size + "-short");
    await editor.getByTestId("booking-assignee-option-" + person).uncheck();
    await editor.getByTestId("booking-assignee-option-" + shortPerson).check();
    await check(shortPerson);
    await expect(editor.getByTestId("booking-conflict-free")).toBeVisible();
    await expect(save).toBeEnabled();
    const short = await snap();
    mark(size + "-close");
    await close.click();
    await editor.getByTestId("booking-discard").click();
    await expect(editor).toHaveCount(0);
    await h.settle();
    if (blocked) throw Error("blocked");
    return {initial,ready,interval,short};
  } catch {
    throw Error("Binding or capture failed");
  } finally {
    if (context) await context.close();
    if (blocked) throw Error("Refused request");
  }
}

module.exports = async function capture(browser,scenario,Harness,fixture){
  const desk = await view(browser,scenario,Harness,fixture,false);
  const mobile = await view(browser,scenario,Harness,fixture,true);
  return {initial:desk.initial,ready:desk.ready,smallInterval:mobile.interval,
    smallInitial:mobile.initial,smallReady:mobile.ready,short:desk.short,smallShort:mobile.short};
};
