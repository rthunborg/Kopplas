/** Actual workspace and filter helpers; modeled hooks/router, no browser or file operations. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type WorkspaceProps = Parameters<typeof import("@/components/documents/DocumentFilters").DocumentsWorkspace>[0];
type ModelNode = { type: unknown; props: Record<string, unknown> };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type Navigation = { kind: "refresh" } | { kind: "replace"; href: string; scroll: boolean };
const require = createRequire(import.meta.url);
const ERROR = "Dokumenten kunde inte läsas in. Försök igen.";
const OWNER = "11111111-1111-4111-8111-111111111111";
const options = { timeout: 5000, concurrency: false };

function compile(path: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  runInNewContext(code, {
    module: compiled,
    exports: compiled.exports,
    ...globals,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "only real JSX may resolve beyond explicit seams");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
}

function fixture(patch: Partial<WorkspaceProps> = {}): WorkspaceProps {
  return {
    authorityIdentity: "synthetic-authority",
    actions: [],
    rows: [],
    undoRows: [],
    initialFilters: { mode: "active" },
    facets: { module: [], ownerType: [], purpose: [] },
    total: 0,
    nextCursor: null,
    loadError: ERROR,
    uploadOwnerOptions: { customer: [], calculation: [], job: [] },
    uploadOptionsLoadError: true,
    ...patch,
  };
}

function harness(initial = fixture()) {
  const cells: unknown[] = [];
  const effects = new Map<number, Effect>();
  const listeners = new Set<unknown>();
  const navigation: Navigation[] = [];
  let cursor = 0;
  let queued: Array<() => void> = [];
  let props = initial;
  let live = true;
  let transitionSlot: number | null = null;
  let transitionStarts = 0;
  let forbiddenCalls = 0;
  const forbid = () => {
    forbiddenCalls++;
    throw new Error("This read-only harness must not perform an operation");
  };
  function useCell(initialValue: unknown): [unknown, (next: unknown) => void] {
    const slot = cursor++;
    if (!(slot in cells)) cells[slot] = initialValue;
    return [cells[slot], (next: unknown) => {
      assert.equal(live, true);
      cells[slot] = typeof next === "function"
        ? (next as (old: unknown) => unknown)(cells[slot]) : next;
    }];
  }
  const hooks = {
    useState: useCell,
    useRef(initialValue: unknown) {
      const slot = cursor++;
      if (!(slot in cells)) cells[slot] = { current: initialValue };
      return cells[slot];
    },
    useCallback(callback: unknown) { cursor++; return callback; },
    useReducer(reducer: (state: unknown, event: unknown) => unknown, initialValue: unknown) {
      const [value, setValue] = useCell(initialValue);
      return [value, (event: unknown) => setValue((old: unknown) => reducer(old, event))];
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const slot = cursor++;
      const old = effects.get(slot);
      if (!old || old.deps.length !== deps.length || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
        queued.push(() => {
          old?.cleanup?.();
          const cleanup = effect();
          effects.set(slot, { deps: [...deps], cleanup: typeof cleanup === "function" ? cleanup : undefined });
        });
      }
    },
    useTransition() {
      const slot = cursor++;
      if (!(slot in cells)) cells[slot] = false;
      return [cells[slot], (work: () => void) => {
        assert.equal(transitionSlot, null, "no overlapping transition in this controlled seam");
        transitionStarts++;
        cells[slot] = true;
        transitionSlot = slot;
        work();
      }];
    },
  };
  const filters = compile("src/features/documents/filters.ts", {
    "./date-bounds": { documentDateBounds: forbid },
  }, { URLSearchParams });
  const router = {
    refresh() { navigation.push({ kind: "refresh" }); },
    replace(href: string, config: { scroll: boolean }) {
      navigation.push({ kind: "replace", href, scroll: config.scroll });
    },
  };
  const emptyComponent = () => null;
  const workspace = compile("src/components/documents/DocumentFilters.tsx", {
    react: hooks,
    "next/navigation": { useRouter: () => router },
    "@/components/files/FileIndexUpload": { FileIndexUpload: emptyComponent },
    "@/features/files/file-index": { ownerCategoryLabel: (value: string) => value, OWNER_CATEGORY_ORDER: [] },
    "@/features/documents/filters": filters,
    "@/features/documents/actions": { createDocumentSignedAccessAction: forbid },
    "./DocumentPreviewPane": { DocumentPreviewPane: emptyComponent },
    "./DocumentLifecycleActions": { DocumentLifecycleActions: emptyComponent },
    "@/components/crm/Dialog": { Dialog: emptyComponent },
  }, {
    window: {
      addEventListener(name: string, listener: unknown) {
        assert.equal(name, "pageshow"); listeners.add(listener);
      },
      removeEventListener(name: string, listener: unknown) {
        assert.equal(name, "pageshow"); assert.equal(listeners.delete(listener), true);
      },
    },
    setTimeout: forbid,
    clearTimeout: forbid,
    requestAnimationFrame: forbid,
    cancelAnimationFrame: forbid,
  }).DocumentsWorkspace as (received: WorkspaceProps) => unknown;
  function render(next: WorkspaceProps = props) {
    assert.equal(live, true);
    props = next;
    cursor = 0;
    queued = [];
    const tree = workspace(props);
    for (const effect of queued) effect();
    assert.equal(forbiddenCalls, 0);
    return tree;
  }
  return {
    render,
    navigation,
    transitionStarts: () => transitionStarts,
    settle(next: WorkspaceProps = props) {
      assert.notEqual(transitionSlot, null);
      cells[transitionSlot!] = false;
      transitionSlot = null;
      return render(next);
    },
    dispose() {
      for (const effect of effects.values()) effect.cleanup?.();
      effects.clear();
      live = false;
      assert.equal(listeners.size, 0);
      assert.equal(forbiddenCalls, 0);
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
function errorPanel(tree: unknown) {
  const found = nodes(tree).filter(node => node.props["data-testid"] === "file-index-error");
  assert.equal(found.length, 1);
  return found[0];
}
function retry(tree: unknown) {
  const found = nodes(errorPanel(tree)).filter(node => node.type === "button" && text(node) === "Försök igen");
  assert.equal(found.length, 1);
  assert.equal(found[0].props.type, "button");
  return found[0];
}
function click(button: ModelNode) { (button.props.onClick as () => void)(); }
function pending(tree: unknown) {
  const panel = errorPanel(tree);
  const statuses = nodes(panel).filter(node => node.props.role === "status");
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].props["aria-live"], "polite");
  assert.equal(text(statuses[0]), "Läser in dokument…");
  assert.equal(nodes(panel).filter(node => node.props.role === "alert").length, 0);
  assert.ok(!text(panel).includes(ERROR));
  assert.equal(retry(tree).props.disabled, true);
}

test("failed list retry announces its transition, rejects same-tick presses and unlocks after settlement", options, () => {
  const h = harness();
  try {
    let tree = h.render();
    assert.equal(text(nodes(errorPanel(tree)).find(node => node.props.role === "alert")), ERROR);
    const button = retry(tree);
    click(button);
    click(button);
    assert.equal(h.navigation.length, 1, "same-tick activation must issue only one refresh");
    assert.equal(h.navigation[0].kind, "refresh");
    tree = h.render();
    pending(tree);
    click(retry(tree));
    assert.equal(h.navigation.length, 1, "pending handler also rejects programmatic activation");
    assert.equal(h.transitionStarts(), 1);
    tree = h.settle();
    assert.equal(nodes(errorPanel(tree)).filter(node => node.props.role === "status").length, 0);
    assert.equal(text(nodes(errorPanel(tree)).find(node => node.props.role === "alert")), ERROR);
    assert.equal(retry(tree).props.disabled, false);
    click(retry(tree));
    assert.equal(h.navigation.length, 2, "settled failure permits a new explicit retry");
  } finally { h.dispose(); }
});

test("cursor retry strips only cursor and preserves the owner-context root link while pending", options, () => {
  const input = fixture({ initialFilters: {
    q: "synthetic", module: "crm", ownerType: "customer", ownerId: OWNER,
    purpose: "crm_document", from: "2026-01-01", to: "2026-01-02", mode: "archived", cursor: "synthetic-cursor",
  } });
  const h = harness(input);
  try {
    let tree = h.render();
    click(retry(tree));
    click(retry(tree));
    assert.equal(h.navigation.length, 1);
    const call = h.navigation[0];
    assert.equal(call.kind, "replace");
    if (call.kind !== "replace") throw new Error("Expected cursor replacement");
    assert.equal(call.scroll, false);
    const [path, query] = call.href.split("?");
    assert.equal(path, "/files");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), {
      q: "synthetic", module: "crm", ownerType: "customer", ownerId: OWNER,
      purpose: "crm_document", from: "2026-01-01", to: "2026-01-02", mode: "archived",
    });
    tree = h.render();
    pending(tree);
    const roots = nodes(errorPanel(tree)).filter(node => node.props["data-testid"] === "documents-context-root");
    assert.equal(roots.length, 1);
    assert.equal(roots[0].props.href, "/files");
    tree = h.settle(fixture({ ...input, initialFilters: { ...input.initialFilters, cursor: undefined } }));
    assert.equal(retry(tree).props.disabled, false);
    click(retry(tree));
    assert.equal(h.navigation.length, 2);
    assert.equal(h.navigation[1].kind, "refresh");
  } finally { h.dispose(); }
});

test("successful replacement removes retry feedback without changing the existing successful empty list", options, () => {
  const h = harness();
  try {
    let tree = h.render();
    click(retry(tree));
    pending(h.render());
    tree = h.settle(fixture({ rows: [], loadError: null, uploadOptionsLoadError: false }));
    assert.equal(nodes(tree).filter(node => node.props["data-testid"] === "file-index-error").length, 0);
    assert.equal(nodes(tree).filter(node => node.type === "button" && text(node) === "Försök igen").length, 0);
    assert.ok(!text(tree).includes("Läser in dokument…"));
    assert.ok(text(tree).includes("Inga tillgängliga dokument."));
    assert.equal(h.navigation.length, 1);
  } finally { h.dispose(); }
});

test("unavailable owner context keeps its existing alert and root link without offering retry", options, () => {
  const h = harness(fixture({
    loadError: "Dokumenten är inte tillgängliga.",
    initialFilters: { mode: "active", module: "crm", ownerType: "customer", ownerId: OWNER },
  }));
  try {
    const panel = errorPanel(h.render());
    assert.equal(nodes(panel).filter(node => node.type === "button").length, 0);
    assert.equal(nodes(panel).filter(node => node.props.role === "status").length, 0);
    assert.equal(text(nodes(panel).find(node => node.props.role === "alert")), "Dokumenten är inte tillgängliga.");
    assert.equal(nodes(panel).filter(node => node.props["data-testid"] === "documents-context-root" && node.props.href === "/files").length, 1);
    assert.equal(h.navigation.length, 0);
    assert.equal(h.transitionStarts(), 0);
  } finally { h.dispose(); }
});
