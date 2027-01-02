import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Executes the actual component with controlled hooks, not a copied retry handler.
// This proves local interactions; native Flight settlement remains browser evidence.
const source = readFileSync(new URL("../../../../src/components/admin-users/UsersPage.tsx", import.meta.url), "utf8");
type Element = { type: unknown; props: Record<string, unknown> & { onClick: () => void } };
function harness() {
  const slots: unknown[] = []; let cursor = 0; let pending = false; let refreshes = 0;
  const effects: (() => void)[] = [];
  const state = (initial: unknown): [unknown, (value: unknown) => void] => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], (v: unknown) => { slots[i] = v; }]; };
  const jsx = (type: unknown, props: Record<string, unknown> & { onClick: () => void }) => ({ type, props });
  const fixtureModule = { exports: {} as { UsersPage: (props: unknown) => Element } };
  const require = createRequire(import.meta.url);
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports: fixtureModule.exports, module: fixtureModule, crypto: { randomUUID: () => "unchanged-invitation-operation" },
    require: (id: string) => {
      if (id === "react") return { useState: state, useRef: (initial: unknown) => { const [ref] = state({ current: initial }); return ref; }, useEffect: (fn: () => void) => effects.push(fn), useTransition: () => [pending, (fn: () => void) => { pending = true; fn(); }], useActionState: () => [{ status: "idle" }, () => {}, false] };
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "next/navigation") return { useRouter: () => ({ refresh: () => { refreshes++; } }) };
      if (id === "next/link") return { default: "Link" };
      if (id.endsWith("/Dialog")) return { Dialog: "Dialog" };
      if (id.endsWith("/NavigationPendingHint")) return { NavigationPendingHint: "Hint" };
      if (id.endsWith("/actions")) return { inviteAdminUserAction: () => {} };
      if (id.endsWith("/action-state")) return { ADMIN_USERS_INITIAL: { status: "idle" }, operationIdForAdminUsersSubmit: () => "unchanged" };
      return require(id);
    },
  });
  const render = (loadError: string | null = "Kunde inte hämta användare.") => {
    cursor = 0; effects.length = 0;
    const tree = fixtureModule.exports.UsersPage({ rows: [], catalogue: { arbetsledareGuidance: "Guidance", roles: [] }, loadError });
    effects.forEach(fn => fn()); return tree;
  };
  return { render, settle: () => { pending = false; }, refreshes: () => refreshes };
}
function all(tree: unknown): Element[] {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(all);
  const element = tree as Element;
  return [element, ...all(element.props?.children)];
}
function button(tree: Element, text: string) { return all(tree).find(e => e.type === "button" && e.props.children === text)!; }

test("failed read retries once while pending, retains both tabs and releases after settlement", () => {
  const h = harness(); let tree = h.render();
  const retry = button(tree, "Försök igen");
  assert.equal(retry.props.type, "button");
  retry.props.onClick(); retry.props.onClick(); assert.equal(h.refreshes(), 1);
  tree = h.render(); assert.equal(button(tree, "Försök igen").props.disabled, true);
  assert.ok(all(tree).some(e => e.props.role === "status" && e.props.children === "Hämtar användare och roller…"));
  button(tree, "Roller").props.onClick(); tree = h.render();
  assert.equal(button(tree, "Roller").props["aria-selected"], true);
  assert.equal(button(tree, "Användare").props.disabled, undefined);
  h.settle(); tree = h.render(); button(tree, "Försök igen").props.onClick(); assert.equal(h.refreshes(), 2);
});
test("retry does not reset an open invitation or its operation identity; success removes error recovery", () => {
  const h = harness(); let tree = h.render(); button(tree, "Bjud in användare").props.onClick(); tree = h.render();
  const operation = all(tree).find(e => e.type === "input" && e.props.name === "operationId")!.props.value;
  button(tree, "Försök igen").props.onClick(); tree = h.render();
  assert.equal(all(tree).find(e => e.type === "Dialog")!.props.open, true);
  assert.equal(all(tree).find(e => e.type === "input" && e.props.name === "operationId")!.props.value, operation);
  h.settle(); tree = h.render(null);
  assert.equal(button(tree, "Försök igen"), undefined);
  assert.equal(all(tree).find(e => e.type === "Dialog")!.props.open, true);
});
