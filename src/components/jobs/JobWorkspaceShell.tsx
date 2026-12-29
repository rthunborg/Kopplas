"use client";

import Link from "next/link";
import { NavigationPendingHint, PendingHint } from "@/components/ui/NavigationPendingHint";
import {createContext, useContext, useCallback, useSyncExternalStore, useEffect, useTransition, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode} from "react";
import {useRouter, useSearchParams} from "next/navigation";
import {jobWorkspaceHref, selectJobWorkspaceTab, type JobWorkspaceTab, type JobWorkspaceTabDescriptor} from "@/features/jobs/job-workspace-domain";
import {JOB_STATUS_LABELS, type JobStatus} from "@/features/jobs/types";
import type {AssignmentLabel, JobWorkspaceHeader} from "@/server/read-models/job-workspace";
const control = " min-h-control-lg items-center rounded-full px-3 py-1 text-ds-13 lg:min-h-control-md font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const stage = "inline-flex min-h-control-lg flex-auto items-center justify-center whitespace-nowrap px-[17px] text-ds-13 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 lg:min-h-control-md";
const planned = [
  {id: "design", label: "Projektering", full: true},
  {id: "execution", label: "Genomförande", full: false},
  {id: "documentation", label: "Dokumentering", full: false},
  {id: "summary", label: "Summering", full: true},
  {id: "order-lines", label: "Orderrader", full: true},
];
const first = "[clip-path:polygon(0_0,calc(100%_-_12px)_0,100%_50%,calc(100%_-_12px)_100%,0_100%)]";
const middle = "-ml-2 [clip-path:polygon(0_0,calc(100%_-_12px)_0,100%_50%,calc(100%_-_12px)_100%,0_100%,12px_50%)]";
const last = "-ml-2 [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,12px_50%)]";
const active = "bg-signal font-medium text-ink";
const available = "bg-card text-text-secondary hover:bg-active";
function assignmentText(value: AssignmentLabel): string {
  return value.state === "named" ? value.label! : value.state === "unassigned" ? "Ingen tilldelad"
    : value.state === "unavailable" ? "Uppgiften kunde inte hämtas" : "Tilldelad – namn inte tillgängligt";
}
/** Only this mounted job may use synchronous native query state. */
export function sameJobWorkspaceQuery(jobId: string, pathname: string, query: string): string | null {
  return pathname === `/jobs/${encodeURIComponent(jobId)}` ? query : null;
}

export function shellTabDuringRead(nextTab: string | null, nativeQuery: string | null, activeReads: number): string | null {
  return activeReads > 0 && nativeQuery !== null ? new URLSearchParams(nativeQuery).get("tab") : nextTab;
}
const ShellReadContext = createContext<(() => () => void) | null>(null);

/** URL selection changes visibility only: authorized panel islands keep their unsent state. */
export function JobWorkspaceShell({header, tabs, panels, actions, canBook, directory, calculation, calculationHelp, quoteHref, sourceUnavailable, fullWorkspace}: {
  fullWorkspace: boolean;
  directory: ReactNode;
  calculation: ReactNode;
  calculationHelp: "standalone" | "quote" | null;
  quoteHref: string | null;
  sourceUnavailable: boolean;
  header: JobWorkspaceHeader; tabs: readonly JobWorkspaceTabDescriptor[];
  panels: Partial<Record<JobWorkspaceTab, ReactNode>>; actions?: ReactNode; canBook: boolean;
}) {
  const nextSearch = useSearchParams();
  const [activeReads, setActiveReads] = useState(0);
  const beginShellRead = useCallback(() => {
    setActiveReads(count => count + 1);
    let released = false;
    return () => { if (!released) { released = true; setActiveReads(count => count - 1); } };
  }, []);
  const queryListeners = useRef(new Set<() => void>());
  const subscribeQuery = useCallback((listener: () => void) => {
    if (activeReads === 0) return () => {};
    const listeners = queryListeners.current;
    listeners.add(listener);
    const traverse = () => listener();
    window.addEventListener("popstate", traverse);
    return () => { listeners.delete(listener); window.removeEventListener("popstate", traverse); };
  }, [activeReads]);
  const querySnapshot = useCallback(() => activeReads > 0 ? sameJobWorkspaceQuery(header.id, window.location.pathname, window.location.search) : null, [header.id, activeReads]);
  const nativeQuery = useSyncExternalStore(subscribeQuery, querySnapshot, () => null);
  const search = nextSearch;
  const tabQuery = shellTabDuringRead(nextSearch.get("tab"), nativeQuery, activeReads);
  function notifyQuery() { for (const listener of queryListeners.current) listener(); }
  const calculationGuide = useRef<HTMLAnchorElement>(null);
  const showGuide = fullWorkspace && !calculation && !sourceUnavailable && calculationHelp !== null;
  const workspaceRef = useRef<HTMLElement>(null);
  const directoryRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const desktop = window.matchMedia("(min-width: 640px)");
    const wide = window.matchMedia("(min-width: 1024px)");
    const disclose = () => {if (detailsRef.current) detailsRef.current.open = desktop.matches;};
    let frame = 0;
    const resize = () => {
      // Both breakpoints may change at once. Wait for the filters to reflow,
      // without relying on a tab keeping focus after the booking dialog closes.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!directoryRef.current?.contains(document.activeElement)) {
          workspaceRef.current?.scrollIntoView({block: "start", inline: "nearest"});
        }
      });
    };
    disclose();
    desktop.addEventListener("change", disclose);
    desktop.addEventListener("change", resize);
    wide.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(frame);
      desktop.removeEventListener("change", disclose);
      desktop.removeEventListener("change", resize);
      wide.removeEventListener("change", resize);
    };
  }, []);
  // Both the selected work order and the independent job-dependencies pane can
  // have drafts, even while hidden. Same-job changes keep their existing guard.
  useLayoutEffect(() => {
    const protectOrders = (url: string) => {
      const destination = new URL(url, location.href);
      return destination.origin === location.origin && destination.pathname !== location.pathname
        && workspaceRef.current?.querySelector('[data-work-order-protected="true"]')
        && !window.confirm("Det finns osparade eller pågående ändringar i arbetsorder eller beroenden. Vill du lämna utkastet?");
    };
    const leave = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      if (protectOrders(link.href)) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    const navigation = (window as Window & {navigation?: EventTarget}).navigation;
    const traverse = (event: Event) => {
      const movement = event as Event & {navigationType?: string; destination?: {url: string; sameDocument: boolean}};
      if (event.defaultPrevented || !event.cancelable || movement.navigationType !== "traverse" || !movement.destination?.sameDocument) return;
      if (protectOrders(movement.destination.url)) event.preventDefault();
    };
    document.addEventListener("click", leave, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      document.removeEventListener("click", leave, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, []);
  const selected = selectJobWorkspaceTab({availableTabs: tabs.map(tab => tab.id), tab: tabQuery, workOrder: search.get("workOrder")});
  const showCalculation = Boolean(calculation) && tabQuery === "calculation";
  const [more, setMore] = useState(false);
  const [feedback, setFeedback] = useState<{label: string; count: number} | null>(null);
  const plannedStages = planned.filter(item => !item.full || fullWorkspace);
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    const directory = directoryRef.current;
    const align = () => workspaceRef.current?.scrollIntoView({block: "start", inline: "nearest"});
    // Scroll both the main container and the document on direct entry or tab
    // change. Leave ordinary outer scrolling and the directory controls alone.
    const frame = requestAnimationFrame(align);
    // The directory can stream in after the job. Observe only its initial
    // placeholder, never filter changes or the workspace's own dimensions.
    const pending = directory?.querySelector('[aria-busy="true"]');
    if (!directory || !pending) return () => cancelAnimationFrame(frame);
    const observer = new MutationObserver(() => {
      if (directory.contains(pending)) return;
      observer.disconnect();
      if (!directory.contains(document.activeElement)) align();
    });
    observer.observe(directory, {childList: true, subtree: true});
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [header.id, selected, showCalculation]);
  const tabRefs = useRef<Partial<Record<JobWorkspaceTab, HTMLButtonElement | null>>>({});
  const priority = tabs.slice(0, 3).map(tab => tab.id);
  function choose(id: JobWorkspaceTab) {
    window.history.pushState(null, "", jobWorkspaceHref({jobId: header.id, tab: id, query: new URLSearchParams(window.location.search)}));
    notifyQuery();
  }
  function chooseStage(id: "overview" | "calculation") {
    setFeedback(null);
    if (id === "overview") choose("overview");
    else {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "calculation");
      window.history.pushState(null, "", url);
      notifyQuery();
    }
    workspaceRef.current?.scrollIntoView({block: "start"});
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, id: JobWorkspaceTab) {
    const index = tabs.findIndex(tab => tab.id === id);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : null;
    if (next === null) return;
    event.preventDefault();
    const target = tabs[next].id;
    // Overflow opens before focusing its existing tab; no duplicate accessible tab set.
    if (!priority.includes(target)) { setMore(true); requestAnimationFrame(() => tabRefs.current[target]?.focus()); }
    else tabRefs.current[target]?.focus();
  }
  const overflow = more;
  return <ShellReadContext.Provider value={beginShellRead}><div className="flex w-full min-w-0 flex-col gap-4">
    <div ref={directoryRef} className="flex min-w-0 flex-col gap-5">{directory}</div>
    <section ref={workspaceRef} data-testid="job-workspace" className="flex h-[calc(100dvh_-_2rem)] min-h-[500px] min-w-0 flex-col gap-3 overflow-hidden rounded-card bg-sunken p-2 sm:p-5 lg:h-[calc(100dvh_-_3rem)]">
    <header data-testid="job-workspace-header" className="group relative z-30 max-h-[40%] shrink-0 grid grid-cols-1 gap-y-2 overflow-y-auto lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center">
      <div className="flex flex-wrap items-center gap-3 border-l-2 border-ink pl-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-micro uppercase text-text-tertiary">Valt jobb</p>
          <h1 id="job-detail-heading" className="min-w-0 break-words text-ds-20 font-medium tracking-tight text-text-primary sm:text-ds-24">{header.title ?? header.customer ?? "Jobb"}</h1>
          <p className="break-words text-label text-text-secondary group-has-[details[open]]:hidden">{[header.customer, header.site].filter(Boolean).join(" · ")}</p>
        </div>
        <span data-testid="job-workspace-type" className="text-caption uppercase tracking-wide text-text-tertiary">{header.type === "projekt" ? "Projekt" : "Order"}</span>
        <span data-testid="job-status" className="rounded-chip bg-active px-2 py-1 text-caption font-medium text-text-primary">{JOB_STATUS_LABELS[header.status as JobStatus] ?? "Okänd status"}</span>
      </div>
      <dl className="grid min-w-0 grid-cols-2 gap-2 px-4 text-ds-13 lg:grid-cols-[1fr_1fr_minmax(11rem,1.4fr)] [&_dt]:text-micro [&_dt]:uppercase">
        <div className="min-w-0"><dt className="text-text-tertiary">Projektledare</dt><dd data-testid="job-responsible-pl" data-state={header.responsibleProjectManager.state} title={assignmentText(header.responsibleProjectManager)} className="truncate">{assignmentText(header.responsibleProjectManager)}</dd></div>
        <div className="min-w-0"><dt className="text-text-tertiary">Arbetsledare</dt><dd data-testid="job-lead" data-state={header.lead.state} title={assignmentText(header.lead)} className="truncate">{assignmentText(header.lead)}</dd></div>
        <div className="col-span-2 lg:col-span-1"><dt className="text-text-tertiary">Planerat</dt><dd data-testid="job-planned-dates"><span className="whitespace-nowrap">{header.plannedStartDate ?? "Okänd start"}</span> – <span className="whitespace-nowrap">{header.plannedEndDate ?? "Okänt slut"}</span></dd></div>
      </dl>
      <details ref={detailsRef} data-testid="job-workspace-details" className="px-4 text-ds-13">
        <summary className="min-h-11 cursor-pointer py-2 font-medium lg:min-h-control-sm lg:py-1 text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">Kund, anläggning och kontakt</summary>
        <dl className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
          {([["Kund", "job-customer", header.customer], ["Anläggning", "job-site", header.site], ["Kontakt", "job-contact", header.contact]] as const).map(([label, id, value]) => <div key={id} className="min-w-0"><dt className="text-text-tertiary">{label}</dt><dd data-testid={id} className="break-words font-medium text-text-primary">{value ?? "Saknas"}</dd></div>)}
        </dl>
      </details>
      {(canBook || actions) && <div className="flex flex-wrap items-center gap-2 lg:justify-end">{canBook && <button type="button" className={`${control} border border-border-strong bg-card text-text-primary`} onClick={() => {
        choose("schedule");
        requestAnimationFrame(() => { document.querySelector<HTMLButtonElement>('[data-testid="booking-entry-job"]')?.click(); });
      }}>Boka</button>}{actions}</div>}
    </header>
    <nav aria-label="Jobbets faser" className="max-h-[24%] shrink-0 space-y-1 overflow-y-auto">
      <div className="flex overflow-x-auto scroll-px-3 [&>*]:shrink-0"
        onFocus={event => {
          // A partially visible chevron can receive Tab focus without the browser revealing its label.
          if (event.target.matches(":focus-visible")) event.target.scrollIntoView({block: "nearest", inline: "nearest"});
        }}>
        <button type="button" className={`${stage} ${first} ${showCalculation ? available : active}`}
          data-testid="job-stage-overview" aria-current={!showCalculation ? "step" : undefined}
          onClick={() => chooseStage("overview")}>Översikt</button>
        {(fullWorkspace || calculation) && <button type="button" className={`${stage} ${middle} ${showCalculation ? active : available} disabled:cursor-not-allowed disabled:bg-inset disabled:text-text-disabled`}
          data-testid="job-stage-calculation" aria-current={showCalculation ? "step" : undefined}
          aria-controls={calculation ? "job-calculation-panel" : undefined}
          aria-describedby={showGuide ? "job-calculation-help" : undefined}
          disabled={!calculation && !showGuide}
          onClick={() => {
            if (calculation) chooseStage("calculation");
            else {
              setFeedback(null);
              calculationGuide.current?.focus();
            }
          }}>Kalkyl</button>}
        {quoteHref ? (
          <Link href={quoteHref} data-testid="job-stage-quote" aria-label="Offert" className={`${stage} ${middle} ${available}`}>Offert<span className="inline-flex shrink-0 align-middle"><NavigationPendingHint label="Läser offert…" /></span></Link>
        ) : fullWorkspace && (
          <span data-testid="job-stage-quote" aria-disabled="true" className={`${stage} ${middle} bg-inset text-text-disabled`}>Offert</span>
        )}
        {plannedStages.map((item, index) => (
          <button key={item.id} type="button" data-testid={`job-stage-${item.id}`}
            title="Planerad funktion" aria-describedby="job-planned-stage-description"
            className={`${stage} ${index === plannedStages.length - 1 ? last : middle} ${available}`}
            onClick={() => setFeedback(previous => ({label: item.label, count: (previous?.count ?? 0) + 1}))}>
            {item.label}
          </button>
        ))}
      </div>
      <span className="sr-only" id="job-planned-stage-description">Planerad funktion, inte tillgänglig ännu</span>
      <div role="status" aria-atomic="true" data-testid="job-stage-feedback" className="text-ds-13 text-text-secondary empty:hidden">
        {feedback && <span key={feedback.count}>{feedback.label}. Den här funktionen är inte tillgänglig ännu.</span>}
      </div>
      {sourceUnavailable ? <p role="alert" className="text-caption text-risk-text">
        Alla kopplingar kunde inte läsas. <JobWorkspaceRetry>Försök igen</JobWorkspaceRetry>
      </p> : !showGuide && fullWorkspace && (!calculation || !quoteHref) && <p className="text-caption text-text-tertiary">
        {!calculation && !quoteHref ? "Kalkyl och offert är inte tillgängliga för det här jobbet."
          : !calculation ? "Kalkyl är inte tillgänglig för det här jobbet." : "Offert är inte tillgänglig för det här jobbet."}
      </p>}
    </nav>
    <nav hidden={showCalculation} aria-label="Jobbets vyer" className="relative z-20 order-3 max-h-[20%] shrink-0 w-fit max-w-full overflow-y-auto rounded-sheet bg-card p-1 sm:order-none lg:rounded-full">
      <div role="tablist" aria-label="Jobbets vyer" className="flex flex-wrap gap-1">
        {tabs.map(tab => <button key={tab.id} type="button" role="tab" id={`job-tab-${tab.id}`} aria-controls={`job-panel-${tab.id}`} aria-selected={selected === tab.id}
          tabIndex={selected === tab.id ? 0 : -1} ref={element => {tabRefs.current[tab.id] = element;}}
          onClick={() => choose(tab.id)} onKeyDown={event => keyboard(event, tab.id)}
          className={`${control} ${selected === tab.id ? "bg-ink text-white" : "text-text-secondary hover:bg-hover"} ${!priority.includes(tab.id) && !overflow && selected !== tab.id ? "hidden sm:inline-flex" : "inline-flex"}`}>
          {tab.label}
        </button>)}
        {tabs.length > 3 && <button type="button" aria-expanded={overflow} aria-label="Mer" onClick={() => setMore(!overflow)} className={`${control} text-text-secondary sm:hidden`}>Mer</button>}
      </div>
    </nav>
    <div ref={contentRef} data-testid="job-workspace-content" className="order-2 min-h-0 flex-1 overflow-y-auto sm:order-none">
    {showGuide && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card bg-card px-4 py-2 text-ds-13">
          <p id="job-calculation-help" className="min-w-0 flex-auto basis-60">
            {calculationHelp === "standalone"
              ? "Jobbet är fristående och saknar källoffert. Välj ett jobb som skapats från en accepterad offert med kalkyl."
              : "Ingen kalkyl är tillgänglig via den här offerten. Välj ett annat jobb eller öppna kalkyllistan."}
          </p>
          <Link ref={calculationGuide} href="/calculations" aria-label="Öppna kalkyllistan" aria-describedby="job-calculation-help"
            className={`inline-flex ${control} border border-border-strong bg-card text-text-primary hover:bg-hover`}>
            Öppna kalkyllistan
            <span className="inline-flex align-middle"><NavigationPendingHint label="Läser kalkyllistan…" /></span>
          </Link>
        </div>
    )}
    {calculation && <div id="job-calculation-panel" data-testid="job-calculation-panel" hidden={!showCalculation}>{calculation}</div>}
    {tabs.map(tab => <div key={tab.id} id={`job-panel-${tab.id}`} role="tabpanel" aria-labelledby={`job-tab-${tab.id}`} tabIndex={0}
      hidden={showCalculation || selected !== tab.id} className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">{panels[tab.id]}</div>)}
    </div>
    </section>
  </div></ShellReadContext.Provider>;
}

/** Refresh the current URL without unloading another mounted panel's draft. */
export function JobWorkspaceRetry({children}: {children: ReactNode}) {
  const router = useRouter();
  const beginRead = useContext(ShellReadContext);
  const releaseRead = useRef<(() => void) | null>(null);
  const [pending, startRead] = useTransition();
  const inFlight = useRef(false);
  useEffect(() => { if (!pending) { inFlight.current = false; releaseRead.current?.(); releaseRead.current = null; } }, [pending]);
  useEffect(() => () => { releaseRead.current?.(); }, []);
  function retry() {
    if (pending || inFlight.current) return;
    inFlight.current = true;
    releaseRead.current = beginRead?.() ?? null;
    startRead(() => {
      try { router.refresh(); }
      catch { releaseRead.current?.(); releaseRead.current = null; inFlight.current = false; /* The existing read error remains authoritative. */ }
    });
  }
  return <span className="inline-flex items-center align-middle">
    <button type="button" aria-disabled={pending} onClick={retry} className={`${control} text-text-secondary underline`}>{children}</button>
    <span className="inline-flex h-4 w-5 shrink-0 items-center">{pending && <PendingHint pending label="Hämtar aktuella uppgifter…" />}</span>
  </span>;
}