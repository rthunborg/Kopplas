import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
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
const { default: SettingsPage, dynamic } = load("app/(app)/settings/page.tsx") as {
  default: import("react").ComponentType; dynamic: string;
};
const links = [
  ["/settings/company", "Företagsinställningar", "Företagsidentitet för offerter och PDF, samt standardvärden för momsvisning och momssats."],
  ["/settings/quote-terms", "Offertvillkor", "Återanvändbara offertvillkor med godkännandestatus (ägare/juridik)."],
  ["/settings/pricing", "Prissättning", "Spara timpriser för arbetsroller och enhetspriser för manuella artiklar."],
] as const;
// Actual static page with native Next Links, no domain mocks. Injected helper-only
// pending state proves label/name markup; native per-Link interaction is separate.
for (const state of [false, true]) test(`settings read links retain original names and destinations; pending=${state}`, () => {
  pending = state;
  try {
    const html = renderToStaticMarkup(createElement(SettingsPage));
    assert.equal(dynamic, "force-dynamic");
    assert.equal((html.match(/<a /g) ?? []).length, 3);
    for (const [href, title, description] of links) {
      const link = html.split("<a ").map(part => "<a " + part).find(part => part.includes(`href="${href}"`))?.split("</a>")[0];
      assert.ok(link);
      assert.ok(link.includes(`aria-label="${title} ${description}"`));
      assert.ok(link.includes(description));
      assert.match(link, /block min-h-control-lg rounded-control border border-border-subtle bg-card px-4 py-3 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/);
      assert.match(link, /class="shrink-0"/);
      assert.ok(link.includes('min-w-0 [overflow-wrap:anywhere]'));
      assert.ok(link.includes(`data-pending="${state}"`));
      assert.equal(link.includes(`Läser ${title.toLocaleLowerCase("sv-SE")}…`), state);
      assert.match(link, /role="status" aria-live="polite" aria-atomic="true"/);
      assert.doesNotMatch(link, /aria-busy|aria-disabled|aria-current|tabindex="-1"/);
    }
  } finally { pending = false; }
});
