/** Actual panel and error child with controlled hooks/router; no file, action or browser access. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { CommitmentFilesPanelProps } from "@/components/files/CommitmentFilesPanel";
import type { EntityFileRow } from "@/features/files/read";

type ModelNode = { type: unknown; props: Record<string, unknown> };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type Frame = { cells: unknown[]; effects: Map<number, Effect>; cursor: number };
const require = createRequire(import.meta.url);
const ERROR = "Filerna kunde inte läsas in just nu. Försök igen om en stund.";
const options = { timeout: 5000, concurrency: false };
const file: EntityFileRow = {
  linkId: "11111111-1111-4111-8111-111111111111",
  fileId: "22222222-2222-4222-8222-222222222222",
  displayName: "Synthetic locked.pdf",
  mimeType: "application/pdf",
  sizeBytes: 123,
  lifecycleState: "linked",
  isLocked: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};
function fixture(patch: Partial<CommitmentFilesPanelProps> = {}): CommitmentFilesPanelProps {
  return {
    purpose: "quote_pdf",
    heading: "Offert-PDF (låst)",
    files: [file],
    readError: ERROR,
    ownerId: "33333333-3333-4333-8333-333333333333",
    parentQuoteId: "44444444-4444-4444-8444-444444444444",
    parentVersionId: "33333333-3333-4333-8333-333333333333",
    ...patch,
  };
}
function harness(initial = fixture()) {
  const frames = new Map<string, Frame>();
  let current: Frame | undefined;
  let visited = new Set<string>();
  let queued: Array<() => void> = [];
  let props = initial;
  let refreshes = 0;
  let routerReads = 0;
  let transitions = 0;
  let held: { frame: Frame; slot: number } | null = null;
  const frame = () => { assert.ok(current); return current; };
  const hooks = {
    useRef(value: unknown) {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = { current: value };
      return owner.cells[slot];
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const owner = frame(), slot = owner.cursor++, old = owner.effects.get(slot);
      if (!old || old.deps.length !== deps.length || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
        queued.push(() => {
          old?.cleanup?.();
          const cleanup = effect();
          owner.effects.set(slot, { deps: [...deps], cleanup: typeof cleanup === "function" ? cleanup : undefined });
        });
      }
    },
    useTransition() {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = false;
      return [owner.cells[slot], (work: () => void) => {
        assert.equal(held, null, "duplicate activation must not start another transition");
        held = { frame: owner, slot };
        owner.cells[slot] = true;
        transitions++;
        work();
      }];
    },
  };
  const row = () => { throw new Error("A file row must not execute in this read-retry test"); };
  const router = {
    refresh() { refreshes++; },
    replace() { throw new Error("Retry must not navigate"); },
    push() { throw new Error("Retry must not navigate"); },
  };
  const compiled = { exports: {} as Record<string, unknown> };
  const imports: Record<string, unknown> = {
    react: hooks,
    "next/navigation": { useRouter() { routerReads++; return router; } },
    "@/components/files/FilePreviewRow": { FilePreviewRow: row },
  };
  const code = ts.transpileModule(readFileSync("src/components/files/CommitmentFilesPanel.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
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
  const panel = compiled.exports.CommitmentFilesPanel;
  function resolve(value: unknown, position: string): unknown {
    if (Array.isArray(value)) return value.map((child, i) => resolve(child, position + "/" + i));
    if (!value || typeof value !== "object" || !("props" in value)) return value;
    const node = value as ModelNode;
    if (typeof node.type === "function" && node.type !== row) {
      const identity = position + "/" + node.type.name;
      let owner = frames.get(identity);
      if (!owner) { owner = { cells: [], effects: new Map(), cursor: 0 }; frames.set(identity, owner); }
      visited.add(identity);
      owner.cursor = 0;
      current = owner;
      const output = (node.type as (received: unknown) => unknown)(node.props);
      current = undefined;
      return resolve(output, identity);
    }
    return { type: node.type, props: { ...node.props, children: resolve(node.props.children, position + "/children") } };
  }
  function render(next = props) {
    props = next;
    visited = new Set();
    queued = [];
    const tree = resolve({ type: panel, props }, "root");
    for (const [identity, owner] of frames) {
      if (!visited.has(identity)) {
        for (const effect of owner.effects.values()) effect.cleanup?.();
        frames.delete(identity);
      }
    }
    for (const effect of queued) effect();
    return tree;
  }
  return {
    render,
    row,
    refreshes: () => refreshes,
    routerReads: () => routerReads,
    transitions: () => transitions,
    settle(next = props) {
      assert.ok(held);
      held.frame.cells[held.slot] = false;
      held = null;
      return render(next);
    },
  };
}
function nodes(tree: unknown): ModelNode[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object" || !("props" in tree)) return [];
  const node = tree as ModelNode;
  return [node, ...nodes(node.props.children)];
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" && "props" in tree ? text((tree as ModelNode).props.children) : "";
}
function byId(tree: unknown, id: string) {
  const found = nodes(tree).filter(node => node.props["data-testid"] === id);
  assert.equal(found.length, 1);
  return found[0];
}
function retry(tree: unknown, suffix = "") {
  const button = byId(tree, "commitment-file-list-retry" + suffix);
  assert.equal(button.type, "button");
  assert.equal(button.props.type, "button");
  assert.equal(text(button), "Försök igen");
  assert.notEqual(button.props.disabled, true, "aria-disabled keeps the stable native button focusable");
  return button;
}
function click(node: ModelNode) { (node.props.onClick as () => void)(); }

test("failed read offers one explicit refresh, suppresses stale error while pending and rearms after failure", options, () => {
  const h = harness();
  let tree = h.render();
  assert.equal(text(byId(tree, "commitment-file-list-error")), ERROR);
  assert.equal(h.refreshes(), 0, "no automatic retry");
  const button = retry(tree);
  assert.equal(button.props["aria-disabled"], false);
  click(button);
  click(button);
  assert.equal(h.refreshes(), 1, "same-tick duplicate must not refresh twice");
  tree = h.render();
  const status = byId(tree, "commitment-file-list-loading");
  assert.equal(status.props.role, "status");
  assert.equal(status.props["aria-live"], "polite");
  assert.equal(text(status), "Läser in filer…");
  assert.equal(nodes(tree).filter(node => node.props.role === "alert").length, 0);
  assert.ok(!text(tree).includes(ERROR));
  assert.equal(retry(tree).props["aria-disabled"], true);
  click(retry(tree));
  assert.equal(h.refreshes(), 1, "pending guard covers direct handler activation too");
  assert.equal(h.transitions(), 1);
  tree = h.settle();
  assert.equal(text(byId(tree, "commitment-file-list-error")), ERROR);
  assert.equal(retry(tree).props["aria-disabled"], false);
  assert.equal(nodes(tree).filter(node => node.props.role === "status").length, 0);
  click(retry(tree));
  assert.equal(h.refreshes(), 2);
});

test("retry and status honor the existing namespace and preserve header and owner identity", options, () => {
  const h = harness(fixture({ testIdSuffix: "sent-pdf" }));
  let tree = h.render();
  const section = byId(tree, "commitment-file-panel-sent-pdf");
  assert.equal(section.props["aria-labelledby"], "commitment-file-panel-heading-sent-pdf");
  assert.ok(text(section).includes("Offert-PDF (låst)"));
  assert.equal(text(byId(tree, "commitment-file-list-error-sent-pdf")), ERROR);
  click(retry(tree, "-sent-pdf"));
  tree = h.render();
  assert.equal(text(byId(tree, "commitment-file-list-loading-sent-pdf")), "Läser in filer…");
  assert.equal(h.refreshes(), 1);
  assert.equal(nodes(tree).filter(node => node.type === "a" || node.type === "input" || node.type === "form").length, 0);
  tree = h.settle(fixture({ testIdSuffix: "sent-pdf", readError: null }));
  assert.equal(nodes(tree).filter(node => node.type === h.row).length, 1);
  assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "commitment-file-list-retry-sent-pdf").length, 0);
});

test("successful locked rows preserve their exact shared row props and require no router context", options, () => {
  const props = fixture({ readError: null, testIdSuffix: "locked" });
  const h = harness(props), tree = h.render();
  const rows = nodes(tree).filter(node => node.type === h.row);
  assert.equal(rows.length, 1);
  const row = rows[0].props;
  assert.equal(row.file, file);
  assert.equal(row.index, 0);
  assert.equal(row.purpose, props.purpose);
  assert.equal(row.ownerType, "quote_version");
  assert.equal(row.ownerId, props.ownerId);
  assert.equal(row.parentQuoteId, props.parentQuoteId);
  assert.equal(row.parentVersionId, props.parentVersionId);
  assert.equal((row.tid as (base: string) => string)("file-lock-notice"), "file-lock-notice-locked");
  assert.equal(row.uploadInputId, undefined);
  assert.equal(h.routerReads(), 0);
  assert.equal(h.refreshes(), 0);
  assert.equal(nodes(tree).filter(node => node.type === "button").length, 0);
});

test("successful empty state remains unchanged and mounts no retry hooks", options, () => {
  const h = harness(fixture({ readError: null, files: [] })), tree = h.render();
  assert.equal(text(byId(tree, "commitment-file-empty")), "Inga filer.");
  assert.equal(h.routerReads(), 0);
  assert.equal(h.refreshes(), 0);
  assert.equal(h.transitions(), 0);
  assert.equal(nodes(tree).filter(node => node.props.role === "alert" || node.props.role === "status").length, 0);
  assert.equal(nodes(tree).filter(node => node.type === "button" || node.type === h.row).length, 0);
});
