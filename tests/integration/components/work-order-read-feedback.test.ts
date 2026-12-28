import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WorkOrderFeedback } from "@/components/jobs/WorkOrderPane";

vi.mock("@/features/jobs/actions", () => ({
  createWorkOrderAction: vi.fn(),
  updateWorkOrderAction: vi.fn(),
  setWorkOrderAssigneesAction: vi.fn(),
  setWorkOrderStatusAction: vi.fn(),
  setWorkOrderDependenciesAction: vi.fn(),
  setJobWorkOrderDependenciesAction: vi.fn(),
  refetchJobWorkOrdersAction: vi.fn(),
}));

function render(props: Partial<ComponentProps<typeof WorkOrderFeedback>>) {
  return renderToStaticMarkup(createElement(WorkOrderFeedback, {
    prefix: "work-order", pending: false, error: null, ...props,
  }));
}

describe("Work order recovery feedback", () => {
  it("announces a read without repeating a stale alert or claiming a save", () => {
    const html = render({feedbackSource: "refresh", pending: true, error: "Tidigare fel"});
    expect(html).toContain('role="status"');
    expect(html).toContain("Hämtar aktuella uppgifter…");
    expect(html).not.toMatch(/Sparar|alert|Tidigare fel/);
  });

  it("keeps a failed refresh actionable and identifies the original attempt", () => {
    const html = render({feedbackSource: "refresh", error: "Kunde inte hämta.", reference: "ref-1"});
    expect(html).toContain('role="alert"');
    expect(html).toContain("Kunde inte hämta.");
    expect(html).toContain("Referens: ref-1");
    expect(html).not.toMatch(/bekräftat sparat|role="status"/);
  });

  it("treats a refreshed projection as guidance to review the draft", () => {
    const html = render({feedbackSource: "refresh", reference: "ref-2"});
    expect(html).toContain('role="status"');
    expect(html).toContain("Aktuella uppgifter är hämtade.");
    expect(html).toContain("Referens: ref-2");
    expect(html).not.toMatch(/alert|bekräftat sparat|save-status/);
  });

  it("preserves the separate write, dependency failure and idle states", () => {
    expect(render({feedbackSource: "save", pending: true})).toContain("Sparar…");
    const html = render({prefix: "job-work-order-dependencies", error: "Inaktuell.", reference: "ref-3"});
    expect(html).toContain('data-testid="job-work-order-dependencies-error"');
    expect(html).toContain("Inte bekräftat sparat. Inaktuell.");
    expect(html).toContain("Referens: ref-3");
    expect(render({})).toBe("");
  });
});
