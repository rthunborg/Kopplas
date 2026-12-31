"use client";

/**
 * Job acceptance-evidence surface (Story 7.3, Task 3.1 / AC1). Displays the acceptance evidence:
 * a signed-preview affordance for a linked evidence FILE (via `previewJobEvidenceAction` →
 * `createSignedFileAccess`, the 8.1 signing funnel REUSED verbatim — never a public URL, never a
 * competing store) AND/OR the external `evidence_reference` text. The 7.1/7.2 capture convention is
 * that exactly ONE shape is present per acceptance (a file OR a reference — never both), but that
 * exclusivity is a prose convention enforced by no DB CHECK. So this surface is DEFENSIVE: if a row
 * ever carries BOTH an evidence file id AND an external reference, it renders BOTH (never silently
 * dropping the reference behind the file branch) so no captured evidence becomes permanently
 * invisible on the money-critical job detail (epic-7 review: evidence exclusivity finding — the
 * DB-XOR CHECK is the stronger option and is ledger-deferred).
 */
import { useActionState } from "react";
import { useSignedLinkExpiry } from "@/features/files/use-signed-link-expiry";
import { previewJobEvidenceAction } from "@/features/jobs/actions";
import {
  JOB_EVIDENCE_PREVIEW_INITIAL,
  type JobEvidencePreviewState,
} from "@/features/jobs/evidence-preview-state";

export interface JobEvidenceLinkProps {
  readonly evidenceFileId: string | null;
  readonly evidenceReference: string | null;
  readonly evidenceFileName: string | null;
}

export function JobEvidenceLink({
  evidenceFileId,
  evidenceReference,
  evidenceFileName,
}: JobEvidenceLinkProps) {
  const [state, formAction, pending] = useActionState<
    JobEvidencePreviewState,
    FormData
  >(previewJobEvidenceAction, JOB_EVIDENCE_PREVIEW_INITIAL);

  const hasFile = Boolean(evidenceFileId);
  const hasReference = Boolean(evidenceReference);

  // Defensive: render the file affordance AND/OR the external reference whenever each is present, so
  // a both-present row (the prose "file OR reference" convention is DB-unenforced) never silently
  // drops the reference behind the file branch. Neither present ⇒ the "no evidence" line.
  return (
    <div data-testid="job-acceptance-evidence" className="flex flex-col gap-2 text-sm">
      {hasFile && (
        <div className="flex flex-col gap-1">
          <span className="text-zinc-800">
            Bevis (fil): {evidenceFileName ?? "Bifogad fil"}
          </span>
          <form action={formAction}>
            <input type="hidden" name="file_id" value={evidenceFileId ?? ""} />
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-control-lg w-fit items-center rounded-full border border-border-strong bg-card px-3 py-1 text-ds-13 lg:min-h-control-md font-medium text-ink hover:bg-zinc-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              {pending ? "Öppnar…" : "Öppna bevis"}
            </button>
          </form>
          {!pending && state.status === "success" && state.signedUrl && (
            <JobEvidenceResult key={state.expiresAt} state={state} />
          )}
          {!pending && state.status === "error" && state.formError && (
            <p role="alert" className="text-sm text-red-800">
              {state.formError}
            </p>
          )}
        </div>
      )}
      {hasReference && (
        <span className="text-zinc-800">Bevis (extern referens): {evidenceReference}</span>
      )}
      {!hasFile && !hasReference && (
        <span className="text-zinc-500">Inget bevis registrerat.</span>
      )}
    </div>
  );
}

/** Each result expiry starts with a current clock; pending removes the old result entirely. */
function JobEvidenceResult({ state }: { readonly state: JobEvidencePreviewState }) {
  const { hasFreshLink, linkExpired } = useSignedLinkExpiry(state);
  if (!hasFreshLink) {
    return linkExpired ? (
      <p role="status" className="text-sm text-zinc-600">
        Länken har gått ut. Öppna bevis igen.
      </p>
    ) : null;
  }
  return (
    <a
      href={state.signedUrl ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="text-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      Visa bevisfil (tidsbegränsad länk)
    </a>
  );
}
