"use client";

import Link from "next/link";
import { PendingHint } from "@/components/ui/NavigationPendingHint";
import { Button } from "@/components/ui/Button";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  return <section>
    <h1 className="text-2xl font-semibold">Notiser</h1>
    {unavailable ? <UnavailableNotifications sourceItems={initialItems} sourceScan={scanStatus} /> : <AvailableNotifications initialItems={initialItems} scanStatus={scanStatus} />}
  </section>;
}

type RecoveredNotifications = { items: NotificationItem[]; scanStatus: NotificationScanStatus };
/** Fail closed before exposing an unavailable read's replacement list. */
export function parseNotificationRecovery(value: unknown): RecoveredNotifications | null {
  if (!value || typeof value !== "object") return null;
  const model = value as Record<string, unknown>;
  if (model.unavailable !== false || !Array.isArray(model.items) || model.items.length > 100
    || !Number.isSafeInteger(model.unreadCount) || (model.unreadCount as number) < 0) return null;
  const stamp = (value: unknown) => typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
  const ids = new Set<string>();
  for (const value of model.items) {
    if (!value || typeof value !== "object") return null;
    const item = value as Record<string, unknown>;
    if (typeof item.id !== "string" || !item.id || ids.has(item.id)
      || typeof item.category !== "string" || !item.category || typeof item.title !== "string" || typeof item.body !== "string"
      || typeof item.route !== "string" || !/^\/(?!\/)/.test(item.route) || /[\\\u0000-\u0020]/.test(item.route)
      || !stamp(item.createdAt) || (item.readAt !== null && !stamp(item.readAt))) return null;
    ids.add(item.id);
  }
  if (model.unreadCount !== model.items.filter((item: NotificationItem) => item.readAt === null).length) return null;
  const scan = model.scanStatus;
  if (!scan || typeof scan !== "object") return null;
  const status = scan as Record<string, unknown>;
  if (typeof status.kind !== "string" || !["hidden", "never", "failed", "elapsed"].includes(status.kind)) return null;
  if (status.kind === "elapsed" && (!Number.isSafeInteger(status.elapsedMinutes) || (status.elapsedMinutes as number) < 0)) return null;
  return { items: model.items as NotificationItem[], scanStatus: scan as NotificationScanStatus };
}

/** A failed read owns no rows, filters, scan copy or acknowledgement state. */
function UnavailableNotifications({ sourceItems, sourceScan }: { sourceItems: NotificationItem[]; sourceScan: NotificationScanStatus }) {
  const [pendingSource, setPendingSource] = useState({ active: false, sourceItems, sourceScan });
  const pending = pendingSource.active && pendingSource.sourceItems === sourceItems && pendingSource.sourceScan === sourceScan;
  const [recovered, setRecovered] = useState<(RecoveredNotifications & { sourceItems: NotificationItem[]; sourceScan: NotificationScanStatus }) | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current?.abort();
    active.current = null;
    return () => { active.current?.abort(); active.current = null; };
  }, [sourceItems, sourceScan]);
  async function retry() {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setPendingSource({ active: true, sourceItems, sourceScan });
    try {
      const response = await fetch("/api/notifications", { cache: "no-store", signal: request.signal });
      if (!response.ok) return;
      const model = parseNotificationRecovery(await response.json());
      if (model && active.current === request && !request.signal.aborted) setRecovered({ ...model, sourceItems, sourceScan });
    } catch { /* Keep the same truthful failure and focused retry control. */ }
    finally {
      if (active.current === request) { active.current = null; setPendingSource({ active: false, sourceItems, sourceScan }); }
    }
  }
  if (recovered?.sourceItems === sourceItems && recovered.sourceScan === sourceScan) {
    return <AvailableNotifications initialItems={recovered.items} scanStatus={recovered.scanStatus} />;
  }
  return <div className="mt-4 space-y-3">
    <p role="alert">Notiser kunde inte hämtas. Försök igen.</p>
    <span className="inline-flex items-center gap-1">
      <Button type="button" aria-disabled={pending} onClick={() => void retry()}>Försök hämta notiser igen</Button>
      <PendingHint pending={pending} label="Hämtar notiser…" />
    </span>
  </div>;
}

/** Remount after unavailability so fresh server props initialize a fresh list. */
function AvailableNotifications({ initialItems, scanStatus }: { initialItems: NotificationItem[]; scanStatus: NotificationScanStatus }) {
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
    <>
          {statusCopy && <p role="status">{statusCopy}</p>}
          <NotificationFilterBar filters={filters} onChange={setFilters} total={items.length} visible={rows.length} />
          {error && <p role="alert">{error}</p>}
          {rows.length > 0 && <ul className="mt-4 space-y-3">
            {rows.map((item) => <li key={item.id} aria-label={item.readAt ? "läst" : "oläst"} className="rounded border p-3"><Link href={item.route} onClick={async (event) => { event.preventDefault(); if (await mark(item.id)) router.push(item.route); }}>{item.title}</Link><p>{item.body}</p>{!item.readAt && <button type="button" onClick={() => void mark(item.id)}>Markera som läst</button>}</li>)}
          </ul>}
    </>
  );
}
