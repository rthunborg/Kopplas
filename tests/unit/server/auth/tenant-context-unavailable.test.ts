import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as ts from "typescript";

// Actual route/component sources, with all I/O and unrelated shell boundaries refused or inert.
// This harness never imports a resolver, SDK, provider or sign-out implementation.
type Props = Record<string, unknown>;
type Node = { type: unknown; props: Props };
const jsx = (type: unknown, props: Props | null): Node => ({ type, props: props ?? {} });
function isNode(value: unknown): value is Node {
  return value !== null && typeof value === "object" && "type" in value && "props" in value;
}
function expand(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(expand);
  if (!isNode(value)) return value;
  if (typeof value.type === "function") return expand((value.type as (props: Props) => unknown)(value.props));
  return { ...value, props: { ...value.props, children: expand(value.props.children) } };
}
function nodes(value: unknown, predicate: (node: Node) => boolean): Node[] {
  if (Array.isArray(value)) return value.flatMap(item => nodes(item, predicate));
  if (!isNode(value)) return [];
  return [...(predicate(value) ? [value] : []), ...nodes(value.props.children, predicate)];
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(text).join(" ");
  return isNode(value) ? text(value.props.children) : "";
}
class Redirect extends Error {
  readonly destination: string;
  constructor(destination: string) { super("Synthetic redirect"); this.destination = destination; }
}
const safeContext = {
  userId: "synthetic-user", tenantId: "synthetic-tenant", role: "tenant_admin",
  roles: ["tenant_admin"], status: "active", tenantName: "Synthetic company", userEmail: "admin@example.invalid",
};
function harness(context: unknown, options: { throwContext?: boolean; landing?: string | null; jobOk?: boolean } = {}) {
  const calls = { resolver: 0, landing: 0, job: 0, reload: 0, signOut: 0 };
  const seen: { shell?: Props; navigation?: { roles: unknown; lead: unknown }; landingRoles?: unknown } = {};
  const runtime = { jsx, jsxs: jsx, Fragment: "fragment" };
  function load(relative: string, imports: Record<string, unknown>): Record<string, unknown> {
    const source = readFileSync(resolve(process.cwd(), relative), "utf8");
    const compiled = ts.transpileModule(source, { fileName: relative, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    const loadedModule = { exports: {} as Record<string, unknown> };
    runInNewContext(compiled, {
      module: loadedModule, exports: loadedModule.exports,
      require: (id: string) => {
        if (id === "react/jsx-runtime") return runtime;
        if (Object.hasOwn(imports, id)) return imports[id];
        throw new Error("Unapproved test import");
      },
      window: { location: { reload: () => { calls.reload += 1; } } },
    }, { timeout: 1000 });
    return loadedModule.exports;
  }
  const messages = load("src/server/auth/tenant-context.ts", {}).TENANT_CONTEXT_MESSAGES as Record<string, string>;
  const signOut = { SignOutButton: () => jsx("button", {
    type: "button", "data-signout": true, onClick: () => { calls.signOut += 1; }, children: "Logga ut",
  }) };
  const denied = load("src/components/app-shell/NoTenantAccess.tsx", { "./SignOutButton": signOut });
  const unavailable = load("src/app/_components/TenantContextUnavailable.tsx", {
    "@/components/app-shell/SignOutButton": signOut,
  });
  const imports = {
    "next/navigation": { redirect: (destination: string): never => { throw new Redirect(destination); } },
    "@/components/app-shell/NoTenantAccess": denied,
    "./_components/TenantContextUnavailable": unavailable,
    "../_components/TenantContextUnavailable": unavailable,
    "@/server/auth/tenant-context": { TENANT_CONTEXT_MESSAGES: messages },
    "@/server/auth/resolve-tenant-context": { resolveTenantContext: async () => {
      calls.resolver += 1;
      if (options.throwContext) throw new Error("Synthetic unexpected resolver failure");
      return context;
    } },
    "@/server/authz/phase-a-surface": {
      resolveLandingRoute: (roles: unknown) => { calls.landing += 1; seen.landingRoles = roles; return options.landing ?? null; },
      resolvePhaseANavigation: (roles: unknown, lead: unknown) => { seen.navigation = { roles, lead }; return ["synthetic-navigation"]; },
      canAccessPhaseARoute: () => false,
    },
    "@/server/read-models/job-members": { readJobLeadAdmission: async () => {
      calls.job += 1; return { ok: options.jobOk !== false, admitted: true };
    } },
    "@/components/app-shell/AppShell": { AppShell: (props: Props) => {
      seen.shell = props; return jsx("section", { "data-shell": true, children: props.children });
    } },
  };
  const home = load("src/app/page.tsx", imports).default as () => Promise<unknown>;
  const layout = load("src/app/(app)/layout.tsx", imports).default as (props: Props) => Promise<unknown>;
  return { home, layout, calls, seen, messages };
}
const privateMarker = "SYNTHETIC_INTERNAL_DETAIL_MUST_NOT_RENDER";
const children = "SYNTHETIC_PROTECTED_CHILD_MUST_NOT_RENDER";

for (const route of ["home", "layout"] as const) {
  test(`${route}: typed SERVER_ERROR is a safe temporary alert, never denial or protected content`, async () => {
    const h = harness({ ok: false, code: "SERVER_ERROR", message: privateMarker, data: safeContext });
    const result = expand(await (route === "home" ? h.home() : h.layout({ children })));
    assert.equal(nodes(result, node => node.props.role === "alert").length, 1);
    assert.match(text(result), /Tillfälligt fel/);
    assert.ok(text(result).includes(h.messages.SERVER_ERROR));
    assert.ok(!text(result).includes("Ingen åtkomst"));
    for (const hidden of [privateMarker, children, safeContext.tenantId, safeContext.tenantName, safeContext.userEmail]) {
      assert.ok(!JSON.stringify(result).includes(hidden));
    }
    assert.equal(nodes(result, node => node.props["data-signout"] === true).length, 1);
    assert.equal(h.calls.resolver, 1);
    assert.equal(h.calls.job, 0); assert.equal(h.calls.landing, 0); assert.equal(h.seen.shell, undefined);
    assert.equal(h.calls.reload, 0); assert.equal(h.calls.signOut, 0);
  });
  test(`${route}: retry reloads only when deliberately pressed and keeps sign-out separate`, async () => {
    const h = harness({ ok: false, code: "SERVER_ERROR", message: privateMarker });
    const result = expand(await (route === "home" ? h.home() : h.layout({ children })));
    const retry = nodes(result, node => node.type === "button" && text(node) === "Försök igen");
    assert.equal(retry.length, 1); assert.equal(retry[0]!.props.type, "button");
    assert.equal(nodes(result, node => node.type === "form").length, 0);
    assert.equal(h.calls.reload, 0);
    (retry[0]!.props.onClick as () => void)();
    assert.equal(h.calls.reload, 1); assert.equal(h.calls.resolver, 1); assert.equal(h.calls.signOut, 0);
    const logout = nodes(result, node => node.props["data-signout"] === true)[0]!;
    (logout.props.onClick as () => void)();
    assert.equal(h.calls.signOut, 1); assert.equal(h.calls.reload, 1);
  });
  test(`${route}: missing membership retains permanent no-access and no current-page retry`, async () => {
    const h = harness(null);
    const missing = harness({ ok: false, code: "TENANT_MEMBERSHIP_REQUIRED", message: h.messages.TENANT_MEMBERSHIP_REQUIRED });
    const result = expand(await (route === "home" ? missing.home() : missing.layout({ children })));
    assert.match(text(result), /Ingen åtkomst/);
    assert.ok(text(result).includes(h.messages.TENANT_MEMBERSHIP_REQUIRED));
    assert.ok(!text(result).includes("Tillfälligt fel"));
    assert.equal(nodes(result, node => node.type === "button" && text(node) === "Försök igen").length, 0);
    assert.equal(nodes(result, node => node.props["data-signout"] === true).length, 1);
    assert.equal(missing.calls.job, 0); assert.equal(missing.seen.shell, undefined);
  });
  test(`${route}: unauthenticated result still redirects to login without rendering`, async () => {
    const h = harness({ ok: false, code: "UNAUTHENTICATED", message: privateMarker });
    await assert.rejects(route === "home" ? h.home() : h.layout({ children }),
      (error: unknown) => error instanceof Redirect && error.destination === "/login");
    assert.equal(h.calls.job, 0); assert.equal(h.seen.shell, undefined); assert.equal(h.calls.reload, 0);
  });
}

test("Home preserves role-derived landing and no-landing denial without a job read", async () => {
  const success = harness({ ok: true, data: safeContext }, { landing: "/my-jobs" });
  await assert.rejects(success.home(), (error: unknown) => error instanceof Redirect && error.destination === "/my-jobs");
  assert.equal(success.seen.landingRoles, safeContext.roles); assert.equal(success.calls.job, 0);
  const noLanding = harness({ ok: true, data: safeContext }, { landing: null });
  assert.match(text(expand(await noLanding.home())), /Ingen åtkomst/);
  assert.equal(noLanding.calls.landing, 1); assert.equal(noLanding.calls.reload, 0);
});
test("protected layout preserves its unexpected-throw safe denial rather than classifying an unknown error", async () => {
  const h = harness(null, { throwContext: true });
  const result = expand(await h.layout({ children }));
  assert.match(text(result), /Ingen åtkomst/); assert.ok(!text(result).includes(children));
  assert.ok(!text(result).includes("Synthetic unexpected resolver failure"));
  assert.ok(!text(result).includes("Försök igen")); assert.equal(h.calls.job, 0);
});
test("Home unexpected throw behavior remains unchanged", async () => {
  const h = harness(null, { throwContext: true });
  await assert.rejects(h.home(), /Synthetic unexpected resolver failure/);
  assert.equal(h.calls.landing, 0); assert.equal(h.calls.job, 0);
});
test("successful protected layout alone loads job admission, shell context, navigation and children", async () => {
  const h = harness({ ok: true, data: safeContext });
  const result = expand(await h.layout({ children: "Synthetic allowed child" }));
  assert.equal(h.calls.job, 1);
  assert.equal(h.seen.navigation?.roles, safeContext.roles); assert.equal(h.seen.navigation?.lead, true);
  const displayedContext = h.seen.shell?.context as Props;
  assert.equal(displayedContext.tenantName, safeContext.tenantName);
  assert.equal(displayedContext.userEmail, safeContext.userEmail);
  assert.deepEqual(Object.keys(displayedContext).sort(), ["tenantName", "userEmail"]);
  assert.ok(text(result).includes("Synthetic allowed child"));
  assert.ok(!text(result).includes("Tillfälligt fel")); assert.equal(h.calls.reload, 0);
});
test("successful context with failed job admission retains its distinct existing jobs warning", async () => {
  const h = harness({ ok: true, data: safeContext }, { jobOk: false });
  const result = expand(await h.layout({ children: "Synthetic allowed child" }));
  assert.ok(text(result).includes("Jobbbehörigheten kunde inte kontrolleras."));
  assert.ok(text(result).includes("Synthetic allowed child"));
  assert.equal(nodes(result, node => node.type === "form" && node.props.action === "/jobs").length, 1);
  assert.equal(h.seen.navigation?.lead, false); assert.equal(h.calls.reload, 0);
});
