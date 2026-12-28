import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import type { JobDetail } from "../../../../src/features/jobs/types";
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
      case "./JobCardForm": return { JobCardForm: () => null };
      case "./JobMembersPanel": return { JobMembersPanel: () => null };
      case "./JobEditDialog": return { JobEditDialog: () => createElement("button", { "data-testid": "synthetic-edit-control" }, "Redigera") };
      case "./JobWorkspaceShell": return { JobWorkspaceRetry: () => null };
      case "./JobEvidenceLink": return { JobEvidenceLink: () => null };
      case "@/features/calculations/money-input": return { oreToKronorString: () => { throw Error("No money formatting in this link-only fixture"); } };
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
const { JobDetailView } = load("components/jobs/JobDetailView.tsx") as {
  JobDetailView: import("react").ComponentType<{ detail: JobDetail; versionHref: string | null }>;
};
const detail: JobDetail = {
  id: "dependent", title: "Syntetiskt jobb", status: "created", plannedStartDate: null, plannedEndDate: null,
  quoteAcceptanceId: "acceptance", quoteVersionId: "version", quoteId: "quote", quoteNumber: 1001,
  customerId: "customer", currentCustomerName: "Syntetisk kund", commitmentCustomerName: "Syntetisk kund",
  commitmentFacilityName: null, commitmentContactName: null, acceptedPriceOre: null, sourceSentTotalOre: null,
  channel: null, acceptedAt: null, adjustmentReason: null, evidenceFileId: null, evidenceReference: null,
  notes: null, files: [], events: [],
};
function render(warnings: JobDetail["dependencyWarnings"], overrides: Partial<JobDetail> = {}, versionHref: string | null = "/quotes/quote/versions/version") {
  return renderToStaticMarkup(createElement(JobDetailView, { detail: { ...detail, ...overrides, dependencyWarnings: warnings }, versionHref }));
}
// Real TSX and native Next Link; unrelated child controls are isolated stubs.
// Pending injection proves notice/name markup, not native navigation or per-Link isolation.
test("warning and unknown links retain destinations and stable names with local pending markup", () => {
  for (const isPending of [false, true]) {
    pending = isPending;
    try {
      const html = render([
        { prerequisiteJobId: "warning-parent", dependentJobId: "dependent", status: "warning" },
        { prerequisiteJobId: "unknown-parent", dependentJobId: "dependent", status: "unknown", missingDates: ["prerequisitePlannedEnd"] },
      ]);
      assert.match(html, /data-testid="job-dependency-warning"/);
      assert.match(html, /data-testid="job-dependency-unknown"/);
      for (const id of ["warning-parent", "unknown-parent"]) {
        const link = html.split("<a ").map(part => "<a " + part).find(part => part.includes(`href="/jobs/${id}"`))?.split("</a>")[0];
        assert.ok(link);
        assert.match(link, /aria-label="Öppna föregående jobb"/);
        assert.match(link, /class="underline"/);
        assert.match(link, /class="inline-flex align-middle"/);
        assert.ok(link.includes(`data-pending="${isPending}"`));
        assert.equal(link.includes("Läser föregående jobb…"), isPending);
        assert.doesNotMatch(link, /aria-busy|aria-disabled|aria-current|tabindex="-1"/);
      }
      const quoteLink = html.split("<a ").find(part => part.includes('data-testid="job-source-quote-version"'))?.split("</a>")[0];
      assert.ok(quoteLink);
      assert.ok(quoteLink.includes('href="/quotes/quote/versions/version"'));
      assert.match(quoteLink, /aria-label="Offert #1001"/);
      assert.equal((quoteLink.match(/navigation-pending-hint/g) ?? []).length, 1);
      assert.match(html, /data-testid="synthetic-edit-control"/);
    } finally { pending = false; }
  }
});
test("clear and absent dependencies produce no warning link or pending hint", () => {
  for (const warnings of [undefined, [], [{ prerequisiteJobId: "clear-parent", dependentJobId: "dependent", status: "clear" }]] as JobDetail["dependencyWarnings"][]) {
    const html = render(warnings);
    assert.doesNotMatch(html, /job-dependency-warning|job-dependency-unknown|Öppna föregående jobb/);
    const sourceLink = html.match(/<a[^>]*data-testid="job-source-quote-version"[^>]*>[\s\S]*?<\/a>/)?.[0];
    assert.ok(sourceLink);
    assert.equal((sourceLink.match(/navigation-pending-hint/g) ?? []).length, 1);
    assert.equal((html.match(/navigation-pending-hint/g) ?? []).length, 1);
    assert.match(html, /synthetic-edit-control/);
  }
});

test("source version link preserves numbered and fallback names including zero", () => {
  for (const quoteNumber of [1001, null, 0]) for (const value of [false, true]) {
    pending = value;
    try {
      const html = render(undefined, { quoteNumber });
      const link = html.match(/<a[^>]*data-testid="job-source-quote-version"[^>]*>[\s\S]*?<\/a>/)?.[0];
      assert.ok(link);
      assert.match(link, /href="\/quotes\/quote\/versions\/version"/);
      const name = quoteNumber ? `Offert #${quoteNumber}` : "Öppna offertversion";
      assert.ok(link.includes(`aria-label="${name}"`));
      const visibleName = link.slice(link.indexOf(">") + 1).split("<span")[0].trim();
      assert.equal(visibleName, name);
      assert.ok(link.includes(`data-pending="${value}"`));
      assert.equal(link.includes("Läser offertversion…"), value);
      assert.match(link, /font-medium text-text-primary underline decoration-border-default underline-offset-4 hover:decoration-ink/);
      assert.doesNotMatch(link, /aria-busy|aria-disabled|tabindex="-1"/);
    } finally { pending = false; }
  }
});
test("unlinked source keeps its display span and money-hidden or standalone never offers source link", () => {
  for (const quoteNumber of [1001, null, 0]) {
    const html = render(undefined, { quoteNumber }, null);
    assert.match(html, /<span data-testid="job-source-quote-version" class="text-zinc-900">/);
    const sourceSpan = html.match(/<span data-testid="job-source-quote-version" class="text-zinc-900">([^<]*)<\/span>/);
    assert.ok(sourceSpan);
    assert.equal(sourceSpan[1], quoteNumber ? `Offert #${quoteNumber}` : "—");
    assert.doesNotMatch(html, /navigation-pending-hint|Läser offertversion…|href="\/quotes\//);
  }
  const hiddenSources: Partial<JobDetail>[] = [
    { entitlement: { protectedMoney: false, canEdit: true } },
    { quoteAcceptanceId: null, quoteVersionId: null },
  ];
  for (const overrides of hiddenSources) {
    const html = render(undefined, overrides);
    assert.doesNotMatch(html, /job-source-quote-version|navigation-pending-hint|Läser offertversion…/);
    assert.match(html, /synthetic-edit-control/);
  }
});
