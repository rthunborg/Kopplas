/** Actual component with keyed hook instances and synthetic action results; no actions or URLs used. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { QuotePdfPanelProps } from "@/components/quotes/QuotePdfPanel";

type Node = { type: unknown; key?: string | null; props: Record<string, unknown> };
type Frame = { cells: Handle[]; cursor: number; alive: boolean };
type Handle = { frame: Frame; kind: "generation" | "preview"; state: unknown; pending: boolean };
const require = createRequire(import.meta.url);
const options = { timeout: 5000, concurrency: false };
const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";
const V1 = "33333333-3333-4333-8333-333333333333";
const V2 = "44444444-4444-4444-8444-444444444444";
const A = "55555555-5555-4555-8555-555555555555";
const B = "66666666-6666-4666-8666-666666666666";
const LINK_A = "#synthetic-preview-A";
const LINK_B = "#synthetic-preview-B";
const expiry = "2026-01-01T00:01:00.000Z";
const fixture = (patch: Partial<QuotePdfPanelProps> = {}): QuotePdfPanelProps => ({
  quoteId: Q1, quoteVersionId: V1, allowGeneration: true,
  pdfStatus: "generated", pdfFileId: A, pdfGeneratedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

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
    module: compiled, exports: compiled.exports,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "closed component import boundary");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
}

function harness(initial = fixture()) {
  const frames = new Map<string, Frame>();
  let current: Frame | undefined;
  let visited = new Set<string>();
  let props = initial;
  let actionCalls = 0;
  const generationAction = () => { actionCalls++; throw Error("No PDF generation allowed"); };
  const previewAction = () => { actionCalls++; throw Error("No signing or file access allowed"); };
  const states = compile("src/features/quotes/pdf-action-state.ts", {});
  const hooks = {
    useActionState(action: unknown, seed: unknown) {
      assert.ok(current);
      assert.ok(action === generationAction || action === previewAction);
      const kind = action === generationAction ? "generation" : "preview";
      assert.equal(seed, kind === "generation" ? states.QUOTE_PDF_ACTION_INITIAL : states.QUOTE_PDF_PREVIEW_INITIAL);
      const frame = current;
      const slot = frame.cursor++;
      if (!(slot in frame.cells)) frame.cells[slot] = { frame, kind, state: seed, pending: false };
      const handle = frame.cells[slot];
      assert.equal(handle.kind, kind, "hook slot order remains stable within each instance");
      return [handle.state, action, handle.pending];
    },
  };
  const component = compile("src/components/quotes/QuotePdfPanel.tsx", {
    react: hooks,
    "@/features/quotes/actions": { generateQuotePdfAction: generationAction, previewQuotePdfAction: previewAction },
    "@/features/quotes/pdf-action-state": states,
  }).QuotePdfPanel as (received: QuotePdfPanelProps) => unknown;

  function resolve(node: unknown, position: string): unknown {
    if (Array.isArray(node)) return node.map((child, index) => resolve(child, position + "/" + index));
    if (!node || typeof node !== "object" || !("props" in node)) return node;
    const element = node as Node;
    if (typeof element.type === "function") {
      const identity = position + "/" + JSON.stringify(element.key ?? null) + "/" + element.type.name;
      let frame = frames.get(identity);
      if (!frame) {
        frame = { cells: [], cursor: 0, alive: true };
        frames.set(identity, frame);
      }
      visited.add(identity);
      frame.cursor = 0;
      current = frame;
      const output = (element.type as (received: Record<string, unknown>) => unknown)(element.props);
      current = undefined;
      return resolve(output, identity);
    }
    return { type: element.type, props: { ...element.props, children: resolve(element.props.children, position + "/children") } };
  }
  return {
    generationAction,
    previewAction,
    render(next = props) {
      props = next;
      visited = new Set();
      // The public panel instance remains fixed throughout all prop changes.
      const output = resolve({ type: component, props }, "root");
      for (const [identity, frame] of frames) {
        if (!visited.has(identity)) { frame.alive = false; frames.delete(identity); }
      }
      assert.equal(actionCalls, 0);
      return output;
    },
    handle(kind: Handle["kind"]) {
      const found = [...frames.values()].flatMap(frame => frame.cells).filter(handle => handle.kind === kind);
      assert.equal(found.length, 1);
      return found[0];
    },
    settle(handle: Handle, state: unknown) {
      // Model React's per-instance state delivery, not a file/signing response.
      if (handle.frame.alive) { handle.state = state; handle.pending = false; }
    },
    setPending(handle: Handle, value: boolean) { handle.pending = value; },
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
const byTestId = (tree: unknown, id: string) => one(tree, node => node.props["data-testid"] === id);
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" && "props" in tree ? text((tree as Node).props.children) : "";
}
function hidden(tree: unknown) {
  return Object.fromEntries(nodes(tree).filter(node => node.type === "input" && node.props.type === "hidden")
    .map(node => [node.props.name, node.props.value]));
}
function noPreviewResult(tree: unknown) {
  assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "quote-pdf-download").length, 0);
  assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "quote-pdf-preview-error").length, 0);
  assert.doesNotMatch(text(tree), /SYNTHETIC_OLD_ERROR/);
}
const success = (signedUrl: string) => ({ status: "success", code: null, formError: null, signedUrl, expiresAt: expiry });

test("invalidating a generated lifetime retires its preview even when the same file identity returns", options, () => {
  for (const status of ["not_generated", "generating", "failed"]) {
    const h = harness();
    h.render();
    const old = h.handle("preview");
    h.settle(old, success(LINK_A));
    assert.equal(byTestId(h.render(), "quote-pdf-download").props.href, LINK_A);

    noPreviewResult(h.render(fixture({ pdfStatus: status })));
    const returned = h.render(fixture());
    noPreviewResult(returned);
    assert.equal(byTestId(returned, "quote-pdf-preview").props.disabled, false);
    assert.deepEqual(hidden(returned), { file_id: A, quote_version_id: V1 });
    assert.notEqual(h.handle("preview"), old, "only the new generated lifetime may hold new preview state");
  }
});

test("direct file, version and quote changes cannot reuse an old preview link", options, () => {
  for (const next of [fixture({ pdfFileId: B }), fixture({ quoteVersionId: V2 }), fixture({ quoteId: Q2 })]) {
    const h = harness();
    h.render();
    h.settle(h.handle("preview"), success(LINK_A));
    assert.equal(byTestId(h.render(), "quote-pdf-download").props.href, LINK_A);

    const tree = h.render(next);
    noPreviewResult(tree);
    assert.deepEqual(hidden(tree), { file_id: next.pdfFileId, quote_version_id: next.quoteVersionId });
    assert.equal(byTestId(tree, "quote-pdf-preview").props.disabled, false);
    assert.equal(one(tree, node => node.type === "form").props.action, h.previewAction);
  }
});

test("late result from departed A cannot overwrite B or attach to a later A lifetime", options, () => {
  const h = harness();
  h.render();
  const oldA = h.handle("preview");
  h.setPending(oldA, true);
  assert.equal(byTestId(h.render(), "quote-pdf-preview").props.disabled, true);
  let tree = h.render(fixture({ pdfFileId: B }));
  noPreviewResult(tree);
  assert.equal(byTestId(tree, "quote-pdf-preview").props.disabled, false);
  h.settle(oldA, success(LINK_A));
  noPreviewResult(h.render());

  h.settle(h.handle("preview"), success(LINK_B));
  assert.equal(byTestId(h.render(), "quote-pdf-download").props.href, LINK_B);
  tree = h.render(fixture());
  noPreviewResult(tree);
  h.settle(oldA, { status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_OLD_ERROR", signedUrl: null, expiresAt: null });
  noPreviewResult(h.render());
});

test("same generated identity preserves its own result, pending feedback and unchanged download contract", options, () => {
  const h = harness(fixture({ allowGeneration: false }));
  h.render();
  const preview = h.handle("preview");
  h.setPending(preview, true);
  let tree = h.render();
  assert.equal(h.handle("preview"), preview);
  assert.equal(byTestId(tree, "quote-pdf-preview").props.disabled, true);
  assert.equal(text(byTestId(tree, "quote-pdf-preview")), "Hämtar…");

  h.settle(preview, success(LINK_A));
  tree = h.render();
  const link = byTestId(tree, "quote-pdf-download");
  assert.equal(link.props.href, LINK_A);
  assert.equal(link.props.target, "_blank");
  assert.equal(link.props.rel, "noopener noreferrer");
  assert.equal(text(link), "Ladda ner PDF");
  assert.equal(byTestId(h.render(), "quote-pdf-download").props.href, LINK_A);
  assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "quote-pdf-generate").length, 0);
});

test("generation state and pending lifetime stay in the unchanged parent while preview is retired", options, () => {
  const h = harness();
  h.render();
  const generation = h.handle("generation");
  h.settle(h.handle("preview"), success(LINK_A));
  h.setPending(generation, true);
  let tree = h.render();
  assert.equal(byTestId(tree, "quote-pdf-status").props["data-pdf-status"], "generating");
  assert.equal(text(byTestId(tree, "quote-pdf-generating")), "PDF genereras…");
  noPreviewResult(tree);
  assert.equal(h.handle("generation"), generation);

  h.settle(generation, { status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_GENERATION_ERROR", targetId: V1 });
  tree = h.render(fixture({ pdfStatus: "failed", pdfFileId: null }));
  assert.equal(h.handle("generation"), generation);
  assert.equal(text(byTestId(tree, "quote-pdf-error")), "SYNTHETIC_GENERATION_ERROR");
  assert.equal(one(tree, node => node.type === "form").props.action, h.generationAction);
  assert.deepEqual(hidden(tree), { quote_id: Q1, quote_version_id: V1 });
  assert.equal(byTestId(tree, "quote-pdf-retry").props.type, "submit");
  tree = h.render(fixture());
  noPreviewResult(tree);
  assert.equal(h.handle("generation"), generation);
  assert.equal(text(byTestId(tree, "quote-pdf-error")), "SYNTHETIC_GENERATION_ERROR");
});
