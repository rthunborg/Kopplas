/** Actual SSR and local filter handlers; browser qualification owns mobile geometry. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const runtime = require("react/jsx-runtime");
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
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
const row = {
  id: "synthetic", latest_status: "lost", customer_display_name: "Synthetic customer",
  latest_quote_number: "Q-1", version_count: 1, has_open_follow_up: false,
  overdue_follow_up: false, lost_reason: null,
};
function fixture(statusChoice: string, followUpChoice: string) {
  const choices = [statusChoice, followUpChoice];
  let hook = 0, focused = 0;
  let reset: (() => void) | undefined;
  // Only the two local filter state slots are seeded; all other React hooks are real.
  const seededReact = { ...React, useState: (initial: unknown) => {
    const actual = React.useState(initial);
    const slot = hook++;
    if (slot > 1) return actual;
    return [choices[slot], (value: string) => { choices[slot] = value; }];
  } };
  const observeElement = (type: unknown, props: Record<string, unknown>, key: unknown) => {
    if (props.children === "Rensa filter") reset = props.onClick as () => void;
    if (props["data-testid"] === "quote-status-filter") {
      const ref = props.ref as { current: unknown };
      ref.current = { focus: () => { focused++; } };
    }
    return runtime.jsx(type, props, key);
  };
  const { QuoteList } = compile("src/components/quotes/QuoteList.tsx", {
    react: seededReact, "react/jsx-runtime": { ...runtime, jsx: observeElement, jsxs: observeElement },
    "./status": status, "./StatusBadge": badge, "@/components/ui/Button": button,
  }) as { QuoteList: React.ComponentType<Props> };
  function render(rows: unknown[] = [row], loadError: string | null = null) {
    hook = 0;
    reset = undefined;
    return renderToStaticMarkup(React.createElement(AppRouterContext.Provider, {
      value: { refresh() { throw new Error("Local filter recovery must not request a read"); } },
    }, React.createElement(QuoteList, { rows, loadError, canStartQuoteFromCalculation: false })));
  }
  return { render, reset: () => { assert.ok(reset); reset(); }, hasReset: () => !!reset, focused: () => focused };
}

test("follow-up alone and combined lost filters recover to actual visible rows", () => {
  for (const [statusChoice, followUpChoice] of [["", "has"], ["", "overdue"], ["lost", "has"], ["lost", "overdue"]]) {
    const view = fixture(statusChoice, followUpChoice);
    const filtered = view.render();
    assert.match(filtered, /Inga offerter matchar de valda filtren/);
    assert.doesNotMatch(filtered, /Inga förlorade|valda statusfiltret/);
    if (statusChoice === "lost") {
      assert.ok(filtered.indexOf("Rensa filter") < filtered.indexOf("<table"));
      for (const heading of ["Kund", "Offert", "Förlustorsak", "Status"]) {
        assert.ok(filtered.includes('scope="col"'));
        assert.ok(filtered.includes(heading));
      }
    }
    view.reset();
    assert.equal(view.focused(), 1);
    const restored = view.render();
    assert.match(restored, /href="\/quotes\/synthetic"/);
    assert.match(restored, /Synthetic customer/);
    assert.match(restored, /Offert #Q-1/);
    assert.match(restored, /quote-filter-has-follow-up"[^>]*aria-pressed="false"/);
    assert.match(restored, /quote-filter-overdue-follow-up"[^>]*aria-pressed="false"/);
    assert.doesNotMatch(restored, /quote-list-lost-table|quote-list-empty|Rensa filter/);
  }
});

test("actual empty and failed reads never advertise a false empty filter reset", () => {
  const empty = fixture("", "");
  assert.match(empty.render([]), /Inga offerter ännu/);
  assert.equal(empty.hasReset(), false);
  const failed = fixture("lost", "has");
  const failure = failed.render([], "Synthetic read failure");
  assert.match(failure, /Synthetic read failure/);
  assert.doesNotMatch(failure, /quote-list-empty|Inga förlorade/);
  assert.equal(failed.hasReset(), false);
});
