/** Actual component with controlled hook state; no action, browser or network execution. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { LostActionState } from "@/features/quotes/lost-action-state";

type Node = { type: unknown; props: Record<string, unknown> };
type Props = { quoteId: string; quoteVersionId: string; followUpId?: string };
const require = createRequire(import.meta.url);
const options = { timeout: 5000, concurrency: false };
const Q = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const F = "33333333-3333-4333-8333-333333333333";
const NOTE = "Synthetic reason preserved across a failed attempt";

function compile(file: string, imports: Record<string, unknown>) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  runInNewContext(code, {
    module: compiled,
    exports: compiled.exports,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "no unlisted runtime dependency");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
}

function harness(followUpId?: string) {
  const cells: unknown[] = [];
  let cursor = 0;
  let pending = false;
  let calls = 0;
  const action = () => { calls++; throw Error("The terminal action must never execute"); };
  const stateModule = compile("src/features/quotes/lost-action-state.ts", {});
  const followUpModule = compile("src/features/quotes/lost-follow-up-retry.ts", {});
  let state = stateModule.LOST_ACTION_INITIAL as LostActionState;
  // Keep the real Dialog element/props observable, without executing its DOM effects.
  const dialog = () => null;
  const hooks = {
    useState(initial: unknown) {
      const slot = cursor++;
      if (!(slot in cells)) cells[slot] = initial;
      return [cells[slot], (value: unknown) => { cells[slot] = value; }];
    },
    useActionState(received: unknown, initial: unknown) {
      cursor++;
      assert.equal(received, action);
      assert.equal(initial, stateModule.LOST_ACTION_INITIAL);
      return [state, action, pending];
    },
  };
  const component = compile("src/components/quotes/MarkLostButton.tsx", {
    react: hooks,
    "@/components/crm/Dialog": { Dialog: dialog },
    "@/features/quotes/actions": { markQuoteVersionLostAction: action },
    "@/features/quotes/lost-action-state": stateModule,
    "@/features/quotes/lost-follow-up-retry": followUpModule,
  }).MarkLostButton as (props: Props) => unknown;
  return {
    action,
    dialog,
    render() {
      cursor = 0;
      const tree = component({ quoteId: Q, quoteVersionId: V, followUpId });
      assert.equal(calls, 0);
      return tree;
    },
    setPending(value: boolean) { pending = value; },
    setError(completed = false) {
      state = { status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_ACTION_FAILURE", targetId: null, followUpCompleted: completed };
    },
  };
}

function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object" || !("props" in tree)) return [];
  const node = tree as Node;
  return [node, ...nodes(node.props.children)];
}
function one(tree: unknown, predicate: (node: Node) => boolean): Node {
  const found = nodes(tree).filter(predicate);
  assert.equal(found.length, 1);
  return found[0];
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" && "props" in tree ? text((tree as Node).props.children) : "";
}
const byTestId = (tree: unknown, id: string) => one(tree, node => node.props["data-testid"] === id);
const radio = (tree: unknown, outcome: string) => one(tree, node => node.type === "input" && node.props.type === "radio" && node.props.value === outcome);
const form = (tree: unknown) => byTestId(tree, "mark-lost-form");
const confirm = (tree: unknown) => byTestId(tree, "mark-lost-confirm");
function click(node: Node) { (node.props.onClick as () => void)(); }
function change(node: Node, value: string) {
  assert.notEqual(node.props.disabled, true, "only activate editable controls");
  (node.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } });
}
function hidden(tree: unknown) {
  return Object.fromEntries(nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")
    .map(node => [node.props.name, node.props.value]));
}
function populate(h: ReturnType<typeof harness>) {
  let tree = h.render();
  click(byTestId(tree, "mark-lost-open"));
  tree = h.render();
  change(radio(tree, "forlorad"), "forlorad");
  change(byTestId(tree, "mark-lost-category"), "annat");
  change(byTestId(tree, "mark-lost-note"), NOTE);
  return h.render();
}
function assertValues(tree: unknown) {
  assert.equal(radio(tree, "forlorad").props.checked, true);
  assert.equal(radio(tree, "avbojd").props.checked, false);
  assert.equal(byTestId(tree, "mark-lost-category").props.value, "annat");
  assert.equal(byTestId(tree, "mark-lost-note").props.value, NOTE);
}

test("pending locks only editable reason controls and preserves the existing form and progress", options, () => {
  const h = harness(F);
  let tree = populate(h);
  assert.equal(confirm(tree).props.disabled, false);
  const before = hidden(tree);
  assert.deepEqual(before, { quote_id: Q, quote_version_id: V, follow_up_id: F });
  (form(tree).props.onSubmit as () => void)();

  h.setPending(true);
  tree = h.render();
  assertValues(tree);
  for (const control of [radio(tree, "forlorad"), radio(tree, "avbojd"), byTestId(tree, "mark-lost-category"), byTestId(tree, "mark-lost-note")]) {
    assert.equal(control.props.disabled, true);
  }
  assert.equal(confirm(tree).props.disabled, true);
  assert.equal(text(confirm(tree)), "Markerar…");
  assert.equal(one(tree, node => node.type === "button" && text(node) === "Avbryt").props.disabled, true);
  assert.equal(one(tree, node => node.type === h.dialog).props.busy, true);
  assert.equal(form(tree).props.action, h.action);
  assert.equal(form(tree).props.noValidate, true);
  assert.deepEqual(hidden(tree), before);
  for (const input of nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")) {
    assert.notEqual(input.props.disabled, true, "submitted identity fields remain unchanged");
  }
});

test("retrying hides the previous error and retry hint until the existing pending action settles", options, () => {
  const h = harness();
  let tree = populate(h);
  (form(tree).props.onSubmit as () => void)();
  h.setError();
  tree = h.render();
  assert.equal(text(byTestId(tree, "mark-lost-error")), "SYNTHETIC_ACTION_FAILURE");
  assert.match(text(tree), /Försök igen\./);

  (form(tree).props.onSubmit as () => void)();
  h.setPending(true);
  tree = h.render();
  assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "mark-lost-error").length, 0);
  assert.doesNotMatch(text(tree), /SYNTHETIC_ACTION_FAILURE|Försök igen\./);
  assertValues(tree);
  assert.equal(text(confirm(tree)), "Markerar…");

  h.setPending(false);
  tree = h.render();
  assert.equal(text(byTestId(tree, "mark-lost-error")), "SYNTHETIC_ACTION_FAILURE");
  assert.match(text(tree), /Försök igen\./);
  assertValues(tree);
});

test("failed attempt restores editability and retains the original validation and follow-up retry rules", options, () => {
  const h = harness(F);
  populate(h);
  h.setPending(true);
  h.render();
  h.setError(true);
  h.setPending(false);
  let tree = h.render();
  assertValues(tree);
  for (const control of [radio(tree, "forlorad"), radio(tree, "avbojd"), byTestId(tree, "mark-lost-category"), byTestId(tree, "mark-lost-note")]) {
    assert.notEqual(control.props.disabled, true);
  }
  assert.deepEqual(hidden(tree), { quote_id: Q, quote_version_id: V });
  change(radio(tree, "avbojd"), "avbojd");
  change(byTestId(tree, "mark-lost-note"), "   ");
  tree = h.render();
  assert.equal(radio(tree, "avbojd").props.checked, true);
  assert.equal(confirm(tree).props.disabled, true, "Annat still requires a trimmed nonempty note");
  assert.equal(byTestId(tree, "mark-lost-note").props.maxLength, 2000);
  assert.equal(byTestId(tree, "mark-lost-note").props["aria-required"], "true");
  change(byTestId(tree, "mark-lost-category"), "pris");
  tree = h.render();
  assert.equal(confirm(tree).props.disabled, false);
  assert.equal(byTestId(tree, "mark-lost-note").props["aria-required"], undefined);
});

test("closing still clears values and dismisses old feedback until a new explicit submit", options, () => {
  const h = harness();
  populate(h);
  h.setError();
  let tree = h.render();
  click(one(tree, node => node.type === "button" && text(node) === "Avbryt"));
  tree = h.render();
  assert.equal(one(tree, node => node.type === h.dialog).props.open, false);
  click(byTestId(tree, "mark-lost-open"));
  tree = h.render();
  assert.equal(radio(tree, "forlorad").props.checked, false);
  assert.equal(radio(tree, "avbojd").props.checked, false);
  assert.equal(byTestId(tree, "mark-lost-category").props.value, "");
  assert.equal(byTestId(tree, "mark-lost-note").props.value, "");
  assert.equal(confirm(tree).props.disabled, true);
  assert.doesNotMatch(text(tree), /SYNTHETIC_ACTION_FAILURE|Försök igen\./);
  tree = populate(h);
  (form(tree).props.onSubmit as () => void)();
  h.setPending(true);
  assert.doesNotMatch(text(h.render()), /SYNTHETIC_ACTION_FAILURE|Försök igen\./);
  h.setPending(false);
  tree = h.render();
  assert.equal(text(byTestId(tree, "mark-lost-error")), "SYNTHETIC_ACTION_FAILURE");
});
