import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as ts from "typescript";
import type { OperatorPreviewState } from "@/features/operator-console/actions";

interface Node { type: unknown; props: Record<string, unknown>; key?: unknown }
const node = (type: unknown, props: Record<string, unknown> | null, key?: unknown): Node => ({ type, props: props ?? {}, key });
const Fragment = Symbol("fragment");
const fields = ["legalName", "organizationNumber", "contractStartDate", "firstAdminName", "firstAdminEmail"] as const;
const initialValues = {
  legalName: "Synthetic company", organizationNumber: "synthetic-organization", contractStartDate: "2026-12-01",
  firstAdminName: "Synthetic Admin", firstAdminEmail: "admin@example.test",
};
const initial: OperatorPreviewState = { status: "idle", message: "" };
function preview(handle = "OPAQUE_SYNTHETIC_A"): OperatorPreviewState {
  return { status: "success", message: "Förhandsgranskningen är klar.", approvalHandle: handle, confirmation: {
    legalName: "Synthetic company", normalizedIdentity: "SYNTHETIC_IDENTITY", contractStartDate: "2026-12-01",
    subscriptionPlan: "synthetic", subscriptionStatus: "active", includedUsers: 5, additionalUserPriceOre: 12500,
    firstAdminName: "Synthetic Admin", firstAdminEmail: "admin@example.test",
    baseline: { id: "synthetic-baseline", version: 1, contentHash: "SYNTHETIC_NOT_AN_ATTESTATION" },
    proposedAction: "CREATE", warnings: [],
  } };
}
type Kind = "preview" | "approval";
type ActionSlot = { kind: Kind; state: OperatorPreviewState; pending: boolean; dispatch: (form: FormData) => void };
type EffectSlot = { deps?: readonly unknown[]; cleanup?: () => void };
const depsEqual = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
  !!a && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
const isNode = (value: unknown): value is Node => !!value && typeof value === "object" && "props" in value;

/** Actual TSX with hook-shaped deterministic scheduling and noncalling action boundaries. */
function harness() {
  const values: Record<string, string> = Object.fromEntries(fields.map(field => [field, ""]));
  const slots: unknown[] = [], actions = new Map<Kind, ActionSlot>();
  const submitted: { kind: Kind; fields: [string, FormDataEntryValue][] }[] = [];
  const bound: Kind[] = [];
  let cursor = 0, dirty = false, tree: Node;
  let effects: { slot: EffectSlot; deps: readonly unknown[]; run: () => void | (() => void) }[] = [];
  const listeners = new Set<(event: { preventDefault(): void }) => void>();
  let attached: unknown, cleanupRef: (() => void) | undefined, listenerAdds = 0, listenerRemoves = 0;
  const nativeForm = {
    addEventListener(name: string, callback: (event: { preventDefault(): void }) => void) {
      assert.equal(name, "reset"); listenerAdds += 1; listeners.add(callback);
    },
    removeEventListener(name: string, callback: (event: { preventDefault(): void }) => void) {
      assert.equal(name, "reset"); listenerRemoves += 1; assert.equal(listeners.delete(callback), true);
    },
  };
  const previewBoundary = () => { throw new Error("Actual preview action must not run"); };
  const approvalBoundary = () => { throw new Error("Actual approval action must not run"); };
  const Confirmation = () => null;
  const Link = (props: Record<string, unknown>) => node("a", props);
  const hooks = {
    useState(value: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof value === "function" ? value() : value;
      return [slots[index], (next: unknown) => {
        const result = typeof next === "function" ? next(slots[index]) : next;
        if (!Object.is(result, slots[index])) { slots[index] = result; dirty = true; }
      }];
    },
    useRef(value: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: value };
      return slots[index];
    },
    useCallback(callback: unknown, deps: readonly unknown[]) {
      const index = cursor++;
      const previous = slots[index] as { callback: unknown; deps: readonly unknown[] } | undefined;
      if (!previous || !depsEqual(previous.deps, deps)) slots[index] = { callback, deps };
      return (slots[index] as { callback: unknown }).callback;
    },
    useEffect(run: () => void | (() => void), deps: readonly unknown[]) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = {};
      const slot = slots[index] as EffectSlot;
      if (!depsEqual(slot.deps, deps)) effects.push({ slot, deps, run });
    },
    useActionState(action: unknown, state: OperatorPreviewState) {
      const index = cursor++;
      const kind = action === previewBoundary ? "preview" : action === approvalBoundary ? "approval" : null;
      assert.ok(kind, "Original direct server action must remain the useActionState binding");
      if (!(index in slots)) {
        const slot: ActionSlot = { kind, state, pending: false, dispatch(form) {
          submitted.push({ kind, fields: Array.from(form.entries()) }); slot.pending = true;
        } };
        slots[index] = slot; actions.set(kind, slot); bound.push(kind);
      }
      const slot = slots[index] as ActionSlot;
      return [slot.state, slot.dispatch, slot.pending];
    },
  };
  const jsx = { jsx: node, jsxs: node, Fragment };
  function compile(relative: string, imports: (name: string) => unknown) {
    const source = readFileSync(new URL(`../../../../src/${relative}`, import.meta.url), "utf8");
    const output = ts.transpileModule(source, { compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
    } }).outputText;
    const compiled = { exports: {} as Record<string, unknown> };
    const document = { querySelector(selector: string) {
      const match = /^\[name="([^"]+)"\]$/.exec(selector);
      assert.ok(match); assert.ok(fields.includes(match[1] as typeof fields[number]));
      return { value: values[match[1]!] };
    } };
    new Function("require", "module", "exports", "document", output)(imports, compiled, compiled.exports, document);
    return compiled.exports;
  }
  const Button = compile("components/ui/Button.tsx", name => {
    assert.equal(name, "react/jsx-runtime"); return jsx;
  }).Button as (props: Record<string, unknown>) => Node;
  const Wizard = compile("components/operator-console/ProvisioningWizard.tsx", name => {
    if (name === "react") return hooks;
    if (name === "react/jsx-runtime") return jsx;
    if (name === "next/link") return { __esModule: true, default: Link };
    if (name === "./ProvisioningConfirmation") return { ProvisioningConfirmation: Confirmation };
    if (name === "@/components/ui/Button") return { Button };
    if (name === "@/features/operator-console/actions") return {
      previewOperatorProvisioningAction: previewBoundary, approveOperatorProvisioningAction: approvalBoundary,
    };
    if (name === "@/features/operator-console/action-state") return { OPERATOR_CONSOLE_INITIAL: initial };
    throw new Error("Unapproved wizard test import");
  }).ProvisioningWizard as () => Node;
  function walk(value: unknown, visible = true): { node: Node; visible: boolean }[] {
    if (Array.isArray(value)) return value.flatMap(child => walk(child, visible));
    if (!isNode(value)) return [];
    const shown = visible && value.props.hidden !== true;
    const children = value.type === Button || value.type === Link
      ? walk((value.type as (props: Record<string, unknown>) => Node)(value.props), shown)
      : walk(value.props.children, shown);
    return [{ node: value, visible: shown }, ...children];
  }
  function render(): Node {
    for (let pass = 0; pass < 20; pass += 1) {
      cursor = 0; dirty = false; effects = [];
      tree = Wizard();
      if (dirty) continue; // React discards a render with an own-component state adjustment.
      for (const effect of effects) {
        effect.slot.cleanup?.(); effect.slot.deps = effect.deps;
        const cleanup = effect.run(); effect.slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
      }
      if (dirty) continue;
      const form = forms().preview;
      if (attached !== form.props.ref) {
        cleanupRef?.(); attached = form.props.ref;
        cleanupRef = typeof attached === "function" ? attached(nativeForm) : undefined;
      }
      return tree;
    }
    throw new Error("Wizard did not settle within bounded model renders");
  }
  const text = (value: unknown): string => typeof value === "string" ? value
    : Array.isArray(value) ? value.map(text).join("") : isNode(value) ? text(value.props.children) : "";
  const nodes = () => walk(tree);
  function forms() {
    const all = nodes().filter(item => item.node.type === "form").map(item => item.node);
    const previewForm = all.find(form => form.props.action === actions.get("preview")?.dispatch);
    assert.ok(previewForm);
    return { preview: previewForm, approval: all.find(form => form.props.action === actions.get("approval")?.dispatch) };
  }
  function button(label: string): Node {
    const found = nodes().find(item => item.visible && item.node.type === "button" && text(item.node) === label);
    assert.ok(found, `Missing visible button ${label}`); return found.node;
  }
  function click(label: string) {
    const control = button(label); assert.notEqual(control.props.disabled, true);
    (control.props.onClick as (() => void))(); render();
  }
  function edit(name: typeof fields[number], value: string) {
    values[name] = value;
    const form = forms().preview;
    const callback = form.props.onInputCapture as (() => void) | undefined;
    callback?.(); render();
  }
  function submit(form: Node, rerender = true): boolean {
    let prevented = false;
    (form.props.onSubmitCapture as ((event: { preventDefault(): void }) => void) | undefined)?.({ preventDefault() { prevented = true; } });
    if (!prevented) {
      const data = new FormData();
      for (const { node: entry } of walk(form)) {
        if (entry.type === "input" && typeof entry.props.name === "string" && entry.props.disabled !== true) {
          const name = entry.props.name;
          data.append(name, typeof entry.props.value === "string" ? entry.props.value : values[name] ?? "");
        }
        if (entry.type === "button" && entry.props.name === "explicitApproval") data.append("explicitApproval", String(entry.props.value));
      }
      (form.props.action as (data: FormData) => void)(data);
    }
    if (rerender) render(); return !prevented;
  }
  function reset(): boolean {
    let prevented = false;
    for (const listener of listeners) listener({ preventDefault() { prevented = true; } });
    if (!prevented) for (const field of fields) values[field] = "";
    return prevented;
  }
  function settle(kind: Kind, state: OperatorPreviewState) {
    const slot = actions.get(kind); assert.ok(slot); slot.state = state; slot.pending = false;
    if (kind === "preview") reset(); render();
  }
  function fill() {
    for (const field of fields) edit(field, initialValues[field]);
    click("Fortsätt"); click("Fortsätt");
  }
  function ready(handle = "OPAQUE_SYNTHETIC_A") { fill(); submit(forms().preview); settle("preview", preview(handle)); }
  render();
  return { render, nodes, text: () => text(tree), values, bound, submitted, forms, button, click, edit, submit, settle, reset, fill, ready,
    confirmation: () => nodes().find(item => item.node.type === Confirmation),
    handle: () => nodes().find(item => item.node.type === "input" && item.node.props.name === "approvalHandle")?.node.props.value,
    nativeCounts: () => ({ adds: listenerAdds, removes: listenerRemoves, held: listeners.size }),
    detachForm() { cleanupRef?.(); cleanupRef = undefined; attached = undefined; },
  };
}

test("[P0] every editable field invalidates the old preview and approval handle, including A to B to A", () => {
  for (const field of fields) {
    const h = harness(); h.ready(); assert.equal(h.handle(), "OPAQUE_SYNTHETIC_A");
    h.edit(field, `${initialValues[field]} changed`);
    assert.equal(h.handle(), undefined); assert.equal(h.confirmation(), undefined);
    h.edit(field, initialValues[field]);
    assert.equal(h.handle(), undefined); assert.doesNotMatch(h.text(), /Bekräfta förhandsgranskning/);
    assert.equal(h.submitted.length, 1);
  }
});

test("[P0] a new preview immediately blocks the retained old approval form and hides stale feedback", () => {
  const h = harness(); h.ready();
  const oldApproval = h.forms().approval; assert.ok(oldApproval);
  assert.equal(h.submit(h.forms().preview, false), true);
  assert.equal(h.submit(oldApproval, false), false);
  h.render(); assert.equal(h.handle(), undefined);
  assert.equal(h.button("Förhandsgranskar…").props.disabled, true);
  h.settle("preview", { status: "error", message: "Kontrollera de obligatoriska uppgifterna." });
  assert.equal(h.handle(), undefined); assert.match(h.text(), /Kontrollera de obligatoriska uppgifterna/);
  assert.equal(h.submitted.filter(call => call.kind === "approval").length, 0);
});

test("[P0] pending preview locks every input and step control; a late result cannot approve a changed draft", () => {
  const h = harness(); h.fill();
  const form = h.forms().preview; assert.equal(h.submit(form, false), true);
  assert.equal(h.submit(form, false), false); h.render();
  for (const { node: entry } of h.nodes()) {
    if (entry.type === "input" && fields.includes(entry.props.name as typeof fields[number])) assert.equal(entry.props.disabled, true);
  }
  assert.equal(h.button("Tillbaka").props.disabled, true);
  // Model an already queued edit before disabled DOM commits: result ownership must still reject it.
  h.edit("firstAdminName", "Changed after submit"); h.settle("preview", preview());
  assert.equal(h.handle(), undefined); assert.equal(h.confirmation(), undefined);
  assert.equal(h.button("Förhandsgranska").props.disabled, false);
});

test("[P0] failed preview retains all fields through the native reset listener and allows company correction", () => {
  const h = harness(); h.fill(); const saved = { ...h.values };
  assert.deepEqual(h.nativeCounts(), { adds: 1, removes: 0, held: 1 });
  assert.equal(h.reset(), true); assert.deepEqual(h.values, saved);
  h.submit(h.forms().preview); h.settle("preview", { status: "error", message: "Kontrollera de obligatoriska uppgifterna." });
  assert.deepEqual(h.values, saved);
  h.click("Tillbaka"); h.click("Tillbaka");
  const company = h.nodes().find(item => item.node.type === "h3" && item.node.props.children === "Företagsuppgifter");
  assert.equal(company?.visible, true);
  h.edit("legalName", "Corrected company"); h.click("Fortsätt"); h.click("Fortsätt");
  assert.equal(h.values.legalName, "Corrected company"); assert.equal(h.values.firstAdminEmail, saved.firstAdminEmail);
  h.detachForm(); assert.deepEqual(h.nativeCounts(), { adds: 1, removes: 1, held: 0 });
});

test("[P0] approval and preview share one pending gate without remounting their direct action states", () => {
  const h = harness(); h.ready(); const approval = h.forms().approval; assert.ok(approval);
  assert.equal(h.submit(approval, false), true);
  assert.equal(h.submit(h.forms().preview, false), false);
  assert.equal(h.submit(approval, false), false); h.render();
  assert.equal(h.button("Godkänner…").props.disabled, true);
  assert.equal(h.button("Förhandsgranska").props.disabled, true);
  assert.equal(h.button("Tillbaka").props.disabled, true);
  h.settle("approval", { status: "error", message: "Åtgärden kunde inte genomföras." });
  assert.equal(h.forms().approval, undefined);
  assert.equal(h.handle(), undefined);
  assert.equal(h.submit(approval), false);
  assert.equal(h.button("Förhandsgranska").props.disabled, false);
  assert.match(h.text(), /Åtgärden kunde inte genomföras/);
  assert.deepEqual(h.bound, ["preview", "approval"]);
  assert.deepEqual(h.submitted[0]?.fields, fields.map(field => [field, initialValues[field]]));
  assert.deepEqual(h.submitted[1]?.fields, [["approvalHandle", "OPAQUE_SYNTHETIC_A"], ["explicitApproval", "true"]]);
});

test("[P0] unchanged approved input retains deliberate second-click replay, while edits hide old feedback", () => {
  const h = harness(); h.ready(); const first = h.forms().approval; assert.ok(first); h.submit(first);
  h.settle("approval", { status: "success", message: "Provisioneringen har bekräftats.", tenantId: "SYNTHETIC_TENANT" });
  assert.match(h.text(), /Provisioneringen har bekräftats/); assert.equal(h.handle(), "OPAQUE_SYNTHETIC_A");
  const replay = h.forms().approval; assert.ok(replay); assert.equal(h.submit(replay), true);
  assert.doesNotMatch(h.text(), /Provisioneringen har bekräftats/);
  h.settle("approval", { status: "error", message: "Åtgärden kunde inte genomföras." });
  assert.match(h.text(), /Åtgärden kunde inte genomföras/);
  assert.equal(h.handle(), undefined); assert.equal(h.forms().approval, undefined);
  assert.equal(h.submitted.length, 3);
  h.edit("firstAdminEmail", "other@example.test");
  assert.equal(h.handle(), undefined); assert.doesNotMatch(h.text(), /Åtgärden kunde inte genomföras|Provisioneringen har bekräftats/);
  assert.equal(h.nodes().some(item => item.node.props.href === "/operator/SYNTHETIC_TENANT"), false);
  assert.deepEqual(h.submitted[1]?.fields, h.submitted[2]?.fields);
});

test("[P0] only a fresh successful preview after edits restores its own opaque handle", () => {
  const h = harness(); h.ready(); h.edit("firstAdminEmail", "new@example.test");
  h.submit(h.forms().preview); h.settle("preview", { status: "error", message: "Åtgärden kunde inte genomföras." });
  assert.equal(h.handle(), undefined);
  h.submit(h.forms().preview); h.settle("preview", preview("OPAQUE_SYNTHETIC_B"));
  assert.equal(h.handle(), "OPAQUE_SYNTHETIC_B"); assert.ok(h.confirmation());
  assert.doesNotMatch(h.text(), /Åtgärden kunde inte genomföras/);
  const names = h.nodes().filter(item => item.node.type === "input").map(item => item.node.props.name);
  assert.deepEqual(names.sort(), [...fields, "approvalHandle"].sort());
});

test("[P0] independent mounted models never share preview ownership or handles", () => {
  const a = harness(), b = harness(); a.ready("OPAQUE_SYNTHETIC_A"); b.ready("OPAQUE_SYNTHETIC_B");
  a.edit("firstAdminName", "Changed A");
  assert.equal(a.handle(), undefined); assert.equal(b.handle(), "OPAQUE_SYNTHETIC_B");
  assert.equal(b.submitted.length, 1); assert.equal(a.submitted.length, 1);
});

test("[P0] original presence validation and three labelled steps remain with safe secondary back controls", () => {
  const h = harness(); h.click("Fortsätt");
  assert.match(h.text(), /Fyll i de obligatoriska uppgifterna/);
  assert.equal(h.submitted.length, 0);
  h.fill();
  for (const label of ["Företagsuppgifter", "Baslinje", "Bjud in första Admin"]) assert.match(h.text(), new RegExp(label));
  const back = h.button("Tillbaka"); assert.equal(back.props.type, "button");
  assert.match(String(back.props.className), /min-h-control-lg/);
  assert.match(String(back.props.className), /focus-visible/);
  assert.equal(h.nodes().find(item => item.node.type === "input" && item.node.props.name === "firstAdminEmail")?.node.props.type, "email");
});

test("[P0] returned approval error consumes only UI eligibility until a deliberate fresh preview", () => {
  const h = harness(); h.ready(); const approved = h.forms().approval; assert.ok(approved);
  h.submit(approved); h.settle("approval", { status: "error", message: "Åtgärden kunde inte genomföras." });
  assert.equal(h.forms().approval, undefined); assert.equal(h.handle(), undefined);
  assert.match(h.text(), /Åtgärden kunde inte genomföras/);
  assert.match(h.text(), /Förhandsgranska uppgifterna igen innan du godkänner/);
  assert.equal(h.values.firstAdminEmail, initialValues.firstAdminEmail);
  assert.equal(h.submitted.length, 2);
  h.submit(h.forms().preview); h.settle("preview", preview("OPAQUE_SYNTHETIC_FRESH"));
  assert.equal(h.handle(), "OPAQUE_SYNTHETIC_FRESH");
  assert.doesNotMatch(h.text(), /Åtgärden kunde inte genomföras/);
  const fresh = h.forms().approval; assert.ok(fresh); assert.equal(h.submit(fresh), true);
  assert.equal(h.submitted.at(-1)?.fields[0]?.[1], "OPAQUE_SYNTHETIC_FRESH");
});
