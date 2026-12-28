import { test, expect } from "../support/resource-cdp-attachment";
import type { Route } from "@playwright/test";
import { withWorkspaceFixture } from "../../support/job-workspace-atdd";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

test("Jobb selection reports the latest pending read, without blocking superseding selection", async ({ resourcePage: page }) => {
  await withWorkspaceFixture(async f => {
    const first = f.jobs.editable.id, latest = f.jobs.prerequisite.id;
    await page.goto("/login");
    const submit = page.getByRole("button", { name: "Logga in", exact: true });
    await expect.poll(() => submit.evaluate(element =>
      Object.keys(element).some(key => key.startsWith("__react"))), { timeout: 10_000 }).toBe(true);
    await page.getByLabel("E-post", { exact: true }).fill(f.credentials.manager.email);
    await page.getByLabel("Lösenord", { exact: true }).fill(f.credentials.manager.password);
    await submit.click();
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
    await page.goto("/jobs");
    const firstRow = page.locator(`a[data-testid="job-row"][href="/jobs/${first}"]`);
    const latestRow = page.locator(`a[data-testid="job-row"][href="/jobs/${latest}"]`);
    await expect(firstRow).toBeVisible();
    await expect(latestRow).toBeVisible();
    const firstSignal = firstRow.getByTestId("navigation-pending-hint");
    const latestSignal = latestRow.getByTestId("navigation-pending-hint");
    const releaseFirst = deferred(), releaseLatest = deferred();
    const receivedFirst = deferred(), receivedLatest = deferred();
    const firstFinished = deferred(), latestFinished = deferred();
    let capturedFirst = false, capturedLatest = false;
    let firstDeliveryError: unknown;
    const intercept = async (route: Route) => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() !== "GET" || request.headers().rsc !== "1") {
        await route.continue(); return;
      }
      const isFirst = url.pathname === `/jobs/${first}` && !capturedFirst;
      const isLatest = url.pathname === `/jobs/${latest}` && !capturedLatest;
      if (!isFirst && !isLatest) { await route.continue(); return; }
      if (isFirst) capturedFirst = true; else capturedLatest = true;
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      (isFirst ? receivedFirst : receivedLatest).resolve();
      await (isFirst ? releaseFirst : releaseLatest).promise;
      try {
        await route.fulfill({ response });
      } catch (error) {
        if (!isFirst) throw error;
        // The router may cancel obsolete A. Retain the delivery error so
        // the test can distinguish an observed cancellation from other failures.
        firstDeliveryError = error;
      } finally {
        (isFirst ? firstFinished : latestFinished).resolve();
      }
    };
    await page.route("**/*", intercept);
    try {
      await firstRow.click();
      await receivedFirst.promise;
      await expect(firstSignal).toHaveAttribute("data-pending", "true");
      await expect(firstSignal.getByRole("status")).toHaveText("Läser jobb…");
      await expect(firstRow).not.toHaveAttribute("aria-current", "page");
      await expect(latestRow).toBeEnabled();

      await latestRow.click();
      await receivedLatest.promise;
      await expect(firstSignal).toHaveAttribute("data-pending", "false");
      await expect(latestSignal).toHaveAttribute("data-pending", "true");

      releaseLatest.resolve();
      await latestFinished.promise;
      await expect(page).toHaveURL(url => url.pathname === `/jobs/${latest}`);
      await expect(page.getByTestId("job-workspace-header").getByRole("heading", { name: "Prerequisite", exact: true })).toBeVisible();

      // Deliver the real older response after B is visibly committed, or
      // observe that the router has already cancelled it.
      releaseFirst.resolve();
      await firstFinished.promise;
      if (firstDeliveryError) {
        expect(String(firstDeliveryError)).toMatch(/abort|cancel|invalid interceptionid|already handled/i);
      }
      await expect(page).toHaveURL(url => url.pathname === `/jobs/${latest}`);
      await expect(page.getByTestId("job-workspace-header").getByRole("heading", { name: "Prerequisite", exact: true })).toBeVisible();
      await expect(page.locator(`a[data-testid="job-row"][href="/jobs/${latest}"]`)).toHaveAttribute("aria-current", "page");
    } finally {
      releaseFirst.resolve(); releaseLatest.resolve();
      await page.unroute("**/*", intercept);
    }
  });
});
