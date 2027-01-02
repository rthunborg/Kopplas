import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

// Actual component callbacks/effects with controlled read-only DOM endpoints.
// No DOM/browser, Next Flight, form action or backend qualification is claimed.
const require = createRequire(import.meta.url);
const React = require("react") as typeof import("react");
const runtime = require("react/jsx-runtime");
const ts = require("typescript") as typeof import("typescript");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
type Listener = (event: { target: unknown }) => void;
type Ref = { current: unknown };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
let reading = false, submitting = false, refreshes = 0;
let refs: Ref[] = [], effects: Effect[] = [], refIndex = 0, effectIndex = 0;
let queued: (() => void)[] = [], attached = new Set<Ref>();
let retry: (() => void) | undefined;
const forbidden = () => { throw Error("No business mutation in focus test"); };

function endpoints() {
  const body = {}, button = {}, other = {};
  const listeners = new Map<string, Set<Listener>>();
  let pageFocused = true, focused = 0;
  const doc = {
    body, activeElement: body as unknown,
    hasFocus: () => pageFocused,
    addEventListener: (name: string, handler: Listener) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(handler);
    },
    removeEventListener: (name: string, handler: Listener) => { listeners.get(name)?.delete(handler); },
  };
  const area = { ownerDocument: doc, isConnected: true, contains: (node: unknown) => node === button || node === area };
  const region = {
    ownerDocument: doc, isConnected: false,
    focus: (options: { preventScroll: boolean }) => {
      assert.deepEqual(options, { preventScroll: true }); focused++; doc.activeElement = region;
    },
  };
  return { body, button, other, doc, area, region,
    emit: (name: string, target: unknown) => {
      if (name === "focusin") doc.activeElement = target;
      for (const handler of [...(listeners.get(name) ?? [])]) handler({ target });
    },
    setPageFocused: (value: boolean) => { pageFocused = value; },
    focusCount: () => focused,
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}
let dom = endpoints();

function jsx(type: unknown, props: Record<string, unknown>, key?: unknown) {
  const ref = props?.ref as Ref | undefined;
  if (ref && type === "span") { ref.current = dom.area; attached.add(ref); }
  if (ref && type === "div" && props.role === "group") {
    assert.equal(props.tabIndex, -1); assert.equal(props["aria-labelledby"], "resource-schedule-heading");
    ref.current = dom.region; attached.add(ref);
  }
  return runtime.jsx(type, props, key);
}
function load(path: string): Record<string, unknown> {
  const code = ts.transpileModule(readFileSync(new URL("../../../../src/" + path, import.meta.url), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    if (name === "react" && path.includes("UserDetailPanel")) return { ...React,
      useRef: (initial: unknown) => { const index = refIndex++; return refs[index] ?? (refs[index] = { current: initial }); },
      useEffect: (fn: () => void | (() => void), deps: readonly unknown[]) => {
        const index = effectIndex++, previous = effects[index];
        if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) queued.push(() => {
          previous?.cleanup?.(); const cleanup = fn(); effects[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
        });
      },
      useTransition: () => [reading, (fn: () => void) => fn()],
      useActionState: () => [{ status: "idle" }, forbidden, submitting],
    };
    if (name === "react/jsx-runtime") return { ...runtime, jsx, jsxs: jsx };
    if (name === "next/navigation") return { useRouter: () => ({ refresh: () => { refreshes++; } }) };
    if (name === "next/link") return { __esModule: true, default: (props: Record<string, unknown>) => {
      const { onNavigate, ...anchor } = props; void onNavigate; return React.createElement("a", anchor);
    } };
    if (name === "@/features/admin-users/actions") return { lifecycleAdminUserAction: forbidden };
    if (name === "@/features/admin-users/action-state") return { ADMIN_USERS_INITIAL: { status: "idle" }, operationIdForAdminUsersSubmit: forbidden };
    if (name === "@/components/resources/PersonSchedulePanel") return { PersonSchedulePanel: () => React.createElement("h2", { id: "resource-schedule-heading" }, "Arbetstid och kapacitet") };
    if (name === "@/components/ui/Button") {
      const { Button } = load("components/ui/Button.tsx") as { Button: import("react").ComponentType<Record<string, unknown>> };
      return { Button: (props: Record<string, unknown>) => {
        if (props.type === "button" && props.children === "Försök läsa arbetstid igen") retry = props.onClick as () => void;
        return React.createElement(Button, props);
      } };
    }
    if (name === "@/components/ui/NavigationPendingHint") return { PendingHint: () => null };
    return require(name);
  };
  new Function("require", "module", "exports", code)(imports, result, result.exports);
  return result.exports;
}
const { UserDetailPanel } = load("components/admin-users/UserDetailPanel.tsx") as { UserDetailPanel: import("react").ComponentType<Record<string, unknown>> };
function render(error: string | null, membershipId = "same-member") {
  refIndex = 0; effectIndex = 0; retry = undefined; const previous = attached; attached = new Set();
  const html = renderToStaticMarkup(React.createElement(UserDetailPanel, {
    detail: { id: membershipId, email: "synthetic", status: "active", roles: [], effectivePermissions: [], events: [] },
    resource: { error, profile: null, defaultSchedule: [], workRoles: [] },
  }));
  for (const ref of previous) if (!attached.has(ref)) ref.current = null;
  dom.area.isConnected = error !== null; dom.region.isConnected = error === null;
  for (const effect of queued.splice(0)) effect();
  return html;
}
function reset() {
  for (const effect of effects) effect?.cleanup?.();
  refs = []; effects = []; queued = []; attached = new Set(); dom = endpoints();
  reading = false; submitting = false; refreshes = 0;
}
function start() {
  reset(); render("read failure"); dom.doc.activeElement = dom.button;
  assert.ok(retry); retry(); retry(); assert.equal(refreshes, 1);
  reading = true; render("read failure"); assert.equal(dom.focusCount(), 0);
}
function recover(membershipId = "same-member") {
  dom.doc.activeElement = dom.body; reading = false; render(null, membershipId);
}

test("owned keyboard retry focuses only the recovered region after success", () => {
  start(); assert.equal(dom.listenerCount(), 2); recover();
  assert.equal(dom.focusCount(), 1); assert.equal(dom.doc.activeElement, dom.region); assert.equal(dom.listenerCount(), 0);
  render(null); assert.equal(dom.focusCount(), 1);
});
test("moving to Orsak or any outside control cancels ownership even if it later blurs", () => {
  start(); dom.emit("focusin", dom.other); assert.equal(dom.listenerCount(), 0); recover(); assert.equal(dom.focusCount(), 0);
});
test("outside pointer including a nonfocusable body cancels recovery focus", () => {
  start(); dom.emit("pointerdown", dom.body); recover(); assert.equal(dom.focusCount(), 0);
});
test("failure retains retry focus; background success never pulls foreground focus", () => {
  start(); reading = false; render("read failure"); assert.equal(dom.focusCount(), 0); assert.equal(dom.listenerCount(), 0);
  start(); dom.setPageFocused(false); recover(); assert.equal(dom.focusCount(), 0); assert.equal(dom.listenerCount(), 0);
});
test("new membership, mutation-pending guard and unmount retire ownership without focus", () => {
  start(); recover("other-member"); assert.equal(dom.focusCount(), 0);
  start(); submitting = true; render("read failure"); submitting = false; recover(); assert.equal(dom.focusCount(), 0);
  start(); for (const effect of effects) effect?.cleanup?.(); assert.equal(dom.listenerCount(), 0); recover(); assert.equal(dom.focusCount(), 0);
});
test("programmatic retry while another control owns focus cannot claim focus", () => {
  reset(); render("read failure"); dom.doc.activeElement = dom.other; assert.ok(retry); retry();
  reading = true; render("read failure"); recover(); assert.equal(refreshes, 1); assert.equal(dom.focusCount(), 0);
});
