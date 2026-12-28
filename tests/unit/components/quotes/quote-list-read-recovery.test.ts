/** Actual React server rendering only; retry timing, filters and Flight require browser proof. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const ERROR = "Offerterna kunde inte läsas. Försök igen.";
type Props = { rows: unknown[]; loadError: string | null; canStartQuoteFromCalculation: boolean };
function compile(path: string, imports: Record<string, unknown> = {}) {
  const compiled = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(output, { module: compiled, exports: compiled.exports,
    require: (name: string) => name in imports ? imports[name] : require(name) });
  return compiled.exports;
}
const status = compile("src/components/quotes/status.ts");
const badge = compile("src/components/quotes/StatusBadge.tsx", { "./status": status });
const button = compile("src/components/ui/Button.tsx");
const { QuoteList } = compile("src/components/quotes/QuoteList.tsx", {
  "./status": status, "./StatusBadge": badge, "@/components/ui/Button": button,
}) as { QuoteList: ComponentType<Props> };
function render(props: Props): string {
  return renderToStaticMarkup(createElement(AppRouterContext.Provider, {
    value: { refresh() { throw new Error("SSR must never request a read"); } },
  }, createElement(QuoteList, props)));
}

test("failed read preserves exact alert, real native retry and usable filters without false empty advice", () => {
  const html = render({ rows: [], loadError: ERROR, canStartQuoteFromCalculation: true });
  assert.match(html, /role="alert"[^>]*data-testid="quote-list-error"/);
  assert.ok(html.includes(ERROR));
  assert.doesNotMatch(html, /Inga offerter|Inga förlorade|granska underlaget/);
  assert.match(html, /<button[^>]*data-testid="quote-list-retry"[^>]*type="button"[^>]*>Försök igen<\/button>/);
  assert.match(html, /id="quote-list-retry-status" role="status" aria-live="polite"/);
  assert.match(html, /<select[^>]*data-testid="quote-status-filter"/);
  assert.match(html, /href="\/calculations"/);
  assert.doesNotMatch(html, /\sdisabled(?:=""|\s|>)/);
  assert.doesNotMatch(html, /<form|type="submit"/);
});

test("successful empty read keeps original advice and no retry; denied creation remains absent", () => {
  const html = render({ rows: [], loadError: null, canStartQuoteFromCalculation: false });
  assert.match(html, /data-testid="quote-list-empty"/);
  assert.match(html, /Inga offerter ännu\. Öppna en kalkyl, granska underlaget och skapa offerten därifrån\./);
  assert.doesNotMatch(html, /quote-list-error|quote-list-retry|new-quote-button|href="\/calculations"/);
});

test("healthy rows retain native quote links, existing labels and values without recovery UI", () => {
  const html = render({ loadError: null, canStartQuoteFromCalculation: true, rows: [{
    id: "synthetic-quote", latest_status: "draft", customer_display_name: "Synthetic customer",
    version_count: 2, latest_quote_number: "Q-1", has_open_follow_up: false, overdue_follow_up: false,
  }] });
  assert.match(html, /href="\/quotes\/synthetic-quote"/);
  assert.match(html, /Synthetic customer/);
  assert.match(html, /Offert #Q-1/);
  assert.match(html, /2 versioner/);
  assert.doesNotMatch(html, /quote-list-empty|quote-list-error|quote-list-retry/);
});

test("Offerter creation and filter controls use compact ink and neutral design without changing native semantics", () => {
  const html = render({ rows: [], loadError: null, canStartQuoteFromCalculation: true });
  assert.match(html, /data-testid="new-quote-button"[^>]*class="[^"]*bg-ink[^"]*"/);
  assert.match(html, /<button[^>]*data-testid="quote-filter-has-follow-up"[^>]*aria-pressed="false"[^>]*type="button"[^>]*class="[^"]*border-border-strong/);
  assert.match(html, /<button[^>]*data-testid="quote-filter-overdue-follow-up"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(html, /bg-blue-700|ring-blue-600/);
});