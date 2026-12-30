"use client";
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { PendingHint } from "@/components/ui/NavigationPendingHint";

/** Retry only the mounted failed route; receives no record identity or capability. */
export function QuoteReadRetry() {
  const router = useRouter();
  const [pending, startRead] = useTransition();
  const inFlight = useRef(false);
  useEffect(() => { if (!pending) inFlight.current = false; }, [pending]);
  function retry() {
    if (pending || inFlight.current) return;
    inFlight.current = true;
    startRead(() => router.refresh());
  }
  return <div className="mt-3 inline-flex items-center gap-1">
    <Button type="button" size="lg" aria-disabled={pending} onClick={retry}>Försök läsa offerten igen</Button>
    <PendingHint pending={pending} label="Läser offerten igen…" />
  </div>;
}
