"use client";

import { useEffect, useRef, useState } from "react";
import type { CalendarViewProps } from "./SchemaView";
import type { SchedulingBookingSummary } from "@/features/scheduling/view-types";
import { bookingRange } from "@/features/scheduling/capacity";
import { normalizeSlotSelection } from "@/features/scheduling/view-model";
import { formatUtcInstant, intersectRanges, localDayRange } from "@/features/scheduling/time-zone";

const HALF_HOUR = BigInt(1800000000);
const ROW_HEIGHT = 22;
const HEADER_HEIGHT = 58;
const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const offsetClock = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset" });
const palette = [
  { dot: "var(--color-info-dot)", surface: "var(--color-info-dot)", text: "var(--color-white)" },
  { dot: "var(--color-ok-dot)", surface: "var(--color-ok-text)", text: "var(--color-white)" },
  { dot: "var(--color-warn-dot)", surface: "var(--color-warn-text)", text: "var(--color-white)" },
  { dot: "var(--color-n-600)", surface: "var(--color-n-600)", text: "var(--color-white)" },
] as const;
type PlacedBooking = { booking: SchedulingBookingSummary; start: bigint; end: bigint; lane: number; lanes: number };

/** Partition connected overlaps; adjacent intervals may share a lane. No booking is hidden. */
function placeBookings(bookings: readonly SchedulingBookingSummary[], day: ReturnType<typeof localDayRange>): PlacedBooking[] {
  const rows = bookings.flatMap(booking => {
    const clipped = intersectRanges(bookingRange(booking), day);
    return clipped ? [{ booking, start: clipped.start, end: clipped.end, lane: 0, lanes: 1 }] : [];
  }).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.booking.id.localeCompare(b.booking.id));
  let group: PlacedBooking[] = [];
  let groupEnd = day.start;
  let laneEnds: bigint[] = [];
  const finish = () => { for (const row of group) row.lanes = laneEnds.length; };
  for (const row of rows) {
    if (row.start >= groupEnd) { finish(); group = []; laneEnds = []; }
    let lane = laneEnds.findIndex(end => end <= row.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = row.end;
    row.lane = lane;
    group.push(row);
    if (row.end > groupEnd) groupEnd = row.end;
  }
  finish();
  return rows;
}

/** Read-only projection. All creates/edits remain proposals to the existing booking editor. */
export function PeopleDayGrid(props: CalendarViewProps) {
  const day = localDayRange(props.input.date);
  const scroll = useRef<HTMLDivElement>(null);
  const drag = useRef<{ person: string; first: number; last: number; pointer: number } | null>(null);
  const suppressClick = useRef(false);
  const [selection, setSelection] = useState<{ person: string; first: number; last: number } | null>(null);
  const slots = Array.from({ length: Number((day.end - day.start) / HALF_HOUR) }, (_, index) => {
    const instant = day.start + BigInt(index) * HALF_HOUR;
    const utc = formatUtcInstant(instant);
    return { instant, utc, label: clock.format(new Date(utc)), fullLabel: offsetClock.format(new Date(utc)) };
  });
  const roster = (props.data.roster ?? []).filter(person => !props.input.filters.personIds.length || props.input.filters.personIds.includes(person.id));
  const knownIds = new Set((props.data.roster ?? []).map(person => person.id));
  const dailyBookings = props.bookings.filter(booking => intersectRanges(bookingRange(booking), day));
  const unmatched = dailyBookings.filter(booking => booking.assigneeIds.some(id => !knownIds.has(id)));
  const unassigned = dailyBookings.filter(booking => booking.assigneeIds.length === 0);
  const columns = [
    ...roster.map(person => ({
      key: person.id, personId: person.id as string | undefined, label: person.label,
      color: palette[(props.data.roster ?? []).findIndex(candidate => candidate.id === person.id) % palette.length]!, bookings: dailyBookings.filter(booking => booking.assigneeIds.includes(person.id)),
    })),
    ...(unmatched.length ? [{ key: "unmatched", personId: undefined, label: "Ej matchad resurs", color: palette[3], bookings: unmatched }] : []),
    ...(!props.input.filters.personIds.length ? [{ key: "vacant", personId: undefined, label: "Vakant", color: palette[3], bookings: unassigned }] : []),
  ];
  const initialScrollIndex = Math.max(0, slots.findIndex(slot => slot.label === "07:00"));

  useEffect(() => {
    const element = scroll.current;
    if (!element) return;
    element.scrollTop = initialScrollIndex * ROW_HEIGHT;
    // Reset only when changing day; unrelated readbacks must not jump the calendar.
  }, [props.input.date, initialScrollIndex]);

  useEffect(() => {
    const cancel = () => { if (drag.current) suppressClick.current = true; drag.current = null; setSelection(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("blur", cancel); window.removeEventListener("keydown", escape); };
  }, []);

  const focusSlot = (columnIndex: number, index: number, rowStep = 0, columnStep = 0) => {
    const columnElements = scroll.current?.querySelectorAll<HTMLElement>("[data-people-column]");
    if (!columnElements) return;
    while (columnIndex >= 0 && columnIndex < columnElements.length && index >= 0 && index < slots.length) {
      const target = columnElements[columnIndex]?.querySelector<HTMLButtonElement>(`[data-slot-index="${index}"]`);
      if (target && !target.disabled) { target.focus(); return; }
      if (!rowStep && !columnStep) return;
      index += rowStep;
      columnIndex += columnStep;
    }
  };
  const keepFocusVisible = (target: HTMLElement) => {
    const viewport = scroll.current;
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const top = bounds.top + HEADER_HEIGHT + 3;
    const left = bounds.left + (viewport.querySelector<HTMLElement>("[data-time-heading]")?.getBoundingClientRect().width ?? 56) + 3;
    if (box.top < top) viewport.scrollTop -= top - box.top;
    else if (box.bottom > bounds.bottom - 3 && box.height < bounds.height - HEADER_HEIGHT - 6) viewport.scrollTop += box.bottom - bounds.bottom + 3;
    if (box.left < left) viewport.scrollLeft -= left - box.left;
    else if (box.right > bounds.right - 3) viewport.scrollLeft += box.right - bounds.right + 3;
  };

  if (!columns.length) return <section data-testid="people-day-grid" aria-label={`Personer ${props.input.date}`} className="rounded-card border border-border-default p-4 text-ds-13 text-text-tertiary">Inga resurser matchar det valda filtret.</section>;

  return <section data-testid="people-day-grid" aria-label={`Personer ${props.input.date}`} className="min-w-0 space-y-2">
    <p className="sr-only" id="people-day-grid-help">Halvtimmar i Stockholmstid. Använd piltangenter mellan tider och personer, Enter för nytt pass. Färgat dagband 07–16 är en visuell referens, inte personens tillgänglighet. Öppna bokningar för fullständiga uppgifter.</p>
    <div ref={scroll} data-testid="people-grid-scroll" data-focus-instance={`people:${props.input.date}`} aria-describedby="people-day-grid-help" onFocusCapture={event => { const target = event.target as HTMLElement; requestAnimationFrame(() => { if (target.isConnected && document.activeElement === target) keepFocusVisible(target); }); }} className="relative max-h-[min(74vh,900px)] overflow-auto overscroll-contain rounded-card border border-border-default bg-card">
      <div style={{ minWidth: `calc(var(--people-rail) + ${columns.length} * var(--people-column))`, gridTemplateColumns: `var(--people-rail) repeat(${Math.max(1, columns.length)}, minmax(var(--people-column), 1fr))` }} className="grid [--people-rail:56px] [--people-column:137px] sm:[--people-rail:72px] sm:[--people-column:140px]">
        <div data-time-heading className="sticky left-0 top-0 z-30 border-b border-r border-border-default bg-card px-2 py-3 text-ds-11 uppercase tracking-wide text-text-tertiary sm:px-3" style={{ height: HEADER_HEIGHT }}>Tid</div>
        {columns.map(column => {
          const minutes = column.bookings.filter(booking => booking.status === "planned").reduce((sum, booking) => {
            const clipped = intersectRanges(bookingRange(booking), day);
            return sum + (clipped ? Number(clipped.end - clipped.start) / 60000000 : 0);
          }, 0);
          const summary = minutes ? `${new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 2 }).format(minutes / 60)} h bokat` : column.bookings.length ? "Inga planerade pass" : "Inga pass";
          return <div key={column.key} className="sticky top-0 z-20 min-w-0 border-b border-r border-border-default bg-card px-2 py-2 sm:px-3" style={{ height: HEADER_HEIGHT }}>
          <div className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: column.personId ? column.color.dot : "transparent", border: column.personId ? undefined : "1px dashed var(--color-border-strong)" }} /><h3 title={column.label} className="truncate text-ds-13 font-medium">{column.label}</h3></div>
          <p title={summary} className="truncate text-ds-11 text-text-tertiary">{summary}</p>
        </div>; })}
        <div aria-hidden="true" className="sticky left-0 z-10 border-r border-border-default bg-card">
          {slots.map(slot => <div key={slot.utc} className={`px-2 text-ds-11 tabular-nums text-text-tertiary sm:px-3 sm:text-ds-12 ${slot.label.endsWith(":00") ? "border-t border-border-default" : ""}`} style={{ height: ROW_HEIGHT }}>
            {slot.label.endsWith(":00") ? slot.label : ""}
            {slots.filter(other => other.label === slot.label).length > 1 && <span className="block text-[9px] leading-none">{slot.fullLabel.replace(slot.label, "").trim()}</span>}
          </div>)}
        </div>
        {columns.map((column, columnIndex) => {
          const placed = placeBookings(column.bookings, day);
          const selectable = props.data.canManage && column.key !== "unmatched";
          const chosen = selection?.person === column.key ? selection : null;
          // One tab stop per column. Arrow keys move among the actual half-hour instants.
          const blocked = slots.map(slot => placed.some(row =>
            row.booking.status === "planned" && row.start < slot.instant + HALF_HOUR && row.end > slot.instant));
          const daytime = blocked.findIndex((busy, i) => !busy && i >= initialScrollIndex);
          const tabStop = daytime < 0 ? blocked.indexOf(false) : daytime;
          return <div key={column.key} data-people-column data-testid="people-column" data-person={column.personId ?? column.key} className="relative min-w-0 border-r border-border-default" style={{ height: slots.length * ROW_HEIGHT }}>
            {slots.map((slot, index) => {
              const occupied = blocked[index];
              const hour = Number(slot.label.slice(0, 2));
              return <button key={slot.utc} type="button" data-testid="people-slot" data-slot-index={index} data-start={slot.utc} data-person={column.personId ?? ""}
                disabled={!selectable || occupied} tabIndex={index === tabStop ? 0 : -1} aria-label={`Nytt pass ${props.input.date} ${slot.fullLabel} · ${column.label}`}
                className={`relative block w-full border-t text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${slot.label.endsWith(":00") ? "border-border-subtle" : "border-border-subtle/40"} ${hour >= 7 && hour < 16 ? "bg-n-050" : "bg-card"} ${selectable ? "enabled:cursor-crosshair enabled:hover:bg-active" : ""}`}
                style={{ height: ROW_HEIGHT, touchAction: "pan-x pan-y" }}
                onKeyDown={event => {
                  const target = event.key === "ArrowDown" ? [columnIndex, index + 1] : event.key === "ArrowUp" ? [columnIndex, index - 1] : event.key === "ArrowRight" ? [columnIndex + 1, index] : event.key === "ArrowLeft" ? [columnIndex - 1, index] : null;
                  if (target) { event.preventDefault(); focusSlot(target[0]!, target[1]!, event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0, event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0); }
                }}
                onPointerDown={event => {
                  if (event.button !== 0 || event.pointerType === "touch") return;
                  event.currentTarget.focus();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  suppressClick.current = false;
                  drag.current = { person: column.key, first: index, last: index, pointer: event.pointerId };
                  setSelection({ person: column.key, first: index, last: index });
                }}
                onPointerMove={event => {
                  const active = drag.current;
                  if (!active || active.pointer !== event.pointerId) return;
                  const top = event.currentTarget.parentElement!.getBoundingClientRect().top;
                  const last = Math.max(0, Math.min(slots.length - 1, Math.floor((event.clientY - top) / ROW_HEIGHT)));
                  active.last = last;
                  setSelection({ person: column.key, first: active.first, last });
                }}
                onPointerUp={event => {
                  const active = drag.current;
                  if (!active || active.pointer !== event.pointerId) return;
                  drag.current = null; setSelection(null);
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  if (active.first !== active.last) {
                    suppressClick.current = true;
                    const low = Math.min(active.first, active.last), high = Math.max(active.first, active.last);
                    // A drag crossing an occupied interval is not an empty-slot selection.
                    if (!placed.some(row => row.booking.status === "planned" && row.start < slots[high]!.instant + HALF_HOUR && row.end > slots[low]!.instant)) props.onSelect(normalizeSlotSelection(slots[low]!.utc, slots[high]!.utc, column.personId));
                  }
                }}
                onPointerCancel={() => { drag.current = null; suppressClick.current = true; setSelection(null); }}
                onLostPointerCapture={() => { drag.current = null; setSelection(null); }}
                onClick={event => {
                  if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; }
                  suppressClick.current = false;
                  event.currentTarget.focus({ preventScroll: true });
                  props.onSelect(normalizeSlotSelection(slot.utc, slot.utc, column.personId));
                }} />;
            })}
            {chosen && <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 z-10 rounded-control border border-dashed border-ink bg-signal-050/80" style={{ top: Math.min(chosen.first, chosen.last) * ROW_HEIGHT, height: (Math.abs(chosen.last - chosen.first) + 1) * ROW_HEIGHT }} />}
            {placed.map(row => {
              const booking = row.booking;
              const minutes = Number((bookingRange(booking).end - bookingRange(booking).start) / BigInt(60000000));
              const title = booking.description || props.data.options?.jobs.find(job => job.id === booking.jobId)?.label || "Bokning";
              const customer = props.data.options?.customers.find(value => value.id === booking.customerId)?.label;
              const time = `${clock.format(new Date(booking.startsAt))}–${clock.format(new Date(booking.endsAt))}`;
              const duration = minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${Math.round(minutes % 60)} min` : ""}`;
              const clipped = row.start !== bookingRange(booking).start || row.end !== bookingRange(booking).end;
              const description = [title, customer, `${time} · ${duration}`, clipped ? "Fortsätter utanför denna dag" : null, booking.status === "cancelled" ? "Avbruten" : null, booking.needsReassignment ? "Behöver omfördelas" : null, booking.openConflictCount ? `${booking.openConflictCount} öppna konflikter` : null].filter(Boolean).join(" · ");
              const height = Math.max(18, Number(row.end - row.start) / Number(HALF_HOUR) * ROW_HEIGHT - 3);
              return <button key={booking.id} type="button" data-testid={`people-booking-${booking.id}`} data-person={column.personId ?? column.key} data-clipped-start={formatUtcInstant(row.start)} data-clipped-end={formatUtcInstant(row.end)}
                aria-label={description} title={description} aria-disabled={!props.data.canManage}
                onKeyDown={event => {
                  const startIndex = Math.floor(Number(row.start - day.start) / Number(HALF_HOUR));
                  const endIndex = Math.ceil(Number(row.end - day.start) / Number(HALF_HOUR));
                  if (event.key === "ArrowUp") { event.preventDefault(); focusSlot(columnIndex, startIndex - 1, -1); }
                  else if (event.key === "ArrowDown") { event.preventDefault(); focusSlot(columnIndex, endIndex, 1); }
                  else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    const direction = event.key === "ArrowRight" ? 1 : -1;
                    focusSlot(columnIndex + direction, startIndex, 0, direction);
                  }
                }}
                onClick={event => { event.currentTarget.focus({ preventScroll: true }); if (props.data.canManage) props.onEdit({ booking }, event.currentTarget); }}
                className="absolute z-10 flex flex-col items-stretch justify-start overflow-clip rounded-control border-l-[3px] px-1.5 py-1 text-left focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink sm:px-2"
                style={{ top: Number(row.start - day.start) / Number(HALF_HOUR) * ROW_HEIGHT + 2, height, left: `calc(${row.lane / row.lanes * 100}% + 3px)`, width: `calc(${100 / row.lanes}% - 6px)`, background: column.color.surface, color: column.color.text, borderColor: column.color.dot, opacity: booking.status === "cancelled" ? 0.65 : 1 }}>
                <span className="sticky block min-w-0 shrink-0 overflow-hidden" style={{ top: HEADER_HEIGHT + 6, maxHeight: Math.max(12, height - 8) }}>
                <span className={`block ${height >= 75 ? "break-words" : "truncate"} text-ds-12 font-medium leading-tight ${booking.status === "cancelled" ? "line-through" : ""}`}>{booking.openConflictCount > 0 || booking.needsReassignment ? "⚠ " : ""}{clipped ? "↔ " : ""}{title}</span>
                {height >= 42 && customer && <span className="block truncate text-ds-11 leading-tight">{customer}</span>}
                {height >= 42 && <span className="block truncate text-ds-11 tabular-nums leading-tight">{time} · {duration}</span>}
                {height >= 75 && (booking.openConflictCount > 0 || booking.needsReassignment) && <span className="block truncate text-ds-11 font-medium">{booking.needsReassignment ? "Behöver omfördelas" : `${booking.openConflictCount} konflikter`}</span>}
                </span>
              </button>;
            })}
          </div>;
        })}
      </div>
    </div>
  </section>;
}
