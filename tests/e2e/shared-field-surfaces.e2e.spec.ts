/** Two actual production field cases only; no runtime work during --list. */
import { createHash } from "node:crypto";
import type { Locator } from "@playwright/test";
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

for (const selected of CASES) test(selected.title, async ({ resourcePage: page }, info) => {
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
    expect(FIELD_ALIASES.includes(alias)).toBe(true);
    await expect(control).toBeVisible(); await control.scrollIntoViewIfNeeded();
    const departed = await control.evaluate(e => e === document.activeElement);
    if (departed) await page.keyboard.press("Shift+Tab");
    await expect(control).not.toBeFocused(); await control.scrollIntoViewIfNeeded(); await expect(control).not.toBeFocused();
    const rest = await measure(control); fields.push({ alias, state: "rest", sample: rest });
    expect(rest.focused).toBe(false); expect(rest.kind).not.toBe("OTHER");
    expect(rest.sunken && rest.transparentBorder && rest.borderBox).toBe(true);
    expect(rest.minHeight).toBe(48); expect(rest.fontSize).toBe(14); expect(rest.radius).toBe(6); expect(rest.padding).toEqual([8, 12, 8, 12]);
    expect(rest.bounds.every(Number.isFinite) && rest.padding.every(Number.isFinite) && Number.isFinite(rest.radius)).toBe(true);
    expect(rest.viewportContained && rest.centerHit).toBe(true);
    const proof = { alias, restUnfocused: true, departedByShiftTab: departed, focusedByTab: false, leftByShiftTab: false, disabledSkipped: false };
    keyboard.push(proof);
    if (focus && !rest.disabled) {
      for (let count = 0; count < 40; count++) {
        await page.keyboard.press("Tab");
        if (await control.evaluate(e => e === document.activeElement)) { proof.focusedByTab = true; break; }
      }
      expect(proof.focusedByTab).toBe(true);
      const active = await measure(control); fields.push({ alias, state: "keyboard-focus", sample: active });
      expect(active.focused && active.focusVisible && active.inkInset1px && !active.outerOpaqueShadow).toBe(true);
      expect(active.bounds.slice(2)).toEqual(rest.bounds.slice(2)); expect(active.viewportContained && active.centerHit).toBe(true);
      await image(alias + "-focus"); await page.keyboard.press("Shift+Tab");
      proof.leftByShiftTab = !(await control.evaluate(e => e === document.activeElement)); expect(proof.leftByShiftTab).toBe(true);
    } else if (rest.disabled) {
      await page.keyboard.press("Tab"); proof.disabledSkipped = !(await control.evaluate(e => e === document.activeElement)); expect(proof.disabledSkipped).toBe(true);
    }
  }
  async function closeSheet() {
    await page.keyboard.press("Escape"); const discard = page.getByRole("button", { name: "L\u00e4mna utan att spara", exact: true });
    if (await discard.isVisible()) await discard.click(); await expect(filingDialog(page)).toHaveCount(0);
  }
  async function openEntry(open: Locator, alias: EntryAlias) {
    const journey = { alias, opened: false, closed: false, focusReturned: false }; journeys.push(journey);
    await hydrated(open); await open.click(); await expect(filingDialog(page)).toBeVisible(); journey.opened = true; await image(alias + "-open");
    const linked = filingDialog(page).getByLabel("Jobb", { exact: true }); await expect(linked).toBeDisabled();
    await sample(linked, (alias + "-linked-job") as FieldAlias, false);
    await closeSheet(); journey.closed = true;
    const returnTarget = alias === "my-day" ? page.getByRole("heading", { name: "Min dag", exact: true }) : open;
    journey.focusReturned = await returnTarget.evaluate(e => e === document.activeElement); await expect(returnTarget).toBeFocused();
  }
  async function settledWeek() {
    await hydrated(page.getByLabel("Vecka", { exact: true })); await page.getByLabel("Vecka", { exact: true }).fill(REPORT_DATE);
    await expect(page.getByRole("status").filter({ hasText: "L\u00e4ser tidrapporter\u2026" })).toHaveCount(0);
  }
  try {
    await page.setViewportSize(viewport);
    await withTimeReportBrowserFixture(async f => {
      const before = await f.snapshot(); await signIn(page, f.fx.users.montor);
      await page.goto("/my-day"); await page.getByLabel("Datum", { exact: true }).fill(REPORT_DATE);
      await openEntry(page.getByTestId(`my-day-booking-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }), "my-day");
      await page.goto("/time-reports"); await settledWeek(); await sample(page.getByLabel("Vecka", { exact: true }), "workspace-week", true);
      const open = page.getByTestId("new-time-report"); const workspace = { alias: "workspace" as const, opened: false, closed: false, focusReturned: false }; journeys.push(workspace); await hydrated(open); await open.click(); const form = filingDialog(page); await expect(form).toBeVisible(); workspace.opened = true; await image("workspace-form-open");
      await sample(form.getByLabel("Datum", { exact: true }), "form-date", true);
      await sample(form.getByLabel("Ange tid som", { exact: true }), "form-mode", true);
      const hours = form.getByLabel("Timmar", { exact: true }); await hours.fill(""); await sample(hours, "form-hours-required-invalid", true);
      expect(await hours.evaluate(e => (e as HTMLInputElement).required && (e as HTMLInputElement).validity.valueMissing && e.matches(":invalid"))).toBe(true);
      await sample(form.getByLabel("Jobb", { exact: true }), "form-optional-job", true); await sample(form.getByLabel("Anteckning", { exact: true }), "form-note", true);
      const booking = form.getByLabel("Bokning (valfri)", { exact: true });
      if (await booking.count()) await sample(booking, "form-booking-select", true); else gaps.push("form-booking-select-not-rendered");
      await form.getByLabel("Ange tid som", { exact: true }).selectOption("interval");
      await sample(form.getByLabel("Start", { exact: true }), "form-datetime-start", true); await sample(form.getByLabel("Slut", { exact: true }), "form-datetime-end", true); await closeSheet(); workspace.closed = true; workspace.focusReturned = await open.evaluate(e => e === document.activeElement); await expect(open).toBeFocused();
      await page.goto("/scheduling"); await hydrated(page.getByLabel("Datum", { exact: true })); await page.getByLabel("Datum", { exact: true }).fill(REPORT_DATE);
      await openEntry(page.getByTestId(`scheduling-booking-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }).first(), "scheduling-booking-block");
      await page.goto(`/jobs/${f.job.id}?tab=schedule`); await openEntry(page.getByTestId(`booking-summary-${f.ownBooking}`).getByRole("button", { name: "Rapportera tid", exact: true }), "resources-booking-entry-job-host");
      entryAndFormNoWrites = JSON.stringify(await f.snapshot()) === JSON.stringify(before); expect(entryAndFormNoWrites).toBe(true);
      const reports = await seedReviewReports(f), reviewBefore = await f.snapshot(); await signIn(page, f.fx.users.projektledare); await page.goto("/time-reports");
      const tab = page.getByRole("tab", { name: "Granska", exact: true }); await hydrated(tab); await tab.click(); await settledWeek();
      await sample(page.getByLabel("Vecka", { exact: true }), "review-week", true); await sample(page.getByLabel("Person", { exact: true }), "review-person-filter", true); await sample(page.getByLabel("Jobb", { exact: true }), "review-job-filter", true);
      await page.getByTestId(`time-report-row-${reports.own}`).getByRole("button", { name: "Granska", exact: true }).click();
      const review = page.getByRole("dialog", { name: "Granska tidrapport", exact: true }); await sample(review.getByLabel("Granskningsanteckning", { exact: true }), "review-note", true); await image("review-open"); await page.keyboard.press("Escape"); await expect(review).toHaveCount(0);
      reviewNoWrites = JSON.stringify(await f.snapshot()) === JSON.stringify(reviewBefore); expect(reviewNoWrites).toBe(true);
    }, { e09Strict: true }); fixture = "COMPLETED"; strictCleanupFailed = false;
  } catch (error) {
    failed = true; fixture = "FAILED";
    if (error instanceof E09FixtureError) { fixtureFailure = error.category; strictCleanupFailed = error.cleanupFailed; }
    else fixtureFailure = "UNKNOWN";
  } finally {
    try { await closeAdminPool(); poolClosed = true; } catch { failed = true; }
    const observation = { schemaVersion: 1, evidence: "shared-field-surfaces-v1", caseId: selected.id, viewport,
      status: failed ? "FAILED" : "PASSED", fields, keyboard, journeys, images, gaps,
      noWrites: { entryAndForm: entryAndFormNoWrites, review: reviewNoWrites },
      cleanup: { fixture, fixtureFailure, strictCleanupFailed, adminPoolClosed: poolClosed, physicalAuthAbsence: "UNKNOWN" }, acceptance: 0 };
    const body = Buffer.from(JSON.stringify(observation)); expect(body.length <= 32 * 1024).toBe(true);
    await info.attach("shared-fields-observation-v1", { body, contentType: "application/json" });
  }
  if (failed) throw new Error("SHARED_FIELD_CAPTURE_OR_FIXTURE_FAILED");
});
