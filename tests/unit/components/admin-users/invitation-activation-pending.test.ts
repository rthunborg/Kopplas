import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/components/admin-users/InviteAcceptanceForm.tsx", import.meta.url), "utf8");

type Node = { type: unknown; props: Record<string, unknown>; key?: unknown };
type Slot = { value: unknown; pending?: boolean; action?: (previous: unknown, form: FormData) => Promise<unknown> };
type Match = { node: Node; ancestors: Node[] };
type Reply = { status: "error" | "success"; message: string };
const authenticated = { phase: "authenticated", status: "success", message: "Checked", revision: 1,
  metadata: { deadline: "2099-01-01T00:00:00Z", status: "current" } };
function held<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => { resolve = settle; });
  return { promise, resolve };
}

/** Actual TSX + hooks-shaped in-memory state. Not React scheduling, DOM or server-action proof. */
function harness(legacy = false) {
  const contexts = new Map<string, Slot[]>();
  let active: Slot[] = []; let index = 0;
  let effects: (() => void)[] = [];
  let acceptCalls = 0; let continuationCalls = 0;
  let acceptReply: () => Promise<Reply> = async () => ({ status: "error", message: "Not accepted" });
  let continuationReply: (form: FormData) => Promise<unknown> = async () => authenticated;
  const slot = (initial: unknown) => {
    const offset = index++; return active[offset] ?? (active[offset] = { value: initial });
  };
  const hooks = {
    useRef: (initial: unknown) => slot({ current: initial }).value,
    useEffect: (effect: () => void, dependencies: readonly unknown[]) => {
      const state = slot(undefined);
      const previous = state.value as readonly unknown[] | undefined;
      if (!previous || dependencies.some((value, offset) => !Object.is(value, previous[offset]))) effects.push(effect);
      state.value = dependencies;
    },
    useState: (initial: unknown) => {
      const state = slot(initial);
      return [state.value, (next: unknown) => { state.value = typeof next === "function" ? (next as (value: unknown) => unknown)(state.value) : next; }];
    },
    useActionState: (action: (previous: unknown, form: FormData) => Promise<unknown>, initial: unknown) => {
      const state = slot(initial); state.action = action;
      return [state.value, async (form: FormData) => {
        state.pending = true;
        try { state.value = await state.action!(state.value, form); }
        finally { state.pending = false; }
      }, state.pending ?? false];
    },
  };
  const jsx = (type: unknown, props: Record<string, unknown>, key?: unknown): Node => ({ type, props, key });
  const imports = (name: string): unknown => {
    if (name === "react") return hooks;
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
    if (name === "next/link") return { __esModule: true, default: (props: Record<string, unknown>) => jsx("a", props) };
    if (name === "@/features/admin-users/actions") return {
      acceptAdminInvitationAction: async () => { acceptCalls += 1; return acceptReply(); },
      continueInvitationAuthenticationAction: async (_previous: unknown, form: FormData) => { continuationCalls += 1; return continuationReply(form); },
    };
    throw new Error(`Unexpected dependency: ${name}`);
  };
  const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const evaluatedModule = { exports: {} as Record<string, unknown> };
  new Function("require", "module", "exports", compiled)(imports, evaluatedModule, evaluatedModule.exports);
  const Root = evaluatedModule.exports[legacy ? "InviteAcceptanceForm" : "InvitationContinuationForm"];
  let props = { membershipId: "member-a", attempt: "attempt-a" };
  let tree: unknown;
  function render(next = props) {
    props = next; effects = []; const used = new Set<string>();
    function expand(value: unknown, path: string): unknown {
      if (Array.isArray(value)) return value.map((child, offset) => expand(child, `${path}/${offset}`));
      if (!value || typeof value !== "object" || !("type" in value)) return value;
      const node = value as Node;
      if (typeof node.type === "function") {
        const identity = `${path}/${node.type.name}:${String(node.key ?? "")}`;
        used.add(identity); active = contexts.get(identity) ?? []; contexts.set(identity, active); index = 0;
        return expand((node.type as (properties: Record<string, unknown>) => unknown)(node.props), identity);
      }
      return { ...node, props: { ...node.props, children: expand(node.props.children, `${path}/${String(node.type)}`) } };
    }
    tree = expand(jsx(Root, props), "root");
    for (const key of contexts.keys()) if (!used.has(key)) contexts.delete(key);
    for (const effect of effects) effect();
    return tree;
  }
  // Recursive calls must never reapply the public root default to an undefined leaf.
  function walkMatches(predicate: (node: Node) => boolean, value: unknown, ancestors: Node[]): Match[] {
    if (Array.isArray(value)) return value.flatMap((child) => walkMatches(predicate, child, ancestors));
    if (!value || typeof value !== "object" || !("type" in value)) return [];
    const node = value as Node;
    return [...(predicate(node) ? [{ node, ancestors }] : []), ...walkMatches(predicate, node.props.children, [...ancestors, node])];
  }
  function matches(predicate: (node: Node) => boolean, value: unknown = tree): Match[] {
    return walkMatches(predicate, value, []);
  }
  const text = (value: unknown): string => Array.isArray(value) ? value.map(text).join("")
    : value && typeof value === "object" && "props" in value ? text((value as Node).props.children)
      : typeof value === "string" ? value : "";
  function form(intent: string | null) {
    const found = matches((node) => node.type === "form").find(({ node }) => {
      const input = matches((child) => child.type === "input" && child.props.name === "intent", node)[0];
      return (input?.node.props.value ?? null) === intent;
    });
    assert.ok(found, `Missing form ${String(intent)}`); return found;
  }
  function submit(match: Match): Promise<void> | null {
    let prevented = false;
    const event = { preventDefault: () => { prevented = true; } };
    for (const parent of match.ancestors) if (typeof parent.props.onSubmitCapture === "function") parent.props.onSubmitCapture(event);
    if (typeof match.node.props.onSubmit === "function") match.node.props.onSubmit(event);
    if (prevented) return null;
    const data = new FormData();
    for (const { node } of matches((node) => node.type === "input", match.node)) {
      if (typeof node.props.name === "string" && typeof node.props.value === "string") data.set(node.props.name, node.props.value);
    }
    return (match.node.props.action as (data: FormData) => Promise<void>)(data);
  }
  function restart() {
    const button = matches((node) => node.type === "button" && node.props.type === "button")[0];
    assert.ok(button); (button.node.props.onClick as () => void)();
  }
  render();
  return { render, matches, form, submit, restart, text: () => text(tree),
    counts: () => ({ acceptCalls, continuationCalls }),
    accept: (reply: () => Promise<Reply>) => { acceptReply = reply; },
    continuation: (reply: (form: FormData) => Promise<unknown>) => { continuationReply = reply; } };
}
async function authenticate(h: ReturnType<typeof harness>) { await h.submit(h.form("existing")); h.render(); }

test("activation blocks inspect and restart both before and after the pending render", async () => {
  const h = harness(); await authenticate(h);
  const pending = held<Reply>(); h.accept(() => pending.promise);
  const inspect = h.form("inspect"); const activation = h.form(null);
  const work = h.submit(activation); assert.ok(work);
  assert.equal(h.submit(inspect), null); h.restart();
  h.render(); assert.ok(h.matches((node) => node.type === "button").every(({ node }) => node.props.disabled === true));
  assert.equal(h.submit(h.form("inspect")), null);
  pending.resolve({ status: "error", message: "Try activation again" }); await work; h.render();
  assert.match(h.text(), /Try activation again/); assert.ok(h.form(null));
  assert.deepEqual(h.counts(), { acceptCalls: 1, continuationCalls: 1 });
});

test("inspect blocks activation and restart, then failure permits recovery", async () => {
  const h = harness(); await authenticate(h);
  const pending = held<unknown>(); h.continuation(() => pending.promise);
  const activation = h.form(null); const work = h.submit(h.form("inspect")); assert.ok(work);
  assert.equal(h.submit(activation), null); h.restart(); h.render();
  assert.ok(h.matches((node) => node.type === "button").every(({ node }) => node.props.disabled === true));
  assert.doesNotMatch(h.text(), /Aktiverar/);
  pending.resolve({ phase: "authenticated", revision: 2, status: "error", message: "Check failed" }); await work; h.render();
  assert.match(h.text(), /Check failed/); assert.throws(() => h.form(null), /Missing form/);
  assert.ok(h.form("inspect")); h.restart(); h.render(); assert.ok(h.form("request"));
  assert.deepEqual(h.counts(), { acceptCalls: 0, continuationCalls: 2 });
});

test("confirmed activation remains terminal for retained handlers and removes competing controls", async () => {
  const h = harness(); await authenticate(h);
  const inspect = h.form("inspect"); const activation = h.form(null);
  h.accept(async () => ({ status: "success", message: "Confirmed activation" }));
  await h.submit(activation);
  assert.equal(h.submit(inspect), null); assert.equal(h.submit(activation), null); h.restart();
  h.render(); assert.match(h.text(), /Confirmed activation/);
  assert.equal(h.matches((node) => node.type === "form" || node.type === "button").length, 0);
  assert.equal(h.matches((node) => node.type === "a" && node.props.href === "/").length, 1);
  assert.deepEqual(h.counts(), { acceptCalls: 1, continuationCalls: 1 });
});

test("restart and changed invitation discard prior activation errors or success", async () => {
  const h = harness(); await authenticate(h);
  await h.submit(h.form(null)); h.render(); assert.match(h.text(), /Not accepted/);
  h.restart(); h.render(); assert.ok(h.form("request")); assert.doesNotMatch(h.text(), /Not accepted/);
  await authenticate(h); h.accept(async () => ({ status: "success", message: "Old success" }));
  await h.submit(h.form(null)); h.render(); assert.match(h.text(), /Old success/);
  h.render({ membershipId: "member-b", attempt: "attempt-b" });
  assert.ok(h.form("request")); assert.doesNotMatch(h.text(), /Old success|Not accepted/);
});

test("legacy entry retains activation fields and resets state for a changed invitation", async () => {
  const h = harness(true); const activation = h.form(null);
  const fields = h.matches((node) => node.type === "input", activation.node);
  assert.deepEqual(fields.map(({ node }) => [node.props.name, node.props.value]), [["membershipId", "member-a"], ["attempt", "attempt-a"]]);
  h.accept(async () => ({ status: "success", message: "Legacy confirmed" }));
  await h.submit(activation); h.render(); assert.match(h.text(), /Legacy confirmed/);
  h.render({ membershipId: "member-a", attempt: "new-attempt" });
  assert.ok(h.form(null)); assert.doesNotMatch(h.text(), /Legacy confirmed/);
});

test("email and OTP forms preserve their native intent, email and code contracts", async () => {
  const h = harness();
  h.continuation(async () => ({ phase: "code", status: "success", message: "Enter code", revision: 1, email: "synthetic@example.test" }));
  await h.submit(h.form("request")); h.render();
  const verify = h.form("verify");
  const code = h.matches((node) => node.type === "input" && node.props.name === "code", verify.node)[0];
  assert.ok(code); assert.equal(code.node.props.pattern, "[0-9]{6,10}");
  assert.equal(code.node.props.autoComplete, "one-time-code"); assert.equal(code.node.props.required, true);
  assert.equal(h.matches((node) => node.type === "input" && node.props.name === "email", verify.node)[0]?.node.props.value, "synthetic@example.test");
  assert.ok(h.form("request")); h.restart(); h.render(); assert.ok(h.form("existing"));
});


test("successful reinspection resets the authenticated activation error for its new revision", async () => {
  const h = harness(); await authenticate(h);
  await h.submit(h.form(null)); h.render(); assert.match(h.text(), /Not accepted/);
  h.continuation(async () => ({ ...authenticated, revision: 2, message: "Fresh inspection" }));
  await h.submit(h.form("inspect")); h.render();
  assert.doesNotMatch(h.text(), /Not accepted/); assert.match(h.text(), /Fresh inspection/);
  assert.ok(h.form(null));
});

test("a retired invitation action cannot display its result in a different invitation", async () => {
  const h = harness(); await authenticate(h);
  const pending = held<Reply>(); h.accept(() => pending.promise);
  const work = h.submit(h.form(null)); assert.ok(work); h.render();
  h.render({ membershipId: "member-b", attempt: "attempt-b" }); assert.ok(h.form("request"));
  pending.resolve({ status: "success", message: "Retired success" }); await work; h.render();
  assert.doesNotMatch(h.text(), /Retired success/); assert.ok(h.form("request"));
});

test("direct server-action bindings preserve native form metadata and keys contain no attempt", () => {
  assert.match(source, /useActionState\(continueInvitationAuthenticationAction, initial\)/);
  assert.equal((source.match(/useActionState\(acceptAdminInvitationAction, INITIAL\)/g) ?? []).length, 2);
  assert.doesNotMatch(source, /useActionState\(async|key=\{[^}]*attempt|JSON\.stringify/);
  assert.match(source, /AuthenticatedInvitationStep key=\{state\.revision\}/);
});
