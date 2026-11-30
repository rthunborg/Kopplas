/** Two actual production field cases only; no runtime work during --list. */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { Locator, TestInfo } from "@playwright/test";
import { test, expect } from "./support/resource-cdp-attachment";
import { withTimeReportBrowserFixture, seedReviewReports, signIn, REPORT_DATE, hydrated, filingDialog } from "./support/time-reports-atdd";
import { closeAdminPool } from "../factories/admin-sql";
import { E09FixtureError } from "../factories/tenants";

const CASES = [
  { id: "15.4-FIELD-001", title: "[P0] 15.4-FIELD-001 shared field surfaces at 1280x800", width: 1280, height: 800 },
  { id: "15.4-FIELD-002", title: "[P0] 15.4-FIELD-002 shared field surfaces at 360x640", width: 360, height: 640 },
] as const;
const FIELD_ALIASES = ["my-day-linked-job", "workspace-week", "form-date", "form-mode", "form-hours-required-invalid", "form-optional-job", "form-note", "form-booking-select", "form-datetime-start", "form-datetime-end", "scheduling-booking-block-linked-job", "resources-booking-entry-job-host-linked-job", "review-week", "review-person-filter", "review-job-filter", "review-note"] as const;
type FieldAlias = typeof FIELD_ALIASES[number];
type EntryAlias = "workspace" | "my-day" | "scheduling-booking-block" | "resources-booking-entry-job-host";
type Measure = {
  kind: "INPUT" | "SELECT" | "TEXTAREA" | "OTHER";
  bounds: [number, number, number, number]; minHeight: number; fontSize: number;
  padding: number[]; radius: number; borderBox: boolean; transparentBorder: boolean;
  sunken: boolean; inkInset1px: boolean; outerOpaqueShadow: boolean;
  disabled: boolean; required: boolean; invalid: boolean; valueMissing: boolean;
  focused: boolean; focusVisible: boolean; viewportContained: boolean; centerHit: boolean;
};

async function caseRecorder(selected: typeof CASES[number], info: TestInfo) {
  const inert = {
    sync<T>(_kind: string, _alias: string | null, _index: number, run: () => T): T { return run(); },
    async async<T>(_kind: string, _alias: string | null, _index: number, run: () => T | Promise<T>): Promise<T> { return await run(); },
    async op<T>(_region: string, run: () => T | Promise<T>): Promise<T> { return await run(); },
    move(_region: string) {}, field(_alias: string, _focus: boolean) {}, fieldMeta(_alias: string, _key: string, _value: boolean) {},
    journey(_alias: string) {}, sample(_alias: string, _state: string, _value: unknown) {}, booking(_present: boolean) {},
    caught(_category: string, _cleanup: boolean | null) {}, body(_state: string) {}, pool(_ok: boolean) {}, attach(_state: string) {},
    size<T>(run: () => T): T { return run(); }, generic() {},
  };
  try {
    const env = process.env, temp = env.RUNNER_TEMP;
    if (!temp || !isAbsolute(temp) || !env.GITHUB_SHA || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA) || env.GITHUB_SHA !== env.EXPECTED_SHA || !env.GITHUB_RUN_ID || !/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID) || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "shared-field-observation" || !env.CHECKPOINT_ID || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(env.CHECKPOINT_ID)) return inert;
    const parent = resolve(temp), root = join(parent, "shared-field-case-evidence-v1");
    for (const directory of [parent, root]) { const st = lstatSync(directory); if (!st.isDirectory() || st.isSymbolicLink() || realpathSync(directory) !== directory) return inert; }
    const ownerFile = join(root, "owner.json"), ownerStat = lstatSync(ownerFile);
    if (!ownerStat.isFile() || ownerStat.isSymbolicLink() || ownerStat.size > 1024) return inert;
    const identity = { head: env.GITHUB_SHA, runId: env.GITHUB_RUN_ID, attempt: 1, job: env.GITHUB_JOB, checkpointId: env.CHECKPOINT_ID };
    if (!readFileSync(ownerFile).equals(Buffer.from(JSON.stringify({ schemaVersion: 1, identity }) + "\n"))) return inert;
    const codePins = {"shared-field-case-grammar.cjs":"6fa6096286cf4edc228616e1000f1e35509a2ea4103dcc0016d8c44b37c759c7","shared-field-case-recorder.cjs":"75f38276733f72bb69572c3ccb4a10414aa807ebca1c1dadb8720fc1ba1f3080","shared-field-case-io.cjs":"ba0b73a97e0cc6ae74b383aa2a7f018c2bb77380bfcc04e8ede7d327bdece9fa"};
    for (const [name, pin] of Object.entries(codePins)) { const file = join(parent, name), st = lstatSync(file); if (!st.isFile() || st.isSymbolicLink() || st.size > 21000 || realpathSync(file) !== file || createHash("sha256").update(readFileSync(file)).digest("hex") !== pin) return inert; }
    const loaded: unknown = await import(join(parent, "shared-field-case-recorder.cjs"));
    const namespace = loaded as { default?: unknown };
    const tools = (namespace.default ?? loaded) as { createWorker: (input: NodeJS.ProcessEnv, item: typeof selected, testInfo: TestInfo) => typeof inert };
    return tools.createWorker(env, selected, info);
  } catch { return inert; } // Diagnostic IO never suppresses original test operations/assertions.
}

for (const selected of CASES) test(selected.title, async ({ resourcePage: page }, info) => {
  const diagnostic = await caseRecorder(selected, info);
  const viewport = { width: selected.width, height: selected.height };
  const fields: { alias: FieldAlias; state: "rest" | "keyboard-focus"; sample: Measure }[] = [];
  const keyboard: { alias: FieldAlias; restUnfocused: boolean; departedByShiftTab: boolean; focusedByTab: boolean; leftByShiftTab: boolean; disabledSkipped: boolean }[] = [];
  const journeys: { alias: EntryAlias; opened: boolean; closed: boolean; focusReturned: boolean }[] = [];
  const images: { name: string; bytes: number; sha256: string; width: number; height: number }[] = [];
  const gaps = ["pending-locked-fieldset-unexercised", "loading-error-empty-not-captured"];
  let pngBytes = 0, failed = false, fixture = "UNKNOWN", fixtureFailure = "NONE";
  let strictCleanupFailed: boolean | null = null, poolClosed = false;
  let entryAndFormNoWrites: boolean | null = null, reviewNoWrites: boolean | null = null;
  async function image(alias: string) {
    expect(/^[a-z0-9-]{1,72}$/.test(alias)).toBe(true);
    const png = await page.screenshot({ fullPage: false, scale: "css" });
    pngBytes += png.length;
    expect(images.length < 20 && png.length <= 4 * 1024 * 1024 && pngBytes <= 16 * 1024 * 1024).toBe(true);
    expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(png.readUInt32BE(16)).toBe(viewport.width); expect(png.readUInt32BE(20)).toBe(viewport.height);
    const name = `shared-field-${selected.id.slice(-3)}-${viewport.width}x${viewport.height}-${String(images.length).padStart(2, "0")}-${alias}`;
    await info.attach(name, { body: png, contentType: "image/png" });
    images.push({ name, bytes: png.length, sha256: createHash("sha256").update(png).digest("hex"), ...viewport });
  }
  function selectWrapper(form: Locator, label: RegExp): Locator {
    return form.locator("label").filter({ has: page.locator("span").filter({ hasText: label }) });
  }
  async function centerOrdinarily(control: Locator): Promise<void> {
    await control.evaluate(element => element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
  }
  async function measure(control: Locator): Promise<Measure> {
    return control.evaluate(element => {
      const n = element as HTMLInputElement, s = getComputedStyle(element), r = element.getBoundingClientRect();
      const layers = s.boxShadow === "none" ? [] : s.boxShadow.split(/,(?![^()]*\))/);
      const ink = /rgba?\(13,\s*13,\s*15(?:,\s*1)?\)/;
      const opaque = (layer: string) => !/rgba\([^)]*,\s*0\)/.test(layer);
      const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { kind: ["INPUT", "SELECT", "TEXTAREA"].includes(element.tagName) ? element.tagName as "INPUT" | "SELECT" | "TEXTAREA" : "OTHER",
        bounds: [r.x, r.y, r.width, r.height] as [number, number, number, number], minHeight: parseFloat(s.minHeight), fontSize: parseFloat(s.fontSize),
        padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat), radius: parseFloat(s.borderTopLeftRadius),
        borderBox: s.boxSizing === "border-box", transparentBorder: s.borderTopWidth === "1px" && s.borderTopColor === "rgba(0, 0, 0, 0)",
        sunken: s.backgroundColor === "rgb(245, 245, 246)",
        inkInset1px: layers.some(layer => ink.test(layer) && /\binset\b/.test(layer) && /0px\s+0px\s+0px\s+1px/.test(layer)),
        outerOpaqueShadow: layers.some(layer => !/\binset\b/.test(layer) && opaque(layer)),
        disabled: n.matches(":disabled"), required: !!n.required, invalid: n.matches(":invalid"), valueMissing: n.validity?.valueMissing ?? false,
        focused: element === document.activeElement, focusVisible: n.matches(":focus-visible"),
        viewportContained: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        centerHit: center === element || !!center && element.contains(center) };
    });
  }
  async function sample(control: Locator, alias: FieldAlias, focus: boolean) {
    diagnostic.field(alias, focus);
    diagnostic.sync("field", alias, 0, () => expect(FIELD_ALIASES.includes(alias)).toBe(true));
    await diagnostic.async("field", alias, 1, async () => {
      if (alias === "form-mode" || alias === "form-booking-select") {
        await expect(control).toHaveCount(1);
        expect(await control.evaluate(element => element.tagName === "SELECT")).toBe(true);
      }
      await expect(control).toBeVisible();
    }); await control.scrollIntoViewIfNeeded();
    const departed = await control.evaluate(e => e === document.activeElement);
    diagnostic.fieldMeta(alias, "initialFocused", departed);
    if (departed) await diagnostic.async("field", alias, 20, () => page.keyboard.press("Shift+Tab"));
    await diagnostic.async("field", alias, 2, () => expect(control).not.toBeFocused()); await control.scrollIntoViewIfNeeded(); await centerOrdinarily(control); await diagnostic.async("field", alias, 3, () => expect(control).not.toBeFocused());
    const rest = await measure(control); diagnostic.sample(alias, "rest", rest); diagnostic.fieldMeta(alias, "disabledObserved", rest.disabled); fields.push({ alias, state: "rest", sample: rest });
    diagnostic.sync("field", alias, 4, () => expect(rest.focused).toBe(false)); diagnostic.sync("field", alias, 5, () => expect(rest.kind).not.toBe("OTHER"));
    diagnostic.sync("field", alias, 6, () => expect(rest.sunken && rest.transparentBorder && rest.borderBox).toBe(true));
    diagnostic.sync("field", alias, 7, () => expect(rest.minHeight).toBe(48)); diagnostic.sync("field", alias, 8, () => expect(rest.fontSize).toBe(14)); diagnostic.sync("field", alias, 9, () => expect(rest.radius).toBe(8)); diagnostic.sync("field", alias, 10, () => expect(rest.padding).toEqual([8, 12, 8, 12]));
    diagnostic.sync("field", alias, 11, () => expect(rest.bounds.every(Number.isFinite) && rest.padding.every(Number.isFinite) && Number.isFinite(rest.radius)).toBe(true));
    await diagnostic.async("field", alias, 12, async () => { expect(rest.viewportContained && rest.centerHit).toBe(true); if (selected.width === 360 && (alias === "review-person-filter" || alias === "review-job-filter")) expect(await control.evaluate(element => { const label = element.parentElement, row = label?.parentElement; if (element.tagName !== "SELECT" || label?.tagName !== "LABEL" || !row) return false; const people = row.querySelectorAll<HTMLSelectElement>('select[aria-label="Person"]'), jobs = row.querySelectorAll<HTMLSelectElement>('select[aria-label="Jobb"]'); if (people.length !== 1 || jobs.length !== 1) return false; const person = people[0], job = jobs[0]; if (person.parentElement?.parentElement !== row || job.parentElement?.parentElement !== row || (element !== person && element !== job)) return false; const style = getComputedStyle(row), box = row.getBoundingClientRect(), personBox = person.getBoundingClientRect(), jobBox = job.getBoundingClientRect(), left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), width = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight); return [left, width, personBox.left, personBox.width, personBox.bottom, jobBox.left, jobBox.width, jobBox.top].every(Number.isFinite) && width > 0 && Math.abs(personBox.width - width) <= 1 && Math.abs(jobBox.width - width) <= 1 && Math.abs(personBox.left - left) <= 1 && Math.abs(jobBox.left - left) <= 1 && jobBox.top >= personBox.bottom; })).toBe(true); });
    const proof = { alias, restUnfocused: true, departedByShiftTab: departed, focusedByTab: false, leftByShiftTab: false, disabledSkipped: false };
    keyboard.push(proof);
    if (focus && !rest.disabled) {
      for (let count = 0; count < 40; count++) {
        await diagnostic.async("field", alias, 21, () => page.keyboard.press("Tab"));
        if (await control.evaluate(e => e === document.activeElement)) { proof.focusedByTab = true; break; }
      }
      diagnostic.sync("field", alias, 13, () => expect(proof.focusedByTab).toBe(true));
      await centerOrdinarily(control);
      const active = await measure(control); diagnostic.sample(alias, "keyboard-focus", active); fields.push({ alias, state: "keyboard-focus", sample: active });
      diagnostic.sync("field", alias, 14, () => expect(active.focused && active.focusVisible && active.inkInset1px && !active.outerOpaqueShadow).toBe(true));
      diagnostic.sync("field", alias, 15, () => expect(active.bounds.slice(2)).toEqual(rest.bounds.slice(2))); diagnostic.sync("field", alias, 16, () => expect(active.viewportContained && active.centerHit).toBe(true));
      await diagnostic.async("field", alias, 17, () => image(alias + "-focus")); await diagnostic.async("field", alias, 22, () => page.keyboard.press("Shift+Tab"));
      proof.leftByShiftTab = !(await control.evaluate(e => e === document.activeElement)); diagnostic.sync("field", alias, 18, () => expect(proof.leftByShiftTab).toBe(true));
    } else if (rest.disabled) {
      await diagnostic.async("field", alias, 23, () => page.keyboard.press("Tab")); proof.disabledSkipped = !(await control.evaluate(e => e === document.activeElement)); diagnostic.sync("field", alias, 19, () => expect(proof.disabledSkipped).toBe(true));
    }
  }
  async function closeSheet(alias: EntryAlias) {
    await page.keyboard.press("Escape"); const discard = page.getByRole("button", { name: "L\u00e4mna utan att spara", exact: true });
    if (await discard.isVisible()) await discard.click(); await diagnostic.async("journey", alias, 2, () => expect(filingDialog(page)).toHaveCount(0));
  }
  async function openEntry(open: Locator, alias: EntryAlias) {
    diagnostic.journey(alias);
    const journey = { alias, opened: false, closed: false, focusReturned: false }; journeys.push(journey);
    await hydrated(open); await open.click(); await diagnostic.async("journey", alias, 0, () => expect(filingDialog(page)).toBeVisible()); journey.opened = true; await image(alias + "-open");
    const linked = filingDialog(page).getByLabel("Jobb", { exact: true }); await diagnostic.async("journey", alias, 1, () => expect(linked).toBeDisabled());
    await sample(linked, (alias + "-linked-job") as FieldAlias, false);
    await closeSheet(alias); journey.closed = true;
    const returnTarget = alias === "my-day" ? page.getByRole("heading", { name: "Min dag", exact: true }) : open;
    journey.focusReturned = await returnTarget.evaluate(e => e === document.activeElement); await diagnostic.async("journey", alias, 3, () => expect(returnTarget).toBeFocused());
  }
  async function settledWeek() {
    await hydrated(page.getByLabel("Vecka", { exact: true })); await page.getByLabel("Vecka", { exact: true }).fill(REPORT_DATE);
    await expect(page.getByRole("status").filter({ hasText: "L\u00e4ser tidrapporter\u2026" })).toHaveCount(0);
  }
  try {
    diagnostic.move("VIEWPORT"); await diagnostic.async("scenario", null, 0, () => page.setViewportSize(viewport));
    await diagnostic.op("FIXTURE_ENTRY", () => withTimeReportBrowserFixture(async f => diagnostic.op("FIXTURE_CALLBACK", async () => {
      const before = await f.snapshot(); await signIn(page, f.fx.users.montor);
      diagnostic.move("MY_DAY"); await page.goto("/my-day"); await page.getByLabel("Datum", { exact: true }).fill(REPORT_DATE);
      await openEntry(page.getByTestId(`my-day-booking-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }), "my-day");
      diagnostic.move("WORKSPACE"); await page.goto("/time-reports"); await settledWeek(); await sample(page.getByLabel("Vecka", { exact: true }), "workspace-week", true);
      const open = page.getByTestId("new-time-report"); const workspace = { alias: "workspace" as const, opened: false, closed: false, focusReturned: false }; journeys.push(workspace); diagnostic.journey("workspace"); await hydrated(open); await open.click(); const form = filingDialog(page); await diagnostic.async("journey", "workspace", 0, () => expect(form).toBeVisible()); workspace.opened = true; await image("workspace-form-open");
      await sample(form.getByLabel("Datum", { exact: true }), "form-date", true);
      const mode = selectWrapper(form, /^Ange tid som$/).getByRole("combobox"); await sample(mode, "form-mode", true);
      const hours = form.getByLabel("Timmar", { exact: true }); await hours.fill(""); await sample(hours, "form-hours-required-invalid", true);
      await diagnostic.async("scenario", null, 1, async () => expect(await hours.evaluate(e => (e as HTMLInputElement).required && (e as HTMLInputElement).validity.valueMissing && e.matches(":invalid"))).toBe(true));
      await sample(form.getByLabel("Jobb", { exact: true }), "form-optional-job", true); await sample(form.getByLabel("Anteckning", { exact: true }), "form-note", true);
      const bookingWrapper = selectWrapper(form, /^Bokning \(valfri\)$/), bookingWrapperCount = await bookingWrapper.count();
      expect(bookingWrapperCount === 0 || bookingWrapperCount === 1).toBe(true);
      const bookingPresent = bookingWrapperCount === 1; diagnostic.booking(bookingPresent);
      if (bookingPresent) await sample(bookingWrapper.getByRole("combobox"), "form-booking-select", true); else gaps.push("form-booking-select-not-rendered");
      await mode.selectOption("interval");
      await sample(form.getByLabel("Start", { exact: true }), "form-datetime-start", true); await sample(form.getByLabel("Slut", { exact: true }), "form-datetime-end", true); await closeSheet("workspace"); workspace.closed = true; workspace.focusReturned = await open.evaluate(e => e === document.activeElement); await diagnostic.async("journey", "workspace", 3, () => expect(open).toBeFocused());
      diagnostic.move("SCHEDULING"); await page.goto("/scheduling"); await hydrated(page.getByLabel("Datum", { exact: true })); await page.getByLabel("Datum", { exact: true }).fill(REPORT_DATE);
      await openEntry(page.getByTestId(`scheduling-booking-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }).first(), "scheduling-booking-block");
      diagnostic.move("RESOURCES"); await page.goto(`/jobs/${f.job.id}?tab=schedule`); await openEntry(page.getByTestId(`booking-summary-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }), "resources-booking-entry-job-host");
      entryAndFormNoWrites = JSON.stringify(await f.snapshot()) === JSON.stringify(before); diagnostic.sync("scenario", null, 2, () => expect(entryAndFormNoWrites).toBe(true));
      diagnostic.move("REVIEW"); const reports = await seedReviewReports(f), reviewBefore = await f.snapshot(); await signIn(page, f.fx.users.projektledare); await page.goto("/time-reports");
      const tab = page.getByRole("tab", { name: "Granska", exact: true }); await hydrated(tab); await tab.click(); await settledWeek();
      await sample(page.getByLabel("Vecka", { exact: true }), "review-week", true); await sample(page.getByLabel("Person", { exact: true }), "review-person-filter", true); await sample(page.getByLabel("Jobb", { exact: true }), "review-job-filter", true);
      await page.getByTestId(`time-report-row-${reports.own}`).getByRole("button", { name: "Granska", exact: true }).click();
      const review = page.getByRole("dialog", { name: "Granska tidrapport", exact: true }); await sample(review.getByLabel("Granskningsanteckning", { exact: true }), "review-note", true); await image("review-open"); await page.keyboard.press("Escape"); await expect(review).toHaveCount(0);
      reviewNoWrites = JSON.stringify(await f.snapshot()) === JSON.stringify(reviewBefore); diagnostic.sync("scenario", null, 3, () => expect(reviewNoWrites).toBe(true));
    }), { e09Strict: true })); diagnostic.move("FIXTURE_RETURN"); fixture = "COMPLETED"; strictCleanupFailed = false;
  } catch (error) {
    failed = true; fixture = "FAILED";
    if (error instanceof E09FixtureError) { fixtureFailure = error.category; strictCleanupFailed = error.cleanupFailed; }
    else fixtureFailure = "UNKNOWN";
    diagnostic.caught(fixtureFailure, strictCleanupFailed);
  } finally {
    diagnostic.body("FINALLY_ENTERED"); diagnostic.move("POOL_CLOSE");
    try { await closeAdminPool(); poolClosed = true; diagnostic.pool(true); } catch { failed = true; diagnostic.pool(false); }
    const observation = { schemaVersion: 1, evidence: "shared-field-surfaces-v1", caseId: selected.id, viewport,
      status: failed ? "FAILED" : "PASSED", fields, keyboard, journeys, images, gaps,
      noWrites: { entryAndForm: entryAndFormNoWrites, review: reviewNoWrites },
      cleanup: { fixture, fixtureFailure, strictCleanupFailed, adminPoolClosed: poolClosed, physicalAuthAbsence: "UNKNOWN" }, acceptance: 0 };
    const body = Buffer.from(JSON.stringify(observation)); diagnostic.size(() => expect(body.length <= 32 * 1024).toBe(true));
    diagnostic.attach("ENTERED");
    try { await info.attach("shared-fields-observation-v1", { body, contentType: "application/json" }); diagnostic.attach("PASSED"); } catch (error) { diagnostic.attach("FAILED"); throw error; }
    diagnostic.body("FINALLY_FINISHED");
  }
  diagnostic.body("POST_FINALLY");
  if (failed) { diagnostic.generic(); throw new Error("SHARED_FIELD_CAPTURE_OR_FIXTURE_FAILED"); }
});
