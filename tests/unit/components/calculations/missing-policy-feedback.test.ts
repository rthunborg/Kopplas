import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import type { ReactNode } from "react";
import type { Node, VariableDeclaration } from "typescript";
import type { ReadinessReport } from "../../../../src/features/calculations/readiness";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const editorText = readFileSync(new URL("../../../../src/components/calculations/CalculationEditor.tsx", import.meta.url), "utf8");
const readinessText = readFileSync(new URL("../../../../src/components/calculations/ReadinessSummary.tsx", import.meta.url), "utf8");
const editor = ts.createSourceFile("CalculationEditor.tsx", editorText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const printer = ts.createPrinter();
function collect(root: Node, predicate: (node: Node) => boolean): Node[] {
  const found: Node[] = [];
  const visit = (node: Node) => {
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}
const print = (node: Node) => printer.printNode(ts.EmitHint.Unspecified, node, editor);
function evaluate(text: string, imports: Record<string, unknown>): Record<string, unknown> {
  const output = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const sandboxExports = { exports: {} };
  runInNewContext(output, {
    module: sandboxExports,
    exports: sandboxExports.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only inert view imports are permitted");
      return imports[name];
    },
  }, { timeout: 1000 });
  return sandboxExports.exports;
}
const jsx = require("react/jsx-runtime") as typeof import("react/jsx-runtime");
const readiness = evaluate(readinessText, { "react/jsx-runtime": jsx });
const failure = collect(editor, node => ts.isFunctionDeclaration(node) && node.name?.text === "TotalsFailure");
assert.equal(failure.length, 1);
const predicate = collect(editor, node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "missingTaxPolicy");
assert.ok(predicate.length <= 1);
// Baseline has no presentation flag: keep its actual default behavior so the
// missing-policy cases fail on old bytes, rather than fabricating a baseline fix.
const initializer = predicate.length ? (predicate[0] as VariableDeclaration).initializer : undefined;
const flag = initializer ? print(initializer) : "false";
const placements = collect(editor, node => ts.isJsxExpression(node) && !!node.expression && ts.isConditionalExpression(node.expression)
  && collect(node.expression.whenFalse, child => ts.isJsxSelfClosingElement(child) && child.tagName.getText(editor) === "TotalsFailure").length === 1);
assert.equal(placements.length, 2, "Both actual desktop and inline totals placements must be exercised");
const readinessPlacement = collect(editor, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(editor) === "ReadinessSummary");
assert.equal(readinessPlacement.length, 1);
type TotalResult = { ok: true; value: object; code?: string } | { ok: false; code: string };
type View = {
  totals(calcTotal: TotalResult, view: object | null): ReactNode;
  summary(calcTotal: TotalResult, report: ReadinessReport): ReactNode;
};
const wired = evaluate(`
  const ReadinessSummary = require("readiness-view").ReadinessSummary;
  ${print(failure[0])}
  function TotalsSummary() { return <p data-testid="synthetic-successful-total">Beräknad summa</p>; }
  function totals(calcTotal, view) {
    const missingTaxPolicy = ${flag};
    return <>${placements.map(print).join("\n")}</>;
  }
  function summary(calcTotal, readinessReport) {
    const missingTaxPolicy = ${flag};
    return ${print(readinessPlacement[0])};
  }
  module.exports = { totals, summary };
`, { "react/jsx-runtime": jsx, "readiness-view": readiness }) as unknown as View;

const missing: TotalResult = { ok: false, code: "TAX_POLICY_NO_MATCH" };
const report: ReadinessReport = {
  blockers: [
    { code: "INCOMPLETE_VAT_INPUT", severity: "blocker", message: "Momsuppgifterna är ofullständiga eller motsägelsefulla och måste rättas." },
    { code: "MISSING_TAX_RESOLVING_PROFILE", severity: "blocker", message: "Annan blockerande uppgift." },
  ],
  warnings: [{ code: "REQUIRED_FILES_DEFERRED", severity: "warning", message: "Manuell kontroll kvarstår." }],
  canCreateQuote: false,
};

test("missing dated policy has truthful guidance in both real totals placements", () => {
  const html = renderToStaticMarkup(wired.totals(missing, null));
  assert.equal((html.match(/Skatteregel saknas för offertdatumet/g) ?? []).length, 2);
  assert.equal((html.match(/role="alert"/g) ?? []).length, 2);
  assert.equal((html.match(/data-testid="totals-summary-error"/g) ?? []).length, 2);
  assert.match(html, /data-inline="false"/);
  assert.match(html, /data-inline="true"/);
  assert.doesNotMatch(html, /Kontrollera raderna|synthetic-successful-total/);
});

test("other total failures retain row guidance and never display a successful total", () => {
  for (const code of ["INVALID_QUANTITY", "ORE_OVERFLOW"]) {
    const html = renderToStaticMarkup(wired.totals({ ok: false, code }, null));
    assert.equal((html.match(/Kontrollera raderna och försök igen/g) ?? []).length, 2);
    assert.doesNotMatch(html, /Skatteregel saknas|synthetic-successful-total/);
  }
});

test("successful total does not acquire missing-policy feedback from a code lookalike", () => {
  const html = renderToStaticMarkup(wired.totals({ ok: true, value: {}, code: "TAX_POLICY_NO_MATCH" }, {}));
  assert.equal((html.match(/synthetic-successful-total/g) ?? []).length, 2);
  assert.doesNotMatch(html, /totals-summary-error|Skatteregel saknas/);
});

test("editor suppresses only incomplete-VAT correction under confirmed policy absence", () => {
  const snapshot = JSON.stringify(report);
  const html = renderToStaticMarkup(wired.summary(missing, report));
  assert.match(html, /Momsuppgifterna kan inte kontrolleras eftersom skatteregel saknas för offertdatumet/);
  assert.doesNotMatch(html, /måste rättas/);
  assert.match(html, /Annan blockerande uppgift/);
  assert.match(html, /Manuell kontroll kvarstår/);
  assert.match(html, /data-testid="readiness-blocker-INCOMPLETE_VAT_INPUT"/);
  assert.match(html, /data-testid="readiness-blocker-MISSING_TAX_RESOLVING_PROFILE"/);
  assert.match(html, /data-can-create-quote="false"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /role="status"/);
  assert.equal(JSON.stringify(report), snapshot);
});

test("unconfirmed policy absence preserves VAT guidance and the report unchanged", () => {
  for (const total of [{ ok: false, code: "INVALID_QUANTITY" }, { ok: true, value: {} }] as TotalResult[]) {
    const html = renderToStaticMarkup(wired.summary(total, report));
    assert.match(html, /Momsuppgifterna är ofullständiga eller motsägelsefulla och måste rättas/);
    assert.doesNotMatch(html, /skatteregel saknas/);
    assert.match(html, /data-can-create-quote="false"/);
  }
});

test("standalone readiness callers retain their default copy and ready rendering", () => {
  const Component = readiness.ReadinessSummary as (props: { report: ReadinessReport }) => ReactNode;
  const failed = renderToStaticMarkup(Component({ report }));
  assert.match(failed, /måste rättas/);
  const ready = renderToStaticMarkup(Component({ report: { blockers: [], warnings: [], canCreateQuote: true } }));
  assert.match(ready, /Inga anmärkningar/);
  assert.match(ready, /data-can-create-quote="true"/);
  assert.doesNotMatch(ready, /readiness-blockers|skatteregel saknas/);
});
