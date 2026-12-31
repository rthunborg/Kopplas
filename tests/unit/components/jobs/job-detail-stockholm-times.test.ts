import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { ReactElement, ReactNode } from "react";
import type { JobDetail } from "../../../../src/features/jobs/types";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
let evidenceRenders = 0;
let editRenders = 0;
let moneyCalls = 0;
const inert = () => null;
const moduleResult = { exports: {} as Record<string, unknown> };
const source = readFileSync(new URL("../../../../src/components/jobs/JobDetailView.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
} });
const imports = (name: string): unknown => {
  switch (name) {
    case "react/jsx-runtime": return require("react/jsx-runtime");
    case "next/link": return { default: ({ children, ...props }: { children?: ReactNode } & Record<string, unknown>) => React.createElement("a", props, children) };
    case "@/components/ui/NavigationPendingHint": return { NavigationPendingHint: inert };
    case "@/features/calculations/money-input": return { oreToKronorString: () => { moneyCalls += 1; return "synthetic-money"; } };
    case "./JobCardForm": return { JobCardForm: inert };
    case "./JobMembersPanel": return { JobMembersPanel: inert };
    case "./JobEditDialog": return { JobEditDialog: () => { editRenders += 1; return null; } };
    case "./JobWorkspaceShell": return { JobWorkspaceRetry: inert };
    case "./JobEvidenceLink": return { JobEvidenceLink: () => { evidenceRenders += 1; return null; } };
    default: throw new Error("Unapproved display-test import");
  }
};
new Function("require", "module", "exports", outputText)(imports, moduleResult, moduleResult.exports);
const View = moduleResult.exports.JobDetailView as (props: { detail: JobDetail; versionHref: string | null }) => ReactNode;
const base: JobDetail = {
  id: "synthetic-job", title: "Syntetiskt jobb", status: "created", plannedStartDate: null, plannedEndDate: null,
  quoteAcceptanceId: "synthetic-acceptance", quoteVersionId: "synthetic-version", quoteId: null, quoteNumber: null,
  customerId: "synthetic-customer", currentCustomerName: "Syntetisk kund", commitmentCustomerName: "Syntetisk kund",
  commitmentFacilityName: null, commitmentContactName: null, acceptedPriceOre: null, sourceSentTotalOre: null,
  channel: null, acceptedAt: null, adjustmentReason: null, evidenceFileId: null, evidenceReference: null,
  notes: null, files: [], events: [], entitlement: { protectedMoney: true, canEdit: false },
};
type Windows = NonNullable<JobDetail["card"]>["accessWindows"];
function card(windows: Windows): NonNullable<JobDetail["card"]> {
  return { type: "order", title: "Syntetiskt jobb", customer_id: "synthetic-customer", facility_id: null, contact_id: null,
    priority: "normal", estimated_duration_minutes: null, planned_travel_minutes: null, crew_size: null,
    earliest_date: null, desired_date: null, latest_date: null, planned_start_date: null, planned_end_date: null,
    customer_presence_required: null, responsible_project_manager_id: null, locationOverride: null,
    requiredWorkRoleIds: null, accessWindows: windows, dependencyJobIds: [] };
}
function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement(node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;
  return [element, ...elements(element.props.children as ReactNode)];
}
function render(overrides: Partial<JobDetail> = {}) {
  const detail = { ...base, ...overrides };
  const snapshot = JSON.stringify(detail);
  const tree = View({ detail, versionHref: null });
  const html = renderToStaticMarkup(React.createElement(React.Fragment, null, tree));
  assert.equal(JSON.stringify(detail), snapshot, "rendering never changes source values");
  return { html, elements: elements(tree), times: elements(tree).filter(element => element.type === "time") };
}
const timeText = (element: ReactElement<Record<string, unknown>>) => String(element.props.children).replace(/[\u00a0\u202f]/g, " ");
function acceptedDate(value: string | null) {
  const { html } = render({ acceptedAt: value });
  const match = html.match(/<dt[^>]*>Accepterad:<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/);
  assert.ok(match, "the protected acceptance date is actually rendered");
  return match[1];
}

test("repeated Stockholm hour keeps both endpoint offsets and original absolute instants", () => {
  const window = Object.freeze({ startsAt: "2026-10-25T00:50:00.123456Z", endsAt: "2026-10-25T01:10:00.654321Z" });
  const value = render({ card: card(Object.freeze([window])) });
  assert.equal(value.times.length, 2);
  assert.equal(value.times[0]?.props.dateTime, window.startsAt);
  assert.equal(value.times[1]?.props.dateTime, window.endsAt);
  assert.match(timeText(value.times[0]!), /2026-10-25 02:50:00,123456 UTC\+02:00/);
  assert.match(timeText(value.times[1]!), /2026-10-25 02:10:00,654321 UTC\+01:00/);
  assert.ok(value.html.includes("(Stockholm)"));
  const row = value.elements.find(element => element.type === "li");
  assert.ok(row && String(row.props.className).includes("min-w-0") && String(row.props.className).includes("break-words"));
});

test("identical fold clock labels remain distinct and spring transition has both offsets", () => {
  const fold = render({ card: card([{ startsAt: "2026-10-25T00:30:00Z", endsAt: "2026-10-25T01:30:00Z" }]) });
  assert.match(timeText(fold.times[0]!), /02:30:00 UTC\+02:00/);
  assert.match(timeText(fold.times[1]!), /02:30:00 UTC\+01:00/);
  assert.notEqual(timeText(fold.times[0]!), timeText(fold.times[1]!));
  const spring = render({ card: card([{ startsAt: "2026-03-29T00:50:00Z", endsAt: "2026-03-29T01:10:00Z" }]) });
  assert.match(timeText(spring.times[0]!), /01:50:00 UTC\+01:00/);
  assert.match(timeText(spring.times[1]!), /03:10:00 UTC\+02:00/);
});

test("submillisecond differences survive without redundant zero fractions", () => {
  const value = render({ card: card([
    { startsAt: "2026-01-15T11:00:00.000001Z", endsAt: "2026-01-15T11:00:00.000002Z" },
    { startsAt: "2026-07-01T10:00:00.123400+00:00", endsAt: "2026-07-01T10:00:01.000000Z" },
  ]) });
  assert.match(timeText(value.times[0]!), /12:00:00,000001 UTC\+01:00/);
  assert.match(timeText(value.times[1]!), /12:00:00,000002 UTC\+01:00/);
  assert.match(timeText(value.times[2]!), /12:00:00,1234 UTC\+02:00/);
  assert.match(timeText(value.times[3]!), /12:00:01 UTC\+02:00/);
  assert.doesNotMatch(timeText(value.times[3]!), /,000000/);
});

test("acceptance civil date uses Stockholm regardless of the host timezone", () => {
  const previous = process.env.TZ;
  try {
    for (const zone of ["UTC", "America/Los_Angeles"]) {
      process.env.TZ = zone;
      assert.equal(acceptedDate("2026-07-01T22:30:00Z"), "2026-07-02");
      assert.equal(acceptedDate("2026-01-15T23:30:00+00:00"), "2026-01-16");
      assert.equal(acceptedDate("2026-07-01"), "2026-07-01");
    }
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test("acceptance null and invalid fallbacks and missing access distinctions remain honest", () => {
  assert.equal(acceptedDate(null), "—");
  assert.equal(acceptedDate("not-an-instant"), "—");
  assert.equal(acceptedDate(""), "—");
  const unknown = render({ card: card(null) });
  const empty = render({ card: card([]) });
  assert.equal(unknown.times.length, 0);
  assert.equal(empty.times.length, 0);
  assert.ok(unknown.html.includes("Okänt"));
  assert.ok(empty.html.includes("Inget tidsintervall tillåtet"));
});

test("protected acceptance and edit gates stay closed while operational access remains visible", () => {
  const evidenceBefore = evidenceRenders, editsBefore = editRenders, moneyBefore = moneyCalls;
  const value = render({ entitlement: { protectedMoney: false, canEdit: false }, acceptedAt: "2026-07-01T22:30:00Z",
    acceptedPriceOre: 12345, sourceSentTotalOre: 54321,
    card: card([{ startsAt: "2026-10-25T00:30:00Z", endsAt: "2026-10-25T01:30:00Z" }]) });
  assert.equal(value.times.length, 2);
  assert.doesNotMatch(value.html, /job-source-traceability|Accepterad:|12345|54321|2026-07-02/);
  assert.equal(evidenceRenders, evidenceBefore);
  assert.equal(editRenders, editsBefore);
  assert.equal(moneyCalls, moneyBefore);
  const standalone = render({ quoteAcceptanceId: null, quoteVersionId: null, acceptedAt: "2026-07-01T22:30:00Z" });
  assert.ok(standalone.html.includes("job-standalone-origin"));
  assert.doesNotMatch(standalone.html, /job-source-traceability|Accepterad:|2026-07-02/);
});
