"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { correctPendingQuoteDeliveryRecipientAction } from "@/features/quotes/actions";
import {
  MARK_SENT_ACTION_INITIAL,
  isRetryableMarkSentError,
} from "@/features/quotes/mark-sent-action-state";

type Candidate = {
  readonly sourceType: "customer" | "contact";
  readonly sourceId: string;
  readonly label: string;
  readonly email: string;
};
type Props = { readonly quoteId: string; readonly quoteVersionId: string };
type ReadState =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "unavailable" }
  | { readonly status: "ready"; readonly candidates: Candidate[] };

function readCandidates(data: unknown): ReadState {
  if (!data || typeof data !== "object") return { status: "failed" };
  const body = data as { pendingDelivery?: unknown; candidates?: unknown };
  if (body.pendingDelivery === false) return { status: "unavailable" };
  if (body.pendingDelivery !== true || !Array.isArray(body.candidates)) return { status: "failed" };
  const candidates: unknown[] = body.candidates;
  if (!candidates.every((candidate) => candidate !== null && typeof candidate === "object"
    && ((candidate as Candidate).sourceType === "customer" || (candidate as Candidate).sourceType === "contact")
    && typeof (candidate as Candidate).sourceId === "string"
    && typeof (candidate as Candidate).label === "string"
    && typeof (candidate as Candidate).email === "string")) return { status: "failed" };
  return { status: "ready", candidates: candidates as Candidate[] };
}

/** A correction is offered only while the frozen delivery has not been claimed. */
export function CorrectQuoteDeliveryRecipient({ quoteId, quoteVersionId }: Props) {
  // Keep the action instance outside the keyed read/selection subtree: changing
  // the viewed version must never clear an already-pending correction lock.
  const [state, formAction, pending] = useActionState(
    correctPendingQuoteDeliveryRecipientAction,
    MARK_SENT_ACTION_INITIAL,
  );
  return <RecipientCorrection key={JSON.stringify([quoteId, quoteVersionId])} quoteId={quoteId} quoteVersionId={quoteVersionId} state={state} formAction={formAction} pending={pending} />;
}

function RecipientCorrection({ quoteId, quoteVersionId, state, formAction, pending }: Props & {
  readonly state: typeof MARK_SENT_ACTION_INITIAL;
  readonly formAction: (payload: FormData) => void;
  readonly pending: boolean;
}) {
  const [read, setRead] = useState<ReadState>({ status: "loading" });
  const [recipient, setRecipient] = useState("");
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(true);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const settle = (next: ReadState) => {
      if (active) {
        setRead(next);
        setRecipient("");
      }
    };
    busy.current = true;
    void (async () => {
      try {
        const response = await fetch(`/api/quotes/${quoteVersionId}/delivery-recipients`, { signal: controller.signal });
        if (!active) return;
        if (!response.ok) {
          settle({ status: response.status >= 500 || response.status === 408 || response.status === 429 ? "failed" : "unavailable" });
          return;
        }
        const data: unknown = await response.json();
        if (active) settle(readCandidates(data));
      } catch {
        settle({ status: "failed" });
      } finally {
        if (active) busy.current = false;
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [quoteId, quoteVersionId, attempt]);

  function retryRead() {
    if (pending || read.status !== "failed" || busy.current) return;
    busy.current = true;
    setRead({ status: "loading" });
    setRecipient("");
    setAttempt((value) => value + 1);
  }

  if (read.status === "unavailable") return null;
  if (read.status === "loading") return <p role="status" aria-live="polite" className="text-sm text-zinc-700">Hämtar mottagare…</p>;
  if (read.status === "failed") return (
    <div>
      <p role="alert" className="text-sm text-red-800">Mottagarna kunde inte läsas in. Försök igen.</p>
      <button type="button" disabled={pending} onClick={retryRead} className="inline-flex min-h-11 items-center text-sm text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">Hämta mottagare igen</button>
    </div>
  );
  const candidates = read.candidates;
  const selected = candidates.find((candidate) => `${candidate.sourceType}:${candidate.sourceId}` === recipient);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="correct-quote-delivery-recipient-form">
      <p className="text-sm text-amber-950">
        Leveransen väntar fortfarande. Välj en annan mottagare för att avbryta den väntande leveransen och skapa en ny.
      </p>
      {state.status === "success" && <p role="status" className="text-sm text-green-800">Mottagaren har uppdaterats. Den nya leveransen väntar på behandling.</p>}
      {state.status === "error" && state.formError && <p role="alert" className="text-sm text-red-800">{state.formError}</p>}
      {isRetryableMarkSentError(state) && <p role="status" className="text-sm text-amber-800">Försök igen.</p>}
      <input type="hidden" name="quote_id" value={quoteId} />
      <input type="hidden" name="quote_version_id" value={quoteVersionId} />
      <input type="hidden" name="recipient_source_type" value={selected?.sourceType ?? ""} />
      <input type="hidden" name="recipient_source_id" value={selected?.sourceId ?? ""} />
      <label className="text-sm text-zinc-900">
        Ny e-postmottagare
        <select required value={recipient} onChange={(event) => setRecipient(event.target.value)} className="ml-2 rounded border p-1" aria-label="Ny e-postmottagare">
          <option value="">Välj kund eller kontakt</option>
          {candidates.map((candidate) => <option key={`${candidate.sourceType}:${candidate.sourceId}`} value={`${candidate.sourceType}:${candidate.sourceId}`}>{candidate.label} — {candidate.email}</option>)}
        </select>
      </label>
      {candidates.length === 0 && <p role="status" className="text-sm text-zinc-700">Inga mottagare att visa.</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending || !selected} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60">
          {pending ? "Uppdaterar…" : "Byt mottagare"}
        </button>
      </div>
    </form>
  );
}
