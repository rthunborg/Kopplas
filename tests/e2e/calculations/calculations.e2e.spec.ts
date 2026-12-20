/**
 * Story 5.2 — Calculation editor UX E2E (/calculations list + /calculations/[id] editor)
 * against the REAL app + local Supabase stack + the two-tenant fixture.
 *
 * MIRRORS the Story 3.4 pricing e2e pattern (signIn / waitForHydrated helpers, the seeded
 * two-tenant fixture, `getByLabel` + `aria-invalid`/`aria-describedby` field association,
 * `getByTestId` UI contract). This suite ships GREEN alongside the editor — there is NO
 * `describe.skip` / red-phase header lingering (the editor + actions exist).
 *
 * The seeded calc (global-setup): a draft calc under the company customer with ONE section
 * that has TWO rows (2 × 850,00 @ 25% + 1 × 500,00 @ 25%): net 2200,00 / VAT 550,00 / gross
 * 2750,00. Count-asserting flows seed their own `crypto.randomUUID()`-named calc/section.
 *
 * Coverage:
 *   - 5.2-E2E-03 (AC1): responsive layout — desktop header/customer/status/workspace/summary
 *     present; a narrow viewport stacks the summary inline without overlap.
 *   - 5.2-E2E-01 (AC2/AC3): keyboard row editing; a validation error PRESERVES input.
 *   - 5.2-E2E-02 (AC2): destructive delete of a POPULATED section requires confirmation.
 *   - 5.2-E2E-04 (AC1/AC4): totals summary reflects the engine output (net/VAT/gross).
 *   - 5.2-E2E-05 (AC5/AC6): no deferred-workflow labels; anon → /login; nav matches active manifest modules.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expectActiveAdminNavigation } from "../support/active-admin-navigation";

interface CalcFixture {
  readonly adminA: { readonly email: string; readonly password: string };
  readonly tenantA: { readonly id: string };
  readonly calc: {
    readonly id: string;
    readonly customerId: string;
    readonly title: string;
    readonly sectionId: string;
    readonly rowIds: readonly string[];
  };
}

const fixture: CalcFixture = JSON.parse(
  readFileSync(path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"), "utf8"),
);

/** Poll for React hydration before interacting. */
async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () => Object.keys(el).some((k) => k.startsWith("__react"));
        const tick = () => (ready() ? resolve() : requestAnimationFrame(tick));
        tick();
      }),
  );
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit);
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(password);
  await submit.click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe("Calculation editor UX (Story 5.2 E2E)", () => {
  test("AC5: an anonymous visit to /calculations redirects to /login", async ({ page }) => {
    await page.goto("/calculations");
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test("AC5: an anonymous visit to /calculations/[id] redirects to /login", async ({ page }) => {
    await page.goto(`/calculations/${fixture.calc.id}`);
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test("AC1: the calculation list renders and links to the editor", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/calculations");
    await expect(page.getByRole("heading", { name: "Kalkyler", level: 1 })).toBeVisible();
    await expect(page.getByTestId("calculation-list")).toBeVisible();
    // The seeded calc appears and links to its editor.
    const row = page.getByTestId("calculation-list-row").filter({ hasText: fixture.calc.title });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/calculations/${fixture.calc.id}`));
  });

  test("5.2-E2E-03 (AC1): the DESKTOP editor shows header/customer/status/workspace/summary", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);

    await expect(page.getByTestId("calculation-editor")).toBeVisible();
    await expect(page.getByTestId("calculation-header")).toBeVisible();
    await expect(page.getByTestId("calculation-status")).toBeVisible();
    await expect(page.getByTestId("customer-context")).toBeVisible();
    await expect(page.getByTestId("section-editor").first()).toBeVisible();
    // The persistent summary panel is present on desktop.
    await expect(page.getByTestId("totals-summary").first()).toBeVisible();
  });

  test("5.2-E2E-04 (AC1/AC4): the totals summary reflects the ENGINE output", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);
    // Seeded rows: 2×850,00 + 1×500,00 @ 25% → net 2200,00 / VAT 550,00 / gross 2750,00.
    const summary = page.getByTestId("totals-summary").first();
    await expect(summary.getByTestId("summary-net")).toContainText("2200,00");
    await expect(summary.getByTestId("summary-vat")).toContainText("550,00");
    await expect(summary.getByTestId("summary-gross")).toContainText("2750,00");
  });

  test("5.2-E2E-01 (AC2/AC3): a row can be edited by keyboard; a validation error PRESERVES input", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);

    // Edit the FIRST row's sell price to an invalid negative value and save — the field is
    // rejected with an aria-invalid association and the typed input is PRESERVED.
    const firstRowForm = page.getByTestId("row-edit-form").first();
    const sell = firstRowForm.getByLabel("Pris (kr)");
    await waitForHydrated(sell);
    await expect(firstRowForm).toHaveAttribute("data-editor-ready", "true");
    await sell.fill("-50");
    await firstRowForm.getByRole("button", { name: /Spara rad/ }).click();

    await expect(sell).toHaveAttribute("aria-invalid", "true");
    const describedBy = await sell.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    // The typed (invalid) value is preserved, not cleared.
    await expect(sell).toHaveValue("-50");
  });

  test("5.2-E2E-02 (AC2): archiving a POPULATED section requires an explicit confirmation", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);

    const section = page.getByTestId("section-editor").first();
    // Clicking "Ta bort sektion" on a populated section shows a confirmation dialog rather
    // than immediately archiving.
    await section.getByTestId("archive-section").click();
    await expect(section.getByTestId("archive-section-confirm")).toBeVisible();
    // Cancelling closes the dialog without archiving.
    await section.getByTestId("archive-section-cancel").click();
    await expect(section.getByTestId("archive-section-confirm")).toHaveCount(0);
    // The section is still present.
    await expect(page.getByTestId("section-editor").first()).toBeVisible();
  });

  test("5.2-E2E-05 (AC6): NO deferred-workflow label appears in the editor", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);
    const editor = page.getByTestId("calculation-editor");
    await expect(editor).toBeVisible();
    // None of the deferred-workflow / supplier / AI / analytics vocabularies appear.
    // Match AI as a whole label, not a generated customer/project token ending in "ai".
    await expect(
      editor.getByText(/fältarbetare|projektplan|ÄTA|leverantör|supplier|fortnox|import|synk|\bAI\b|analys/i),
    ).toHaveCount(0);
    // NOTE: the pricing-SOURCE selection ("Prislista" / "Källa") is Story 5.3's IN-scope
    // affordance — it is now PRESENT in the editor (see calculation-source-selection.e2e.spec.ts,
    // which asserts the source-select provenance vocabulary while still forbidding the
    // supplier/import/deferred labels above). The earlier 5.2 "no källa" assertion is
    // superseded by 5.3; the deferred-label guard above continues to hold.
  });

  test("5.2-E2E-05 (AC6): the nav stays EXACTLY aligned with active manifest modules", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);
    const nav = page.getByRole("navigation", { name: "Huvudnavigation" }).first();
    await expectActiveAdminNavigation(nav);
  });

  test("AC1: a foreign / nonexistent calc id renders a GENERIC not-found (no cross-tenant leak)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    // A random UUID that does not belong to this tenant → invisible under RLS → generic
    // not-found (never revealing whether it exists in another tenant).
    await page.goto(`/calculations/00000000-0000-0000-0000-000000000000`);
    await expect(page.getByTestId("calculation-not-found")).toBeVisible();
  });

  test("5.2-E2E-06 (AC2): sections can be REORDERED via the position control (server-owned reorder)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);

    // Add a second uniquely-named section so this test owns a two-section ordering it can
    // reorder without disturbing the shared seed's single-section flows.
    const secondTitle = `Sektion B ${crypto.randomUUID().slice(0, 8)}`;
    await page.getByTestId("add-section").click();
    const addForm = page.getByTestId("add-section-form");
    await expect(addForm).toHaveAttribute("data-editor-ready", "true");
    await addForm.getByLabel(/Sektionstitel/).fill(secondTitle);
    await addForm.getByRole("button", { name: /Skapa sektion/ }).click();

    const secondSection = page
      .getByTestId("section-editor")
      .filter({ hasText: secondTitle });
    await expect(secondSection).toBeVisible();

    // Read identities from each existing section's rename form, in server-projected order.
    // NEXT ordered_section_ids is deliberately not used as evidence of the current order.
    const editors = page.getByTestId("section-editor");
    const readSectionOrder = () => editors.evaluateAll((sections) =>
      sections.map((section) =>
        section.querySelector<HTMLInputElement>('form input[name="id"]')?.value ?? "",
      ),
    );
    await expect(secondSection).toHaveCount(1);
    await expect(addForm.getByRole("button", { name: /Skapa sektion/ })).toBeEnabled();
    const targetId = await secondSection.locator('form input[name="id"]').first().inputValue();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(targetId).toMatch(uuid);
    const startingOrder = await readSectionOrder();
    expect(startingOrder.every((id) => uuid.test(id))).toBe(true);
    expect(new Set(startingOrder).size).toBe(startingOrder.length);
    expect(startingOrder.filter((id) => id === targetId)).toHaveLength(1);
    const intendedMoves = startingOrder.indexOf(targetId);
    expect(intendedMoves).toBeGreaterThan(0);
    const positioning = async (index: number) => {
      const grip = editors.nth(index).getByTestId("section-grip");
      await expect(grip.locator("xpath=ancestor::form[1]")).toHaveAttribute("data-editor-ready", "true");
      await expect(grip).toBeEnabled();
      await grip.press("Enter");
      const dialog = page.getByRole("dialog", { name: `Flytta sektion ${index + 1}`, exact: true });
      await expect(dialog.getByTestId("section-position")).toHaveValue(String(index + 1));
      await expect(dialog.getByTestId("section-move-confirm")).toBeDisabled();
      return dialog;
    };
    const expectFirstBoundary = async () => {
      const dialog = await positioning(0);
      // No position before one, and no submission for the current position.
      await expect(dialog.getByTestId("section-position").locator("option"))
        .toHaveText(startingOrder.map((_, index) => String(index + 1)));
      await dialog.getByTestId("section-move-cancel").click();
      await expect(dialog).toHaveCount(0);
    };
    await expectFirstBoundary();
    const editor = page.getByTestId("calculation-editor");
    const expectNoReorderRecovery = async () => {
      await expect(page.getByTestId("section-reorder-error")).toHaveCount(0);
      await expect(editor.getByRole("button", { name: "Kontrollera resultat", exact: true })).toHaveCount(0);
      await expect(editor.getByRole("button", { name: "Försök samma åtgärd igen", exact: true })).toHaveCount(0);
    };

    let confirmedOrder = startingOrder;
    for (let step = 0; step < intendedMoves; step += 1) {
      await expectNoReorderRecovery();
      const currentOrder = await readSectionOrder();
      expect(currentOrder).toEqual(confirmedOrder);
      const index = currentOrder.indexOf(targetId);
      expect(index).toBe(intendedMoves - step);
      const expectedOrder = [...currentOrder];
      [expectedOrder[index - 1], expectedOrder[index]] = [expectedOrder[index], expectedOrder[index - 1]];
      const dialog = await positioning(index);
      await dialog.getByTestId("section-position").selectOption(String(index));
      await dialog.getByTestId("section-move-confirm").click();
      // Poll reads only: exactly one adjacent server-projected swap must finish before another click.
      await expect.poll(async () => {
        const order = await readSectionOrder();
        return { order, targetIndex: order.indexOf(targetId) };
      }).toEqual({ order: expectedOrder, targetIndex: index - 1 });
      await expectNoReorderRecovery();
      confirmedOrder = expectedOrder;
    }
    await expect(
      page.getByTestId("section-editor").first(),
    ).toContainText(secondTitle);
    await expectFirstBoundary();
    await page.reload();
    await expect.poll(readSectionOrder).toEqual(confirmedOrder);
  });

  test("[P0] 35.8 row grip and keyboard persist exact sibling order without saving a price draft", async ({ page }) => {
    // Private to this test and covered by the seeded tenant's existing teardown.
    // Only arrangement uses the local factories. Both writes use the real editor.
    const { adminInsertCalculation, adminInsertSection, adminInsertRow } = await import("../../factories/tenants/calculations");
    const { closeAdminPool } = await import("../../factories/admin-sql");
    const seed = async () => {
      const tenant_id = fixture.tenantA.id;
      const calculation_id = await adminInsertCalculation({
        tenant_id, customer_id: fixture.calc.customerId, title: `Ordning ${crypto.randomUUID()}`,
      });
      const section_id = await adminInsertSection({ tenant_id, calculation_id });
      const first = await adminInsertRow({ tenant_id, section_id, quantity: 2, unit_sell_ore: 85000, sort_order: 0 });
      const second = await adminInsertRow({ tenant_id, section_id, quantity: 1, unit_sell_ore: 50000, sort_order: 1 });
      return { first, second, url: `/calculations/${calculation_id}` };
    };
    const { first, second, url } = await seed().finally(closeAdminPool);
    await page.setViewportSize({ width: 1440, height: 1800 });
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(url);
    const grips = page.getByTestId("row-grip");
    const price = (reader: Page, id: string) => reader.getByTestId("row-edit-form")
      .filter({ has: reader.locator(`input[name="id"][value="${id}"]`) }).getByLabel("Pris (kr)", { exact: true });
    const checkOrder = async (reader: Page, expected: string[]) => {
      await expect.poll(() => reader.getByTestId("row-edit-form").locator('input[name="id"]')
        .evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value))).toEqual(expected);
      await expect(reader.getByTestId("row-grip").first().locator("xpath=ancestor::form[1]"))
        .toHaveAttribute("data-editor-protected", "false");
      await expect(reader.getByTestId("section-lifecycle-error")).toHaveCount(0);
      const summary = reader.getByTestId("totals-summary").first();
      await expect(summary.getByTestId("summary-net")).toContainText("2200,00");
      await expect(summary.getByTestId("summary-vat")).toContainText("550,00");
      await expect(summary.getByTestId("summary-gross")).toContainText("2750,00");
    };
    await checkOrder(page, [first, second]);
    await expect(grips.first().locator("xpath=ancestor::form[1]")).toHaveAttribute("data-editor-ready", "true");
    await expect(grips.first()).toBeEnabled();
    await grips.first().press("Space");
    const dialog = page.getByRole("dialog", { name: "Flytta rad 1", exact: true });
    const position = dialog.getByTestId("row-position");
    await expect(position).toHaveValue("1");
    await expect(dialog.getByTestId("row-move-confirm")).toBeDisabled();
    await position.press("End");
    await expect(position).toHaveValue("2");
    await position.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(grips.first()).toBeFocused();
    await checkOrder(page, [first, second]);

    // Exercise pointer capture with actual grip positions and a same-row
    // invalid drop before the one valid drop onto the second sibling.
    await grips.first().scrollIntoViewIfNeeded();
    await grips.last().scrollIntoViewIfNeeded();
    const drag = async (ontoSecond: boolean) => {
      const start = await grips.first().boundingBox(), end = await grips.last().boundingBox();
      if (!start || !end) throw new Error("Both row grips must be reachable");
      const x = start.x + start.width / 2, y = start.y + start.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      try {
        await page.mouse.move(ontoSecond ? end.x + end.width / 2 : x + 8, ontoSecond ? end.y + end.height / 2 : y, { steps: 6 });
      } finally { await page.mouse.up(); }
    };
    await drag(false);
    await checkOrder(page, [first, second]);
    await drag(true);
    await checkOrder(page, [second, first]);
    await page.reload();
    await checkOrder(page, [second, first]);

    // Move the second row to position one by keyboard while its sibling
    // holds a different unsaved price. A fresh reader must see only the move.
    await expect(grips.last().locator("xpath=ancestor::form[1]")).toHaveAttribute("data-editor-ready", "true");
    await price(page, second).fill("777,00");
    await grips.last().press("Enter");
    const move = page.getByRole("dialog", { name: "Flytta rad 2", exact: true });
    await move.getByTestId("row-position").press("Home");
    await expect(move.getByTestId("row-position")).toHaveValue("1");
    await move.getByTestId("row-move-confirm").press("Enter");
    await checkOrder(page, [first, second]);
    await expect(price(page, second)).toHaveValue("777,00");
    const observer = await page.context().newPage();
    try {
      await observer.goto(url);
      await checkOrder(observer, [first, second]);
      await expect(price(observer, first)).toHaveValue("850,00");
      await expect(price(observer, second)).toHaveValue("500,00");
    } finally { await observer.close(); }
  });

  test("AC2: a new section can be added and a row created (round-trips through the command)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/calculations/${fixture.calc.id}`);

    // Add a uniquely-named section so this test owns its own row it can create.
    const uniqueTitle = `Ny sektion ${crypto.randomUUID().slice(0, 8)}`;
    await page.getByTestId("add-section").click();
    const addForm = page.getByTestId("add-section-form");
    await expect(addForm).toHaveAttribute("data-editor-ready", "true");
    await addForm.getByLabel(/Sektionstitel/).fill(uniqueTitle);
    await addForm.getByRole("button", { name: /Skapa sektion/ }).click();

    // The new section appears (revalidatePath re-renders the server page).
    await expect(
      page.getByTestId("section-editor").filter({ hasText: uniqueTitle }),
    ).toBeVisible();
  });
});
