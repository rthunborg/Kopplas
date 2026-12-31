"use client";
import {useRouter} from "next/navigation";
import {useEffect, useRef, useSyncExternalStore, useTransition} from "react";
import type {JobEventsReadResult} from "@/server/read-models/job-events";
const LABELS: Record<string, string> = {created: "Skapad", in_progress: "Pågår", done: "Klar", cancelled: "Avbruten", upgraded_to_projekt: "Uppgraderad till projekt"};
function createRetryState() {
  let busy = false;
  let offline = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  return {
    subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};},
    getSnapshot: () => busy,
    getOfflineSnapshot: () => offline,
    setOffline(value: boolean) { if (offline !== value) { offline = value; notify(); } },
    tryAcquire() {
      if (busy) return null;
      busy = true;
      let released = false;
      notify();
      return () => {
        if (released) return;
        released = true;
        busy = false;
        notify();
      };
    },
  };
}
type RetryState = ReturnType<typeof createRetryState>;
// Compact and full panels share the exact safe read projection, not a global busy flag.
const retries = new WeakMap<JobEventsReadResult, RetryState>();
function retryState(events: JobEventsReadResult): RetryState {
  let state = retries.get(events);
  if (!state) {state = createRetryState(); retries.set(events, state);}
  return state;
}
const idleSnapshot = () => false;
/** Only the dedicated safe projection crosses this presentation boundary. */
export function JobEventsPanel({events, compact = false}: {events: JobEventsReadResult; compact?: boolean}) {
  const router = useRouter();
  const state = retryState(events);
  const busy = useSyncExternalStore(state.subscribe, state.getSnapshot, idleSnapshot);
  const offline = useSyncExternalStore(state.subscribe, state.getOfflineSnapshot, idleSnapshot);
  const [pending, startTransition] = useTransition();
  const owned = useRef<{state: RetryState; release: () => void} | null>(null);
  useEffect(() => {
    if (!pending && owned.current) {
      owned.current.release();
      owned.current = null;
    }
  }, [pending]);
  useEffect(() => () => {
    if (owned.current?.state === state) {
      owned.current.release();
      owned.current = null;
    }
  }, [state]);
  function retry() {
    if (state.getSnapshot()) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) { state.setOffline(true); return; }
    state.setOffline(false);
    const release = state.tryAcquire();
    if (!release) return;
    owned.current = {state, release};
    try {startTransition(() => router.refresh());}
    catch {
      release();
      owned.current = null;
    }
  }
  const rows = compact ? events.rows.slice(-3) : events.rows;
  return <section data-testid={compact ? "job-recent-events" : "job-event-history"} className="space-y-4 rounded-card bg-card p-5 text-ds-13 text-text-primary">
    <h2 className="text-section font-medium">{compact ? "Senaste händelser" : "Händelser"}</h2>
    {events.error ? <div className="rounded-control bg-risk-surface px-4 py-3 text-risk-text"><p role="alert">{events.error}</p><button type="button" aria-disabled={busy} onClick={retry} className="min-h-11 rounded-control px-3 text-label underline underline-offset-4 aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">Försök igen</button><p role="status" aria-live="polite" aria-atomic="true" className="min-h-5 text-caption text-text-secondary">{busy ? "Hämtar händelser…" : offline ? "Du verkar vara offline. Kontrollera anslutningen och försök igen." : ""}</p></div>
      : rows.length === 0 ? <p className="py-2 text-text-secondary">Inga händelser.</p>
      : <ol>{rows.map(event => <li key={event.id} data-testid={compact ? undefined : `job-event-${event.id}`} className="relative grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0 sm:grid-cols-[92px_1rem_minmax(0,1fr)]">
        <time dateTime={event.occurredAt} className="col-start-2 row-start-2 break-words text-caption text-text-secondary sm:col-start-1 sm:row-start-1">{new Date(event.occurredAt).toLocaleString("sv-SE", {timeZone: "Europe/Stockholm"})}</time>
        <span aria-hidden="true" className="relative col-start-1 row-span-2 row-start-1 flex justify-center sm:col-start-2"><span className="absolute inset-y-0 w-px bg-border-default" /><span className="relative mt-1.5 size-[7px] rounded-full bg-text-tertiary" /></span>
        <span className="col-start-2 row-start-1 min-w-0 break-words font-medium sm:col-start-3">{LABELS[event.eventType] ?? "Jobbet uppdaterades"}</span>
      </li>)}</ol>}
  </section>;
}
