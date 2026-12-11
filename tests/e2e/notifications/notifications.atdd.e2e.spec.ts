/**
 * Story 13.2 browser acceptance coverage.
 *
 * The assertions drive the authenticated production-mode app against per-recipient
 * local fixture rows. Database authority and raw-write negatives belong to the
 * integration/RLS suite.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

type Credentials = { readonly email: string; readonly password: string };
type NotificationFixture = {
  readonly notifications: {
    readonly administrator: Credentials;
    readonly projectManager: Credentials;
    readonly salesperson: Credentials;
    readonly installer: Credentials;
    readonly finance: Credentials;
    readonly empty: Credentials;
    readonly storedRoute: string;
  };
};
type NotificationRole = keyof Omit<NotificationFixture["notifications"], "storedRoute">;

const FIXTURE_PATH = path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json");

let cachedFixture: NotificationFixture | undefined;

function fixture(): NotificationFixture {
  cachedFixture ??= JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as NotificationFixture;
  return cachedFixture;
}

async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const tick = () =>
          Object.keys(element).some((key) => key.startsWith("__react"))
            ? resolve()
            : requestAnimationFrame(tick);
        tick();
      }),
  );
}

async function signIn(page: Page, credentials: Credentials, landing: "/dashboard" | "/my-day" = "/dashboard"): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit);
  await page.getByLabel("E-post").fill(credentials.email);
  await page.getByLabel("Lösenord").fill(credentials.password);
  await submit.click();
  await expect(page).toHaveURL(landing);
}

async function openBell(page: Page): Promise<Locator> {
  const bell = page.getByRole("button", { name: /notiser/i });
  await expect(bell).toBeVisible();
  await bell.click();
  const popover = page.getByRole("dialog", { name: /notiser/i });
  await expect(popover).toBeVisible();
  return popover;
}

test.describe("Story 13.2 In-app-notiser — bell, center och inställningar (ATDD RED)", () => {
  const validRoles: ReadonlyArray<readonly [string, NotificationRole]> = [
    ["Företagsadmin", "administrator"],
    ["Projektledare", "projectManager"],
    ["Säljare", "salesperson"],
    ["Montör", "installer"],
    ["Ekonomi", "finance"],
  ];

  for (const [roleName, role] of validRoles) {
    test(`[P0] ${roleName} sees the personal bell with a capped 9+ unread count`, async ({ page }) => {
      await signIn(page, fixture().notifications[role], role === "installer" ? "/my-day" : "/dashboard");
      const bell = page.getByRole("button", { name: /notiser.*9\+/i });
      await expect(bell).toBeVisible();
      await expect(bell).toHaveAccessibleName(/9\+.*olästa notiser/i);
      await expect(page.getByRole("navigation", { name: "Huvudnavigation" }).getByRole("link", { name: /notiser/i })).toHaveCount(0);
    });
  }

  test("[P0] Bell popover lists the latest personal notifications and opens the personal center", async ({ page }) => {
    await signIn(page, fixture().notifications.administrator);
    const popover = await openBell(page);
    await expect(popover.getByRole("list").getByRole("listitem")).toHaveCount(10);
    await expect(popover.getByRole("button", { name: "Markera alla som lästa" })).toBeVisible();
    await popover.getByRole("link", { name: "Visa alla" }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("heading", { name: "Notiser" })).toBeVisible();
  });

  test("[P0] A stored notification link marks the item read and opens its entitled destination", async ({ page }) => {
    const data = fixture().notifications;
    await signIn(page, data.administrator);
    const popover = await openBell(page);
    const notification = popover.getByRole("listitem").filter({ hasText: /uppföljning/i }).first();
    await notification.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`${data.storedRoute.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    await page.goBack();
    await expect(page.getByRole("button", { name: /notiser.*olästa notiser/i })).not.toHaveAccessibleName(/9\+.*olästa notiser/i);
  });

  test("[P0] Notification center applies module/category, read-state, and date filters together", async ({ page }) => {
    await signIn(page, fixture().notifications.projectManager);
    await page.goto("/notifications");
    await page.getByLabel("Modul eller kategori").selectOption("quotes");
    await page.getByLabel("Lässtatus").selectOption("unread");
    await page.getByLabel("Från datum").fill("2026-09-01");
    const rows = page.getByRole("main").getByRole("listitem");
    await expect(rows.first()).toContainText(/uppföljning/i);
    await expect(rows).toHaveCount(10);
    for (let index = 0; index < 10; index += 1) {
      await expect(rows.nth(index)).toHaveAccessibleName("oläst");
    }
  });

  test("[P1] Marking one notification as read updates the bell and row state", async ({ page }) => {
    await signIn(page, fixture().notifications.salesperson);
    await page.goto("/notifications");
    const row = page.getByRole("listitem").filter({ hasText: /uppföljning/i }).first();
    await expect(row).toHaveAccessibleName("oläst");
    await row.getByRole("button", { name: "Markera som läst" }).click();
    await expect(row).toHaveAccessibleName("läst");
    await expect(page.getByRole("button", { name: /notiser/i })).toHaveAccessibleName(/olästa notiser/i);
  });

  test("[P1] Mark all read updates the popover and persists after reload", async ({ page }) => {
    await signIn(page, fixture().notifications.finance);
    const popover = await openBell(page);
    await popover.getByRole("button", { name: "Markera alla som lästa" }).click();
    await expect(popover.getByText("Inga olästa notiser")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /notiser/i })).not.toHaveAccessibleName(/olästa notiser/i);
  });

  test("[P1] Failed optimistic mark-read restores persisted state and offers recovery after reload", async ({ page }) => {
    await signIn(page, fixture().notifications.administrator);
    await page.goto("/notifications");
    // Intentional fault injection: it must exercise rollback, never manufacture a successful UI response.
    await page.route("**/api/notifications/*/read", (route) => route.fulfill({ status: 500, body: "{}" }));
    const row = page.getByRole("listitem", { name: "oläst", exact: true }).filter({ hasText: /uppföljning/i }).first();
    await row.getByRole("button", { name: "Markera som läst" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /kunde inte markera.*försök igen/i })).toBeVisible();
    await expect(row).toHaveAccessibleName(/oläst/i);
    await page.unroute("**/api/notifications/*/read");
    await page.reload();
    await expect(row).toHaveAccessibleName(/oläst/i);
  });

  test("[P0] Bell restores the known persisted unread state when one acknowledgement and reconciliation both fail", async ({ page }) => {
    await signIn(page, fixture().notifications.administrator);
    const popover = await openBell(page);
    await page.route("**/api/notifications/*/read", (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.route("**/api/notifications", (route) => route.fulfill({ status: 500, body: "{}" }));
    const notification = popover.getByRole("listitem", { name: "oläst", exact: true }).first();
    await notification.getByRole("link").click();
    await expect(popover.getByRole("alert")).toContainText(/kunde inte markera.*försök igen/i);
    await expect(notification).toHaveAccessibleName("oläst");
    await expect(page.getByRole("button", { name: /notiser/i })).toHaveAccessibleName(/olästa notiser/i);
  });

  test("[P0] Bell restores known persisted state when mark-all and reconciliation both fail", async ({ page }) => {
    // Finance consumed its shared unread fixture in the successful mark-all proof above.
    // Project manager has not mutated notifications in this file, so this test starts
    // from a known enabled mark-all control before injecting either failure.
    await signIn(page, fixture().notifications.projectManager);
    const popover = await openBell(page);
    const markAll = popover.getByRole("button", { name: "Markera alla som lästa" });
    await expect(markAll).toBeEnabled();
    await page.route("**/api/notifications/read-all", (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.route("**/api/notifications", (route) => route.fulfill({ status: 500, body: "{}" }));
    await markAll.click();
    await expect(popover.getByRole("alert")).toContainText(/kunde inte markera.*försök igen/i);
    await expect(popover.getByRole("listitem", { name: "oläst", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /notiser/i })).toHaveAccessibleName(/olästa notiser/i);
  });

  test("[P0] Profile preferences group the active category by module", async ({ page }, testInfo) => {

    // N14-WITNESS-V1-BEGIN (source-owned inert Node annotation only)
    let n14Sequence = 0;
    let n14Channel = -1, n14DefaultView = -1, n14Anchor = -1, n14DefaultAttach = -1, n14Pending = -1, n14Error = -1;
    function n14Witness(event: number, track: number, site: number, visit: number) {
      const sequence = n14Sequence++;
      try {
        testInfo.annotations.push({ type: "kopplas.n14.progress.v1", description: JSON.stringify([1, testInfo.retry, sequence, track, event, site, visit]) });
      } catch { /* No fallback, suppression of original error, or invented unavailable claim. */ }
    }
    try {
      n14Witness(0, 0, 175, 0);
      n14Witness(1, 0, 1, 0);
    await signIn(page, fixture().notifications.projectManager);
      n14Witness(2, 0, 1, 0);
      n14Witness(1, 0, 2, 0);
    await page.getByRole("button", { name: /profil/i }).click();
      n14Witness(2, 0, 2, 0);
      n14Witness(1, 0, 3, 0);
    const initialPreferencesResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "GET");
      n14Witness(2, 0, 3, 0);
      n14Witness(1, 0, 4, 0);
    await page.getByRole("link", { name: "Notisinställningar" }).click();
      n14Witness(2, 0, 4, 0);
      n14Witness(1, 0, 5, 0);
    const initialPreferences = await initialPreferencesResponse;
      n14Witness(2, 0, 5, 0);
      n14Witness(1, 0, 6, 0);
    expect(initialPreferences.status()).toBe(200);
      n14Witness(2, 0, 6, 0);
      n14Witness(1, 0, 7, 0);
    const initialPreferenceRows = (await initialPreferences.json()).preferences as { category: string; channel: string; enabled: boolean }[];
      n14Witness(2, 0, 7, 0);
      n14Witness(1, 0, 8, 0);
    await expect(page.getByRole("heading", { name: "Notisinställningar" })).toBeVisible();
      n14Witness(2, 0, 8, 0);
      n14Witness(1, 0, 9, 0);
    const preferenceAlerts = page.getByRole("heading", { name: "Notisinställningar", exact: true }).locator("..").getByRole("alert");
      n14Witness(2, 0, 9, 0);
      n14Witness(1, 0, 10, 0);
    const quotesGroup = page.getByRole("group", { name: /offerter/i });
      n14Witness(2, 0, 10, 0);
      n14Witness(1, 0, 11, 0);
    await expect(quotesGroup.getByRole("rowheader", { name: /viktig uppföljning av offert/i })).toBeVisible();
      n14Witness(2, 0, 11, 0);
      n14Witness(1, 0, 12, 0);
    await expect(quotesGroup.getByRole("switch", { name: "Viktig uppföljning av offert i appen", exact: true })).toBeDisabled();
      n14Witness(2, 0, 12, 0);
      n14Witness(1, 0, 13, 0);
    const schedulingGroup = page.getByRole("group", { name: "Scheduling, Time Reporting & Calendar Feeds", exact: true });
      n14Witness(2, 0, 13, 0);
      n14Witness(1, 0, 14, 0);
    await expect(schedulingGroup.getByRole("rowheader", { name: "Ändringar i planeringen", exact: true })).toBeVisible();
      n14Witness(2, 0, 14, 0);
      n14Witness(1, 0, 15, 0);
    await expect(schedulingGroup.getByRole("rowheader", { name: "Påminnelse om tidrapport", exact: true })).toBeVisible();
      n14Witness(2, 0, 15, 0);
      n14Witness(1, 0, 16, 0);
    await expect(quotesGroup.getByRole("rowheader", { name: "Ändringar i planeringen", exact: true })).toHaveCount(0);
      n14Witness(2, 0, 16, 0);
      n14Witness(1, 0, 17, 0);
    await expect(quotesGroup.getByRole("rowheader", { name: "Påminnelse om tidrapport", exact: true })).toHaveCount(0);
      n14Witness(2, 0, 17, 0);
      n14Witness(1, 0, 18, 0);
    await expect(schedulingGroup.getByRole("rowheader", { name: /viktig uppföljning av offert/i })).toHaveCount(0);
      n14Witness(2, 0, 18, 0);
      n14Witness(1, 0, 19, 0);
    const bookingPreference = schedulingGroup.getByRole("switch", { name: "Ändringar i planeringen i appen", exact: true });
      n14Witness(2, 0, 19, 0);
      n14Witness(1, 0, 20, 0);
    const originalEnabled = initialPreferenceRows.find((preference) => preference.category === "booking.changed" && preference.channel === "in_app")?.enabled ?? true;
      n14Witness(2, 0, 20, 0);
      n14Witness(1, 0, 21, 0);
    await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 21, 0);
    // NOTIFICATION-INITIAL-DEFAULTS-CAPTURE-V1-BEGIN
    {
      n14Witness(1, 0, 22, 0);
      const { activeNotificationPreferenceCategories } = await import("../../../src/server/notifications/registry");
      n14Witness(2, 0, 22, 0);
      n14Witness(1, 0, 23, 0);
      const { createHash: hashDefaultPNG } = await import("node:crypto");
      n14Witness(2, 0, 23, 0);
      n14Witness(1, 0, 24, 0);
      const defaultCategories = activeNotificationPreferenceCategories();
      n14Witness(2, 0, 24, 0);
      n14Witness(1, 0, 25, 0);
      const eligibleOverrideRows = initialPreferenceRows.filter((row) => defaultCategories.some((category) => category.category === row.category && (category.channels as readonly string[]).includes(row.channel)));
      n14Witness(2, 0, 25, 0);
      n14Witness(1, 0, 26, 0);
      if (eligibleOverrideRows.length === 0) { n14Witness(2, 0, 26, 0);  n14Witness(4, 0, 176, 0);
      n14Witness(1, 0, 27, 0);
      expect(eligibleOverrideRows).toHaveLength(0);
      n14Witness(2, 0, 27, 0);
      for (const category of defaultCategories) {
        for (const channel of category.channels) {
      n14Channel++;
      n14Witness(1, 0, 28, n14Channel);
          const control = page.getByRole("switch", { name: `${category.label} ${channel === "in_app" ? "i appen" : "e-post"}`, exact: true });
      n14Witness(2, 0, 28, n14Channel);
      n14Witness(1, 0, 29, n14Channel);
          await expect(control).toBeChecked({ checked: category.defaultEnabled });
      n14Witness(2, 0, 29, n14Channel);
          if (category.essential) { n14Witness(1, 0, 30, n14Channel); await expect(control).toBeDisabled(); n14Witness(2, 0, 30, n14Channel); }
        }
      }
      n14Witness(1, 0, 31, 0);
      const defaultViewportBefore = page.viewportSize();
      n14Witness(2, 0, 31, 0);
      n14Witness(1, 0, 32, 0);
      expect(defaultViewportBefore).not.toBeNull();
      n14Witness(2, 0, 32, 0);
      n14Witness(1, 0, 33, 0);
      expect(Number.isInteger(defaultViewportBefore!.width) && defaultViewportBefore!.width >= 1 && defaultViewportBefore!.width <= 7680).toBe(true);
      n14Witness(2, 0, 33, 0);
      n14Witness(1, 0, 34, 0);
      expect(Number.isInteger(defaultViewportBefore!.height) && defaultViewportBefore!.height >= 1 && defaultViewportBefore!.height <= 4320).toBe(true);
      n14Witness(2, 0, 34, 0);
      n14Witness(1, 0, 35, 0);
      const readDefaultScrollOwners = () => page.evaluate(() => {
        const mains = document.querySelectorAll<HTMLElement>("main#main-content");
        if (mains.length !== 1) throw new Error("Default capture scroll owner unavailable");
        const finite = (value: number) => Number.isFinite(value) && Math.abs(value) <= 10_000_000;
        const value = { window: { x: scrollX, y: scrollY }, appMain: { x: mains[0].scrollLeft, y: mains[0].scrollTop } };
        if (![value.window.x, value.window.y, value.appMain.x, value.appMain.y].every(finite)) throw new Error("Default capture scroll position unavailable");
        return value;
      });
      n14Witness(2, 0, 35, 0);
      n14Witness(1, 0, 36, 0);
      const defaultScrollBefore = await readDefaultScrollOwners();
      n14Witness(2, 0, 36, 0);
      type DefaultAnchor = { alias: string; bounds: { x: number; y: number; width: number; height: number }; wholeVisible: boolean; interiorHit: boolean };
      type DefaultGeometryResult = { kind: "observed"; bounds: DefaultAnchor["bounds"]; wholeVisible: true; interiorHit: true } | { kind: "refused"; site: "GEOMETRY" | "TEXT_INTERIOR" | "WHOLE_VISIBLE" | "INTERIOR_HIT" };
      n14Witness(1, 0, 37, 0);
      const defaultFrames: { id: string; png: Buffer; viewport: { width: number; height: number }; anchors: DefaultAnchor[] }[] = [];
      n14Witness(2, 0, 37, 0);
      n14Witness(1, 0, 38, 0);
      let defaultCaptureAvailable = true;
      n14Witness(2, 0, 38, 0);
      n14Witness(1, 0, 39, 0);
      let defaultPrimaryFailure: unknown;
      n14Witness(2, 0, 39, 0);
      n14Witness(1, 0, 40, 0);
      let defaultHasPrimaryFailure = false;
      n14Witness(2, 0, 40, 0);
      n14Witness(1, 0, 41, 0);
      const defaultRestorationFailures: string[] = [];
      n14Witness(2, 0, 41, 0);
      try {
      n14Witness(1, 0, 42, 0);
        const defaultAnchors: { alias: string; locator: Locator }[] = [
          { alias: "preferences-heading", locator: page.getByRole("heading", { name: "Notisinställningar", exact: true }) },
          { alias: "quotes-legend", locator: quotesGroup.locator(":scope > legend") },
          { alias: "scheduling-legend", locator: schedulingGroup.locator(":scope > legend") },
          { alias: "essential-control", locator: quotesGroup.getByRole("switch", { name: `${defaultCategories.find((category) => category.category === "quote.follow_up_due")!.label} i appen`, exact: true }) },
          { alias: "booking-control", locator: bookingPreference },
          { alias: "nudge-control", locator: schedulingGroup.getByRole("switch", { name: `${defaultCategories.find((category) => category.category === "time_report.nudge")!.label} i appen`, exact: true }) },
        ];
      n14Witness(2, 0, 42, 0);
        defaultCaptureLoop: for (const viewport of [{ name: "desktop-1280x800", width: 1280, height: 800 }, { name: "phone-360x640", width: 360, height: 640 }]) {
      n14DefaultView++; n14Anchor = -1;
      n14Witness(1, 0, 43, n14DefaultView);
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
      n14Witness(2, 0, 43, n14DefaultView);
      n14Witness(1, 0, 44, n14DefaultView);
          expect(page.viewportSize()).toEqual({ width: viewport.width, height: viewport.height });
      n14Witness(2, 0, 44, n14DefaultView);
      n14Witness(1, 0, 45, n14DefaultView);
          await defaultAnchors[0].locator.scrollIntoViewIfNeeded();
      n14Witness(2, 0, 45, n14DefaultView);
      n14Witness(1, 0, 46, n14DefaultView);
          const anchors: DefaultAnchor[] = [];
      n14Witness(2, 0, 46, n14DefaultView);
          for (const anchor of defaultAnchors) {
      n14Anchor++;
      n14Witness(1, 0, 47, n14DefaultView * 6 + n14Anchor);
            await expect(anchor.locator).toHaveCount(1);
      n14Witness(2, 0, 47, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 48, n14DefaultView * 6 + n14Anchor);
            await expect(anchor.locator).toBeVisible();
      n14Witness(2, 0, 48, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 49, n14DefaultView * 6 + n14Anchor);
            const observation = await anchor.locator.evaluate((element): DefaultGeometryResult => {
              const box = element.getBoundingClientRect();
              const bounds = { x: box.x, y: box.y, width: box.width, height: box.height };
              const finite = (value: number) => Number.isFinite(value) && Math.abs(value) <= 10_000_000;
              if (!Object.values(bounds).every(finite) || box.width <= 0 || box.height <= 0) return { kind: "refused", site: "GEOMETRY" };
              let wholeVisible = box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
              for (let parent: Element | null = element; parent; parent = parent.parentElement) {
                const style = getComputedStyle(parent);
                if (style.display === "none" || style.visibility !== "visible" || Number(style.opacity) === 0) wholeVisible = false;
                if (parent !== element) {
                  const clip = parent.getBoundingClientRect();
                  const left = clip.left + parent.clientLeft, top = clip.top + parent.clientTop;
                  if (/(auto|scroll|hidden|clip)/.test(style.overflowX) && (box.left < left || box.right > left + parent.clientWidth)) wholeVisible = false;
                  if (/(auto|scroll|hidden|clip)/.test(style.overflowY) && (box.top < top || box.bottom > top + parent.clientHeight)) wholeVisible = false;
                }
              }
              let interior = { left: box.left, top: box.top, width: box.width, height: box.height };
              if (!(element instanceof HTMLInputElement)) {
                const range = document.createRange(); range.selectNodeContents(element);
                const rects = Array.from(range.getClientRects()); range.detach();
                if (rects.length === 0 || rects.length > 8) return { kind: "refused", site: "TEXT_INTERIOR" };
                const first = rects.find((rect) => rect.width > 0 && rect.height > 0 && [rect.left, rect.top, rect.width, rect.height].every(finite));
                if (!first) return { kind: "refused", site: "TEXT_INTERIOR" };
                interior = { left: first.left, top: first.top, width: first.width, height: first.height };
              }
              const points = [0.25, 0.5, 0.75].map((fraction) => ({ x: interior.left + interior.width * fraction, y: interior.top + interior.height * 0.5 }));
              const interiorHit = wholeVisible && points.every(({ x, y }) => {
                if (!finite(x) || !finite(y) || x <= box.left || x >= box.right || y <= box.top || y >= box.bottom) return false;
                const hit = document.elementFromPoint(x, y);
                return hit !== null && (hit === element || element.contains(hit));
              });
              if (!wholeVisible) return { kind: "refused", site: "WHOLE_VISIBLE" };
              if (!interiorHit) return { kind: "refused", site: "INTERIOR_HIT" };
              return { kind: "observed", bounds, wholeVisible, interiorHit };
            });
      n14Witness(2, 0, 49, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 50, n14DefaultView * 6 + n14Anchor);
            if (observation.kind === "refused") { n14Witness(2, 0, 50, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 51, n14DefaultView * 6 + n14Anchor);
              expect(Object.keys(observation).sort()).toEqual(["kind", "site"]);
      n14Witness(2, 0, 51, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 52, n14DefaultView * 6 + n14Anchor);
              expect(["GEOMETRY", "TEXT_INTERIOR", "WHOLE_VISIBLE", "INTERIOR_HIT"]).toContain(observation.site);
      n14Witness(2, 0, 52, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 53, n14DefaultView * 6 + n14Anchor);
              defaultCaptureAvailable = false;
      n14Witness(2, 0, 53, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 54, n14DefaultView * 6 + n14Anchor);
              defaultFrames.length = 0;
      n14Witness(2, 0, 54, n14DefaultView * 6 + n14Anchor);
      n14Witness(4, 0, 178, 0);
              break defaultCaptureLoop;
            }
      n14Witness(2, 0, 50, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 55, n14DefaultView * 6 + n14Anchor);
            expect(Object.keys(observation).sort()).toEqual(["bounds", "interiorHit", "kind", "wholeVisible"]);
      n14Witness(2, 0, 55, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 56, n14DefaultView * 6 + n14Anchor);
            expect(observation.kind).toBe("observed");
      n14Witness(2, 0, 56, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 57, n14DefaultView * 6 + n14Anchor);
            expect(observation.wholeVisible).toBe(true);
      n14Witness(2, 0, 57, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 58, n14DefaultView * 6 + n14Anchor);
            expect(observation.interiorHit).toBe(true);
      n14Witness(2, 0, 58, n14DefaultView * 6 + n14Anchor);
      n14Witness(1, 0, 59, n14DefaultView * 6 + n14Anchor);
            anchors.push({ alias: anchor.alias, bounds: observation.bounds, wholeVisible: observation.wholeVisible, interiorHit: observation.interiorHit });
      n14Witness(2, 0, 59, n14DefaultView * 6 + n14Anchor);
          }
      n14Witness(1, 0, 60, n14DefaultView);
          await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 60, n14DefaultView);
      n14Witness(1, 0, 61, n14DefaultView);
          await expect(bookingPreference).toBeEnabled();
      n14Witness(2, 0, 61, n14DefaultView);
      n14Witness(1, 0, 62, n14DefaultView);
          await expect(preferenceAlerts).toHaveCount(0);
      n14Witness(2, 0, 62, n14DefaultView);
      n14Witness(1, 0, 63, n14DefaultView);
          const png = await page.screenshot({ fullPage: false });
      n14Witness(2, 0, 63, n14DefaultView);
      n14Witness(1, 0, 64, n14DefaultView);
          expect(png.length).toBeLessThanOrEqual(8_388_608);
      n14Witness(2, 0, 64, n14DefaultView);
      n14Witness(1, 0, 65, n14DefaultView);
          expect(png.subarray(1, 4).toString()).toBe("PNG");
      n14Witness(2, 0, 65, n14DefaultView);
      n14Witness(1, 0, 66, n14DefaultView);
          expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([viewport.width, viewport.height]);
      n14Witness(2, 0, 66, n14DefaultView);
      n14Witness(1, 0, 67, n14DefaultView);
          defaultFrames.push({ id: `d4-preferences-initial-defaults-${viewport.name}`, png, viewport: { width: viewport.width, height: viewport.height }, anchors });
      n14Witness(2, 0, 67, n14DefaultView);
        }
      } catch (error) { n14Witness(5, 0, 181, 0);
        defaultPrimaryFailure = error;
        defaultHasPrimaryFailure = true;
      } finally { n14Witness(9, 1, 182, 0);
        try { n14Witness(1, 1, 68, 0);  await page.setViewportSize(defaultViewportBefore!);  n14Witness(2, 1, 68, 0); } catch { n14Witness(3, 1, 183, 0);  defaultRestorationFailures.push("viewport-restore"); }
        try {
      n14Witness(1, 1, 69, 0);
          await page.evaluate((before) => {
            const mains = document.querySelectorAll<HTMLElement>("main#main-content");
            if (mains.length !== 1) throw new Error("Default capture scroll owner unavailable");
            window.scrollTo({ left: before.window.x, top: before.window.y, behavior: "instant" });
            mains[0].scrollTo({ left: before.appMain.x, top: before.appMain.y, behavior: "instant" });
          }, defaultScrollBefore);
      n14Witness(2, 1, 69, 0);
      n14Witness(1, 1, 70, 0);
          await expect.poll(readDefaultScrollOwners).toEqual(defaultScrollBefore);
      n14Witness(2, 1, 70, 0);
        } catch { n14Witness(3, 1, 184, 0);  defaultRestorationFailures.push("scroll-restore"); }
        try { n14Witness(1, 1, 71, 0);  expect(page.viewportSize()).toEqual(defaultViewportBefore);  n14Witness(2, 1, 71, 0); } catch { n14Witness(3, 1, 185, 0);  defaultRestorationFailures.push("viewport-readback"); }
      n14Witness(10, 1, 186, 0);
      }
      n14Witness(1, 0, 72, 0);
      if (defaultHasPrimaryFailure) throw defaultPrimaryFailure;
      n14Witness(2, 0, 72, 0);
      n14Witness(1, 0, 73, 0);
      expect(defaultRestorationFailures).toEqual([]);
      n14Witness(2, 0, 73, 0);
      n14Witness(1, 0, 74, 0);
      const defaultViewportAfter = page.viewportSize();
      n14Witness(2, 0, 74, 0);
      n14Witness(1, 0, 75, 0);
      expect(defaultViewportAfter).toEqual(defaultViewportBefore);
      n14Witness(2, 0, 75, 0);
      n14Witness(1, 0, 76, 0);
      const defaultScrollAfter = await readDefaultScrollOwners();
      n14Witness(2, 0, 76, 0);
      n14Witness(1, 0, 77, 0);
      expect(defaultScrollAfter).toEqual(defaultScrollBefore);
      n14Witness(2, 0, 77, 0);
      n14Witness(1, 0, 78, 0);
      if (defaultCaptureAvailable && defaultFrames.length === 2) { n14Witness(2, 0, 78, 0);  n14Witness(4, 0, 179, 0);
        for (const frame of defaultFrames) {
      n14DefaultAttach++;
      n14Witness(1, 0, 79, n14DefaultAttach);
        const metadata = {
          schemaVersion: 1, kind: "NOTIFICATION_INITIAL_DEFAULTS_CAPTURE_V1", id: frame.id, role: "initial-defaults", state: "default",
          defaultProven: true, eligibleOverrideRows: eligibleOverrideRows.length, viewport: frame.viewport,
          pngWidth: frame.png.readUInt32BE(16), pngHeight: frame.png.readUInt32BE(20), sha256: hashDefaultPNG("sha256").update(frame.png).digest("hex"),
          pathname: new URL(page.url()).pathname, testId: testInfo.testId, retry: testInfo.retry,
          revision: process.env.GITHUB_SHA ?? null, runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
          anchors: frame.anchors,
          scrollOwners: [
            { alias: "window", before: defaultScrollBefore.window, after: defaultScrollAfter.window, restored: true },
            { alias: "app-main", before: defaultScrollBefore.appMain, after: defaultScrollAfter.appMain, restored: true },
          ],
          viewportBefore: defaultViewportBefore, viewportAfter: defaultViewportAfter, viewportRestored: true,
        };
      n14Witness(2, 0, 79, n14DefaultAttach);
      n14Witness(1, 0, 80, n14DefaultAttach);
        const metadataBytes = Buffer.from(JSON.stringify(metadata));
      n14Witness(2, 0, 80, n14DefaultAttach);
      n14Witness(1, 0, 81, n14DefaultAttach);
        expect(metadataBytes.length).toBeLessThanOrEqual(16_384);
      n14Witness(2, 0, 81, n14DefaultAttach);
      n14Witness(1, 0, 82, n14DefaultAttach);
        await testInfo.attach(frame.id, { body: frame.png, contentType: "image/png" });
      n14Witness(2, 0, 82, n14DefaultAttach);
      n14Witness(1, 0, 83, n14DefaultAttach);
        await testInfo.attach(`${frame.id}-metadata`, { body: metadataBytes, contentType: "application/json" });
      n14Witness(2, 0, 83, n14DefaultAttach);
        }
      } else { n14Witness(2, 0, 78, 0); n14Witness(4, 0, 180, 0);
      n14Witness(1, 0, 84, 0);
        defaultFrames.length = 0;
      n14Witness(2, 0, 84, 0);
      }
      } else { n14Witness(2, 0, 26, 0); n14Witness(4, 0, 177, 0); }
    }
    // NOTIFICATION-INITIAL-DEFAULTS-CAPTURE-V1-END
      n14Witness(1, 0, 85, 0);
    const [saveResponse] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "PUT"),
      bookingPreference.click(),
    ]);
      n14Witness(2, 0, 85, 0);
      n14Witness(1, 0, 86, 0);
    expect(saveResponse.request().postDataJSON()).toEqual({ category: "booking.changed", channel: "in_app", enabled: !originalEnabled });
      n14Witness(2, 0, 86, 0);
      n14Witness(1, 0, 87, 0);
    expect(saveResponse.status()).toBe(200);
      n14Witness(2, 0, 87, 0);
      n14Witness(1, 0, 88, 0);
    expect(await saveResponse.json()).toEqual({ ok: true });
      n14Witness(2, 0, 88, 0);
      n14Witness(1, 0, 89, 0);
    await expect(bookingPreference).toBeEnabled();
      n14Witness(2, 0, 89, 0);
      n14Witness(1, 0, 90, 0);
    const [reloadResponse] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "GET"),
      page.reload(),
    ]);
      n14Witness(2, 0, 90, 0);
      n14Witness(1, 0, 91, 0);
    expect(reloadResponse.status()).toBe(200);
      n14Witness(2, 0, 91, 0);
      n14Witness(1, 0, 92, 0);
    expect((await reloadResponse.json()).preferences).toContainEqual({ category: "booking.changed", channel: "in_app", enabled: !originalEnabled });
      n14Witness(2, 0, 92, 0);
      n14Witness(1, 0, 93, 0);
    await expect(bookingPreference).toBeChecked({ checked: !originalEnabled });
      n14Witness(2, 0, 93, 0);
      n14Witness(1, 0, 94, 0);
    const [restoreResponse, restoredPreferences] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "PUT"),
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "GET"),
      bookingPreference.click(),
    ]);
      n14Witness(2, 0, 94, 0);
      n14Witness(1, 0, 95, 0);
    expect(restoreResponse.request().postDataJSON()).toEqual({ category: "booking.changed", channel: "in_app", enabled: originalEnabled });
      n14Witness(2, 0, 95, 0);
      n14Witness(1, 0, 96, 0);
    expect(restoreResponse.status()).toBe(200);
      n14Witness(2, 0, 96, 0);
      n14Witness(1, 0, 97, 0);
    expect(await restoreResponse.json()).toEqual({ ok: true });
      n14Witness(2, 0, 97, 0);
      n14Witness(1, 0, 98, 0);
    expect(restoredPreferences.status()).toBe(200);
      n14Witness(2, 0, 98, 0);
      n14Witness(1, 0, 99, 0);
    expect((await restoredPreferences.json()).preferences).toContainEqual({ category: "booking.changed", channel: "in_app", enabled: originalEnabled });
      n14Witness(2, 0, 99, 0);
      n14Witness(1, 0, 100, 0);
    await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 100, 0);
      n14Witness(1, 0, 101, 0);
    await expect(bookingPreference).toBeEnabled();
      n14Witness(2, 0, 101, 0);
      n14Witness(1, 0, 102, 0);
    const originalViewport = page.viewportSize();
      n14Witness(2, 0, 102, 0);
      n14Witness(1, 0, 103, 0);
    expect(originalViewport).not.toBeNull();
      n14Witness(2, 0, 103, 0);
      n14Witness(1, 0, 104, 0);
    const ownOrigin = new URL(page.url()).origin;
      n14Witness(2, 0, 104, 0);
      n14Witness(1, 0, 105, 0);
    const routeMatcher = (url: URL) => url.origin === ownOrigin && url.pathname === "/api/notifications/preferences";
      n14Witness(2, 0, 105, 0);
      n14Witness(1, 0, 106, 0);
    let releaseHeld!: () => void;
      n14Witness(2, 0, 106, 0);
      n14Witness(1, 0, 107, 0);
    const held = new Promise<void>((resolve) => { releaseHeld = resolve; });
      n14Witness(2, 0, 107, 0);
      n14Witness(1, 0, 108, 0);
    let markStarted!: () => void;
      n14Witness(2, 0, 108, 0);
      n14Witness(1, 0, 109, 0);
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
      n14Witness(2, 0, 109, 0);
      n14Witness(1, 0, 110, 0);
    let intercepted = false;
      n14Witness(2, 0, 110, 0);
      n14Witness(1, 0, 111, 0);
    let heldRouteTask: Promise<void> | undefined;
      n14Witness(2, 0, 111, 0);
      n14Witness(1, 0, 112, 0);
    const controlledHandler = (route: import("@playwright/test").Route) => {
      const request = route.request();
      if (request.method() !== "PUT" || intercepted) return route.fallback();
      const input = request.postDataJSON();
      if (!input || Object.keys(input).length !== 3 || input.category !== "booking.changed" || input.channel !== "in_app" || input.enabled !== !originalEnabled) return route.fallback();
      intercepted = true;
      markStarted();
      heldRouteTask = (async () => {
        await held;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Controlled test PUT rejection" }) });
      })();
      void heldRouteTask.catch(() => {});
      return heldRouteTask;
    };
      n14Witness(2, 0, 112, 0);
      n14Witness(1, 0, 113, 0);
    await page.route(routeMatcher, controlledHandler);
      n14Witness(2, 0, 113, 0);
      n14Witness(1, 0, 114, 0);
    let primaryFailure: unknown;
      n14Witness(2, 0, 114, 0);
      n14Witness(1, 0, 115, 0);
    let hasPrimaryFailure = false;
      n14Witness(2, 0, 115, 0);
      n14Witness(1, 0, 116, 0);
    const cleanupFailures: string[] = [];
      n14Witness(2, 0, 116, 0);
    try {
      n14Witness(1, 0, 117, 0);
      const rejectedResponse = page.waitForResponse((response) => new URL(response.url()).origin === ownOrigin && new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "PUT");
      n14Witness(2, 0, 117, 0);
      n14Witness(1, 0, 118, 0);
      const recoveryResponse = page.waitForResponse((response) => new URL(response.url()).origin === ownOrigin && new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "GET");
      n14Witness(2, 0, 118, 0);
      n14Witness(1, 0, 119, 0);
      void rejectedResponse.catch(() => {});
      n14Witness(2, 0, 119, 0);
      n14Witness(1, 0, 120, 0);
      void recoveryResponse.catch(() => {});
      n14Witness(2, 0, 120, 0);
      n14Witness(1, 0, 121, 0);
      await bookingPreference.click();
      n14Witness(2, 0, 121, 0);
      n14Witness(1, 0, 122, 0);
      await started;
      n14Witness(2, 0, 122, 0);
      n14Witness(1, 0, 123, 0);
      const { createHash } = await import("node:crypto");
      n14Witness(2, 0, 123, 0);
      for (const viewport of [{ name: "desktop-1280x800", width: 1280, height: 800 }, { name: "phone-360x640", width: 360, height: 640 }]) {
      n14Pending++;
      n14Witness(1, 0, 124, n14Pending);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
      n14Witness(2, 0, 124, n14Pending);
      n14Witness(1, 0, 125, n14Pending);
        await bookingPreference.scrollIntoViewIfNeeded();
      n14Witness(2, 0, 125, n14Pending);
      n14Witness(1, 0, 126, n14Pending);
        await expect(bookingPreference).toBeInViewport();
      n14Witness(2, 0, 126, n14Pending);
      n14Witness(1, 0, 127, n14Pending);
        await expect(bookingPreference).toBeDisabled();
      n14Witness(2, 0, 127, n14Pending);
      n14Witness(1, 0, 128, n14Pending);
        await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 128, n14Pending);
      n14Witness(1, 0, 129, n14Pending);
        const png = await page.screenshot({ fullPage: false });
      n14Witness(2, 0, 129, n14Pending);
      n14Witness(1, 0, 130, n14Pending);
        expect(png.subarray(1, 4).toString()).toBe("PNG");
      n14Witness(2, 0, 130, n14Pending);
      n14Witness(1, 0, 131, n14Pending);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([viewport.width, viewport.height]);
      n14Witness(2, 0, 131, n14Pending);
      n14Witness(1, 0, 132, n14Pending);
        const id = `d4-preferences-put-pending-${viewport.name}`;
      n14Witness(2, 0, 132, n14Pending);
      n14Witness(1, 0, 133, n14Pending);
        await testInfo.attach(id, { body: png, contentType: "image/png" });
      n14Witness(2, 0, 133, n14Pending);
      n14Witness(1, 0, 134, n14Pending);
        await testInfo.attach(`${id}-metadata`, { body: Buffer.from(JSON.stringify({ id, state: "loading", control: "normal UI PUT held before upstream; original persisted checked value", category: "booking.changed", channel: "in_app", expectedEnabled: originalEnabled, requestedEnabled: !originalEnabled, viewport: page.viewportSize(), scroll: await page.evaluate(() => ({ x: scrollX, y: scrollY })), pngWidth: png.readUInt32BE(16), pngHeight: png.readUInt32BE(20), sha256: createHash("sha256").update(png).digest("hex"), pathname: new URL(page.url()).pathname, testId: testInfo.testId, retry: testInfo.retry, revision: process.env.GITHUB_SHA ?? null, runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null })), contentType: "application/json" });
      n14Witness(2, 0, 134, n14Pending);
      }
      n14Witness(1, 0, 135, 0);
      releaseHeld();
      n14Witness(2, 0, 135, 0);
      n14Witness(1, 0, 136, 0);
      const [rejected, recovery] = await Promise.all([rejectedResponse, recoveryResponse]);
      n14Witness(2, 0, 136, 0);
      n14Witness(1, 0, 137, 0);
      expect(rejected.status()).toBe(503);
      n14Witness(2, 0, 137, 0);
      n14Witness(1, 0, 138, 0);
      expect(rejected.request().postDataJSON()).toEqual({ category: "booking.changed", channel: "in_app", enabled: !originalEnabled });
      n14Witness(2, 0, 138, 0);
      n14Witness(1, 0, 139, 0);
      expect(recovery.status()).toBe(200);
      n14Witness(2, 0, 139, 0);
      n14Witness(1, 0, 140, 0);
      expect((await recovery.json()).preferences).toContainEqual({ category: "booking.changed", channel: "in_app", enabled: originalEnabled });
      n14Witness(2, 0, 140, 0);
      n14Witness(1, 0, 141, 0);
      await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 141, 0);
      n14Witness(1, 0, 142, 0);
      await expect(bookingPreference).toBeEnabled();
      n14Witness(2, 0, 142, 0);
      n14Witness(1, 0, 143, 0);
      const saveError = preferenceAlerts;
      n14Witness(2, 0, 143, 0);
      n14Witness(1, 0, 144, 0);
      await expect(saveError).toHaveText("Kunde inte spara inställningen. Försök igen.");
      n14Witness(2, 0, 144, 0);
      for (const viewport of [{ name: "desktop-1280x800", width: 1280, height: 800 }, { name: "phone-360x640", width: 360, height: 640 }]) {
      n14Error++;
      n14Witness(1, 0, 145, n14Error);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
      n14Witness(2, 0, 145, n14Error);
      n14Witness(1, 0, 146, n14Error);
        await saveError.scrollIntoViewIfNeeded();
      n14Witness(2, 0, 146, n14Error);
      n14Witness(1, 0, 147, n14Error);
        await expect(saveError).toBeInViewport();
      n14Witness(2, 0, 147, n14Error);
      n14Witness(1, 0, 148, n14Error);
        await expect(bookingPreference).toBeInViewport();
      n14Witness(2, 0, 148, n14Error);
      n14Witness(1, 0, 149, n14Error);
        await expect(bookingPreference).toBeChecked({ checked: originalEnabled });
      n14Witness(2, 0, 149, n14Error);
      n14Witness(1, 0, 150, n14Error);
        await expect(bookingPreference).toBeEnabled();
      n14Witness(2, 0, 150, n14Error);
      n14Witness(1, 0, 151, n14Error);
        const png = await page.screenshot({ fullPage: false });
      n14Witness(2, 0, 151, n14Error);
      n14Witness(1, 0, 152, n14Error);
        expect(png.subarray(1, 4).toString()).toBe("PNG");
      n14Witness(2, 0, 152, n14Error);
      n14Witness(1, 0, 153, n14Error);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([viewport.width, viewport.height]);
      n14Witness(2, 0, 153, n14Error);
      n14Witness(1, 0, 154, n14Error);
        const id = `d4-preferences-controlled-put-error-${viewport.name}`;
      n14Witness(2, 0, 154, n14Error);
      n14Witness(1, 0, 155, n14Error);
        await testInfo.attach(id, { body: png, contentType: "image/png" });
      n14Witness(2, 0, 155, n14Error);
      n14Witness(1, 0, 156, n14Error);
        await testInfo.attach(`${id}-metadata`, { body: Buffer.from(JSON.stringify({ id, state: "error", control: "controlled client-network PUT503 without upstream write; actual recovery GET200", category: "booking.changed", channel: "in_app", expectedEnabled: originalEnabled, viewport: page.viewportSize(), scroll: await page.evaluate(() => ({ x: scrollX, y: scrollY })), pngWidth: png.readUInt32BE(16), pngHeight: png.readUInt32BE(20), sha256: createHash("sha256").update(png).digest("hex"), pathname: new URL(page.url()).pathname, testId: testInfo.testId, retry: testInfo.retry, revision: process.env.GITHUB_SHA ?? null, runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null })), contentType: "application/json" });
      n14Witness(2, 0, 156, n14Error);
      }
    } catch (error) { n14Witness(5, 0, 187, 0);
      primaryFailure = error;
      hasPrimaryFailure = true;
    } finally { n14Witness(9, 2, 188, 0);
      try { n14Witness(1, 2, 157, 0);  releaseHeld();  n14Witness(2, 2, 157, 0); } catch { n14Witness(3, 2, 189, 0);  cleanupFailures.push("release"); }
      try { n14Witness(1, 2, 158, 0);  await page.unroute(routeMatcher, controlledHandler);  n14Witness(2, 2, 158, 0); } catch { n14Witness(3, 2, 190, 0);  cleanupFailures.push("unroute"); }
      try { n14Witness(1, 2, 159, 0);  if (heldRouteTask) await heldRouteTask;  n14Witness(2, 2, 159, 0); } catch { n14Witness(3, 2, 191, 0);  cleanupFailures.push("held-settlement"); }
      try { n14Witness(1, 2, 160, 0);  await expect(bookingPreference).toBeEnabled();  n14Witness(2, 2, 160, 0); } catch { n14Witness(3, 2, 192, 0);  cleanupFailures.push("handler-enabled"); }
      try { n14Witness(1, 2, 161, 0);  await page.setViewportSize(originalViewport!);  n14Witness(2, 2, 161, 0); } catch { n14Witness(3, 2, 193, 0);  cleanupFailures.push("viewport-restore"); }
      n14Witness(1, 2, 162, 0);
      let finishedResponse: import("@playwright/test").Response | undefined;
      n14Witness(2, 2, 162, 0);
      try {
      n14Witness(1, 2, 163, 0);
        [finishedResponse] = await Promise.all([
          page.waitForResponse((response) => new URL(response.url()).origin === ownOrigin && new URL(response.url()).pathname === "/api/notifications/preferences" && response.request().method() === "GET"),
          page.reload(),
        ]);
      n14Witness(2, 2, 163, 0);
      } catch { n14Witness(3, 2, 194, 0);  cleanupFailures.push("reload"); }
      try {
      n14Witness(1, 2, 164, 0);
        if (!finishedResponse) throw new Error("No finished preference response");
      n14Witness(2, 2, 164, 0);
      n14Witness(1, 2, 165, 0);
        expect(finishedResponse.status()).toBe(200);
      n14Witness(2, 2, 165, 0);
      n14Witness(1, 2, 166, 0);
        expect((await finishedResponse.json()).preferences).toContainEqual({ category: "booking.changed", channel: "in_app", enabled: originalEnabled });
      n14Witness(2, 2, 166, 0);
      } catch { n14Witness(3, 2, 195, 0);  cleanupFailures.push("reload-readback"); }
      try { n14Witness(1, 2, 167, 0);  await expect(bookingPreference).toBeChecked({ checked: originalEnabled });  n14Witness(2, 2, 167, 0); } catch { n14Witness(3, 2, 196, 0);  cleanupFailures.push("original-control-state"); }
      try { n14Witness(1, 2, 168, 0);  await expect(bookingPreference).toBeEnabled();  n14Witness(2, 2, 168, 0); } catch { n14Witness(3, 2, 197, 0);  cleanupFailures.push("finished-control-enabled"); }
      try { n14Witness(1, 2, 169, 0);  await expect(preferenceAlerts).toHaveCount(0);  n14Witness(2, 2, 169, 0); } catch { n14Witness(3, 2, 198, 0);  cleanupFailures.push("finished-no-alert"); }
      n14Witness(1, 2, 170, 0);
      if (cleanupFailures.length) { n14Witness(2, 2, 170, 0);
        try {
      n14Witness(1, 2, 171, 0);
          await testInfo.attach("d4-preferences-cleanup-failures", { body: Buffer.from(JSON.stringify({ stages: cleanupFailures })), contentType: "application/json" });
      n14Witness(2, 2, 171, 0);
        } catch { n14Witness(3, 2, 199, 0);  cleanupFailures.push("cleanup-report"); }
        try {
      n14Witness(1, 2, 172, 0);
          testInfo.annotations.push({ type: "cleanup-failure", description: cleanupFailures.join(", ") });
      n14Witness(2, 2, 172, 0);
        } catch { n14Witness(3, 2, 200, 0);  cleanupFailures.push("cleanup-annotation"); }
      } else { n14Witness(2, 2, 170, 0); }
      n14Witness(10, 2, 201, 0);
    }
      n14Witness(1, 0, 173, 0);
    if (hasPrimaryFailure) throw primaryFailure;
      n14Witness(2, 0, 173, 0);
      n14Witness(1, 0, 174, 0);
    if (cleanupFailures.length) throw new Error(`Notification preference cleanup failed at: ${cleanupFailures.join(", ")}`);
      n14Witness(2, 0, 174, 0);

      n14Witness(6, 0, 203, 0);
    } catch (n14ObservedPrimary) {
      n14Witness(5, 0, 202, 0);
      n14Witness(7, 0, 204, 0);
      throw n14ObservedPrimary;
    } finally {
      n14Witness(8, 0, 205, 0);
    }
    // N14-WITNESS-V1-END
  });

  test("[P0] Essential in-app notification preference is visibly required and cannot be disabled", async ({ page }) => {
    await signIn(page, fixture().notifications.administrator);
    await page.goto("/settings/notifications");
    const essential = page.getByRole("switch", { name: /viktig.*i appen/i });
    await expect(essential).toBeChecked();
    await expect(essential).toBeDisabled();
    await expect(page.getByText(/obligatorisk notis/i)).toBeVisible();
  });

  test("[P1] Quote delivery has no personal preference row while required notification controls remain visible", async ({ page }) => {
    await signIn(page, fixture().notifications.salesperson);
    await page.goto("/settings/notifications");
    const emailColumn = page.getByRole("group", { name: /offerter/i }).getByRole("columnheader", { name: "E-post" });
    await expect(emailColumn).toBeVisible();
    await expect(page.getByText(/e-postinställningar är tillgängliga när leverans är aktiverad på servern/i)).toBeVisible();
    await expect(page.getByRole("switch", { name: "Offertleverans i appen", exact: true })).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Offertleverans e-post", exact: true })).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Viktig uppföljning av offert e-post", exact: true })).toBeDisabled();
  });

  test("[P2] Bell popover supports keyboard activation, semantic labels, and focus return", async ({ page }) => {
    await signIn(page, fixture().notifications.installer, "/my-day");
    const bell = page.getByRole("button", { name: /notiser/i });
    await bell.focus();
    await page.keyboard.press("Enter");
    const popover = page.getByRole("dialog", { name: /notiser/i });
    await expect(popover).toBeVisible();
    await expect(popover.getByRole("listitem").first()).toHaveAccessibleName(/oläst|läst/i);
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();
    await expect(bell).toBeFocused();
  });

  test("[P2] Empty and never-run states are explicit and make no real-time delivery claim", async ({ page }) => {
    await signIn(page, fixture().notifications.empty);
    await page.goto("/notifications");
    await expect(page.getByText("Du har inga notiser ännu")).toBeVisible();
    await expect(page.getByText(/ingen tidigare skanning/i)).toBeVisible();
    await expect(page.getByText(/realtid/i)).toHaveCount(0);
  });

  test("[P2] Stale producer state exposes elapsed scan information without claiming current delivery", async ({ page }) => {
    await signIn(page, fixture().notifications.administrator);
    await page.goto("/notifications");
    await expect(page.getByText(/skannad för \d+ tim sedan/i)).toBeVisible();
    await expect(page.getByRole("status")).toContainText(/senaste skanning/i);
    await expect(page.getByText(/uppdateras i realtid/i)).toHaveCount(0);
  });
});
