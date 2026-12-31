"use client";

import { useState } from "react";
import { bookingField, bookingLabel, primaryAction, secondaryAction } from "@/components/resources/booking-controls";
import { SCHEDULING_VIEWS, type SchedulingReadInput, type SchedulingReadData, type SchedulingView } from "@/features/scheduling/view-types";
import { navigateSchedulingDate, schedulingPeriod, viewModes } from "@/features/scheduling/view-model";
import { defaultSchedulingInput } from "@/features/scheduling/view-preferences";
import { BookingConflictChip } from "../resources/BookingConflictChip";

export const VIEW_LABELS: Record<SchedulingView, string> = { schema: "Schema", resources: "Resurser", team: "Team", capacity: "Beläggning", personal: "Min kalender" };
export type SchedulingLayout = "people" | "jobs" | "calendar";
type Props = {
  readonly input: SchedulingReadInput;
  readonly data: SchedulingReadData;
  readonly today?: string;
  readonly layout?: SchedulingLayout;
  readonly onLayout?: (next: "people" | "jobs") => void;
  readonly onChange: (input: SchedulingReadInput) => void;
  readonly onCreate: () => void;
  readonly onInterval: () => void;
  readonly onView: (view: SchedulingView) => void;
  readonly onInvalid?: () => void;
  readonly unavailable?: boolean;
};

const compact = "inline-flex shrink-0 items-center justify-center gap-1 rounded-control px-2.5 text-ds-12 font-medium min-h-11 sm:pointer-fine:min-h-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const neutral = `${compact} border border-n-200 bg-card hover:bg-hover`;
const segment = (selected: boolean) => `${compact} ${selected ? "bg-ink text-white" : "text-text-secondary enabled:hover:bg-hover"}`;
const dayText = new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC", dateStyle: "full" });
const monthText = new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC", day: "numeric", month: "short" });
const weekdays = ["Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"];
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

// The Thursday in a Stockholm calendar week determines its ISO week-year.
function weekNumber(thursday: string) {
  return 1 + Math.floor((Date.parse(thursday) - Date.parse(`${thursday.slice(0, 4)}-01-01`)) / 604800000);
}

export function SchedulingToolbar({ input, data, onChange, onCreate, onInterval, onView, onInvalid, unavailable = false, layout = "calendar", today, onLayout }: Props) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const people = layout === "people";
  const calendar = layout === "calendar";
  const period = people || data.openConflictCount !== undefined ? schedulingPeriod(input.date, input.mode) : null;
  const filterCount = Object.values(input.filters).filter(v => Array.isArray(v) ? v.length > 0 : v !== "planned").length;
  const navigate = (direction: -1 | 1) => {
    try { onChange({ ...input, date: navigateSchedulingDate(input.date, input.mode, direction) }); }
    catch { onInvalid?.(); }
  };
  const goToday = () => onChange({ ...input, date: defaultSchedulingInput().date });
  const title = capitalize((people ? dayText : monthText).format(new Date(input.date)));
  const tabs = data.canManage ? SCHEDULING_VIEWS : ["personal"] as const;
  const showFields = calendar || filtersOpen;
  const dateField = <input aria-label="Datum" type="date" min="0001-01-01" max="9999-12-31" className={calendar ? bookingField : `${neutral} min-w-0 max-w-36 px-1.5 tabular-nums`} value={input.date} onChange={e => { if (e.target.value) onChange({ ...input, date: e.target.value }); }}/>;
  const filterToggle = !calendar && <button type="button" className={neutral} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>Filter{filterCount > 0 ? ` (${filterCount})` : ""}</button>;

  return <div className="space-y-3 text-ink">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
      {data.canManage && <div role="group" aria-label="Planera efter" className="inline-flex gap-0.5 rounded-control bg-inset p-[3px]">
        <button type="button" className={segment(layout === "jobs")} aria-pressed={layout === "jobs"} onClick={() => onLayout?.("jobs")}>Jobb</button>
        <button type="button" className={segment(people)} aria-pressed={people} onClick={() => onLayout?.("people")}>Personer</button>
        <button type="button" disabled title="Uthyrning är inte tillgänglig ännu" aria-label="Uthyrning, ej tillgänglig" className={`${compact} text-n-400`}>Uthyrning</button>
      </div>}
      <div role="tablist" aria-label="Planeringsvy" className="order-last flex w-full max-w-full items-center justify-between overflow-x-auto sm:order-none sm:w-auto sm:gap-0.5 sm:px-0.5">
        {tabs.map(view => <button key={view} type="button" role="tab" aria-selected={calendar && input.view === view}
          data-testid={`scheduling-view-${view}`} onClick={() => onView(view)}
          className={`${segment(calendar && input.view === view)} max-sm:px-1 max-sm:text-ds-11 focus-visible:-outline-offset-2`}>{VIEW_LABELS[view]}</button>)}
      </div>
      {!calendar && <button type="button" className={`${neutral} ml-auto`} onClick={goToday}>Till idag</button>}
      {data.canManage && <button type="button" className={`${primaryAction} ${calendar ? "ml-auto" : ""} order-last sm:order-none`} data-testid="scheduling-new-booking" disabled={unavailable} onClick={onCreate}>Ny bokning</button>}
      {data.canManage && <button type="button" className={`${neutral} order-last sm:order-none`} disabled={unavailable} onClick={onInterval}>Välj intervall</button>}
      {filterToggle && <div className="order-last ml-auto sm:hidden">{filterToggle}</div>}
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <div className="flex min-w-0 max-w-full items-center gap-1.5">
        <button type="button" className={neutral} aria-label="Föregående period" onClick={() => navigate(-1)}>‹{!calendar && <span className="hidden lg:inline">Föregående {people ? "vecka" : "månad"}</span>}</button>
        {people ? <div role="group" aria-label="Veckodagar" className="grid min-w-0 grid-cols-7 items-center gap-0.5 rounded-control bg-inset p-[3px] sm:flex sm:overflow-x-auto">
          {period!.dates.map((date, index) => <button type="button" key={date} data-date={date}
            aria-label={dayText.format(new Date(date))} aria-pressed={date === input.date} aria-current={date === today ? "date" : undefined}
            className={`${segment(date === input.date)} flex-col max-sm:min-w-0 max-sm:px-1 max-sm:text-ds-11 focus-visible:-outline-offset-2 sm:flex-row`}
            onClick={() => onChange({ ...input, date })}>{weekdays[index]}<span className="hidden lg:inline">{shortDate.format(new Date(date))}</span><span className="lg:hidden">{Number(date.slice(8))}</span></button>)}
        </div> : calendar ? <button type="button" className={neutral} onClick={goToday}>Idag</button> : <h2 className="text-ds-15 font-medium">{title}</h2>}
        <button type="button" className={neutral} aria-label="Nästa period" onClick={() => navigate(1)}>{!calendar && <span className="hidden lg:inline">Nästa {people ? "vecka" : "månad"}</span>}›</button>
      </div>
      {layout === "jobs" && dateField}
      {filterToggle && <div className="ml-auto hidden sm:block">{filterToggle}</div>}
      {period && data.openConflictCount !== undefined && <span className={!calendar && !showFields && data.openConflictCount === 0 ? "hidden sm:inline-flex" : "inline-flex"}><BookingConflictChip count={data.openConflictCount} canManage={data.canManage} scope={{ start: period.start, end: period.end }} /></span>}
    </div>
    <div hidden={!showFields}>
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 xl:grid-cols-[minmax(144px,1.3fr)_repeat(6,minmax(0,1fr))_auto]">
        {calendar && <label className={bookingLabel}>Datum{dateField}</label>}
        <label className={bookingLabel} hidden={!calendar}>Period<select aria-label="Period" className={bookingField} value={input.mode} onChange={e => onChange({ ...input, mode: e.target.value as SchedulingReadInput["mode"] })}>{viewModes(input.view).map(mode => <option key={mode} value={mode}>{mode === "day" ? "Dag" : mode === "week" ? "Vecka" : "Månad"}</option>)}</select></label>
        {data.canManage && <>
          {([{ key: "personIds", label: "Person", options: data.roster ?? [] }, { key: "workRoleIds", label: "Arbetsroll", options: data.workRoles ?? [] }, { key: "jobIds", label: "Jobb", options: data.options?.jobs ?? [] }, { key: "customerIds", label: "Kund", options: data.options?.customers ?? [] }] as const).map(filter =>
            <label key={filter.key} className={bookingLabel}>{filter.label}<select className={bookingField} aria-label={filter.label} value={input.filters[filter.key][0] ?? ""} onChange={e => onChange({ ...input, filters: { ...input.filters, [filter.key]: e.target.value ? [e.target.value] : [] } })}>
              <option value="">Alla</option>{filter.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select></label>)}
          <label className={bookingLabel}>Status<select aria-label="Status" className={bookingField} value={input.filters.status} onChange={e => onChange({ ...input, filters: { ...input.filters, status: e.target.value as SchedulingReadInput["filters"]["status"] } })}>
            <option value="planned">Planerade</option><option value="cancelled">Avbrutna</option><option value="all">Alla</option>
          </select></label>
          <button type="button" className={`${secondaryAction} w-fit`} onClick={() => onChange({ ...defaultSchedulingInput(input.view, input.date), mode: calendar ? "week" : input.mode })}>Återställ filter</button>
        </>}
      </div>
    </div>
    {people && period && <div className="flex flex-wrap items-center justify-between gap-1">
      <h2 className="text-ds-13 font-medium sm:text-ds-15">{title}{today === input.date ? " · idag" : ""}</h2>
      {dateField}
      <p className="hidden text-ds-11 uppercase tracking-wide text-text-tertiary md:block">V.{weekNumber(period.dates[3]!)} · <span className="sm:pointer-fine:hidden">Tryck på en tom tid för nytt pass</span><span className="hidden sm:pointer-fine:inline">Dra i tom yta för nytt pass · rulla upp för tidigare tider</span></p>
    </div>}
  </div>;
}
