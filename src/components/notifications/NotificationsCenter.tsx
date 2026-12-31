"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import type { NotificationItem, NotificationScanStatus } from "@/server/notifications/read-model";
import { filterNotificationItems, formatNotificationScanStatus, sortLatestNotificationItems, type NotificationFilters } from "./notification-presentation";

const allNotifications: NotificationFilters = { moduleOrCategory: "all", readState: "all", fromDate: "" };
const control = "min-h-control-lg w-full min-w-0 rounded-control border-0 bg-sunken px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:min-h-control-md pointer-coarse:min-h-control-lg";

export function NotificationFilterBar({ filters, onChange, total, visible }: {
  filters: NotificationFilters;
  onChange: (filters: NotificationFilters) => void;
  total: number;
  visible: number;
}) {
  const category = useRef<HTMLSelectElement>(null);
  const filtered = filters.moduleOrCategory !== "all" || filters.readState !== "all" || filters.fromDate !== "";
  const summary = total === 0 ? "Du har inga notiser ännu"
    : visible === 0 ? "Inga notiser matchar filtren."
    : visible === 1 ? "Visar 1 notis." : `Visar ${visible} notiser.`;

  function reset() {
    onChange(allNotifications);
    category.current?.focus();
  }

  return (
    <fieldset className="mt-4 min-w-0 rounded-card bg-card p-4">
      <legend className="sr-only">Filtrera notiser</legend>
      <div className="grid gap-3 text-label font-medium text-text-secondary sm:grid-cols-3">
        <label className="grid min-w-0 gap-1">
          Modul eller kategori
          <select ref={category} aria-label="Modul eller kategori" className={control} value={filters.moduleOrCategory}
            onChange={(event) => onChange({ ...filters, moduleOrCategory: event.target.value })}>
            <option value="all">Alla</option>
            <option value="quotes">Offerter</option>
            <option value="quote.follow_up_due">Förfallen uppföljning</option>
            <option value="booking.changed">Ändringar i planeringen</option>
            <option value="time_report.nudge">Påminnelse om tidrapport</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Lässtatus
          <select aria-label="Lässtatus" className={control} value={filters.readState}
            onChange={(event) => onChange({ ...filters, readState: event.target.value as NotificationFilters["readState"] })}>
            <option value="all">Alla</option>
            <option value="unread">Olästa</option>
            <option value="read">Lästa</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Från datum
          <input aria-label="Från datum" className={control} type="date" value={filters.fromDate}
            onChange={(event) => onChange({ ...filters, fromDate: event.target.value })} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" aria-atomic="true" className="text-sm text-text-secondary">{summary}</p>
        <Button type="button" className="max-sm:min-h-control-lg pointer-coarse:min-h-control-lg" disabled={!filtered} onClick={reset}>
          Rensa filter
        </Button>
      </div>
    </fieldset>
  );
}

export function NotificationsCenter({ initialItems, unavailable, scanStatus }: { initialItems: NotificationItem[]; unavailable: boolean; scanStatus: NotificationScanStatus }) {
  const [items, setItems] = useState(initialItems);
  const [filters, setFilters] = useState(allNotifications);
  const [error, setError] = useState<string | null>(null);
  const acknowledgementInFlight = useRef(false);
  const router = useRouter();
  const rows = useMemo(() => filterNotificationItems(sortLatestNotificationItems(items), filters), [items, filters]);
  const statusCopy = formatNotificationScanStatus(scanStatus);
  const reload = useCallback(async () => {
    const response = await fetch("/api/notifications", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load notifications");
    const model = await response.json();
    setItems(model.items);
  }, []);
  const mark = async (id: string): Promise<boolean> => {
    if (acknowledgementInFlight.current) return false;
    acknowledgementInFlight.current = true;
    setError(null);
    setItems((current) => current.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
    try {
      const response = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      if (!response.ok) throw new Error("Could not acknowledge notification");
      return true;
    } catch {
      try { await reload(); } catch { /* Preserve the current optimistic state when persisted truth is unavailable. */ }
      setError("Kunde inte markera notisen som läst. Försök igen.");
      return false;
    } finally {
      acknowledgementInFlight.current = false;
    }
  };
  return (
    <section>
      <h1 className="text-2xl font-semibold">Notiser</h1>
      {unavailable ? <p role="alert">Notiser kunde inte hämtas. Försök igen.</p> : (
        <>
          {statusCopy && <p role="status">{statusCopy}</p>}
          <NotificationFilterBar filters={filters} onChange={setFilters} total={items.length} visible={rows.length} />
          {error && <p role="alert">{error}</p>}
          {rows.length > 0 && <ul className="mt-4 space-y-3">
            {rows.map((item) => <li key={item.id} aria-label={item.readAt ? "läst" : "oläst"} className="rounded border p-3"><Link href={item.route} onClick={async (event) => { event.preventDefault(); if (await mark(item.id)) router.push(item.route); }}>{item.title}</Link><p>{item.body}</p>{!item.readAt && <button type="button" onClick={() => void mark(item.id)}>Markera som läst</button>}</li>)}
          </ul>}
        </>
      )}
    </section>
  );
}
