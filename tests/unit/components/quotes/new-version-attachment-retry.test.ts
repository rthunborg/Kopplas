/** Actual JSX and native ref registration with modeled checkbox/reset behavior; no action or browser. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { CreateNewVersionButtonProps } from "@/components/quotes/CreateNewVersionButton";
import type { NewVersionActionState } from "@/features/quotes/new-version-action-state";

type Node = { type: unknown; key?: string | null; props: Record<string, unknown> };
type Checkbox = { node: Node; checked: boolean };
type FormRef = (node: unknown) => unknown;
const require = createRequire(import.meta.url);
const options = { timeout: 5000, concurrency: false };
const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";
const V1 = "33333333-3333-4333-8333-333333333333";
const V2 = "44444444-4444-4444-8444-444444444444";
const A = "55555555-5555-4555-8555-555555555555";
const B = "66666666-6666-4666-8666-666666666666";
const attachments = [{ fileId: A, displayName: "Synthetic A.pdf" }, { fileId: B, displayName: null }];
const fixture = (patch: Partial<CreateNewVersionButtonProps> = {}): CreateNewVersionButtonProps => ({
  quoteId: Q1, quoteVersionId: V1, predecessorAttachments: attachments,
  omittedPredecessorAttachmentCount: 1, ...patch,
});

function compile(file: string, imports: Record<string, unknown>) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, {
    module: compiled, exports: compiled.exports,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "closed actual-component import boundary");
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

function harness(initial = fixture()) {
  const native = new Map<string, Checkbox>();
  let current: Checkbox[] = [];
  let props = initial;
  let tree: unknown;
  let pending = false;
  let calls = 0;
  let added = 0;
  let removed = 0;
  let currentRef: FormRef | undefined;
  let refCleanup: (() => void) | undefined;
  const nativeListeners = new Set<(event: { preventDefault: () => void }) => void>();
  const nativeForm = {
    addEventListener(name: string, listener: (event: { preventDefault: () => void }) => void) {
      assert.equal(name, "reset");
      assert.equal(nativeListeners.has(listener), false);
      nativeListeners.add(listener);
      added++;
    },
    removeEventListener(name: string, listener: (event: { preventDefault: () => void }) => void) {
      assert.equal(name, "reset");
      assert.equal(nativeListeners.delete(listener), true, "cleanup removes the exact form/listener pair");
      removed++;
    },
  };
  function detachRef() {
    if (refCleanup) refCleanup();
    else currentRef?.(null);
    refCleanup = undefined;
    currentRef = undefined;
  }
  const action = () => { calls++; throw Error("No version creation allowed"); };
  const stateModule = compile("src/features/quotes/new-version-action-state.ts", {});
  let state = stateModule.NEW_VERSION_ACTION_INITIAL as NewVersionActionState;
  const component = compile("src/components/quotes/CreateNewVersionButton.tsx", {
    react: {
      useActionState(received: unknown, seed: unknown) {
        assert.equal(received, action);
        assert.equal(seed, stateModule.NEW_VERSION_ACTION_INITIAL);
        return [state, action, pending];
      },
      // Navigation behavior is unchanged and outside this reset/selection test.
      useEffect() {},
    },
    "next/navigation": { useRouter: () => ({ push: () => { throw Error("No navigation allowed"); } }) },
    "@/features/quotes/actions": { createNewQuoteVersionAction: action },
    "@/features/quotes/new-version-action-state": stateModule,
  }).CreateNewVersionButton as (received: CreateNewVersionButtonProps) => unknown;

  return {
    action,
    render(next = props) {
      props = next;
      tree = component(props);
      const formRef = one(tree, node => node.type === "form").props.ref as FormRef | undefined;
      if (formRef !== currentRef) {
        detachRef();
        currentRef = formRef;
        const cleanup = currentRef?.(nativeForm);
        assert.ok(cleanup === undefined || typeof cleanup === "function");
        refCleanup = typeof cleanup === "function" ? cleanup as () => void : undefined;
      }
      const fieldset = nodes(tree).find(node => node.type === "fieldset");
      const visited = new Set<string>();
      current = nodes(fieldset).filter(node => node.type === "input" && node.props.type === "checkbox").map(node => {
        // Model native uncontrolled state only while its actual keyed fieldset and label survive.
        const identity = JSON.stringify([fieldset?.key ?? null, node.props.value]);
        visited.add(identity);
        let value = native.get(identity);
        if (!value) { value = { node, checked: node.props.defaultChecked === true }; native.set(identity, value); }
        value.node = node;
        return value;
      });
      for (const identity of native.keys()) if (!visited.has(identity)) native.delete(identity);
      assert.equal(calls, 0);
      return tree;
    },
    choose(ids: readonly string[]) {
      for (const checkbox of current) {
        assert.notEqual(checkbox.node.props.disabled, true, "pending choices are not user-editable");
        checkbox.checked = ids.includes(String(checkbox.node.props.value));
      }
    },
    payload() {
      const hidden = Object.fromEntries(nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")
        .map(node => [node.props.name, node.props.value]));
      const ids = current.filter(value => value.checked && value.node.props.disabled !== true)
        .map(value => value.node.props.value);
      // Mirrors FormData.getAll; the explicit marker distinguishes [] from legacy omitted selection.
      return { ...hidden, attachment_file_ids: ids };
    },
    nativeReset() {
      let prevented = false;
      // React suppresses delegated JSX events during commit. Only native registration can run.
      const event = { preventDefault() { prevented = true; } };
      for (const listener of nativeListeners) listener(event);
      if (!prevented) for (const value of current) value.checked = value.node.props.defaultChecked === true;
      return prevented;
    },
    setPending(value: boolean) { pending = value; },
    fail() { state = { status: "error", code: "VALIDATION_FAILED", formError: "SYNTHETIC_HANDLED_ERROR", targetId: null }; pending = false; },
    checkboxes: () => current,
    listenerCounts: () => ({ active: nativeListeners.size, added, removed }),
    dispose() { detachRef(); assert.equal(nativeListeners.size, 0); },
    attachAgain() {
      assert.equal(currentRef, undefined);
      const ref = one(tree, node => node.type === "form").props.ref as FormRef | undefined;
      currentRef = ref;
      const cleanup = currentRef?.(nativeForm);
      refCleanup = typeof cleanup === "function" ? cleanup as () => void : undefined;
    },
  };
}

test("partial and copy-none exclusions survive fulfilled handled errors and preserve exactly the retry payload", options, () => {
  for (const selection of [[A], []]) {
    for (const resetBeforeResult of [true, false]) {
      const h = harness();
      h.render();
      h.choose(selection);
      const submitted = h.payload();
      assert.deepEqual(submitted, {
        quote_id: Q1, quote_version_id: V1, attachment_selection_present: "1", attachment_file_ids: selection,
      });
      h.setPending(true);
      h.render();
      if (resetBeforeResult) assert.equal(h.nativeReset(), true);
      h.fail();
      const tree = h.render();
      if (!resetBeforeResult) assert.equal(h.nativeReset(), true);

      assert.deepEqual(h.payload(), submitted, "native reset must not reselect excluded attachments");
      assert.equal(text(one(tree, node => node.props["data-testid"] === "create-new-version-error")), "SYNTHETIC_HANDLED_ERROR");
      assert.equal(one(tree, node => node.props["data-testid"] === "create-new-version").props.disabled, false);
      assert.equal(one(tree, node => node.type === "form").props.action, h.action);
    }
  }
});

test("pending locks only editable attachment choices while preserving defaults, IDs and explicit selection marker", options, () => {
  const h = harness();
  h.render();
  h.choose([B]);
  h.setPending(true);
  const tree = h.render();
  for (const value of h.checkboxes()) {
    assert.equal(value.node.props.disabled, true);
    assert.equal(value.node.props.defaultChecked, true, "static/progressive checked default is unchanged");
    assert.equal(value.node.props.checked, undefined, "checkboxes remain native uncontrolled inputs");
    assert.equal(value.node.props.name, "attachment_file_ids");
  }
  assert.throws(() => h.choose([A]), /pending choices/);
  const hidden = nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden");
  assert.deepEqual(hidden.map(node => node.props.name), ["quote_id", "quote_version_id", "attachment_selection_present"]);
  for (const input of hidden) assert.notEqual(input.props.disabled, true);
  const submit = one(tree, node => node.props["data-testid"] === "create-new-version");
  assert.equal(submit.props.disabled, true);
  assert.equal(text(submit), "Skapar…");
  assert.equal(one(tree, node => node.type === "form").props.noValidate, true);
});

test("predecessor or quote change resets only native attachment choices without bypassing the outer pending lock", options, () => {
  const h = harness();
  h.render();
  h.choose([]);
  h.setPending(true);
  let tree = h.render(fixture({ quoteVersionId: V2 }));
  assert.ok(h.checkboxes().every(value => value.checked));
  assert.equal(one(tree, node => node.props["data-testid"] === "create-new-version").props.disabled, true);
  h.setPending(false);
  h.render();
  h.choose([A]);
  tree = h.render(fixture({ quoteId: Q2, quoteVersionId: V2 }));
  assert.ok(h.checkboxes().every(value => value.checked));
  assert.deepEqual(h.payload(), { quote_id: Q2, quote_version_id: V2, attachment_selection_present: "1", attachment_file_ids: [A, B] });
  tree = h.render(fixture());
  assert.ok(h.checkboxes().every(value => value.checked), "a later predecessor A is a new selection lifetime");
  assert.equal(one(tree, node => node.type === "form").props.action, h.action);
});

test("same-predecessor rerenders retain choices, remove ineligible rows and preserve no-choice and omission markup", options, () => {
  const h = harness();
  h.render();
  h.choose([B]);
  h.render(fixture());
  assert.deepEqual(h.payload().attachment_file_ids, [B]);
  let tree = h.render(fixture({ predecessorAttachments: [attachments[0]] }));
  assert.deepEqual(h.payload().attachment_file_ids, [], "removed eligibility can never remain in the payload");
  assert.equal(text(one(tree, node => node.props["data-testid"] === "create-new-version-attachments-omitted")),
    "En eller flera tidigare bilagor är inte längre tillgängliga och följer inte med i den nya versionen.");
  tree = h.render(fixture({ predecessorAttachments: [], omittedPredecessorAttachmentCount: 0 }));
  assert.equal(nodes(tree).filter(node => node.type === "fieldset").length, 0);
  assert.deepEqual(h.payload(), { quote_id: Q1, quote_version_id: V1, attachment_file_ids: [] });
});

test("the stable callback ref owns one native reset listener, cleans it on detach and reinstalls it safely", options, () => {
  const h = harness();
  let tree = h.render();
  const firstRef = one(tree, node => node.type === "form").props.ref;
  assert.equal(typeof firstRef, "function");
  assert.equal(one(tree, node => node.type === "form").props.onReset, undefined);
  assert.deepEqual(h.listenerCounts(), { active: 1, added: 1, removed: 0 });
  h.choose([]);
  tree = h.render();
  assert.equal(one(tree, node => node.type === "form").props.ref, firstRef);
  assert.equal(h.nativeReset(), true);
  assert.deepEqual(h.payload().attachment_file_ids, []);
  h.setPending(true);
  tree = h.render(fixture({ quoteVersionId: V2 }));
  assert.equal(one(tree, node => node.type === "form").props.ref, firstRef);
  assert.deepEqual(h.listenerCounts(), { active: 1, added: 1, removed: 0 });

  // Model React19 ref cleanup/re-attachment, including Strict Mode's extra cycle.
  h.dispose();
  assert.deepEqual(h.listenerCounts(), { active: 0, added: 1, removed: 1 });
  assert.equal(h.nativeReset(), false, "detached form no longer intercepts reset");
  h.attachAgain();
  assert.deepEqual(h.listenerCounts(), { active: 1, added: 2, removed: 1 });
  assert.equal(h.nativeReset(), true);
  h.dispose();
  assert.deepEqual(h.listenerCounts(), { active: 0, added: 2, removed: 2 });
});
