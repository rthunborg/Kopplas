import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);

function load(path: string): Record<string, unknown> {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    if (name === "next/navigation") return { useRouter: () => ({}), useSearchParams: () => null };
    if (name === "@/components/ui/Button") return load("components/ui/Button.tsx");
    if (name === "@/components/crm/FormField") return load("components/crm/FormField.tsx");
    if (name.startsWith("@/features/")) return new Proxy({}, { get: () => () => { throw Error("No domain/action execution in presentation render"); } });
    return require(name);
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  return result.exports;
}

const { JobCardForm } = load("components/jobs/JobCardForm.tsx") as {
  JobCardForm: import("react").ComponentType<{ jobId?: string; initial: Record<string, unknown>; options: Record<string, unknown> }>;
};

function render(edit: boolean, error: string | null = null) {
  return renderToStaticMarkup(createElement(JobCardForm, {
    jobId: edit ? "job" : undefined,
    initial: { title: "Syntetiskt jobb", customer_id: "customer", facility_id: "facility", accessWindows: [
      { startsAt: "2026-12-28T08:00:00Z", endsAt: "2026-12-28T09:00:00Z" },
    ] },
    options: { customers: [{ id: "customer", label: "Kund" }], facilities: [{ id: "facility", customerId: "customer", label: "Plats" }], contacts: [], projectManagers: [], workRoles: [], jobs: [], error },
  }));
}

// Actual form/CRM/Button SSR; no mutation, router execution or browser-state proof.
test("create and edit retain intrinsic ink submit and neutral access actions without pill overrides", () => {
  for (const edit of [false, true]) {
    const html = render(edit);
    const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
    assert.equal(buttons.length, 3);
    const save = buttons.find(button => button.includes('data-testid="job-card-save"'));
    assert.ok(save);
    assert.match(save, /type="submit"/);
    assert.match(save, /bg-ink/);
    assert.doesNotMatch(save, / disabled=""/);
    for (const button of buttons) {
      assert.match(button, /rounded-control/);
      assert.match(button, /w-fit/);
      assert.match(button, /min-h-control-md/);
      assert.match(button, /max-lg:min-h-control-lg/);
      assert.doesNotMatch(button, /(?:^|[\s"])(?:rounded-full|w-full)(?=[\s"])/);
      if (button !== save) { assert.match(button, /type="button"/); assert.match(button, /bg-card/); }
    }
    assert.doesNotMatch(html, /rounded-full/);
    // The edit panel is a white card inside the sunken workspace. Keep its fields distinct.
    assert.equal(html.includes("[&amp;_input:not([type=checkbox])]:bg-sunken"), edit);
    assert.equal(html.includes("[&amp;_select]:bg-sunken"), edit);
    assert.match(html, /<select(?=[^>]*name="customer_id")(?=[^>]*class="[^"]*min-w-0)[^>]*>/);
    assert.match(html, /<input(?=[^>]*type="datetime-local")(?=[^>]*required="")(?=[^>]*class="[^"]*rounded-control)[^>]*>/);
    assert.match(html, /type="checkbox"/);
  }
});

test("failed option reads retain disabled fieldset and alert instead of offering editable controls", () => {
  const html = render(true, "unavailable");
  assert.match(html, /<fieldset[^>]*disabled=""/);
  assert.match(html, /role="alert">Valen kunde inte läsas/);
  assert.match(html, /<select(?=[^>]*name="customer_id")(?=[^>]*disabled="")[^>]*>/);
  assert.match(html, /data-testid="job-card-save"/);
});
