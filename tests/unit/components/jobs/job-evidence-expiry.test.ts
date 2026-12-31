/** Actual component and unchanged expiry hook/helpers; controlled clock/hooks, no signing or browser. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { JobEvidenceLinkProps } from "@/components/jobs/JobEvidenceLink";
import type { JobEvidencePreviewState } from "@/features/jobs/evidence-preview-state";

type ModelNode = { type: unknown; key?: string | null; props: Record<string, unknown> };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type Frame = { cells: unknown[]; effects: Map<number, Effect>; cursor: number; alive: boolean };
const require = createRequire(import.meta.url);
const NOW = Date.parse("2026-01-01T00:00:00.000Z");
const FILE = "11111111-1111-4111-8111-111111111111";
const LINK = "#synthetic-evidence";
const EXPIRED = "Länken har gått ut. Öppna bevis igen.";
const options = { timeout: 5000, concurrency: false };
const iso = (value: number) => new Date(value).toISOString();
const fixture = (patch: Partial<JobEvidenceLinkProps> = {}): JobEvidenceLinkProps => ({
  evidenceFileId: FILE, evidenceReference: null, evidenceFileName: "Synthetic evidence.pdf", ...patch,
});

function compile(path: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const compiled = { exports: {} as Record<string, unknown> };
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, {
    module: compiled, exports: compiled.exports, ...globals,
    require: (name: string) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      assert.equal(name, "react/jsx-runtime", "no unlisted runtime dependency");
      return require(name);
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return compiled.exports;
}

function harness(initial = fixture()) {
  const frames = new Map<string, Frame>();
  const timers = new Map<number, { at: number; run: () => void }>();
  let current: Frame | undefined;
  let visited = new Set<string>();
  let queued: Array<() => void> = [];
  let clock = NOW, timerSequence = 0, calls = 0, pending = false;
  let props = initial;
  const frame = () => { assert.ok(current); return current; };
  const action = () => { calls++; throw new Error("No signing or file action may execute"); };
  const stateModule = compile("src/features/jobs/evidence-preview-state.ts", {});
  let state = stateModule.JOB_EVIDENCE_PREVIEW_INITIAL as JobEvidencePreviewState;
  class ClockDate extends Date { static now() { return clock; } }
  const hooks = {
    useActionState(received: unknown, seed: unknown) {
      frame().cursor++;
      assert.equal(received, action);
      assert.equal(seed, stateModule.JOB_EVIDENCE_PREVIEW_INITIAL);
      return [state, action, pending];
    },
    useState(initialValue: unknown) {
      const owner = frame(), slot = owner.cursor++;
      if (!(slot in owner.cells)) owner.cells[slot] = typeof initialValue === "function"
        ? (initialValue as () => unknown)() : initialValue;
      return [owner.cells[slot], (value: unknown) => {
        assert.equal(owner.alive, true, "retired expiry state must not receive a timer update");
        owner.cells[slot] = value;
      }];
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
  };
  const accessState = compile("src/features/files/signed-access-state.ts", {});
  const expiryHook = compile("src/features/files/use-signed-link-expiry.ts", {
    react: hooks, "@/features/files/signed-access-state": accessState,
  }, {
    Date: ClockDate,
    setTimeout(run: () => void, delay: number) {
      assert.ok(Number.isFinite(delay) && delay >= 0 && delay <= 60_000);
      const id = ++timerSequence;
      timers.set(id, { at: clock + delay, run });
      return id;
    },
    clearTimeout(id: number) { timers.delete(id); },
  });
  const component = compile("src/components/jobs/JobEvidenceLink.tsx", {
    react: hooks,
    "@/features/jobs/actions": { previewJobEvidenceAction: action },
    "@/features/jobs/evidence-preview-state": stateModule,
    "@/features/files/use-signed-link-expiry": expiryHook,
  }).JobEvidenceLink;
  function resolve(value: unknown, position: string): unknown {
    if (Array.isArray(value)) return value.map((child, i) => resolve(child, position + "/" + i));
    if (!value || typeof value !== "object" || !("props" in value)) return value;
    const node = value as ModelNode;
    if (typeof node.type === "function") {
      const identity = position + "/" + JSON.stringify(node.key ?? null) + "/" + node.type.name;
      let owner = frames.get(identity);
      if (!owner) { owner = { cells: [], effects: new Map(), cursor: 0, alive: true }; frames.set(identity, owner); }
      visited.add(identity); owner.cursor = 0; current = owner;
      const output = (node.type as (received: unknown) => unknown)(node.props);
      current = undefined;
      return resolve(output, identity);
    }
    return { type: node.type, props: { ...node.props, children: resolve(node.props.children, position + "/children") } };
  }
  function render(next = props, commit = true) {
    props = next; visited = new Set(); queued = [];
    const tree = resolve({ type: component, props }, "root");
    if (commit) {
      for (const [identity, owner] of frames) {
        if (!visited.has(identity)) {
          for (const effect of owner.effects.values()) effect.cleanup?.();
          owner.alive = false; frames.delete(identity);
        }
      }
      for (const effect of queued) effect();
    }
    assert.equal(calls, 0);
    return tree;
  }
  return {
    action, render,
    succeed(expiresAt: string | null) {
      state = { status: "success", code: null, formError: null, signedUrl: LINK, expiresAt };
      pending = false;
    },
    fail() {
      state = { status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_OLD_ERROR", signedUrl: null, expiresAt: null };
      pending = false;
    },
    setPending(value: boolean) { pending = value; },
    setClock(value: number) { clock = value; },
    tick(value: number) {
      clock = value;
      const due = [...timers].filter(([, timer]) => timer.at <= clock);
      assert.ok(due.length <= 1, "one bounded timer belongs to the single result");
      for (const [id, timer] of due) { timers.delete(id); timer.run(); }
    },
    timerCount: () => timers.size,
    dispose() {
      for (const owner of frames.values()) {
        for (const effect of owner.effects.values()) effect.cleanup?.();
        owner.alive = false;
      }
      frames.clear();
      assert.equal(timers.size, 0);
      assert.equal(calls, 0);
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
const links = (tree: unknown) => nodes(tree).filter(node => node.type === "a");
function form(tree: unknown) {
  const found = nodes(tree).filter(node => node.type === "form");
  assert.equal(found.length, 1); return found[0];
}
function button(tree: unknown) {
  const found = nodes(tree).filter(node => node.type === "button");
  assert.equal(found.length, 1); return found[0];
}
function assertContract(tree: unknown, action: unknown) {
  assert.equal(form(tree).props.action, action);
  assert.equal(button(tree).props.type, "submit");
  const fields = nodes(tree).filter(node => node.type === "input");
  assert.equal(fields.length, 1);
  assert.deepEqual([fields[0].props.type, fields[0].props.name, fields[0].props.value], ["hidden", "file_id", FILE]);
}

test("fresh evidence link expires at its exact boundary and keeps only explicit existing re-open", options, () => {
  const h = harness();
  try {
    h.render(); assert.equal(h.timerCount(), 0);
    h.succeed(iso(NOW + 1000));
    let tree = h.render();
    assert.equal(links(tree).length, 1);
    assert.equal(links(tree)[0].props.href, LINK);
    assert.equal(links(tree)[0].props.target, "_blank");
    assert.equal(links(tree)[0].props.rel, "noopener noreferrer");
    assert.equal(text(links(tree)[0]), "Visa bevisfil (tidsbegränsad länk)");
    assert.equal(h.timerCount(), 1);
    h.tick(NOW + 1000); tree = h.render();
    assert.equal(links(tree).length, 0);
    assert.ok(text(tree).includes(EXPIRED));
    assert.equal(nodes(tree).filter(node => node.props.role === "status").length, 1);
    assert.equal(text(button(tree)), "Öppna bevis");
    assert.equal(button(tree).props.disabled, false);
    assertContract(tree, h.action);
  } finally { h.dispose(); }
});

test("first success after a long-idle mount rejects past, exact, missing and malformed expiry before effects", options, () => {
  for (const expiresAt of [iso(NOW + 1000), iso(NOW + 2000), null, "invalid-expiry"]) {
    const h = harness();
    try {
      h.render(); h.setClock(NOW + 2000); h.succeed(expiresAt);
      const tree = h.render(fixture(), false);
      assert.equal(links(tree).length, 0, "an old mount clock must not admit a late expired result");
      assert.ok(text(tree).includes(EXPIRED));
      assertContract(tree, h.action);
    } finally { h.dispose(); }
  }
});

test("pending hides the old URL, expired guidance and error; settlement can show a fresh result", options, () => {
  for (const before of ["fresh", "expired", "error"]) {
    const h = harness();
    try {
      h.render();
      if (before === "error") h.fail(); else h.succeed(iso(NOW + (before === "fresh" ? 1000 : -1)));
      h.render(); h.setPending(true);
      let tree = h.render();
      assert.equal(links(tree).length, 0);
      assert.ok(!text(tree).includes(EXPIRED));
      assert.ok(!text(tree).includes("SYNTHETIC_OLD_ERROR"));
      assert.equal(nodes(tree).filter(node => node.props.role === "alert" || node.props.role === "status").length, 0);
      assert.equal(button(tree).props.disabled, true);
      assert.equal(text(button(tree)), "Öppnar…");
      assert.equal(h.timerCount(), 0, "departed result timer is cleared");
      assertContract(tree, h.action);
      h.setClock(NOW + 2000); h.succeed(iso(NOW + 3000));
      tree = h.render();
      assert.equal(links(tree).length, 1);
      assert.equal(button(tree).props.disabled, false);
      assert.ok(!text(tree).includes(EXPIRED));
    } finally { h.dispose(); }
  }
});

test("expiry changes use a current result clock without needing a pending commit", options, () => {
  const h = harness();
  try {
    h.render(); h.succeed(iso(NOW + 1000)); h.render();
    h.setClock(NOW + 3000); h.succeed(iso(NOW + 2000));
    const tree = h.render(fixture(), false);
    assert.equal(links(tree).length, 0);
    assert.ok(text(tree).includes(EXPIRED));
    assertContract(tree, h.action);
  } finally { h.dispose(); }
});

test("file-only, reference-only, both and neither retain their existing safe evidence branches", options, () => {
  for (const [hasFile, hasReference] of [[true, false], [false, true], [true, true], [false, false]]) {
    const h = harness(fixture({ evidenceFileId: hasFile ? FILE : null, evidenceFileName: null, evidenceReference: hasReference ? "Synthetic reference" : null }));
    try {
      const tree = h.render();
      assert.equal(nodes(tree).filter(node => node.type === "form").length, hasFile ? 1 : 0);
      assert.equal(text(tree).includes("Bevis (fil):  Bifogad fil"), hasFile);
      assert.equal(text(tree).includes("Bevis (extern referens):  Synthetic reference"), hasReference);
      assert.equal(text(tree).includes("Inget bevis registrerat."), !hasFile && !hasReference);
      assert.equal(links(tree).length, 0, "references remain text and no initial URL is issued");
      assert.equal(h.timerCount(), 0);
    } finally { h.dispose(); }
  }
});
