"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/Button";

const directoryHref = "/admin/users";

export function UserReadRetry({ error }: { error: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);

  useEffect(() => {
    if (!pending) inFlight.current = false;
  }, [pending]);

  function retry() {
    // Keep the button focused while blocking a second activation before the next render.
    if (!error || pending || inFlight.current) return;
    inFlight.current = true;
    startTransition(() => router.refresh());
  }

  return (
    <section className="grid min-w-0 gap-4 p-4 text-text-primary md:p-6">
      {pending
        ? <p role="status">Läser in användaren igen…</p>
        : <p role="alert">{error ?? "Användaren hittades inte."}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {error && (
          <Button
            type="button"
            variant="primary"
            size="lg"
            aria-disabled={pending}
            aria-busy={pending}
            className="aria-disabled:cursor-wait aria-disabled:opacity-60"
            onClick={retry}
          >
            Försök igen
          </Button>
        )}
        <Link
          href={directoryHref}
          onNavigate={(event) => {
            if (!pending && !inFlight.current) return;
            // Do not queue leaving this failed view behind its in-flight router refresh.
            event.preventDefault();
            window.location.assign(directoryHref);
          }}
          className="inline-flex min-h-control-lg items-center rounded-control text-body underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Tillbaka till användare
        </Link>
      </div>
    </section>
  );
}
