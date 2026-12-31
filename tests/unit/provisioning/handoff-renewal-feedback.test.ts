import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Result = {
  status: "idle" | "success" | "error";
  message: string;
  approvalHandle?: string;
  reconciliationHandle?: string;
  confirmation?: object;
};
type Name = "reconcile" | "retry" | "reconciledRetry" | "preview" | "approval";
type Props = {
  tenantId: string;
  requiresReconciliation: boolean;
  canRetry: boolean;
  requiresFreshApproval: boolean;
};
type Node = { type: unknown; props: Record<string, unknown> };
type SubmitEvent = { defaultPrevented: boolean; preventDefault(): void };
const names: Name[] = ["reconcile", "retry", "reconciledRetry", "preview", "approval"];
const handleA = "A".repeat(24);
const handleB = "B".repeat(24);
const genericError = "Åtgärden kunde inte genomföras.";
const accepted = (): Result => ({ status: "success", message: "Inbjudan har hanterats." });
const denied = (): Result => ({ status: "error", message: genericError });
const preview = (handle: string): Result => ({
  status: "success",
  message: "Förhandsgranskningen är klar.",
  approvalHandle: handle,
  confirmation: { label: "Synthetic renewal confirmation" },
});

function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(text).join("");
  if (value && typeof value === "object" && "props" in value) {
    return text((value as Node).props.children);
  }
  return "";
}

/**
 * Execute only the real component and pure initial-state module. React hooks,
 * JSX and server-action references are inert seams; no action is ever invoked.
 * Submit models capture/bubble and native disabled controls, not ReactDOM's
 * action transport, a cookie, a grant, or any actual authorization result.
 */
function setup(overrides: Partial<Props> = {}) {
  const initialExports: { OPERATOR_CONSOLE_INITIAL?: Result } = {};
  function compile(relative: string): string {
    return ts.transpileModule(readFileSync(path.join(process.cwd(), relative), "utf8"), {
      fileName: relative,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
  }
  runInNewContext(compile("src/features/operator-console/action-state.ts"), {
    module: { exports: initialExports }, exports: initialExports,
    require: (name: string) => assert.fail(`Unadmitted state import: ${name}`),
  });
  const initial = initialExports.OPERATOR_CONSOLE_INITIAL!;
  assert.equal(initial.status, "idle");
  const outcomes = Object.fromEntries(names.map(name => [name, { value: initial, pending: false }])) as
    Record<Name, { value: Result; pending: boolean }>;
  const dispatchers = Object.fromEntries(names.map(name => [name, () => {
    assert.fail(`Server action must not run: ${name}`);
  }])) as Record<Name, () => never>;
  const serverAction = () => assert.fail("Operational action import must remain inert");
  const actions = {
    reconcileOperatorFirstAdminInviteAction: serverAction,
    retryOperatorFirstAdminInviteForTenantAction: serverAction,
    retryReconciledOperatorFirstAdminInviteAction: serverAction,
    previewOperatorInviteRenewalAction: serverAction,
    approveOperatorInviteRenewalAction: serverAction,
  };
  const stateSlots: unknown[] = [];
  const refSlots: { current: unknown }[] = [];
  const effectSlots: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let actionIndex = 0, stateIndex = 0, refIndex = 0, effectIndex = 0;
  let scheduledEffects: (() => void)[] = [];
  const react = {
    useActionState: () => {
      const name = names[actionIndex++];
      assert.ok(name, "All action hooks remain at the outer level");
      return [outcomes[name].value, dispatchers[name], outcomes[name].pending];
    },
    useState: (value: unknown) => {
      const index = stateIndex++;
      if (!(index in stateSlots)) stateSlots[index] = typeof value === "function" ? value() : value;
      return [stateSlots[index], (next: unknown) => {
        stateSlots[index] = typeof next === "function" ? next(stateSlots[index]) : next;
      }];
    },
    useRef: (value: unknown) => {
      const index = refIndex++;
      return refSlots[index] ??= { current: value };
    },
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      const index = effectIndex++;
      const previous = effectSlots[index];
      const changed = !previous || !deps || !previous.deps
        || deps.length !== previous.deps.length
        || deps.some((value, i) => !Object.is(value, previous.deps![i]));
      if (changed) scheduledEffects.push(() => {
        previous?.cleanup?.();
        const cleanup = effect();
        effectSlots[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
      });
    },
  };
  const jsx = (type: unknown, props: Record<string, unknown>): Node => ({ type, props });
  const confirmationComponent = () => null;
  const componentExports: { HandoffRecovery?: (props: Props) => Node } = {};
  runInNewContext(compile("src/components/operator-console/HandoffRecovery.tsx"), {
    module: { exports: componentExports }, exports: componentExports,
    require: (name: string) => {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: Symbol("Fragment") };
      if (name === "@/features/operator-console/actions") return actions;
      if (name === "@/features/operator-console/action-state") return initialExports;
      if (name === "./ProvisioningConfirmation") return { ProvisioningConfirmation: confirmationComponent };
      return assert.fail(`Unadmitted component import: ${name}`);
    },
  });
  let props: Props = {
    tenantId: "synthetic-tenant",
    requiresReconciliation: false,
    canRetry: false,
    requiresFreshApproval: true,
    ...overrides,
  };
  let tree: Node;
  const submitted: { name: Name; fields: Record<string, unknown> }[] = [];
  function render(next: Partial<Props> = {}) {
    props = { ...props, ...next };
    actionIndex = stateIndex = refIndex = effectIndex = 0;
    scheduledEffects = [];
    tree = componentExports.HandoffRecovery!(props);
    assert.equal(actionIndex, 5, "Do not remount or drop an existing action hook");
    for (const effect of scheduledEffects) effect();
    return tree;
  }
  function form(label: string): Node | undefined {
    return nodes(tree).find(node => node.type === "form"
      && nodes(node.props.children).some(child => child.type === "button" && text(child) === label));
  }
  function submit(label: string, useCachedForm?: Node): boolean {
    const selected = useCachedForm ?? form(label);
    assert.ok(selected, `Missing existing form: ${label}`);
    const button = nodes(selected.props.children).find(node => node.type === "button")!;
    // The cached-form case deliberately tests the same-render capture guard.
    if (!useCachedForm && button.props.disabled) return false;
    const event: SubmitEvent = {
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    const capture = tree.props.onSubmitCapture as ((event: SubmitEvent) => void) | undefined;
    capture?.(event);
    const onSubmit = selected.props.onSubmit as ((event: SubmitEvent) => void) | undefined;
    onSubmit?.(event);
    if (event.defaultPrevented) return false;
    const name = names.find(name => selected.props.action === dispatchers[name]);
    assert.ok(name, "Keep the existing useActionState dispatcher as form.action");
    const fields = Object.fromEntries(nodes(selected.props.children)
      .filter(node => node.props.name !== undefined)
      .map(node => [String(node.props.name), node.props.value]));
    submitted.push({ name, fields });
    return true;
  }
  function finish(name: Name, value: Result) {
    outcomes[name] = { value, pending: false };
    render();
  }
  function start(name: Name) {
    outcomes[name].pending = true;
    render();
  }
  render();
  return {
    outcomes, submitted, render, form, submit, finish, start,
    all: () => nodes(tree),
    busy: () => tree.props["aria-busy"],
    visible: () => text(tree),
    messages: () => nodes(tree).filter(node => node.props.role === "status" || node.props.role === "alert"),
    confirmation: () => nodes(tree).find(node => node.type === confirmationComponent),
  };
}

const previewLabel = "Förhandsgranska ny inbjudan";
const approvalLabel = "Godkänn ny inbjudan";

function ready() {
  const h = setup();
  h.finish("preview", preview(handleA));
  return h;
}

function approvalError() {
  const h = ready();
  assert.equal(h.submit(approvalLabel), true);
  h.start("approval");
  h.finish("approval", denied());
  assert.equal(h.visible().includes(genericError), true);
  return h;
}

test("a fresh preview clears old approval feedback without changing the new hidden ticket", () => {
  const h = approvalError();
  assert.equal(h.submit(previewLabel), true);
  h.render();
  assert.equal(h.visible().includes(genericError), false, "Clear feedback as the new preview is requested");
  h.start("preview");
  assert.equal(h.messages().length, 0, "Do not announce stale success or error while pending");
  h.finish("preview", preview(handleB));
  assert.equal(h.visible().includes(genericError), false, "Old rejection must not describe a new preview");
  assert.equal(h.confirmation()?.props.confirmation, h.outcomes.preview.value.confirmation);
  assert.equal(h.submit(approvalLabel), true);
  assert.deepEqual(h.submitted.at(-1), {
    name: "approval", fields: { approvalHandle: handleB, explicitApproval: "true" },
  });
  assert.equal(h.visible().includes(handleA) || h.visible().includes(handleB), false);
});

test("confirmed approval survives same-preview cookie props and permits explicit replay rejection", () => {
  const h = ready();
  assert.equal(h.submit(approvalLabel), true);
  h.start("approval");
  h.render({ requiresFreshApproval: false, canRetry: true });
  assert.ok(h.all().filter(node => node.type === "button").every(node => node.props.disabled));
  h.finish("approval", accepted());
  assert.equal(h.visible().includes("Inbjudan har hanterats."), true);
  h.render({ requiresFreshApproval: false, canRetry: true });
  assert.equal(h.visible().includes("Inbjudan har hanterats."), true);

  // This second explicit submission is required by the existing E2E contract.
  assert.equal(h.submit(approvalLabel), true);
  assert.deepEqual(h.submitted.map(row => row.fields), [
    { approvalHandle: handleA, explicitApproval: "true" },
    { approvalHandle: handleA, explicitApproval: "true" },
  ]);
  h.render();
  assert.equal(h.visible().includes("Inbjudan har hanterats."), false);
  h.start("approval");
  h.finish("approval", denied());
  assert.equal(h.visible().includes(genericError), true);
  assert.equal(h.visible().includes("Inbjudan har hanterats."), false);
  assert.equal(h.submitted.length, 2, "No automatic replay");
});

for (const name of names) {
  test(`${name} pending locks all renewal controls and suppresses stale feedback`, () => {
    const h = approvalError();
    h.finish("reconcile", {
      status: "success", message: "Synthetic checked status", reconciliationHandle: "synthetic-reconciliation",
    });
    h.render({ requiresReconciliation: true });
    h.start(name);
    const buttons = h.all().filter(node => node.type === "button");
    assert.equal(buttons.length, 3);
    assert.equal(h.busy(), true);
    assert.ok(buttons.every(node => node.props.disabled === true));
    assert.equal(h.messages().length, 0);
    assert.equal(h.submit(previewLabel), false);
    assert.equal(h.submit(approvalLabel), false);
    assert.equal(h.submit("Kontrollera status"), false);
    assert.equal(h.submitted.length, 1);
  });
}

test("same-render competing forms cannot queue a second action; result-only completion releases the gate", () => {
  const h = ready();
  const cachedPreview = h.form(previewLabel)!;
  assert.equal(h.submit(approvalLabel), true);
  assert.equal(h.submit(previewLabel, cachedPreview), false);
  assert.equal(h.submitted.length, 1);
  h.render();
  assert.equal(h.submit(previewLabel, cachedPreview), false);

  // A fast completed response may arrive without an intervening pending paint.
  h.finish("approval", denied());
  assert.equal(h.submit(previewLabel), true);
  h.finish("preview", preview(handleB));
  assert.equal(h.submitted.length, 2);
});

test("failed preview preserves its own generic error and a deliberate new-preview path", () => {
  const h = approvalError();
  assert.equal(h.submit(previewLabel), true);
  h.start("preview");
  h.finish("preview", denied());
  assert.equal(h.messages().length, 1);
  assert.equal(text(h.messages()[0]), genericError);
  assert.equal(h.form(approvalLabel), undefined);
  assert.equal(h.confirmation(), undefined);
  assert.equal(h.submit(previewLabel), true);
  h.start("preview");
  h.finish("preview", preview(handleB));
  assert.equal(h.visible().includes(genericError), false);
  assert.ok(h.form(approvalLabel));
});

test("failed new preview cannot widen renewal eligibility after server props change", () => {
  const h = ready();
  assert.equal(h.submit(approvalLabel), true);
  h.start("approval");
  h.finish("approval", accepted());
  h.render({ requiresFreshApproval: false, canRetry: true });
  assert.equal(h.submit(previewLabel), true);
  h.start("preview");
  h.finish("preview", denied());
  assert.equal(h.visible().includes("Inbjudan har hanterats."), false);
  assert.equal(h.form(approvalLabel), undefined);
  assert.equal(h.form(previewLabel), undefined);
  assert.equal(h.confirmation(), undefined);
  assert.equal(h.all().filter(node => node.props.name === "approvalHandle").length, 0);
  assert.ok(h.form("Försök igen"), "Only the existing server-eligible legacy branch remains");

  h.render({ canRetry: false });
  assert.equal(h.form("Försök igen"), undefined);
  assert.equal(h.all().filter(node => node.type === "form").length, 0);
});

test("reconciliation and legacy retry eligibility and hidden contracts remain unchanged", () => {
  const h = setup({ requiresReconciliation: true });
  assert.equal(h.form(previewLabel), undefined);
  assert.equal(h.form(approvalLabel), undefined);
  assert.equal(h.submit("Kontrollera status"), true);
  h.start("reconcile");
  h.finish("reconcile", {
    status: "success", message: "Synthetic checked status", reconciliationHandle: "synthetic-reconciliation",
  });
  assert.ok(h.form(previewLabel));
  assert.equal(h.form(approvalLabel), undefined);
  assert.equal(h.all().filter(node => node.type === "input").length, 0);

  const retry = setup({ requiresFreshApproval: false, canRetry: true });
  assert.equal(retry.submit("Försök igen"), true);
  assert.deepEqual(retry.submitted, [{ name: "retry", fields: {} }]);
  const reconciled = setup({ requiresFreshApproval: false, requiresReconciliation: true });
  reconciled.finish("reconcile", {
    status: "success", message: "Synthetic checked status", reconciliationHandle: "synthetic-reconciliation",
  });
  assert.equal(reconciled.submit("Försök igen"), true);
  assert.deepEqual(reconciled.submitted, [{
    name: "reconciledRetry", fields: { reconciliationHandle: "synthetic-reconciliation" },
  }]);
});
