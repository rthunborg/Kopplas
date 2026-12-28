import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
let state: "absent" | "failed" | "success" = "absent", pending = false;
const calls: unknown[][] = [];
const syntheticDetail = { synthetic: true };
const cache = new Map<string, Record<string, unknown>>();
function load(path: string): Record<string, unknown> {
  const cached = cache.get(path); if (cached) return cached;
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    if (name === "@/features/quotes/read") return { readQuoteDetail: async (...args: unknown[]) => { calls.push(args); return { detail: state === "success" ? syntheticDetail : null, error: state === "failed" ? "Syntetiskt läsfel" : null }; } };
    if (name === "@/components/quotes/QuoteDetailView") return { QuoteDetailView: ({ detail, acceptanceFilesPanel }: { detail: unknown; acceptanceFilesPanel: unknown }) => { assert.equal(detail, syntheticDetail); assert.equal(acceptanceFilesPanel, null); return createElement("p", { "data-testid": "synthetic-detail" }, "Befintlig detalj"); } };
    if (name === "@/features/files/acceptance-panel") return { renderAcceptanceFilesPanel: async (detail: unknown, id: string) => { assert.equal(detail, syntheticDetail); assert.equal(id, "synthetic-quote"); return null; } };
    if (name === "@/features/files/quote-files-panel") return { renderSentQuoteFilesPanel: async (detail: unknown, id: string) => { assert.equal(detail, syntheticDetail); assert.equal(id, "synthetic-quote"); return null; } };
    if (name === "@/components/ui/NavigationPendingHint") return load("components/ui/NavigationPendingHint.tsx");
    if (name === "./NavigationPendingHint.module.css") return { slot: "slot", pending: "pending" };
    if (name === "next/link" && path === "components/ui/NavigationPendingHint.tsx") return { ...require(name), useLinkStatus: () => pending ? { pending: true } : require(name).useLinkStatus() };
    return require(name);
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports); cache.set(path, result.exports); return result.exports;
}
const { default: Page, dynamic } = load("app/(app)/quotes/[quoteId]/versions/[versionId]/page.tsx") as { default: (props: { params: Promise<{ quoteId: string; versionId: string }> }) => Promise<import("react").ReactNode>; dynamic: string };
async function render() { calls.length = 0; const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ quoteId: "synthetic-quote", versionId: "synthetic-version" }) })); assert.deepEqual(calls, [["synthetic-quote", "synthetic-version"]]); return html; }
// Actual page, synthetic reader/files boundaries, real native Link/idle helper.
// Pending helper injection proves markup only, never route or authorization proof.
test("generic absence keeps its original destination/name with local pending markup", async () => {
  state = "absent";
  for (const value of [false, true]) { pending = value; try {
    const html = await render(); assert.equal(dynamic, "force-dynamic"); assert.match(html, /quote-not-found/);
    assert.match(html, /Offerten finns inte eller så har du inte åtkomst till den/);
    assert.match(html, /href="\/quotes"/); assert.match(html, /aria-label="Tillbaka till offerter"/);
    assert.match(html, /class="inline-flex align-middle"/); assert.ok(html.includes('data-pending="' + value + '"'));
    assert.equal(html.includes("Läser offerter…"), value); assert.doesNotMatch(html, /aria-busy|aria-disabled/);
  } finally { pending = false; } }
});
test("read failure and successful detail keep their existing separate branches without hint", async () => {
  state = "failed"; const failed = await render(); assert.match(failed, /role="alert"/); assert.match(failed, /Syntetiskt läsfel/);
  assert.match(failed, /href="\/quotes"/); assert.doesNotMatch(failed, /navigation-pending-hint|aria-label/);
  state = "success"; const success = await render(); assert.match(success, /synthetic-detail/); assert.doesNotMatch(success, /navigation-pending-hint|quote-not-found/);
});
