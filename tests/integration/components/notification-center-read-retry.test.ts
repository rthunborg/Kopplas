import { createNotificationReadRecovery } from "@/components/notifications/notification-read-recovery";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsCenter, parseNotificationRecovery } from "@/components/notifications/NotificationsCenter";
import type { NotificationItem } from "@/server/notifications/read-model";

const harness = vi.hoisted(() => ({ pending: false, refresh: vi.fn(), fetch: vi.fn(), retries: [] as Array<() => void> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: harness.refresh }) }));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => actual.useState(harness.pending && initial && typeof initial === "object" && "active" in initial ? { ...initial, active: true } : initial) };
});
vi.mock("@/components/ui/Button", async (original) => {
  const actual = await original<typeof import("@/components/ui/Button")>();
  return { ...actual, Button: (props: ComponentProps<typeof actual.Button>) => {
    if (props.children === "Försök hämta notiser igen") harness.retries.push(props.onClick as () => void);
    return createElement(actual.Button, props);
  } };
});
const item = { id: "synthetic-notification", title: "Syntetisk notis", body: "Endast komponentprov", route: "/quotes/synthetic", category: "quote.follow_up_due", module: "quotes", createdAt: "2026-12-29T08:00:00Z", readAt: null } as NotificationItem;
function render(unavailable: boolean, items: NotificationItem[] = []) {
  return renderToStaticMarkup(createElement(NotificationsCenter, { initialItems: items, unavailable, scanStatus: { kind: "never" } }));
}
beforeEach(() => { harness.pending = false; harness.refresh.mockReset(); harness.retries.length = 0;
  harness.fetch.mockReset().mockResolvedValue({ ok: false, status: 403 }); vi.stubGlobal("fetch", harness.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); });
describe("Notification center failed-read recovery", () => {
  it("keeps the header and truthful failure, with accessible read-only retry and no residual rows/filter/scan", () => {
    const html = render(true, [item]);
    expect(html).toContain(">Notiser</h1>");
    expect(html).toContain('role="alert">Notiser kunde inte hämtas. Försök igen.');
    expect(html).toMatch(/<button(?=[^>]*type="button")(?=[^>]*aria-disabled="false")/);
    expect(html).toContain("Försök hämta notiser igen");
    expect(html).toContain('data-pending="false"');
    expect(html).not.toMatch(/Du har inga notiser|Filtrera notiser|Rensa filter|Syntetisk notis|Markera som läst/);
    expect(harness.retries).toHaveLength(1);
    harness.retries[0](); harness.retries[0]();
    expect(harness.fetch).toHaveBeenCalledTimes(1);
    expect(harness.fetch).toHaveBeenCalledWith("/api/notifications", expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }));
    expect(harness.refresh).not.toHaveBeenCalled();
  });
  it("retains focused retry control while busy and exposes local polite progress without enabling duplicates", () => {
    harness.pending = true;
    const html = render(true);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Hämtar notiser…");
    expect(html).toContain('data-pending="true"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled=|aria-busy/);
    // Render-only pending injection; the live lifecycle/lock proof is a browser test.
    expect(harness.refresh).not.toHaveBeenCalled();
  });
  it("keeps successful empty and populated results distinct from failure", () => {
    const empty = render(false);
    expect(empty).toContain("Du har inga notiser ännu");
    expect(empty).toContain("Rensa filter");
    expect(empty).not.toContain("Försök hämta notiser igen");
    const populated = render(false, [item]);
    expect(populated).toContain("Syntetisk notis");
    expect(populated).toContain("Markera som läst");
    expect(populated).not.toMatch(/Notiser kunde inte hämtas|Försök hämta notiser igen/);
  });
});
// Actual component and Button/PendingHint SSR plus read-only handler execution.
// Real GET failure→success remount, abort/identity cancellation and keyboard focus are independent browser proof.

describe("Notification recovery response boundary", () => {
  const good = { unavailable:false, unreadCount:1, items:[item], scanStatus:{kind:"elapsed",elapsedMinutes:7} };
  it("retains successful items and exact scan metadata, including a real empty response", () => {
    expect(parseNotificationRecovery(good)).toEqual({items:[item],scanStatus:good.scanStatus});
    expect(parseNotificationRecovery({unavailable:false,unreadCount:0,items:[],scanStatus:{kind:"never"}})).toEqual({items:[],scanStatus:{kind:"never"}});
  });
  it("rejects unavailable, ambiguous and malformed models before exposing any rows", () => {
    for (const candidate of [null, {}, {...good,unavailable:true}, {...good,unavailable:undefined},
      {...good,items:null}, {...good,items:[{...item,title:null}]}, {...good,items:[{...item,route:"//foreign.invalid"}]},
      {...good,items:[{...item,createdAt:"not-a-date"}]}, {...good,items:[item,item]}, {...good,unreadCount:0},
      {...good,scanStatus:null}, {...good,scanStatus:{kind:"unknown"}}, {...good,scanStatus:{kind:["hidden"]}}, {...good,scanStatus:{kind:"elapsed",elapsedMinutes:-1}},
    ]) expect(parseNotificationRecovery(candidate)).toBeNull();
  });
});

describe("validated recovery ordering across list and bell", () => {
  it("publishes a current empty list and invalidates older GET replies without retaining user data", () => {
    const ordering = createNotificationReadRecovery();
    const observed: NotificationItem[][] = [];
    const unsubscribe = ordering.subscribe(items => observed.push(items));
    const oldBell = ordering.beginRead("bell");
    const recovery = ordering.beginRead();
    expect(ordering.isCurrent(oldBell)).toBe(true);
    expect(ordering.recover(recovery, [])).toBe(true);
    expect(observed).toEqual([[]]);
    expect(ordering.isCurrent(oldBell)).toBe(false);
    expect(ordering.recover(recovery, [item])).toBe(false);
    unsubscribe();
    expect(ordering.recover(ordering.beginRead(), [item])).toBe(true);
    expect(observed).toEqual([[]]);
  });
  it("rejects recovery across an acknowledgement begun or completed since retry start", () => {
    for (const complete of [false, true]) {
      const ordering = createNotificationReadRecovery();
      const token = ordering.beginRead();
      const finish = ordering.beginAcknowledgement();
      if (complete) finish();
      expect(ordering.recover(token, [item])).toBe(false);
      finish();
      expect(ordering.recover(ordering.beginRead(), [item])).toBe(true);
    }
  });
  it("rejects recovery started during acknowledgement and a superseded list read", () => {
    const ordering = createNotificationReadRecovery();
    const finish = ordering.beginAcknowledgement();
    const during = ordering.beginRead();
    expect(ordering.recover(during, [])).toBe(false);
    finish();
    expect(ordering.recover(during, [])).toBe(false);
    const oldList = ordering.beginRead();
    const latest = ordering.beginRead();
    expect(ordering.recover(oldList, [])).toBe(false);
    expect(ordering.recover(latest, [item])).toBe(true);
  });
});

describe("foreign attempts cannot suppress usable consumer reads", () => {
  it("keeps delayed bell success eligible after failed or malformed uncommitted center retry", () => {
    for (const reason of ["403", "503", "malformed"]) {
      const ordering = createNotificationReadRecovery();
      const bell = ordering.beginRead("bell");
      ordering.beginRead("center"); // rejected HTTP/model: no recovery commit
      expect(ordering.isCurrent(bell), reason).toBe(true);
    }
  });
  it("keeps failed-ack fallback eligible despite center attempts during that acknowledgement", () => {
    const ordering = createNotificationReadRecovery();
    const finish = ordering.beginAcknowledgement();
    const fallback = ordering.beginRead("bell");
    const foreign = ordering.beginRead("center");
    expect(ordering.recover(foreign, [item])).toBe(false);
    expect(ordering.isCurrent(fallback)).toBe(true);
    finish();
    expect(ordering.isCurrent(fallback)).toBe(true);
    expect(ordering.recover(foreign, [])).toBe(false);
  });
  it("still rejects own older replies and foreign reads after a validated recovery commit", () => {
    const ordering = createNotificationReadRecovery();
    const old = ordering.beginRead("bell");
    const latest = ordering.beginRead("bell");
    expect(ordering.isCurrent(old)).toBe(false);
    expect(ordering.isCurrent(latest)).toBe(true);
    expect(ordering.recover(ordering.beginRead("center"), [])).toBe(true);
    expect(ordering.isCurrent(latest)).toBe(false);
  });
});
