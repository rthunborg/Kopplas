/** Actual editor, modeled hooks/native values and native reset registration; no actions or browser. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { DraftEditValues } from "@/components/quotes/DraftQuoteEditor";
import type { QuoteActionState } from "@/features/quotes/action-state";

type Node = { type: unknown; props: Record<string, unknown> };
type FormRef = (form: unknown) => unknown;
const require = createRequire(import.meta.url);
const options = { timeout: 5000, concurrency: false };
const Q = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";
const names = ["intro_text", "customer_notes", "valid_until", "display_mode"] as const;
const fixture: DraftEditValues = {
  quoteId: Q, quoteVersionId: V, introText: "Synthetic intro", customerNotes: "Synthetic notes",
  validUntil: "2027-01-02T00:00:00.000Z", displayMode: "detailed",
};

function compile(file: string, imports: Record<string, unknown>) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, {
    module: compiled, exports: compiled.exports,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "no unlisted runtime dependency");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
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
const field = (tree: unknown, name: string) => one(tree, node => node.props.name === name);
const present = (tree: unknown, id: string) => nodes(tree).some(node => node.props["data-testid"] === id);
const form = (tree: unknown) => one(tree, node => node.type === "form");
const save = (tree: unknown) => one(tree, node => node.props["data-testid"] === "draft-save");

function harness() {
  const cells: unknown[] = [];
  const nativeValues = new Map<string, string>();
  const initialDefaults = new Map<string, string>();
  const listeners = new Set<(event: { preventDefault: () => void }) => void>();
  let cursor = 0;
  let pending = false;
  let tree: unknown;
  let ref: FormRef | undefined;
  let cleanup: (() => void) | undefined;
  let actionCalls = 0;
  const action = () => { actionCalls++; throw Error("No save action may execute"); };
  const states = compile("src/features/quotes/action-state.ts", {});
  let state = states.QUOTE_ACTION_INITIAL as QuoteActionState;
  const nativeForm = {
    addEventListener(name: string, listener: (event: { preventDefault: () => void }) => void) {
      assert.equal(name, "reset");
      assert.equal(listeners.has(listener), false);
      listeners.add(listener);
    },
    removeEventListener(name: string, listener: (event: { preventDefault: () => void }) => void) {
      assert.equal(name, "reset");
      assert.equal(listeners.delete(listener), true);
    },
  };
  function detach() {
    if (cleanup) cleanup(); else ref?.(null);
    cleanup = undefined;
    ref = undefined;
  }
  const component = compile("src/components/quotes/DraftQuoteEditor.tsx", {
    react: {
      useActionState(received: unknown, seed: unknown) {
        cursor++;
        assert.equal(received, action);
        assert.equal(seed, states.QUOTE_ACTION_INITIAL);
        return [state, action, pending];
      },
      useState(initial: unknown) {
        const slot = cursor++;
        if (!(slot in cells)) cells[slot] = initial;
        return [cells[slot], (value: unknown) => { cells[slot] = value; }];
      },
    },
    "@/features/quotes/actions": { updateDraftQuoteVersionAction: action },
    "@/features/quotes/action-state": states,
  }).DraftQuoteEditor as (props: { values: DraftEditValues }) => unknown;

  return {
    action,
    render() {
      cursor = 0;
      tree = component({ values: fixture });
      const next = form(tree).props.ref as FormRef | undefined;
      if (next !== ref) {
        detach();
        ref = next;
        const returned = ref?.(nativeForm);
        cleanup = typeof returned === "function" ? returned as () => void : undefined;
      }
      for (const name of names) {
        if (!nativeValues.has(name)) nativeValues.set(name, String(field(tree, name).props.defaultValue));
        if (!initialDefaults.has(name)) initialDefaults.set(name, String(field(tree, name).props.defaultValue));
      }
      assert.equal(actionCalls, 0);
      return tree;
    },
    edit(name: typeof names[number], value: string) {
      assert.notEqual(field(tree, name).props.disabled, true);
      nativeValues.set(name, value);
      // Real change bubbles from each editable control to the actual form handler.
      (form(tree).props.onChange as (() => void) | undefined)?.();
    },
    payload() {
      const hidden = Object.fromEntries(nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")
        .map(node => [node.props.name, node.props.value]));
      return { ...hidden, ...Object.fromEntries(nativeValues) };
    },
    nativeReset() {
      let prevented = false;
      const event = { preventDefault() { prevented = true; } };
      for (const listener of listeners) listener(event);
      // In particular React's unchanged uncontrolled-select defaults can retain initial selection.
      if (!prevented) for (const [name, value] of initialDefaults) nativeValues.set(name, value);
      return prevented;
    },
    setPending(value: boolean) { pending = value; },
    succeed() { state = { status: "success", code: null, formError: null, values: {}, targetId: V }; pending = false; },
    fail() {
      state = { status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_SAVE_ERROR", values: Object.fromEntries(nativeValues), targetId: null };
      pending = false;
    },
    dispose() { detach(); assert.equal(listeners.size, 0); },
    listenerCount: () => listeners.size,
  };
}

test("each new field edit retires a confirmed save notice until a fresh confirmed result", options, () => {
  const edits = { intro_text: "Changed intro", customer_notes: "Changed notes", valid_until: "2027-01-03", display_mode: "summary" };
  for (const name of names) {
    const h = harness();
    try {
      h.render();
      h.succeed();
      let tree = h.render();
      assert.equal(present(tree, "draft-saved"), true);
      h.edit(name, edits[name]);
      tree = h.render();
      assert.equal(present(tree, "draft-saved"), false);
      assert.equal(present(h.render(), "draft-saved"), false, "ordinary rerenders are not a new confirmation");
      h.setPending(true);
      assert.equal(present(h.render(), "draft-saved"), false);
      h.succeed();
      tree = h.render();
      assert.equal(present(tree, "draft-saved"), true, "new action result restores confirmed feedback");
    } finally { h.dispose(); }
  }
});

test("pending locks all four fields and suppresses stale success, error and retry while preserving progress", options, () => {
  for (const previous of ["success", "error"]) {
    const h = harness();
    try {
      h.render();
      if (previous === "success") h.succeed(); else h.fail();
      h.render();
      const before = h.payload();
      h.setPending(true);
      const tree = h.render();
      for (const name of names) assert.equal(field(tree, name).props.disabled, true);
      assert.equal(present(tree, "draft-saved"), false);
      assert.equal(present(tree, "draft-error"), false);
      assert.doesNotMatch(text(tree), /SYNTHETIC_SAVE_ERROR|Försök igen\./);
      assert.equal(save(tree).props.disabled, true);
      assert.equal(text(save(tree)), "Sparar…");
      assert.deepEqual(h.payload(), before);
      assert.throws(() => h.edit("display_mode", "summary"));
    } finally { h.dispose(); }
  }
});

test("native commit reset cannot erase explicit values after a handled failure; fields and retry restore", options, () => {
  const h = harness();
  try {
    h.render();
    h.edit("intro_text", "Submitted intro");
    h.edit("customer_notes", "Submitted notes");
    h.edit("valid_until", "2027-01-05");
    h.edit("display_mode", "text_only");
    const submitted = h.payload();
    h.setPending(true);
    h.render();
    assert.equal(h.nativeReset(), true, "only the native ref listener intercepts commit resets");
    h.fail();
    const tree = h.render();
    assert.deepEqual(h.payload(), submitted);
    for (const name of names) assert.notEqual(field(tree, name).props.disabled, true);
    assert.equal(text(one(tree, node => node.props["data-testid"] === "draft-error")), "SYNTHETIC_SAVE_ERROR");
    assert.match(text(tree), /Försök igen\./);
    assert.equal(save(tree).props.disabled, false);
    h.edit("display_mode", "summary");
    h.render();
    assert.equal(h.payload().display_mode, "summary");
  } finally { h.dispose(); }
});

test("native action fields, initial uncontrolled defaults, persistent warning and local ref cleanup are preserved", options, () => {
  const h = harness();
  const tree = h.render();
  const firstRef = form(tree).props.ref;
  assert.equal(form(tree).props.action, h.action);
  assert.equal(form(tree).props.noValidate, true);
  assert.equal(form(tree).props["data-testid"], "draft-quote-editor");
  assert.deepEqual(h.payload(), {
    quote_id: Q, quote_version_id: V, intro_text: fixture.introText, customer_notes: fixture.customerNotes,
    valid_until: "2027-01-02", display_mode: "detailed",
  });
  for (const name of names) assert.equal(field(tree, name).props.value, undefined);
  assert.equal(nodes(tree).filter(node => node.type === "option").length, 3);
  assert.equal(one(tree, node => node.props["data-testid"] === "draft-immutable-warning").props.role, "note");
  for (const input of nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")) {
    assert.notEqual(input.props.disabled, true);
  }
  assert.equal(h.listenerCount(), 1);
  assert.equal(form(h.render()).props.ref, firstRef);
  assert.equal(h.listenerCount(), 1);
  h.dispose();
  assert.equal(h.nativeReset(), false, "detached form no longer intercepts reset");
});
