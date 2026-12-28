import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = new URL("../../../../", import.meta.url);
const paths = new Map([
  ["@/components/crm/Dialog", "src/components/crm/Dialog.tsx"],
  ["@/components/ui/Button", "src/components/ui/Button.tsx"],
  ["@/features/jobs/job-upgrade-domain", "src/features/jobs/job-upgrade-domain.ts"],
]);
const cache = new Map<string, Record<string, unknown>>();
function load(relative: string): Record<string, unknown> {
  const cached = cache.get(relative);
  if (cached) return cached;
  const filename = fileURLToPath(new URL(relative, root));
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  cache.set(relative, compiled.exports);
  const localRequire = (specifier: string) => {
    if (specifier === "@/features/jobs/actions") {
      const forbidden = () => { throw new Error("Server actions must never execute during presentation rendering"); };
      return { refetchJobMembersAction: forbidden, upgradeJobToProjektAction: forbidden };
    }
    const path = paths.get(specifier);
    if (path) return load(path);
    if (specifier === "react" || specifier === "react/jsx-runtime") return require(specifier);
    throw new Error(`Unexpected dependency: ${specifier}`);
  };
  new Function("require", "module", "exports", code)(localRequire, compiled, compiled.exports);
  return compiled.exports;
}
const { JobUpgradeDialog } = load("src/components/jobs/JobUpgradeDialog.tsx") as {
  JobUpgradeDialog: React.ComponentType<{ jobId: string; expectedState: string; type: "order" | "projekt" }>;
};
const { Button } = load("src/components/ui/Button.tsx") as { Button: React.ComponentType<Record<string, unknown>> };
const props = { jobId: "00000000-0000-4000-8000-000000000001", expectedState: "a".repeat(64) };

test("an order exposes the real enabled neutral upgrade opener without calling server actions", () => {
  const actual = renderToStaticMarkup(React.createElement(JobUpgradeDialog, { ...props, type: "order" }));
  const expected = renderToStaticMarkup(React.createElement(Button, {
    type: "button", size: "md", variant: "secondary", "data-testid": "job-upgrade-open",
    className: "max-lg:min-h-11 whitespace-normal break-words py-2 lg:py-1",
  }, "Uppgradera till projekt"));
  assert.equal(actual, expected);
});

test("a project exposes no upgrade action or closed dialog content", () => {
  assert.equal(renderToStaticMarkup(React.createElement(JobUpgradeDialog, { ...props, type: "projekt" })), "");
});

test("upgrade consent retains its native control with the neutral design accent", () => {
  const source = readFileSync(new URL("src/components/jobs/JobUpgradeDialog.tsx", root), "utf8");
  assert.match(source, /<input type="checkbox" className="accent-ink" data-testid="job-upgrade-consent" checked=\{consent\} disabled=\{busy \|\| !!state\.unresolved\} onChange=\{e=>setConsent\(e\.target\.checked\)\}\/>/);
});
