"use client";

import { useLinkStatus } from "next/link";
import styles from "./NavigationPendingHint.module.css";

/**
 * Fixed-space, nonblocking affordance for a read or navigation. Keep this live
 * region outside any aria-busy ancestor; consumers must keep the original
 * control active if the pending intent can be superseded.
 */
export function PendingHint({ pending, label }: { readonly pending: boolean; readonly label: string }) {
  return (
    <span data-testid="navigation-pending-hint" data-pending={pending ? "true" : "false"}>
      <span className={`${styles.slot} ${pending ? styles.pending : ""}`} aria-hidden="true">
        <span className={`size-3 rounded-full border-2 border-ink border-t-signal ${pending ? "motion-safe:animate-spin" : ""}`} />
      </span>
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {pending ? label : ""}
      </span>
    </span>
  );
}

/** Use only inside a Next Link. Route selection and cancellation stay with Next. */
export function NavigationPendingHint({ label }: { readonly label: string }) {
  const { pending } = useLinkStatus();
  return <PendingHint pending={pending} label={label} />;
}
