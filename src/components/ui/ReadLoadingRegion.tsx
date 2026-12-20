import styles from "./ReadLoadingRegion.module.css";

/** Mount only as a read fallback. The host owns the result and error states. */
export function ReadLoadingRegion({ label }: { label: string }) {
  return (
    <div className="isolate grid min-h-ds-15 min-w-0 overflow-hidden rounded-card bg-card">
      <div
        role="region"
        aria-label={label}
        aria-busy="true"
        className="col-start-1 row-start-1 grid content-center gap-ds-6 p-ds-8"
      >
        <div aria-hidden="true" className="h-ds-6 w-1/3 rounded-control bg-active" />
        <div aria-hidden="true" className="h-ds-6 rounded-control bg-sunken" />
        <div aria-hidden="true" className="h-ds-6 w-3/4 rounded-control bg-sunken" />
      </div>
      {/* Keep the live status outside the busy subtree so it can be announced. */}
      <div
        role="status"
        className={`${styles.delayed} col-start-1 row-start-1 grid place-items-center bg-scrim p-ds-6`}
      >
        <div className="flex flex-col items-center gap-ds-5 rounded-sheet bg-card p-ds-6 text-center text-section font-semibold text-text-primary shadow-popover">
          <span
            aria-hidden="true"
            className="size-ds-10 rounded-full border-4 border-ink border-t-signal motion-safe:animate-spin"
          />
          {label}
        </div>
      </div>
    </div>
  );
}
