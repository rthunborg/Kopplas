"use client";

/**
 * Job allowed-edit dialog (Story 7.3, Task 3.2 / AC4) — the minimal edit affordance exposing ONLY
 * the four Phase-A-safe fields: `title`, `status` (the CLOSED `created|in_progress|done|cancelled`
 * set — a select), `planned_start_date`, `planned_end_date`. NO edit control for any immutable
 * source/commitment field (UX-DR26). Wires to `updateJobAction` (the ONLY job write path).
 *
 * ── A11Y (AC2/AC4, epic-6 pattern) ─────────────────────────────────────────────────────────────
 * A native modal-ish dialog: opening moves focus INTO the dialog (the title input), closing removes
 * the dialog and RESTORES focus to the trigger button (predictable focus). Escape/Cancel closes.
 * Status is conveyed as TEXT (the select option labels), never color alone (WCAG 1.4.1). The status
 * select offers ONLY the closed Phase-A order lifecycle (created|in_progress|done|cancelled) — NO
 * field-worker states are present by construction.
 */
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { updateJobAction } from "@/features/jobs/actions";
import {
  JOB_ACTION_INITIAL,
  isRetryableJobError,
} from "@/features/jobs/action-state";
import {
  JOB_STATUSES,
  JOB_STATUS_LABELS,
  type JobStatus,
} from "@/features/jobs/types";

const fieldClassName =
  "min-h-control-lg w-full min-w-0 max-w-full rounded-control border border-border-default bg-sunken px-3 py-1.5 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:min-h-control-md";

export interface JobEditDialogProps {
  readonly jobId: string;
  readonly title: string | null;
  readonly status: JobStatus;
  readonly plannedStartDate: string | null;
  readonly plannedEndDate: string | null;
}

export function JobEditDialog({
  jobId,
  title,
  status,
  plannedStartDate,
  plannedEndDate,
}: JobEditDialogProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    updateJobAction,
    JOB_ACTION_INITIAL,
  );
  const session = useRef(0);
  const submitted = useRef<{ session: number; prior: typeof state } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const firstFieldRef = useRef<HTMLInputElement | null>(null);

  // Move focus INTO the dialog on open (the title field) — predictable focus (epic-6 pattern).
  useEffect(() => {
    if (open) firstFieldRef.current?.focus();
  }, [open]);

  // On a successful save, close the dialog (the server-revalidated detail re-renders the new values).
  useEffect(() => {
    const attempt = submitted.current;
    if (!attempt || attempt.prior === state) return;
    submitted.current = null;
    if (state.status === "success" && open && attempt.session === session.current) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function close(): void {
    submitted.current = null;
    setOpen(false);
    // Restore focus to the trigger (predictable focus on close).
    triggerRef.current?.focus();
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Button
        ref={triggerRef}
        type="button"
        data-testid="job-edit-open"
        onClick={() => { if (!open) session.current++; setOpen(true); }}
        className="max-lg:min-h-control-lg"
      >
        Redigera jobb
      </Button>

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="job-edit-heading"
          data-testid="job-edit-dialog"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
          className="@container flex min-w-0 flex-col gap-3 rounded-control border border-border-default bg-card p-4 shadow-sm"
        >
          <h3 id="job-edit-heading" className="text-sm font-semibold text-text-primary">
            Redigera jobb
          </h3>

          {state.status === "error" && state.formError && (
            <p
              role="alert"
              data-testid="job-edit-error"
              className="rounded-control border border-border-default bg-risk-surface px-3 py-2 text-sm text-risk-text"
            >
              {state.formError}
              {isRetryableJobError(state) ? " Försök igen." : ""}
            </p>
          )}

          <form action={formAction} onSubmitCapture={() => { submitted.current = { session: session.current, prior: state }; }} className="flex min-w-0 flex-col gap-3">
            <input type="hidden" name="id" value={jobId} />

            <label className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="text-text-secondary">Titel</span>
              <input
                ref={firstFieldRef}
                type="text"
                name="title"
                data-testid="job-edit-title"
                defaultValue={state.values.title ?? title ?? ""}
                className={fieldClassName}
              />
            </label>

            <label className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="text-text-secondary">Status</span>
              <select
                // React resets uncontrolled selects after a form action. Rebind the returned status on failure.
                key={state.values.status ?? status}
                name="status"
                data-testid="job-edit-status"
                defaultValue={state.values.status ?? status}
                className={fieldClassName}
              >
                {JOB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {JOB_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid min-w-0 grid-cols-1 gap-3 @min-[26rem]:grid-cols-2">
              <label className="flex min-w-0 flex-col gap-1 text-sm">
                <span className="text-text-secondary">Planerat startdatum</span>
                <input
                  type="date"
                  name="planned_start_date"
                  data-testid="job-edit-planned-start"
                  defaultValue={state.values.planned_start_date ?? plannedStartDate ?? ""}
                  className={fieldClassName}
                />
              </label>

              <label className="flex min-w-0 flex-col gap-1 text-sm">
                <span className="text-text-secondary">Planerat slutdatum</span>
                <input
                  type="date"
                  name="planned_end_date"
                  data-testid="job-edit-planned-end"
                  defaultValue={state.values.planned_end_date ?? plannedEndDate ?? ""}
                  className={fieldClassName}
                />
              </label>

            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                type="submit"
                disabled={pending}
                data-testid="job-edit-save"
                variant="primary"
                className="max-lg:min-h-control-lg"
              >
                {pending ? "Sparar…" : "Spara"}
              </Button>
              <Button
                type="button"
                data-testid="job-edit-cancel"
                onClick={close}
                className="max-lg:min-h-control-lg"
              >
                Avbryt
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
