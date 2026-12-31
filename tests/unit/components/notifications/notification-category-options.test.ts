import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createElement, type ComponentType } from "react";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";
import { activeNotificationCategories } from "@/server/notifications/registry";
import { filterNotificationItems, type NotificationFilters, type NotificationPresentationItem } from "@/components/notifications/notification-presentation";

// Compile before rendering; no reads or requests occur in the rendered fixture.
const compiled = { exports: {} as Record<string, unknown> };
const source = readFileSync("src/components/notifications/NotificationsCenter.tsx", "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const forbidden = () => { throw new Error("Unrelated runtime boundary must not run in FilterBar proof"); };
runInNewContext(output, { module: compiled, exports: compiled.exports, require: (name: string) => {
  if (name === "react") return React;
  if (name === "react/jsx-runtime") return jsxRuntime;
  if (name === "next/link") return { __esModule: true, default: forbidden };
  if (name === "next/navigation") return { useRouter: forbidden };
  if (name === "@/components/ui/Button") return { Button: (props: Record<string, unknown>) => createElement("button", props) };
  if (name === "@/components/ui/NavigationPendingHint") return { PendingHint: forbidden };
  if (name === "./notification-read-recovery") return { notificationReadRecovery: {} };
  if (name === "./notification-presentation") return { filterNotificationItems, formatNotificationScanStatus: forbidden, sortLatestNotificationItems: forbidden };
  throw new Error(`Unexpected dependency: ${name}`);
} });
const FilterBar = compiled.exports.NotificationFilterBar as ComponentType<{
  filters: NotificationFilters; onChange: () => void; total: number; visible: number;
}>;
const defaults: NotificationFilters = { moduleOrCategory: "all", readState: "all", fromDate: "" };
const item = (id: string, category: string, readAt: string | null, createdAt: string): NotificationPresentationItem => ({
  id, category, readAt, createdAt, title: id, body: "Synthetic", route: "/scheduling",
});
test("real category select includes the two active in-app registry labels without email-only delivery", () => {
  const html = renderToStaticMarkup(createElement(FilterBar, { filters: defaults, onChange: forbidden, total: 3, visible: 3 }));
  for (const category of ["booking.changed", "time_report.nudge"]) {
    const definition = activeNotificationCategories().find(item => item.category === category);
    assert.ok(definition);
    assert.ok(definition.channels.some(channel => channel === "in_app"));
    assert.ok(html.includes(`<option value="${category}">${definition.label}</option>`));
  }
  assert.match(html, /option value="all"[^>]*>Alla/);
  assert.match(html, /option value="quotes"/);
  assert.match(html, /option value="quote.follow_up_due"/);
  assert.doesNotMatch(html, /quote.delivery|Offertleverans/);
});
test("each category combines with unread and Stockholm date criteria without changing all or quotes", () => {
  const rows = [
    item("booking-new", "booking.changed", null, "2026-12-30T12:00:00Z"),
    item("booking-read", "booking.changed", "2026-12-30T13:00:00Z", "2026-12-30T12:00:00Z"),
    item("nudge-new", "time_report.nudge", null, "2026-12-30T12:00:00Z"),
    item("nudge-old", "time_report.nudge", null, "2026-12-28T12:00:00Z"),
    item("quote", "quote.follow_up_due", null, "2026-12-30T12:00:00Z"),
  ];
  for (const [category, expected] of [["booking.changed", "booking-new"], ["time_report.nudge", "nudge-new"]]) {
    const filtered = filterNotificationItems(rows, { moduleOrCategory: category, readState: "unread", fromDate: "2026-12-30" });
    assert.deepEqual(filtered.map(item => item.id), [expected]);
  }
  assert.deepEqual(filterNotificationItems(rows, defaults), rows);
  assert.deepEqual(filterNotificationItems(rows, { ...defaults, moduleOrCategory: "quotes" }).map(item => item.id), ["quote"]);
});
