"use client";

/**
 * Section editor (Story 5.2, Task 4.2/4.3 / AC2) — one section: rename, reorder (move
 * up/down via the atomic reorder command), add rows, edit/delete rows, and the destructive
 * archive-with-confirmation when the section still has rows.
 *
 * DESTRUCTIVE CONFIRM (AC2/Task 4.3): archiving a section that still has rows (rows would be
 * removed) requires an explicit confirmation step before the archive command fires; a single
 * row may be deleted directly. Ordering is SERVER-owned: move-up/down computes the new
 * ordered-id array (pure `ordering.ts`) and sends it to `reorderRows` (R-503) — never a
 * client loop of single UPDATEs.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useEditorOperation } from "./CalculationList";
import { projectEditorFacts, SECTION_FACTS, ROW_FACTS } from "@/features/calculations/editor-operation";
import { FormErrorSummary, SelectField, TextField } from "@/components/crm/FormField";
import { RowEditor } from "./RowEditor";
import {
  archiveRowAction,
  archiveSectionAction,
  reorderRowsAction,
  updateSectionAction,
} from "@/features/calculations/actions";
import {
  CALC_ACTION_INITIAL,
  isRetryableCalcError,
} from "@/features/calculations/action-state";
import { moveDown, moveUp, toOrderedIds } from "@/features/calculations/ordering";
import { computeSectionTotal } from "@/features/calculations/totals";
import { oreToKronorString } from "@/features/calculations/money-input";
import type {
  CalculationRowRow,
  CalculationSectionRow,
} from "@/features/calculations/read";
import type { RowSourceLists } from "@/features/calculations/source-options";
import type { VatDisplayPosture } from "@/lib/money";

const DISPLAY_MODE_OPTIONS = [
  { value: "detailed", label: "Detaljerad" },
  { value: "summary", label: "Sammanfattad" },
  { value: "text_only", label: "Endast text" },
] as const;

export function SectionEditor({
  reorderControls,
  headerFacts,
  section,
  calculationId,
  sources,
  posture,
  policyEffectiveDate,
  canAddRow,
}: {
  readonly reorderControls: ReactNode;
  readonly headerFacts: Record<string, unknown>;
  readonly section: CalculationSectionRow;
  readonly calculationId: string;
  /** The ACTIVE pricing-source lists for the row-editor selection affordance (Story 5.3). */
  readonly sources: RowSourceLists;
  /** The resolved VAT display posture (Story 5.4 — drives the posture-aware line-total label). */
  readonly posture: VatDisplayPosture;
  /** Swedish quote-capture date used to resolve the applicable live VAT policy. */
  readonly policyEffectiveDate: string;
  /** Whole-calculation row cap; the server and DB independently enforce the same invariant. */
  readonly canAddRow: boolean;
}) {
  const renameOperation = useEditorOperation(updateSectionAction, CALC_ACTION_INITIAL, `${calculationId}/section/${section.id}`, () => ({ version: 1, form: "section", header: headerFacts, section: projectEditorFacts(section, SECTION_FACTS) }));
  const [renameState, renameAction, renamePending] = [renameOperation.state, renameOperation.action, renameOperation.pending];
  const archiveOperation = useEditorOperation(archiveSectionAction, CALC_ACTION_INITIAL, `${calculationId}/section/${section.id}/archive`, () => ({ version: 1, form: "archive_section", header: headerFacts, section: projectEditorFacts(section, SECTION_FACTS), rows: section.rows.map(r => projectEditorFacts(r, ROW_FACTS)) }));
  const [archiveState, archiveAction] = [archiveOperation.state, archiveOperation.action];
  const reorderOperation = useEditorOperation(reorderRowsAction, CALC_ACTION_INITIAL, `${calculationId}/section/${section.id}/order`, () => ({ version: 1, form: "reorder_rows", header: headerFacts, siblings: section.rows.map(r => ({ id: r.id, sort_order: r.sort_order })) }));
  const [reorderState, reorderAction] = [reorderOperation.state, reorderOperation.action];
  const rowArchiveOperation = useEditorOperation(archiveRowAction, CALC_ACTION_INITIAL, `${calculationId}/section/${section.id}/row-archive`, form => ({ version: 1, form: "archive_row", header: headerFacts, section: projectEditorFacts(section, SECTION_FACTS), row: projectEditorFacts(section.rows.find(r => r.id === form.get("id"))!, ROW_FACTS) }));
  const [rowArchiveState, rowArchiveAction] = [rowArchiveOperation.state, rowArchiveOperation.action];
  const [confirmArchive, setConfirmArchive] = useState(false);
  const archiveConsequenceId = useId();
  const archiveDialog = useRef<HTMLDialogElement>(null);
  const archiveTrigger = useRef<HTMLButtonElement>(null);
  const archiveCancel = useRef<HTMLButtonElement>(null);
  const archiveConfirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!confirmArchive) return;
    const dialog = archiveDialog.current;
    const trigger = archiveTrigger.current;
    dialog?.showModal();
    archiveCancel.current?.focus();
    return () => { dialog?.close(); trigger?.focus(); };
  }, [confirmArchive]);
  const [showAddRow, setShowAddRow] = useState(false);

  const hasRows = section.rows.length > 0;

  const renameMine = renameState.form === "section";
  const rv = (field: string, fallback: string): string =>
    (renameMine && renameState.values[field]) || fallback;
  const rerr = (field: string): string | undefined =>
    renameMine ? renameState.fieldErrors[field] : undefined;

  const lifecycleError =
    (archiveState.status === "error" && archiveState.formError) ||
    (reorderState.status === "error" && reorderState.formError) ||
    (rowArchiveState.status === "error" && rowArchiveState.formError) ||
    null;
  const lifecycleRetryable =
    isRetryableCalcError(archiveState) ||
    isRetryableCalcError(reorderState) ||
    isRetryableCalcError(rowArchiveState);

  const sectionTotal = computeSectionTotal(
    section.rows.map((r) => ({
      row_type: r.row_type,
      quantity: r.quantity,
      unit_sell_ore: r.unit_sell_ore,
      vat_rate_bp: r.vat_rate_bp,
      vat_type: r.vat_type,
      included_in_invoice_total: r.included_in_invoice_total,
      deduction_classification: r.deduction_classification,
      is_hidden: r.is_hidden,
      is_optional: r.is_optional,
      is_selected: r.is_selected,
    })),
    policyEffectiveDate,
  );

  const orderedIds = toOrderedIds(section.rows as CalculationRowRow[]);

  return (
    <section
      data-testid="section-editor"
      aria-label={section.title ?? "Namnlös sektion"}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-border-subtle bg-card p-4"
    >
      <header className="-mx-4 -mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-default px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 data-testid="section-title" className="min-w-0 text-section font-medium text-text-primary">
            {section.title ?? "Namnlös sektion"}
          </h2>
          <span className="text-caption uppercase tracking-wide text-text-tertiary">
            {section.rows.length} {section.rows.length === 1 ? "rad" : "rader"}
          </span>
        </div>
        {sectionTotal.ok && (
          <p className="text-table tabular-nums text-text-secondary">
            Sektionssumma:{" "}
            <span data-testid="section-total" className="font-medium text-text-primary">
              {oreToKronorString(sectionTotal.value.grossOre)} kr
            </span>
          </p>
        )}
        {reorderControls}
      </header>

      {lifecycleError && (
        <p
          role="alert"
          data-testid="section-lifecycle-error"
          className="rounded-control border border-risk-text bg-risk-surface px-3 py-2 text-label text-risk-text"
        >
          {lifecycleError}
          {lifecycleRetryable ? " Försök igen." : ""}
        </p>
      )}

      {/* Rename / display-mode form. */}
      {archiveOperation.recovery}{rowArchiveOperation.recovery}
      <form {...renameOperation.formProps} action={renameAction} className="flex flex-col gap-3" noValidate>{renameOperation.recovery}
        <input type="hidden" name="id" value={section.id} />
        <input type="hidden" name="calculation_id" value={calculationId} />
        <FormErrorSummary message={renameMine ? renameState.formError : null} fieldErrors={renameMine ? renameState.fieldErrors : undefined} />
        {renameMine && renameState.status === "success" && (
          <p role="status" className="text-label text-ok-text">
            Sektionen har sparats.
          </p>
        )}
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end [&>div]:min-w-0">
          <TextField
            name="title"
            label="Sektionstitel"
            defaultValue={rv("title", section.title ?? "")}
            error={rerr("title")}
          />
          <SelectField
            name="display_mode"
            label="Visningsläge"
            defaultValue={rv("display_mode", section.display_mode)}
            error={rerr("display_mode")}
            options={[...DISPLAY_MODE_OPTIONS]}
          />
          <button
            type="submit"
            disabled={renamePending}
            className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-3 py-2 text-body text-text-secondary hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:bg-inset disabled:text-text-disabled"
          >
            Spara sektion
          </button>
        </div>
      </form>

      {/* Rows. */}
      <div className="flex flex-col gap-3">
        <h3 className="sr-only">Rader</h3>
        {!hasRows ? (
          <p className="text-label text-text-secondary">Inga rader ännu i den här sektionen.</p>
        ) : (
          <ul className="-mx-4 divide-y divide-border-default border-y border-border-default">
            {section.rows.map((row, index) => (
              <li key={row.id} className="grid min-w-0 grid-cols-1 items-start gap-3 px-4 py-3 xl:grid-cols-[fit-content(28%)_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-wrap items-center gap-2 [&>form]:min-w-0 xl:grid xl:grid-cols-2 xl:gap-1 xl:[&_button[type=submit]]:min-h-control-md xl:[&_button[type=submit]]:min-w-control-md">
                  <span className="mr-auto text-micro uppercase tabular-nums text-text-tertiary xl:col-span-2">
                    Rad {index + 1}
                  </span>
                  <form {...reorderOperation.formProps} action={reorderAction}>{reorderOperation.recovery}
                    <input type="hidden" name="section_id" value={section.id} />
                    <input type="hidden" name="calculation_id" value={calculationId} />
                    <input
                      type="hidden"
                      name="ordered_row_ids"
                      value={moveUp(orderedIds, index).join(",")}
                    />
                    <button
                      type="submit"
                      aria-label="Flytta upp"
                      data-testid="row-move-up"
                      disabled={index === 0}
                      className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-2 py-1 text-caption text-text-secondary hover:bg-sunken disabled:bg-inset disabled:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                    >
                      ↑
                    </button>
                  </form>
                  <form {...reorderOperation.formProps} action={reorderAction}>{reorderOperation.recovery}
                    <input type="hidden" name="section_id" value={section.id} />
                    <input type="hidden" name="calculation_id" value={calculationId} />
                    <input
                      type="hidden"
                      name="ordered_row_ids"
                      value={moveDown(orderedIds, index).join(",")}
                    />
                    <button
                      type="submit"
                      aria-label="Flytta ned"
                      data-testid="row-move-down"
                      disabled={index === section.rows.length - 1}
                      className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-2 py-1 text-caption text-text-secondary hover:bg-sunken disabled:bg-inset disabled:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                    >
                      ↓
                    </button>
                  </form>
                </div>
                <RowEditor
                  headerFacts={headerFacts}
                  sectionFacts={projectEditorFacts(section, SECTION_FACTS)}
                  sectionId={section.id}
                  calculationId={calculationId}
                  row={row}
                  sources={sources}
                  posture={posture}
                  policyEffectiveDate={policyEffectiveDate}
                  onArchive={(r) => {
                    const fd = new FormData();
                    fd.set("id", r.id);
                    fd.set("calculation_id", calculationId);
                    rowArchiveAction(fd);
                  }}
                />
              </li>
            ))}
          </ul>
        )}

        {showAddRow && canAddRow ? (
          <RowEditor
                  headerFacts={headerFacts}
                  sectionFacts={projectEditorFacts(section, SECTION_FACTS)}
            sectionId={section.id}
            calculationId={calculationId}
            sources={sources}
            posture={posture}
            policyEffectiveDate={policyEffectiveDate}
          />
        ) : (
          <button
            type="button"
            data-testid="add-row"
            disabled={!canAddRow}
            onClick={() => setShowAddRow(true)}
            className="inline-flex min-h-control-lg min-w-control-lg items-center gap-2 self-start rounded-control px-3 py-2 text-label font-medium text-text-secondary hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:bg-inset disabled:text-text-disabled"
          >
            <span aria-hidden="true">＋</span> Lägg till rad
          </button>
        )}
      </div>

      {/* Destructive archive — CONFIRMATION required when rows would be removed. */}
      <div className="flex items-center justify-end gap-2 border-t border-border-default pt-3">
          <button
            ref={archiveTrigger}
            type="button"
            data-testid="archive-section"
            onClick={() => {
              if (hasRows) {
                setConfirmArchive(true);
              } else {
                const fd = new FormData();
                fd.set("id", section.id);
                fd.set("calculation_id", calculationId);
                archiveAction(fd);
              }
            }}
            className="min-h-control-lg min-w-control-lg rounded-control border border-risk-text px-3 py-2 text-body text-risk-text hover:bg-risk-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            Ta bort sektion
          </button>
        {confirmArchive && (
          <dialog
            ref={archiveDialog}
            onCancel={event => { event.preventDefault(); setConfirmArchive(false); }}
            onKeyDown={event => {
              if (event.key !== "Tab") return;
              const endpoint = event.shiftKey ? archiveCancel.current : archiveConfirm.current;
              const destination = event.shiftKey ? archiveConfirm.current : archiveCancel.current;
              if (endpoint && destination && document.activeElement === endpoint) {
                event.preventDefault();
                destination.focus();
              }
            }}
            data-testid="archive-section-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-label="Bekräfta borttagning"
            aria-describedby={archiveConsequenceId}
            className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-sheet border border-border-default bg-card p-6 text-text-primary shadow-sheet backdrop:bg-scrim"
          >
            <p id={archiveConsequenceId} className="text-label text-risk-text">
              Sektionen ”{section.title ?? "Namnlös sektion"}” innehåller {section.rows.length} rad
              {section.rows.length === 1 ? "" : "er"} som tas bort. Vill du fortsätta?
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                ref={archiveCancel}
                data-testid="archive-section-cancel"
                onClick={() => setConfirmArchive(false)}
                className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-3 py-1.5 text-body text-text-secondary hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                Avbryt
              </button>
              <button
                type="button"
                ref={archiveConfirm}
                data-testid="archive-section-confirm-button"
                onClick={() => {
                  const fd = new FormData();
                  fd.set("id", section.id);
                  fd.set("calculation_id", calculationId);
                  archiveAction(fd);
                  setConfirmArchive(false);
                }}
                className="min-h-control-lg min-w-control-lg rounded-control bg-ink px-3 py-1.5 text-body font-medium text-white hover:bg-n-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                Ta bort
              </button>
            </div>
          </dialog>
        )}
      </div>
    </section>
  );
}
