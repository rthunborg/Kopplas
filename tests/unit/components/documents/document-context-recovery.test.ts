import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as ts from "typescript";
import { parseDocumentFilters, type DocumentFilters } from "@/features/documents/filters";
import * as filtersModule from "@/features/documents/filters";
import * as fileIndex from "@/features/files/file-index";
import type { DocumentsReadResult, DocumentRow } from "@/server/read-models/documents";

const require = createRequire(import.meta.url);
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
const TENANT = "10000000-0000-0000-0000-000000000001";
const ACTOR = "10000000-0000-0000-0000-000000000002";
const OWNER = "10000000-0000-0000-0000-000000000003";
const LINK = "10000000-0000-0000-0000-000000000004";
const FILE = "10000000-0000-0000-0000-000000000005";
const TEMPORARY = "Dokumenten kunde inte läsas in. Försök igen.";
const UNAVAILABLE = "Dokumenten är inte tillgängliga.";
type Context = Awaited<ReturnType<typeof import("@/server/auth/resolve-tenant-context").resolveTenantContext>>;
const healthyContext: Context = { ok: true, data: {
  tenantId: TENANT, userId: ACTOR, role: "tenant_admin", roles: ["tenant_admin"], status: "active", userEmail: null, tenantName: null,
} };
const row: DocumentRow = {
  linkId: LINK, fileId: FILE, module: "crm", ownerType: "customer", ownerId: OWNER,
  ownerLabel: "PRIVATE_OWNER_LABEL", displayName: "PRIVATE_DOCUMENT_NAME kept search", purpose: "crm_document",
  mimeType: "application/pdf", sizeBytes: 12, createdAt: "2026-12-31T12:00:00Z",
  lifecycleState: "linked", locked: false, canArchive: true, canRestore: false,
};
function success(rows: DocumentRow[] = [row], contextual = false): DocumentsReadResult {
  return { ok: true, data: { descriptor: {
    data: { rows, nextCursor: "PRIVATE_SYNTHETIC_CURSOR", ownerTypes: ["customer"], total: rows.length,
      facets: { module: [{ value: "crm", count: rows.length }], ownerType: [{ value: "customer", count: rows.length }], purpose: [{ value: "crm_document", count: rows.length }] } },
    entitlements: { withheld: [] },
    ...(contextual ? { context: { state: "available" as const, data: {
      ref: { module: "crm" as const, ownerType: "customer" as const, ownerId: OWNER },
      ownerLabel: "PRIVATE_CONTEXT_LABEL", contextReturnHref: `/customers/${OWNER}`,
    }, entitlements: { canOpenDocuments: true as const } } } : {}),
  } } };
}
const undoRow: DocumentRow = { ...row, linkId: "20000000-0000-0000-0000-000000000004", archived: true,
  lifecycleState: "archived", canArchive: false, canRestore: true };
const noFacets = { module: [], ownerType: [], purpose: [] };

type WorkspaceProps = Parameters<typeof import("@/components/documents/DocumentFilters").DocumentsWorkspace>[0];
type Page = (props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) => Promise<import("react").ReactNode>;
function compile(relative: string, imports: (name: string) => unknown) {
  const source = readFileSync(new URL(relative, root), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const compiled: { exports: Record<string, unknown> } = { exports: {} };
  new Function("require", "module", "exports", output)(imports, compiled, compiled.exports);
  return compiled.exports;
}

/** Full page source, real filter parser; only reads/actions/client boundaries are inert doubles. */
function harness(initial: DocumentsReadResult, context: Context) {
  const client = Object.freeze({ synthetic: true });
  const calls: string[] = [];
  let first = initial, currentContext = context, perRenderReads = 0, correlations = 0, lifecycleCalls = 0;
  const WorkspaceBoundary = () => null;
  const imports = (name: string): unknown => {
    switch (name) {
      case "react": return React;
      case "react/jsx-runtime": return require("react/jsx-runtime");
      case "node:crypto": return { randomUUID: () => { correlations += 1; return `30000000-0000-0000-0000-${String(correlations).padStart(12, "0")}`; } };
      case "@/server/db/supabase-server-client": return { createSupabaseServerClient: async () => { calls.push("client"); return client; } };
      case "@/server/auth/resolve-tenant-context": return { resolveTenantContext: async (options: { client: object }) => {
        assert.equal(options.client, client); calls.push("context"); return currentContext;
      } };
      case "@/server/read-models/documents": return { readDocuments: async (options: { client: object; filters: DocumentFilters }) => {
        assert.equal(options.client, client); calls.push(`documents:${options.filters.mode}`);
        perRenderReads += 1; return perRenderReads === 1 ? first : success([undoRow]);
      } };
      case "@/features/documents/filters": return { parseDocumentFilters };
      case "@/components/documents/DocumentFilters": return { DocumentsWorkspace: WorkspaceBoundary };
      case "@/components/ui/ReadLoadingRegion": return { ReadLoadingRegion: () => null };
      case "@/server/commands/documents/lifecycle": return { executeBoundDocumentLifecycle: async () => {
        lifecycleCalls += 1; throw new Error("Actual lifecycle must never be invoked");
      } };
      case "@/features/crm/read": return { readCustomerList: async () => {
        calls.push("customers"); return { rows: [{ id: OWNER, display_name: "PRIVATE_CUSTOMER_OPTION" }], error: null };
      } };
      case "@/features/calculations/read": return { readCalculationList: async () => {
        calls.push("calculations"); return { rows: [{ id: OWNER, title: "PRIVATE_CALCULATION_OPTION", customer_display_name: null }], error: null };
      } };
      case "@/features/jobs/read": return { readJobList: async () => {
        calls.push("jobs"); return { rows: [{ id: OWNER, title: "PRIVATE_JOB_OPTION" }], error: null };
      } };
      default: throw new Error("Unapproved document-page import");
    }
  };
  const page = compile("app/(app)/files/page.tsx", imports).default as Page;
  return {
    calls, correlations: () => correlations, lifecycleCalls: () => lifecycleCalls,
    update(next: DocumentsReadResult, nextContext: Context) { first = next; currentContext = nextContext; },
    async render(query: Record<string, string | string[] | undefined> = {}) {
      perRenderReads = 0;
      const outer = await page({ searchParams: Promise.resolve(query) });
      assert.ok(React.isValidElement(outer)); assert.equal(outer.type, React.Suspense);
      const child = (outer.props as { children: import("react").ReactElement<{ filters: DocumentFilters }> }).children;
      const content = child.type as (props: { filters: DocumentFilters }) => Promise<import("react").ReactElement<WorkspaceProps>>;
      const element = await content(child.props);
      assert.equal(element.type, WorkspaceBoundary);
      return { props: element.props, key: element.key };
    },
  };
}

/** Actual Workspace error branch SSR; no preview, upload or lifecycle helper is executed. */
function workspaceHtml(props: WorkspaceProps): string {
  const absent = () => null;
  const imports = (name: string): unknown => {
    switch (name) {
      case "react": return React;
      case "react/jsx-runtime": return require("react/jsx-runtime");
      case "next/navigation": return { useRouter: () => ({ refresh() { throw new Error("No automatic refresh"); }, replace() { throw new Error("No automatic navigation"); } }) };
      case "@/features/documents/filters": return filtersModule;
      case "@/features/files/file-index": return fileIndex;
      case "@/components/files/FileIndexUpload": return { FileIndexUpload: absent };
      case "@/features/documents/actions": return { createDocumentSignedAccessAction: () => { throw new Error("No signing"); } };
      case "./DocumentPreviewPane": return { DocumentPreviewPane: absent };
      case "./DocumentLifecycleActions": return { DocumentLifecycleActions: () => { throw new Error("No row controls on failed read"); } };
      case "@/components/crm/Dialog": return { Dialog: absent };
      default: throw new Error("Unapproved workspace import");
    }
  };
  const Workspace = compile("components/documents/DocumentFilters.tsx", imports).DocumentsWorkspace as (props: WorkspaceProps) => import("react").ReactNode;
  return renderToStaticMarkup(React.createElement(Workspace, props));
}
const queries = (mode: "active" | "archived", contextual: boolean) => ({
  mode, q: "kept search", from: "2026-01-01", to: "2026-12-31",
  ...(contextual ? { module: "crm", ownerType: "customer", ownerId: OWNER, purpose: "crm_document" } : {}),
});
function assertClosed(props: WorkspaceProps) {
  assert.deepEqual(props.rows, []); assert.deepEqual(props.undoRows, []); assert.deepEqual(props.actions, []);
  assert.equal(props.documentContext, null); assert.equal(props.authorityIdentity, "unavailable");
  assert.deepEqual(props.facets, noFacets); assert.equal(props.total, 0); assert.equal(props.nextCursor, null);
  assert.deepEqual(props.uploadOwnerOptions, { customer: [], calculation: [], job: [] });
  assert.equal(props.uploadOptionsLoadError, true);
  const serialized = JSON.stringify(props);
  for (const value of ["PRIVATE_", TENANT, ACTOR, LINK, FILE]) assert.equal(serialized.includes(value), false);
}

for (const mode of ["active", "archived"] as const) test(`failed independent context suppresses all dependent payload and work, ${mode}`, async () => {
  for (const contextual of [false, true]) {
    const visible = mode === "archived" ? undoRow : row;
    const h = harness(success([visible], contextual), { ok: false, code: "SERVER_ERROR", message: "PRIVATE_CONTEXT_ERROR" });
    const { props, key } = await h.render(queries(mode, contextual));
    assert.deepEqual(h.calls, ["client", `documents:${mode}`, "context"]);
    assertClosed(props); assert.equal(key, "unavailable");
    assert.equal(props.loadError, TEMPORARY);
    assert.equal(props.initialFilters.mode, mode); assert.equal(props.initialFilters.q, "kept search");
    assert.equal(props.initialFilters.from, "2026-01-01");
    assert.equal(props.initialFilters.to, "2026-12-31");
    assert.equal(props.initialFilters.ownerId, contextual ? OWNER : undefined);
    assert.equal(h.correlations(), 0); assert.equal(h.lifecycleCalls(), 0);
    const html = workspaceHtml(props);
    assert.match(html, /data-testid="file-index-error"/);
    assert.match(html, /role="alert">Dokumenten kunde inte läsas in\. Försök igen\./);
    assert.match(html, /<button type="button"[^>]*>Försök igen<\/button>/);
    assert.doesNotMatch(html, /PRIVATE_|file-index-row|documents-context-heading|documents-next-page|documents-result-count|file-index-empty/);
  }
});

test("unavailable rechecks retain neutral denial and contextual return without a temporary claim", async () => {
  for (const code of ["UNAUTHENTICATED", "TENANT_MEMBERSHIP_REQUIRED"] as const) {
    for (const contextual of [false, true]) {
      const h = harness(success([row], contextual), { ok: false, code, message: "PRIVATE_DENIAL_DETAIL" });
      const { props } = await h.render(queries("active", contextual));
      assertClosed(props); assert.equal(props.loadError, UNAVAILABLE);
      assert.deepEqual(h.calls, ["client", "documents:active", "context"]);
      assert.equal(h.correlations(), 0);
      const html = workspaceHtml(props);
      assert.match(html, /role="alert">Dokumenten är inte tillgängliga\./);
      if (contextual) {
        assert.match(html, /data-testid="documents-context-root"/);
        assert.doesNotMatch(html, />Försök igen<\/button>/);
      } else assert.match(html, />Försök igen<\/button>/);
      assert.doesNotMatch(html, /PRIVATE_|Försök igen\.<\/p>/);
    }
  }
});

test("initial document failures remain unchanged and never recheck context or fetch auxiliary data", async () => {
  for (const failure of [
    { ok: false as const, code: "SERVER_ERROR", message: TEMPORARY },
    { ok: false as const, code: "TENANT_ACCESS_DENIED", message: UNAVAILABLE },
    { ok: false as const, code: "VALIDATION_FAILED", message: "Kontrollera dokumentfiltren." },
  ]) {
    const h = harness(failure, healthyContext);
    const { props } = await h.render({ mode: "active" });
    assert.deepEqual(h.calls, ["client", "documents:active"]);
    assertClosed(props); assert.equal(props.loadError, failure.message);
    assert.equal(h.correlations(), 0); assert.equal(h.lifecycleCalls(), 0);
  }
});

for (const mode of ["active", "archived"] as const) test(`healthy ${mode} projection and action tuples are preserved without executing a mutation`, async () => {
  for (const contextual of [false, true]) {
    const visible = mode === "archived" ? undoRow : row;
    const initial = success([visible], contextual), h = harness(initial, healthyContext);
    const { props, key } = await h.render(queries(mode, contextual));
    assert.equal(props.loadError, null); assert.equal(key, `${TENANT}:${ACTOR}`);
    assert.equal(props.authorityIdentity, `${TENANT}:${ACTOR}`);
    assert.equal(props.rows[0], visible); assert.equal(props.total, 1);
    assert.equal(props.nextCursor, "PRIVATE_SYNTHETIC_CURSOR");
    assert.equal(props.documentContext?.state, contextual ? "available" : undefined);
    assert.deepEqual(h.calls, ["client", `documents:${mode}`, "context", "customers", "calculations", "jobs", ...(mode === "active" ? ["documents:archived"] : [])]);
    assert.equal(props.actions.length, mode === "active" ? 2 : 1);
    assert.equal(props.undoRows.length, mode === "active" ? 1 : 0);
    for (const action of props.actions) {
      assert.equal(typeof action.archiveDocumentAction, "function");
      assert.equal(typeof action.restoreDocumentAction, "function");
    }
    assert.equal(h.correlations(), props.actions.length * 2);
    assert.equal(h.lifecycleCalls(), 0);
  }
});

test("a separate explicit recovered read receives fresh healthy data without automatic replay", async () => {
  const h = harness(success(), { ok: false, code: "SERVER_ERROR", message: "PRIVATE_ERROR" });
  const failed = await h.render({ mode: "active", q: "kept search" });
  assertClosed(failed.props); assert.equal(h.correlations(), 0);
  h.calls.length = 0; h.update(success(), healthyContext);
  const recovered = await h.render({ mode: "active", q: "kept search" });
  assert.equal(recovered.props.loadError, null);
  assert.equal(recovered.props.rows[0], row);
  assert.equal(recovered.props.initialFilters.q, "kept search");
  assert.equal(h.calls[0], "client"); assert.equal(h.calls[1], "documents:active");
  assert.equal(h.calls[2], "context"); assert.equal(h.lifecycleCalls(), 0);
});
