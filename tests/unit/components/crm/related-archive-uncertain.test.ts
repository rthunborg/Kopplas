import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/components/crm/ArchiveButton.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  fileName: "ArchiveButton.tsx",
}).outputText;

type Kind = "customer" | "facility" | "contact";
type ActionState = {
  status: "idle" | "error" | "success";
  code: string | null;
  formError: string | null;
  fieldErrors: Readonly<Record<string, string>>;
  values: Readonly<Record<string, string>>;
  targetId: string | null;
};
const INITIAL: ActionState = {
  status: "idle", code: null, formError: null, fieldErrors: {}, values: {}, targetId: null,
};
type Action = (previous: ActionState, data: FormData) => Promise<ActionState | undefined>;
type Node = { type: unknown; props: Record<string, unknown> };
type Props = {
  kind: Kind; id: string; customerId?: string; label: string; confirmMessage: string;
  onArchived: () => void;
  customerView?: { capture(): { isCurrent(): boolean; canContinue(): boolean; setPending(value: boolean): void } };
};
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type ActionHook = {
  value: ActionState; pending: boolean;
  action: (previous: ActionState, data: FormData) => Promise<ActionState>;
  dispatch(data: FormData): Promise<void>;
};

function same(a: readonly unknown[], b: readonly unknown[]) {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (value === null || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join("");
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (typeof value === "object" && "props" in value) return text((value as Node).props.children);
  return String(value);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

// Executes the actual component and its event/action callbacks. React's hook
// slots, effects and pending state are modeled here; this is not DOM/Next proof.
// Every action, session hint and view capability is inert and explicitly injected.
function setup(kind: Kind, action: Action) {
  const slots: unknown[] = [];
  const effects: Array<() => void> = [];
  let cursor = 0;
  let mounted = true;
  let tree: Node;
  let hook!: ActionHook;
  let calls = 0;
  let archived = 0;
  let begun = 0;
  let finished = 0;
  let online = true;
  let safe: "clear" | "blocked" = "clear";
  const payloads: Array<Array<[string, string]>> = [];
  const callback = () => { archived += 1; };
  let props: Props = {
    kind, id: "ROW_A", customerId: "PARENT_A", label: "Arkivera raden",
    confirmMessage: "Bekräfta arkivering.", onArchived: callback,
  };
  const react = {
    useRef<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index] as { current: T };
    },
    useState<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index] as T, (next: T | ((previous: T) => T)) => {
        slots[index] = typeof next === "function" ? (next as (previous: T) => T)(slots[index] as T) : next;
      }] as const;
    },
    useMemo<T>(factory: () => T, deps: readonly unknown[]) {
      const index = cursor++;
      const previous = slots[index] as { value: T; deps: readonly unknown[] } | undefined;
      if (!previous || !same(previous.deps, deps)) slots[index] = { value: factory(), deps };
      return (slots[index] as { value: T }).value;
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const index = cursor++;
      const previous = slots[index] as Effect | undefined;
      if (!previous || !same(previous.deps, deps)) effects.push(() => {
        previous?.cleanup?.();
        const cleanup = effect();
        slots[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
      });
    },
    useActionState(actionCallback: ActionHook["action"], initial: ActionState) {
      const index = cursor++;
      if (!(index in slots)) {
        const entry: ActionHook = {
          value: initial, pending: false, action: actionCallback,
          async dispatch(data) {
            const captured = entry.action;
            const previous = entry.value;
            entry.pending = true;
            render();
            try { entry.value = await captured(previous, data); }
            finally { entry.pending = false; if (mounted) render(); }
          },
        };
        slots[index] = entry;
      }
      hook = slots[index] as ActionHook;
      hook.action = actionCallback;
      return [hook.value, hook.dispatch, hook.pending] as const;
    },
  };
  const inertAction: Action = async (previous, data) => {
    calls += 1;
    payloads.push([...data.entries()].map(([key, value]) => {
      assert.equal(typeof value, "string", "only existing id fields are submitted");
      return [key, String(value)];
    }));
    return action(previous, data);
  };
  const exports: { ArchiveButton?: (props: Props) => Node } = {};
  runInNewContext(compiled, {
    exports, FormData, queueMicrotask,
    navigator: { get onLine() { return online; } },
    window: { sessionStorage: {} },
    require(name: string) {
      if (name === "react") return react;
      if (name === "react-dom") return { flushSync: (run: () => void) => run() };
      if (name === "react/jsx-runtime") return {
        Fragment: "fragment",
        jsx: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
        jsxs: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
      };
      if (name === "@/features/crm/actions") return {
        archiveCustomerAction: inertAction, archiveFacilityAction: inertAction, archiveContactAction: inertAction,
      };
      if (name === "@/features/crm/action-state") return { CRM_ACTION_INITIAL: INITIAL };
      if (name === "./customer-presentation") return {
        customerSubmissionSafety: () => safe,
        beginCustomerSubmission: () => { begun += 1; return safe === "clear"; },
        finishCustomerSubmission: () => { finished += 1; return true; },
      };
      throw new Error("Unapproved component dependency");
    },
  });
  const Component = exports.ArchiveButton;
  assert.ok(Component);
  function render(next: Partial<Props> = {}) {
    props = { ...props, ...next };
    cursor = 0;
    tree = Component!(props);
    for (const effect of effects.splice(0)) effect();
  }
  function button(type: "button" | "submit", label: string) {
    const found = nodes(tree).find(node => node.type === "button" && node.props.type === type && text(node) === label);
    assert.ok(found, `expected ${type} control ${label}`);
    return found;
  }
  function click(label: string) {
    const control = button("button", label);
    assert.notEqual(control.props.disabled, true, "only enabled controls may be clicked");
    (control.props.onClick as () => void)();
    render();
  }
  function submit() {
    const form = nodes(tree).find(node => node.type === "form");
    assert.ok(form, "confirmation form must be open");
    const data = new FormData();
    for (const input of nodes(form).filter(node => node.type === "input")) {
      data.append(String(input.props.name), String(input.props.value));
    }
    return (form.props.action as (data: FormData) => Promise<void>)(data);
  }
  render();
  return {
    render, click, submit, button,
    alerts: () => nodes(tree).filter(node => node.props.role === "alert").map(text).join(" "),
    counts: () => ({ calls, archived, begun, finished }),
    payloads,
    state: () => hook.value,
    forceSubmit: () => hook.dispatch(new FormData()),
    online(value: boolean) { online = value; },
    safety(value: "clear" | "blocked") { safe = value; },
    unmount() {
      mounted = false;
      for (const slot of slots) {
        if (slot && typeof slot === "object" && "cleanup" in slot) (slot as Effect).cleanup?.();
      }
    },
  };
}

for (const kind of ["facility", "contact"] as const) {
  for (const outcome of ["throw", "missing"] as const) {
    test(`${kind}: ${outcome} reply stays unconfirmed across cancel/reopen and same-record refresh`, async () => {
      const view = setup(kind, async () => {
        if (outcome === "throw") throw new Error("synthetic transport loss");
        return undefined;
      });
      view.click("Arkivera");
      await view.submit();
      assert.match(view.alerts(), /resultat är obekräftat/);
      assert.equal(view.button("submit", "Arkivera").props.disabled, true);
      assert.equal(view.counts().calls, 1);
      assert.equal(view.counts().archived, 0);
      assert.deepEqual(view.payloads, [[["id", "ROW_A"], ["customer_id", "PARENT_A"]]]);

      // Handler admission also refuses forged/direct submission, not just clicks.
      await view.forceSubmit();
      view.click("Avbryt");
      assert.match(view.alerts(), /resultat är obekräftat/);
      view.render({ label: "Arkivera samma rad" });
      view.click("Arkivera");
      assert.equal(view.button("submit", "Arkivera").props.disabled, true);
      await view.forceSubmit();
      assert.equal(view.counts().calls, 1);
      view.unmount();
    });
  }

  for (const code of ["SERVER_ERROR", "VALIDATION_FAILED", "PERMISSION_DENIED", "TENANT_ACCESS_DENIED"]) {
    test(`${kind}: resolved ${code} retains existing retry behavior`, async () => {
      const result: ActionState = { ...INITIAL, status: "error", code, formError: "Säkert felmeddelande." };
      const view = setup(kind, async () => result);
      view.click("Arkivera");
      await view.submit();
      assert.equal(view.state(), result);
      assert.equal(view.button("submit", "Arkivera").props.disabled, false);
      assert.doesNotMatch(view.alerts(), /obekräftat/);
      view.click("Avbryt");
      view.click("Arkivera");
      await view.submit();
      assert.equal(view.counts().calls, 2);
      view.unmount();
    });
  }

  test(`${kind}: pending still locks controls and duplicate handler; matching success keeps callback`, async () => {
    const reply = deferred<ActionState>();
    const view = setup(kind, async () => reply.promise);
    view.click("Arkivera");
    const pending = view.submit();
    assert.equal(view.button("submit", "Arkiverar…").props.disabled, true);
    assert.equal(view.button("button", "Avbryt").props.disabled, true);
    await view.forceSubmit();
    assert.equal(view.counts().calls, 1);
    reply.resolve({ ...INITIAL, status: "success", targetId: "ROW_A" });
    await pending;
    assert.equal(view.counts().archived, 1);
    assert.doesNotMatch(view.alerts(), /obekräftat/);
    view.unmount();
  });

  for (const returnsToA of [false, true]) {
    test(`${kind}: late missing reply does not block a replacement${returnsToA ? " A/B/A visit" : " row"}`, async () => {
      const reply = deferred<undefined>();
      const view = setup(kind, async () => reply.promise);
      view.click("Arkivera");
      const pending = view.submit();
      view.render({ id: "ROW_B" });
      if (returnsToA) view.render({ id: "ROW_A" });
      reply.resolve(undefined);
      await pending;
      assert.equal(view.button("submit", "Arkivera").props.disabled, false);
      assert.doesNotMatch(view.alerts(), /obekräftat/);
      assert.equal(view.counts().archived, 0);
      view.unmount();
    });
  }

  test(`${kind}: same-mounted replacement does not inherit a settled uncertainty`, async () => {
    const view = setup(kind, async () => undefined);
    view.click("Arkivera");
    await view.submit();
    assert.equal(view.button("submit", "Arkivera").props.disabled, true);
    view.render({ id: "ROW_B" });
    assert.equal(view.button("submit", "Arkivera").props.disabled, false);
    assert.doesNotMatch(view.alerts(), /obekräftat/);
    view.render({ id: "ROW_A" });
    assert.equal(view.button("submit", "Arkivera").props.disabled, false);
    assert.doesNotMatch(view.alerts(), /obekräftat/);
    await view.submit();
    assert.equal(view.counts().calls, 2);
    view.unmount();
  });

  test(`${kind}: lost reply after unmount never calls success`, async () => {
    const reply = deferred<undefined>();
    const view = setup(kind, async () => reply.promise);
    view.click("Arkivera");
    const pending = view.submit();
    view.unmount();
    reply.resolve(undefined);
    await pending;
    assert.equal(view.counts().archived, 0);
  });
}

test("customer: existing unconfirmed SERVER_ERROR guard and hint remain unchanged", async () => {
  const view = setup("customer", async () => ({ ...INITIAL, status: "error", code: "SERVER_ERROR" }));
  await Promise.resolve();
  view.render();
  view.click("Arkivera");
  await view.submit();
  assert.equal(view.button("submit", "Arkivera").props.disabled, true);
  await view.forceSubmit();
  assert.deepEqual(view.counts(), { calls: 1, archived: 0, begun: 1, finished: 0 });
  view.unmount();
});

test("customer: known-unsent offline attempt does not call an action or acquire hint", async () => {
  const view = setup("customer", async () => { throw new Error("must not dispatch"); });
  await Promise.resolve();
  view.render();
  view.online(false);
  view.click("Arkivera");
  await view.submit();
  assert.match(view.alerts(), /inte skickad/);
  assert.deepEqual(view.counts(), { calls: 0, archived: 0, begun: 0, finished: 0 });
  view.unmount();
});
