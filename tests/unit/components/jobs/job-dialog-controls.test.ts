import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const react = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);

function render(open: boolean, pending = false, failed = false, statusKeys?: Array<string | null>): string {
  const state = { status: failed ? "error" : "idle", code: failed ? "SERVER_ERROR" : null, formError: failed ? "Syntetiskt fel" : null,
    values: { status: failed ? "done" : undefined, title: failed ? "Behåll titel" : undefined } };
  function load(path: string): Record<string, unknown> {
    const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    });
    const loaded = { exports: {} as Record<string, unknown> };
    function imports(name: string): unknown {
      if (name === "react/jsx-runtime" && statusKeys) {
        const runtime = require(name) as typeof import("react/jsx-runtime");
        const observe = (create: typeof runtime.jsx) => (...args: Parameters<typeof runtime.jsx>) => {
          const element = create(...args);
          if (element.type === "select") statusKeys.push(element.key);
          return element;
        };
        return { ...runtime, jsx: observe(runtime.jsx), jsxs: observe(runtime.jsxs) };
      }
      if (name === "react") return { ...react, useState: () => [open, () => {}],
        useActionState: () => [state, () => { throw Error("No action execution in presentation render"); }, pending] };
      if (name === "@/components/ui/Button") return load("components/ui/Button.tsx");
      if (name === "@/features/jobs/actions") return { updateJobAction: () => { throw Error("No domain writes"); } };
      if (name === "@/features/jobs/action-state") return load("features/jobs/action-state.ts");
      if (name === "@/features/jobs/types") return load("features/jobs/types.ts");
      return require(name);
    }
    new Function("require", "module", "exports", outputText)(imports, loaded, loaded.exports);
    return loaded.exports;
  }
  const { JobEditDialog } = load("components/jobs/JobEditDialog.tsx") as {
    JobEditDialog: import("react").ComponentType<{ jobId: string; title: string; status: string;
      plannedStartDate: string; plannedEndDate: string }>;
  };
  return renderToStaticMarkup(react.createElement(JobEditDialog, { jobId: "synthetic-job", title: "Titel",
    status: "created", plannedStartDate: "2026-12-28", plannedEndDate: "2026-12-29" }));
}

// Real dialog/Button rendering with controlled hook state; not browser, focus or action proof.
test("closed and open edit controls use intrinsic neutral actions and ink submit", () => {
  for (const open of [false, true]) {
    const html = render(open);
    const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
    assert.equal(buttons.length, open ? 3 : 1);
    for (const button of buttons) {
      assert.match(button, /rounded-control/);
      assert.match(button, /w-fit/);
      assert.match(button, /min-h-control-md/);
      assert.match(button, /max-lg:min-h-control-lg/);
      assert.doesNotMatch(button, /(?:^|[\s"])(?:rounded-full|w-full)(?=[\s"])/);
      assert.match(button, button.includes('data-testid="job-edit-save"') ? /bg-ink/ : /bg-card/);
    }
    assert.equal(html.includes('role="dialog"'), open);
    if (open) {
      assert.match(html, /aria-modal="false"/);
      assert.match(html, /type="hidden" name="id" value="synthetic-job"/);
      assert.match(html, /@container/);
      assert.match(html, /grid-cols-1[^"<>]*@min-\[26rem\]:grid-cols-2/);
      assert.match(html, /flex-wrap items-center/);
      for (const id of ["title", "status", "planned-start", "planned-end"]) {
        assert.match(html, new RegExp(`<(?:input|select)(?=[^>]*data-testid="job-edit-${id}")(?=[^>]*class="[^"<>]*w-full)(?=[^>]*class="[^"<>]*min-w-0)[^>]*>`));
      }
      assert.equal((html.match(/<option /g) ?? []).length, 4);
    }
  }
});

test("pending disables only save and error rendering retains submitted title and retry text", () => {
  const html = render(true, true, true);
  assert.match(html, /<button(?=[^>]*data-testid="job-edit-save")(?=[^>]*type="submit")(?=[^>]*disabled="")[^>]*>Sparar…<\/button>/);
  assert.match(html, /<button(?=[^>]*data-testid="job-edit-cancel")(?=[^>]*type="button")[^>]*>Avbryt<\/button>/);
  assert.equal((html.match(/ disabled=""/g) ?? []).length, 1);
  assert.match(html, /role="alert"/);
  assert.match(html, /Syntetiskt fel Försök igen/);
  assert.match(html, /value="Behåll titel"/);
});

// Reusing the original uncontrolled select made a retry send the old status after a failed action.
test("a failed edit binds a fresh status select to the submitted option", () => {
  const keys: Array<string | null> = [];
  const original = render(true, false, false, keys);
  const retry = render(true, false, true, keys);
  assert.match(original, /<option value="created" selected=""/);
  assert.match(retry, /<option value="done" selected=""/);
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
});
