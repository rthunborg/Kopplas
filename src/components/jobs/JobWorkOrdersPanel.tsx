"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { JobWorkOrdersProjection } from "@/server/read-models/job-work-orders";
import { resolveWorkOrderCreateSelection, selectWorkOrderDependencyWarnings, canReceiveWorkOrderPaneProjection, type WorkOrderPaneSelection } from "@/features/jobs/work-orders-domain";
import {reconcileJobWorkspaceChild, jobWorkspaceChildHref} from "@/features/jobs/job-workspace-domain";
import { PendingHint } from "@/components/ui/NavigationPendingHint";
import { Button } from "@/components/ui/Button";
import { WorkOrderPane, WORK_ORDER_STATUS_LABELS } from "./WorkOrderPane";


type EmptyReadOriginInput = {
  selected: WorkOrderPaneSelection; current: WorkOrderPaneSelection; dirty: boolean; hasJobDependencyPane: boolean;
  requestedId: string | null; previousRequestedId: string | null; jobId: string;
  committedQuery: string; liveQuery: string; livePath: string;
};
/** Positive origin proof shared by initial admission and replacement admission. */
export function isCleanEmptyWorkOrderReadOrigin(input: EmptyReadOriginInput): boolean {
  const live = new URLSearchParams(input.liveQuery);
  return input.selected === null && input.current === null && !input.dirty && !input.hasJobDependencyPane
    && input.requestedId === null && input.previousRequestedId === null && !live.has("workOrder")
    && input.livePath === `/jobs/${encodeURIComponent(input.jobId)}` && live.toString() === input.committedQuery;
}
/** An outstanding empty-origin read may be replaced only by another known card. */
export function canSupersedeWorkOrderRead(input: {
  origin: {jobId: string; query: string} | null; jobId: string; committedQuery: string; cleanOrigin: boolean;
  intent: {fromKey: string | null; fromId: string | null; id: string} | null;
  targetId: string | null; create: boolean; visibleIds: readonly string[];
}): boolean {
  return input.origin?.jobId === input.jobId && input.origin.query === input.committedQuery && input.cleanOrigin
    && !input.create && input.targetId !== null && input.intent !== null
    && input.intent.fromKey === null && input.intent.fromId === null && input.intent.id !== input.targetId
    && input.visibleIds.includes(input.intent.id) && input.visibleIds.includes(input.targetId);
}

/** Cards and selection are presentation only; the projection supplies current capabilities. */
export function JobWorkOrdersPanel({jobId, initial, initialWorkOrderId, filesPanels = {}}: {
  jobId: string; initial: JobWorkOrdersProjection; initialWorkOrderId?: string;
  filesPanels?: Readonly<Record<string, ReactNode>>;
}) {
  const router = useRouter(), search = useSearchParams();
  const [projection, setProjection] = useState(initial);
  const [received, setReceived] = useState(initial);
  const [selected, setSelected] = useState<WorkOrderPaneSelection>(
    () => initialWorkOrderId ? {id: initialWorkOrderId, key: initialWorkOrderId} : null);
  const currentSelection = useRef<WorkOrderPaneSelection>(selected);
  const dirty = useRef(false);
  const [navigating, startNavigation] = useTransition();
  const [emptyReadOrigin, setEmptyReadOrigin] = useState<{jobId: string; query: string} | null>(null);
  const [pendingCardId, setPendingCardId] = useState<string | null>(null);
  const [offlineCard, setOfflineCard] = useState<{projection: JobWorkOrdersProjection; selectionKey: string | null; query: string} | null>(null);
  const cardOffline = offlineCard?.projection === projection && offlineCard.selectionKey === (selected?.key ?? null)
    && offlineCard.query === search.toString();
  if (offlineCard && !cardOffline) setOfflineCard(null);
  const approvedNavigation = useRef<{fromKey: string | null; fromId: string | null; id: string} | null>(null);
  const rememberDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  if (received !== initial) { setReceived(initial); setProjection(initial); }
  const requestedId = search.get("workOrder");
  const previousRequested = useRef(requestedId);
  useEffect(() => {
    if (previousRequested.current === requestedId) return;
    previousRequested.current = requestedId;
    const resolution = reconcileJobWorkspaceChild({current: currentSelection.current, requestedId,
      visibleIds: projection.rows.map(row => row.id), protectedDraft: dirty.current});
    if (resolution.kind === "keep") return;
    const approved = approvedNavigation.current?.id === requestedId
      && approvedNavigation.current.fromKey === (currentSelection.current?.key ?? null);
    approvedNavigation.current = null;
    if (resolution.kind === "protect" && !approved && !window.confirm("Det finns osparade eller pågående ändringar. Vill du lämna utkastet?")) {
      router.replace(jobWorkspaceChildHref({jobId, workOrderId: currentSelection.current?.id ?? null,
        query: new URLSearchParams(window.location.search)}), {scroll: false});
      return;
    }
    dirty.current = false;
    const next = resolution.id ? {id: resolution.id, key: resolution.id} : null;
    currentSelection.current = next;
    setSelected(next);
    // Native tab history does not fetch RSC data: refresh the admitted child's file island too.
    router.refresh();
  }, [requestedId, projection.rows, jobId, router]);
  useEffect(() => {
    const intent = approvedNavigation.current;
    if (!navigating && intent && intent.id !== requestedId) {
      approvedNavigation.current = null;
      const confirmed = currentSelection.current;
      // A failed destination must not leave an already-confirmed create anonymous.
      if (confirmed?.key === intent.fromKey && confirmed.id && confirmed.id !== intent.fromId) {
        router.replace(jobWorkspaceChildHref({jobId, workOrderId: confirmed.id,
          query: new URLSearchParams(window.location.search)}), {scroll: false});
      }
    }
  }, [navigating, requestedId, jobId, router]);
  useEffect(() => () => {approvedNavigation.current = null;}, []);
  const jobEdges = projection.dependencies.some((edge) => edge.dependent.jobId === jobId && edge.dependent.workOrderId === null);
  const jobWarnings = selectWorkOrderDependencyWarnings(projection.dependencyWarnings, {jobId, workOrderId: null}).length > 0;
  const hasJobDependencyPane = projection.canEditJobDependencies || jobEdges || jobWarnings;
  const cardsMaySupersede = emptyReadOrigin?.jobId === jobId && emptyReadOrigin.query === search.toString()
    && selected === null && requestedId === null && !hasJobDependencyPane;
  function cleanEmptyOrigin() {
    return isCleanEmptyWorkOrderReadOrigin({selected, current: currentSelection.current, dirty: dirty.current,
      hasJobDependencyPane, requestedId, previousRequestedId: previousRequested.current, jobId,
      committedQuery: search.toString(), liveQuery: window.location.search, livePath: window.location.pathname});
  }
  function select(id: string | null, create = false) {
    if (navigating) {
      if (!canSupersedeWorkOrderRead({origin: emptyReadOrigin, jobId, committedQuery: search.toString(),
        cleanOrigin: cleanEmptyOrigin(), intent: approvedNavigation.current, targetId: id, create,
        visibleIds: projection.rows.map(row => row.id)})) return;
    }
    if (id) {
      if (id === currentSelection.current?.id) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOfflineCard({projection, selectionKey: selected?.key ?? null, query: search.toString()});
        return;
      }
      setOfflineCard(null);
      // Consent precedes the RSC request: its child-specific file props may otherwise
      // unmount this pane's unsent file input before the committed-query effect runs.
      if (dirty.current && !window.confirm("Det finns osparade eller pågående ändringar. Vill du lämna utkastet?")) return;
      if (!navigating) setEmptyReadOrigin(cleanEmptyOrigin() ? {jobId, query: search.toString()} : null);
      setPendingCardId(id);
      approvedNavigation.current = {fromKey: currentSelection.current?.key ?? null, fromId: currentSelection.current?.id ?? null, id};
      startNavigation(() => router.replace(jobWorkspaceChildHref({jobId, workOrderId: id,
        query: new URLSearchParams(window.location.search), activate: true}), {scroll: false}));
      return;
    }
    if (dirty.current && !window.confirm("Det finns osparade ändringar. Vill du lämna utkastet?")) return;
    dirty.current = false;
    const next = id || create ? {id, key: id ?? crypto.randomUUID()} : null;
    currentSelection.current = next;
    setSelected(next);
    const query = new URLSearchParams(window.location.search);
    query.set("tab", "work-orders");
    if (id) query.set("workOrder", id); else query.delete("workOrder");
    router.replace(`/jobs/${jobId}${query.size ? `?${query}` : ""}`, {scroll: false});
  }
  function receive(next: JobWorkOrdersProjection, createdId?: string, originKey?: string) {
    // A late abandoned result cannot remove a newer selected row and unmount its draft.
    if (!canReceiveWorkOrderPaneProjection(currentSelection.current, originKey)) return;
    const completion = createdId && originKey ? resolveWorkOrderCreateSelection(currentSelection.current, originKey, createdId) : null;
    if (createdId && !completion?.adopted) return;
    setProjection(next);
    if (!completion?.adopted || !createdId) return;
    currentSelection.current = completion.selection;
    setSelected(completion.selection);
    // Keep the confirmed identity/receipt, but never steal an accepted destination.
    if (approvedNavigation.current?.fromKey === originKey) return;
    const query = new URLSearchParams(window.location.search);
    router.replace(jobWorkspaceChildHref({jobId, workOrderId: createdId, query}), {scroll: false});
  }
  const missing = selected?.id && !projection.rows.some((row) => row.id === selected.id);
  return <section data-testid="job-work-orders-panel" aria-label="Arbetsorder" className="flex min-w-0 flex-col gap-4 rounded-card bg-sunken text-text-primary">
    <fieldset disabled={navigating} aria-busy={navigating} className="flex min-w-0 flex-col gap-4 border-0 p-0">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold tracking-[-0.01em] text-text-primary">Arbetsorder</h2>
      {projection.canEditWorkOrders && (
        <Button
          type="button"
          variant={selected ? "secondary" : "primary"}
          size="sm"
          className="max-sm:min-h-control-lg pointer-coarse:min-h-control-lg"
          onClick={() => select(null, true)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-3.5">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Ny arbetsorder
        </Button>
      )}
    </div>
    </fieldset>
    {projection.rows.length === 0 ? <p className="rounded-card bg-card px-4 py-row-block text-label text-text-secondary">Inga arbetsorder ännu.</p> : <ul className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      {projection.rows.map((row) => <li key={row.id} data-testid={`work-order-${row.id}`} className="min-w-0 rounded-card bg-card px-4 py-row-block has-[button[aria-pressed=true]]:bg-selected has-[button[aria-pressed=true]]:shadow-[inset_2px_0_0_var(--color-ink)]">
        <div className="flex min-w-0 items-center"><button type="button" disabled={navigating && !cardsMaySupersede} aria-label={row.title} aria-pressed={selected?.id === row.id} className="min-h-control-lg min-w-0 w-full cursor-pointer break-words rounded-control text-left text-ds-15 font-medium text-text-primary underline decoration-border-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-sm" onClick={() => select(row.id)}>{row.title}</button><span className="inline-flex shrink-0 align-middle"><PendingHint pending={navigating && pendingCardId === row.id} label={`Läser ${row.title}…`} /></span></div>
        <p className="mt-1 text-label font-medium text-text-primary">{WORK_ORDER_STATUS_LABELS[row.status]}</p>
        <p className="mt-1 break-words text-label text-text-secondary">{row.assignees.map((person) => person.label).join(", ") || "Ingen tilldelad"}</p>
        <p className="mt-1 break-words text-label tabular-nums text-text-secondary">{row.plannedStartDate ?? "Okänd start"} – {row.plannedEndDate ?? "Okänt slut"}</p>
      </li>)}
    </ul>}
    {cardOffline && <p role="status" className="text-sm text-text-secondary">Du verkar vara offline. Kontrollera anslutningen och välj arbetsordern igen.</p>}
    <fieldset disabled={navigating} aria-busy={navigating} className="flex min-w-0 flex-col gap-4 border-0 p-0 empty:hidden">
    {selected && <>
      <Button type="button" size="sm" className="max-sm:min-h-control-lg pointer-coarse:min-h-control-lg" onClick={() => select(null)}>Stäng arbetsorder</Button>
      {missing ? <p role="alert" className="text-sm text-red-800">Arbetsordern kunde inte öppnas. Välj en aktuell arbetsorder.</p>
        : <WorkOrderPane key={selected.key} jobId={jobId} workOrderId={selected.id} projection={projection} filesPanel={selected.id ? filesPanels[selected.id] : undefined} onReceive={(next, createdId) => receive(next, createdId, selected.key)} onDirtyChange={rememberDirty} />}
    </>}
    {hasJobDependencyPane && <WorkOrderPane jobId={jobId} workOrderId={null} projection={projection} onReceive={receive} jobDependenciesOnly />}
    </fieldset>
  </section>;
}

