"use client";

import { notificationReadRecovery } from "./notification-read-recovery";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NotificationItem } from "@/server/notifications/read-model";
import { formatUnreadNotificationCount, sortLatestNotificationItems } from "./notification-presentation";

export function usePersonalNotifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const acknowledgementInFlight = useRef(false);
  const reload = useCallback(async (): Promise<boolean | null> => {
    const token = notificationReadRecovery.beginRead("bell");
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load notifications");
      const model = await response.json();
      if (model.unavailable || !Array.isArray(model.items)) throw new Error("Notifications unavailable");
      if (!notificationReadRecovery.isCurrent(token)) return null;
      setItems(model.items);
      setError(null);
      return true;
    } catch {
      if (!notificationReadRecovery.isCurrent(token)) return null;
      setError("Notiser kunde inte hämtas. Försök igen.");
      return false;
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => { void reload(); });
  }, [reload]);

  useEffect(() => notificationReadRecovery.subscribe((next) => { setItems(next); setError(null); }), []);

  const markAll = async () => {
    if (acknowledgementInFlight.current) return;
    acknowledgementInFlight.current = true;
    const finishAcknowledgement = notificationReadRecovery.beginAcknowledgement();
    setError(null);
    const previousItems = items;
    setItems((current) => current.map((item) => (item.readAt ? item : { ...item, readAt: new Date().toISOString() })));
    try {
      const response = await fetch("/api/notifications/read-all", { method: "POST" });
      if (!response.ok) throw new Error("Could not acknowledge notifications");
    } catch {
      if (await reload() === false) setItems(previousItems);
      setError("Kunde inte markera notiser som lästa. Försök igen.");
    } finally {
      acknowledgementInFlight.current = false;
      finishAcknowledgement();
    }
  };
  const markRead = async (id: string): Promise<boolean> => {
    if (acknowledgementInFlight.current) return false;
    acknowledgementInFlight.current = true;
    const finishAcknowledgement = notificationReadRecovery.beginAcknowledgement();
    setError(null);
    const previousItems = items;
    setItems((current) => current.map((item) => (item.id === id && !item.readAt ? { ...item, readAt: new Date().toISOString() } : item)));
    try {
      const response = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      if (!response.ok) throw new Error("Could not acknowledge notification");
      return true;
    } catch {
      if (await reload() === false) setItems(previousItems);
      setError("Kunde inte markera notisen som läst. Försök igen.");
      return false;
    } finally {
      acknowledgementInFlight.current = false;
      finishAcknowledgement();
    }
  };

  return { items, error, markAll, markRead };
}

export function NotificationBell({
  model, open, onOpenChange,
}: {
  model: ReturnType<typeof usePersonalNotifications>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { items, error, markAll, markRead } = model;
  const bellRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const unread = items.filter((item) => !item.readAt).length;
  const count = formatUnreadNotificationCount(items);
  const accessibleName = unread === 0 ? "Notiser" : `Notiser, ${count} olästa notiser`;

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onOpenChange(false);
      bellRef.current?.focus();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onOpenChange]);

  return (
    <div className="relative">
      <button
        ref={bellRef}
        type="button"
        aria-label={accessibleName}
        title={accessibleName}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="relative grid size-11 place-items-center rounded-lg text-text-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-5">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21a2.5 2.5 0 0 0 4 0" />
        </svg>
        {unread > 0 && <span aria-hidden="true" className="absolute right-0 top-0 min-w-4 rounded-full bg-signal px-1 text-[10px] font-medium leading-4 text-ink">{count}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notiser" className="fixed inset-x-4 top-16 z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-border-default bg-page p-3 shadow-sheet md:absolute md:inset-auto md:bottom-full md:left-0 md:mb-2 md:max-h-[60dvh] md:w-80 [&_a]:flex [&_a]:min-h-11 [&_a]:items-center [&_a]:rounded-control [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-ink">
          <div className="mb-2 flex items-center justify-between gap-2">
            <strong>Notiser</strong>
            <button type="button" onClick={() => void markAll()} disabled={unread === 0} className="min-h-11 text-sm underline disabled:no-underline">Markera alla som lästa</button>
          </div>
          {error && <p role="alert">{error}</p>}
          <ul className="space-y-2">
            {sortLatestNotificationItems(items).slice(0, 10).map((item) => (
              <li key={item.id} aria-label={item.readAt ? "läst" : "oläst"} className={item.readAt ? "text-text-secondary" : "font-medium"}>
                <Link href={item.route} onClick={async (event) => {
                  event.preventDefault();
                  if (await markRead(item.id)) {
                    onOpenChange(false);
                    router.push(item.route);
                  }
                }}>{item.title}</Link>
                <p className="text-sm">{item.body}</p>
              </li>
            ))}
            {!error && (items.length === 0 || unread === 0) && <li>Inga olästa notiser</li>}
          </ul>
          <Link href="/notifications" onClick={() => onOpenChange(false)} className="mt-3 text-sm underline">Visa alla</Link>
        </div>
      )}
    </div>
  );
}
