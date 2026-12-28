import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");

// Execute the actual presentational component. CSS-module names are substituted
// only for the SSR markup assertion; no real browser/Next-navigation claim.
const source = readFileSync(new URL("../../../src/components/ui/NavigationPendingHint.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
} });
const componentModule: { exports: Record<string, unknown> } = { exports: {} };
const importSource = (name: string) => name.endsWith(".module.css") ? { slot: "slot", pending: "pending" } : require(name);
new Function("require", "module", "exports", outputText)(importSource, componentModule, componentModule.exports);
const { PendingHint } = componentModule.exports as {
  PendingHint: import("react").ComponentType<{pending: boolean; label: string}>;
};

test("pending navigation has one polite, localized status and no blocking control", () => {
  const html = renderToStaticMarkup(createElement(PendingHint, { pending: true, label: "Läser jobb…" }));
  assert.match(html, /data-pending="true"/);
  assert.match(html, /class="slot pending" aria-hidden="true"/);
  assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(html, /Läser jobb…/);
  assert.doesNotMatch(html, /disabled|aria-busy|tabindex|role="dialog"/i);
});
test("settled state retains fixed slot and empty live region without announcing completion as loading", () => {
  const html = renderToStaticMarkup(createElement(PendingHint, { pending: false, label: "Läser jobb…" }));
  assert.match(html, /data-pending="false"/);
  assert.match(html, /class="slot " aria-hidden="true"/);
  assert.match(html, /role="status" aria-live="polite" aria-atomic="true" class="sr-only"><\/span>/);
  assert.doesNotMatch(html, /Läser jobb…|disabled|aria-busy/i);
});
