import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
const CONTEXT_READ_ERROR = "Jobben kunde inte läsas in.";
const SAFE_READ_ERROR = "Ett tillfälligt fel inträffade. Försök igen om en stund.";
type DirectoryProps = { mine: boolean; create?: boolean; selectedJobId?: string };
type Context = { ok: false; error: { code: string; message: string } } |
  { ok: true; data: { role: string; roles?: readonly string[] } };
type ListProps = {
  rows: readonly unknown[]; loadError: string | null; explicitMine: boolean;
  personal: boolean; canCreate: boolean; selectedJobId?: string; initialCreate?: boolean;
  customerOptions: readonly unknown[]; cardOptions?: unknown; optionsLoadError?: boolean;
  bookingPanel?: import("react").ReactNode;
};

// The actual async server component runs; only I/O and client component boundaries
// are synthetic. JobList itself and its router.refresh handler are not executed here.
function harness(context: Context, listError: string | null = null) {
  const calls: string[] = [];
  const observed: ListProps[] = [];
  const options = { customers: [{ id: "customer-synthetic", label: "Synthetic customer" }], error: null };
  const source = readFileSync(new URL("components/jobs/JobDirectory.tsx", root), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const compiled = { exports: {} as Record<string, unknown> };
  const io = (name: string, value: unknown) => async () => { calls.push(name); return value; };
  const link = ({ children, ...props }: { children?: import("react").ReactNode; href: string }) =>
    React.createElement("a", props, children);
  const listBoundary = (props: ListProps) => {
    observed.push(props); return React.createElement("section", { "data-synthetic-list-boundary": "true" });
  };
  const imports = (name: string): unknown => {
    switch (name) {
      case "@/server/auth/resolve-tenant-context": return { resolveTenantContext: async () => { calls.push("context"); return context; } };
      case "@/server/authz/permission-matrix": return { resolveCapability: (input: { roles: readonly string[]; module: string; capability: string }) => {
        calls.push(`capability:${input.module}:${input.capability}`);
        assert.equal(context.ok, true, "Failed context must stop before capability evaluation");
        const manager = input.roles.some(role => role === "tenant_admin" || role === "projektledare");
        return { granted: manager && ["Jobs.ViewAll", "Jobs.Create", "Bookings.Manage"].includes(input.capability) };
      } };
      case "@/features/jobs/read": return { readJobList: io("all", { rows: [{ id: "all-synthetic" }], error: listError }) };
      case "@/server/read-models/my-jobs": return {
        readMyJobs: io("mine", { rows: [{ id: "mine-synthetic" }], error: listError }),
        readJobCardOptions: io("options", options),
      };
      case "@/server/read-models/time-reports": return { readTimeReportActionDescriptor: io("report", { synthetic: true }) };
      case "@/features/resources/bookings-read": return {
        readBookingHost: io("booking-host", { syntheticHost: true }),
        readBookingEditorOptions: io("booking-options", { syntheticOptions: true }),
      };
      case "@/components/resources/BookingEntry": return { BookingEntry: () => React.createElement("aside", { "data-synthetic-booking": "true" }) };
      case "@/components/jobs/JobList": return { JobList: listBoundary };
      case "next/link": return { __esModule: true, default: link };
      case "@/components/ui/NavigationPendingHint": return { NavigationPendingHint: () => null };
      case "react/jsx-runtime": return require("react/jsx-runtime");
      default: throw new Error("Unapproved directory test import");
    }
  };
  new Function("require", "module", "exports", outputText)(imports, compiled, compiled.exports);
  const directory = compiled.exports.JobDirectory as (props: DirectoryProps) => Promise<import("react").ReactNode>;
  return { calls, options, setContext(next: Context) { context = next; }, async render(props: DirectoryProps) {
    observed.length = 0;
    const element = await directory(props);
    assert.ok(React.isValidElement(element)); assert.equal(element.type, React.Fragment);
    const children = (element.props as { children: import("react").ReactNode[] }).children;
    assert.equal(children.length, 2);
    const listElement = children[1];
    assert.ok(React.isValidElement(listElement)); assert.equal(listElement.type, listBoundary);
    const html = renderToStaticMarkup(element);
    assert.equal(observed.length, 1);
    return { html, list: observed[0]! };
  } };
}

for (const mine of [false, true]) test(`failed context exposes only the existing safe list error before any dependent read, mine=${mine}`, async () => {
  for (const code of ["SERVER_ERROR", "UNAUTHENTICATED", "TENANT_MEMBERSHIP_REQUIRED"]) {
    const h = harness({ ok: false, error: { code, message: "PRIVATE_SYNTHETIC_INTERNAL_CONTEXT_DETAIL" } });
    const { html, list } = await h.render({ mine, create: true, selectedJobId: "selected-synthetic" });
    assert.deepEqual(h.calls, ["context"]);
    assert.equal(list.loadError, CONTEXT_READ_ERROR);
    assert.deepEqual(list.rows, []); assert.deepEqual(list.customerOptions, []);
    assert.equal(list.canCreate, false); assert.equal(list.initialCreate, true);
    assert.equal(list.bookingPanel, undefined); assert.equal(list.cardOptions, undefined);
    assert.equal(list.explicitMine, mine); assert.equal(list.personal, mine);
    assert.equal(list.selectedJobId, "selected-synthetic");
    assert.doesNotMatch(html, /<nav|href=|PRIVATE_SYNTHETIC_INTERNAL_CONTEXT_DETAIL/);
    assert.equal(JSON.stringify(list).includes("PRIVATE_SYNTHETIC_INTERNAL_CONTEXT_DETAIL"), false);
  }
});

for (const mine of [false, true]) test(`healthy manager keeps the requested reader, links, options and booking setup, mine=${mine}`, async () => {
  const h = harness({ ok: true, data: { role: "tenant_admin", roles: ["projektledare"] } });
  const { html, list } = await h.render({ mine, create: true });
  assert.deepEqual(h.calls.filter(name => !name.startsWith("capability:")),
    ["context", mine ? "mine" : "all", "options", "report", "booking-host", "booking-options"]);
  assert.equal(list.rows[0] && (list.rows[0] as { id: string }).id, mine ? "mine-synthetic" : "all-synthetic");
  assert.equal(list.loadError, null); assert.equal(list.personal, mine);
  assert.equal(list.explicitMine, mine); assert.equal(list.initialCreate, true);
  assert.equal(list.canCreate, true); assert.equal(list.cardOptions, h.options);
  assert.equal(list.customerOptions, h.options.customers); assert.ok(list.bookingPanel);
  assert.match(html, /aria-label="Urval av jobb"/);
  for (const [label, href, active] of [["Alla jobb", "/jobs", !mine], ["Mina jobb", "/jobs?view=mine", mine]] as const) {
    const actualLink = html.split("<a ").map(part => "<a " + part).find(part => part.includes(`href="${href}"`))?.split("</a>")[0];
    assert.ok(actualLink); assert.ok(actualLink.includes(`aria-label="${label}"`));
    assert.equal(actualLink.includes('aria-current="page"'), active);
  }
});

test("healthy selected manager keeps selection/create link inputs without options or toolbar reads", async () => {
  const h = harness({ ok: true, data: { role: "tenant_admin" } });
  const { list } = await h.render({ mine: false, create: true, selectedJobId: "selected-synthetic" });
  assert.deepEqual(h.calls.filter(name => !name.startsWith("capability:")), ["context", "all"]);
  assert.equal(list.selectedJobId, "selected-synthetic"); assert.equal(list.initialCreate, true);
  assert.equal(list.canCreate, true); assert.equal(list.cardOptions, undefined);
  assert.equal(list.bookingPanel, undefined);
});

test("healthy restricted roles retain the personal reader without manager affordances", async () => {
  for (const role of ["montor", "saljare", "ekonomi"]) {
    const h = harness({ ok: true, data: { role, roles: [role] } });
    const { html, list } = await h.render({ mine: false });
    assert.deepEqual(h.calls.filter(name => !name.startsWith("capability:")), ["context", "mine"]);
    assert.equal(list.personal, true); assert.equal(list.canCreate, false);
    assert.equal(list.loadError, null); assert.equal(list.bookingPanel, undefined);
    assert.equal(list.cardOptions, undefined); assert.doesNotMatch(html, /<nav|href=/);
  }
});

test("a healthy context preserves the existing downstream list failure instead of replacing its retry contract", async () => {
  const h = harness({ ok: true, data: { role: "tenant_admin" } }, SAFE_READ_ERROR);
  const { list } = await h.render({ mine: false, selectedJobId: "selected-synthetic" });
  assert.deepEqual(h.calls.filter(name => !name.startsWith("capability:")), ["context", "all"]);
  assert.equal(list.loadError, SAFE_READ_ERROR); assert.equal(list.canCreate, true);
});

test("a separate explicit refresh can recover without carrying failed authority into the next directory render", async () => {
  const h = harness({ ok: false, error: { code: "SERVER_ERROR", message: "private" } });
  const initial = await h.render({ mine: false, create: true, selectedJobId: "selected-synthetic" });
  assert.equal(initial.list.canCreate, false); assert.equal(initial.list.initialCreate, true);
  assert.deepEqual(h.calls, ["context"]);
  h.calls.length = 0; h.setContext({ ok: true, data: { role: "tenant_admin" } });
  const { list } = await h.render({ mine: false, create: true, selectedJobId: "selected-synthetic" });
  assert.deepEqual(h.calls.filter(name => !name.startsWith("capability:")), ["context", "all"]);
  assert.equal(list.loadError, null); assert.equal(list.personal, false); assert.equal(list.canCreate, true);
  assert.equal(list.initialCreate, true);
});
