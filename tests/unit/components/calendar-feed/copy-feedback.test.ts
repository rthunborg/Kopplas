import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

type ViewNode = { type: unknown; props: Record<string, unknown> };
type Field = { focus: () => void; select: () => void };
type Deferred = {
  promise: Promise<unknown>;
  resolve: (value?: unknown) => void;
  reject: (error: Error) => void;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const componentFile = path.join(root, "src/components/calendar-feed/CalendarSubscription.tsx");
const stateFile = path.join(root, "src/features/calendar-feed/action-state.ts");
const dispatch = "navigator.clipboard.writeText(state!.rawUrl!)";

function deferred(): Deferred {
  let resolve!: Deferred["resolve"], reject!: Deferred["reject"];
  const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function nodes(value: unknown): ViewNode[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as ViewNode;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (Array.isArray(value)) return value.map(text).join("");
  if (typeof value === "object" && "props" in value) return text((value as ViewNode).props.children);
  return String(value);
}
function emit(source: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const fixtureModule = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(output, {
    module: fixtureModule, exports: fixtureModule.exports, ...globals,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only explicit inert imports are permitted");
      return imports[name];
    },
  }, { timeout: 1000 });
  return fixtureModule.exports;
}
const status = (active = true, revision = 4, membershipId = "SYNTHETIC_MEMBER_A") =>
  ({ active, revision, membershipId, lastUsedAt: null, usageCount: 0 });
const microtasks = async () => { await Promise.resolve(); await Promise.resolve(); };

/** Real component handlers; modeled hooks/ref lifetime only. No DOM or clipboard API. */
function setup(initialOverride?: Record<string, unknown>) {
  const stateSlots: unknown[] = [], refSlots: Array<{ current: unknown }> = [];
  let stateIndex = 0, refIndex = 0, tree: unknown, mountedField: Field | null = null;
  const writes: Deferred[] = [], reads: Deferred[] = [], manages: Deferred[] = [];
  const focused: Field[] = [], selected: Field[] = [];
  let fakeIntents = 0;
  const jsx = (type: unknown, props: Record<string, unknown>) =>
    typeof type === "function" ? type(props) : { type, props };
  const pure = emit(readFileSync(stateFile, "utf8"), {});
  const source = readFileSync(componentFile, "utf8");
  assert.equal(source.split(dispatch).length - 1, 1, "Exactly one clipboard dispatch is replaced");
  const transformed = source.replace(dispatch, "inertCopy()");
  assert.equal(transformed.replace("inertCopy()", dispatch), source, "Transform has an exact inverse");
  const imports = {
    react: {
      useState(initial: unknown) {
        const index = stateIndex++;
        if (!(index in stateSlots)) stateSlots[index] = typeof initial === "function" ? initial() : initial;
        return [stateSlots[index], (next: unknown) => {
          stateSlots[index] = typeof next === "function" ? next(stateSlots[index]) : next;
        }];
      },
      useRef(initial: unknown) {
        const index = refIndex++;
        return refSlots[index] ??= { current: initial };
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "next/link": { default: (props: Record<string, unknown>) => jsx("a", props) },
    "@/components/crm/Dialog": {
      Dialog: (props: Record<string, unknown>) => props.open ? jsx("dialog", props) : null,
    },
    "@/features/calendar-feed/action-state": pure,
    "@/features/calendar-feed/actions": {
      readCalendarFeedSettingsAction() { const wait = deferred(); reads.push(wait); return wait.promise; },
      manageCalendarFeedAction() { const wait = deferred(); manages.push(wait); return wait.promise; },
    },
  };
  const Component = emit(transformed, imports, {
    inertCopy() { const wait = deferred(); writes.push(wait); return wait.promise; },
    navigator: new Proxy({}, { get() { throw new Error("Actual clipboard access is forbidden"); } }),
    crypto: { randomUUID: () => `SYNTHETIC_OPERATION_${++fakeIntents}` },
    window: { location: { origin: "DISPLAY_ORIGIN" } },
    URL: class {
      readonly href = "DISPLAY_B";
      constructor(value: unknown, origin: unknown) {
        assert.equal(value, "DISPLAY_B"); assert.equal(origin, "DISPLAY_ORIGIN");
      }
    },
  }).CalendarSubscription as (props: Record<string, unknown>) => unknown;
  const props = {
    initial: status(),
    initialState: {
      status: "fresh-issued", request: { action: "create", revision: 3, attemptId: "SYNTHETIC_INITIAL" },
      rawUrl: "DISPLAY_A", confirmedRevision: 4, canMutate: true,
    },
  };
  function render() {
    stateIndex = 0; refIndex = 0; tree = Component(initialOverride ?? props);
    const fieldNode = nodes(tree).find(node => node.type === "input" && node.props.id === "calendar-feed-url");
    if (fieldNode) {
      if (!mountedField) {
        const field: Field = { focus: () => focused.push(field), select: () => selected.push(field) };
        mountedField = field;
      }
      (fieldNode.props.ref as { current: unknown }).current = mountedField;
    } else {
      if (refSlots[0]) refSlots[0].current = null;
      mountedField = null;
    }
  }
  function node(label: string) {
    const found = nodes(tree).filter(value => value.type === "button" && text(value.props.children) === label);
    assert.equal(found.length, 1, "One exact rendered button is required");
    return found[0];
  }
  function start(label: string) {
    const found = node(label);
    assert.notEqual(found.props.disabled, true, "Do not invoke disabled controls");
    const returned = (found.props.onClick as () => unknown)();
    render();
    return Promise.resolve(returned);
  }
  async function finish(task: Promise<unknown>) { await task; render(); }
  function message() {
    const found = nodes(tree).filter(value => value.props.role === "status");
    assert.equal(found.length, 1); return text(found[0].props.children);
  }
  function unmount() { if (refSlots[0]) refSlots[0].current = null; mountedField = null; tree = null; }
  render();
  return {
    writes, reads, manages, focused, selected, start, finish, render, message, unmount,
    field: () => mountedField, intents: () => fakeIntents,
    async refresh(next = status(), failed = false) {
      const task = start("Uppdatera status");
      assert.equal(reads.length, 1);
      if (failed) reads[0].reject(new Error("SYNTHETIC_READ_FAILURE"));
      else reads[0].resolve({ ok: true, status: next });
      await finish(task);
    },
    async change(action: "rotate" | "revoke") {
      await finish(start(action === "rotate" ? "Rotera länk" : "Återkalla länk"));
      const task = start(action === "rotate" ? "Bekräfta rotera" : "Bekräfta återkalla");
      assert.equal(manages.length, 1);
      manages[0].resolve({ outcome: "committed", revision: 5, ...(action === "rotate" ? { issuedPath: "DISPLAY_B" } : {}) });
      await microtasks(); render();
      assert.equal(reads.length, 1);
      reads[0].resolve({ ok: true, status: status(action === "rotate", 5) });
      await finish(task);
    },
  };
}

test("current Copy resolve keeps its existing acknowledgement", async () => {
  const h = setup(); const task = h.start("Kopiera länk");
  h.writes[0].resolve(); await h.finish(task);
  assert.equal(h.message(), "Länken är kopierad.");
  assert.equal(h.focused.length + h.selected.length, 0);
  assert.equal(h.reads.length + h.manages.length + h.intents(), 0);
});

test("current Copy rejection keeps fallback on its original field", async () => {
  const h = setup(), field = h.field(); const task = h.start("Kopiera länk");
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(task);
  assert.equal(h.message(), "Markera och kopiera länken i fältet.");
  assert.deepEqual(h.focused, [field]); assert.deepEqual(h.selected, [field]);
});

for (const rejected of [false, true]) {
  test(`matching status refresh owns feedback over old Copy ${rejected ? "reject" : "resolve"}`, async () => {
    const h = setup(); const old = h.start("Kopiera länk");
    await h.refresh(); const message = h.message();
    assert.equal(message, "Statusen är uppdaterad.");
    if (rejected) h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); else h.writes[0].resolve();
    await h.finish(old);
    assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
  });
}

test("failed status refresh owns feedback over an old Copy", async () => {
  const h = setup(); const old = h.start("Kopiera länk");
  await h.refresh(status(), true); const message = h.message();
  assert.equal(message, "Statusen kunde inte hämtas. Försök igen.");
  h.writes[0].resolve(); await h.finish(old);
  assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
});

test("replacement status does not receive old Copy focus or feedback", async () => {
  const h = setup(); const old = h.start("Kopiera länk");
  await h.refresh(status(false, 5)); const message = h.message();
  assert.equal(h.field(), null);
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(old);
  assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
});

test("membership status refresh supersedes old Copy without changing membership logic", async () => {
  const h = setup(); const old = h.start("Kopiera länk");
  await h.refresh(status(true, 4, "SYNTHETIC_MEMBER_B")); const message = h.message();
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(old);
  assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
});

for (const action of ["rotate", "revoke"] as const) {
  test(`${action} owns feedback and never receives old Copy fallback`, async () => {
    const h = setup(), originalField = h.field(); const old = h.start("Kopiera länk");
    await h.change(action); const message = h.message();
    if (action === "rotate") { assert.ok(h.field()); assert.notEqual(h.field(), originalField); }
    else assert.equal(h.field(), null);
    h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(old);
    assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
    assert.equal(h.manages.length, 1); assert.equal(h.reads.length, 1); assert.equal(h.intents(), 1);
  });
}

test("opening confirmation alone retires Copy fallback behind the modal", async () => {
  const h = setup(); const old = h.start("Kopiera länk");
  await h.finish(h.start("Rotera länk")); const message = h.message();
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(old);
  assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, 0);
  assert.equal(h.manages.length + h.intents(), 0);
});

for (const newerRejects of [false, true]) {
  test(`newest Copy ${newerRejects ? "failure" : "success"} wins over its older peer`, async () => {
    const h = setup(); const first = h.start("Kopiera länk"), latest = h.start("Kopiera länk");
    if (newerRejects) h.writes[1].reject(new Error("SYNTHETIC_COPY_FAILURE")); else h.writes[1].resolve();
    await h.finish(latest); const message = h.message(), focusCount = h.focused.length + h.selected.length;
    if (newerRejects) h.writes[0].resolve(); else h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE"));
    await h.finish(first);
    assert.equal(h.message(), message); assert.equal(h.focused.length + h.selected.length, focusCount);
  });
}

test("a fresh eligible Copy after refresh still uses current fallback", async () => {
  const h = setup(); await h.refresh(); const field = h.field(); const task = h.start("Kopiera länk");
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(task);
  assert.equal(h.message(), "Markera och kopiera länken i fältet.");
  assert.deepEqual(h.focused, [field]); assert.deepEqual(h.selected, [field]);
});

test("unmounted Copy cannot focus its retained detached field", async () => {
  const h = setup(); const old = h.start("Kopiera länk"); h.unmount();
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await old;
  assert.equal(h.focused.length + h.selected.length, 0);
});


for (const rejected of [false, true]) {
  test(`Copy during pending status still dispatches; ${rejected ? "reject" : "resolve"} cannot steal status feedback`, async () => {
    const h = setup(); const read = h.start("Uppdatera status");
    const copy = h.start("Kopiera länk");
    assert.equal(h.writes.length, 1, "An enabled Copy must still perform its original dispatch");
    if (rejected) h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); else h.writes[0].resolve();
    await h.finish(copy);
    assert.equal(h.focused.length + h.selected.length, 0);
    h.reads[0].resolve({ ok: true, status: status() }); await h.finish(read);
    assert.equal(h.message(), "Statusen är uppdaterad.");
    assert.equal(h.manages.length + h.intents(), 0);
  });
}

test("controlled Copy handler boundary during confirmation preserves dispatch without background focus", async () => {
  const h = setup(); await h.finish(h.start("Rotera länk"));
  // Handler-boundary control only: this is not a user click through a trapped modal.
  const copy = h.start("Kopiera länk");
  assert.equal(h.writes.length, 1);
  h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(copy);
  assert.equal(h.focused.length + h.selected.length, 0);
  assert.equal(h.message(), ""); assert.equal(h.manages.length + h.intents(), 0);
});


async function createWithAutomaticStatusHeld(h: ReturnType<typeof setup>) {
  const task = h.start("Skapa kalenderlänk");
  assert.equal(h.manages.length, 1);
  assert.equal(h.field(), null);
  h.manages[0].resolve({ outcome: "committed", revision: 4, issuedPath: "DISPLAY_B" });
  await microtasks(); h.render();
  assert.equal(h.reads.length, 1);
  assert.ok(h.field(), "Fresh committed result exposes its field while the automatic read is held");
  assert.equal(h.message(), "Arbetar…");
  return { task, field: h.field() };
}

for (const failedRead of [false, true]) {
  for (const copyFirst of [false, true]) {
    for (const deniedCopy of [false, true]) {
      test(`fresh CREATE Copy ${deniedCopy ? "denial" : "success"} ${copyFirst ? "before" : "after"} ${failedRead ? "failed" : "matching"} automatic status retains current feedback`, async () => {
        const h = setup({ initial: status(false, 3), initialState: null });
        const { task, field } = await createWithAutomaticStatusHeld(h);
        const copy = h.start("Kopiera länk");
        assert.equal(h.writes.length, 1, "Enabled Copy still dispatches exactly once");
        const settleCopy = async () => {
          if (deniedCopy) h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE"));
          else h.writes[0].resolve();
          await h.finish(copy);
        };
        const settleRead = async () => {
          h.reads[0].resolve(failedRead ? { ok: false } : { ok: true, status: status() });
          await h.finish(task);
        };

        if (copyFirst) { await settleCopy(); await settleRead(); }
        else { await settleRead(); await settleCopy(); }

        // Existing failed-read append order remains intact; no new message ranking.
        const expected = deniedCopy ? "Markera och kopiera länken i fältet." : "Länken är kopierad.";
        assert.ok(h.message().startsWith(expected));
        assert.equal(h.field(), field, "Same current field must retain its ref identity");
        if (deniedCopy) {
          assert.deepEqual(h.focused, [field]); assert.deepEqual(h.selected, [field]);
        } else assert.equal(h.focused.length + h.selected.length, 0);
        assert.equal(h.reads.length, 1); assert.equal(h.manages.length, 1); assert.equal(h.intents(), 1);
      });
    }
  }
}

for (const replacement of ["revision", "membership"] as const) {
  test(`fresh CREATE ${replacement} replacement still retires an older Copy completion`, async () => {
    const h = setup({ initial: status(false, 3), initialState: null });
    const { task } = await createWithAutomaticStatusHeld(h);
    const copy = h.start("Kopiera länk");
    const current = replacement === "revision" ? status(true, 5) : status(true, 4, "SYNTHETIC_MEMBER_B");
    h.reads[0].resolve({ ok: true, status: current }); await h.finish(task);
    const message = h.message();
    h.writes[0].reject(new Error("SYNTHETIC_COPY_FAILURE")); await h.finish(copy);
    assert.equal(h.message(), message);
    assert.equal(h.focused.length + h.selected.length, 0);
    if (replacement === "revision") assert.equal(h.field(), null);
    // Membership display policy remains #320's independent scope; only old Copy is guarded here.
    assert.equal(h.writes.length, 1); assert.equal(h.reads.length, 1); assert.equal(h.manages.length, 1);
  });
}
