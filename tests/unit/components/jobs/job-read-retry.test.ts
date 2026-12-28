import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
let pendingPresentation = false;
function useReadTransitionPresentation() {
  const actual = React.useTransition();
  return pendingPresentation ? [true, () => { throw Error("No action in component SSR"); }] as const : actual;
}
const cache = new Map<string, Record<string, unknown>>();
function load(path: string): Record<string, unknown> {
  const cached = cache.get(path); if (cached) return cached;
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const forbidden = () => { throw Error("No action in component SSR"); };
  const imports = (name: string): unknown => {
    switch (name) {
      case "react": return path === "components/jobs/JobList.tsx" ? { ...React, useTransition: useReadTransitionPresentation } : React;
      case "next/navigation": return { useRouter: () => ({ refresh: forbidden, push: forbidden }) };
      case "./JobCardForm": return { JobCardForm: () => null };
      case "@/features/jobs/actions": return { createJobAction: forbidden };
      case "@/features/jobs/action-state": return load("features/jobs/action-state.ts");
      case "@/features/jobs/types": return load("features/jobs/types.ts");
      case "@/components/crm/FormField": return { FormErrorSummary: () => null, SelectField: () => null, TextField: () => null };
      case "@/components/ui/NavigationPendingHint": return load("components/ui/NavigationPendingHint.tsx");
      case "./NavigationPendingHint.module.css": return { slot: "slot", pending: "pending" };
      default: return require(name);
    }
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  cache.set(path, result.exports); return result.exports;
}
const { JobList, JobFiltersProvider } = load("components/jobs/JobList.tsx") as {
  JobList: import("react").ComponentType<{ explicitMine: boolean; rows: []; loadError: string | null; customerOptions: []; canCreate: boolean }>;
  JobFiltersProvider: import("react").ComponentType<{ children?: import("react").ReactNode }>;
};
function render(loadError: string | null, canCreate = true) {
  return renderToStaticMarkup(React.createElement(JobFiltersProvider, null, React.createElement(JobList, { explicitMine: false, rows: [], loadError, customerOptions: [], canCreate })));
}
// Actual JobList/provider and PendingHint. Inert unrelated form/router boundaries.
// Pending presentation injection is markup-only; real transition proof is separate.
test("read retry keeps truthful alert with localized local progress outside it", () => {
  for (const value of [false, true]) {
    pendingPresentation = value;
    try {
      const html = render("Syntetiskt läsfel");
      const alert = html.match(/<span role="alert" data-testid="job-list-error">([\s\S]*?)<\/span>/)?.[0];
      assert.equal(alert, '<span role="alert" data-testid="job-list-error">Syntetiskt läsfel</span>');
      const group = html.match(/<span class="inline-flex items-center align-middle">([\s\S]*?)<\/button>[\s\S]*?navigation-pending-hint[\s\S]*?<\/span><\/span><\/span>/)?.[0];
      assert.ok(group);
      assert.match(group, /Försök läsa jobb igen/);
      assert.ok(group.includes(`aria-disabled="${value}"`));
      assert.ok(group.includes(`data-pending="${value}"`));
      assert.equal(group.includes("Läser jobb…"), value);
      assert.doesNotMatch(group, /<button[^>]*\sdisabled=|aria-busy/);
      assert.match(html, /data-testid="new-job-button" aria-expanded="false"/);
      assert.match(html, /aria-label="Sök jobb, kund eller offertnummer"/);
      assert.doesNotMatch(html, /0 av 0 jobb/);
    } finally { pendingPresentation = false; }
  }
});
test("successful empty read has no retry or invented progress and create visibility stays intact", () => {
  const html = render(null);
  assert.doesNotMatch(html, /job-list-error|Försök läsa jobb igen|navigation-pending-hint|Läser jobb…/);
  assert.match(html, /0 av 0 jobb/);
  assert.match(html, /new-job-button/);
  assert.doesNotMatch(render("Syntetiskt läsfel", false), /new-job-button/);
});
