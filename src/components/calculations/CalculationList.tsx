"use client";

/**
 * Calculation list (Story 5.2, Task 1.3 / AC1) — the thin `/calculations` index island.
 *
 * Renders the tenant's ACTIVE calculations (title + status + customer + updated), each row
 * linking to the editor at `/calculations/[id]`, and a `Ny kalkyl` create affordance (a calc
 * always needs a customer, so create requires selecting one). The create form wires to the
 * `createCalculationAction` server action → the 5.1 `createCalculation` command; on success
 * it navigates to the new calc's editor. Validation errors preserve input (AC2) and are
 * field-associated (aria-invalid/aria-describedby).
 *
 * The list is a thin index — the EDITOR is the heart of this story. No deferred-workflow
 * label appears; no new nav item (Kalkyler already exists in the seven-item shell).
 */
import { useActionState, useCallback, useEffect, useState, useRef, startTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormErrorSummary, SelectField, TextField } from "@/components/crm/FormField";
import { calculationEditorScopeAction, reconcileCalculationEditorOperationAction, createCalculationAction } from "@/features/calculations/actions";
import { editorHandle, readEditorHandle, retainEditorIntent, editorRequestFingerprint } from "@/features/calculations/editor-operation";
import {
  CALC_ACTION_INITIAL,
  isRetryableCalcError,
} from "@/features/calculations/action-state";
import { preflightEditorForm } from "@/features/calculations/form-parsing";
import type { CalculationListRow } from "@/features/calculations/read";

/** Swedish labels for the calc lifecycle status (presentational only). */
const STATUS_LABELS: Record<string, string> = {
  draft: "Utkast",
  ready: "Klar",
  archived: "Arkiverad",
};

export interface CustomerOption {
  readonly id: string;
  readonly label: string;
}

export function CalculationList({
  rows,
  loadError,
  customerOptions,
  customerOptionsUnavailable = false,
}: {
  readonly rows: readonly CalculationListRow[];
  readonly loadError: string | null;
  readonly customerOptions: readonly CustomerOption[];
  readonly customerOptionsUnavailable?: boolean;
}) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase("sv-SE");
  const visibleRows = rows.filter(row =>
    `${row.title} ${row.customer_display_name ?? ""}`.toLocaleLowerCase("sv-SE").includes(normalizedQuery),
  );
  const createOperation = useEditorOperation(createCalculationAction, CALC_ACTION_INITIAL, "new/calculation", form => ({ version: 1, form: "calculation", customer_id: form.get("customer_id"), facility_id: form.get("facility_id") || null, contact_id: form.get("contact_id") || null }));
  const [state, formAction, pending] = [createOperation.state, createOperation.action, createOperation.pending];
  const root = useRef<HTMLElement>(null);
  const attemptedDestination = useRef<string | null>(null);
  const confirmDeparture = useCallback(() => {
    const protectedDraft = root.current?.querySelector('[data-editor-dirty="true"], [data-editor-protected="true"]');
    return !protectedDraft || window.confirm("Du har osparade ändringar eller ett obekräftat resultat. Vill du lämna formuläret?");
  }, []);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!root.current?.querySelector('[data-editor-dirty="true"], [data-editor-protected="true"]')) return;
      event.preventDefault(); event.returnValue = "";
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const traverse = (event: Event) => {
      const movement = event as Event & { navigationType: string; destination: { sameDocument: boolean; url: string } };
      if (event.defaultPrevented || !event.cancelable || movement.navigationType !== "traverse" || !movement.destination.sameDocument) return;
      const destination = new URL(movement.destination.url);
      if (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search) return;
      if (!confirmDeparture()) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    navigation?.addEventListener("navigate", traverse);
    return () => { window.removeEventListener("beforeunload", beforeUnload); navigation?.removeEventListener("navigate", traverse); };
  }, [confirmDeparture]);

  // On a successful create, navigate to the new calc's editor.
  useEffect(() => {
    if (state.status === "success" && state.targetId) {
      const destination = `/calculations/${state.targetId}`;
      if (attemptedDestination.current === destination) return;
      attemptedDestination.current = destination;
      if (confirmDeparture()) router.push(destination);
    }
  }, [state.status, state.targetId, router, confirmDeparture]);

  const isMine = state.form === "calculation";
  const v = (field: string, fallback: string): string =>
    (isMine && state.values[field]) || fallback;
  const err = (field: string): string | undefined =>
    isMine ? state.fieldErrors[field] : undefined;
  const retryable = isMine && isRetryableCalcError(state);

  return (
    <section
      ref={root}
      onClickCapture={event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
        if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
        const destination = new URL(link.href);
        if (destination.origin !== location.origin || (destination.pathname === location.pathname && destination.search === location.search)) return;
        if (!confirmDeparture()) { event.preventDefault(); event.stopPropagation(); }
      }}
      data-testid="calculation-list"
      aria-labelledby="calculations-heading"
      className="flex min-w-0 flex-col gap-6 break-words p-4 sm:p-6 [&_input]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="calculations-heading" className="break-words text-title font-medium text-text-primary">
          Kalkyler
        </h1>
        <button
          type="button"
          data-testid="new-calculation"
          onClick={() => { if (!showCreate || confirmDeparture()) setShowCreate(s => !s); }}
          aria-expanded={showCreate}
          className="min-h-control-lg min-w-control-lg rounded-control bg-ink px-4 py-2 text-body font-medium text-white hover:bg-n-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          Ny kalkyl
        </button>
      </div>

      {state.status === "success" && state.targetId && (
        <Link href={`/calculations/${state.targetId}`} className="min-h-control-lg text-text-primary underline">Öppna skapad kalkyl</Link>
      )}
      <span hidden data-editor-dirty={showCreate && createOperation.hasDraftChanges} data-editor-protected={createOperation.hasProtectedOperation} />

      {loadError && (
        <p
          role="alert"
          data-testid="calculation-list-error"
          className="rounded-control border border-risk-text bg-risk-surface px-3 py-2 text-label text-risk-text"
        >
          {loadError}
        </p>
      )}

      {showCreate && (
        <form {...createOperation.formProps}
          action={formAction}
          data-testid="new-calculation-form"
          className="flex max-w-xl flex-col gap-4 rounded-card border border-border-default bg-card p-4"
          noValidate
        >{createOperation.recovery}
          <FormErrorSummary message={isMine ? state.formError : null} fieldErrors={isMine ? state.fieldErrors : undefined} />
          {retryable && (
            <p role="status" className="text-label text-warn-text">
              Försök igen.
            </p>
          )}
          <TextField
            name="title"
            label="Titel"
            required
            defaultValue={v("title", "")}
            error={err("title")}
          />
          {customerOptionsUnavailable ? (
            <p role="alert" data-testid="calculation-customer-options-error"
              className="text-label text-risk-text">
              Det gick inte att läsa in kunder. Försök igen senare.
            </p>
          ) : customerOptions.length === 0 ? (
            <p className="text-label text-text-secondary">
              Lägg till en kund först under Kunder för att skapa en kalkyl.
            </p>
          ) : (
            <SelectField
              name="customer_id"
              label="Kund"
              required
              defaultValue={v("customer_id", "")}
              error={err("customer_id")}
              options={[
                { value: "", label: "Välj kund…" },
                ...customerOptions.map((c) => ({ value: c.id, label: c.label })),
              ]}
            />
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={pending || customerOptions.length === 0}
              className="min-h-control-lg min-w-control-lg rounded-control bg-ink px-4 py-2 text-body font-medium text-white hover:bg-n-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:bg-inset disabled:text-text-disabled"
            >
              {pending ? "Skapar…" : "Skapa kalkyl"}
            </button>
          </div>
        </form>
      )}

      <label className="flex max-w-xl flex-col gap-1 text-label font-medium text-text-secondary">
        Sök kalkyler
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Sök på titel eller kund"
          className="min-h-control-lg min-w-0 rounded-control border-0 bg-sunken px-3 py-2 text-body text-text-primary focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ink" />
      </label>

      {!loadError && rows.length === 0 ? (
        <p data-testid="calculation-list-empty" className="rounded-card border border-border-default px-4 py-6 text-label text-text-secondary">
          Inga kalkyler ännu. Skapa din första kalkyl med “Ny kalkyl”.
        </p>
      ) : !loadError && visibleRows.length === 0 ? (
        <div role="status" className="rounded-card border border-border-default px-4 py-6">
          <p className="text-section font-medium text-text-primary">Inga träffar</p>
          <p className="mt-2 text-label text-text-secondary">Prova en annan titel eller kund.</p>
          <button type="button" onClick={() => setQuery("")} className="mt-3 min-h-control-lg rounded-control border border-border-strong px-4 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">Rensa sökning</button>
        </div>
      ) : !loadError ? (
        <ul className="flex flex-col gap-2">
          {visibleRows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/calculations/${row.id}`}
                data-testid="calculation-list-row"
                className="flex min-h-control-lg items-center justify-between gap-4 rounded-control border border-border-default px-4 py-row-block hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                <div className="flex min-w-0 flex-col break-words">
                  <span className="text-label font-medium text-text-primary">
                    {row.title}
                  </span>
                  <span className="text-caption text-text-secondary">
                    {row.customer_display_name ?? "—"}
                  </span>
                </div>
                <span className="text-caption font-medium text-text-tertiary">
                  {STATUS_LABELS[row.status] ?? row.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}


type EditorActionState = { readonly status: "idle" | "success" | "error" | "unknown"; readonly targetId: string | null; readonly formError: string | null; readonly operationId?: string | null };
/** Six-host connected controller. Reentry is explicit and bound to original facts. */
export function useEditorOperation<S extends EditorActionState>(
  action: (previous: S, form: FormData) => Promise<S>, initial: S, formKey: string,
  expected: (form: FormData) => Record<string, unknown>,
) {
  const router = useRouter();
  const [scope, setScope] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recoverable, setRecoverable] = useState(false);
  const [checked, setChecked] = useState(false);
  const [hasOriginalRequest, setHasOriginalRequest] = useState(false);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [hasDraftChanges, setHasDraftChanges] = useState(false);
  const handle = useRef<string | null>(null), original = useRef<FormData | null>(null);
  const replayContext = useRef<{ requestFingerprint: string } | null>(null);
  const busy = useRef(false), revision = useRef(0), submitting = useRef(false);
  const formElement = useRef<HTMLFormElement | null>(null);
  const validationFocus = useRef<{ form: HTMLFormElement; key: string | null; revision: number } | null>(null);
  const draftExpected = useRef<Record<string, unknown> | null>(null);
  const currentKey = useRef<string | null>(null);
  const originalRevision = useRef<number | null>(null);
  const [resultLink, setResultLink] = useState<string | null>(null);
  const key = scope ? `kopplas/editor/v1/${scope}/${formKey}` : null;
  useEffect(() => { let active = true;
    calculationEditorScopeAction().then(s => { if(active) setScope(s); }).catch(() => { if(active) setNotice("Anslutning krävs för att kontrollera åtgärder."); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    currentKey.current = key;
    if (!key || !scope) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try { const raw = sessionStorage.getItem(key), saved = raw ? readEditorHandle(raw, `${scope}/${formKey}`) : null;
        handle.current = saved?.operationId ?? null; setRecoverable(Boolean(saved));
        replayContext.current = saved?.replay ?? null;
        setHasOriginalRequest(false); original.current = null; originalRevision.current = null;
        if (saved) setNotice("Resultatet är obekräftat. Kontrollera innan du försöker igen.");
      } catch { setNotice("Sessionslagring krävs för att bevara åtgärdens identitet."); }
    });
    return () => { active = false; if (currentKey.current === key) currentKey.current = null; };
  }, [key, scope, formKey]);
  function clearOperation() { originalRevision.current = null; handle.current = null; original.current = null; replayContext.current = null; setHasOriginalRequest(false); setRecoverable(false); setChecked(false); if (key) { try { sessionStorage.removeItem(key); } catch { /* A stale handle remains safely reconcilable. */ } } }
  function confirmMatchingDraft(submittedRevision: number | null) {
    // Operation A's proof cannot change unsent draft B's original facts.
    if (submittedRevision !== null && submittedRevision === revision.current) {
      draftExpected.current = null; setHasDraftChanges(false);
    }
  }
  const [state, dispatch, actionPending] = useActionState<S, FormData>(async (previous: S, form: FormData): Promise<S> => {
    if (busy.current) { submitting.current = false; return previous; }
    if (!navigator.onLine || !key || !scope) { setNotice("Anslutning krävs. Uppgifterna är inte skickade."); submitting.current = false; return { ...previous, status: "error", targetId: null }; }
    try {
      const raw = sessionStorage.getItem(key), saved = raw ? readEditorHandle(raw, `${scope}/${formKey}`) : null;
      if (!handle.current && saved) { handle.current = saved.operationId; replayContext.current = saved.replay ?? null; setRecoverable(true); }
    } catch { setNotice("Åtgärden skickades inte. Identiteten kunde inte kontrolleras."); submitting.current = false; return { ...previous, status: "idle", targetId: null }; }
    const submitted = new FormData(); for (const [k,v] of form.entries()) if (!k.startsWith("$ACTION_")) submitted.append(k,v);
    if (handle.current) {
      try {
        if (checked && !original.current && replayContext.current) {
          submitted.set("operation_id", handle.current);
          submitted.set("expected", JSON.stringify((formKey === "new/calculation" ? null : draftExpected.current) ?? expected(form)));
          const reenteredRevision = revision.current;
          if (await editorRequestFingerprint(submitted) === replayContext.current.requestFingerprint) {
            original.current = submitted; originalRevision.current = reenteredRevision; setHasOriginalRequest(true);
            setNotice("Underlaget matchar den ursprungliga åtgärden. Välj Försök samma åtgärd igen för att skicka det.");
          } else setNotice("Underlaget matchar inte den ursprungliga åtgärden. Behåll samma ursprungliga uppgifter och kontrollera igen.");
        } else setNotice("Resultatet är obekräftat. Kontrollera innan du försöker igen.");
      } catch { setNotice("Det ursprungliga underlaget kunde inte kontrolleras. Ingen åtgärd skickades."); }
      submitting.current = false; return { ...previous, status: "unknown", targetId: null };
    }
    // A NEW calculation's selections are editable until this actual submission.
    // Existing entities retain the server-projected facts from the first edit.
    const operationId = crypto.randomUUID();
    submitted.set("operation_id", operationId);
    submitted.set("expected", JSON.stringify((formKey === "new/calculation" ? null : draftExpected.current) ?? expected(form)));
    const preflight = preflightEditorForm(submitted);
    if (!preflight.ok) {
      setNotice("Kontrollera uppgifterna. Åtgärden har inte skickats."); submitting.current = false;
      return { ...initial, status: "error", targetId: null, code: "VALIDATION_FAILED", form: preflight.form, formError: "Kontrollera uppgifterna. Åtgärden har inte skickats.", fieldErrors: preflight.fieldErrors, values: preflight.values };
    }
    const intent = retainEditorIntent(`${scope}/${formKey}`, [...submitted.entries()], operationId);
    const submittedRevision = revision.current, submittedKey = key;
    busy.current = true;
    try {
      const context = { requestFingerprint: await editorRequestFingerprint(submitted) };
      try { sessionStorage.setItem(key, editorHandle(intent, context)); }
      catch { setNotice("Åtgärden skickades inte. Fliken kan inte bevara identiteten."); return { ...previous, status: "idle", targetId: null }; }
      handle.current = operationId; original.current = submitted; originalRevision.current = submittedRevision; replayContext.current = context;
      setHasOriginalRequest(true); setRecoverable(true); setChecked(false);
      const next = await action(previous, submitted);
      if (currentKey.current !== submittedKey) return initial;
      if(next.status === "unknown") { setNotice("Resultatet är obekräftat. Kontrollera innan du försöker igen."); return next; }
      clearOperation();
      if(next.status === "success" && submittedRevision !== revision.current) { setNotice("Tidigare åtgärd bekräftad. Dina nya ändringar är inte sparade."); return { ...next, status: "idle", targetId: null }; }
      if (next.status === "success") confirmMatchingDraft(submittedRevision);
      setNotice(null); return next;
    } catch {
      if (currentKey.current !== submittedKey) return initial;
      setNotice(handle.current ? "Resultatet är obekräftat. Kontrollera innan du försöker igen." : "Åtgärden skickades inte. Underlaget kunde inte bevaras.");
      return handle.current ? { ...previous, status: "unknown", operationId, targetId: null } : { ...previous, status: "idle", targetId: null };
    } finally { busy.current = false; submitting.current = false; }
  }, initial as Awaited<S>);
  // Validation focus belongs only to the submitted draft while focus stays with that form.
  useEffect(() => {
    const submittedFocus = validationFocus.current;
    validationFocus.current = null;
    if (state.status !== "error" || !submittedFocus || !submittedFocus.form.isConnected ||
      submittedFocus.key !== currentKey.current || submittedFocus.revision !== revision.current) return;
    const active = document.activeElement;
    if (active !== document.body && !submittedFocus.form.contains(active)) return;
    const invalid = submittedFocus.form.querySelector<HTMLElement>('[aria-invalid="true"]');
    invalid?.focus();
    invalid?.scrollIntoView({ block: "nearest" });
  }, [state]);
  async function reconcile() { if(!key || !handle.current || busy.current) return;
    const reconciledKey = key, operationId = handle.current;
    busy.current = true; setRecoveryPending(true);
    try { const proof = await reconcileCalculationEditorOperationAction(operationId);
      if (currentKey.current !== reconciledKey || handle.current !== operationId) return;
      setChecked(true);
      if(proof.status === "unconfirmed") { setNotice(original.current ? "Resultatet är fortfarande obekräftat. Du kan försöka samma ursprungliga åtgärd igen." : replayContext.current ? "Resultatet är fortfarande obekräftat. Ange samma ursprungliga uppgifter och välj Spara för att kontrollera underlaget före samma åtgärd." : "Resultatet är fortfarande obekräftat. Det ursprungliga underlaget finns inte kvar i fliken."); return; }
      if (proof.status === "committed" && proof.targetAvailable !== false && proof.targetId) {
        setResultLink(proof.quoteId ? `/quotes/${proof.quoteId}/versions/${proof.targetId}` : formKey === "new/calculation" ? `/calculations/${proof.targetId}` : null);
      }
      setNotice(proof.status === "committed" ? "Den ursprungliga åtgärden är bekräftad. Kontrollera aktuella uppgifter före nya ändringar." : "Åtgärden avvisades. Uppdatera underlaget före en ny åtgärd."); if (proof.status === "committed") confirmMatchingDraft(originalRevision.current); clearOperation();
      // A read-only receipt carries no refreshed server projection. Preserve
      // later drafts and their expected facts while rereading committed data.
      if (proof.status === "committed") router.refresh();
    } catch { if (currentKey.current === reconciledKey && handle.current === operationId) setNotice("Resultatet kunde inte kontrolleras. Försök kontrollera igen."); } finally { busy.current = false; setRecoveryPending(false); }
  }
  async function retry() { if(!checked || !original.current || busy.current) return; busy.current = true; setRecoveryPending(true);
    try { const next = await action(initial, original.current);
      if(next.status === "error") { setNotice(next.formError ?? "Resultatet kunde inte bekräftas. Kontrollera innan du fattar ett nytt beslut."); }
      else if(next.status !== "success") setNotice("Resultatet är fortfarande obekräftat. Kontrollera innan du fattar ett nytt beslut.");
      else { setNotice("Den ursprungliga åtgärden är bekräftad. Nya ändringar är inte sparade."); if(next.targetId) setResultLink("quoteId" in next && typeof next.quoteId === "string" ? `/quotes/${next.quoteId}/versions/${next.targetId}` : formKey === "new/calculation" ? `/calculations/${next.targetId}` : null); confirmMatchingDraft(originalRevision.current); clearOperation(); }
    } catch { setNotice("Resultatet är fortfarande obekräftat."); } finally { busy.current = false; setRecoveryPending(false); }
  }
  function markChanged() {
    revision.current++; setHasDraftChanges(true);
    if (formKey !== "new/calculation" && formElement.current) draftExpected.current ??= expected(new FormData(formElement.current));
  }
  const hasProtectedOperation = actionPending || recoveryPending || recoverable;
  return { state, action: dispatch, pending: actionPending || recoveryPending, hasDraftChanges, hasProtectedOperation, markChanged, formProps: {
      ref: formElement,
      "data-editor-ready": Boolean(scope),
      "data-editor-dirty": hasDraftChanges,
      "data-editor-protected": hasProtectedOperation,
      // Explicit transition dispatch avoids React's action-form auto-reset on
      // refused submissions and late results. The live controls stay the draft.
      onSubmit: (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (submitting.current || busy.current) return;
        validationFocus.current = { form: event.currentTarget, key: currentKey.current, revision: revision.current };
        submitting.current = true; const form = new FormData(event.currentTarget);
        startTransition(() => { dispatch(form); });
      },
      onChange: markChanged,
      onBlurCapture: (event: React.FocusEvent<HTMLFormElement>) => {
        if (validationFocus.current?.form === event.currentTarget && event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)) validationFocus.current = null;
      },
    },
    recovery: <><span hidden data-editor-dirty={hasDraftChanges} data-editor-protected={hasProtectedOperation} />{notice && <p role="status">{notice}</p>}{resultLink && <Link href={resultLink} className="min-h-control-lg text-text-primary underline">Öppna bekräftat resultat</Link>}{recoverable && <div className="flex flex-wrap gap-2">
      <button type="button" disabled={recoveryPending} className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" onClick={() => { void reconcile(); }}>Kontrollera resultat</button>
      {checked && hasOriginalRequest && <button type="button" disabled={recoveryPending} className="min-h-control-lg min-w-control-lg rounded-control border border-border-strong px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" onClick={() => { void retry(); }}>Försök samma åtgärd igen</button>}
    </div>}</> };
}
