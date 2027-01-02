import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UsersPage } from "@/components/admin-users/UsersPage";
import type { AdminUserRow } from "@/features/admin-users/read";

vi.mock("@/features/admin-users/actions", () => ({
  inviteAdminUserAction: () => { throw new Error("Directory rendering must not submit an invitation"); },
}));

// Static rendering has no mounted App Router. Preserve real navigation exports and
// links; any accidental refresh during render must fail rather than simulate a read.
vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({
    refresh: () => { throw new Error("Static directory rendering must not refresh"); },
  }),
}));

const membership = {
  status: "active", role: "admin", roles: ["admin"], createdAt: "2026-01-01",
};
const rows: AdminUserRow[] = [
  { ...membership, id: "first", email: "example@example.test" },
  { ...membership, id: "second", email: null },
];

function render(users: AdminUserRow[], loadError: string | null = null) {
  return renderToStaticMarkup(createElement(UsersPage, { rows: users, catalogue: null, loadError }));
}

describe("user directory read links", () => {
  it("keeps a separate idle status and stable name for each link, even when destinations match", () => {
    const html = render(rows);
    const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(links).toHaveLength(4);
    for (const [index, name] of ["example@example.test", "Händelser", "Inväntar inbjuden användare", "Händelser"].entries()) {
      const link = links[index];
      expect(link).toContain(`href="/admin/users/${rows[Math.floor(index / 2)].id}"`);
      expect(link).toContain(`aria-label="${name}"`);
      expect(link).toContain('data-pending="false"');
      expect(link).toContain('role="status" aria-live="polite"');
      expect(link).not.toMatch(/aria-disabled|aria-current|aria-busy/);
    }
    expect(html).toContain("active · admin");
    expect(html).toContain("Bjud in användare");
  });

  it("renders no destination or pending hint when the directory read fails without rows", () => {
    const html = render([], "Kunde inte läsa listan");
    expect(html).toContain('role="alert">Kunde inte läsa listan');
    expect(html).not.toMatch(/href="\/admin\/users\/|navigation-pending-hint/);
  });
});
