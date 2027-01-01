import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);

// Render the actual customer-directory component and shared hint in the unit
// runner. The unrelated modal is omitted; Next Link is real, initially idle.
// The browser route race remains the responsibility of real-navigation E2E.
let pending = false;
const cache = new Map<string, Record<string, unknown>>();
function loadSource(path: string): Record<string, unknown> {
  const cached = cache.get(path);
  if (cached) return cached;
  const source = readFileSync(new URL(path, root), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    switch (name) {
      case "next/link": return path === "components/ui/NavigationPendingHint.tsx" ? { ...require("next/link"), useLinkStatus: () => pending ? { pending: true } : require("next/link").useLinkStatus() } : require("next/link");
      case "./CustomerDialog": return { CustomerDialog: () => null };
      case "./customer-presentation": return loadSource("components/crm/customer-presentation.ts");
      case "./directory-selection": return loadSource("components/crm/directory-selection.ts");
      case "@/features/jobs/types": return loadSource("features/jobs/types.ts");
      case "@/components/ui/NavigationPendingHint": return loadSource("components/ui/NavigationPendingHint.tsx");
      case "./NavigationPendingHint.module.css": return { slot: "slot", pending: "pending" };
      default: return require(name);
    }
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  cache.set(path, result.exports);
  return result.exports;
}
const { CustomerList } = loadSource("components/crm/CustomerList.tsx") as {
  CustomerList: import("react").ComponentType<{
    directory: import("../../../../src/features/crm/workspace-read").CustomerDirectory;
    currentCustomerId?: string;
  }>;
};
function customer(id: string, display_name: string) {
  return { id, customer_type: "company", display_name, org_nr: null,
    email: null, phone: null, city: null, archived_at: null, created_at: "2026-01-01" };
}
const directory = {
  rows: [customer("a", "Acme Fastigheter med ett extra långt kundnamn"), customer("b", "Beta AB")],
  error: null, facilities: [], jobs: { state: "ready" as const, rows: [] },
};
test("customer links keep committed identity, native destination and reserved pending slot", () => {
  const html = renderToStaticMarkup(createElement(CustomerList, { directory, currentCustomerId: "a" }));
  const a = html.match(/<a[^>]*href="\/customers\/a"[^>]*>[\s\S]*?<\/a>/)?.[0];
  const b = html.match(/<a[^>]*href="\/customers\/b"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(a && b);
  assert.match(a, /aria-label="Acme Fastigheter med ett extra långt kundnamn"/);
  assert.match(a, /aria-current="page"/);
  assert.match(b, /aria-label="Beta AB"/);
  assert.doesNotMatch(b, /aria-current/);
  for (const link of [a, b]) {
    assert.match(link, /class="min-w-0 truncate"/);
    assert.match(link, /class="shrink-0"><span data-testid="navigation-pending-hint" data-pending="false"/);
    assert.match(link, /role="status" aria-live="polite" aria-atomic="true" class="sr-only"><\/span>/);
    assert.doesNotMatch(link, /aria-disabled|aria-busy|tabindex="-1"|Laddar kund…/);
  }
});
test("pending customer keeps its name and announces the established loading message", () => {
  pending = true;
  try {
    const html = renderToStaticMarkup(createElement(CustomerList, { directory, currentCustomerId: "a" }));
    const target = html.match(/<a[^>]*href="\/customers\/b"[^>]*>[\s\S]*?<\/a>/)?.[0];
    assert.ok(target);
    assert.match(target, /aria-label="Beta AB"/);
    assert.match(target, /role="status"[^>]*aria-live="polite"[^>]*>Laddar kund…<\/span>/);
    assert.doesNotMatch(target, /aria-current|aria-disabled|aria-busy/);
  } finally { pending = false; }
});
test("failed and empty directory states remain distinct from pending navigation", () => {
  const empty = renderToStaticMarkup(createElement(CustomerList, { directory: { ...directory, rows: [] } }));
  const failed = renderToStaticMarkup(createElement(CustomerList, { directory: { ...directory, rows: [], error: "Försök igen" } }));
  assert.match(empty, /data-testid="customers-empty"/);
  assert.match(failed, /data-testid="customers-failed"/);
  assert.doesNotMatch(empty + failed, /navigation-pending-hint/);
});

const linkedDirectory: import("../../../../src/features/crm/workspace-read").CustomerDirectory = {
  ...directory,
  facilities: [{ id: "facility-a", customerId: "a", name: "Verkstaden", address: "" }],
  jobs: { state: "ready", rows: [
    { id: "job-a", customerId: "a", facilityId: "facility-a", title: "Ett mycket långt jobbnamn som fortfarande ska radbrytas", status: "in_progress" },
    { id: "job-b", customerId: "a", facilityId: "facility-a", title: null, status: "created" },
  ] },
};
function linkedRender(jobs: typeof linkedDirectory.jobs) {
  return renderToStaticMarkup(createElement(CustomerList, { directory: { ...linkedDirectory, jobs }, currentCustomerId: "a" }));
}
// Idle uses real Next Link/status; pending status injection only verifies label/name markup.
// Independent component-browser proof owns per-Link pending isolation and route behavior.
test("linked job rows preserve native destination, wrapping, status and fixed pending slot", () => {
  for (const isPending of [false, true]) {
    pending = isPending;
    try {
      const html = linkedRender(linkedDirectory.jobs);
      for (const [id, title, status] of [
        ["job-a", "Ett mycket långt jobbnamn som fortfarande ska radbrytas", "Pågår"],
        ["job-b", "Jobb", "Skapad"],
      ]) {
        const link = html.match(new RegExp('<a[^>]*href="/jobs/' + id + '"[^>]*>[\\s\\S]*?</a>'))?.[0];
        assert.ok(link);
        assert.match(link, new RegExp('aria-label="' + title + ' ' + status + '"'));
        assert.ok(link.includes("min-w-0 flex-1 [overflow-wrap:anywhere]"));
        assert.match(link, /class="shrink-0"><span data-testid="navigation-pending-hint"/);
        assert.match(link, new RegExp('data-pending="' + isPending + '"'));
        assert.match(link, /aria-hidden="true" class="size-1.5 shrink-0 rounded-full/);
        assert.doesNotMatch(link, /aria-current|aria-disabled|aria-busy|tabindex="-1"/);
        assert.equal(link.includes("Läser jobb…"), isPending);
      }
    } finally { pending = false; }
  }
});
test("denied, failed and successful empty jobs keep distinct messages without job links or hints", () => {
  for (const [jobs, message] of [
    [{ state: "denied" }, "Du har inte åtkomst till jobb."],
    [{ state: "failed" }, "Jobben kunde inte läsas in."],
    [{ state: "ready", rows: [] }, "Inga jobb att visa för anläggningen."],
  ] as Array<[typeof linkedDirectory.jobs, string]>) {
    const html = linkedRender(jobs);
    assert.ok(html.includes(message));
    assert.doesNotMatch(html, /href="\/jobs\/|Läser jobb…/);
    if (jobs.state === "failed") assert.match(html, /role="alert"/);
  }
});

// A failed embedded directory must reread the same successfully loaded customer.
// IDs come from the detail route's authorized customer projection, not a return URL.
test("failed directory retry retains each current customer detail destination", () => {
  const failedDirectory = { ...directory, rows: [], error: "Försök igen" };
  for (const id of [
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
  ]) {
    const html = renderToStaticMarkup(createElement(CustomerList, { directory: failedDirectory, currentCustomerId: id }));
    assert.match(html, /data-testid="customers-failed"/);
    const retries = html.match(/<a\b[^>]*>Försök igen<\/a>/g) ?? [];
    assert.equal(retries.length, 1);
    assert.ok(retries[0].includes(`href="/customers/${id}"`));
    assert.doesNotMatch(retries[0], /href="\/customers"|target=|download=|aria-disabled/);
    assert.doesNotMatch(html, /navigation-pending-hint|data-testid="customers-empty"/);
  }
});

test("failed list-only directory retry keeps the native root destination", () => {
  const html = renderToStaticMarkup(createElement(CustomerList, {
    directory: { ...directory, rows: [], error: "Försök igen" },
  }));
  assert.match(html, /data-testid="customers-failed"/);
  const retries = html.match(/<a\b[^>]*>Försök igen<\/a>/g) ?? [];
  assert.equal(retries.length, 1);
  assert.match(retries[0], /href="\/customers"/);
  assert.doesNotMatch(retries[0], /href="\/customers\/|target=|download=|aria-disabled/);
  assert.doesNotMatch(html, /navigation-pending-hint|data-testid="customers-empty"/);
});
