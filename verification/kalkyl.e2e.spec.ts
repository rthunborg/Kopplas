// Temporary #168 qualification only. Run alone with the stock local E2E setup
// and teardown. No additional fixture, send, acceptance or direct data write.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { adminQuery, closeAdminPool } from "../factories/admin-sql";
import { assertLocalStack } from "../support/test-env";

type Fixture = {
  adminA: { email: string; password: string };
  tenantA: { id: string };
  acceptedJob: { jobId: string; quoteId: string; sentVersionId: string };
  calc: { id: string; sectionId: string; rowIds: [string, string] };
};

test.describe.configure({ retries: 0, timeout: 120_000 });
test.use({ viewport: { width: 1440, height: 1800 }, trace: "off", video: "off", screenshot: "off" });

// Check the specific global-setup chain in one local read. The accepted
// snapshot (1,250 kr) is frozen independently of the 2,750 kr draft.
async function persisted(f: Fixture, reversed: boolean) {
  const { jobId, quoteId, sentVersionId } = f.acceptedJob;
  const [a, b] = f.calc.rowIds;
  const rows = await adminQuery<{ frozen: string }>(
    `select encode(sha256(convert_to(jsonb_build_array(q, v, a, l)::text, 'UTF8')), 'hex') as frozen
       from public.jobs j
       join public.quote_acceptances a on a.tenant_id=j.tenant_id and a.id=j.quote_acceptance_id
       join public.quotes q on q.tenant_id=j.tenant_id and q.id=a.quote_id
       join public.quote_versions v on v.tenant_id=j.tenant_id and v.quote_id=q.id
        and v.id=a.quote_version_id and v.id=j.quote_version_id
       join public.quote_version_lines l on l.tenant_id=j.tenant_id and l.quote_version_id=v.id
       join public.calculations c on c.tenant_id=j.tenant_id and c.id=v.calculation_id
       join public.calculation_sections s on s.tenant_id=j.tenant_id and s.calculation_id=c.id
      where j.tenant_id=$1 and j.id=$2 and q.id=$3 and v.id=$4 and c.id=$5 and s.id=$6
        and j.archived_at is null and a.archived_at is null and q.archived_at is null
        and v.archived_at is null and c.archived_at is null and s.archived_at is null
        and v.status='accepted' and v.version_number=1 and v.accepted_price_ore=125000
        and a.accepted_price_ore=125000 and a.source_sent_total_ore=125000 and l.source_calculation_row_id=$7
        and c.status='draft' and s.display_mode='detailed'
        and (select count(*) from public.jobs x where x.tenant_id=j.tenant_id and x.quote_version_id=v.id)=1
        and (select count(*) from public.quote_version_lines x where x.tenant_id=j.tenant_id and x.quote_version_id=v.id)=1
        and (select count(*)=2 and bool_and((r.vat_rate_bp=2500 and
             case when r.id=$7 then r.row_type='labor' and r.quantity=2 and r.unit_sell_ore=85000 and r.sort_order=$9
                  when r.id=$8 then r.row_type='material' and r.quantity=1 and r.unit_sell_ore=50000 and r.sort_order=$10
                  else false end) is true)
               from public.calculation_rows r
              where r.tenant_id=j.tenant_id and r.section_id=s.id and r.archived_at is null)`,
    [f.tenantA.id, jobId, quoteId, sentVersionId, f.calc.id, f.calc.sectionId, a, b, reversed ? 1 : 0, reversed ? 0 : 1],
  );
  expect(rows.length).toBe(1);
  return rows[0].frozen;
}

async function ready(locator: Locator) {
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate(el => Object.keys(el).some(key => key.startsWith("__react")))).toBe(true);
}

async function openJob(page: Page, f: Fixture, origin: string) {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await ready(submit);
  expect(new URL(page.url()).origin === origin).toBe(true);
  await page.getByLabel("E-post", { exact: true }).fill(f.adminA.email);
  await page.getByLabel("Lösenord", { exact: true }).fill(f.adminA.password);
  await submit.click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto("/jobs");
  const path = `/jobs/${f.acceptedJob.jobId}`;
  await page.locator(`a[data-testid="job-row"][href="${path}"]`).click();
  await expect(page).toHaveURL(path);
  const stage = page.getByTestId("job-stage-calculation");
  await ready(stage);
  await stage.click();
}

async function checkEditor(page: Page, f: Fixture, reversed: boolean) {
  const { jobId, quoteId, sentVersionId } = f.acceptedJob;
  await expect(page).toHaveURL(`/jobs/${jobId}?tab=calculation`);
  await expect(page.getByTestId("job-stage-calculation")).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("job-stage-quote")).toHaveAttribute("href", `/quotes/${quoteId}/versions/${sentVersionId}`);
  const panel = page.getByTestId("job-calculation-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("calculation-header").locator('input[name="id"]')).toHaveValue(f.calc.id);
  const section = panel.getByTestId("section-editor");
  await expect(section).toHaveCount(1);
  const grips = section.getByTestId("row-grip");
  await expect(grips).toHaveCount(2);
  const form = grips.first().locator("xpath=ancestor::form[1]");
  await expect(form.locator('input[name="section_id"]')).toHaveValue(f.calc.sectionId);
  const [a, b] = f.calc.rowIds;
  const expected = reversed ? [b, a] : [a, b];
  const forms = section.getByTestId("row-edit-form");
  await expect.poll(() => forms.locator('input[name="id"]').evaluateAll(
    inputs => inputs.map(input => (input as HTMLInputElement).value),
  )).toEqual(expected);
  await expect(form).toHaveAttribute("data-editor-ready", "true");
  await expect(form).toHaveAttribute("data-editor-protected", "false");
  await expect(panel.getByTestId("section-lifecycle-error")).toHaveCount(0);
  for (const [i, id] of expected.entries()) {
    await expect(forms.nth(i).getByLabel("Pris (kr)", { exact: true })).toHaveValue(id === a ? "850,00" : "500,00");
  }
  const totals = panel.getByTestId("totals-summary").filter({ visible: true });
  await expect(totals).toBeVisible();
  await expect(totals.getByTestId("summary-net")).toHaveText("2200,00 kr");
  await expect(totals.getByTestId("summary-vat")).toHaveText("550,00 kr");
  await expect(totals.getByTestId("summary-gross")).toHaveText("2750,00 kr");
  return grips;
}

test("35.8 | Kalkyl row drag persists inside the accepted job without changing its quote", async ({ page, browser, baseURL }) => {
  let phase = "local fixture";
  try {
    assertLocalStack();
    if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) throw new Error();
    const f: Fixture = JSON.parse(await readFile(resolve("tests/e2e/.auth/fixture.json"), "utf8"));
    if (f.calc.rowIds.length !== 2 || f.calc.rowIds[0] === f.calc.rowIds[1]) throw new Error();
    const frozen = await persisted(f, false);
    phase = "initial job and editor";
    await openJob(page, f, baseURL);
    const grips = await checkEditor(page, f, false);
    phase = "pointer drag";
    await expect(grips.first()).toBeEnabled();
    await grips.first().scrollIntoViewIfNeeded();
    await grips.last().scrollIntoViewIfNeeded();
    const start = await grips.first().boundingBox(), end = await grips.last().boundingBox();
    if (!start || !end) throw new Error();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    try {
      await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 6 });
      await expect(grips.last().locator("xpath=ancestor::li[1]")).toHaveAttribute("data-drop-target", "");
    } finally {
      await page.mouse.up();
    }
    phase = "saved permutation";
    await checkEditor(page, f, true);
    expect(await persisted(f, true) === frozen).toBe(true);
    phase = "reload";
    await page.reload();
    await checkEditor(page, f, true);
    phase = "independent sign-in";
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1800 } });
    try {
      const reader = await context.newPage();
      await openJob(reader, f, baseURL);
      phase = "fresh job readback";
      await checkEditor(reader, f, true);
      expect(await persisted(f, true) === frozen).toBe(true);
    } finally {
      await context.close();
    }
  } catch {
    throw new Error(`Kalkyl verification failed at ${phase}`);
  } finally {
    await closeAdminPool().catch(() => { throw new Error("Kalkyl local pool close failed"); });
  }
});
