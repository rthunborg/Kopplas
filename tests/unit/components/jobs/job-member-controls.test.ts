import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { JobMembersProjection } from "../../../../src/server/read-models/job-members";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const react = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
function render(initial: JobMembersProjection): string {
  function load(path: string): Record<string, unknown> {
    const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    });
    const loaded = { exports: {} as Record<string, unknown> };
    function imports(name: string): unknown {
      if (name === "@/features/jobs/actions") return new Proxy({}, { get: () => () => { throw Error("No writes in SSR presentation proof"); } });
      if (name.startsWith("@/")) return load(`${name.slice(2)}${name === "@/components/ui/Button" ? ".tsx" : ".ts"}`);
      if (name.startsWith("./")) return load(`features/jobs/${name.slice(2)}.ts`);
      return require(name);
    }
    new Function("require", "module", "exports", outputText)(imports, loaded, loaded.exports);
    return loaded.exports;
  }
  const { JobMembersPanel } = load("components/jobs/JobMembersPanel.tsx") as {
    JobMembersPanel: import("react").ComponentType<{ jobId: string; initial: JobMembersProjection }>;
  };
  return renderToStaticMarkup(react.createElement(JobMembersPanel, { jobId: "synthetic-job", initial }));
}
const projection: JobMembersProjection = {
  expectedState: "synthetic-state", leadPersonProfileId: "person-a", plannedStartDate: "2026-12-28", plannedEndDate: "2026-12-29",
  members: [{ id: "member-a", personProfileId: "person-a", label: "Arbetsledare med ett mycket långt namn", designation: "arbetsledare" }],
  eligiblePeople: [{ id: "person-a", label: "Arbetsledare med ett mycket långt namn" }, { id: "person-b", label: "Ny person" }],
  canManageCrew: true, canSetLead: true, canUpdatePlannedDates: true,
};
// Actual component and domain initializers; no simulated authority, action or browser proof.
test("editable projection emits neutral add/remove and ink saves without pill controls", () => {
  const html = render(projection);
  const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
  assert.equal(buttons.length, 4);
  for (const button of buttons) {
    assert.match(button, /type="(?:button|submit)"/);
    assert.match(button, /w-fit/);
    assert.match(button, /rounded-control/);
    assert.match(button, /max-lg:min-h-control-lg/);
    assert.doesNotMatch(button, /rounded-full/);
    assert.match(button, button.includes("Spara") ? /bg-ink/ : button.includes("Ta bort") ? /bg-transparent/ : /bg-card/);
  }
  assert.match(buttons[1], /disabled=""/);
  assert.match(html, /value="2026-12-28"/);
  assert.match(html, /value="person-a" selected=""/);
  assert.match(html, /Ny person/);
});
test("field and date layout responds to local panel space and protects long names", () => {
  const html = render(projection);
  assert.match(html, /@container\/crew/);
  assert.match(html, /@min-\[25rem\]\/crew:flex-row/);
  assert.match(html, /minmax\(min\(100%,max\(12rem,45%\)\),1fr\)/);
  assert.match(html, /overflow-wrap:anywhere/);
  const controls = html.match(/<(?:select|input)[^>]*>/g) ?? [];
  assert.equal(controls.length, 4);
  for (const control of controls) {
    assert.match(control, /w-full min-w-0 max-w-full rounded-control/);
    assert.match(control, /border-border-default/);
    assert.match(control, /focus-visible:outline-ink/);
  }
  assert.doesNotMatch(html, /sm:grid-cols-2|sm:flex-row/);
});
test("read-only projection retains delivered member labels without editable controls", () => {
  const html = render({ ...projection, canManageCrew: false, canSetLead: false, canUpdatePlannedDates: false });
  assert.match(html, /Arbetsledare med ett mycket långt namn/);
  assert.match(html, /Arbetsledare/);
  assert.doesNotMatch(html, /<(?:button|input|select|form)\b/);
});
