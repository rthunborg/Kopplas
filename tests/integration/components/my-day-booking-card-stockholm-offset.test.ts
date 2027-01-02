import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { MyDayBookingCard } from "@/components/my-day/MyDayBookingCard";
import type { MyDayBooking } from "@/features/my-day/types";

const compactFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const allDayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "short", day: "numeric" });
const booking = (startsAt: string, endsAt: string, allDay = false): MyDayBooking => ({
  id: "synthetic-booking", startsAt, endsAt, allDay, description: null, ownAssignment: null,
  customerLabel: null, address: null, timeReportPrefill: null,
});
const render = (value: MyDayBooking) => renderToStaticMarkup(createElement(MyDayBookingCard, {
  booking: value, canReportOwn: false, onReport: () => { throw new Error("unexpected report"); },
}));
const times = (html: string) => Array.from(html.matchAll(/<time\b[^>]*\bdatetime="([^"]+)"[^>]*>([^<]*)<\/time>/gi), match => [match[1], match[2]]);
const compact = (value: string) => compactFormat.format(new Date(value));

describe("Min dag booking card Stockholm offset display", () => {
  test.each([
    ["2026-10-25T00:15:00Z", "2026-10-25T01:15:00Z", 60, "UTC+02:00", "UTC+01:00"],
    ["2026-10-25T00:45:00Z", "2026-10-25T01:15:00Z", 30, "UTC+02:00", "UTC+01:00"],
    ["2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z", 60, "UTC+01:00", "UTC+02:00"],
  ] as const)("distinguishes endpoints of a real %s→%s transition", (start, end, minutes, startOffset, endOffset) => {
    expect((Date.parse(end) - Date.parse(start)) / 60_000).toBe(minutes);
    expect(times(render(booking(start, end)))).toEqual([[start, `${compact(start)} ${startOffset}`], [end, `${compact(end)} ${endOffset}`]]);
  });
  test("keeps ordinary same-offset labels compact and preserves exact dateTime values", () => {
    const start = "2026-10-26T08:00:00Z", end = "2026-10-26T09:00:00Z";
    const html = render(booking(start, end));
    expect(times(html)).toEqual([[start, compact(start)], [end, compact(end)]]);
    expect(html).not.toContain("UTC+");
  });
  test("keeps a 25-hour Stockholm all-day booking as its same single civil date", () => {
    const start = "2026-10-24T22:00:00Z", end = "2026-10-25T23:00:00Z";
    const html = render(booking(start, end, true));
    expect((Date.parse(end) - Date.parse(start)) / 3_600_000).toBe(25);
    expect(html).toContain(`Heldag · ${allDayFormat.format(new Date(start))}`);
    expect(times(html)).toEqual([]);
    expect(html).not.toContain("UTC+");
    expect(html).not.toContain(`Heldag · ${allDayFormat.format(new Date(start))} –`);
  });
  test("preserves the existing invalid-instant contract (rejected before display by the read model)", () => {
    expect(() => render(booking("invalid", "2026-10-25T01:15:00Z"))).toThrow(RangeError);
    expect(() => render(booking("2026-10-25T00:15:00Z", "invalid"))).toThrow(RangeError);
  });
});
