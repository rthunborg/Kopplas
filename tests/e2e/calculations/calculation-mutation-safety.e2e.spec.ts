/** 35.8-P P-6 essential real-app acceptance. Run only with configured production
 * server + local fixture; no mocked successful command or browser-side money engine.
 */
import { test, expect, type Page, type Locator, type TestInfo, type Request as BrowserRequest } from "@playwright/test";
import { readFileSync, writeSync } from "node:fs";
import path from "node:path";

// Attempt-local checkpoints only; absence is UNKNOWN, never a root-cause claim.
const stageLines = {
  "before-marked-setup": "E35_8_STAGE before-marked-setup FAIL\n",
  "login-open": "E35_8_STAGE login-open FAIL\n",
  "login-ready": "E35_8_STAGE login-ready FAIL\n",
  "login-submit": "E35_8_STAGE login-submit FAIL\n",
  "login-destination": "E35_8_STAGE login-destination FAIL\n",
  "create-page": "E35_8_STAGE create-page FAIL\n",
  "create-open": "E35_8_STAGE create-open FAIL\n",
  "create-input": "E35_8_STAGE create-input FAIL\n",
  "create-context-ready": "E35_8_STAGE create-context-ready FAIL\n",
  "create-submit": "E35_8_STAGE create-submit FAIL\n",
  "editor-destination": "E35_8_STAGE editor-destination FAIL\n",
  "editor-visible": "E35_8_STAGE editor-visible FAIL\n",
  "outside-setup": "E35_8_STAGE outside-setup FAIL\n",
} as const;
type Stage = keyof typeof stageLines;
const lastStage = new WeakMap<TestInfo, Stage>();
const emitted = new WeakSet<TestInfo>();
function mark(info: TestInfo, name: Stage) {
  try {
    if (typeof name === "string" && Object.hasOwn(stageLines, name)) lastStage.set(info, name);
  } catch { /* Observation cannot change the original test outcome. */ }
}
function emitFailure(info: TestInfo) {
  try {
    if (emitted.has(info)) return;
    const value = info.status;
    if (value !== "failed" && value !== "timedOut" && value !== "interrupted") return;
    emitted.add(info); // Claim once before any formatting/output attempt.
    const name = lastStage.get(info);
    const line = typeof name === "string" && Object.hasOwn(stageLines, name)
      ? stageLines[name] : stageLines["before-marked-setup"];
    writeSync(1, line); // Synchronous, bounded output: no callback or orphaned task.
  } catch { /* Missing/partial marker remains UNKNOWN; never rethrow or retry. */ }
}
// Metadata-only hook intentionally requests no fixtures.
test.afterEach(({}, info) => { emitFailure(info); });

const captureViewports = [{ width: 1280, height: 900 }, { width: 360, height: 640 }] as const;
type CaptureHost = "calculation-list" | "calculation-header" | "section-editor" | "row-editor" | "tax-settings" | "pre-quote-preview" | "calculation-totals";
type CaptureCondition = "confirmed" | "submitting" | "unconfirmed" | "stale" | "refused-unsent" | "late-draft" | "invalid" | "empty";
/** Attach the original viewport PNG bytes: the existing JSON reporter retains body.
 * Assertions run at each real viewport, before capture; resizing never creates a request. */
async function captureState(page: Page, testInfo: TestInfo, host: CaptureHost, condition: CaptureCondition,
  form: Locator, assertState: () => Promise<void>, currentViewportOnly = false) {
  const originalViewport = page.viewportSize();
  if (!originalViewport) throw new Error("Producer captures require a concrete viewport");
  try {
    for (const viewport of currentViewportOnly ? [originalViewport] : captureViewports) {
      if (!currentViewportOnly) await page.setViewportSize(viewport);
      const focus = condition === "empty" ? form.getByText("Inga rader ännu i den här sektionen.", { exact: true })
        : condition === "submitting" ? form.locator('button[type="submit"]')
        : condition === "invalid" || condition === "stale" ? form.getByRole("alert").first()
        : form.getByRole("status").first();
      // Header feedback and the actual title/save controls must share a usable frame.
      if (host === "calculation-header") {
        await form.scrollIntoViewIfNeeded();
        await form.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          window.scrollBy({ left: 0,
            top: bounds.top - (document.documentElement.clientHeight - bounds.height) / 2,
            behavior: "instant" });
        });
      } else await focus.scrollIntoViewIfNeeded();
      await expect(focus).toBeVisible();
      await assertState();
      const captureId = `35-8-p-${host}-${condition}-${viewport.width}x${viewport.height}`;
      const buffer = await page.screenshot({ fullPage: false });
      await testInfo.attach(captureId + ".png", { body: buffer, contentType: "image/png" });
      if (host === "calculation-header") {
        const geometry = await form.evaluate((element) => {
          const rect = (node: Element | null) => {
            if (!node) return null;
            const bounds = node.getBoundingClientRect();
            return { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom,
              width: bounds.width, height: bounds.height };
          };
          return {
            viewport: { width: window.innerWidth, height: window.innerHeight,
              clientWidth: document.documentElement.clientWidth, clientHeight: document.documentElement.clientHeight },
            scroll: { x: window.scrollX, y: window.scrollY },
            form: rect(element),
            header: rect(element.closest('[data-testid="calculation-header"]')),
            input: rect(element.querySelector('input[name="title"]')),
            save: rect(element.querySelector('button[type="submit"]')),
          };
        });
        await expect(form, `Header framing ${JSON.stringify(geometry)}`).toBeInViewport({ ratio: 1 });
        await expect(form.getByLabel("Titel", { exact: true })).toBeInViewport({ ratio: 1 });
        await expect(form.getByRole("button", { name: "Spara titel", exact: true })).toBeInViewport({ ratio: 1 });
        await expect.poll(() => form.evaluate((element) => {
          const input = element.querySelector('input[name="title"]');
          const save = element.querySelector('button[type="submit"]');
          const header = element.closest('[data-testid="calculation-header"]');
          if (!input || !save || !header) return null;
          const formBounds = element.getBoundingClientRect();
          const headerBounds = header.getBoundingClientRect();
          const viewportWidth = document.documentElement.clientWidth;
          const inside = (control: DOMRect, container: DOMRect) =>
            control.left >= container.left && control.right <= container.right;
          const inputBounds = input.getBoundingClientRect();
          const saveBounds = save.getBoundingClientRect();
          return {
            inputInContainer: inside(inputBounds, formBounds) && inside(inputBounds, headerBounds),
            inputInViewport: inputBounds.left >= 0 && inputBounds.right <= viewportWidth,
            saveInContainer: inside(saveBounds, formBounds) && inside(saveBounds, headerBounds),
            saveInViewport: saveBounds.left >= 0 && saveBounds.right <= viewportWidth,
          };
        })).toEqual({ inputInContainer: true, inputInViewport: true, saveInContainer: true, saveInViewport: true });
      }
    }
  } finally {
    if (!currentViewportOnly) await page.setViewportSize(originalViewport);
  }
}

interface Fixture { adminA: { email: string; password: string }; }
function fixture(): Fixture {
  return JSON.parse(readFileSync(path.join(process.cwd(), "tests/e2e/.auth/fixture.json"), "utf8"));
}
async function hydrated(locator: Locator) {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(el => new Promise<void>(resolve => {
    const tick = () => Object.keys(el).some(k => k.startsWith("__react")) ? resolve() : requestAnimationFrame(tick);
    tick();
  }));
}
async function signIn(page: Page, testInfo: TestInfo) {
  const account = fixture().adminA;
  mark(testInfo, "login-open");
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  mark(testInfo, "login-ready");
  await hydrated(submit);
  await page.getByLabel("E-post").fill(account.email);
  await page.getByLabel("Lösenord").fill(account.password);
  mark(testInfo, "login-submit");
  await submit.click();
  mark(testInfo, "login-destination");
  await expect(page).toHaveURL(/\/dashboard/);
  mark(testInfo, "outside-setup");
}
async function ownCalculation(page: Page, testInfo: TestInfo, reuseAuthenticated = false) {
  if (!reuseAuthenticated) await signIn(page,testInfo);
  mark(testInfo, "create-page");
  await page.goto("/calculations");
  const create = page.getByTestId("new-calculation");
  mark(testInfo, "create-open");
  await hydrated(create);
  await create.click();
  const form = page.getByTestId("new-calculation-form");
  const title = `Safety ${crypto.randomUUID()}`;
  mark(testInfo, "create-input");
  await form.getByLabel("Titel").fill(title);
  await form.getByRole("combobox", { name: "Kund", exact: true }).selectOption({ index: 1 });
  mark(testInfo, "create-context-ready");
  await expect(form).toHaveAttribute("data-editor-ready", "true");
  mark(testInfo, "create-submit");
  await form.getByRole("button", { name: "Skapa kalkyl" }).click();
  mark(testInfo, "editor-destination");
  await expect(page).toHaveURL(/\/calculations\/[a-f0-9-]+$/);
  mark(testInfo, "editor-visible");
  await expect(page.getByTestId("calculation-header")).toBeVisible();
  await expect(headerForm(page)).toHaveAttribute("data-editor-ready", "true");
  mark(testInfo, "outside-setup");
  return page.url();
}
function headerForm(page: Page) { return page.getByTestId("calculation-header").locator("form").first(); }

for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 900 }]) {
  test(`E35-8-T-unknown / confirmed: lost committed response retains original handle through remount (${viewport.width})`, async ({ page, context }, testInfo) => {
    await page.setViewportSize(viewport);
    const url = await ownCalculation(page,testInfo);
    const form = headerForm(page);
    const title = `Committed ${crypto.randomUUID()}`;
    await hydrated(form.getByLabel("Titel"));
    await form.getByLabel("Titel").fill(title);
    let intercepted = 0;
    let originalBody = "";
    let responseComplete!: () => void, responseFailed!: (error: unknown) => void;
    const responseCompleted = new Promise<void>((resolve, reject) => { responseComplete = resolve; responseFailed = reject; });
    void responseCompleted.catch(() => {}); // The original promise is awaited below and during cleanup.
    await page.route("**/calculations/**", async route => {
      const request = route.request();
      if (request.method() !== "POST" || !request.headers()["next-action"] || !request.postData()?.includes("operation_id") || intercepted) return route.continue();
      intercepted++;
      originalBody = request.postData() ?? "";
      // Forward the REAL mutation and wait for the server result before dropping
      // only its response. Independent reread below proves persistence separately.
      try {
        const original = await editorPostedRequest(request);
        expect(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(original.operationId) && original.title === title).toBe(true);
        await route.fetch();
        await captureState(page, testInfo, "calculation-header", "submitting", form, async () => {
          await expect(form.locator('button[type="submit"]')).toBeDisabled();
          await expect(form.getByLabel("Titel")).toHaveValue(title);
        }, true);
        await route.abort("failed");
        responseComplete();
      } catch (error) {
        responseFailed(error);
        await route.abort("failed").catch(() => {});
      }
    });
    try {
    await expect(form).toHaveAttribute("data-editor-ready", "true");
    await form.getByRole("button", { name: "Spara titel" }).click();
    await expect.poll(() => intercepted).toBe(1);
    await responseCompleted;
    expect(originalBody).toMatch(/operation[_-]?id/i);
    await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);
    await expect(form.getByRole("status")).toContainText(/obekräft|inte.*bekräft|okänt|osäkert/i);
    await captureState(page, testInfo, "calculation-header", "unconfirmed", form, async () => {
      await expect(form.getByRole("status")).toContainText(/obekräft|inte.*bekräft|okänt|osäkert/i);
      await expect(form.getByLabel("Titel")).toHaveValue(title);
      await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);
    }, true);
    // Another read sees the write but does not prove the operation to this form.
    const observer = await context.newPage();
    try {
      await observer.goto(url);
      await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(title);
    } finally { await observer.close(); }
    await page.unroute("**/calculations/**");
    await page.reload();
    const remounted = headerForm(page);
    await expect(remounted.getByLabel("Titel")).toHaveValue(title);
    await expect(remounted.getByText("Kalkylen har sparats.")).toHaveCount(0);
    // Reconciliation is explicit; remount/reconnect cannot submit a new write.
    await remounted.getByRole("button", { name: /kontrollera|stäm av/i }).click();
    await expect(remounted.getByRole("status")).toContainText(/sparats|bekräft/i);
    expect(intercepted).toBe(1);
    await captureState(page, testInfo, "calculation-header", "confirmed", remounted, async () => {
      await expect(remounted.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);
      await expect(remounted.getByLabel("Titel")).toHaveValue(title);
    }, true);
    } finally {
      await page.unroute("**/calculations/**");
      if (intercepted) await responseCompleted;
    }
  });
}

test("E35-8-T-stale: an original header decision cannot overwrite the other tab's confirmed edit", async ({ page, context }, testInfo) => {
  const url = await ownCalculation(page,testInfo);
  const other = await context.newPage();
  try {
    await other.goto(url);
    const stale = headerForm(page);
    const fresh = headerForm(other);
    await hydrated(fresh.getByLabel("Titel"));
    await expect(fresh).toHaveAttribute("data-editor-ready", "true");
    await expect(stale).toHaveAttribute("data-editor-ready", "true");
    await stale.getByLabel("Titel").fill("Retained unsent old decision");
    const winner = `Newer ${crypto.randomUUID()}`;
    await fresh.getByLabel("Titel").fill(winner);
    await fresh.getByRole("button", { name: "Spara titel" }).click();
    await expect(fresh.getByRole("status")).toContainText(/sparats/);
    await stale.getByRole("button", { name: "Spara titel" }).click();
    await expect(stale.getByText("Kalkylen har sparats.")).toHaveCount(0);
    await expect(stale.getByRole("alert")).toHaveText("Åtgärden kunde inte slutföras på grund av en konflikt. Försök igen.");
    await expect(stale.getByLabel("Titel")).toHaveValue("Retained unsent old decision");
    await other.reload();
    await expect(headerForm(other).getByLabel("Titel")).toHaveValue(winner);
    await captureState(page, testInfo, "calculation-header", "stale", stale, async () => {
      await expect(stale.getByRole("alert")).toHaveText("Åtgärden kunde inte slutföras på grund av en konflikt. Försök igen.");
      await expect(stale.getByLabel("Titel")).toHaveValue("Retained unsent old decision");
      await expect(stale.getByText("Kalkylen har sparats.")).toHaveCount(0);
    });
  } finally { await other.close(); }
});


test("E35-8-T-late-result: original A cannot reset or save later unsent draft B",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo);const form=headerForm(page);await expect(form).toHaveAttribute("data-editor-ready","true");
  const saved=`A ${crypto.randomUUID()}`,later=`B ${crypto.randomUUID()}`;await form.getByLabel("Titel").fill(saved);
  let release!:()=>void;const released=new Promise<void>(resolve=>release=resolve);let held=false, posts=0;
  await page.route("**/calculations/**",async route=>{if(route.request().method()!=="POST"||!route.request().headers()["next-action"]||!route.request().postData()?.includes("operation_id"))return route.continue();posts++;if(held)return route.continue();held=true;const response=await route.fetch();await released;await route.fulfill({response});});
  try{await form.getByRole("button",{name:"Spara titel"}).click();await expect.poll(()=>held).toBe(true);await expect(form.getByRole("button",{name:"Spara titel"})).toBeDisabled();await form.evaluate(el=>(el as HTMLFormElement).requestSubmit());await form.getByLabel("Titel").fill(later);}
  finally{release();}
  await expect(form.getByRole("status")).toContainText(/nya ändringar.*inte sparade/i);await expect(form.getByLabel("Titel")).toHaveValue(later);expect(posts).toBe(1);await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);
  const observer=await context.newPage();try{await observer.goto(url);await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(saved);}finally{await observer.close();}
  await captureState(page,testInfo,"calculation-header","late-draft",form,async()=>{
    await expect(form.getByRole("status")).toContainText(/nya ändringar.*inte sparade/i);await expect(form.getByLabel("Titel")).toHaveValue(later);await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);
  });
});

test("E35-8-T-connection-required / submitting / error-retry: unsent draft survives reconnect without automatic replay",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo);const form=headerForm(page);await expect(form).toHaveAttribute("data-editor-ready","true");const draft=`Offline ${crypto.randomUUID()}`;await form.getByLabel("Titel").fill(draft);
  await context.setOffline(true);try{await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("status")).toContainText(/inte skickade/i);await expect(form.getByLabel("Titel")).toHaveValue(draft);await captureState(page,testInfo,"calculation-header","refused-unsent",form,async()=>{await expect(form.getByRole("status")).toContainText(/inte skickade/i);await expect(form.getByLabel("Titel")).toHaveValue(draft);});}finally{await context.setOffline(false);}
  const observer=await context.newPage();try{await observer.goto(url);await expect(headerForm(observer).getByLabel("Titel")).not.toHaveValue(draft);}finally{await observer.close();}
  await expect(form).toHaveAttribute("data-editor-ready","true");
  await form.getByLabel("Titel").fill("   ");await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("alert")).toBeVisible();
  await captureState(page,testInfo,"calculation-header","invalid",form,async()=>{await expect(form.getByRole("alert")).toBeVisible();await expect(form.getByLabel("Titel")).toHaveValue("   ");});
  await form.getByLabel("Titel").fill(draft);await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByText("Kalkylen har sparats.")).toBeVisible();
});

test("P-6 CalculationList: lost create response recovers the same target after remount",async({page,context},testInfo)=>{
  await signIn(page,testInfo);mark(testInfo,"create-page");await page.goto("/calculations");mark(testInfo,"create-open");await hydrated(page.getByTestId("new-calculation"));await page.getByTestId("new-calculation").click();const form=page.getByTestId("new-calculation-form");mark(testInfo,"create-context-ready");await expect(form).toHaveAttribute("data-editor-ready","true");mark(testInfo,"outside-setup");const title=`Lost create ${crypto.randomUUID()}`;await form.getByLabel("Titel").fill(title);await form.getByRole("combobox",{name:"Kund",exact:true}).selectOption({index:1});
  const loss=await loseResponse(page,"**/calculations",async()=>captureState(page,testInfo,"calculation-list","submitting",form,async()=>{await expect(form.locator('button[type="submit"]')).toBeDisabled();await expect(form.getByLabel("Titel")).toHaveValue(title);}));
  try {
    await form.getByRole("button",{name:"Skapa kalkyl"}).click();await expect.poll(loss.count).toBe(1);await loss.completed;await expect(form.getByRole("status")).toContainText(/obekräftat/i);
    await captureState(page,testInfo,"calculation-list","unconfirmed",form,async()=>{await expect(form.getByRole("status")).toContainText(/obekräftat/i);await expect(form.getByLabel("Titel")).toHaveValue(title);});
    await loss.remove();await page.reload();await page.getByTestId("new-calculation").click();const remounted=page.getByTestId("new-calculation-form");await remounted.getByRole("button",{name:"Kontrollera resultat"}).click();
    const resultLink=remounted.getByRole("link",{name:"Öppna bekräftat resultat"});await expect(resultLink).toBeVisible();
    const target=await resultLink.getAttribute("href");if(!target)throw new Error("Missing confirmed calculation target");
    const observer=await context.newPage();try{await observer.goto(target);await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(title);}finally{await observer.close();}
    await captureState(page,testInfo,"calculation-list","confirmed",remounted,async()=>{await expect(remounted.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await expect(resultLink).toBeVisible();});
    await remounted.getByRole("link",{name:"Öppna bekräftat resultat"}).click();await expect(headerForm(page).getByLabel("Titel")).toHaveValue(title);
  } finally { await loss.remove(); }
});

/** Settle owned cleanup without hiding a primary failure or continuing a failed journey. */
async function withProducerCleanup(run: () => Promise<void>, cleanup: () => Promise<void>) {
  let failed = false, primary: unknown;
  try { await run(); } catch (error) { failed = true; primary = error; }
  try { await cleanup(); }
  catch (error) {
    if (failed && error === primary) throw primary; // remove() can rethrow the same settled operation failure.
    if (failed) throw new AggregateError([primary, error], "Producer journey and cleanup failed");
    throw error;
  }
  if (failed) throw primary;
}

for(const host of ["section","row","tax","quote"] as const){
  test(`P-6 ${host}: real lost response retains separate identity and explicit proof recovery`,async({page,context},testInfo)=>{
    const originalViewport = page.viewportSize();
    if (host === "quote" && !originalViewport) throw new Error("Producer quote requires a concrete viewport");
    await withProducerCleanup(async () => {
      for (const [journey, viewport] of (host === "quote" ? captureViewports : [null]).entries()) {
        if (viewport) await page.setViewportSize(viewport);
        // A fresh calculation/quote per viewport, using the same authenticated context.
        const url=await ownCalculation(page,testInfo,journey > 0);await addSection(page);
        if(host==="section"){
          const emptySection=page.getByTestId("section-editor").first();
          await captureState(page,testInfo,"section-editor","empty",emptySection,async()=>{
            await expect(emptySection.getByText("Inga rader ännu i den här sektionen.",{exact:true})).toBeVisible();
            await expect(emptySection.getByTestId("row-edit-form")).toHaveCount(0);
            await expect(emptySection.getByLabel("Sektionstitel",{exact:true})).toHaveValue("Safety section");
          });
        }
        await addRow(page);
        if(host==="quote"){const tax=page.getByTestId("tax-document-settings").locator("form");await expect(tax).toHaveAttribute("data-editor-ready","true");await tax.getByRole("button",{name:"Spara skatte- och momsuppgifter"}).click();await expect(tax.getByRole("status")).toContainText(/sparats/);await page.getByTestId("create-quote").filter({visible:true}).click();}
        const form=host==="section"?page.getByTestId("section-editor").first().locator("form").filter({has:page.getByRole("button",{name:"Spara sektion"})}):host==="row"?page.getByTestId("row-edit-form").first():host==="tax"?page.getByTestId("tax-document-settings").locator("form"):page.getByTestId("pre-quote-preview").locator("form");
        await expect(form).toHaveAttribute("data-editor-ready","true");const value=`Uncertain ${host} ${crypto.randomUUID()}`;
        if(host==="section")await form.getByLabel("Sektionstitel").fill(value);if(host==="row")await form.getByLabel("Etikett (visas i offert)").fill(value);
        const captureHost:CaptureHost=host==="section"?"section-editor":host==="row"?"row-editor":host==="tax"?"tax-settings":"pre-quote-preview";
        const assertValues=async()=>{if(host==="section")await expect(form.getByLabel("Sektionstitel")).toHaveValue(value);if(host==="row")await expect(form.getByLabel("Etikett (visas i offert)")).toHaveValue(value);if(host==="tax")await expect(form.getByLabel("Momshantering")).toHaveValue("STANDARD_VAT_25");if(host==="quote")await expect(form.getByTestId("confirm-create-quote-version")).toBeVisible();};
        const button=host==="quote"?form.getByTestId("confirm-create-quote-version"):form.getByRole("button",{name:host==="section"?"Spara sektion":host==="row"?"Spara rad":"Spara skatte- och momsuppgifter"});
        const loss=await loseResponse(page,"**/calculations/**",async()=>captureState(page,testInfo,captureHost,"submitting",form,async()=>{await expect(form.locator('button[type="submit"]')).toBeDisabled();await assertValues();},host==="quote"));
        await withProducerCleanup(async () => {
          await button.click();await expect.poll(loss.count).toBe(1);await loss.completed;await expect(form.getByRole("status")).toContainText(/obekräftat/i);
          await captureState(page,testInfo,captureHost,"unconfirmed",form,async()=>{await expect(form.getByRole("status")).toContainText(/obekräftat/i);await assertValues();},host==="quote");
          // Neighboring header form is never confirmed by this operation.
          await expect(headerForm(page).getByText("Kalkylen har sparats.")).toHaveCount(0);
          await form.getByRole("button",{name:"Kontrollera resultat"}).click();await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await loss.remove();
          if(host==="quote"){
            const resultLink=form.getByRole("link",{name:"Öppna bekräftat resultat"}),target=await resultLink.getAttribute("href");if(!target)throw new Error("Missing confirmed quote target");
            const observer=await context.newPage();await withProducerCleanup(async()=>{if(viewport)await observer.setViewportSize(viewport);await observer.goto(target);await expect(observer).toHaveURL(/\/quotes\/[^/]+\/versions\/[^/]+$/);},async()=>{await observer.close();});
            await captureState(page,testInfo,captureHost,"confirmed",form,async()=>{await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await expect(resultLink).toBeVisible();},true);
            await form.getByRole("link",{name:"Öppna bekräftat resultat"}).click();await expect(page).toHaveURL(/\/quotes\/[^/]+\/versions\/[^/]+$/);
          }
          else {
            const observer=await context.newPage();try{await observer.goto(url);if(host==="section")await expect(observer.getByLabel("Sektionstitel").first()).toHaveValue(value);if(host==="row")await expect(observer.getByLabel("Etikett (visas i offert)").first()).toHaveValue(value);if(host==="tax")await expect(observer.getByLabel("Momshantering")).toHaveValue("STANDARD_VAT_25");}finally{await observer.close();}
            await captureState(page,testInfo,captureHost,"confirmed",form,async()=>{await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await assertValues();});
          }
        }, async () => { await loss.remove(); });
      }
    }, async () => {
      if (host === "quote" && originalViewport) await page.setViewportSize(originalViewport);
    });
  });
}
async function addSection(page:Page){await page.getByTestId("add-section").click();const form=page.getByTestId("add-section-form");await expect(form).toHaveAttribute("data-editor-ready","true");await form.getByLabel("Sektionstitel").fill("Safety section");await form.getByRole("button",{name:"Skapa sektion"}).click();await expect(page.getByTestId("section-editor")).toHaveCount(1);}
async function addRow(page:Page){await page.getByTestId("add-row").click();const form=page.getByTestId("row-create-form");await expect(form).toHaveAttribute("data-editor-ready","true");await form.getByRole("textbox",{name:"Antal",exact:true}).fill("1");await form.getByRole("textbox",{name:"Enhet",exact:true}).fill("h");await form.getByLabel("Kostnad (kr)").fill("20");await form.getByLabel("Pris (kr)").fill("100");await form.getByLabel("Moms (%)").fill("25");await form.getByRole("button",{name:"Lägg till rad",exact:true}).click();await expect(page.getByTestId("row-edit-form")).toHaveCount(1);}
async function loseResponse(page:Page,pattern:string,beforeLoss?:()=>Promise<void>){
  let count=0,complete!:()=>void,fail!:(error:unknown)=>void;
  const completed=new Promise<void>((resolve,reject)=>{complete=resolve;fail=reject;});
  void completed.catch(()=>{}); // Await the original promise in the body and cleanup.
  const handler:Parameters<Page["route"]>[1]=async route=>{
    if(route.request().method()!=="POST"||!route.request().headers()["next-action"]||count||!route.request().postData()?.includes("operation_id"))return route.continue();
    count++;
    try{await route.fetch();await beforeLoss?.();await route.abort("failed");complete();}
    catch(error){fail(error);await route.abort("failed").catch(()=>{});}
  };
  await page.route(pattern,handler);
  return{count:()=>count,completed,remove:async()=>{try{if(count)await completed;}finally{await page.unroute(pattern,handler);}}};
}
// Full downstream seventeen-state presentation acceptance remains separately owned.


async function editorPostedFields(request: BrowserRequest) {
  const parsed=await new Request("http://localhost",{method:"POST",headers:{"content-type":request.headers()["content-type"]??""},body:request.postData()??""}).formData();
  const field=(name:string)=>{const found=[...parsed].find(([key])=>key===name||key.endsWith(`_${name}`));if(!found||typeof found[1]!=="string")throw new Error(`Missing actual editor field ${name}`);return found[1];};
  return field;
}
async function editorPostedRequest(request: BrowserRequest) {
  const field=await editorPostedFields(request);
  return {operationId:field("operation_id"),expected:JSON.parse(field("expected")),title:field("title")};
}

for (const viewport of captureViewports) {
test(`P-6 same-mounted committed reconciliation refreshes totals without saving or rebinding a later row draft (${viewport.width}x${viewport.height})`,async({page,context},testInfo)=>{
  await page.setViewportSize(viewport);
  const url=await ownCalculation(page,testInfo);await addSection(page);await addRow(page);
  const form=page.getByTestId("row-edit-form"),summary=page.getByTestId("totals-summary").filter({visible:true});
  await expect(form).toHaveAttribute("data-editor-ready","true");
  await expect(summary.getByTestId("summary-net")).toContainText("100,00");
  const mount=await form.elementHandle();if(!mount)throw new Error("Missing mounted row editor");
  const writes:BrowserRequest[]=[];
  const record=(request:BrowserRequest)=>{if(request.method()==="POST"&&request.headers()["next-action"]&&request.postData()?.includes("operation_id"))writes.push(request);};
  page.on("request",record);
  const loss=await loseResponse(page,"**/calculations/**");
  const observer=await context.newPage();
  let checkRequested=false,checkHeld=false,releaseCheck!:()=>void,checkComplete!:()=>void,checkFailed!:(error:unknown)=>void;
  const released=new Promise<void>(resolve=>releaseCheck=resolve);
  const checked=new Promise<void>((resolve,reject)=>{checkComplete=resolve;checkFailed=reject;});void checked.catch(()=>{});
  const holdCheck:Parameters<Page["route"]>[1]=async route=>{
    const request=route.request();
    if(checkRequested||request.method()!=="POST"||!request.headers()["next-action"]||request.postData()?.includes("operation_id"))return route.continue();
    checkRequested=true;
    try{const response=await route.fetch();checkHeld=true;await released;await route.fulfill({response});checkComplete();}
    catch(error){checkFailed(error);await route.abort("failed").catch(()=>{});}
  };
  await withProducerCleanup(async()=>{
    await form.getByLabel("Pris (kr)",{exact:true}).fill("120");await form.getByRole("button",{name:"Spara rad",exact:true}).click();
    await expect.poll(loss.count).toBe(1);await loss.completed;
    await expect(form.getByRole("status")).toContainText(/obekräftat/i);expect(writes).toHaveLength(1);
    const original=await editorPostedFields(writes[0]!);
    const expected=JSON.parse(original("expected"));expect(original("unit_sell_kronor")).toBe("120");expect(expected.row.unit_sell_ore).toBe(10000);
    // The actual committed write is visible elsewhere while this original
    // mounted projection still shows the pre-write total.
    await observer.goto(url);await expect(observer.getByTestId("row-edit-form").getByLabel("Pris (kr)",{exact:true})).toHaveValue("120,00");
    await expect(summary.getByTestId("summary-net")).toContainText("100,00");
    await loss.remove();await page.route("**/calculations/**",holdCheck);
    await form.getByRole("button",{name:"Kontrollera resultat",exact:true}).click();await expect.poll(()=>checkHeld).toBe(true);
    await form.getByLabel("Pris (kr)",{exact:true}).fill("130");releaseCheck();await checked;
    await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);
    await expect(summary.getByTestId("summary-net")).toContainText("120,00");
    await expect(summary.getByTestId("summary-gross")).toContainText("150,00");
    await expect(form.getByLabel("Pris (kr)",{exact:true})).toHaveValue("130");
    await expect(form.getByTestId("row-saved")).toHaveCount(0);
    expect(await mount.evaluate(node=>node.isConnected)).toBe(true);expect(page.url()).toBe(url);expect(writes).toHaveLength(1);
    // The phone summary is below the tall row form. Record two original viewport
    // frames at this same checkpoint; scrolling never submits or reloads the editor.
    const assertRecovered = async () => {
      await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);
      await expect(form.getByLabel("Pris (kr)",{exact:true})).toHaveValue("130");
      await expect(form.getByTestId("row-saved")).toHaveCount(0);
      await expect(summary.getByTestId("summary-net")).toContainText("120,00");
      await expect(summary.getByTestId("summary-gross")).toContainText("150,00");
      expect(await mount.evaluate(node=>node.isConnected)).toBe(true);expect(page.url()).toBe(url);expect(writes).toHaveLength(1);
    };
    await captureState(page,testInfo,"row-editor","late-draft",form,async()=>{
      const price=form.getByLabel("Pris (kr)",{exact:true});
      await price.scrollIntoViewIfNeeded();await expect(price).toBeInViewport({ratio:1});
      await assertRecovered();
    },true);
    await captureState(page,testInfo,"calculation-totals","confirmed",form,async()=>{
      await summary.scrollIntoViewIfNeeded();
      await expect(summary.getByTestId("summary-net")).toBeInViewport({ratio:1});
      await expect(summary.getByTestId("summary-gross")).toBeInViewport({ratio:1});
      await assertRecovered();
    },true);
    // Only this explicit next Save issues another operation. Draft B must keep
    // its original row facts, not silently adopt the refreshed committed A.
    await form.getByRole("button",{name:"Spara rad",exact:true}).click();
    await expect(form.getByRole("alert")).toHaveText("Åtgärden kunde inte slutföras på grund av en konflikt. Försök igen.");
    await expect(form.getByLabel("Pris (kr)",{exact:true})).toHaveValue("130");await expect(form.getByTestId("row-saved")).toHaveCount(0);
    expect(writes).toHaveLength(2);const later=await editorPostedFields(writes[1]!);
    expect(later("operation_id")).not.toBe(original("operation_id"));expect(later("unit_sell_kronor")).toBe("130");expect(JSON.parse(later("expected"))).toEqual(expected);
    await observer.goto(url);await expect(observer.getByTestId("totals-summary").filter({visible:true}).getByTestId("summary-net")).toContainText("120,00");
  },async()=>{
    releaseCheck();page.off("request",record);
    await withProducerCleanup(async()=>{if(checkRequested)await checked;},async()=>{
      const cleanup=await Promise.allSettled([page.unroute("**/calculations/**",holdCheck),loss.remove(),mount.dispose(),observer.close()]);
      const failures=cleanup.filter((result):result is PromiseRejectedResult=>result.status==="rejected").map(result=>result.reason);
      if(failures.length)throw new AggregateError(failures,"Recovered-save owned cleanup failed");
    });
  });
});
}

test("P-6 explicit original retry preserves later draft through reconcile and the next fresh submission",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo),form=headerForm(page);await expect(form).toHaveAttribute("data-editor-ready","true");
  const a=`Original ${crypto.randomUUID()}`,b1=`During check ${crypto.randomUUID()}`,b2=`After check ${crypto.randomUUID()}`;
  const writes:Awaited<ReturnType<typeof editorPostedRequest>>[]=[];let lost=false,holdCheck=false,checkHeld=false;
  let releaseCheck!:()=>void;const released=new Promise<void>(resolve=>releaseCheck=resolve);
  await page.route("**/calculations/**",async route=>{
    const request=route.request();if(request.method()!=="POST"||!request.headers()["next-action"])return route.continue();
    if(request.postData()?.includes("operation_id")){writes.push(await editorPostedRequest(request));if(!lost){lost=true;return route.abort("failed");}return route.continue();}
    if(holdCheck){const response=await route.fetch();checkHeld=true;await released;return route.fulfill({response});}return route.continue();
  });
  await form.getByLabel("Titel").fill(a);await form.getByRole("button",{name:"Spara titel"}).click();
  await expect(form.getByRole("status")).toContainText(/obekräftat/i);expect(writes).toHaveLength(1);
  holdCheck=true;await form.getByRole("button",{name:"Kontrollera resultat"}).click();await expect.poll(()=>checkHeld).toBe(true);
  await form.getByLabel("Titel").fill(b1);releaseCheck();await expect(form.getByRole("status")).toContainText(/fortfarande obekräftat/i);
  await form.getByLabel("Titel").fill(b2);await form.getByRole("button",{name:"Försök samma åtgärd igen"}).click();
  await expect(form.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await expect(form.getByLabel("Titel")).toHaveValue(b2);
  expect(writes).toHaveLength(2);expect(writes[1]).toEqual(writes[0]);expect(writes[1]?.title).toBe(a);
  const observer=await context.newPage();try{
    await observer.goto(url);await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(a);
    await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("alert")).toHaveText("Åtgärden kunde inte slutföras på grund av en konflikt. Försök igen.");await expect(form.getByLabel("Titel")).toHaveValue(b2);
    expect(writes).toHaveLength(3);expect(writes[2]?.title).toBe(b2);expect(writes[2]?.operationId).not.toBe(writes[0]?.operationId);
    await observer.reload();await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(a);
    // B was already unsent while A completed. Keep its old binding until an
    // explicit reread/new decision, rather than silently adopting A or newer C.
    await page.reload();const fresh=headerForm(page);await expect(fresh).toHaveAttribute("data-editor-ready","true");await fresh.getByLabel("Titel").fill(b2);await fresh.getByRole("button",{name:"Spara titel"}).click();await expect(fresh.getByText("Kalkylen har sparats.")).toBeVisible();
    expect(writes).toHaveLength(4);expect(writes[3]?.operationId).not.toBe(writes[2]?.operationId);await observer.reload();await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(b2);
  }finally{releaseCheck();await observer.close();}
});

test("P-6 remount permits only matching reentered business request with original expected binding",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo),form=headerForm(page);await expect(form).toHaveAttribute("data-editor-ready","true");
  const original=`Reenter ${crypto.randomUUID()}`,later=`Different ${crypto.randomUUID()}`;let dropped=false;
  const writes:Awaited<ReturnType<typeof editorPostedRequest>>[]=[];
  await page.route("**/calculations/**",async route=>{const request=route.request();if(request.method()!=="POST"||!request.headers()["next-action"]||!request.postData()?.includes("operation_id"))return route.continue();writes.push(await editorPostedRequest(request));if(!dropped){dropped=true;return route.abort("failed");}return route.continue();});
  await form.getByLabel("Titel").fill(original);await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("status")).toContainText(/obekräftat/i);
  await page.reload();const remounted=headerForm(page);await expect(remounted).toHaveAttribute("data-editor-ready","true");
  await remounted.getByRole("button",{name:"Kontrollera resultat"}).click();await expect(remounted.getByRole("status")).toContainText(/samma ursprungliga uppgifter/i);
  await remounted.getByLabel("Titel").fill(later);await remounted.getByRole("button",{name:"Spara titel"}).click();await expect(remounted.getByRole("status")).toContainText(/matchar inte/i);expect(writes).toHaveLength(1);
  await remounted.getByLabel("Titel").fill(original);await remounted.getByRole("button",{name:"Spara titel"}).click();await expect(remounted.getByRole("status")).toContainText(/Underlaget matchar den ursprungliga/i);expect(writes).toHaveLength(1);
  await remounted.getByLabel("Titel").fill(later);await remounted.getByRole("button",{name:"Försök samma åtgärd igen"}).click();await expect(remounted.getByRole("status")).toContainText(/ursprungliga.*bekräftad/i);await expect(remounted.getByLabel("Titel")).toHaveValue(later);
  expect(writes).toHaveLength(2);expect(writes[1]).toEqual(writes[0]);
  const observer=await context.newPage();try{await observer.goto(url);await expect(headerForm(observer).getByLabel("Titel")).toHaveValue(original);}finally{await observer.close();}
});

for(const refusal of ["offline","unresolved-scope","storage-read","storage-write"] as const){
  test(`P-6 pre-dispatch ${refusal} preserves uncontrolled draft without issuing an operation`,async({page},testInfo)=>{
    const url=await ownCalculation(page,testInfo);let writes=0;
    await page.route("**/calculations/**",async route=>{const r=route.request();if(r.method()!=="POST"||!r.headers()["next-action"])return route.continue();if(r.postData()?.includes("operation_id")){writes++;return route.continue();}return refusal==="unresolved-scope"?route.abort("failed"):route.continue();});
    if(refusal==="unresolved-scope")await page.reload();
    const form=headerForm(page);await hydrated(form.getByLabel("Titel"));
    if(refusal!=="unresolved-scope")await expect(form).toHaveAttribute("data-editor-ready","true");
    const tax=page.getByTestId("tax-document-settings").locator("form");
    if(refusal!=="unresolved-scope")await expect(tax).toHaveAttribute("data-editor-ready","true");
    await tax.getByLabel("Skatteavdrag",{exact:true}).selectOption("ROT");await tax.getByLabel("Betalningsdatum för ROT",{exact:true}).fill("2026-11-14");
    await tax.getByLabel("Person 1: ROT kvar (kr)").fill("1000");await tax.getByLabel("Person 1: ROT/RUT kvar (kr)").fill("2000");
    if(refusal==="storage-read"||refusal==="storage-write"){await page.evaluate(mode=>{const name=mode==="storage-read"?"getItem":"setItem";Storage.prototype[name]=()=>{throw new Error("synthetic unavailable tab storage");};},refusal);}
    if(refusal==="offline")await page.context().setOffline(true);
    const draft=`Unsent ${refusal} ${crypto.randomUUID()}`;await form.getByLabel("Titel").fill(draft);await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("status")).toContainText(/inte skickade|skickades inte/i);await expect(form.getByLabel("Titel")).toHaveValue(draft);await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);expect(writes).toBe(0);expect(page.url()).toBe(url);
    await tax.getByRole("button",{name:"Spara skatte- och momsuppgifter"}).click();await expect(tax.getByRole("status")).toContainText(/inte skickade|skickades inte/i);await expect(tax.getByLabel("Skatteavdrag",{exact:true})).toHaveValue("ROT");await expect(tax.getByLabel("Betalningsdatum för ROT",{exact:true})).toHaveValue("2026-11-14");expect(writes).toBe(0);
    if(refusal==="offline")await page.context().setOffline(false);
  });
}

test("P-6 tax pending A revalidation preserves controlled allowance membership and newer B draft",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo),form=page.getByTestId("tax-document-settings").locator("form");await expect(form).toHaveAttribute("data-editor-ready","true");
  await form.getByLabel("Skatteavdrag",{exact:true}).selectOption("ROT");await form.getByLabel("Betalningsdatum för ROT",{exact:true}).fill("2026-11-13");
  await form.getByLabel("Person 1: ROT kvar (kr)").fill("1000");await form.getByLabel("Person 1: ROT/RUT kvar (kr)").fill("2000");
  let held=false;let release!:()=>void;const released=new Promise<void>(resolve=>release=resolve);
  await page.route("**/calculations/**",async route=>{if(route.request().method()!=="POST"||!route.request().headers()["next-action"]||!route.request().postData()?.includes("operation_id")||held)return route.continue();held=true;const response=await route.fetch();await released;await route.fulfill({response});});
  try{
    await form.getByRole("button",{name:"Spara skatte- och momsuppgifter"}).click();await expect.poll(()=>held).toBe(true);
    await form.getByRole("button",{name:"Lägg till person"}).click();await form.getByLabel("Person 3: ROT kvar (kr)").fill("1234");await form.getByLabel("Betalningsdatum för ROT",{exact:true}).fill("2026-11-14");
  }finally{release();}
  await expect(form.getByRole("status")).toContainText(/nya ändringar.*inte sparade/i);await expect(form.getByLabel("Person 3: ROT kvar (kr)")).toHaveValue("1234");await expect(form.getByLabel("Betalningsdatum för ROT",{exact:true})).toHaveValue("2026-11-14");await expect(form.getByLabel("Skatteavdrag",{exact:true})).toHaveValue("ROT");
  const observer=await context.newPage();try{await observer.goto(url);const persisted=observer.getByTestId("tax-document-settings");await expect(persisted.getByLabel("Betalningsdatum för ROT",{exact:true})).toHaveValue("2026-11-13");await expect(persisted.getByLabel("Person 3: ROT kvar (kr)")).toHaveCount(0);}finally{await observer.close();}
  await captureState(page,testInfo,"tax-settings","late-draft",form,async()=>{await expect(form.getByRole("status")).toContainText(/nya ändringar.*inte sparade/i);await expect(form.getByLabel("Person 3: ROT kvar (kr)")).toHaveValue("1234");await expect(form.getByLabel("Betalningsdatum för ROT",{exact:true})).toHaveValue("2026-11-14");await expect(form.getByLabel("Skatteavdrag",{exact:true})).toHaveValue("ROT");});
});


test("P-6 pending A then draft B cannot adopt concurrent C facts on a later server refresh",async({page,context},testInfo)=>{
  const url=await ownCalculation(page,testInfo),form=headerForm(page),other=await context.newPage();
  await expect(form).toHaveAttribute("data-editor-ready","true");const a=`A ${crypto.randomUUID()}`,b=`B ${crypto.randomUUID()}`,c=`C ${crypto.randomUUID()}`;
  let intercepted=false;let release!:()=>void;const released=new Promise<void>(resolve=>release=resolve);
  let upstreamComplete!:()=>void,upstreamFailed!:(error:unknown)=>void;const upstreamCompleted=new Promise<void>((resolve,reject)=>{upstreamComplete=resolve;upstreamFailed=reject;});
  await page.route("**/calculations/**",async route=>{if(route.request().method()!=="POST"||!route.request().headers()["next-action"]||!route.request().postData()?.includes("operation_id")||intercepted)return route.continue();intercepted=true;try{const response=await route.fetch();upstreamComplete();await released;await route.fulfill({response});}catch(error){upstreamFailed(error);throw error;}});
  try{
    await form.getByLabel("Titel").fill(a);await form.getByRole("button",{name:"Spara titel"}).click();await expect.poll(()=>intercepted).toBe(true);await upstreamCompleted;await form.getByLabel("Titel").fill(b);
    await other.goto(url);const winner=headerForm(other);await expect(winner).toHaveAttribute("data-editor-ready","true");await winner.getByLabel("Titel").fill(c);await winner.getByRole("button",{name:"Spara titel"}).click();await expect(winner.getByText("Kalkylen har sparats.")).toBeVisible();
    release();await expect(form.getByRole("status")).toContainText(/nya ändringar.*inte sparade/i);await expect(form.getByLabel("Titel")).toHaveValue(b);
    // A separate admitted section operation refreshes current header props to C,
    // without navigating away or turning retained title B into a new decision.
    await addSection(page);await expect(page.getByTestId("calculation-header").getByRole("heading",{name:c,exact:true})).toBeVisible();await expect(form.getByLabel("Titel")).toHaveValue(b);
    await form.getByRole("button",{name:"Spara titel"}).click();await expect(form.getByRole("alert")).toHaveText("Åtgärden kunde inte slutföras på grund av en konflikt. Försök igen.");await expect(form.getByLabel("Titel")).toHaveValue(b);await expect(form.getByText("Kalkylen har sparats.")).toHaveCount(0);
    await other.reload();await expect(headerForm(other).getByLabel("Titel")).toHaveValue(c);
  }finally{release();await other.close();}
});

test("P-6 invalid new create is not admitted before correction",async({page},testInfo)=>{
  await signIn(page,testInfo);mark(testInfo,"create-page");await page.goto("/calculations");mark(testInfo,"create-open");await hydrated(page.getByTestId("new-calculation"));await page.getByTestId("new-calculation").click();const form=page.getByTestId("new-calculation-form");mark(testInfo,"create-context-ready");await expect(form).toHaveAttribute("data-editor-ready","true");mark(testInfo,"outside-setup");let writes=0;
  page.on("request",request=>{if(request.method()==="POST"&&request.headers()["next-action"]&&request.postData()?.includes("operation_id"))writes++;});
  await form.getByRole("combobox",{name:"Kund",exact:true}).selectOption({index:1});await form.getByLabel("Titel").fill("   ");await form.getByRole("button",{name:"Skapa kalkyl"}).click();await expect(form.getByRole("alert").first()).toBeVisible();await expect(form.getByLabel("Titel")).toHaveValue("   ");expect(writes).toBe(0);
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(key=>key.startsWith("kopplas/editor/v1/")).length)).toBe(0);
  await captureState(page,testInfo,"calculation-list","invalid",form,async()=>{await expect(form.getByRole("alert").first()).toBeVisible();await expect(form.getByLabel("Titel")).toHaveValue("   ");expect(writes).toBe(0);});
  const corrected=`Corrected ${crypto.randomUUID()}`;await form.getByLabel("Titel").fill(corrected);await form.getByRole("button",{name:"Skapa kalkyl"}).click();await expect(page).toHaveURL(/\/calculations\/[a-f0-9-]+$/);await expect(headerForm(page).getByLabel("Titel")).toHaveValue(corrected);expect(writes).toBe(1);
});
type P6ObservationWindow = "beforeCommit" | "afterMatchedCommit" | "invalidOrClosing";
type P6ObservationKind = "targetTitle" | "targetTax" | "other" | "unsupported" | "outside";
type P6ObservationMatrix = Record<P6ObservationWindow, Record<P6ObservationKind, number>>;
type P6ReloadProof = {
  navigation: "unobserved" | "unique" | "invalid";
  responseIdentity: "unobserved" | "matched" | "mismatch";
  httpStatus: "unobserved" | "http200" | "other";
  terminal: "unobserved" | "pending" | "finished" | "returned-error" | "rejected" | "timeout";
  commit: "unobserved" | "unique-matched" | "invalid";
};
type P6BaselineObservation = {
  schema: 1; scope: "pinned-target-baseline-reload"; budgetPolicy: "frozen-outside-screen-v1-c32-o32";
  listenerState: "not-attached" | "attached" | "partial"; reloadStarted: boolean;
  captureEnd: "not-ended" | "baseline-bound" | "primary-failure" | "early-cleanup";
  reloadProof: P6ReloadProof; matrix: P6ObservationMatrix;
  candidateStarts: number; candidatePending: number; candidateOverflow: boolean;
  outsideCounts: Record<P6ObservationWindow, number>; outsideOverflow: boolean;
  inputOrClassifierError: boolean; predicateDisagreement: boolean;
  uncachedResponse: number; uncachedFailure: number; uncachedOverflow: boolean;
  drain: "not-attempted" | "settled" | "timeout"; pendingAfterDrain: number; candidateObservationComplete: boolean;
};
type P6ObserverOptions = {
  classify: typeof p6ClassifyWire; origin: string; targetId: string; targetHref: string;
  mainFrame: () => import("@playwright/test").Frame;
  commitState: () => { commits: number; invalid: boolean };
  timers?: { setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>; clearTimeout: (timer: ReturnType<typeof setTimeout>) => void };
};
/** Private first slice only. No imports, listeners, network, app or resource launch. */
const P6_OBS_WINDOWS: readonly P6ObservationWindow[] = ["beforeCommit", "afterMatchedCommit", "invalidOrClosing"];
const P6_OBS_KINDS: readonly P6ObservationKind[] = ["targetTitle", "targetTax", "other", "unsupported", "outside"];
const p6ObservationCountRow = (): Record<P6ObservationWindow, number> => Object.fromEntries(P6_OBS_WINDOWS.map(window => [window, 0])) as Record<P6ObservationWindow, number>;

function initialP6BaselineObservation(): P6BaselineObservation {
  return {
    schema: 1,
    scope: "pinned-target-baseline-reload",
    budgetPolicy: "frozen-outside-screen-v1-c32-o32",
    listenerState: "not-attached",
    reloadStarted: false,
    captureEnd: "not-ended",
    reloadProof: { navigation: "unobserved", responseIdentity: "unobserved", httpStatus: "unobserved", terminal: "unobserved", commit: "unobserved" },
    matrix: Object.fromEntries(P6_OBS_WINDOWS.map(window => [window, Object.fromEntries(P6_OBS_KINDS.map(kind => [kind, 0]))])) as P6ObservationMatrix,
    candidateStarts: 0,
    candidatePending: 0,
    candidateOverflow: false,
    outsideCounts: p6ObservationCountRow(),
    outsideOverflow: false,
    inputOrClassifierError: false,
    predicateDisagreement: false,
    uncachedResponse: 0,
    uncachedFailure: 0,
    uncachedOverflow: false,
    drain: "not-attempted",
    pendingAfterDrain: 0,
    candidateObservationComplete: false,
  };
}

/** Exactly the frozen classifier's initial outside condition; exceptions stay unknown. */
function p6FrozenOutsideScreen(input: { method: string; url: string }, origin: string): "outside" | "candidate" | "unknown" {
  try {
    const url = new URL(input.url);
    return input.method !== "POST" || url.origin !== origin || !/^\/calculations(?:\/|$)/.test(url.pathname)
      ? "outside" : "candidate";
  } catch { return "unknown"; }
}

function createP6BaselineObserver({ classify, origin, targetId, targetHref, mainFrame, commitState,
  timers = { setTimeout, clearTimeout } }: P6ObserverOptions) {
  const state = initialP6BaselineObservation();
  const candidates = new WeakMap<BrowserRequest, { window: P6ObservationWindow }>();
  const outsideSeen = new WeakSet<BrowserRequest>();
  const owned = new Set<Promise<unknown>>();
  let accepting = false;
  let outsideStarts = 0;
  let reloadBound = false;
  let stickyInvalidBinding = false;

  function readCommit() {
    try {
      const current = commitState();
      if (!current || !Number.isSafeInteger(current.commits) || current.commits < 0 || typeof current.invalid !== "boolean") throw Error();
      return current;
    } catch {
      state.inputOrClassifierError = true;
      stickyInvalidBinding = true;
      return { commits: 0, invalid: true };
    }
  }

  function windowAtFirstObservation(): P6ObservationWindow {
    const current = readCommit();
    return current.invalid || stickyInvalidBinding ? "invalidOrClosing"
      : current.commits === 1 ? "afterMatchedCommit" : "beforeCommit";
  }

  function own<T>(promise: Promise<T>, fulfilled: (value: T) => void, rejected: () => void) {
    // Store the operation itself. A timeout racing it never removes this entry.
    owned.add(promise);
    void promise.then(value => {
      try { fulfilled(value); } finally { owned.delete(promise); }
    }, () => {
      try { rejected(); } finally { owned.delete(promise); }
    }).catch(() => { state.inputOrClassifierError = true; });
  }

  function reserveCandidate(request: BrowserRequest, window: P6ObservationWindow) {
    if (state.candidateStarts >= 32) { state.candidateOverflow = true; return false; }
    candidates.set(request, { window });
    state.candidateStarts++;
    return true;
  }

  function first(request: BrowserRequest) {
    if (!accepting || candidates.has(request) || outsideSeen.has(request)) return;
    // Capture before ANY Request input read or asynchronous operation.
    const window = windowAtFirstObservation();
    let scalar: { method: string; url: string };
    try { scalar = { method: request.method(), url: request.url() }; }
    catch {
      if (reserveCandidate(request, window)) state.inputOrClassifierError = true;
      return;
    }
    const screen = p6FrozenOutsideScreen(scalar, origin);
    if (screen === "outside") {
      if (outsideStarts >= 32) { state.outsideOverflow = true; return; }
      outsideSeen.add(request);
      outsideStarts++;
      state.outsideCounts[window]++;
      return;
    }
    if (!reserveCandidate(request, window)) return;
    if (screen === "unknown") { state.inputOrClassifierError = true; return; }
    let input: Parameters<typeof p6ClassifyWire>[0];
    try {
      const headers = request.headers();
      input = { ...scalar, contentType: headers["content-type"] ?? "", actionId: headers["next-action"] ?? "", body: request.postData() };
    } catch { state.inputOrClassifierError = true; return; }
    state.candidatePending++;
    const classification = Promise.resolve().then(() => classify(input, origin));
    own(classification, wire => {
      try {
        let kind: P6ObservationKind;
        if (wire.kind === "outside") { kind = "outside"; state.predicateDisagreement = true; }
        else if (wire.kind === "unsupported") kind = "unsupported";
        else if (wire.calculationId === targetId && wire.kind === "scope-title") kind = "targetTitle";
        else if (wire.calculationId === targetId && wire.kind === "scope-tax") kind = "targetTax";
        else if (["operation", "scope-title", "scope-tax", "scope-other"].includes(wire.kind)) kind = "other";
        else throw Error();
        state.matrix[window][kind]++;
      } catch { state.inputOrClassifierError = true; }
      finally { state.candidatePending--; }
    }, () => { state.inputOrClassifierError = true; state.candidatePending--; });
  }

  function uncached(request: BrowserRequest, key: "uncachedResponse" | "uncachedFailure") {
    // Closure applies to ALL new admissions, not just request starts.
    if (!accepting || candidates.has(request) || outsideSeen.has(request)) return;
    let screen: "unknown" | "outside" | "candidate" = "unknown";
    try { screen = p6FrozenOutsideScreen({ method: request.method(), url: request.url() }, origin); }
    catch { /* An unknown callback is retained without reading/classifying a body. */ }
    if (screen === "outside") return;
    if (screen === "unknown") state.inputOrClassifierError = true;
    if (state[key] >= 32) state.uncachedOverflow = true;
    state[key] = Math.min(32, state[key] + 1);
  }

  function observeCommitState() {
    if (!accepting) return;
    const current = readCommit();
    if (current.invalid || current.commits > 1) {
      stickyInvalidBinding = true;
      state.reloadProof.commit = "invalid";
    } else if (current.commits === 1 && !stickyInvalidBinding) {
      state.reloadProof.commit = "unique-matched";
    }
  }

  function bindReload(response: import("@playwright/test").Response | null, navigationRequest: BrowserRequest | undefined, currentUrl: string) {
    if (!accepting) return;
    if (reloadBound) { stickyInvalidBinding = true; state.reloadProof.navigation = "invalid"; return; }
    reloadBound = true;
    observeCommitState();
    try {
      if (!navigationRequest) return;
      const validNavigation = navigationRequest.isNavigationRequest() && navigationRequest.frame() === mainFrame()
        && navigationRequest.url() === targetHref && currentUrl === targetHref;
      state.reloadProof.navigation = validNavigation ? "unique" : "invalid";
      if (!validNavigation) stickyInvalidBinding = true;
      if (!response) return;
      const matched = response.request() === navigationRequest;
      state.reloadProof.responseIdentity = matched ? "matched" : "mismatch";
      state.reloadProof.httpStatus = response.status() === 200 ? "http200" : "other";
      if (!validNavigation || !matched) { stickyInvalidBinding = true; return; }
      state.reloadProof.terminal = "pending";
      let terminal: Promise<null | Error>;
      try { terminal = Promise.resolve(response.finished()); }
      catch { state.reloadProof.terminal = "rejected"; return; }
      own(terminal, value => {
        // A late settlement releases ownership but cannot erase a deadline failure.
        if (state.reloadProof.terminal !== "timeout") state.reloadProof.terminal = value === null ? "finished" : "returned-error";
      }, () => {
        if (state.reloadProof.terminal !== "timeout") state.reloadProof.terminal = "rejected";
      });
    } catch { state.inputOrClassifierError = true; stickyInvalidBinding = true; }
  }

  function close(reason: Exclude<P6BaselineObservation["captureEnd"], "not-ended">) {
    if (state.captureEnd !== "not-ended") return;
    if (!["baseline-bound", "primary-failure", "early-cleanup"].includes(reason)) throw Error("P6_OBSERVER_CLOSE_REASON");
    accepting = false;
    state.captureEnd = reason;
  }

  async function drain(): Promise<P6BaselineObservation> {
    if (state.captureEnd === "not-ended") throw Error("P6_OBSERVER_CLOSE_REQUIRED");
    if (state.drain !== "not-attempted") return snapshot();
    if (owned.size === 0) { state.drain = "settled"; return snapshot(); }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      Promise.allSettled([...owned]).then(() => "settled"),
      new Promise(resolve => { timer = timers.setTimeout(() => resolve("timeout"), 5000); }),
    ]);
    if (timer !== undefined) timers.clearTimeout(timer);
    // All captured operation settlement callbacks are queued before allSettled's continuation.
    if (outcome === "settled" && owned.size === 0) state.drain = "settled";
    else {
      state.drain = "timeout";
      if (state.reloadProof.terminal === "pending") state.reloadProof.terminal = "timeout";
    }
    return snapshot();
  }

  function snapshot(): P6BaselineObservation {
    const proof = { ...state.reloadProof };
    if (stickyInvalidBinding) proof.commit = "invalid";
    const complete = state.listenerState === "attached" && state.reloadStarted && state.captureEnd !== "not-ended"
      && proof.navigation === "unique" && proof.responseIdentity === "matched" && proof.httpStatus === "http200"
      && proof.terminal === "finished" && proof.commit === "unique-matched" && state.drain === "settled"
      && state.candidatePending === 0 && owned.size === 0 && !state.candidateOverflow && !state.inputOrClassifierError
      && !state.predicateDisagreement && !state.uncachedOverflow && state.uncachedResponse === 0 && state.uncachedFailure === 0;
    return { ...state, reloadProof: proof,
      matrix: Object.fromEntries(P6_OBS_WINDOWS.map(window => [window, { ...state.matrix[window] }])) as P6ObservationMatrix,
      outsideCounts: { ...state.outsideCounts }, pendingAfterDrain: owned.size, candidateObservationComplete: complete };
  }

  return Object.freeze({
    markAttachmentStarted() { if (state.listenerState !== "not-attached") throw Error("P6_OBSERVER_ATTACHMENT_STATE"); state.listenerState = "partial"; },
    attach() { if (state.listenerState !== "partial" || state.captureEnd !== "not-ended") throw Error("P6_OBSERVER_ATTACHMENT_STATE"); state.listenerState = "attached"; accepting = true; },
    markReloadStarted() { if (!accepting || state.reloadStarted) throw Error("P6_OBSERVER_RELOAD_STATE"); state.reloadStarted = true; },
    first, response(response: import("@playwright/test").Response) {
      if (!accepting) return;
      try { uncached(response.request(), "uncachedResponse"); }
      catch { state.inputOrClassifierError = true; if (state.uncachedResponse >= 32) state.uncachedOverflow = true; state.uncachedResponse = Math.min(32, state.uncachedResponse + 1); }
    },
    failure(request: BrowserRequest) { uncached(request, "uncachedFailure"); },
    observeCommitState, bindReload, close, drain, snapshot,
  });
}


// Test-only P-6 diagnostic. The entire original specification above is retained.
type P6Wire = { kind: "outside" | "unsupported" | "operation" | "scope-title" | "scope-tax" | "scope-other"; calculationId?: string; actionId?: string; rejection?: "body" | "media" | "multipart" | "text" | "actionId" | "check" | "parse" };
async function p6ClassifyWire(input: { url: string; method: string; contentType: string; actionId: string; body: string | null }, origin: string): Promise<P6Wire> {
  try {
    const url = new URL(input.url);
    if (input.method !== "POST" || url.origin !== origin || !/^\/calculations(?:\/|$)/.test(url.pathname)) return { kind: "outside" };
    if (!/^\/calculations\/[0-9a-f-]{36}$/.test(url.pathname)) return { kind: "unsupported", rejection: "parse" };
    const calculationId = url.pathname.split("/").at(-1)!;
    const no = (rejection: NonNullable<P6Wire["rejection"]>): P6Wire => ({ kind: "unsupported", calculationId, rejection });
    if (typeof input.body !== "string" || Buffer.byteLength(input.body, "utf8") > 65_536) return no("body");
    const canonical = (text: string): unknown => {
      const value: unknown = JSON.parse(text);
      if (JSON.stringify(value) !== text) throw new Error("unsupported-wire-shape");
      return value;
    };
    let args: unknown;
    const contentType = input.contentType.toLowerCase();
    if (contentType.startsWith("multipart/form-data;")) {
      const form = await new Request("http://localhost", { method: "POST", headers: { "content-type": input.contentType }, body: input.body }).formData();
      const entries = [...form.entries()];
      if (entries.length > 16 || new Set(entries.map(([key]) => key)).size !== entries.length || entries.some(([, value]) => typeof value !== "string")) return no("multipart");
      const operations = entries.filter(([key]) => /^(?:_[0-9]+_)?operation_id$/.test(key));
      if (operations.length) return operations.length === 1 && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(String(operations[0]![1])) ? { kind: "operation", calculationId } : no("multipart");
      if (entries.length !== 2 || !form.has("0") || !form.has("1")) return no("multipart");
      args = canonical(String(form.get("0")));
      const bound = canonical(String(form.get("1")));
      if (!Array.isArray(args) || args.length !== 2 || args[0] !== "$@1" || typeof bound !== "string" || !bound || bound.length > 32_768 || bound.startsWith("$")) return no("multipart");
    } else if (contentType.startsWith("text/plain")) {
      args = canonical(input.body);
      if (!Array.isArray(args) || args.length !== 2 || typeof args[0] !== "string" || !args[0] || args[0].length > 32_768 || args[0].startsWith("$")) return no("text");
    } else return no("media");
    // Frozen Next16.4.1: server-action, exactly the two used argument positions
    // (opaque encrypted closure binding and the explicit check), no rest args.
    if (!/^[0-9a-f]{42}$/.test(input.actionId) || input.actionId.slice(0, 2) !== "60") return no("actionId");
    const check = (args as unknown[])[1];
    if (!check || typeof check !== "object" || Array.isArray(check) || Object.keys(check).sort().join(",") !== "formKey,requests") return no("check");
    const value = check as { formKey?: unknown; requests?: unknown };
    if (typeof value.formKey !== "string" || value.formKey.length > 256 || !value.formKey.startsWith(calculationId + "/") || !Array.isArray(value.requests) || value.requests.length !== 0) return no("check");
    return { kind: value.formKey === calculationId + "/title" ? "scope-title" : value.formKey === calculationId + "/tax" ? "scope-tax" : "scope-other", calculationId, actionId: input.actionId };
  } catch { return { kind: "unsupported", rejection: "parse" }; }
}

async function p6DrainOwned(pending: Set<Promise<unknown>>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pending.size === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (pending.size === 0) return true;
      continue;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([Promise.allSettled([...pending]), new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, deadline - Date.now())); })]); }
    finally { if (timer) clearTimeout(timer); }
  }
  return false;
}

function p6BaselineSnapshot(records: readonly { phase: string; wire: P6Wire; terminal: "pending" | "failed" | "finished" | "unknown"; responseIdentity: boolean; http200: boolean }[], targetId: string | undefined) {
  const baseline = records.filter(value => value.phase === "BASELINE");
  const slot = (kind: "scope-title" | "scope-tax") => {
    const values = baseline.filter(value => targetId !== undefined && value.wire.calculationId === targetId && value.wire.kind === kind);
    const count = (predicate: (value: typeof values[number]) => boolean) => Math.min(32, values.filter(predicate).length);
    return { classified: Math.min(32, values.length), responseSeen: count(value => value.responseIdentity), http200: count(value => value.http200),
      finished: count(value => value.terminal === "finished"), failed: count(value => value.terminal === "failed"),
      pending: count(value => value.terminal === "pending"), unknown: count(value => value.terminal === "unknown") };
  };
  const unsupported = { body: 0, media: 0, multipart: 0, text: 0, actionId: 0, check: 0, parse: 0 };
  for (const value of baseline) if (value.wire.kind === "unsupported") {
    const key = value.wire.rejection && Object.hasOwn(unsupported, value.wire.rejection) ? value.wire.rejection : "parse"; unsupported[key] = Math.min(32, unsupported[key] + 1);
  }
  const ids = new Set(baseline.filter(value => targetId !== undefined && value.wire.calculationId === targetId && ["scope-title", "scope-tax"].includes(value.wire.kind)).map(value => value.wire.actionId).filter(value => typeof value === "string"));
  return { title: slot("scope-title"), tax: slot("scope-tax"), unsupported,
    actionCardinality: (ids.size === 0 ? "none" : ids.size === 1 ? "one" : "many") as "none" | "one" | "many" };
}

test("P6-UNRESOLVED-SCOPE-DIAG-001", async ({ page }, info) => {
  test.setTimeout(120_000);
  const origin = new URL(String(info.project.use.baseURL)).origin;
  type Phase = "BASELINE" | "FAULT" | "RECOVERY" | "CLEANUP";
  type Record = { request: BrowserRequest; phase: Phase; wire: P6Wire; aborted: boolean; abortDone: boolean; terminal: "pending" | "failed" | "finished" | "unknown"; responseIdentity: boolean; http200: boolean; finish: () => void };
  const witness = {
    schema: 3, diagnostic: "P6-UNRESOLVED-SCOPE-DIAG-001", evidenceClass: "diagnostic-only", acceptance: 0,
    baselineObservation: initialP6BaselineObservation(),
    baselineDetail: {
      gate: "before-controls" as "before-controls" | "positive-response" | "same-action" | "bound",
      title: { classified: 0, responseSeen: 0, http200: 0, finished: 0, failed: 0, pending: 0, unknown: 0 },
      tax: { classified: 0, responseSeen: 0, http200: 0, finished: 0, failed: 0, pending: 0, unknown: 0 },
      unsupported: { body: 0, media: 0, multipart: 0, text: 0, actionId: 0, check: 0, parse: 0 },
      actionCardinality: "none" as "none" | "one" | "many",
      unrouteSucceeded: false, drainSettled: false, pendingAfterDrain: 0,
    },
    baselineReady: false, baselinePositiveSameAction: false,
    faultTitleMatches: 0, faultTaxMatches: 0, faultRequestsFailed: false,
    faultControlsDisabled: false, faultWindowComplete: false,
    sameOwnedFaultRemoved: false, recoveryFreshRemount: false,
    recoveryPositiveResponses: false, recoveryControlsReadyEnabled: false, recoveryWindowComplete: false,
    operations: 0, inputGaps: 0, saturated: false, cleanup: "unknown" as "settled" | "unknown",
  };
  let baselineObserver: ReturnType<typeof createP6BaselineObserver> | undefined;
  let phase: Phase = "BASELINE", targetId: string | undefined, actionId: string | undefined;
  let fault = false, closing = false, primary: unknown;
  let requestListening = false, failedListening = false, responseListening = false, frameListening = false, routeAttempted = false;
  let targetHref: string | undefined, baselineNavigation: BrowserRequest | undefined, baselineCommits = 0, baselineCommitInvalid = false;
  const records: Record[] = [], cache = new WeakMap<BrowserRequest, Promise<Record | undefined>>();
  const pending = new Set<Promise<unknown>>();
  const track = <T,>(promise: Promise<T>): Promise<T> => { pending.add(promise); void promise.finally(() => pending.delete(promise)).catch(() => {}); return promise; };
  const countGap = () => { witness.inputGaps = Math.min(65, witness.inputGaps + 1); };
  const record = (request: BrowserRequest, admit = false): Promise<Record | undefined> => {
    const previous = cache.get(request); if (previous) return previous;
    if (!admit || (phase === "BASELINE" && (baselineCommits !== 1 || baselineCommitInvalid))) return Promise.resolve(undefined);
    if (closing) return Promise.resolve(undefined);
    const entered = phase;
    const promise = (async () => {
      const headers = request.headers();
      const wire = await p6ClassifyWire({ url: request.url(), method: request.method(), contentType: headers["content-type"] ?? "", actionId: headers["next-action"] ?? "", body: request.postData() }, origin);
      if (wire.kind === "outside") return;
      if (entered !== "BASELINE" && (wire.kind === "unsupported" || (targetId && wire.calculationId !== targetId))) countGap();
      if (wire.kind === "operation" && (entered === "FAULT" || entered === "RECOVERY")) witness.operations++;
      if (records.length >= 32) { witness.saturated = true; return; }
      let finish!: () => void;
      track(new Promise<void>(resolve => { finish = resolve; }));
      const value: Record = { request, phase: entered, wire, aborted: false, abortDone: false, terminal: "pending", responseIdentity: false, http200: false, finish };
      records.push(value); return value;
    })();
    cache.set(request, promise); return track(promise);
  };
  const onRequest = (request: BrowserRequest) => {
    baselineObserver?.first(request);
    if (phase === "BASELINE" && request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      if (request.url() !== targetHref || baselineNavigation) baselineCommitInvalid = true;
      baselineNavigation ??= request;
      return; // The document request is not an authorization action.
    }
    void record(request, true).catch(countGap);
  };
  const onFrameNavigated = (frame: import("@playwright/test").Frame) => {
    if (phase !== "BASELINE" || frame !== page.mainFrame()) return;
    baselineCommits++;
    if (frame.url() !== targetHref || baselineCommits !== 1) baselineCommitInvalid = true;
    baselineObserver?.observeCommitState();
  };
  const onFailed = (request: BrowserRequest) => { baselineObserver?.failure(request); void track(record(request).then(value => { if (value) { value.terminal = "failed"; value.finish(); } })).catch(countGap); };
  const onResponse = (response: import("@playwright/test").Response) => {
    baselineObserver?.response(response);
    void track(record(response.request()).then(async value => {
      if (!value) return;
      value.responseIdentity = response.request() === value.request;
      value.http200 = response.status() === 200;
      try { value.terminal = await response.finished() === null ? "finished" : "unknown"; } catch { value.terminal = "unknown"; }
      finally { value.finish(); }
    })).catch(countGap);
  };
  const owned = (value: Record, selectedPhase: Phase, slot: "scope-title" | "scope-tax") => value.phase === selectedPhase && value.wire.calculationId === targetId && value.wire.kind === slot;
  const route: Parameters<Page["route"]>[1] = handler => track((async () => {
    const value = await record(handler.request(), true);
    if (fault && value?.phase === "FAULT" && value.wire.calculationId === targetId && ["scope-title", "scope-tax"].includes(value.wire.kind)) {
      if (!actionId || value.wire.actionId !== actionId) { countGap(); return handler.continue(); }
      value.aborted = true;
      if (value.wire.kind === "scope-title") witness.faultTitleMatches++; else witness.faultTaxMatches++;
      try { await handler.abort("failed"); value.abortDone = true; } catch { countGap(); }
      return;
    }
    if (value?.phase === "RECOVERY" && value.wire.calculationId === targetId && ["scope-title", "scope-tax"].includes(value.wire.kind) && value.wire.actionId !== actionId) countGap();
    await handler.continue();
  })());
  const settle = () => p6DrainOwned(pending, 5_000);
  const quiet = async () => { await new Promise(resolve => setTimeout(resolve, 1_000)); expect(await settle()).toBe(true); expect(witness.operations).toBe(0); expect(witness.inputGaps).toBe(0); expect(witness.saturated).toBe(false); };
  try {
    // Bootstrap completes before observing the deliberate fresh baseline remount.
    const url = await ownCalculation(page, info), target = new URL(url);
    expect(target.origin === origin && /^\/calculations\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(target.pathname) && target.search === "" && target.hash === "" && page.url() === target.href).toBe(true);
    targetId = target.pathname.split("/").at(-1)!; targetHref = target.href;
    baselineObserver = createP6BaselineObserver({ classify: p6ClassifyWire, origin, targetId, targetHref,
      mainFrame: () => page.mainFrame(), commitState: () => ({ commits: baselineCommits, invalid: baselineCommitInvalid }) });
    baselineObserver.markAttachmentStarted();
    requestListening = true; page.on("request", onRequest);
    failedListening = true; page.on("requestfailed", onFailed);
    responseListening = true; page.on("response", onResponse);
    frameListening = true; page.on("framenavigated", onFrameNavigated);
    baselineObserver.attach();
    baselineObserver.markReloadStarted();
    // No P6 route exists during this reload or its strict response proof.
    const baselineResponse = await page.reload();
    baselineObserver.bindReload(baselineResponse, baselineNavigation, page.url());
    expect(Boolean(baselineResponse && baselineNavigation && baselineResponse.request() === baselineNavigation && baselineCommits === 1 && !baselineCommitInvalid && page.url() === target.href)).toBe(true);
    const header = () => headerForm(page), tax = () => page.getByTestId("tax-document-settings").locator("form");
    const controls = async (enabled: boolean) => {
      await expect(header()).toHaveAttribute("data-editor-ready", String(enabled));
      await expect(tax()).toHaveAttribute("data-editor-ready", String(enabled));
      for (const control of [header().getByLabel("Titel", { exact: true }), header().getByRole("button", { name: "Spara titel", exact: true }), tax().getByLabel("Skatteavdrag", { exact: true }), tax().getByRole("button", { name: "Spara skatte- och momsuppgifter", exact: true })]) {
        if (enabled) await expect(control).toBeEnabled(); else await expect(control).toBeDisabled();
      }
    };
    await controls(true); witness.baselineReady = true; witness.baselineDetail.gate = "positive-response";
    await expect.poll(() => ["scope-title", "scope-tax"].every(slot => records.some(value => owned(value, "BASELINE", slot as "scope-title" | "scope-tax") && value.terminal === "finished" && value.responseIdentity && value.http200))).toBe(true);
    witness.baselineDetail.gate = "same-action";
    const initial = records.filter(value => value.phase === "BASELINE" && value.wire.calculationId === targetId && ["scope-title", "scope-tax"].includes(value.wire.kind));
    const ids = new Set(initial.map(value => value.wire.actionId)); expect(ids.size).toBe(1); actionId = initial[0]!.wire.actionId; expect(Boolean(actionId)).toBe(true); witness.baselinePositiveSameAction = true; witness.baselineDetail.gate = "bound";
    expect(await settle()).toBe(true);
    expect(baselineCommits === 1 && !baselineCommitInvalid).toBe(true);
    baselineObserver.close("baseline-bound");
    routeAttempted = true; await page.route("**/calculations/**", route);
    phase = "FAULT"; fault = true;
    await page.reload();
    await expect.poll(() => witness.faultTitleMatches >= 1 && witness.faultTaxMatches >= 1).toBe(true);
    await expect.poll(() => ["scope-title", "scope-tax"].every(slot => records.some(value => owned(value, "FAULT", slot as "scope-title" | "scope-tax") && value.aborted && value.abortDone && value.terminal === "failed"))).toBe(true);
    witness.faultRequestsFailed = true; await controls(false); witness.faultControlsDisabled = true;
    await quiet(); witness.faultWindowComplete = true;
    fault = false; witness.sameOwnedFaultRemoved = true; phase = "RECOVERY";
    await page.reload(); witness.recoveryFreshRemount = true;
    await controls(true); witness.recoveryControlsReadyEnabled = true;
    await expect.poll(() => ["scope-title", "scope-tax"].every(slot => records.some(value => owned(value, "RECOVERY", slot as "scope-title" | "scope-tax") && value.wire.actionId === actionId && value.responseIdentity && value.http200 && value.terminal === "finished"))).toBe(true);
    witness.recoveryPositiveResponses = true; await quiet(); witness.recoveryWindowComplete = true;
  } catch (error) { baselineObserver?.close("primary-failure"); primary = error; }
  finally {
    baselineObserver?.close("early-cleanup");
    Object.assign(witness.baselineDetail, p6BaselineSnapshot(records, targetId));
    fault = false; phase = "CLEANUP"; closing = true;
    let removed = !routeAttempted;
    if (routeAttempted) {
      try { await page.unroute("**/calculations/**", route); removed = true; } catch { /* primary failure preserved */ }
    }
    const drained = await settle();
    const observation = baselineObserver ? await baselineObserver.drain() : initialP6BaselineObservation();
    witness.baselineObservation = observation;
    witness.baselineDetail.unrouteSucceeded = removed; witness.baselineDetail.drainSettled = drained; witness.baselineDetail.pendingAfterDrain = Math.min(65, pending.size);
    if (requestListening) page.off("request", onRequest);
    if (failedListening) page.off("requestfailed", onFailed);
    if (responseListening) page.off("response", onResponse);
    if (frameListening) page.off("framenavigated", onFrameNavigated);
    witness.cleanup = removed && drained ? "settled" : "unknown";
    if (baselineObserver && observation.drain !== "settled") primary ??= new Error("P6 observer cleanup unverified");
    try { await info.attach("p6-auth-readiness-closed.json", { contentType: "application/json", body: Buffer.from(JSON.stringify(witness)) }); }
    catch { primary ??= new Error("P6 closed witness unavailable"); }
  }
  if (primary) throw primary;
  expect(witness.cleanup).toBe("settled");
});
