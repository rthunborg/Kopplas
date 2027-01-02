"use client";

/**
 * Quote list (Story 6.2, Task 2.1 / AC1) — the thin `/quotes` (Offerter) index island.
 *
 * Renders the tenant's ACTIVE quotes (customer + latest-version status badge + version count +
 * latest quote number), each row linking to the detail at `/quotes/[id]`. A thin index — the
 * DETAIL is the heart of this story. NO deferred-workflow label; NO new nav item (Offerter
 * already exists in the seven-item shell).
 *
 * Story 10.6 requires quote creation to start from the reviewed calculation preview. The old
 * list-page quick-create form could not carry that review authority, so this page links to the
 * calculation workflow instead of exposing a submission that is guaranteed to fail.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import Link from "next/link";
import { StatusBadge } from "./StatusBadge";
import {
  lostOutcomeLabel,
  lostCategoryLabel,
  followUpToneLabel,
  followUpToneColor,
} from "./status";
import type { QuoteListRow } from "@/features/quotes/read";

/**
 * Story 10.2 (AC4): the status-filter options. The Förlorad/Avböjd value maps to status='lost' (the
 * single terminal token). A minimal owner-confirmed set — the pipeline read-model + follow-up
 * filters are Story 10.4, not here.
 */
const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "Alla" },
  { value: "draft", label: "Utkast" },
  { value: "sent", label: "Skickad" },
  { value: "accepted", label: "Accepterad" },
  { value: "lost", label: "Förlorad/Avböjd" },
];

function QuoteListReadFailure({ loadError, followUpsOnly = false }: { readonly loadError: string; readonly followUpsOnly?: boolean }) {
  const router = useRouter();
  const [isRetryPending, startRetry] = useTransition();
  const retryInFlight = useRef(false);
  const [retryFeedback, setRetryFeedback] = useState<{ offline: boolean } | null>(null);

  // Each attempt changes feedback identity, so even a batched no-op refresh releases the guard.
  useEffect(() => {
    if (!isRetryPending) retryInFlight.current = false;
  }, [isRetryPending, retryFeedback]);

  function retryRead() {
    if (retryInFlight.current || isRetryPending) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setRetryFeedback({ offline: true });
      return;
    }
    retryInFlight.current = true;
    setRetryFeedback({ offline: false });
    startRetry(() => router.refresh());
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <p
        role="alert"
        data-testid="quote-list-error"
        className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
      >
        {loadError}
      </p>
      <Button
        data-testid="quote-list-retry"
        onClick={retryRead}
        loading={isRetryPending}
        className="max-lg:min-h-11"
        aria-describedby="quote-list-retry-status"
      >
        Försök igen
      </Button>
      <p id="quote-list-retry-status" role="status" aria-live="polite" className="text-sm text-text-secondary">
        {isRetryPending
          ? (followUpsOnly ? "Läser uppföljningar igen…" : "Läser offerter igen…")
          : retryFeedback?.offline
            ? "Du verkar vara offline. Kontrollera anslutningen och försök igen."
            : retryFeedback
              ? (followUpsOnly ? "Kunde fortfarande inte läsa uppföljningarna." : "Kunde fortfarande inte läsa offerterna.")
              : ""}
      </p>
    </div>
  );
}

export function QuoteList({
  rows,
  loadError,
  canStartQuoteFromCalculation,
  followUpsUnavailable = false,
}: {
  readonly rows: readonly QuoteListRow[];
  readonly loadError: string | null;
  readonly followUpsUnavailable?: boolean;
  /** Server-derived route entitlement; never client-side authorization. */
  readonly canStartQuoteFromCalculation: boolean;
}) {
  // Story 10.2 (AC4): the status filter. Empty = all; "lost" surfaces the Förlustorsak column view.
  const [statusFilter, setStatusFilter] = useState<string>("");
  // Story 10.3 (AC2): the follow-up attribute filter. "" = all; "has" = quotes with an open follow-up;
  // "overdue" = quotes whose open follow-up is overdue (Europe/Stockholm boundary, computed server-side).
  const [followUpFilter, setFollowUpFilter] = useState<"" | "has" | "overdue">("");
  return (
    <section
      data-testid="quote-list"
      aria-labelledby="quotes-heading"
      className="flex min-w-0 flex-col gap-4 p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="quotes-heading" className="text-ds-24 font-medium tracking-tight text-text-primary">
          Offerter
        </h1>
        {canStartQuoteFromCalculation && (
          <Link
            href="/calculations"
            data-testid="new-quote-button"
            className="inline-flex min-h-control-md max-w-full w-fit items-center justify-center rounded-control border border-transparent bg-ink px-ds-6 text-ds-13 font-medium text-inverse-text hover:bg-n-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink max-lg:min-h-11"
          >
            Skapa offert från kalkyl
          </Link>
        )}
      </div>

      {loadError && (
        <QuoteListReadFailure loadError={loadError} />
      )}
      {!loadError && followUpsUnavailable && (
        <QuoteListReadFailure loadError="Uppföljningar kunde inte läsas in. Försök igen." followUpsOnly />
      )}

      {/* Story 10.2 (AC4): the status filter. Selecting Förlorad/Avböjd (→ status='lost') switches the
          list to the Förlustorsak column view surfacing the joined reason. */}
      <div className="flex flex-wrap items-end gap-3 rounded-control bg-sunken p-3">
        <label className="flex min-w-0 w-fit max-w-full flex-col gap-1 text-ds-13">
          <span className="text-text-secondary">Status</span>
          <select
            data-testid="quote-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-control-md max-w-full rounded-control border border-border-subtle bg-card px-3 text-ds-13 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink max-lg:min-h-11"
          >
            {STATUS_FILTER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        {/* Story 10.3 (AC2): the follow-up attribute filters — toggle buttons that narrow the list to
            quotes with an open follow-up / an OVERDUE open follow-up. Functional (correct rows), not
            decorative. Clicking an active filter clears it. */}
        <div className="flex min-w-0 flex-col gap-1 text-ds-13">
          <span className="text-text-secondary">Uppföljning</span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              data-testid="quote-filter-has-follow-up"
              disabled={followUpsUnavailable && followUpFilter !== "has"}
              aria-pressed={followUpFilter === "has"}
              onClick={() => setFollowUpFilter((f) => (f === "has" ? "" : "has"))}
              variant={followUpFilter === "has" ? "primary" : "secondary"}
              className="max-lg:min-h-11"
            >
              Har uppföljning
            </Button>
            <Button
              type="button"
              data-testid="quote-filter-overdue-follow-up"
              disabled={followUpsUnavailable && followUpFilter !== "overdue"}
              aria-pressed={followUpFilter === "overdue"}
              onClick={() =>
                setFollowUpFilter((f) => (f === "overdue" ? "" : "overdue"))
              }
              variant={followUpFilter === "overdue" ? "primary" : "secondary"}
              className="max-lg:min-h-11"
            >
              Försenad uppföljning
            </Button>
          </div>
        </div>
      </div>

      {(() => {
        // Filter by the selected status (empty = all). A quote's filterable status is its LATEST
        // version's status (the list projection already resolves it). Story 10.3 (AC2): additionally
        // narrow by the follow-up attribute filter — "has" (an open follow-up) / "overdue" (an overdue
        // open follow-up). The flags come from the list projection (UI-level; the read-model is 10.4).
        // Retain the selected filter for a successful reload, without an unsupported result.
        if (followUpsUnavailable && followUpFilter) return null;
        const filteredRows = rows.filter((r) => {
          if (statusFilter && r.latest_status !== statusFilter) return false;
          if (followUpFilter === "has" && !r.has_open_follow_up) return false;
          if (followUpFilter === "overdue" && !r.overdue_follow_up) return false;
          return true;
        });

        // Story 10.2 (AC4): under the Förlorad/Avböjd filter, render the table view with the
        // Förlustorsak column (surfacing the joined reason). Rendered even when empty so the column
        // header is always available in this filter view.
        if (statusFilter === "lost") {
          return (
            <div className="overflow-x-auto rounded-control border border-border-subtle">
              <table
                data-testid="quote-list-lost-table"
                className="w-full min-w-[32rem] text-ds-13"
              >
                <thead>
                  <tr className="border-b border-border-subtle bg-sunken text-left text-ds-11 uppercase tracking-wide text-text-secondary">
                    <th scope="col" className="px-3 py-2 font-medium">Kund</th>
                    <th scope="col" className="px-3 py-2 font-medium">Offert</th>
                    <th scope="col" className="px-3 py-2 font-medium">Förlustorsak</th>
                    <th scope="col" className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (loadError ? null : (
                    <tr>
                      <td colSpan={4} className="px-3 py-3 text-text-secondary">
                        Inga förlorade/avböjda offerter.
                      </td>
                    </tr>
                  )) : (
                    filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        data-testid="quote-list-lost-row"
                        className="border-b border-border-subtle last:border-b-0"
                      >
                        <td className="px-3 py-2 text-text-primary">
                          <Link
                            href={`/quotes/${row.id}`}
                            className="rounded-control font-medium text-text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                          >
                            {row.customer_display_name ?? "—"}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-text-secondary">
                          {row.latest_quote_number
                            ? `#${row.latest_quote_number}`
                            : "Utan nummer"}
                        </td>
                        <td data-testid="quote-list-lost-reason" className="px-3 py-2 text-text-primary">
                          {row.lost_reason
                            ? `${lostOutcomeLabel(row.lost_reason.outcome)} · ${lostCategoryLabel(row.lost_reason.category)}`
                            : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {row.latest_status ? (
                            <StatusBadge status={row.latest_status} />
                          ) : (
                            <span className="text-ds-12 text-text-tertiary">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          );
        }

        if (filteredRows.length === 0) {
          if (loadError) return null;
          return (
            <p data-testid="quote-list-empty" className="text-ds-13 text-text-secondary">
              {rows.length === 0
                ? "Inga offerter ännu. Öppna en kalkyl, granska underlaget och skapa offerten därifrån."
                : "Inga offerter matchar det valda statusfiltret."}
            </p>
          );
        }

        return (
          <ul className="flex flex-col divide-y divide-border-subtle overflow-hidden rounded-control border border-border-subtle bg-card">
            {filteredRows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/quotes/${row.id}`}
                  data-testid="quote-list-row"
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="break-words [overflow-wrap:anywhere] text-ds-13 font-medium text-text-primary">
                      {row.customer_display_name ?? "—"}
                    </span>
                    <span className="[overflow-wrap:anywhere] text-ds-12 text-text-secondary">
                      {row.latest_quote_number
                        ? `Offert #${row.latest_quote_number}`
                        : "Utan nummer"}{" "}
                      · {row.version_count}{" "}
                      {row.version_count === 1 ? "version" : "versioner"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Story 10.3 (AC2): an OVERDUE open follow-up escalates the row visually (a
                        StatusBadge-style badge — text-first, color redundant). Story 10.4 (Task 4.3):
                        the tone + label are drawn from the SHARED status.ts follow-up authority (the
                        named 10-3 deferral); the hardcoded rose literal that byte-duplicated
                        QUOTE_STATUS_COLORS.lost is deleted. */}
                    {!followUpsUnavailable && row.overdue_follow_up && (
                      <span
                        data-testid="quote-row-overdue-follow-up-badge"
                        className={[
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          followUpToneColor("overdue"),
                        ].join(" ")}
                      >
                        {followUpToneLabel("overdue")}
                      </span>
                    )}
                    {row.latest_status ? (
                      <StatusBadge status={row.latest_status} />
                    ) : (
                      <span className="text-ds-12 text-text-tertiary">—</span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        );
      })()}
    </section>
  );
}
