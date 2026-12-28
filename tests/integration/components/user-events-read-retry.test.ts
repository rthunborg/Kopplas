import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UserReadRetry } from "@/app/(app)/admin/users/[membershipId]/UserReadRetry";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("User event history read failure", () => {
  it("offers an explicit retry and independent return without refreshing on render", () => {
    const html = renderToStaticMarkup(createElement(UserReadRetry, { error: "Kunde inte läsa användaren." }));
    expect(html).toContain('role="alert">Kunde inte läsa användaren.');
    expect(html).toContain('type="button"');
    expect(html).toContain("Försök igen");
    expect(html).toContain('href="/admin/users"');
    expect(html).not.toMatch(/<form|<input|role="status"/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the not-found fallback and return link when no read error was supplied", () => {
    const html = renderToStaticMarkup(createElement(UserReadRetry, { error: null }));
    expect(html).toContain('role="alert">Användaren hittades inte.');
    expect(html).toContain('href="/admin/users"');
    expect(html).not.toMatch(/<button|<form|Försök igen/);
    expect(refresh).not.toHaveBeenCalled();
  });
});
