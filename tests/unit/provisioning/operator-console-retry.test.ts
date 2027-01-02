import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = new URL("../../../", import.meta.url);
const Fragment = Symbol("inert-jsx-fragment");
type Props = Record<string, unknown>;
type Element = { type: string | symbol | ((props: Props) => unknown); props: Props };
const jsx = (type: Element["type"], props: Props | null): Element => ({ type, props: props ?? {} });
const runtime = { jsx, jsxs: jsx, Fragment };
const DENIAL_DETAIL = "synthetic-private-denial-detail";
const PROTECTED_CHILD = "synthetic-protected-child";

function load(relative: string, imports: Record<string, unknown>): Record<string, unknown> {
  const source = readFileSync(new URL(relative, root), "utf8");
  const compiled = ts.transpileModule(source, {
    fileName: relative,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const errors = (compiled.diagnostics ?? []).filter(entry => entry.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, "Pinned server component must transpile");
  const compiledModule: { exports: Record<string, unknown> } = { exports: {} };
  runInNewContext(compiled.outputText, {
    module: compiledModule,
    exports: compiledModule.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Unexpected dependency in isolated operator view");
      return imports[name];
    },
  }, { timeout: 1_000 });
  return compiledModule.exports;
}

function isElement(value: unknown): value is Element {
  return value !== null && typeof value === "object" && "type" in value && "props" in value;
}
function expand(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(expand);
  if (!isElement(value)) return value;
  if (typeof value.type === "function") return expand(value.type(value.props));
  return { type: value.type, props: { ...value.props, children: expand(value.props.children) } };
}
function nodes(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!isElement(value)) return [];
  return [value, ...nodes(value.props.children)];
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(text).join("");
  return isElement(value) ? text(value.props.children) : "";
}

function views() {
  const state: {
    operator: unknown;
    read: unknown;
    operatorThrow?: Error;
    readThrow?: Error;
  } = { operator: { ok: false }, read: { ok: false } };
  const calls = { guard: 0, read: 0, console: 0 };
  let receivedRows: unknown;
  let unavailable: ((props: Props) => unknown) | undefined;
  // Lazy loading lets the unchanged baseline reach its observable missing retry
  // instead of failing setup merely because the new shared component is absent.
  const Unavailable = (props: Props) => {
    unavailable ??= load("src/components/operator-console/OperatorUnavailable.tsx", {
      "react/jsx-runtime": runtime,
    }).OperatorUnavailable as (props: Props) => unknown;
    return unavailable(props);
  };
  const imports = {
    "react/jsx-runtime": runtime,
    "@/components/operator-console/OperatorUnavailable": { OperatorUnavailable: Unavailable },
    "@/server/auth/resolve-platform-operator": {
      async resolvePlatformOperator() {
        calls.guard++;
        if (state.operatorThrow) throw state.operatorThrow;
        return state.operator;
      },
    },
    "@/server/read-models/operator-console": {
      async readOperatorConsole() {
        calls.read++;
        if (state.readThrow) throw state.readThrow;
        return state.read;
      },
    },
    "@/components/operator-console/OperatorConsole": {
      OperatorConsole(props: Props) {
        calls.console++;
        receivedRows = props.rows;
        return jsx("section", { children: "synthetic-console-success" });
      },
    },
  };
  const layoutModule = load("src/app/operator/layout.tsx", imports);
  const pageModule = load("src/app/operator/page.tsx", imports);
  return {
    state, calls,
    layout: layoutModule.default as (props: { children: unknown }) => Promise<unknown>,
    page: pageModule.default as () => Promise<unknown>,
    layoutDynamic: layoutModule.dynamic,
    pageDynamic: pageModule.dynamic,
    receivedRows: () => receivedRows,
  };
}

function denial(value: unknown): Element[] {
  const rendered = expand(value);
  const all = nodes(rendered);
  assert.equal(text(rendered), "Åtkomst saknas.Försök igen");
  assert.ok(!JSON.stringify(rendered).includes(DENIAL_DETAIL));
  assert.ok(!text(rendered).includes(PROTECTED_CHILD));
  const forms = all.filter(node => node.type === "form");
  assert.equal(forms.length, 1, "Every denial has one deliberate read retry");
  assert.equal(forms[0]!.props.action, "/operator");
  assert.equal(forms[0]!.props.method, "get");
  const submitted = nodes(forms[0]);
  assert.equal(submitted.filter(node => ["input", "select", "textarea"].includes(String(node.type))).length, 0);
  const buttons = submitted.filter(node => node.type === "button");
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0]!.props.type, "submit");
  assert.equal(text(buttons[0]), "Försök igen");
  for (const key of ["name", "value", "formAction", "formMethod", "disabled"]) {
    assert.equal(buttons[0]!.props[key], undefined, "Retry carries no values or command override");
  }
  for (const node of all) {
    assert.ok(!Object.keys(node.props).some(key => /^on[A-Z]/.test(key)), "Retry needs no client handler or automatic operation");
  }
  assert.equal(all.filter(node => node.type === "a").length, 0);
  return all.filter(node => typeof node.type === "string" && node.type !== "main");
}

for (const identity of ["anonymous", "tenant-admin", "orphan-or-forged-claim"]) {
  test(`layout ${identity}: uniform field-free denial, no protected child or read`, async () => {
    const view = views();
    view.state.operator = { ok: false, code: identity, message: DENIAL_DETAIL, raw: DENIAL_DETAIL };
    const output = await view.layout({ children: jsx("span", { children: PROTECTED_CHILD }) });
    const all = nodes(expand(output));
    assert.equal(all[0]!.type, "main");
    assert.equal(all[0]!.props.className, "p-6", "Original denial wrapper is preserved");
    denial(output);
    assert.deepEqual(view.calls, { guard: 1, read: 0, console: 0 });
  });
  test(`page ${identity}: same denial before ordinary reader`, async () => {
    const view = views();
    view.state.operator = { ok: false, code: identity, message: DENIAL_DETAIL };
    denial(await view.page());
    assert.deepEqual(view.calls, { guard: 1, read: 0, console: 0 });
  });
}

for (const outcome of ["ordinary-read-failure", "unavailable-read", "reader-authorization-refusal"]) {
  test(`allow-listed page ${outcome}: same denial without result fields`, async () => {
    const view = views();
    view.state.operator = { ok: true, data: { synthetic: true } };
    view.state.read = { ok: false, code: outcome, message: DENIAL_DETAIL, data: [{ secret: DENIAL_DETAIL }] };
    denial(await view.page());
    assert.deepEqual(view.calls, { guard: 1, read: 1, console: 0 });
  });
}

test("layout, page gate and reader failure have identical inner denial markup", async () => {
  const layoutView = views();
  const pageView = views();
  const readView = views();
  readView.state.operator = { ok: true };
  const layout = denial(await layoutView.layout({ children: PROTECTED_CHILD }));
  const page = denial(await pageView.page());
  const read = denial(await readView.page());
  assert.deepEqual(JSON.parse(JSON.stringify(layout)), JSON.parse(JSON.stringify(page)));
  assert.deepEqual(JSON.parse(JSON.stringify(page)), JSON.parse(JSON.stringify(read)));
});

test("authorized layout preserves original wrapper and children without a retry form", async () => {
  const view = views();
  view.state.operator = { ok: true };
  const output = expand(await view.layout({ children: jsx("span", { children: PROTECTED_CHILD }) }));
  const all = nodes(output);
  assert.equal(all[0]!.props.className, "mx-auto max-w-6xl p-6");
  assert.equal(text(output), PROTECTED_CHILD);
  assert.equal(all.filter(node => node.type === "form").length, 0);
  assert.deepEqual(view.calls, { guard: 1, read: 0, console: 0 });
  assert.equal(view.layoutDynamic, "force-dynamic");
});

test("authorized successful page forwards the original safe rows without extra reads", async () => {
  const view = views();
  const rows = [{ synthetic: "safe-projected-row" }];
  view.state.operator = { ok: true };
  view.state.read = { ok: true, data: rows };
  const output = expand(await view.page());
  assert.equal(text(output), "synthetic-console-success");
  assert.equal(view.receivedRows(), rows);
  assert.equal(nodes(output).filter(node => node.type === "form").length, 0);
  assert.deepEqual(view.calls, { guard: 1, read: 1, console: 1 });
  assert.equal(view.pageDynamic, "force-dynamic");
});

test("a fresh retry render repeats the live guard and ordinary reader without cached authority", async () => {
  const view = views();
  denial(await view.page());
  assert.deepEqual(view.calls, { guard: 1, read: 0, console: 0 });
  view.state.operator = { ok: true };
  view.state.read = { ok: false, message: DENIAL_DETAIL };
  denial(await view.page());
  assert.deepEqual(view.calls, { guard: 2, read: 1, console: 0 });
  view.state.read = { ok: true, data: [] };
  assert.equal(text(expand(await view.page())), "synthetic-console-success");
  assert.deepEqual(view.calls, { guard: 3, read: 2, console: 1 });
  view.state.operator = { ok: false };
  denial(await view.page());
  assert.deepEqual(view.calls, { guard: 4, read: 2, console: 1 });
});

test("a fresh layout retry still denies revoked authority before protected children", async () => {
  const view = views();
  view.state.operator = { ok: true };
  assert.equal(text(expand(await view.layout({ children: PROTECTED_CHILD }))), PROTECTED_CHILD);
  view.state.operator = { ok: false, message: DENIAL_DETAIL };
  denial(await view.layout({ children: PROTECTED_CHILD }));
  assert.deepEqual(view.calls, { guard: 2, read: 0, console: 0 });
});

for (const entry of ["layout", "page"] as const) {
  test(`${entry}: unexpected guard throws keep the existing boundary and never read`, async () => {
    const view = views();
    const error = new Error("synthetic-guard-throw");
    view.state.operatorThrow = error;
    const operation = entry === "layout" ? view.layout({ children: PROTECTED_CHILD }) : view.page();
    await assert.rejects(operation, (caught: unknown) => caught === error);
    assert.deepEqual(view.calls, { guard: 1, read: 0, console: 0 });
  });
}

test("unexpected reader throw preserves the existing failure path without rendering console data", async () => {
  const view = views();
  const error = new Error("synthetic-reader-throw");
  view.state.operator = { ok: true };
  view.state.readThrow = error;
  await assert.rejects(view.page(), (caught: unknown) => caught === error);
  assert.deepEqual(view.calls, { guard: 1, read: 1, console: 0 });
});
