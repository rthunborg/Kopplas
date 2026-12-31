import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { ReactNode } from "react";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { createElement } = React;
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const runtime: unknown = require("react/jsx-runtime");
const root = new URL("../../../../src/", import.meta.url);
const quoteId = "synthetic-own-quote";
const earlierId = "synthetic-earlier-version";
const latestId = "synthetic-latest-version";
const acceptanceId = "synthetic-acceptance";
const quoteFile = { linkId: "synthetic-commitment-link", fileId: "synthetic-commitment-file" };
const evidenceFile = { linkId: "synthetic-evidence-link", fileId: "synthetic-evidence-file" };

type FileRow = typeof quoteFile;
type Owner = { ownerType: "quote_version" | "quote_acceptance"; ownerId: string };
type FileRead = { files: FileRow[]; error: string | null };
type Detail = {
  versions: { id: string; status: string; quote_number_display: string }[];
  selectedVersionId: string;
  acceptanceIdByVersionId: Record<string, string>;
};
type ViewProps = { detail: Detail; acceptanceFilesPanel?: ReactNode; sentQuoteFilesPanel?: ReactNode };
type Page = (props: { params: Promise<{ quoteId: string; versionId: string }> }) => Promise<ReactNode>;
function detail(status: string, selectedVersionId = earlierId): Detail {
  return {
    versions: [
      { id: earlierId, status, quote_number_display: "SYNTHETIC-EARLIER" },
      { id: latestId, status: "sent", quote_number_display: "SYNTHETIC-LATEST" },
    ],
    selectedVersionId,
    acceptanceIdByVersionId: status === "accepted" ? { [earlierId]: acceptanceId } : {},
  };
}

/** Actual page, both actual panel helpers and actual CommitmentFilesPanel. All
 * application reads, client rows, acceptance upload view and Next views are inert
 * import-boundary stubs; no resolver, SDK, signing, action or provider is loaded. */
function setup(options: {
  detail?: Detail | null; error?: string | null; requestedVersionId?: string;
  quoteFiles?: FileRow[]; quoteError?: string | null; deferFiles?: boolean;
} = {}) {
  const resolvedDetail = options.detail === undefined ? detail("sent") : options.detail;
  const requestedVersionId = options.requestedVersionId ?? earlierId;
  const calls = {
    detail: [] as unknown[][],
    helpers: [] as { kind: string; detail: unknown; quoteId: unknown }[],
    files: [] as Owner[], documents: [] as unknown[], rows: [] as Record<string, unknown>[],
    evidence: [] as Record<string, unknown>[], view: [] as ViewProps[], navigation: 0,
  };
  const pending: (() => void)[] = [];
  const cache = new Map<string, Record<string, unknown>>();
  function load(relative: string): Record<string, unknown> {
    const cached = cache.get(relative);
    if (cached) return cached;
    const allowed = [
      "app/(app)/quotes/[quoteId]/versions/[versionId]/page.tsx",
      "features/files/quote-files-panel.tsx", "features/files/acceptance-panel.tsx",
      "components/files/CommitmentFilesPanel.tsx",
    ];
    assert.ok(allowed.includes(relative), "Only the exact page and view/helper modules may load");
    const source = readFileSync(new URL(relative, root), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS, esModuleInterop: true,
    } }).outputText;
    const loadedModule = { exports: {} as Record<string, unknown> };
    cache.set(relative, loadedModule.exports);
    const imports = (name: string): unknown => {
      if (name === "react") return React;
      if (name === "react/jsx-runtime") return runtime;
      if (name === "next/navigation") return { useRouter: () => {
        const refuseNavigation = () => { calls.navigation += 1; throw new Error("Synthetic view must not navigate or refresh"); };
        return { refresh: refuseNavigation, push: refuseNavigation, replace: refuseNavigation };
      } };
      if (name === "@/components/quotes/QuoteReadRetry") return { QuoteReadRetry: () => createElement("button", { type: "button", "data-synthetic-quote-retry": true }, "Synthetic read retry") };
      if (name === "next/link") return { __esModule: true, default: ({ children, ...props }: { children?: ReactNode }) => createElement("a", props, children) };
      if (name === "@/components/ui/NavigationPendingHint") return { NavigationPendingHint: () => createElement("span", { "data-synthetic-pending-hint": true }) };
      if (name === "@/features/quotes/read") return { readQuoteDetail: async (...args: unknown[]) => {
        calls.detail.push(args);
        return { detail: resolvedDetail, error: options.error ?? null };
      } };
      if (name === "@/components/quotes/QuoteDetailView") return { QuoteDetailView: (props: ViewProps) => {
        calls.view.push(props);
        assert.equal(props.detail, resolvedDetail);
        return createElement("section", { "data-synthetic-detail": true }, props.acceptanceFilesPanel, props.sentQuoteFilesPanel);
      } };
      if (name === "@/features/files/acceptance-panel" || name === "@/features/files/quote-files-panel") {
        const acceptance = name.endsWith("acceptance-panel");
        const exportName = acceptance ? "renderAcceptanceFilesPanel" : "renderSentQuoteFilesPanel";
        const actual = load(acceptance ? "features/files/acceptance-panel.tsx" : "features/files/quote-files-panel.tsx")[exportName] as (value: Detail, id: string) => Promise<ReactNode>;
        return { [exportName]: (value: Detail, id: string) => {
          calls.helpers.push({ kind: acceptance ? "acceptance" : "commitment", detail: value, quoteId: id });
          return actual(value, id);
        } };
      }
      if (name === "@/features/files/read") return { readEntityFiles: (owner: Owner) => {
        calls.files.push({...owner});
        const response: FileRead = owner.ownerType === "quote_acceptance"
          ? { files: [evidenceFile], error: null }
          : { files: options.quoteFiles ?? [quoteFile], error: options.quoteError ?? null };
        if (!options.deferFiles) return Promise.resolve(response);
        return new Promise<FileRead>((resolve) => pending.push(() => resolve(response)));
      } };
      if (name === "@/server/read-models/document-context") return { readEntityDocumentsLink: async (owner: unknown) => {
        assert.ok(owner !== null && typeof owner === "object" && !Array.isArray(owner));
        calls.documents.push({...owner}); return null;
      } };
      if (name === "@/components/documents/EntityDocumentsLink") return { EntityDocumentsLink: ({ link }: { link: unknown }) => { assert.equal(link, null); return null; } };
      if (name === "@/components/files/CommitmentFilesPanel") return load("components/files/CommitmentFilesPanel.tsx");
      if (name === "@/components/files/FilePreviewRow") return { FilePreviewRow: (props: Record<string, unknown>) => {
        calls.rows.push(props); return createElement("li", { "data-synthetic-commitment-row": true }, "Synthetic locked file row");
      } };
      if (name === "@/components/files/EntityFilePanel") return { EntityFilePanel: (props: Record<string, unknown>) => {
        calls.evidence.push(props); return createElement("section", { "data-synthetic-evidence-panel": true }, "Synthetic acceptance evidence");
      } };
      throw new Error("Unapproved version commitment test import");
    };
    runInNewContext(compiled, { require: imports, module: loadedModule, exports: loadedModule.exports }, { timeout: 1000 });
    return loadedModule.exports;
  }
  const page = load("app/(app)/quotes/[quoteId]/versions/[versionId]/page.tsx") as { default: Page; dynamic: string };
  async function render() {
    const node = await page.default({ params: Promise.resolve({ quoteId, versionId: requestedVersionId }) });
    const html = renderToStaticMarkup(node);
    assert.equal(page.dynamic, "force-dynamic");
    assert.deepEqual(calls.detail, [[quoteId, requestedVersionId]]);
    assert.equal(calls.navigation, 0);
    return html;
  }
  return { render, calls, pending, resolvedDetail };
}
function assertHelpers(h: ReturnType<typeof setup>) {
  assert.deepEqual(h.calls.helpers.map(call => call.kind), ["acceptance", "commitment"]);
  for (const call of h.calls.helpers) { assert.equal(call.detail, h.resolvedDetail); assert.equal(call.quoteId, quoteId); }
  assert.equal(h.calls.view.length, 1);
}
function assertLockedRow(h: ReturnType<typeof setup>, selectedId: string) {
  assert.equal(h.calls.rows.length, 1);
  const row = h.calls.rows[0];
  assert.equal(row.file, quoteFile);
  assert.equal(row.ownerType, "quote_version"); assert.equal(row.ownerId, selectedId);
  assert.equal(row.parentQuoteId, quoteId); assert.equal(row.parentVersionId, selectedId);
  assert.equal(row.purpose, "quote_pdf"); assert.equal(row.uploadInputId, undefined);
}

test("earlier sent version uses its resolved locked files rather than the latest timeline version", async () => {
  const h = setup(); const html = await h.render(); assertHelpers(h);
  assert.deepEqual(h.calls.files, [{ ownerType: "quote_version", ownerId: earlierId }]);
  assert.deepEqual(h.calls.documents, [{ module: "quotes", ownerType: "quote_version", ownerId: earlierId }]);
  assertLockedRow(h, earlierId);
  assert.match(html, /commitment-file-panel/); assert.match(html, /Offertfiler \(låsta\)/);
  assert.equal(h.calls.evidence.length, 0); assert.doesNotMatch(html, /synthetic-evidence-panel|<form/);
});

test("accepted version retains separate acceptance evidence and selected-version commitment slots", async () => {
  const value = detail("accepted"), original = JSON.stringify(value);
  const h = setup({ detail: value }); const html = await h.render(); assertHelpers(h);
  assert.deepEqual(h.calls.files, [
    { ownerType: "quote_acceptance", ownerId: acceptanceId },
    { ownerType: "quote_version", ownerId: earlierId },
  ]);
  assertLockedRow(h, earlierId); assert.equal(h.calls.evidence.length, 1);
  const evidence = h.calls.evidence[0];
  assert.equal(evidence.ownerType, "quote_acceptance"); assert.equal(evidence.ownerId, acceptanceId);
  assert.equal(evidence.purpose, "acceptance_evidence"); assert.equal(evidence.parentQuoteId, quoteId);
  assert.equal(evidence.parentVersionId, earlierId); assert.deepEqual(evidence.files, [evidenceFile]);
  assert.match(html, /synthetic-evidence-panel/); assert.match(html, /commitment-file-panel/);
  assert.equal(JSON.stringify(value), original);
});

for (const missing of [false, true]) {
  test(missing ? "no selected version performs no file lookup" : "selected draft performs no file lookup despite later sent versions", async () => {
    const value = detail("draft"); if (missing) value.selectedVersionId = "synthetic-no-selected-version";
    const h = setup({ detail: value }); const html = await h.render(); assertHelpers(h);
    assert.equal(h.calls.files.length, 0); assert.equal(h.calls.documents.length, 0);
    assert.equal(h.calls.rows.length, 0); assert.equal(h.calls.evidence.length, 0);
    assert.equal(h.calls.view[0].sentQuoteFilesPanel, null); assert.equal(h.calls.view[0].acceptanceFilesPanel, null);
    assert.doesNotMatch(html, /commitment-file-panel|synthetic-evidence-panel/);
  });
}

test("successful empty commitment read keeps the canonical helper's null panel", async () => {
  const h = setup({ quoteFiles: [] }); const html = await h.render(); assertHelpers(h);
  assert.deepEqual(h.calls.files, [{ ownerType: "quote_version", ownerId: earlierId }]);
  assert.equal(h.calls.documents.length, 0); assert.equal(h.calls.rows.length, 0);
  assert.equal(h.calls.view[0].sentQuoteFilesPanel, null); assert.doesNotMatch(html, /commitment-file-panel/);
});

test("commitment read error retains the actual locked-panel error surface without fabricating a file", async () => {
  const h = setup({ quoteFiles: [], quoteError: "Syntetiskt generiskt läsfel" });
  const html = await h.render(); assertHelpers(h);
  assert.match(html, /commitment-file-list-error/); assert.match(html, /role="alert"/);
  assert.match(html, /Syntetiskt generiskt läsfel/); assert.equal(h.calls.rows.length, 0);
  assert.deepEqual(h.calls.documents, [{ module: "quotes", ownerType: "quote_version", ownerId: earlierId }]);
  assert.doesNotMatch(html, /synthetic-commitment-row|<form/);
});

for (const failed of [false, true]) {
  test(failed ? "quote read failure returns before either helper" : "missing quote returns before either helper", async () => {
    const h = setup({ detail: null, error: failed ? "Syntetiskt generiskt läsfel" : null });
    const html = await h.render();
    assert.match(html, failed ? /quote-detail-failed/ : /quote-not-found/);
    assert.equal(h.calls.helpers.length, 0); assert.equal(h.calls.files.length, 0);
    assert.equal(h.calls.documents.length, 0); assert.equal(h.calls.view.length, 0);
    assert.doesNotMatch(html, /commitment-file-panel|synthetic-evidence-panel/);
  });
}

test("invalid route version uses the reader-resolved selected version for every commitment owner argument", async () => {
  // The actual reader owns fallback policy; this page test supplies its resolved
  // result and proves the untrusted route id is not substituted into file reads.
  const h = setup({ detail: detail("sent", latestId), requestedVersionId: "synthetic-invalid-requested-version" });
  const html = await h.render(); assertHelpers(h); assertLockedRow(h, latestId);
  assert.deepEqual(h.calls.files, [{ ownerType: "quote_version", ownerId: latestId }]);
  assert.deepEqual(h.calls.documents, [{ module: "quotes", ownerType: "quote_version", ownerId: latestId }]);
  assert.match(html, /commitment-file-panel/); assert.doesNotMatch(html, /synthetic-invalid-requested-version/);
});

test("accepted-version helper reads both start before either fabricated read settles", async () => {
  const h = setup({ detail: detail("accepted"), deferFiles: true });
  const rendering = h.render();
  await new Promise<void>((resolve) => setImmediate(resolve));
  try {
    assert.deepEqual(h.calls.helpers.map(call => call.kind), ["acceptance", "commitment"]);
    assert.equal(h.calls.files.length, 2); assert.equal(h.calls.view.length, 0);
  } finally {
    for (const resolve of h.pending) resolve();
    await rendering;
  }
  assertHelpers(h);
});
