import { Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import FilesPage from "@/app/(app)/files/page";
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";

vi.mock("@/server/db/supabase-server-client", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/server/auth/resolve-tenant-context", () => ({}));
vi.mock("@/server/commands/documents/lifecycle", () => ({}));
vi.mock("@/components/documents/DocumentFilters", () => ({}));
vi.mock("@/server/read-models/documents", () => ({}));
vi.mock("@/features/crm/read", () => ({}));
vi.mock("@/features/calculations/read", () => ({}));
vi.mock("@/features/jobs/read", () => ({}));

describe("Documents index read feedback", () => {
  it.each([
    { cursor: ["broken", "duplicate"] },
    { module: "crm", ownerType: "customer", ownerId: "broken" },
  ])("offers one clean native reset for invalid filters without reading rows", async (params) => {
    const page = await FilesPage({ searchParams: Promise.resolve(params) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('role="alert">Kontrollera dokumentfiltren.');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toMatch(/<a href="\/files"[^>]*data-testid="documents-context-root"[^>]*>Rensa filter<\/a>/);
    expect(html).not.toMatch(/broken|duplicate|aria-busy|file-index-row/);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });

  it("announces the suspended read outside the busy region without exposing filters or rows", async () => {
    const page = await FilesPage({ searchParams: Promise.resolve({ q: "private-search" }) });
    expect(page.type).toBe(Suspense);
    const html = renderToStaticMarkup(page.props.fallback);
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/<\/div><div role="status"[^>]*>[\s\S]*Läser in dokument…/);
    expect(html).not.toMatch(/private-search|documents-filter-error|file-index-row/);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
