"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/NavigationPendingHint";
import { CustomerDialog } from "./CustomerDialog";
import { CUSTOMER_TYPE_LABELS } from "./customer-presentation";
import { selectDirectory } from "./directory-selection";
import type { CustomerDirectory } from "@/features/crm/workspace-read";
import { JOB_STATUS_LABELS } from "@/features/jobs/types";
import type { CustomerType } from "@/server/commands/crm/validation";

const TYPE_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "Alla kundtyper" },
  ...(
    Object.entries(CUSTOMER_TYPE_LABELS) as [CustomerType, string][]
  ).map(([value, label]) => ({ value, label })),
];

const field = "min-h-control-lg min-w-0 rounded-full bg-sunken px-3 text-table text-text-primary placeholder:text-text-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md";
const column = "flex min-h-0 min-w-0 flex-col";
const heading = "flex items-baseline justify-between gap-2 border-t border-t-border-strong border-b border-b-border-default bg-n-100 px-4 py-3 text-body font-medium text-text-primary";
const scroll = "min-h-0 max-h-64 flex-auto overflow-y-auto overscroll-contain lg:max-h-none";
const caption = "text-caption uppercase tracking-[0.09em] text-text-tertiary";
const summaryLabel = "text-micro uppercase text-text-tertiary";
const summaryValue = "mt-1.5 rounded-[17px] bg-card px-3.5 py-1.5 text-ds-14 leading-[22px]";
const hint = "p-4 text-table text-text-secondary";
const selected = "bg-n-200 font-medium shadow-[inset_3px_0_0_var(--color-signal)]";
const focused = "underline decoration-2 underline-offset-4";

export function CustomerList({ directory, currentCustomerId }: {
  readonly directory: CustomerDirectory;
  readonly currentCustomerId?: string;
}) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [facilityId, setFacilityId] = useState<string | null>(null);
  const [sort, setSort] = useState("name-asc");
  const { items, filtered, current, facility, facilities, jobs, byCustomer, byFacility, facilityActive } =
    useMemo(() => selectDirectory(directory, { query, typeFilter, sort, checkedId, currentCustomerId, facilityId }),
      [directory, query, typeFilter, sort, checkedId, currentCustomerId, facilityId]);
  const loadError = directory.error;
  const jobsReady = directory.jobs.state === "ready";

  // ── FAILED state ──────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <section className="min-w-0">
        {!currentCustomerId && <h1 className="text-title font-medium">Kunder</h1>}
        <div
          role="alert"
          data-testid="customers-failed"
          className="mt-6 rounded-card border border-risk-text bg-risk-surface p-6"
        >
          <p className="flex items-center gap-2 text-body font-medium text-risk-text">
            <ErrorIcon />
            Kundlistan kunde inte läsas in.
          </p>
          <p className="mt-1 text-body text-risk-text">{loadError}</p>
          {/* Retry the current customer context with a fresh document, independent of client navigation. */}
          <a
            href={currentCustomerId ? `/customers/${encodeURIComponent(currentCustomerId)}` : "/customers"}
            className="mt-4 inline-flex min-h-control-lg items-center rounded-control border border-risk-text bg-card px-3 py-1.5 text-body font-medium text-risk-text hover:bg-risk-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            Försök igen
          </a>
        </div>
      </section>
    );
  }

  const isEmpty = items.length === 0;
  const isNoResults = !isEmpty && filtered.length === 0;

  return (
    <section className={`grid min-w-0 gap-5 ${currentCustomerId ? "" : "xl:px-10"}`} aria-label="Kundregister">
      {!currentCustomerId && <h1 className="-mb-1 text-table font-medium leading-4 text-text-tertiary">Kunder</h1>}
      <div className="flex flex-wrap items-center gap-3">
        {!isEmpty && <>
          <label className="relative min-w-0 flex-[1_1_220px] sm:max-w-[380px]">
            <span className="sr-only">Sök kund</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary">
              <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
            </svg>
            <input id="customer-search" type="search" value={query} onChange={event => {
              setQuery(event.target.value);
              setFacilityId(null);
            }} placeholder="Sök kund, anläggning eller adress" className={`${field} w-full pl-9`} />
          </label>
          <span className="text-table tabular-nums text-text-tertiary">
            {filtered.length !== items.length && `${filtered.length} av `}{items.length} {items.length === 1 ? "kund" : "kunder"}
          </span>
          <select aria-label="Filtrera typ" id="customer-type-filter" value={typeFilter} onChange={event => {
            setTypeFilter(event.target.value);
            setFacilityId(null);
          }} className={field}>
            {TYPE_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
          <select aria-label="Sortera kunder" id="customer-sort" value={sort} onChange={event => setSort(event.target.value)} className={field}>
            <option value="name-asc">Namn stigande A–Ö</option>
            <option value="name-desc">Namn fallande Ö–A</option>
          </select>
          {(query || typeFilter !== "all") && (
            <button type="button" onClick={() => { setQuery(""); setTypeFilter("all"); setFacilityId(null); }}
              className="min-h-control-lg text-label font-medium underline underline-offset-4">Återställ filter</button>
          )}
        </>}
        <button type="button" onClick={() => setCreateOpen(true)} data-testid="new-customer-button"
          className="ml-auto inline-flex min-h-control-lg items-center gap-2 rounded-full bg-ink px-4 text-table font-medium text-white hover:bg-n-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md">
          <PlusIcon /> Ny kund
        </button>
      </div>
      {!directory.facilities && <p role="alert" className="rounded-card bg-risk-surface p-3 text-risk-text">
        Anläggningarna kunde inte läsas in. Sökningen omfattar bara kunder.
      </p>}

      {/* ── EMPTY state ── */}
      {isEmpty && (
        <div
          data-testid="customers-empty"
          className="mt-6 rounded-card border border-dashed border-border-strong bg-card px-ds-8 py-ds-12 text-center"
        >
          <p className="text-ds-17 font-medium text-text-primary">Inga kunder ännu</p>
          <p className="mx-auto mt-1 max-w-80 text-table text-text-secondary">
            Skapa din första kund för att komma igång.
          </p>
          <p className="mt-2 text-label text-text-secondary">Välj Ny kund ovan.</p>
        </div>
      )}

      {/* ── NO-RESULTS state (distinct from empty) ── */}
      {isNoResults && (
        <div
          data-testid="customers-no-results"
          className="mt-6 rounded-card border border-dashed border-border-strong bg-card px-ds-8 py-ds-12 text-center"
        >
          <p className="text-ds-17 font-medium text-text-primary">Inga träffar</p>
          <p className="mx-auto mt-1 max-w-80 text-table text-text-secondary">
            Ingen kund matchar din sökning eller ditt filter. Justera och försök igen.
          </p>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="grid min-w-0 divide-y divide-border-subtle overflow-hidden rounded-card bg-sunken lg:h-[min(460px,62vh)] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <div className="max-h-80 min-w-0 overflow-y-auto overscroll-contain lg:max-h-none">
            <table className="w-full table-fixed text-left text-ds-14 leading-5">
              <caption className="sr-only">Kundlista</caption>
              <thead className="sticky top-0 z-10">
                <tr>
                  <th scope="col" aria-label="Kund" aria-sort={sort === "name-asc" ? "ascending" : "descending"}>
                    <div className={heading}>
                      <span className={facilityActive ? undefined : focused}>Kund</span>
                      <Count value={filtered.length} />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody data-testid="customers-table-body">
                {filtered.map(item => (
                  <tr key={item.id} data-selected={checkedId === item.id}>
                    <td className={`border-b border-border-subtle p-0 ${item.id === current?.id ? facilityActive ? "bg-n-100" : selected : "hover:bg-n-100"}`}>
                      <div className="flex min-w-0 items-center pr-4">
                        <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                          <input type="checkbox" aria-label={`Välj ${item.displayName}`} checked={checkedId === item.id}
                            onChange={event => { setCheckedId(event.target.checked ? item.id : null); setFacilityId(null); }}
                            className="size-4 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
                        </label>
                        <div className="relative grid min-w-0 flex-1 gap-[3px] py-3.5">
                          <Link href={`/customers/${item.id}`} aria-label={item.displayName} aria-current={currentCustomerId === item.id ? "page" : undefined}
                            onNavigate={() => setFacilityId(null)}
                            className="flex min-w-0 items-center text-text-primary after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ink">
                            <span className="min-w-0 truncate">{item.displayName}</span>
                            <span className="shrink-0"><NavigationPendingHint label="Laddar kund…" /></span>
                          </Link>
                          <span className={`${caption} truncate`}>{[item.typeLabel, item.identifier || item.city].filter(Boolean).join(" · ")}</span>
                        </div>
                        {directory.facilities && <span className={`${caption} ml-2 shrink-0 tabular-nums`}>{byCustomer.get(item.id)?.length ?? 0} anl.</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section aria-label="Anläggning" className={column}>
            <h2 className={heading}><span className={facilityActive ? focused : undefined}>Anläggning</span>
              {current && directory.facilities && <Count value={facilities.length} />}</h2>
            <div className={scroll}>
              {!current ? <p className={hint}>Välj en kund i listan.</p>
                : !directory.facilities ? <p className={hint}>Anläggningarna är inte tillgängliga.</p>
                : facilities.length === 0 ? <p className={hint}>Inga anläggningar ännu.</p>
                : facilities.map(f => (
                  <button type="button" key={f.id} onClick={() => setFacilityId(f.id)}
                    aria-pressed={facility?.id === f.id}
                    className={`flex min-h-[68px] w-full items-center gap-3 border-b border-border-subtle px-4 py-3.5 text-left text-ds-14 leading-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${facility?.id === f.id ? facilityActive ? selected : "bg-n-100" : "hover:bg-n-100"}`}>
                    <span className="grid min-w-0 flex-1 gap-[3px]">
                      <span className="truncate">{f.name}</span>
                      {f.address && <span className={`${caption} truncate`}>{f.address}</span>}
                    </span>
                    {jobsReady && <span className={`${caption} tabular-nums`}>{byFacility.get(f.id)?.length ?? 0} jobb</span>}
                  </button>
                ))}
            </div>
          </section>
          <section aria-label="Jobb" className={column}>
            <h2 className={heading}>Jobb {facility && jobsReady && <Count value={jobs.length} />}</h2>
            <div className={scroll}>
              {directory.jobs.state === "denied" ? <p className={hint}>Du har inte åtkomst till jobb.</p>
                : directory.jobs.state === "failed" ? <p role="alert" className="p-4 text-table text-risk-text">Jobben kunde inte läsas in.</p>
                : !facility ? <p className={hint}>Välj en anläggning för att se jobb.</p>
                : jobs.length === 0 ? <p className={hint}>Inga jobb att visa för anläggningen.</p>
                : jobs.map(job => (
                  <Link key={job.id} href={`/jobs/${job.id}`} aria-label={`${job.title || "Jobb"} ${JOB_STATUS_LABELS[job.status]}`} className="grid min-h-control-lg gap-1.5 border-b border-border-subtle px-4 py-3.5 text-ds-14 leading-5 hover:bg-n-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{job.title || "Jobb"}</span>
                      <span className="shrink-0"><NavigationPendingHint label="Läser jobb…" /></span>
                    </span>
                    <span className="flex items-center gap-1.5 font-medium text-text-primary">
                      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${job.status === "in_progress" ? "bg-signal" : "bg-text-secondary"}`} />
                      {JOB_STATUS_LABELS[job.status]}
                    </span>
                  </Link>
                ))}
            </div>
          </section>
        </div>
      )}
      {facilityActive && facility ? (
        <section className="min-w-0 rounded-card bg-card p-5 [overflow-wrap:anywhere]">
          <h2 className={caption}>Anläggningsinformation</h2>
          <p className="mt-1 text-heading font-medium">{facility.name}</p>
          <p className="mt-2 text-table text-text-secondary">{facility.address || "Adress saknas"}</p>
        </section>
      ) : current && !currentCustomerId ? (
        <section aria-label="Kundkort" className="min-w-0 rounded-card bg-sunken [overflow-wrap:anywhere]">
          <h2 className="grid gap-1 px-4 pt-5 pb-[18px] sm:px-6">
            <span className={summaryLabel}>
              Kundkort{directory.facilities && ` · ${facilities.length} ${facilities.length === 1 ? "anläggning" : "anläggningar"}`}
            </span>
            <span className="text-heading font-medium leading-7">{current.displayName}</span>
          </h2>
          <h3 className="border-t border-border-strong bg-n-100 px-4 py-[11px] text-body font-medium sm:px-6">Grunduppgifter</h3>
          <dl className="grid gap-x-5 gap-y-4 px-4 pt-4 pb-5 sm:grid-cols-2 sm:px-6 xl:grid-cols-4">
            <div><dt className={summaryLabel}>Kundtyp</dt><dd className={summaryValue}>{current.typeLabel}</dd></div>
            <div><dt className={summaryLabel}>E-post</dt><dd className={summaryValue}>{current.email || "—"}</dd></div>
            <div><dt className={summaryLabel}>Telefon</dt><dd className={summaryValue}>{current.phone || "—"}</dd></div>
            <div><dt className={summaryLabel}>Ort</dt><dd className={summaryValue}>{current.city || "—"}</dd></div>
          </dl>
        </section>
      ) : null}

      <CustomerDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        mode="create"
        existingCustomers={items}
      />
    </section>
  );
}

function Count({ value }: { value: number }) {
  return <span className="text-label font-normal tabular-nums text-text-secondary">{value} st</span>;
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function ErrorIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5">
      <path d="M12 9v3.75m0 3.75h.008M10.06 3.54 1.7 18a1.5 1.5 0 0 0 1.3 2.25h18a1.5 1.5 0 0 0 1.3-2.25L13.94 3.54a1.5 1.5 0 0 0-2.88 0Z" />
    </svg>
  );
}
