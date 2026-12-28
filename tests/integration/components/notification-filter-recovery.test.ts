import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NotificationFilterBar, NotificationsCenter } from "@/components/notifications/NotificationsCenter";
import type { NotificationFilters } from "@/components/notifications/notification-presentation";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const defaults: NotificationFilters = { moduleOrCategory: "all", readState: "all", fromDate: "" };
function renderFilters(active: Partial<NotificationFilters>, visible: number) {
  return renderToStaticMarkup(createElement(NotificationFilterBar, {
    filters: { ...defaults, ...active }, total: 3, visible, onChange: vi.fn(),
  }));
}

describe("Notification filter recovery", () => {
  it.each([{ moduleOrCategory: "quotes" }, { readState: "read" as const }, { fromDate: "2026-12-01" }])(
    "distinguishes no matches from an empty inbox and offers reset for each filter", (active) => {
      const html = renderFilters(active, 0);
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain("Inga notiser matchar filtren.");
      expect(html).toContain("Rensa filter");
      expect(html).not.toMatch(/Du har inga notiser|disabled=|role="alert"/);
    },
  );

  it("reports the visible count and disables reset only at the defaults", () => {
    expect(renderFilters({ readState: "unread" }, 1)).toContain("Visar 1 notis.");
    const html = renderFilters({}, 3);
    expect(html).toContain("Visar 3 notiser.");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*disabled/);
  });

  it("keeps an empty inbox distinct from a failed read without a placeholder notification", () => {
    const props = { initialItems: [], scanStatus: { kind: "never" as const } };
    const empty = renderToStaticMarkup(createElement(NotificationsCenter, { ...props, unavailable: false }));
    expect(empty).toContain("Du har inga notiser ännu");
    expect(empty).toContain('role="status"');
    expect(empty).not.toMatch(/matchar filtren|<li[ >]/);
    const failed = renderToStaticMarkup(createElement(NotificationsCenter, { ...props, unavailable: true }));
    expect(failed).toContain('role="alert">Notiser kunde inte hämtas.');
    expect(failed).not.toMatch(/Du har inga notiser|matchar filtren|Rensa filter/);
  });
});
