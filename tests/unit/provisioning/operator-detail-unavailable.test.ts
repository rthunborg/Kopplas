import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Props = Record<string, unknown>;
type Node = { type: unknown; props: Props };
type Resume = { tenantId: string; attempt: number; invitationExpired: boolean };
type SafeRow = {
  tenantName: string;
  canonicalOrganisationIdentity: string;
  provisioningState: string;
  createdAt: string;
  firstAdminState: string;
};
const tenantId = "00000000-0000-4000-8000-000000000001";
const rawRow = (lifecycle: string, firstAdminState = "unknown") => ({
  tenant_name: "SYNTHETIC_TENANT_NAME_MUST_NOT_RENDER",
  canonical_organisation_identity: "SYNTHETIC_IDENTITY_MUST_NOT_RENDER",
  provisioning_state: lifecycle,
  created_at: "2026-01-01T00:00:00Z",
  first_admin_state: firstAdminState,
  rawSecret: "SYNTHETIC_RAW_FIELD_MUST_NOT_RENDER",
});
const jsx = (type: unknown, props: Props | null): Node => ({ type, props: props ?? {} });
function isNode(value: unknown): value is Node {
  return value !== null && typeof value === "object" && "type" in value && "props" in value;
}
function nodes(value: unknown, predicate: (node: Node) => boolean): Node[] {
  if (Array.isArray(value)) return value.flatMap(item => nodes(item, predicate));
  if (!isNode(value)) return [];
  return [...(predicate(value) ? [value] : []), ...nodes(value.props.children, predicate)];
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(text).join("");
  return isNode(value) ? text(value.props.children) : "";
}
function expand(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(expand);
  if (!isNode(value)) return value;
  if (typeof value.type === "function") {
    return expand((value.type as (props: Props) => unknown)(value.props));
  }
  return { ...value, props: { ...value.props, children: expand(value.props.children) } };
}

/**
 * The actual page, pure safe-row projector and pure wizard-state function.
 * All platform/read-model/recovery dependencies are closed inert seams. No real
 * server resolver, action, SDK, database, provider, cookie or pending component
 * is imported, and no GET or form submission is performed by these tests.
 */
function setup(options: {
  operator?: boolean;
  rows?: Record<string, unknown>[];
  readDenied?: boolean;
  resume?: Resume | null;
  lifecycle?: string;
  firstAdminState?: string;
} = {}) {
  const trace: string[] = [];
  const identifiers: string[] = [];
  const seen: { recovery?: Props } = {};
  function load(relative: string, imports: Record<string, unknown> = {}) {
    const source = readFileSync(path.join(process.cwd(), relative), "utf8");
    const compiled = ts.transpileModule(source, {
      fileName: relative,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    const loadedModule = { exports: {} as Record<string, unknown> };
    runInNewContext(compiled, {
      module: loadedModule, exports: loadedModule.exports,
      require: (name: string) => {
        if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
        if (Object.hasOwn(imports, name)) return imports[name];
        return assert.fail(`Unadmitted test import: ${name}`);
      },
    }, { timeout: 1000 });
    return loadedModule.exports;
  }
  const project = load("src/features/operator-console/projection.ts").projectConsoleRow as
    (row: Record<string, unknown>) => SafeRow | null;
  const derive = load("src/features/operator-console/wizard-state.ts").deriveWizardState as
    (input: Record<string, unknown>) => Record<string, unknown>;
  const page = load("src/app/operator/[tenantId]/page.tsx", {
    "@/server/auth/resolve-platform-operator": {
      resolvePlatformOperator: async () => { trace.push("operator"); return { ok: options.operator !== false }; },
    },
    "@/server/read-models/operator-console": {
      readOperatorConsole: async (identifier: string) => {
        trace.push("console"); identifiers.push(identifier);
        if (options.readDenied) return { ok: false, code: "OPERATOR_ACCESS_DENIED", data: null };
        const projected = (options.rows ?? [rawRow(
          options.lifecycle ?? "first_admin_invite_unknown", options.firstAdminState,
        )]).map(project);
        return projected.every(row => row !== null)
          ? { ok: true, data: projected }
          : { ok: false, code: "OPERATOR_ACCESS_DENIED", data: null };
      },
      readOperatorConsoleResumeState: async (identifier: string) => {
        trace.push("resume"); identifiers.push(identifier); return options.resume ?? null;
      },
    },
    "@/features/operator-console/wizard-state": {
      deriveWizardState: (input: Record<string, unknown>) => { trace.push("derive"); return derive(input); },
    },
    "@/components/operator-console/HandoffRecovery": {
      HandoffRecovery: (props: Props) => { seen.recovery = { ...props }; return jsx("recovery-marker", {}); },
    },
  }).default as (props: { params: Promise<{ tenantId: string }> }) => Promise<unknown>;
  return {
    async render(identifier = tenantId) {
      return expand(await page({ params: Promise.resolve({ tenantId: identifier }) }));
    },
    trace, identifiers, seen,
  };
}

for (const lifecycle of [
  "pending_first_admin_invite", "first_admin_invite_unknown",
  "first_admin_invite_failed", "first_admin_invite_requested",
]) {
  test(`${lifecycle}: null resume returns only a generic field-free same-page GET retry`, async () => {
    const h = setup({ lifecycle });
    const result = await h.render();
    assert.match(text(result), /Status kunde inte läsas in/);
    assert.match(text(result), /Läs in status igen/);
    assert.equal(nodes(result, node => node.props.role === "alert").length, 1);
    const forms = nodes(result, node => node.type === "form");
    assert.equal(forms.length, 1);
    assert.deepEqual(Object.keys(forms[0]!.props).sort(), ["children", "method"]);
    assert.equal(forms[0]!.props.method, "get");
    const buttons = nodes(result, node => node.type === "button");
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0]!.props.type, "submit");
    for (const name of ["name", "value", "formAction", "onClick", "onSubmit"]) {
      assert.equal(buttons[0]!.props[name], undefined);
    }
    assert.equal(nodes(result, node => node.type === "input" || node.type === "a").length, 0);
    const serialized = JSON.stringify(result);
    for (const excluded of [
      tenantId, "SYNTHETIC_TENANT_NAME_MUST_NOT_RENDER", "SYNTHETIC_IDENTITY_MUST_NOT_RENDER",
      "SYNTHETIC_RAW_FIELD_MUST_NOT_RENDER", "2026-01-01T00:00:00Z", lifecycle,
    ]) assert.ok(!serialized.includes(excluded));
    assert.deepEqual(h.trace, ["operator", "console", "resume"], "No guess at absent resume facts");
    assert.deepEqual(h.identifiers, [tenantId, tenantId]);
    assert.equal(h.seen.recovery, undefined);
  });
}

for (const fixture of [
  { name: "denied platform gate", options: { operator: false }, identifier: tenantId, trace: ["operator"] },
  { name: "malformed encoding", options: {}, identifier: "%E0%A4%A", trace: ["operator"] },
  { name: "denied detail read", options: { readDenied: true }, identifier: tenantId, trace: ["operator", "console"] },
  { name: "missing safe row", options: { rows: [] }, identifier: tenantId, trace: ["operator", "console"] },
  { name: "malformed projection", options: { rows: [{ ...rawRow("first_admin_invite_unknown"), tenant_name: 42 }] },
    identifier: tenantId, trace: ["operator", "console"] },
]) {
  test(`${fixture.name}: original generic denial stays before retry or resume`, async () => {
    const h = setup(fixture.options);
    const result = await h.render(fixture.identifier);
    assert.equal(text(result), "Åtkomst saknas.");
    assert.deepEqual(h.trace, fixture.trace);
    assert.equal(nodes(result, node => node.type === "form" || node.type === "input").length, 0);
    assert.equal(h.seen.recovery, undefined);
  });
}

for (const lifecycle of ["ready", "fresh", "preview_validated", "already_provisioned", "synthetic-other-state"]) {
  test(`${lifecycle}: null resume does not create a new retry or recovery gate`, async () => {
    const h = setup({ lifecycle, firstAdminState: lifecycle === "ready" ? "ready" : "pending" });
    const result = await h.render();
    assert.ok(text(result).includes("SYNTHETIC_TENANT_NAME_MUST_NOT_RENDER"));
    assert.ok(text(result).includes("SYNTHETIC_IDENTITY_MUST_NOT_RENDER"));
    assert.ok(!text(result).includes("Status kunde inte läsas in"));
    assert.equal(nodes(result, node => node.type === "form").length, 0);
    assert.equal(h.seen.recovery, undefined);
    assert.deepEqual(h.trace, ["operator", "console", "resume", "derive"]);
    if (lifecycle === "ready") assert.ok(text(result).includes("Första Admin är klar"));
  });
}

for (const fixture of [
  { lifecycle: "pending_first_admin_invite", attempt: 1, expired: false, reconcile: true, retry: false, fresh: false },
  { lifecycle: "first_admin_invite_unknown", attempt: 1, expired: false, reconcile: true, retry: false, fresh: false },
  { lifecycle: "first_admin_invite_unknown", attempt: 3, expired: false, reconcile: true, retry: false, fresh: true },
  { lifecycle: "first_admin_invite_failed", attempt: 1, expired: false, reconcile: false, retry: true, fresh: false },
  { lifecycle: "first_admin_invite_failed", attempt: 3, expired: false, reconcile: false, retry: false, fresh: true },
  { lifecycle: "first_admin_invite_requested", attempt: 1, expired: false, reconcile: false, retry: true, fresh: false },
  { lifecycle: "first_admin_invite_requested", attempt: 3, expired: false, reconcile: false, retry: false, fresh: true },
  { lifecycle: "first_admin_invite_requested", attempt: 1, expired: true, reconcile: false, retry: false, fresh: true },
]) {
  test(`${fixture.lifecycle}/${fixture.attempt}/${fixture.expired}: valid resume preserves original recovery props`, async () => {
    const h = setup({
      lifecycle: fixture.lifecycle, firstAdminState: "requested",
      resume: { tenantId, attempt: fixture.attempt, invitationExpired: fixture.expired },
    });
    const result = await h.render();
    assert.ok(text(result).includes("SYNTHETIC_TENANT_NAME_MUST_NOT_RENDER"));
    assert.ok(text(result).includes(`Försök: ${fixture.attempt}`));
    assert.ok(!text(result).includes("Status kunde inte läsas in"));
    assert.deepEqual(h.seen.recovery, {
      tenantId, requiresReconciliation: fixture.reconcile, canRetry: fixture.retry,
      requiresFreshApproval: fixture.fresh,
    });
    assert.deepEqual(h.trace, ["operator", "console", "resume", "derive"]);
    if (fixture.attempt === 3) assert.ok(text(result).includes("Äldre länkar är ogiltiga."));
  });
}

test("same-page retry contains no derived route identity even on an encoded canonical lookup", async () => {
  const h = setup({ lifecycle: "first_admin_invite_unknown" });
  const identity = "SE:0000000000";
  const result = await h.render(encodeURIComponent(identity));
  assert.deepEqual(h.identifiers, [identity, identity]);
  assert.ok(!JSON.stringify(result).includes(identity));
  const form = nodes(result, node => node.type === "form")[0]!;
  assert.equal(form.props.method, "get");
  assert.equal(form.props.action, undefined, "Native GET targets the current document, without interpolation");
});
