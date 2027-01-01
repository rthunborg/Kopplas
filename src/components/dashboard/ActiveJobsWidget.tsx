"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { JOB_STATUS_LABELS } from "@/features/jobs/types";
import type { DashboardActiveJob, DashboardActiveJobsResult } from "@/server/read-models/dashboard-active-jobs";
import { WidgetCard } from "./WidgetCard";

type ActiveJobsWidgetProps =
  | { readonly state: "loading" }
  | { readonly state: "error"; readonly onRetry: () => void }
  | { readonly state: "ready"; readonly rows: readonly DashboardActiveJob[]; readonly hasMore: boolean };

const updatedAtFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm", dateStyle: "short", timeStyle: "short",
});

function missingDates(job: DashboardActiveJob): string | null {
  if (job.plannedStartDate === null && job.plannedEndDate === null) return "Planerad start och planerat slut saknas";
  if (job.plannedStartDate === null) return "Planerad start saknas";
  if (job.plannedEndDate === null) return "Planerat slut saknas";
  return null;
}

export function ActiveJobsWidget(props: ActiveJobsWidgetProps) {
  return (
    <WidgetCard title="Aktiva jobb" href="/jobs" linkLabel="Visa jobb" busy={props.state === "loading"}>
      {props.state === "loading" && (
        <div role="status" aria-live="polite" aria-busy="true" className="min-h-ds-15">
          <span className="sr-only">Läser aktiva jobb</span>
          <div aria-hidden="true" className="h-ds-7 w-ds-15 max-w-full rounded-control bg-sunken" />
          <div aria-hidden="true" className="mt-ds-8 space-y-ds-4">
            {[1, 2, 3].map(key => <div key={key} className="h-control-lg rounded-control bg-sunken" />)}
          </div>
        </div>
      )}
      {props.state === "error" && (
        <>
          <div role="alert" className="rounded-card bg-sunken p-ds-6 text-body text-text-secondary" style={{ fontSize: "0.9375rem" }}>
            <p>Kunde inte läsa aktiva jobb</p>
            <p className="mt-ds-4">Kontrollera anslutningen och försök igen.</p>
          </div>
          <button type="button" onClick={props.onRetry}
            className="mt-ds-6 min-h-control-lg min-w-control-lg rounded-control border border-border-strong bg-card px-ds-6 text-label font-medium text-text-primary hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            style={{ fontSize: "0.8125rem" }}>Försök igen</button>
        </>
      )}
      {props.state === "ready" && (
        props.rows.length === 0
          ? <p role="status" className="rounded-card bg-sunken p-ds-6 text-body text-text-secondary" style={{ fontSize: "0.9375rem" }}>Inga aktiva jobb</p>
          : <>
            <p className="text-label text-text-tertiary" style={{ fontSize: "0.8125rem" }}>Senast uppdaterade aktiva jobb</p>
            <ul aria-label="Senast uppdaterade aktiva jobb" className="mt-ds-4 divide-y divide-border-subtle">
              {props.rows.map(job => {
                const marker = missingDates(job);
                return (
                  <li key={job.id} className="min-w-0 pb-ds-5">
                    <a href={`/jobs/${job.id}`}
                      className="inline-flex min-h-control-lg min-w-control-lg max-w-full items-center rounded-control break-words text-body font-medium text-text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      style={{ fontSize: "0.9375rem" }}><span className="min-w-0 break-words">{job.title ?? "Jobb"}</span></a>
                    <p className="flex flex-wrap gap-x-ds-5 gap-y-ds-2 text-caption text-text-secondary" style={{ fontSize: "0.75rem" }}>
                      <span>{JOB_STATUS_LABELS[job.status]}</span>
                      <span>Uppdaterad <time dateTime={job.updatedAt} className="tabular-nums">{updatedAtFormat.format(new Date(job.updatedAt))}</time></span>
                    </p>
                    {marker && <p className="mt-ds-3 text-caption text-warn-text" style={{ fontSize: "0.75rem" }}>{marker}</p>}
                  </li>
                );
              })}
            </ul>
            {props.hasMore && <p className="mt-ds-5 text-caption text-text-tertiary" style={{ fontSize: "0.75rem" }}>Visar de 5 senast uppdaterade</p>}
          </>
      )}
    </WidgetCard>
  );
}

export function ActiveJobsRetry({ result }: { readonly result: DashboardActiveJobsResult }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (pending) return <ActiveJobsWidget state="loading" />;
  if (result.ok) return <ActiveJobsWidget state="ready" rows={result.data.rows} hasMore={result.data.hasMore} />;
  return <ActiveJobsWidget state="error" onRetry={() => {
    if (navigator.onLine !== false) startTransition(() => router.refresh());
  }} />;
}
