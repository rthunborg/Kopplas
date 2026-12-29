"use client";

/**
 * Job/order list (Story 7.3, Task 2 / AC2) — the thin `/jobs` (Jobb/Order) index island.
 *
 * Renders the tenant's ACTIVE jobs (current customer + status + planned dates + source quote
 * number), each row linking to the detail at `/jobs/[id]`. A thin index — the DETAIL is the heart
 * of the story. The four AC2 filter/search controls (customer, status, planned-date, source-quote)
 * narrow the visible rows CLIENT-SIDE over the already-tenant-scoped rows.
 *
 * Since 2026-07-14 (owner decision — standalone job creation) the header carries the
 * "Skapa nytt jobb" create affordance (the `CalculationList` "Ny kalkyl" inline-expanding form
 * pattern): customer required + optional title/planned dates, wired to `createJobAction` → the
 * `createJob` command (NULL source refs; the server is the authority). On success it navigates to
 * the new job's detail.
 *
 * SCOPE GUARD (AC2, R-711): NO deferred-module column, control, label, badge, or link, and NO
 * placeholder for a deferred module (the `job-non-scope` guardrail enforces the exact forbidden
 * token/route list). Status is conveyed as TEXT (a11y — WCAG 1.4.1: never color alone). NO new nav
 * item — "Jobb/Order" already exists in the seven-item shell.
 */
import { createContext, useActionState, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { NavigationPendingHint, PendingHint } from "@/components/ui/NavigationPendingHint";
import { JobCardForm, type JobCardOptions } from "./JobCardForm";
import { useRouter } from "next/navigation";
import { FormErrorSummary, SelectField, TextField } from "@/components/crm/FormField";
import { createJobAction } from "@/features/jobs/actions";
import {
  JOB_ACTION_INITIAL,
  isRetryableJobError,
} from "@/features/jobs/action-state";
import { JOB_STATUSES, JOB_STATUS_LABELS, type JobListRow } from "@/features/jobs/types";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  return new Date(t).toLocaleDateString("sv-SE");
}

export interface JobCustomerOption {
  readonly id: string;
  readonly label: string;
}

/** The source-quote filter sentinel for STANDALONE jobs (quoteId === null) — "Utan källoffert".
 * A UUID can never collide with it. */
const NO_SOURCE_QUOTE = "__none__";

const initialFilters = { search: "", customer: "", status: "", date: "", quote: "" };
type Filters = typeof initialFilters;
const JobFilters = createContext<{
  filters: Filters;
  change: (patch: Partial<Filters>) => void;
} | null>(null);

/** Keep the user's local search during job selection, without writing names to the URL. */
export function JobFiltersProvider({ children }: { readonly children: ReactNode }) {
  const [filters, setFilters] = useState(initialFilters);
  const change = (patch: Partial<Filters>) => setFilters(current => ({ ...current, ...patch }));
  return <JobFilters.Provider value={{ filters, change }}>{children}</JobFilters.Provider>;
}

/** Hard departure is only safe when no in-memory selection or draft can be lost. */
export function canEscapePendingJobRead(input: {
  reading: boolean; selectedJobId?: string; filtered: boolean; touched: boolean;
  showCreate: boolean; createMode: "simple" | "card"; mutationPending: boolean;
  actionStatus: string; hasActionValues: boolean; formValues: readonly string[] | null;
}): boolean {
  return input.reading && !input.selectedJobId && !input.filtered && !input.touched
    && !input.mutationPending && input.actionStatus === "idle" && !input.hasActionValues
    && input.createMode === "simple" && (!input.showCreate || (input.formValues !== null && input.formValues.every(value => value === "")));
}

const actionClass = "inline-flex min-h-control-lg items-center rounded-full bg-ink px-4 py-1 text-ds-13 lg:min-h-control-md font-medium text-white hover:bg-n-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function JobList({
  selectedJobId,
  explicitMine,
  initialCreate = false,
  rows,
  loadError,
  customerOptions,
  optionsLoadError = false,
  bookingPanel,
  cardOptions,
  canCreate = true,
  personal = false,
}: {
  readonly selectedJobId?: string;
  readonly explicitMine: boolean;
  readonly initialCreate?: boolean;
  readonly rows: readonly JobListRow[];
  readonly loadError: string | null;
  /** The tenant's ACTIVE customers — the create form's required customer picker options. */
  readonly customerOptions: readonly JobCustomerOption[];
  /** True when the customer-options read FAILED — an empty picker then means "unknown", NOT
   * "no customers exist", so the form shows a neutral retry message instead of the misleading
   * add-a-customer hint (submit stays disabled). */
  readonly optionsLoadError?: boolean;
  readonly bookingPanel?: ReactNode;
  readonly cardOptions?: JobCardOptions;
  readonly canCreate?: boolean;
  readonly personal?: boolean;
}) {
  const router = useRouter();
  const [readRetryPending, startReadRetry] = useTransition();
  const readRetryActive = useRef(false);
  useEffect(() => { if (!readRetryPending) readRetryActive.current = false; }, [readRetryPending]);
  function retryRead() {
    if (readRetryPending || readRetryActive.current) return;
    readRetryActive.current = true;
    startReadRetry(() => router.refresh());
  }
  const optionsRecovery = <span className="inline-flex items-center align-middle">
    <button type="button" className="min-h-control-lg px-2 underline" aria-disabled={readRetryPending} onClick={retryRead}>Försök läsa jobbval igen</button>
    <PendingHint pending={readRetryPending} label="Läser jobbval…" />
  </span>;
  const selection = useContext(JobFilters);
  if (!selection) throw new Error("Missing Jobs filter provider");
  const { filters, change } = selection;
  const { customer: customerFilter, status: statusFilter, date: plannedDateFilter, quote: sourceQuoteFilter, search } = filters;
  const [showCreate, setShowCreate] = useState(initialCreate);
  const tableRegion = useRef<HTMLDivElement>(null);
  const simpleForm = useRef<HTMLFormElement>(null);
  const createTouched = useRef(false);
  useEffect(() => {
    const table = tableRegion.current;
    const current = table?.querySelector('[aria-current="page"]')?.closest("tr");
    if (table && current) {
      table.scrollTop = current.getBoundingClientRect().top - table.getBoundingClientRect().top
        + table.scrollTop - (table.clientHeight - current.clientHeight) / 2;
    }
  }, [selectedJobId, rows]);
  const [createMode, setCreateMode] = useState<"card" | "simple">("simple");
  const [state, formAction, pending] = useActionState(
    createJobAction,
    JOB_ACTION_INITIAL,
  );

  // On a successful create, navigate to the new job's detail.
  useEffect(() => {
    if (state.status === "success" && state.targetId) {
      router.push(`/jobs/${state.targetId}${explicitMine ? "?view=mine" : ""}`);
    }
  }, [state.status, state.targetId, router, explicitMine]);

  const v = (field: string, fallback: string): string =>
    state.values[field] || fallback;
  const retryable = isRetryableJobError(state);

  // The distinct customers + source quotes present in the tenant's jobs — the FILTER option sets
  // (distinct from `customerOptions`, the create form's full active-customer picker).
  const filterCustomerOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) {
      if (r.customerId && !seen.has(r.customerId)) {
        seen.set(r.customerId, r.customerDisplayName ?? r.customerId);
      }
    }
    return Array.from(seen, ([id, label]) => ({ id, label }));
  }, [rows]);

  const sourceQuoteOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows) {
      if (r.quoteId && !seen.has(r.quoteId)) {
        seen.set(
          r.quoteId,
          r.quoteNumber ? `Offert #${r.quoteNumber}` : "Utan nummer",
        );
      }
    }
    return Array.from(seen, ([id, label]) => ({ id, label }));
  }, [rows]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("sv-SE");
    return rows.filter((r) => {
      if (term && ![r.title, r.customerDisplayName, r.quoteNumber?.toString()].some(
        value => value?.toLocaleLowerCase("sv-SE").includes(term),
      )) return false;
      if (customerFilter && r.customerId !== customerFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      // The sentinel matches STANDALONE jobs (no source quote); a quote id matches its jobs.
      if (sourceQuoteFilter === NO_SOURCE_QUOTE) {
        if (r.quoteVersionId !== null) return false;
      } else if (sourceQuoteFilter && r.quoteId !== sourceQuoteFilter) {
        return false;
      }
      if (plannedDateFilter) {
        // Match on the planned START date (a thin equality filter — the index is minimal).
        if (r.plannedStartDate !== plannedDateFilter) return false;
      }
      return true;
    });
  }, [rows, customerFilter, statusFilter, sourceQuoteFilter, plannedDateFilter, search]);

  return (
    <section
      data-testid="job-list"
      aria-labelledby="jobs-heading"
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 id="jobs-heading" className={selectedJobId ? "sr-only" : "text-ds-24 font-medium tracking-tight text-text-primary"}>
          {personal ? "Mina jobb" : "Jobb/Order"}
        </h1>
        <input
          type="search"
          aria-label="Sök jobb, kund eller offertnummer"
          placeholder="Sök jobb, kund eller offertnummer"
          className="min-h-control-lg min-w-0 flex-1 basis-56 lg:min-h-control-md rounded-full border border-transparent bg-sunken px-3 text-table text-text-primary focus-visible:outline-2 focus-visible:outline-ink sm:max-w-[380px]"
          value={search}
          onChange={event => change({search: event.target.value})}
        />
        {!loadError && <p className="text-label tabular-nums text-text-tertiary">{filtered.length} av {rows.length} jobb</p>}
        {canCreate && (selectedJobId ? (
          <Link className={`${actionClass} ml-auto`} href={explicitMine ? "/jobs?view=mine&create=1" : "/jobs?create=1"}>
            Skapa nytt jobb
          </Link>
        ) : (
          <button type="button" data-testid="new-job-button" onClick={() => setShowCreate(s => !s)}
            aria-expanded={showCreate} className={`${actionClass} ml-auto`}>
            Skapa nytt jobb
          </button>
        ))}
      </div>

      {bookingPanel}

      {loadError && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          <span role="alert" data-testid="job-list-error">{loadError}</span>{" "}
          <span className="inline-flex items-center align-middle">
            <button type="button" className="min-h-control-lg px-2 underline" aria-disabled={readRetryPending} onClick={retryRead}>Försök läsa jobb igen</button>
            <PendingHint pending={readRetryPending} label="Läser jobb…" />
          </span>
        </div>
      )}

      {canCreate && showCreate && <div className="flex min-w-0 flex-col gap-4" onInputCapture={() => { createTouched.current = true; }} onChangeCapture={() => { createTouched.current = true; }}>
        {cardOptions && <div role="group" aria-label="Välj jobbformulär" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={createMode === "card"} onClick={() => { createTouched.current = true; setCreateMode("card"); }} className="min-h-11 rounded-md border border-zinc-300 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">Visa planeringskort</button>
          <button type="button" aria-pressed={createMode === "simple"} onClick={() => setCreateMode("simple")} className="min-h-11 rounded-md border border-zinc-300 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">Skapa enkelt jobb</button>
        </div>}
        {cardOptions && createMode === "card" && <JobCardForm options={cardOptions} optionsRecovery={optionsRecovery} />}
        {createMode === "simple" && <div>
        <form
          action={formAction}
          ref={simpleForm}
          onSubmitCapture={() => { createTouched.current = true; }}
          data-testid="new-job-form"
          className="flex max-w-xl flex-col gap-4 rounded-lg border border-zinc-200 bg-white p-4"
          noValidate
        >
          <FormErrorSummary message={state.formError} />
          {retryable && (
            <p role="status" className="text-sm text-amber-800">
              Försök igen.
            </p>
          )}
          {optionsLoadError ? (
            <p
              role="alert"
              data-testid="new-job-options-error"
              className="text-sm text-red-800"
            >
              Kunderna kunde inte läsas.
            </p>
          ) : customerOptions.length === 0 ? (
            <p className="text-sm text-zinc-600">
              Lägg till en kund först under Kunder för att skapa ett jobb.
            </p>
          ) : (
            <SelectField
              name="customer_id"
              label="Kund"
              required
              defaultValue={v("customer_id", "")}
              options={[
                { value: "", label: "Välj kund…" },
                ...customerOptions.map((c) => ({ value: c.id, label: c.label })),
              ]}
            />
          )}
          {optionsLoadError && optionsRecovery}
          <TextField name="title" label="Titel" defaultValue={v("title", "")} />
          <TextField
            name="planned_start_date"
            label="Planerat startdatum"
            type="date"
            defaultValue={v("planned_start_date", "")}
          />
          <TextField
            name="planned_end_date"
            label="Planerat slutdatum"
            type="date"
            defaultValue={v("planned_end_date", "")}
          />
          <div className="flex justify-end">
            {/* Disabled AFTER success too — the router.push is in flight; a second submit
                would create a duplicate job (double-submit guard). */}
            <button
              type="submit"
              disabled={
                pending ||
                state.status === "success" ||
                optionsLoadError ||
                customerOptions.length === 0
              }
              className="min-h-control-lg rounded-full bg-ink px-4 py-1 text-ds-13 font-medium text-white hover:bg-n-800 lg:min-h-control-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
            >
              {pending ? "Skapar…" : "Skapa jobb"}
            </button>
          </div>
        </form>
        </div>}
      </div>}

      {/* Filter / search controls (AC2). Status labels are TEXT (a11y). */}
      <div className="grid min-w-0 grid-cols-2 gap-3 text-table lg:grid-cols-4 lg:[&_select]:min-h-control-md lg:[&_input]:min-h-control-md [&_label]:min-w-0 [&_select]:min-w-0 [&_input]:min-w-0 [&_input]:max-w-full">
        <label className="flex flex-col gap-1 text-caption text-text-secondary">
          <span className="text-zinc-600">Kund</span>
          <select
            data-testid="job-filter-customer"
            value={customerFilter}
            onChange={(e) => change({ customer: e.target.value })}
            className="min-h-control-lg rounded-full border border-transparent bg-sunken px-3 py-1.5 text-table text-text-primary"
          >
            <option value="">Alla kunder</option>
            {filterCustomerOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-caption text-text-secondary">
          <span className="text-zinc-600">Status</span>
          <select
            data-testid="job-filter-status"
            value={statusFilter}
            onChange={(e) => change({ status: e.target.value })}
            className="min-h-control-lg rounded-full border border-transparent bg-sunken px-3 py-1.5 text-table text-text-primary"
          >
            <option value="">Alla statusar</option>
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {JOB_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-caption text-text-secondary">
          <span className="text-zinc-600">Planerat startdatum</span>
          <input
            type="date"
            data-testid="job-filter-planned-date"
            value={plannedDateFilter}
            onChange={(e) => change({ date: e.target.value })}
            className="min-h-control-lg rounded-full border border-transparent bg-sunken px-3 py-1.5 text-table text-text-primary"
          />
        </label>

        <label className="flex flex-col gap-1 text-caption text-text-secondary">
          <span className="text-zinc-600">Källoffert</span>
          <select
            data-testid="job-filter-source-quote"
            value={sourceQuoteFilter}
            onChange={(e) => change({ quote: e.target.value })}
            className="min-h-control-lg rounded-full border border-transparent bg-sunken px-3 py-1.5 text-table text-text-primary"
          >
            <option value="">Alla offerter</option>
            {/* Standalone jobs (no source quote) are filterable too — never invisible. */}
            <option value={NO_SOURCE_QUOTE}>Utan källoffert</option>
            {sourceQuoteOptions.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!loadError && filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-border-default p-5 text-label text-text-secondary">
          <p data-testid="job-list-empty">
            {canCreate ? "Inga jobb matchar. Skapa ett jobb med “Skapa nytt jobb” — ett jobb skapas också när en offert accepteras." : "Inga jobb matchar ditt urval."}
          </p>
          {rows.length > 0 && <button type="button" className="min-h-control-lg underline" onClick={() => change(initialFilters)}>Rensa sökningen och filtren</button>}
        </div>
      ) : !loadError && (
        <div ref={tableRegion} role="region" aria-label="Jobbtabell" tabIndex={0}
          className="max-h-[357px] min-w-0 overflow-auto rounded-card bg-sunken focus-visible:outline-2 focus-visible:outline-ink">
          <table className="w-full min-w-[640px] border-collapse text-left text-table text-text-secondary">
            <thead className="sticky top-0 z-10 bg-sunken text-micro uppercase text-text-tertiary">
              <tr className="[&_th]:border-b [&_th]:border-border-default [&_th]:px-4 [&_th]:py-3 [&_th]:font-medium">
                <th scope="col">Jobb</th><th scope="col">Kund</th><th scope="col">Status</th>
                <th scope="col" className="text-right">Källoffert</th><th scope="col" className="text-right">Planerat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filtered.map(row => (
                <tr key={row.id} data-testid="job-list-row"
                  className={`relative hover:bg-active [&_td]:px-4 [&_td]:py-3 ${row.id === selectedJobId ? "bg-n-200" : ""}`}>
                  <td className="max-w-72 break-words text-text-primary">
                    <Link href={`/jobs/${row.id}${explicitMine ? "?view=mine" : ""}`} prefetch={false}
                      onNavigate={(event) => {
                        if (!readRetryPending && !readRetryActive.current) return;
                        const formValues = simpleForm.current ? Array.from(simpleForm.current.elements).flatMap(element =>
                          element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement
                            ? element.name.startsWith("$ACTION_") ? [] : [element.value] : []) : null;
                        if (!canEscapePendingJobRead({ reading: readRetryPending || readRetryActive.current, selectedJobId,
                          filtered: Object.values(filters).some(Boolean), touched: createTouched.current, showCreate, createMode,
                          mutationPending: pending, actionStatus: state.status, hasActionValues: Object.keys(state.values).length > 0, formValues })) return;
                        const live = new URLSearchParams(window.location.search);
                        if (window.location.pathname !== "/jobs" || [...live.keys()].some(key => key !== "view" && key !== "create")
                          || (live.has("view") && live.get("view") !== "mine") || live.has("view") !== explicitMine
                          || (live.has("create") && live.get("create") !== "1")
                          || live.getAll("view").length > 1 || live.getAll("create").length > 1) return;
                        // Next invokes onNavigate only after ordinary click cancellation/modifier checks.
                        // Pristine only: edited forms/filters keep native SPA and its in-memory state.
                        event.preventDefault();
                        window.location.assign(`/jobs/${row.id}${explicitMine ? "?view=mine" : ""}`);
                      }}
                      data-testid="job-row" aria-label={row.title ?? row.customerDisplayName ?? "Jobb"} aria-current={row.id === selectedJobId ? "page" : undefined}
                      className="after:absolute after:inset-0 aria-[current=page]:font-medium aria-[current=page]:after:border-l-2 aria-[current=page]:after:border-signal focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink">
                      {row.title ?? row.customerDisplayName ?? "Jobb"}
                      <NavigationPendingHint label="Läser jobb…" />
                    </Link>
                  </td>
                  <td className="max-w-60 break-words">{row.customerDisplayName ?? "—"}</td>
                  <td>{JOB_STATUS_LABELS[row.status]}</td>
                  <td className="text-right tabular-nums">{row.quoteNumber ? `Offert #${row.quoteNumber}` : row.quoteVersionId !== null ? "Källoffert inte tillgänglig" : "Utan offertnummer"}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{formatDate(row.plannedStartDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
