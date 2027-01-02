"use client";
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { PendingHint } from "@/components/ui/NavigationPendingHint";

/** Refreshes server reads only; never retries sending an email. */
export function EmailOutboxReadRetry() {
  const router = useRouter();
  const [pending, startRead] = useTransition();
  const inFlight = useRef(false);
  useEffect(() => { if (!pending) inFlight.current = false; }, [pending]);
  function retry() {
    if (pending || inFlight.current) return;
    inFlight.current = true;
    startRead(() => router.refresh());
  }
  return <section aria-label="E-postutkö" className="mt-8 min-w-0 space-y-3">
    <h2 className="text-section font-medium">E-postutkö</h2>
    <p role="alert">E-postkön kunde inte läsas in. Försök hämta uppgifterna igen.</p>
    <span className="inline-flex items-center gap-1">
      <Button type="button" size="lg" aria-disabled={pending} onClick={retry}>Hämta e-postkön igen</Button>
      <PendingHint pending={pending} label="Hämtar e-postkön…" />
    </span>
  </section>;
}
