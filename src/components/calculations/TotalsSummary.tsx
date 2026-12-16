"use client";

/**
 * Totals / readiness summary (Story 5.2, Task 4.2 / AC1/AC4). Presentation-only: it takes a
 * pre-computed total (from the pure `totals.ts` engine-backed derivation — NEVER inline math
 * here) and DISPLAYS it as kronor via the single `formatOreAsKronor`/`oreToKronorString`
 * boundary. The excl/incl/both view is resolved by the engine's `selectVatDisplay`.
 *
 * öre/rounding wording appears ONLY here (a review summary), never in the row editor — the
 * everyday row inputs stay kronor/percent (AC6). On a narrow viewport this panel becomes an
 * inline block below the editor (the parent controls the responsive placement).
 */
import { oreToKronorString } from "@/features/calculations/money-input";
import type { SectionTotal } from "@/features/calculations/totals";
import type { VatDisplayView } from "@/lib/money";

export function TotalsSummary({
  total,
  view,
  inline = false,
}: {
  readonly total: SectionTotal;
  readonly view: VatDisplayView;
  /** True for the narrow summary below the workspace. */
  readonly inline?: boolean;
}) {
  return (
    <aside
      data-testid="totals-summary"
      data-inline={inline ? "true" : "false"}
      aria-label="Summering"
      className="flex min-w-0 flex-col gap-3"
    >
      <h2 className="text-section font-medium text-text-primary">Summering</h2>
      <dl className="grid min-w-0 grid-cols-1 divide-y divide-border-subtle rounded-sheet border border-border-subtle bg-card tabular-nums sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="min-w-0 px-[22px] py-5">
          <dt className="text-micro uppercase text-text-tertiary">Netto (exkl. moms)</dt>
          <dd data-testid="summary-net" className="mt-1.5 text-ds-24 leading-tight font-semibold tracking-[-0.025em] text-text-primary [overflow-wrap:anywhere]">
            {oreToKronorString(total.netOre)} kr
          </dd>
        </div>
        <div className="min-w-0 px-[22px] py-5">
          <dt className="text-micro uppercase text-text-tertiary">Moms</dt>
          <dd data-testid="summary-vat" className="mt-1.5 text-ds-24 leading-tight font-semibold tracking-[-0.025em] text-text-primary [overflow-wrap:anywhere]">
            {oreToKronorString(total.vatOre)} kr
          </dd>
        </div>
        <div className="min-w-0 px-[22px] py-5">
          <dt className="text-micro uppercase text-text-tertiary">Totalt (inkl. moms)</dt>
          <dd data-testid="summary-gross" className="mt-1.5 text-ds-24 leading-tight font-semibold tracking-[-0.025em] text-text-primary [overflow-wrap:anywhere]">
            {oreToKronorString(total.grossOre)} kr
          </dd>
        </div>
      </dl>
      <p className="text-caption text-text-tertiary">
        Belopp beräknas radvis och avrundas till hela öre av kalkylmotorn. Standardvy:{" "}
        {view.posture === "company_excl"
          ? "exkl. moms"
          : view.togglable
            ? "kan visas in-/exkl. moms"
            : "inkl. moms"}
        .
      </p>
    </aside>
  );
}
