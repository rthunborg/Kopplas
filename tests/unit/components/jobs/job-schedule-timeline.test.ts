import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import type { BookingSummary } from "@/features/resources/booking-action-state";
import type { JobWorkspace } from "@/server/read-models/job-workspace";

type Schedule = NonNullable<JobWorkspace["schedule"]>;
const forbidden = () => { throw new Error("This presentation proof must not perform an action"); };

function load(relative: string, imports: Record<string, unknown>) {
  const file = new URL(`../../../../src/${relative}`, import.meta.url);
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  runInNewContext(code, {
    module: compiled, exports: compiled.exports,
    require(name: string) {
      if (name === "react") return React;
      if (name === "react/jsx-runtime") return runtime;
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error("Unexpected presentation import " + name);
    },
  });
  return compiled.exports;
}

const conflict = load("components/resources/BookingConflictPanel.tsx", {});
const entry = load("components/resources/BookingEntry.tsx", {
  "next/navigation": { useRouter: () => ({ refresh: forbidden }) },
  "@/components/time-reports/TimeReportEntry": { TimeReportEntry: forbidden },
  "@/features/time-reports/domain": { reportLocalInput: forbidden, reportMinutesBetween: forbidden },
  "@/features/jobs/job-scheduling-consumers": { deriveJobBookingInterval: forbidden },
  "./BookingEditor": { BookingEditor: forbidden },
  "./BookingConflictChip": { BookingConflictChip: () => null },
  "./BookingConflictPanel": conflict,
});
const host = load("components/jobs/JobWorkspaceSchedule.tsx", {
  "@/components/resources/BookingEntry": entry,
  "@/components/resources/BookingConflictPanel": conflict,
});
const SchedulePanel = host.JobWorkspaceSchedule as React.ComponentType<{
  schedule: Schedule; jobId: string; customerId: string | null;
}>;
const description = "LongUnbrokenBookingDescription".repeat(138).slice(0, 4000);
const booking: BookingSummary = {
  id: "synthetic-booking", startsAt: "2026-12-31T08:00:00Z", endsAt: "2026-12-31T08:30:00Z",
  allDay: false, workRoleId: null, jobId: "job", customerId: null, facilityId: null, contactId: null,
  description, status: "planned", assigneeIds: [], seriesId: null, occurrenceIndex: null,
  isException: false, openConflictCount: 0,
};
const schedule: Schedule = {
  canManage: true, canView: true, bookings: [booking], openConflictCount: 0, error: null,
  options: { canManage: true, people: [], workRoles: [], jobs: [], customers: [], facilities: [], contacts: [], error: null },
};
function element(value: Schedule = schedule) {
  return React.createElement(SchedulePanel, { schedule: value, jobId: "job", customerId: null });
}
function render(value: Schedule = schedule) {
  return renderToStaticMarkup(element(value));
}

test("job schedule wraps valid unbroken descriptions in both real summary and timeline without clipping text", () => {
  assert.equal(description.length, 4000);
  const html = render();
  const rootClass = /^<div class="([^"]*)"/.exec(html)?.[1].split(/\s+/) ?? [];
  assert.ok(rootClass.includes("min-w-0"), "Schedule root must shrink within the Jobb panel");
  assert.ok(rootClass.includes("[overflow-wrap:anywhere]"), "Inherited wrapping must cover summary and timeline");
  assert.equal(html.split(description).length - 1, 2, "Complete description remains visible in both real render branches");
  assert.match(html, /data-testid="booking-summary-synthetic-booking"/);
  assert.match(html, /data-testid="booking-interval-synthetic-booking"/);
  assert.doesNotMatch(html, /truncate|line-clamp|text-ellipsis|whitespace-nowrap|overflow-x-auto/);
  assert.match(html, /aria-label="Bokningarnas tidslinje"/);
  assert.match(html, /dateTime="2026-12-31T08:00:00Z"/i);
  assert.match(html, /dateTime="2026-12-31T08:30:00Z"/i);
  assert.match(html, />Boka<\/button>/);
  assert.match(html, /data-testid="booking-edit"/);
});

test("timeline keeps cancelled state, fallback description and existing read visibility", () => {
  const cancelled = render({ ...schedule, bookings: [{ ...booking, description: "", status: "cancelled" }] });
  assert.match(cancelled, /Avbruten/);
  assert.match(cancelled, />Bokning<\/p>/);
  const empty = render({ ...schedule, bookings: [] });
  assert.match(empty, /Inga bokningar\./);
  assert.doesNotMatch(empty, /booking-mini-timeline/);
  const failed = render({ ...schedule, error: "Synthetic schedule unavailable" });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Synthetic schedule unavailable/);
  assert.doesNotMatch(failed, /booking-mini-timeline|booking-summary-/);
  const denied = render({ ...schedule, canView: false, canManage: false, options: undefined });
  assert.doesNotMatch(denied, /booking-mini-timeline|booking-summary-/);
});

// Full host, BookingEntry summary and time formatter; unrelated chip/editor/report imports are inert.
// This SSR regression proves the inherited CSS contract and full text, not actual browser geometry.
