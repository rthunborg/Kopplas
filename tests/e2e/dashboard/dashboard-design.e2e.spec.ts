/** General lane: ordinary seeded fixture only; no dashboard19/proxy dependency. */
import { test, expect } from "./guarded-test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

test.use({ trace: "off", video: "off", screenshot: "off" });

async function signIn(page: Page) {
  const fixture = JSON.parse(readFileSync(path.join(process.cwd(), "tests/e2e/.auth/fixture.json"), "utf8")) as {
    adminA: { email: string; password: string }; tenantA: { name: string };
  };
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in", exact: true });
  await submit.evaluate(element => new Promise<void>(resolve => {
    const tick = () => Object.keys(element).some(key => key.startsWith("__react")) ? resolve() : requestAnimationFrame(tick);
    tick();
  }));
  await page.getByLabel("E-post").fill(fixture.adminA.email);
  await page.getByLabel("Lösenord").fill(fixture.adminA.password);
  await submit.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("tenant-context")).toContainText(fixture.tenantA.name);
}

for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 900 }]) {
  test(`E35-14-T-AC4 E35-14-T-AC1 E35-14-T-loaded ${viewport.width} connected facts and keyboard destination`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    const pipeline = page.getByRole("region", { name: "Offertpipeline", exact: true });
    await expect(pipeline).toBeVisible();
    for (const name of ["Skickade", "Accepterade", "Förlorade", "Träffgrad", "Accepterat värde"]) {
      await expect(pipeline.getByLabel(name, { exact: true })).toBeVisible();
    }
    await expect(pipeline.locator("time")).toHaveAttribute("datetime", /\d{4}-\d{2}-\d{2}T/);
    const link = pipeline.getByRole("link", { name: "Visa offerter", exact: true });
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", "/quotes");
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/quotes$/);
    await expect(page.getByRole("heading", { name: "Offerter", exact: true })).toBeVisible();
  });
}
