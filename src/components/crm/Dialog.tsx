"use client";

/**
 * Accessible modal Dialog (Story 3.2, Task 3.1) — the shared CRM create/edit shell.
 *
 * Mirrors the EXISTING `AppShell` drawer focus pattern rather than inventing a new one:
 *   - `role="dialog"` + `aria-modal="true"` + an `aria-label`/`aria-labelledby`;
 *   - moves focus INTO the dialog on open (the first focusable, or an explicit
 *     `initialFocusRef`);
 *   - traps Tab within the panel (wraps first/last; pulls focus back if it drifts out);
 *   - closes on Escape, overlay click, and the close button;
 *   - RETURNS focus to the invoking control on close (the element focused at open time).
 *
 * Presentation only — it is NOT a security boundary. The actual mutation authority is
 * the 3.1 envelope command behind the form's server action.
 */
import { useCallback, useEffect, useLayoutEffect, useId, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]):not([aria-disabled="true"])';

export function Dialog({
  open,
  onClose,
  title,
  children,
  initialFocusRef,
  busy = false,
  variant = "dialog",
  subtitle,
  contextHeading,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children: React.ReactNode;
  /** Optional control to focus on open (defaults to the first focusable element). */
  readonly initialFocusRef?: React.RefObject<HTMLElement | null>;
  /**
   * When true a mutation is IN FLIGHT: ALL dismiss paths (Escape, backdrop click, the header X) are
   * gated off and the close controls render `disabled`, so a mid-flight dismissal can't discard the
   * entered fields / reset local state while the server action is still running. The caller's own
   * cancel button must be disabled independently (this only owns the Dialog's chrome close paths).
   */
  readonly busy?: boolean;
  readonly variant?: "dialog" | "sheet" | "compact";
  readonly subtitle?: string;
  readonly contextHeading?: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  // The element that had focus when the dialog opened — focus returns here on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const focusInitialized = useRef(false);
  const titleId = useId();

  // Capture the invoking control and move focus INTO the dialog on open; lock body
  // scroll while modal; restore both on close (return focus to the invoker — AC3).
  //
  // Default focus target precedence (AC3 "focus moves INTO the dialog"):
  //   1. an explicit `initialFocusRef` (caller-chosen control);
  //   2. the FIRST focusable in the dialog CONTENT (the form's first field) — the
  //      close button (chrome) is deliberately EXCLUDED from this default so opening
  //      lands on the first field, not the header X (which would be a surprising,
  //      test-observable focus position and worse UX);
  //   3. the close button, only when the content has no focusable at all.
  // This effect is the SINGLE focus owner on open — the dialog bodies do not also
  // focus a field (that would race this parent effect, which runs AFTER child effects).
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    focusInitialized.current = true;
    const target =
      initialFocusRef?.current ??
      contentRef.current?.querySelector<HTMLElement>(FOCUSABLE) ??
      closeButtonRef.current;
    target?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      focusInitialized.current = false;
      document.body.style.overflow = previousOverflow;
      // Return focus to the control that opened the dialog (predictable focus, AC3).
      returnFocusRef.current?.focus();
    };
  }, [open, initialFocusRef]);

  // Disabling/removing a focused form control must not release focus to the page.
  useLayoutEffect(() => {
    if (!open || !focusInitialized.current || !panelRef.current) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && panelRef.current.contains(active) && !active.matches(":disabled")) return;
    const fallback = closeButtonRef.current && !closeButtonRef.current.matches(":disabled") ? closeButtonRef.current : panelRef.current;
    (contentRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? fallback).focus();
  });

  // Close the dialog ONLY when not busy — the single guard shared by every chrome dismiss path
  // (Escape, backdrop, header X). A mid-flight dismissal would reset the caller's local state while
  // the server action is still running (iteration-2 review patch).
  const guardedClose = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  // Escape closes (unless busy); Tab is trapped within the panel (same shape as AppShell drawer).
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        guardedClose();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(
        FOCUSABLE,
      );
      if (focusables.length === 0) {event.preventDefault(); panel.focus(); return;}
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (![...focusables].includes(document.activeElement as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [guardedClose],
  );

  if (!open) return null;
  const compact = variant === "compact";

  return (
    <div className={compact ? "fixed inset-0 z-50 flex items-center justify-center p-6" : variant === "sheet" ? "fixed inset-0 z-50 flex justify-end" : "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center"}>
      <button
        type="button"
        aria-label="Stäng dialogruta"
        tabIndex={-1}
        onClick={guardedClose}
        disabled={busy}
        className={compact ? "fixed inset-0 bg-scrim" : "fixed inset-0 bg-black/40"}
      />
      <div
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className={compact ? "relative z-10 flex max-h-[calc(100dvh-48px)] w-full min-w-0 max-w-[420px] flex-col overflow-y-auto rounded-sheet bg-card font-sans text-ds-13 text-ink shadow-sheet [overflow-wrap:anywhere]" : variant === "sheet" ? "relative z-10 flex h-dvh w-full flex-col bg-white shadow-xl sm:max-w-xl" : "relative z-10 w-full max-w-lg rounded-lg bg-white shadow-xl"}
      >
        <div className={compact ? "flex shrink-0 items-start justify-between gap-2 px-6 pt-[22px] pb-[18px]" : "flex items-center justify-between border-b border-zinc-200 px-5 py-4"}>
          {compact ? (
            <div className="grid min-w-0 gap-[3px]">
              <h2 className="text-ds-17 leading-snug font-medium tracking-[-0.018em]">
                {contextHeading ?? <span id={titleId}>{title}</span>}
              </h2>
              {contextHeading && <p className="text-ds-13 text-n-600 tabular-nums">
                <span id={titleId}>{title}</span>{subtitle && <> · {subtitle}</>}
              </p>}
            </div>
          ) : <h2 id={titleId} className="text-lg font-semibold text-zinc-900">{title}</h2>}
          <button
            ref={closeButtonRef}
            type="button"
            onClick={guardedClose}
            disabled={busy}
            aria-label="Stäng"
            className={compact
              ? "-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-[999px] text-n-600 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60 sm:pointer-fine:size-[34px]"
              : "flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60"}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-5"
            >
              <path d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div ref={contentRef} className={compact ? "flex min-h-0 flex-col overflow-y-auto overscroll-contain px-6 pb-[22px] pt-1 -mt-1" : variant === "sheet" ? "min-h-0 flex-1 overflow-y-auto px-5 py-4" : "px-5 py-4"}>
          {children}
        </div>
      </div>
    </div>
  );
}
