import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const root = new URL("../../../../src/", import.meta.url);
type Props = Record<string, unknown>;
type Component = (props: Props) => unknown;
type Element = { type: string | symbol | Component; props: Props; key?: unknown };
type View = { type: string; props: Props; children: unknown[] };
type Target = { id: string; due_date: string; note: string | null };
type PanelProps = {
  quoteId: string; quoteVersionId: string; openFollowUp: Target | null;
  onJumpsActiveChange: (active: boolean) => void;
};
type Result = { status: "idle" | "success" | "error"; code: string | null; formError: string | null; targetId: string | null };
type Hook = {
  kind: "state" | "action" | "effect"; value: unknown; pending?: boolean;
  dispatch?: (data: FormData) => void; deps?: readonly unknown[];
  cleanup?: () => void;
};
type Fiber = { type: Component; hooks: Hook[]; alive: boolean; renderAgain: boolean };
type Request = { kind: "complete" | "plan"; fiber: Fiber; hook: Hook; data: Record<string, string> };
const target = (id: string): Target => ({ id, due_date: "2030-01-03", note: "Synthetic server note" });
const success = (targetId: string): Result => ({ status: "success", code: null, formError: null, targetId });
const failure = (): Result => ({ status: "error", code: "SERVER_ERROR", formError: "Syntetiskt tillfälligt fel.", targetId: null });

/** Actual panel, sheet, plan component and action-state module. This small React
 * model supplies keyed component/hook lifetimes, effects and manually settled
 * action state. It is not ReactDOM, a native form reset or a server action run.
 * Dialog/Button and unrelated commands are inert views; all other imports refuse. */
function setup() {
  const fibers = new Map<string, Fiber>();
  const requests: Request[] = [];
  const jumps: boolean[] = [];
  const Fragment = Symbol("fragment");
  let current: Fiber | null = null, cursor = 0, dirty = false;
  let visited = new Set<string>();
  let effects = new Map<Hook, { fiber: Fiber; effect: () => void | (() => void) }>();
  let tree: unknown;
  let props: PanelProps = {
    quoteId: "synthetic-quote", quoteVersionId: "synthetic-version", openFollowUp: target("A"),
    onJumpsActiveChange: active => jumps.push(active),
  };
  const jsx = (type: Element["type"], values: Props | null, key?: unknown): Element => ({ type, props: values ?? {}, key });
  function hook(kind: Hook["kind"], initial: () => unknown) {
    assert.ok(current, "Hooks must belong to a component");
    const fiber = current, index = cursor++;
    const value: Hook = fiber.hooks[index] ?? { kind, value: initial() };
    fiber.hooks[index] = value;
    assert.equal(value.kind, kind);
    return { fiber, value };
  }
  function changed(fiber: Fiber) {
    if (!fiber.alive) return;
    if (current === fiber) fiber.renderAgain = true;
    else dirty = true;
  }
  const React = {
    useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] {
      const { fiber, value } = hook("state", () => typeof initial === "function" ? (initial as () => T)() : initial);
      return [value.value as T, next => {
        if (!fiber.alive) return;
        const result = typeof next === "function" ? (next as (previous: T) => T)(value.value as T) : next;
        if (!Object.is(result, value.value)) { value.value = result; changed(fiber); }
      }];
    },
    useActionState(action: { kind: Request["kind"] }, initial: unknown) {
      const { fiber, value } = hook("action", () => initial);
      value.dispatch ??= (data: FormData) => {
        assert.ok(fiber.alive, "An abandoned form must not dispatch");
        const fields: Record<string, string> = {};
        for (const [name, field] of data.entries()) {
          assert.equal(typeof field, "string"); fields[name] = field as string;
        }
        requests.push({ kind: action.kind, fiber, hook: value, data: fields });
        value.pending = true; changed(fiber);
      };
      return [value.value, value.dispatch, value.pending ?? false];
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const { fiber, value } = hook("effect", () => undefined);
      if (!value.deps || deps.length !== value.deps.length || deps.some((entry, index) => !Object.is(entry, value.deps?.[index]))) {
        value.deps = deps; effects.set(value, { fiber, effect });
      }
    },
  };
  function cleanup(fiber: Fiber) {
    fiber.alive = false;
    for (const value of fiber.hooks) { value.cleanup?.(); value.cleanup = undefined; }
  }
  function renderNode(node: unknown, location: string): unknown {
    if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${location}/${index}`));
    if (!node || typeof node !== "object") return node;
    const element = node as Element;
    if (element.type === Fragment) return renderNode(element.props.children, `${location}/fragment`);
    if (typeof element.type === "function") {
      const id = `${location}|${String(element.key ?? "")}`;
      let fiber = fibers.get(id);
      if (fiber && fiber.type !== element.type) { cleanup(fiber); fibers.delete(id); fiber = undefined; }
      if (!fiber) { fiber = { type: element.type, hooks: [], alive: true, renderAgain: false }; fibers.set(id, fiber); }
      visited.add(id);
      let rendered: unknown, renders = 0;
      do {
        assert.ok(++renders < 15, "Finite render-phase adjustment");
        fiber.renderAgain = false;
        const previous = current; current = fiber; cursor = 0;
        try { rendered = fiber.type(element.props); } finally { current = previous; }
      } while (fiber.renderAgain);
      return renderNode(rendered, `${id}/result`);
    }
    assert.equal(typeof element.type, "string");
    const children = Array.isArray(element.props.children) ? element.props.children : [element.props.children];
    return { type: element.type, props: element.props, children: children.map((child, index) => renderNode(child, `${location}/${index}`)) };
  }
  const actions = {
    completeQuoteFollowUpAction: Object.assign(() => { throw new Error("Actual action invocation refused"); }, { kind: "complete" as const }),
    planQuoteFollowUpAction: Object.assign(() => { throw new Error("Actual action invocation refused"); }, { kind: "plan" as const }),
  };
  const cache = new Map<string, Record<string, unknown>>();
  function load(relative: string): Record<string, unknown> {
    const cached = cache.get(relative); if (cached) return cached;
    assert.ok([
      "components/quotes/FollowUpPanel.tsx", "components/quotes/FollowUpSheet.tsx",
      "components/quotes/PlanFollowUpButton.tsx", "features/quotes/follow-up-action-state.ts",
    ].includes(relative));
    const code = ts.transpileModule(readFileSync(new URL(relative, root), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const holder = { exports: {} as Record<string, unknown> }; cache.set(relative, holder.exports);
    runInNewContext(code, { module: holder, exports: holder.exports, require(name: string) {
      if (name === "react") return React;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment };
      if (name === "@/features/quotes/actions") return actions;
      if (name === "@/features/quotes/follow-up-action-state") return load("features/quotes/follow-up-action-state.ts");
      if (name === "./FollowUpSheet") return load("components/quotes/FollowUpSheet.tsx");
      if (name === "./PlanFollowUpButton") return load("components/quotes/PlanFollowUpButton.tsx");
      if (name === "@/features/quotes/follow-up-dates") return { calendarDayIn: () => "2030-01-02" };
      if (name === "@/components/ui/Button") return { Button: (values: Props) => jsx("button", values) };
      if (name === "@/components/crm/Dialog") return { Dialog: (values: Props) => values.open ? jsx("div", { ...values, "data-synthetic-dialog": true }) : null };
      if (name === "./MarkLostButton") return { MarkLostButton: (values: Props) => jsx("button", { ...values, "data-testid": "synthetic-mark-lost" }) };
      if (name === "./CreateNewVersionButton") return { CreateNewVersionButton: (values: Props) => jsx("button", { ...values, "data-testid": "synthetic-new-version" }) };
      throw new Error("Unapproved follow-up target test import");
    } }, { timeout: 1000 });
    return holder.exports;
  }
  const Panel = load("components/quotes/FollowUpPanel.tsx").FollowUpPanel as Component;
  function render(update: Partial<PanelProps> = {}) {
    props = { ...props, ...update };
    let renders = 0;
    do {
      assert.ok(++renders < 25, "Finite effect settlement");
      dirty = false; visited = new Set(); effects = new Map();
      tree = renderNode(jsx(Panel, props), "root");
      for (const [id, fiber] of fibers) if (!visited.has(id)) { cleanup(fiber); fibers.delete(id); }
      for (const [value, scheduled] of effects) {
        if (!scheduled.fiber.alive) continue;
        value.cleanup?.(); const result = scheduled.effect();
        value.cleanup = typeof result === "function" ? result : undefined;
      }
    } while (dirty);
  }
  function nodes(value: unknown): View[] {
    if (Array.isArray(value)) return value.flatMap(child => nodes(child));
    if (!value || typeof value !== "object") return [];
    const view = value as View;
    return [view, ...view.children.flatMap(child => nodes(child))];
  }
  function find(testId: string) {
    const matching = nodes(tree).filter(view => view.props["data-testid"] === testId);
    assert.equal(matching.length, 1, `One visible ${testId}`); return matching[0];
  }
  const has = (testId: string) => nodes(tree).some(view => view.props["data-testid"] === testId);
  function click(testId: string) {
    const view = find(testId); assert.notEqual(view.props.disabled, true);
    assert.equal(typeof view.props.onClick, "function"); (view.props.onClick as () => void)(); render();
  }
  function change(testId: string, value: string) {
    const view = find(testId); assert.equal(typeof view.props.onChange, "function");
    (view.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } }); render();
  }
  function submit(testId: string): Request {
    const form = find(testId), data = new FormData();
    for (const view of nodes(form)) {
      if (typeof view.props.name === "string" && typeof view.props.value === "string") data.set(view.props.name, view.props.value);
    }
    if (typeof form.props.onSubmit === "function") (form.props.onSubmit as () => void)();
    assert.equal(typeof form.props.action, "function"); (form.props.action as (data: FormData) => void)(data);
    render(); return requests[requests.length - 1];
  }
  function settle(request: Request, result: Result) {
    request.hook.value = result; request.hook.pending = false;
    changed(request.fiber); render();
  }
  function unmount() { for (const fiber of fibers.values()) cleanup(fiber); fibers.clear(); tree = null; }
  render();
  return { render, find, has, click, change, submit, settle, unmount, requests, jumps };
}
function openOutcome(h: ReturnType<typeof setup>, outcome: string) {
  h.click("complete-follow-up-open"); h.change("complete-follow-up-outcome", outcome);
}
function completeA(h: ReturnType<typeof setup>) {
  openOutcome(h, "Synthetic outcome A");
  const request = h.submit("complete-follow-up-form"); h.settle(request, success("A"));
  return request;
}

test("same-target refresh preserves the open draft, but replacing A with B requires a new outcome", () => {
  const h = setup(); openOutcome(h, "Synthetic outcome A");
  h.render({ openFollowUp: { ...target("A"), due_date: "2030-02-01", note: "Refreshed server note" } });
  assert.equal(h.find("complete-follow-up-outcome").props.value, "Synthetic outcome A");
  assert.equal(h.requests.length, 0);

  h.render({ openFollowUp: target("B") });
  assert.equal(h.has("complete-follow-up-form"), false);
  h.click("complete-follow-up-open");
  assert.equal(h.find("complete-follow-up-outcome").props.value, "");
  assert.equal(h.find("complete-follow-up-confirm").props.disabled, true);
  h.change("complete-follow-up-outcome", "Synthetic deliberate outcome B");
  const request = h.submit("complete-follow-up-form");
  assert.deepEqual(request.data, {
    quote_id: "synthetic-quote", quote_version_id: "synthetic-version",
    follow_up_id: "B", outcome: "Synthetic deliberate outcome B",
  });
  assert.equal(h.requests.length, 1); h.unmount();
});

test("same-target pending and returned error retain the same draft and explicit retry payload", () => {
  const h = setup(); openOutcome(h, "Synthetic unchanged intent");
  const first = h.submit("complete-follow-up-form");
  h.render({ openFollowUp: { ...target("A"), note: "New server presentation" } });
  assert.equal(h.find("complete-follow-up-confirm").props.disabled, true);
  assert.equal(h.find("complete-follow-up-outcome").props.value, "Synthetic unchanged intent");
  h.settle(first, failure());
  assert.equal(h.has("complete-follow-up-error"), true);
  assert.equal(h.find("complete-follow-up-outcome").props.value, "Synthetic unchanged intent");
  assert.equal(h.find("complete-follow-up-confirm").props.disabled, false);
  assert.equal(h.requests.length, 1);
  const retry = h.submit("complete-follow-up-form");
  assert.deepEqual(retry.data, first.data); assert.equal(h.requests.length, 2); h.unmount();
});

for (const result of [failure(), success("A")]) {
  test(`late A ${result.status} cannot overwrite B's fresh draft, feedback or jumps`, () => {
    const h = setup(); openOutcome(h, "Synthetic old A intent");
    const request = h.submit("complete-follow-up-form");
    h.render({ openFollowUp: target("B") }); openOutcome(h, "Synthetic B draft");
    assert.equal(h.find("complete-follow-up-confirm").props.disabled, false);
    h.settle(request, result);
    assert.equal(h.find("complete-follow-up-outcome").props.value, "Synthetic B draft");
    assert.equal(h.has("complete-follow-up-error"), false);
    assert.equal(h.has("follow-up-jumps"), false);
    assert.equal(h.jumps[h.jumps.length - 1], false);
    assert.equal(h.requests.length, 1); h.unmount();
  });
}

for (const nullFirst of [false, true]) {
  test(`completion keeps normal next-step choices when null refresh is ${nullFirst ? "before" : "after"} the result`, () => {
    const h = setup(); openOutcome(h, "Synthetic completed outcome");
    const request = h.submit("complete-follow-up-form");
    if (nullFirst) h.render({ openFollowUp: null });
    h.settle(request, success("A"));
    if (!nullFirst) h.render({ openFollowUp: null });
    assert.equal(h.has("follow-up-jumps"), true);
    assert.equal(h.has("synthetic-mark-lost"), true);
    assert.equal(h.has("synthetic-new-version"), true);
    assert.equal(h.jumps[h.jumps.length - 1], true);
    h.click("follow-up-plan-next");
    assert.equal(h.has("plan-follow-up-form"), true);
    assert.equal(h.jumps[h.jumps.length - 1], false);
    h.change("plan-follow-up-due-date", "2030-01-05");
    h.change("plan-follow-up-note", "Synthetic plan draft");
    h.render({ openFollowUp: null });
    assert.equal(h.find("plan-follow-up-note").props.value, "Synthetic plan draft");
    h.unmount(); assert.equal(h.jumps[h.jumps.length - 1], false);
  });
}

test("a previous successful completion cannot obscure a different open target", () => {
  const h = setup(); completeA(h); assert.equal(h.has("follow-up-jumps"), true);
  h.render({ openFollowUp: target("B") });
  assert.equal(h.has("follow-up-jumps"), false);
  assert.equal(h.has("complete-follow-up-open"), true);
  assert.equal(h.jumps[h.jumps.length - 1], false);
  openOutcome(h, "Synthetic new B intent");
  assert.equal(h.find("complete-follow-up-confirm").props.disabled, false); h.unmount();
});

test("replacement during plan-next retires its dialog and ignores the old plan result", () => {
  const h = setup(); completeA(h); h.render({ openFollowUp: null }); h.click("follow-up-plan-next");
  h.change("plan-follow-up-due-date", "2030-01-05");
  h.change("plan-follow-up-note", "Synthetic old plan intent");
  const request = h.submit("plan-follow-up-form"); assert.equal(request.kind, "plan");
  h.render({ openFollowUp: target("B") });
  assert.equal(h.has("plan-follow-up-form"), false);
  openOutcome(h, "Synthetic B survives late planning");
  h.settle(request, success("C"));
  assert.equal(h.find("complete-follow-up-outcome").props.value, "Synthetic B survives late planning");
  assert.equal(h.has("follow-up-jumps"), false); assert.equal(h.requests.length, 2); h.unmount();
});

test("normal successful plan-next returns to a fresh B completion without reviving A success", () => {
  const h = setup(); completeA(h); h.render({ openFollowUp: null }); h.click("follow-up-plan-next");
  h.change("plan-follow-up-due-date", "2030-01-05"); h.change("plan-follow-up-note", "Synthetic next plan");
  const request = h.submit("plan-follow-up-form"); h.settle(request, success("B"));
  h.render({ openFollowUp: target("B") });
  assert.equal(h.has("follow-up-jumps"), false); assert.equal(h.has("plan-follow-up-form"), false);
  h.click("complete-follow-up-open");
  assert.equal(h.find("complete-follow-up-outcome").props.value, "");
  assert.equal(h.find("complete-follow-up-confirm").props.disabled, true); h.unmount();
});

const scopeUpdates: Partial<PanelProps>[] = [
  { quoteVersionId: "synthetic-other-version" }, { quoteId: "synthetic-other-quote" },
];
for (const update of scopeUpdates) {
  test(`quote/version scope isolates the current target when ${Object.keys(update)[0]} changes`, () => {
    const h = setup(); openOutcome(h, "Synthetic scope A intent");
    const request = h.submit("complete-follow-up-form"); h.render(update);
    assert.equal(h.has("complete-follow-up-form"), false);
    h.click("complete-follow-up-open");
    assert.equal(h.find("complete-follow-up-outcome").props.value, "");
    h.settle(request, success("A"));
    assert.equal(h.has("follow-up-jumps"), false);
    assert.equal(h.find("complete-follow-up-confirm").props.disabled, true);
    assert.equal(h.requests.length, 1); h.unmount();
  });
}

test("unmounting active jumps releases the parent's standalone-control suppression", () => {
  const h = setup(); completeA(h);
  assert.equal(h.jumps[h.jumps.length - 1], true);
  h.unmount(); assert.equal(h.jumps[h.jumps.length - 1], false);
});
