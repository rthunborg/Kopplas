"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { navigateSchedulingDate, schedulingPeriod } from "@/features/scheduling/view-model";
import type { CalendarViewProps } from "./SchemaView";
import { localDayRange, parseUtcInstant } from "@/features/scheduling/time-zone";

const DAY_WIDTH = 30;
const monthLabel = new Intl.DateTimeFormat("sv-SE", { month: "long", year: "numeric", timeZone: "UTC" });
const timeLabel = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
function timelineMonth(date: string) {
  const { dates } = schedulingPeriod(date, "month");
  return { first: new Date(dates[0]), key: date.slice(0, 7), dates };
}

function adjacentMonth(date: string, direction: -1 | 1) {
  try { return [timelineMonth(navigateSchedulingDate(date, "month", direction))]; }
  catch { return []; } // Never render days outside the reader's representable interval.
}

/** A calendar projection of the loaded bookings, never a project or work-package plan. */
export function JobTimeline(props: CalendarViewProps & { readonly onMonth?: (date: string) => void; readonly today?: string; readonly reopen?: string }) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set([...(props.bookings[0] ? [props.bookings[0].jobId ?? "without-job"] : []), ...(props.reopen ? [props.reopen] : [])]));
  const scroll = useRef<HTMLDivElement>(null);
  const selectedMonth = props.input.date.slice(0, 7);
  const loadedMonth = timelineMonth(props.input.date);
  const months = [...adjacentMonth(props.input.date, -1), loadedMonth, ...adjacentMonth(props.input.date, 1)];
  const dates = months.flatMap(item => item.dates);
  const selectedIndex = dates.indexOf(props.input.date);
  const todayIndex = props.today ? dates.indexOf(props.today) : -1;
  const days = dates.map(date => ({ date, ...localDayRange(date) }));
  // Map instants to local calendar-day fractions, including 23/25-hour DST days.
  const position = (instant: bigint) => {
    const index = days.findIndex(day => instant < day.end);
    if (index === -1) return dates.length * DAY_WIDTH;
    if (instant <= days[index].start) return index * DAY_WIDTH;
    return (index + Number(instant - days[index].start) / Number(days[index].end - days[index].start)) * DAY_WIDTH;
  };
  const groups = new Map<string, typeof props.bookings[number][]>();
  for (const booking of props.bookings) {
    const key = booking.jobId ?? "without-job";
    const list = groups.get(key) ?? [];
    list.push(booking);
    groups.set(key, list);
  }
  useEffect(() => {
    if (!scroll.current) return;
    const labelWidth = scroll.current.querySelector<HTMLElement>("[data-timeline-label]")?.offsetWidth ?? 148;
    const visibleDays = Math.max(1, (scroll.current.clientWidth - labelWidth) / DAY_WIDTH);
    const monthStart = selectedIndex - Number(props.input.date.slice(8, 10)) + 1;
    // Keep beginnings visible on desktop; center the selected date in narrow viewports.
    scroll.current.scrollLeft = Math.max(monthStart * DAY_WIDTH, (visibleDays >= 20 ? selectedIndex - visibleDays + 2 : selectedIndex - Math.floor(visibleDays / 2)) * DAY_WIDTH);
  }, [selectedMonth, selectedIndex, props.input.date]);
  const trackStyle = { width: dates.length * DAY_WIDTH, backgroundImage: "linear-gradient(to right, var(--color-n-150) 1px, transparent 1px)", backgroundSize: `${DAY_WIDTH}px 100%` };
  const labelClass = "sticky left-0 z-20 w-[clamp(148px,22vw,260px)] shrink-0 border-r border-n-150 px-3";
  const marker = todayIndex >= 0 ? <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-px bg-ink" style={{ left: todayIndex * DAY_WIDTH + DAY_WIDTH / 2 }} /> : null;

  return <section aria-label="Jobbens bokningstidslinje" data-testid="job-timeline" className="min-w-0 space-y-2">
    <p className="text-ds-12 text-n-600">Bokningsspann för {monthLabel.format(loadedMonth.first)} · endast denna månad är inläst.</p>
    <div ref={scroll} tabIndex={0} aria-label="Rulla jobbtidslinjen i sidled" className="max-h-[70vh] scroll-pt-24 scroll-pl-[clamp(148px,22vw,260px)] overflow-auto rounded-control border border-n-150 bg-white focus-visible:outline-2 focus-visible:outline-ink">
      <div className="w-max min-w-full">
        <div className="sticky top-0 z-30 bg-white">
          <div className="flex border-b border-n-150">
            <div data-timeline-label className={`${labelClass} bg-page py-2 text-ds-11 text-n-500`}><span className="block uppercase tracking-wide">Jobb / bokningar</span><span className="block font-medium text-ink">{monthLabel.format(loadedMonth.first)}</span></div>
            {months.map(item => <div key={item.key} style={{ width: item.dates.length * DAY_WIDTH }} className="border-r border-n-150 bg-page px-3 py-2 text-ds-12 font-medium">
              {item.key === selectedMonth ? monthLabel.format(item.first) : <button type="button" data-testid={`timeline-month-${item.key}`} disabled={!props.onMonth} onClick={() => props.onMonth?.(`${item.key}-01`)} className="rounded-control underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink disabled:no-underline">{monthLabel.format(item.first)} · läs in</button>}
            </div>)}
          </div>
          <div className="flex border-b border-n-200" role="group" aria-label="Datum, välj med höger- och vänsterpil">
            <div className={`${labelClass} bg-page`} />
            {dates.map(date => {
              const day = new Date(`${date}T00:00:00Z`);
              const loaded = date.startsWith(selectedMonth);
              const selected = date === props.input.date;
              return <button key={date} type="button" tabIndex={selected ? 0 : -1}
                onKeyDown={event => {
                  const target = event.key === "ArrowRight" ? event.currentTarget.nextElementSibling :
                    event.key === "ArrowLeft" ? event.currentTarget.previousElementSibling : null;
                  if (target instanceof HTMLButtonElement) { event.preventDefault(); target.focus(); }
                }}
                data-testid={selected ? "timeline-selected-date" : undefined} aria-current={date === props.today ? "date" : undefined} aria-label={`${date}${loaded ? " · öppna dag" : " · läs in månad"}`} disabled={loaded ? !props.onDay : !props.onMonth} onClick={() => loaded ? props.onDay?.(date) : props.onMonth?.(date)} style={{ width: DAY_WIDTH }} className={`shrink-0 border-r border-n-150 py-1 text-center text-ds-11 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${selected ? "bg-ink text-white" : !loaded ? "bg-page text-n-400" : day.getUTCDay() === 0 || day.getUTCDay() === 6 ? "bg-inset text-n-500" : "text-n-600"}`}>
                <span className="block">{["S", "M", "T", "O", "T", "F", "L"][day.getUTCDay()]}</span><span className="block tabular-nums">{day.getUTCDate()}</span>
              </button>;
            })}
          </div>
        </div>
        {[...groups].map(([key, bookings]) => {
          const label = props.data.options?.jobs.find(job => job.id === bookings[0].jobId)?.label ?? (bookings[0].jobId ? "Jobb" : "Utan kopplat jobb");
          const customer = props.data.options?.customers.find(item => item.id === bookings[0].customerId)?.label;
          const starts = bookings.map(booking => parseUtcInstant(booking.startsAt));
          const ends = bookings.map(booking => parseUtcInstant(booking.endsAt));
          const left = position(starts.reduce((a, b) => a < b ? a : b));
          const right = position(ends.reduce((a, b) => a > b ? a : b));
          const open = expanded.has(key);
          return <Fragment key={key}>
            <div data-testid={`timeline-job-${key}`} className="flex border-b border-n-300 bg-n-100">
              <button type="button" aria-expanded={open} aria-label={`${open ? "Dölj" : "Visa"} bokningar för ${label}`} onClick={() => setExpanded(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; })} className={`${labelClass} flex min-h-14 items-center gap-2 bg-n-100 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink`}>
                <span aria-hidden="true">{open ? "⌄" : "›"}</span><span className="min-w-0"><span className="block truncate text-ds-13 font-medium" title={label}>{label}</span><span className="block truncate text-ds-11 text-n-500">{customer ? `${customer} · ` : ""}{bookings.length} {bookings.length === 1 ? "bokning" : "bokningar"}</span></span>
              </button>
              <div className="relative min-h-14 shrink-0" style={trackStyle}>{marker}{right > left && <div title={`${label} · spann för inlästa bokningar; mellanliggande tid är inte nödvändigtvis bokad`} className="absolute top-4 h-6 overflow-hidden rounded-control bg-ink text-ds-11 leading-6 text-white" style={{ left, width: Math.max(3, right - left) }}>{right - left >= 100 && <span className="block truncate px-2">{label}</span>}</div>}</div>
            </div>
            {open && bookings.map(booking => {
              const x = position(parseUtcInstant(booking.startsAt));
              const end = position(parseUtcInstant(booking.endsAt));
              const description = booking.description || "Bokning";
              const interval = `${timeLabel.format(new Date(booking.startsAt))} – ${timeLabel.format(new Date(booking.endsAt))}`;
              const people = booking.assigneeIds.map(id => props.data.roster?.find(person => person.id === id)?.label ?? (props.data.ownSelfPersonIds.includes(id) ? "Du" : "Resurs")).join(", ") || "Ej tilldelad";
              const status = booking.status === "cancelled" ? "Avbruten · " : "";
              const accessible = `${status}${description}, ${interval}, ${people}`;
              return <div key={booking.id} className="flex border-b border-n-150">
                <div className={`${labelClass} flex min-h-16 items-center gap-2 bg-white pl-5 text-ds-12 text-n-600`}><button type="button" data-testid={`timeline-label-${booking.id}`} aria-label={accessible} disabled={!props.data.canManage} onClick={event => props.onEdit({ booking }, event.currentTarget)} className="min-h-11 min-w-0 w-full py-2 text-left focus-visible:outline-2 focus-visible:outline-ink" title={accessible}><span className="block truncate font-medium text-ink">{status}{description}</span><span className="block truncate text-ds-11">{interval}</span><span className="block truncate text-ds-11 text-n-500">{people}</span></button></div>
                <div className="relative min-h-16 shrink-0" style={trackStyle}>{marker}{end > x && <button type="button" data-testid={`timeline-booking-${booking.id}`} aria-label={accessible} disabled={!props.data.canManage} onClick={event => props.onEdit({ booking }, event.currentTarget)} title={accessible} className={`absolute top-4 h-6 overflow-hidden rounded-control border border-n-300 bg-n-150 text-left text-ds-11 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${booking.status === "cancelled" ? "border-dashed line-through" : ""}`} style={{ left: x, width: Math.max(4, end - x) }}>{end - x >= 100 && <span className="block truncate px-2">{status}{description}</span>}</button>}</div>
              </div>;
            })}
          </Fragment>;
        })}
      </div>
    </div>
    {groups.size === 0 && <p className="py-6 text-center text-ds-13 text-n-500">Inga bokningar för valt urval och månad.</p>}
  </section>;
}
