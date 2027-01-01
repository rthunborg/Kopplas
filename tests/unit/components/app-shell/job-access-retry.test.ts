/** Actual gate plus the existing exported current-location retry behavior.
 * Project node:test/support registration; no Next runtime, Auth or RPC calls.
 * Hook scheduling below is inert. Native navigation/cache behavior is not proved.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import type { ReactNode } from "react";
import type { Node, VariableDeclaration } from "typescript";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const jsx = require("react/jsx-runtime") as typeof import("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
const gateText = readFileSync(new URL("components/app-shell/RouteAccessBoundary.tsx", root), "utf8");
const retryText = readFileSync(new URL("components/jobs/JobWorkspaceShell.tsx", root), "utf8");
const retrySource = ts.createSourceFile("JobWorkspaceShell.tsx", retryText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const print = (node: Node) => ts.createPrinter().printNode(ts.EmitHint.Unspecified, node, retrySource);

function compile(source: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const compiled = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  runInNewContext(output, { module: compiled, exports: compiled.exports, ...globals,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only closed inert dependencies are permitted");
      return imports[name];
    },
  }, { timeout: 1000 });
  return compiled.exports;
}
function declaration(name: string): VariableDeclaration | undefined {
  return retrySource.statements.flatMap(node => ts.isVariableStatement(node) ? [...node.declarationList.declarations] : [])
    .find(node => ts.isIdentifier(node.name) && node.name.text === name);
}
const retryFunction = retrySource.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text === "JobWorkspaceRetry");
assert.equal(retryFunction.length, 1);
const control = declaration("control");
assert.ok(control?.initializer);
const controlInitializer = control.initializer;
const readContext = declaration("ShellReadContext");

type ElementNode = { type: unknown; props: Record<string, unknown> };
function nodes(value: unknown): ElementNode[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as ElementNode;
  return [node, ...nodes(node.props.children)];
}
type Gate = (props: { route: string; children: ReactNode }) => Promise<ReactNode>;
function fixture(decision: "allowed" | "denied" | "unavailable" = "unavailable", contextOk = true) {
  const calls = { refresh: 0, push: 0, replace: 0, context: 0, lead: 0, decision: 0, phase: 0, noAccess: 0 };
  const refreshArgs: unknown[][] = [];
  const router = {
    refresh(...args: unknown[]) { calls.refresh++; refreshArgs.push(args); },
    push() { calls.push++; assert.fail("Retry must not choose a route"); },
    replace() { calls.replace++; assert.fail("Retry must not rewrite a route"); },
  };
  const hooks = {
    createContext: (value: unknown) => ({ value }),
    useContext: (context: { value: unknown }) => { assert.equal(context.value, null); return null; },
    useRef: (value: unknown) => ({ current: value }),
    useTransition: () => [false, (work: () => void) => work()],
    useEffect: () => {},
  };
  // Extract the actual exported function, class operand and optional null context.
  // This executes neither the shell's other controllers nor any server module.
  const retryCode = `
    const {createContext,useContext,useRef,useTransition,useEffect} = require("hooks");
    const {useRouter} = require("router");
    const control = ${print(controlInitializer)};
    ${readContext ? `const ShellReadContext = ${print(readContext.initializer!)};` : ""}
    ${print(retryFunction[0])}
  `;
  const retry = compile(retryCode, {
    hooks, router: { useRouter: () => router }, "react/jsx-runtime": jsx,
  }, { PendingHint: () => null }).JobWorkspaceRetry as (props: { children: ReactNode }) => ReactNode;
  const roles = Object.freeze(["saljare"]);
  const lead = Object.freeze({ ok: false });
  const notFound = new Error("FIXED_NOT_FOUND");
  const gate = compile(gateText, {
    "react/jsx-runtime": jsx,
    "next/navigation": { notFound: () => { throw notFound; } },
    "@/components/jobs/JobWorkspaceShell": { JobWorkspaceRetry: retry },
    "@/server/read-models/job-members": { readJobLeadAdmission: async (tenant: string) => {
      assert.equal(tenant, "synthetic-tenant"); calls.lead++; return lead;
    } },
    "@/server/authz/job-access": { resolveJobRouteAdmission: (receivedRoles: unknown, receivedLead: unknown) => {
      assert.equal(receivedRoles, roles); assert.equal(receivedLead, lead); calls.decision++; return decision;
    } },
    "@/server/auth/resolve-tenant-context": { resolveTenantContext: async () => {
      calls.context++; return contextOk ? { ok: true, data: { tenantId: "synthetic-tenant", roles } } : { ok: false };
    } },
    "@/server/authz/phase-a-surface": { canAccessPhaseARoute: (receivedRoles: unknown, route: string) => {
      assert.equal(receivedRoles, roles); assert.equal(route, "/calculations"); calls.phase++; return true;
    } },
    "@/server/auth/tenant-context": { TENANT_CONTEXT_MESSAGES: { TENANT_MEMBERSHIP_REQUIRED: "Ingen åtkomst" } },
    "@/components/app-shell/NoTenantAccess": { NoTenantAccess: ({ message }: { message: string }) => {
      calls.noAccess++; return React.createElement("p", { role: "alert" }, message);
    } },
  }).RouteAccessBoundary as Gate;
  return { gate, retry, calls, refreshArgs, notFound };
}

test("failed lead read renders manual retry and a distinctly labelled noscript list fallback", async () => {
  const f = fixture();
  const tree = await f.gate({ route: "/jobs", children: "PROTECTED_CHILD" });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /data-testid="job-access-failed"/);
  assert.match(html, /Behörigheten till jobb kunde inte kontrolleras/);
  assert.match(html, /<button[^>]*type="button"[^>]*>Försök läsa jobb igen<\/button>/);
  assert.match(html, /<noscript><form[^>]*action="\/jobs"[^>]*method="get"[^>]*><button[^>]*type="submit"[^>]*>Gå till jobblistan<\/button><\/form><\/noscript>/);
  assert.doesNotMatch(html, /PROTECTED_CHILD/);
  const activeHtml = html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  assert.doesNotMatch(activeHtml, /<form/);
  assert.equal(f.calls.refresh, 0, "No automatic retry during rendering");
  assert.equal(f.calls.context, 1);
  assert.equal(f.calls.lead, 1);
  assert.equal(f.calls.decision, 1);
});

test("actual exported retry uses one no-argument refresh without navigation or URL input", () => {
  const f = fixture();
  const tree = f.retry({ children: "Försök läsa jobb igen" });
  const buttons = nodes(tree).filter(node => node.type === "button");
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].props.type, "button");
  assert.equal(buttons[0].props.href, undefined);
  assert.equal(buttons[0].props.action, undefined);
  assert.equal(f.calls.refresh, 0);
  (buttons[0].props.onClick as () => void)();
  assert.equal(f.calls.refresh, 1);
  assert.deepEqual(f.refreshArgs, [[]]);
  assert.equal(f.calls.push + f.calls.replace + f.calls.lead, 0);
});

test("allowed children, proven denial and failed context keep existing decisions", async () => {
  const allowed = fixture("allowed");
  assert.equal(await allowed.gate({ route: "/jobs", children: "CHECKED_CHILD" }), "CHECKED_CHILD");
  assert.equal(allowed.calls.refresh, 0);
  const denied = fixture("denied");
  await assert.rejects(denied.gate({ route: "/jobs", children: "CHECKED_CHILD" }), error => error === denied.notFound);
  assert.equal(denied.calls.refresh, 0);
  const absent = fixture("unavailable", false);
  const html = renderToStaticMarkup(await absent.gate({ route: "/jobs", children: "CHECKED_CHILD" }));
  assert.match(html, /Ingen åtkomst/);
  assert.doesNotMatch(html, /CHECKED_CHILD|Försök läsa jobb igen|Gå till jobblistan/);
  assert.equal(absent.calls.lead + absent.calls.decision + absent.calls.refresh, 0);
});

test("non-job route still uses its existing phase boundary", async () => {
  const f = fixture();
  assert.equal(await f.gate({ route: "/calculations", children: "CHECKED_CHILD" }), "CHECKED_CHILD");
  assert.equal(f.calls.phase, 1);
  assert.equal(f.calls.lead + f.calls.decision + f.calls.refresh, 0);
});
