"use client";

/**
 * Section editor (Story 5.2, Task 4.2/4.3 / AC2) — one section: rename, reorder via
 * the atomic reorder command, add rows, edit/delete rows, and the destructive
 * archive-with-confirmation when the section still has rows.
 *
 * DESTRUCTIVE CONFIRM (AC2/Task 4.3): archiving a section that still has rows (rows would be
 * removed) requires an explicit confirmation step before the archive command fires; a single
 * row may be deleted directly. Ordering is SERVER-owned: the grip computes the new
 * ordered-id array (pure `ordering.ts`) and sends it to `reorderRows` (R-503) — never a
 * client loop of single UPDATEs.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useEditorOperation } from "./CalculationList";
import { projectEditorFacts, SECTION_FACTS, ROW_FACTS } from "@/features/calculations/editor-operation";
import { FormErrorSummary, TextField } from "@/components/crm/FormField";
import styles from "./CalculationGrid.module.css";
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
import { ReorderGrip } from "./ReorderGrip";
import { toOrderedIds } from "@/features/calculations/ordering";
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

  // The switch controls line detail only. Summary and text-only are distinct
  // persisted modes. Neither hides the section itself or changes pricing.
  const modeId = useId();
  const modeHelp = useId();
  const modeError = rerr("display_mode");
  const [mode, setMode] = useState<string>(section.display_mode);
  const reducedMode = useRef("summary");
  // A refresh can update this section in place. Keep only a protected draft
  // on its original facts. A clean title-only save must use the current mode.
  if (!renameOperation.hasDraftChanges && !renameOperation.hasProtectedOperation && mode !== section.display_mode) {
    setMode(section.display_mode);
  }
  function chooseMode(next: string) {
    if (mode === "summary" || mode === "text_only") reducedMode.current = mode;
    setMode(next);
  }
  const orderedIds = toOrderedIds(section.rows as CalculationRowRow[]);
  const orderRevision = JSON.stringify([headerFacts, section.rows.map(r => [r.id, r.sort_order])]);

  return (
    <section
      data-testid="section-editor"
      aria-label={section.title ?? "Namnlös sektion"}
      className={`${styles.section} min-w-0 rounded-card border border-border-subtle bg-card`}
    >
      <header className="flex min-w-0 items-center gap-2 border-b border-border-default px-[18px] py-3.5">
        {reorderControls}
        <h2 data-testid="section-title" className="sr-only">{section.title ?? "Namnlös sektion"}</h2>
        <form {...renameOperation.formProps} action={renameAction} className={`${styles.heading} min-w-0 flex-1`} noValidate>
          {renameOperation.recovery}
          <input type="hidden" name="id" value={section.id} />
          <input type="hidden" name="calculation_id" value={calculationId} />
          <FormErrorSummary message={renameMine ? renameState.formError : null} fieldErrors={renameMine ? renameState.fieldErrors : undefined} />
          {renameMine && renameState.status === "success" && (
            <p role="status" className="text-label text-ok-text">Sektionen har sparats.</p>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex min-w-0 flex-1 basis-52 items-center gap-2">
              <div className="min-w-0 max-w-[280px] flex-1 [&_label]:sr-only">
                <TextField name="title" label="Sektionstitel" defaultValue={rv("title", section.title ?? "")} error={rerr("title")} />
              </div>
              <span className="whitespace-nowrap text-caption uppercase tracking-wide text-text-tertiary">
                {section.rows.length} {section.rows.length === 1 ? "rad" : "rader"}
              </span>
            </div>
            {sectionTotal.ok && (
              <p className="text-table tabular-nums text-text-secondary">
                Pris inkl. moms{" "}
                <span data-testid="section-total" className="font-medium text-text-primary">
                  {oreToKronorString(sectionTotal.value.grossOre)} kr
                </span>
              </p>
            )}
            <label className="inline-flex min-h-control-lg cursor-pointer items-center gap-2 text-table lg:min-h-control-md">
              <input type="checkbox" role="switch" checked={mode === "detailed"} aria-describedby={modeHelp}
                onChange={event => chooseMode(event.target.checked ? "detailed" : reducedMode.current)}
                className="peer sr-only" />
              <span aria-hidden="true" className="flex h-5 w-9 items-center rounded-full bg-n-300 p-0.5 peer-checked:justify-end peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink">
                <span className="size-4 rounded-full bg-white" />
              </span>
              <span>Visa på offert <span className="text-text-tertiary">· Raddetaljer</span></span>
            </label>
            <span id={modeHelp} className="sr-only">Styr radvisningen. Rubrik och totalsumma påverkas inte. Ändringen sparas med Spara sektion.</span>
            <label htmlFor={modeId} className="sr-only">Visningsläge</label>
            <select id={modeId} name="display_mode" value={mode} onChange={event => chooseMode(event.target.value)}
              aria-invalid={Boolean(modeError)} aria-describedby={modeError ? `${modeId}-error` : modeHelp}
              className="max-w-full focus-visible:outline-2 focus-visible:outline-ink">
              {DISPLAY_MODE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            {modeError && <p id={`${modeId}-error`} className="text-label text-risk-text">{modeError}</p>}
            <button type="submit" disabled={renamePending} className={`${styles.saveSection} px-2 text-ds-13 focus-visible:outline-2 focus-visible:outline-ink`}
              data-dirty={renameOperation.hasDraftChanges}>Spara sektion</button>
          </div>
        </form>
      </header>

      {archiveOperation.recovery}{rowArchiveOperation.recovery}{reorderOperation.recovery}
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

      {/* Rows. */}
      <div className="min-w-0">
        <h3 className="sr-only">Rader</h3>
        {!hasRows ? (
          <p className="px-[18px] pt-3 text-label text-text-secondary">Inga rader ännu i den här sektionen.</p>
        ) : (
          <>
            <div aria-hidden="true" className={styles.headings}>
              <span>Beskrivning</span><span>Typ</span><span>Prislista</span>
              <span className="text-right">Antal</span><span>Enhet</span>
              <span className="text-right">À-pris</span><span className="text-right">Påslag %</span>
              <span className="text-right">Summa <span className="block text-[10px] normal-case tracking-normal">{posture === "company_excl" ? "exkl. moms" : "inkl. moms"}</span></span>
              <span className="text-center">Opt</span><span />
            </div>
            <ul className="divide-y divide-border-subtle border-b border-border-subtle">
              {section.rows.map((row, index) => (
                <li key={row.id} data-order-row={row.id}
                  className={`${styles.row} grid min-w-0 items-start gap-2 px-[18px] py-2 data-[drop-target]:bg-signal-050 data-[drop-target]:ring-2 data-[drop-target]:ring-inset data-[drop-target]:ring-signal-700`}>
                  <form {...reorderOperation.formProps} action={reorderAction} className="flex items-center gap-1 lg:flex-col">
                    <input type="hidden" name="section_id" value={section.id} />
                    <input type="hidden" name="calculation_id" value={calculationId} />
                    <span className={`${styles.rowNumber} text-micro tabular-nums text-text-tertiary`}>Rad {index + 1}</span>
                    <ReorderGrip kind="row" ids={orderedIds} index={index} revision={orderRevision} pending={reorderOperation.pending} />
                  </form>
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
          </>
        )}

        {showAddRow && canAddRow && (
          <div className="px-[18px] py-3">
            <RowEditor
              headerFacts={headerFacts}
              sectionFacts={projectEditorFacts(section, SECTION_FACTS)}
              sectionId={section.id}
              calculationId={calculationId}
              sources={sources}
              posture={posture}
              policyEffectiveDate={policyEffectiveDate}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-[18px] py-3">
        {!(showAddRow && canAddRow) && (
          <button
            type="button"
            data-testid="add-row"
            disabled={!canAddRow}
            onClick={() => setShowAddRow(true)}
            className="inline-flex min-h-control-lg min-w-control-lg items-center gap-2 rounded-control px-2 text-ds-13 text-text-secondary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:text-text-disabled lg:min-h-control-sm"
          >
            <span aria-hidden="true" className="text-ds-17">+</span> Ny rad
          </button>
        )}
        {/* Destructive archive requires confirmation when rows would be removed. */}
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
            className="ml-auto min-h-control-lg rounded-control px-2 text-ds-13 text-text-tertiary hover:bg-risk-surface hover:text-risk-text focus-visible:outline-2 focus-visible:outline-ink lg:min-h-control-sm"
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
