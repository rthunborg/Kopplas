import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import type { ComponentType } from "react";
import type { OnboardingActionState } from "../../../src/features/onboarding/action-state";
import type { OnboardingChecklistItem } from "../../../src/features/onboarding/checklist-state";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../src/", import.meta.url);
const source = (file: string): string => readFileSync(new URL(file, root), "utf8");
function evaluate(file: string, imports: ReadonlyMap<string, unknown>): Record<string, unknown> {
  const compiled = ts.transpileModule(source(file), {fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }});
  const exports: Record<string, unknown> = {};
  vm.runInNewContext(compiled.outputText, {exports, require: (name: string): unknown => {
    assert.ok(imports.has(name), `Unexpected operational import: ${name}`);
    return imports.get(name);
  }}, {timeout: 1000, contextCodeGeneration: {strings: false, wasm: false}});
  return exports;
}
const actionState = evaluate("features/onboarding/action-state.ts", new Map());
const initial = actionState.ONBOARDING_ACTION_INITIAL as OnboardingActionState;
let state: OnboardingActionState = initial;
let pending = false;
let hookCalls = 0;
let actionCalls = 0;
const action = (): never => { actionCalls++; throw new Error("Server action must not run in static feedback tests"); };
const imports = new Map<string, unknown>([
  ["react/jsx-runtime", require("react/jsx-runtime")],
  ["react", {...React, useActionState: (received: unknown, seed: unknown) => {
    assert.equal(received, action);
    assert.equal(seed, initial);
    hookCalls++;
    return [state, action, pending];
  }}],
  ["next/link", {__esModule:true, default: ({children, ...props}: import("react").AnchorHTMLAttributes<HTMLAnchorElement>) => React.createElement("a", props, children)}],
  ["@/features/onboarding/actions", {setOnboardingChecklistDismissed: action}],
  ["@/features/onboarding/action-state", actionState],
]);
const Checklist = evaluate("components/onboarding/OnboardingChecklist.tsx", imports).OnboardingChecklist as ComponentType<{
  items: readonly OnboardingChecklistItem[]; termsApprovalWarning: boolean;
}>;
const Reminder = evaluate("components/onboarding/OnboardingReminder.tsx", imports).OnboardingReminder as ComponentType;
const items: readonly OnboardingChecklistItem[] = [
  {id:"company", label:"Företagsinställningar", href:"/settings/company", complete:true},
  {id:"vat", label:"Moms & visning", href:"/settings/company", complete:false},
  {id:"terms", label:"Offertvillkor", href:"/settings/quote-terms", complete:true},
  {id:"pricing", label:"Arbetsroller & priser", href:"/settings/pricing", complete:false},
  {id:"users", label:"Bjud in användare", href:"/admin/users", complete:true},
];
function render(kind: "checklist" | "reminder", nextState: OnboardingActionState = initial, isPending = false, warning = false): string {
  state = nextState; pending = isPending;
  const before = hookCalls;
  try {
    const html = renderToStaticMarkup(kind === "checklist"
      ? React.createElement(Checklist, {items, termsApprovalWarning:warning})
      : React.createElement(Reminder));
    assert.equal(hookCalls, before + 1, "Actual component consumes controlled action state");
    assert.equal(actionCalls, 0, "Rendering never calls the intercepted server action");
    return html;
  } finally { state = initial; pending = false; }
}
function stepLinks(html: string): string[] {
  return html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
}
function usableSteps(html: string): void {
  const links = stepLinks(html);
  assert.equal(links.length, 5);
  links.forEach((link, index) => {
    assert.ok(link.includes(`href="${items[index].href}"`));
    assert.doesNotMatch(link, /aria-disabled="true"|tabindex="-1"|\sdisabled(?:=|\s|>)/);
  });
}
function submitButton(html: string): string {
  const buttons = html.match(/<button\b[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g) ?? [];
  assert.equal(buttons.length, 1);
  return buttons[0];
}

test("12.3 feedback: actual checklist preserves five ordered labels, completion states and destinations", () => {
  const html = render("checklist");
  const rows = html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? [];
  assert.equal(rows.length, 5);
  rows.forEach((row, index) => {
    const label = items[index].label.replaceAll("&", "&amp;");
    assert.ok(row.includes(label));
    assert.ok(row.includes(items[index].complete ? "✓" : "○"));
    assert.ok(row.includes(items[index].complete ? "Granska" : "Öppna"));
  });
  assert.match(html, /3 av 5 steg klara/);
  usableSteps(html);
});

test("12.3 feedback: terms approval warning remains separate and conditional", () => {
  const absent = render("checklist");
  const present = render("checklist", initial, false, true);
  assert.doesNotMatch(absent, /role="status"/);
  assert.match(present, /<p\b[^>]*role="status"[^>]*>[^<]*juridiskt godkännande[^<]*<\/p>/);
  usableSteps(present);
});

for (const kind of ["checklist", "reminder"] as const) {
  test(`12.3 feedback: ${kind} retains fixed dismissal input and idle submit control`, () => {
    const html = render(kind);
    assert.match(html, new RegExp(`<input[^>]*type="hidden"[^>]*name="dismiss"[^>]*value="${kind === "checklist" ? "true" : "false"}"`));
    assert.doesNotMatch(submitButton(html), /\sdisabled(?:=|\s|>)/);
    assert.doesNotMatch(html, /role="alert"/);
    if (kind === "checklist") usableSteps(html);
  });

  test(`12.3 feedback: ${kind} presents the current settled error and enables retry`, () => {
    const html = render(kind, {status:"error", message:"SYNTHETIC_CURRENT_FAILURE"});
    assert.match(html, /<p\b[^>]*role="alert"[^>]*>SYNTHETIC_CURRENT_FAILURE<\/p>/);
    assert.doesNotMatch(submitButton(html), /\sdisabled(?:=|\s|>)/);
    if (kind === "checklist") usableSteps(html);
  });

  test(`12.3 feedback: ${kind} presents genuine settled success without an error`, () => {
    const html = render(kind, {status:"success", message:"SYNTHETIC_CONFIRMED_SUCCESS"});
    assert.match(html, /<p\b[^>]*role="status"[^>]*>SYNTHETIC_CONFIRMED_SUCCESS<\/p>/);
    assert.doesNotMatch(html, /role="alert"/);
    assert.doesNotMatch(submitButton(html), /\sdisabled(?:=|\s|>)/);
  });

  // Expected RED on cfd257c7: pending is true but old error remains and no current pending cue exists.
  test(`12.3 feedback: ${kind} retry clears previous error and exposes accessible current pending feedback`, () => {
    const previousError: OnboardingActionState = {status:"error", message:"SYNTHETIC_PREVIOUS_FAILURE"};
    assert.match(render(kind, previousError), /SYNTHETIC_PREVIOUS_FAILURE/);
    const html = render(kind, previousError, true);
    assert.match(submitButton(html), /\sdisabled(?:=|\s|>)/);
    if (kind === "checklist") usableSteps(html);
    assert.doesNotMatch(html, /SYNTHETIC_PREVIOUS_FAILURE|role="alert"/, "Prior failure must not be presented as the current pending result");
    const statuses = html.match(/<([a-z][a-z0-9]*)\b[^>]*(?:role="status"|aria-live="polite")[^>]*>[\s\S]*?<\/\1>/g) ?? [];
    assert.ok(statuses.some(status => status.replace(/<[^>]*>/g, "").trim().length > 0), "Pending needs a current accessible cue, not just disabled submit");
    assert.doesNotMatch(html, /SYNTHETIC_CONFIRMED_SUCCESS/);
  });
}
