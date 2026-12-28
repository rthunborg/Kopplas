import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import test from "node:test";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const filename = fileURLToPath(new URL("../../../../src/components/jobs/JobEventsPanel.tsx", import.meta.url));
const code = ts.transpileModule(readFileSync(filename, "utf8"), {
  fileName: filename,
  compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022},
}).outputText;
const compiled = {exports: {} as Record<string, unknown>};
new Function("require", "module", "exports", code)((specifier: string) => {
  if (specifier === "next/navigation") return {useRouter: () => ({refresh: () => {throw new Error("Presentation rendering must not refresh");}})};
  if (specifier === "react" || specifier === "react/jsx-runtime") return require(specifier);
  throw new Error(`Unexpected dependency: ${specifier}`);
}, compiled, compiled.exports);
type Events = {readonly error: string | null; readonly rows: readonly {id: string; eventType: string; occurredAt: string}[]};
const Panel = compiled.exports.JobEventsPanel as React.ComponentType<{events: Events; compact?: boolean}>;
const render = (events: Events, compact = false) => renderToStaticMarkup(React.createElement(Panel, {events, compact}));

test("failed reads keep the alert and a focusable stable retry in both panel instances", () => {
  const events = {error: "Händelserna kunde inte hämtas. Försök igen.", rows: []};
  for (const compact of [false, true]) {
    const html = render(events, compact);
    assert.match(html, /role="alert">Händelserna kunde inte hämtas\. Försök igen\./);
    assert.match(html, /<button type="button" aria-disabled="false"[^>]*>Försök igen<\/button>/);
    assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
    assert.doesNotMatch(html, / disabled=""|Inga händelser\./);
  }
});

test("successful empty history is distinct from failure and offers no retry", () => {
  const html = render({error: null, rows: []});
  assert.match(html, /Inga händelser\./);
  assert.doesNotMatch(html, /Försök igen|role="alert"|role="status"/);
});

test("history keeps safe chronological rows, compact tail and unknown-event fallback", () => {
  const rows = ["created", "in_progress", "done", "unknown"].map((eventType, index) => ({
    id: `safe-${index}`, eventType, occurredAt: `2026-12-28T0${index}:00:00Z`,
  }));
  const events = {error: null, rows};
  const full = render(events);
  assert.equal((full.match(/<li /g) ?? []).length, 4);
  assert.match(full, /data-testid="job-event-safe-0"/);
  assert.match(full, /dateTime="2026-12-28T00:00:00Z"/i);
  assert.match(full, /Jobbet uppdaterades/);
  const compact = render(events, true);
  assert.equal((compact.match(/<li /g) ?? []).length, 3);
  assert.doesNotMatch(compact, />Skapad<|job-event-safe-/);
  assert.match(compact, />Pågår</);
  assert.deepEqual(events.rows, rows);
});
