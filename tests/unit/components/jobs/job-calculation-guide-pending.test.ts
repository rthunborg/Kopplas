import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { JobWorkspaceHeader } from "../../../../src/server/read-models/job-workspace";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
let pending = false;
const cache = new Map<string, Record<string, unknown>>();
function load(path: string): Record<string, unknown> {
  const cached = cache.get(path); if (cached) return cached;
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    switch (name) {
      case "next/navigation": return { useSearchParams: () => new URLSearchParams("tab=overview"), useRouter: () => ({ refresh: () => { throw Error("No route action in SSR"); } }) };
      case "@/features/jobs/job-workspace-domain": return load("features/jobs/job-workspace-domain.ts");
      case "@/features/jobs/types": return load("features/jobs/types.ts");
      case "next/link": return path === "components/ui/NavigationPendingHint.tsx"
        ? { ...require(name), useLinkStatus: () => pending ? { pending: true } : require(name).useLinkStatus() } : require(name);
      case "@/components/ui/NavigationPendingHint": return load("components/ui/NavigationPendingHint.tsx");
      case "./NavigationPendingHint.module.css": return { slot: "slot", pending: "pending" };
      default: return require(name);
    }
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  cache.set(path, result.exports); return result.exports;
}
const { JobWorkspaceShell } = load("components/jobs/JobWorkspaceShell.tsx") as {
  JobWorkspaceShell: import("react").ComponentType<{
    header: JobWorkspaceHeader; tabs: readonly [{ id: "overview"; label: "Översikt" }];
    panels: { overview: import("react").ReactNode }; canBook: boolean; directory: null;
    calculation: import("react").ReactNode; calculationHelp: "standalone" | "quote" | null;
    quoteHref: string | null; sourceUnavailable: boolean; fullWorkspace: boolean;
  }>;
};
const base = {
  header: { id: "synthetic-job", type: "order", title: "Syntetiskt jobb", status: "created", customer: null, site: null, contact: null,
    plannedStartDate: null, plannedEndDate: null, responsibleProjectManager: { state: "unassigned", label: null }, lead: { state: "unassigned", label: null } } as JobWorkspaceHeader,
  tabs: [{ id: "overview", label: "Översikt" }] as const,
  panels: { overview: createElement("p", null, "Befintlig översikt") },
  canBook: false, directory: null, calculation: null as import("react").ReactNode, calculationHelp: "standalone" as "standalone" | "quote" | null,
  quoteHref: "/quotes/synthetic" as string | null, sourceUnavailable: false, fullWorkspace: true,
};
function render(overrides: Partial<typeof base> = {}) { return renderToStaticMarkup(createElement(JobWorkspaceShell, { ...base, ...overrides })); }
// Actual shell and pure source helpers, inert search/router environment; layout
// effects do not execute in SSR. Pending injection tests name/label markup only.
test("standalone and quote guide retain native link, description and selection", () => {
  for (const help of ["standalone", "quote"] as const) for (const state of [false, true]) {
    pending = state;
    try {
      const html = render({ calculationHelp: help });
      const link = html.split("<a ").map(part => "<a " + part).find(part => part.includes('href="/calculations"'))?.split("</a>")[0];
      assert.ok(link);
      assert.match(link, /aria-label="Öppna kalkyllistan"/);
      assert.match(link, /aria-describedby="job-calculation-help"/);
      assert.match(link, /border border-border-strong bg-card text-text-primary hover:bg-hover/);
      assert.match(link, /class="inline-flex align-middle"/);
      assert.ok(link.includes(`data-pending="${state}"`));
      assert.equal(link.includes("Läser kalkyllistan…"), state);
      assert.doesNotMatch(link, /aria-busy|aria-disabled|tabindex="-1"/);
      assert.ok(html.includes(help === "standalone" ? "Jobbet är fristående och saknar källoffert." : "Ingen kalkyl är tillgänglig via den här offerten."));
      assert.match(html, /aria-selected="true"/);
      assert.match(html, /Befintlig översikt/);
      assert.match(html, /href="\/quotes\/synthetic"/);
    } finally { pending = false; }
  }
});
test("guide stays hidden for existing calculation, source failure, partial workspace or no help", () => {
  const variants = [
    { calculation: createElement("p", null, "Befintlig kalkyl") },
    { sourceUnavailable: true }, { fullWorkspace: false }, { calculationHelp: null },
  ];
  for (const overrides of variants) {
    const html = render(overrides);
    assert.doesNotMatch(html, /href="\/calculations"|id="job-calculation-help"|Läser kalkyllistan…/);
    const stageLink = html.match(/<a[^>]*data-testid="job-stage-quote"[^>]*>[\s\S]*?<\/a>/)?.[0];
    assert.ok(stageLink);
    assert.equal((stageLink.match(/navigation-pending-hint/g) ?? []).length, 1);
    assert.equal((html.match(/navigation-pending-hint/g) ?? []).length, 1);
    assert.match(html, /Befintlig översikt/);
    assert.match(html, /aria-selected="true"/);
  }
});

test("quote stage keeps its destination and name with only its local pending notice", () => {
  for (const value of [false, true]) {
    pending = value;
    try {
      const html = render({ calculationHelp: null });
      const link = html.match(/<a[^>]*data-testid="job-stage-quote"[^>]*>[\s\S]*?<\/a>/)?.[0];
      assert.ok(link);
      assert.match(link, /href="\/quotes\/synthetic"/);
      assert.match(link, /aria-label="Offert"/);
      assert.match(link, /class="inline-flex shrink-0 align-middle"/);
      assert.ok(link.includes(`data-pending="${value}"`));
      assert.equal(link.includes("Läser offert…"), value);
      assert.equal((link.match(/navigation-pending-hint/g) ?? []).length, 1);
      assert.doesNotMatch(link, /aria-busy|aria-disabled|tabindex="-1"/);
    } finally { pending = false; }
  }
});
test("absent quote preserves unavailable stage or omission without a stage hint", () => {
  for (const fullWorkspace of [true, false]) {
    const html = render({ quoteHref: null, calculationHelp: null, fullWorkspace });
    assert.doesNotMatch(html, /href="\/quotes\/|navigation-pending-hint|Läser offert…/);
    if (fullWorkspace) assert.match(html, /<span data-testid="job-stage-quote" aria-disabled="true"/);
    else assert.doesNotMatch(html, /data-testid="job-stage-quote"/);
    assert.match(html, /Befintlig översikt/);
    assert.match(html, /aria-selected="true"/);
  }
});
