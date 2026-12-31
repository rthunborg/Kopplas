import assert from "node:assert/strict";
import { test } from "node:test";
import { sortLatestNotificationItems, type NotificationPresentationItem } from "@/components/notifications/notification-presentation";
const item = (id: string, createdAt: string): NotificationPresentationItem => ({ id, createdAt, category: "quote.follow_up_due", title: id, body: "Synthetic", route: "/quotes", readAt: null });
const ids = (rows: readonly NotificationPresentationItem[]) => sortLatestNotificationItems(rows).map(row => row.id);
test("whole seconds and PostgreSQL fractional widths use actual instants including microseconds", () => {
    const rows = [item("whole", "2026-12-30T12:00:00+00:00"), item("micro", "2026-12-30T12:00:00.000002Z"), item("older-micro", "2026-12-30T12:00:00.000001+00:00"), item("tenth", "2026-12-30 12:00:00.1+00")];
    assert.deepEqual(ids(rows), ["tenth", "micro", "older-micro", "whole"]);
});
test("different offsets and equal instants sort stably without mutating or replacing rows", () => {
    const rows = [item("equal-a", "2026-12-30T13:00:00.10+01:00"), item("later", "2026-12-30T11:00:01-01:00"), item("equal-b", "2026-12-30T12:00:00.100000Z")];
    const original = [...rows];
    const sorted = sortLatestNotificationItems(rows);
    assert.deepEqual(sorted.map(row => row.id), ["later", "equal-a", "equal-b"]);
    assert.deepEqual(rows, original);
    assert.equal(sorted[1], rows[0]);
    assert.equal(sorted[2], rows[2]);
});
test("unparseable dates remain stable after valid rows without row loss", () => {
    const rows = [item("bad-a", "garbage"), item("valid", "2026-12-30T12:00:00Z"), item("bad-day", "2026-02-30T12:00:00Z"), item("no-zone", "2026-12-30T12:00:00"), item("bad-b", "")];
    assert.deepEqual(ids(rows), ["valid", "bad-a", "bad-day", "no-zone", "bad-b"]);
    assert.equal(sortLatestNotificationItems(rows).length, rows.length);
});
test("bell's existing ten-row slice selects newer fractional alerts ahead of whole seconds", () => {
    const whole = item("whole", "2026-12-30T12:00:00+00:00");
    const rows = [whole, ...Array.from({ length: 10 }, (_, index) => item(`micro-${index}`, `2026-12-30T12:00:00.${String(index + 1).padStart(6, "0")}+00:00`))];
    assert.deepEqual(sortLatestNotificationItems(rows).slice(0, 10).map(row => row.id), Array.from({ length: 10 }, (_, index) => `micro-${9 - index}`));
    assert.equal(rows[0], whole);
});
test("same-millisecond older-first input is reordered by actual PostgreSQL microseconds", () => {
    const older = item("older", "2026-12-30T12:00:00.123001+00:00");
    const newer = item("newer", "2026-12-30T12:00:00.123999+00:00");
    assert.equal(Date.parse(older.createdAt), Date.parse(newer.createdAt));
    assert.deepEqual(ids([older, newer]), ["newer", "older"]);
});
