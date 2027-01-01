import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Feedback = {
  status: "idle" | "success" | "error";
  message: string;
  retryWithNewOperation?: boolean;
};
type View = { type: unknown; props: Record<string, unknown> };
type StateSetter = (value: unknown) => void;

const source = readFileSync(
  new URL("../../../../src/components/admin-users/UsersPage.tsx", import.meta.url),
  "utf8",
);
const actionStateSource = readFileSync(
  new URL("../../../../src/features/admin-users/action-state.ts", import.meta.url),
  "utf8",
);

// Execute the actual view and pure operation helper, with closed inert imports.
// Hooks model successive renders and deferred results; this is not a DOM, native
// form submission, React scheduling, Dialog focus, or server-action test.
function evaluate(code: string, imports: Record<string, unknown>, crypto: object) {
  const fixture = { exports: {} as Record<string, unknown> };
  runInNewContext(ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText, {
    module: fixture,
    exports: fixture.exports,
    crypto,
    require: (name: string) => {
      assert.ok(Object.hasOwn(imports, name), "Only explicit inert imports are allowed");
      return imports[name];
    },
  }, { timeout: 1_000 });
  return fixture.exports;
}

function all(value: unknown): View[] {
  if (Array.isArray(value)) return value.flatMap(all);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as View;
  return [node, ...all(node.props.children)];
}

function only(tree: unknown, predicate: (node: View) => boolean): View {
  const matches = all(tree).filter(predicate);
  assert.equal(matches.length, 1);
  const match = matches[0];
  assert.ok(match);
  return match;
}

function button(tree: unknown, label: string) {
  return only(tree, node => node.type === "button" && node.props.children === label);
}

function feedback(dialog: View) {
  return all(dialog.props.children).filter(node => node.type === "p"
    && (node.props.role === "status" || node.props.role === "alert"));
}

function harness() {
  const slots: unknown[] = [];
  const dispatched: FormData[] = [];
  const effects: (() => void)[] = [];
  let cursor = 0;
  let pending = false;
  let generated = 0;
  let refreshes = 0;
  const crypto = { randomUUID: () => `synthetic-operation-${++generated}` };
  const stateModule = evaluate(actionStateSource, {}, crypto);
  let result = stateModule.ADMIN_USERS_INITIAL as Feedback;
  const unusedAction = () => { throw new Error("No real invitation action may run"); };
  const useState = (initial: unknown): [unknown, StateSetter] => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], value => {
      slots[index] = typeof value === "function"
        ? (value as (previous: unknown) => unknown)(slots[index])
        : value;
    }];
  };
  const jsx = (type: unknown, props: Record<string, unknown>): View => ({ type, props });
  const viewModule = evaluate(source, {
    react: {
      useState,
      useActionState: (action: unknown, initial: unknown) => {
        assert.equal(action, unusedAction);
        assert.equal(initial, stateModule.ADMIN_USERS_INITIAL);
        return [result, (form: FormData) => {
          dispatched.push(form);
          pending = true;
        }, pending];
      },
      // These additional inert hooks permit the unchanged #243 composition.
      useRef: (initial: unknown) => useState({ current: initial })[0],
      useEffect: (effect: () => void) => effects.push(effect),
      useTransition: () => [false, (run: () => void) => run()],
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "next/link": { default: "Link" },
    "next/navigation": { useRouter: () => ({ refresh: () => { refreshes++; } }) },
    "@/components/crm/Dialog": { Dialog: "Dialog" },
    "@/components/ui/NavigationPendingHint": { NavigationPendingHint: "Hint" },
    "@/features/admin-users/actions": { inviteAdminUserAction: unusedAction },
    "@/features/admin-users/action-state": stateModule,
  }, crypto);
  const UsersPage = viewModule.UsersPage as (props: unknown) => View;
  const render = (loadError: string | null = null) => {
    cursor = 0;
    effects.length = 0;
    const tree = UsersPage({
      rows: [],
      catalogue: { roles: [{ role: "synthetic-role", label: "Synthetic role" }] },
      loadError,
    });
    effects.forEach(effect => effect());
    return tree;
  };
  const dialog = (tree: View) => only(tree, node => node.type === "Dialog");
  const operation = (tree: View) => only(dialog(tree).props.children,
    node => node.type === "input" && node.props.name === "operationId").props.value;
  const click = (node: View) => (node.props.onClick as () => void)();
  const open = () => {
    click(button(render(), "Bjud in användare"));
    const tree = render();
    assert.equal(dialog(tree).props.open, true);
    return tree;
  };
  const close = (tree: View) => {
    assert.equal(dialog(tree).props.busy, false);
    (dialog(tree).props.onClose as () => void)();
    assert.equal(dialog(render()).props.open, false);
  };
  const submit = (tree: View) => {
    const form = only(dialog(tree).props.children, node => node.type === "form");
    const data = new FormData();
    data.set("operationId", operation(tree) as string);
    data.set("email", "synthetic@example.invalid");
    data.set("roles", "synthetic-role");
    (form.props.action as (data: FormData) => void)(data);
    assert.equal(dispatched.at(-1), data);
    assert.equal(data.get("email"), "synthetic@example.invalid");
    assert.equal(data.getAll("roles").join(), "synthetic-role");
    return data;
  };
  return {
    render, dialog, operation, open, close, submit, click,
    dispatches: () => dispatched.length,
    refreshes: () => refreshes,
    settle: (next: Feedback) => { result = next; pending = false; },
  };
}

const outcomes: readonly Feedback[] = [
  { status: "success", message: "Inbjudan har förberetts." },
  { status: "error", message: "Ange e-post och minst en roll." },
  { status: "error", message: "Inbjudan kunde inte genomföras." },
  { status: "error", message: "Leveransen är oklar. Försök igen för att kontrollera den tidigare åtgärden." },
  { status: "error", message: "Leveransen är oklar och kunde inte kontrolleras. Försök igen för att kontrollera den tidigare åtgärden." },
  { status: "error", message: "Leveransen är fortfarande oklar efter kontroll. Du kan nu skicka en ny inbjudan.", retryWithNewOperation: true },
];

for (const [index, outcome] of outcomes.entries()) {
  test(`invitation outcome ${index + 1} stays current but is withheld on reopening and the next pending attempt`, () => {
    const h = harness();
    let tree = h.open();
    assert.equal(feedback(h.dialog(tree)).length, 0);
    h.submit(tree);
    h.settle(outcome);
    tree = h.render();
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, outcome.message);
    assert.equal(feedback(h.dialog(tree))[0]?.props.role,
      outcome.status === "error" ? "alert" : "status");
    const firstOperation = h.operation(tree);

    // Same component identity and current action-result identity on a prop redraw.
    tree = h.render("Synthetic unrelated directory read failure");
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, outcome.message);
    assert.equal(h.operation(tree), firstOperation);
    assert.equal(h.dispatches(), 1);
    h.close(tree);
    tree = h.open();
    assert.notEqual(h.operation(tree), firstOperation);
    assert.equal(feedback(h.dialog(tree)).length, 0);
    assert.equal(h.dispatches(), 1);

    h.submit(tree);
    tree = h.render();
    assert.equal(h.dialog(tree).props.busy, true);
    assert.equal(button(h.dialog(tree).props.children, "Skickar…").props.disabled, true);
    assert.equal(feedback(h.dialog(tree)).length, 0);
    assert.equal(h.dispatches(), 2);

    // A genuinely new result may have identical text; do not suppress by text.
    h.settle({ ...outcome });
    tree = h.render();
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, outcome.message);
    assert.equal(feedback(h.dialog(h.render()))[0]?.props.children, outcome.message);
    assert.equal(h.dialog(tree).props.busy, false);
    assert.equal(button(h.dialog(tree).props.children, "Skicka inbjudan").props.disabled, false);
    assert.equal(h.dispatches(), 2);
    assert.equal(h.refreshes(), 0);
  });
}

test("idle reopen is clean and keeps the original form fields and explicit-only dispatch", () => {
  const h = harness();
  let tree = h.open();
  const firstOperation = h.operation(tree);
  const email = only(h.dialog(tree).props.children,
    node => node.type === "input" && node.props.name === "email");
  assert.equal(email.props.type, "email");
  assert.equal(email.props.required, true);
  assert.equal(email.props.value, undefined);
  assert.equal(only(h.dialog(tree).props.children,
    node => node.type === "input" && node.props.name === "roles").props.type, "checkbox");
  h.close(tree);
  tree = h.open();
  assert.notEqual(h.operation(tree), firstOperation);
  assert.equal(feedback(h.dialog(tree)).length, 0);
  assert.equal(h.dispatches(), 0);
  assert.equal(h.refreshes(), 0);
});

for (const observed of [false, true]) {
  test(`same-open uncertain retry ${observed ? "rotates after reconciliation" : "retains its operation"}`, () => {
    const h = harness();
    let tree = h.open();
    const operation = h.operation(tree);
    h.submit(tree);
    h.settle({ status: "error", message: "Synthetic uncertainty", retryWithNewOperation: observed });
    tree = h.render();
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, "Synthetic uncertainty");
    const retry = h.submit(tree);
    tree = h.render();
    assert.equal(h.dialog(tree).props.busy, true);
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, "Synthetic uncertainty");
    if (observed) assert.notEqual(retry.get("operationId"), operation);
    else assert.equal(retry.get("operationId"), operation);
    assert.equal(h.operation(tree), retry.get("operationId"));
    assert.equal(h.dispatches(), 2);
    h.settle({ status: "success", message: "Inbjudan har förberetts." });
    tree = h.render();
    assert.equal(h.dialog(tree).props.busy, false);
    assert.equal(feedback(h.dialog(tree))[0]?.props.children, "Inbjudan har förberetts.");
    assert.equal(h.operation(tree), retry.get("operationId"));
    assert.equal(h.dispatches(), 2);
  });
}
