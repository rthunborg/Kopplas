"use client";

/**
 * Story 8.2, Task 5 — the entity file panel client island (AC1/AC3/AC5).
 *
 * Rendered on a CRM / calculation / quote-acceptance / job entity. Surfaces:
 *   - the ALLOWED file types + the size expectation (from the Task-1 policy display strings);
 *   - the owning entity (name) + the purpose (so each file has a clear owner + purpose);
 *   - the existing linked-files list (from `readEntityFiles` — own-tenant only, never a
 *     cross-tenant file; RLS enforces, the UI adds no cross-tenant read);
 *   - a file `<input>` upload control — with NO raw storage-path / bucket / tenant field
 *     (R-803/R-811: the object path is 100% server-derived);
 *   - the FOUR distinct user-safe error states as `role="alert"` regions, each with its own
 *     `data-testid` (blocked-type / too-large / network-or-server / permission).
 *
 * ── A11Y (AC1/AC3; the epic-6 timeline pattern) ──────────────────────────────────────
 * Status is a NON-COLOR text cue (WCAG 1.4.1). Every control is a real keyboard-operable
 * button/input with an accessible name; `focus-visible` rings throughout. The error alerts
 * are assertive (`role="alert"`), text-not-color.
 *
 * This component is presentation + interaction only — NEVER the security boundary. The
 * upload authority is the `uploadFile` command's server-side gate; the client pre-check
 * (blocked-type / too-large) is a UX nicety that the server re-validates identically.
 */
import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { uploadFileAction } from "@/features/files/actions";
import { FilePreviewRow } from "@/components/files/FilePreviewRow";
import { RevalidateFields } from "@/components/files/RevalidateFields";
import { Button } from "@/components/ui/Button";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_SIZE_DISPLAY,
  isAllowedMimeType,
  isWithinSizeLimit,
} from "@/server/storage/upload-policy";
import {
  UPLOAD_ACTION_INITIAL,
  UPLOAD_ERROR_MESSAGES,
} from "@/features/files/upload-action-state";
import type { UploadErrorState } from "@/server/storage/upload-error-classifier";
import type { EntityFileRow } from "@/features/files/read";
import type { ActiveOwnerType } from "@/server/commands/files/validation";

/** The Swedish label for the panel's purpose (per purpose union member). */
const PURPOSE_LABEL: Record<string, string> = {
  crm_document: "Kunddokument",
  calculation_attachment: "Kalkylbilaga",
  acceptance_evidence: "Acceptansunderlag",
  job_evidence: "Jobbunderlag",
  quote_pdf: "Offert-PDF",
  quote_attachment_snapshot: "Offertbilaga",
};

/** A friendly allowed-types display list (extensions/labels, not raw MIME strings). */
const ALLOWED_TYPES_DISPLAY = "PDF, bilder (PNG/JPEG/WebP/GIF), text/CSV, Word, Excel";

export interface EntityFilePanelProps {
  /**
   * The owning entity's type. Sourced from the single-source-of-truth `ActiveOwnerType`
   * union (derived from `ACTIVE_OWNER_TYPES`) — matching the `readEntityFiles` read type —
   * so the panel prop can never silently drift from the active owner set (Task 2.2).
   */
  readonly ownerType: ActiveOwnerType;
  readonly ownerId: string;
  readonly purpose: string;
  /** The owning entity's display name (shown so the file has a clear owner). */
  readonly ownerLabel: string;
  /** The existing linked files (own-tenant only — from readEntityFiles). */
  readonly files: readonly EntityFileRow[];
  /** A generic read-error signal (never a cross-tenant leak); null when the read succeeded. */
  readonly readError?: string | null;
  /**
   * STRUCTURED parent-route context for server-side revalidation (NOT a free-form path). The
   * upload/archive actions derive the route to revalidate ENTIRELY SERVER-SIDE from the owner
   * type/id + these ids via a closed template allow-list — a facility/contact panel refreshes
   * its parent customer route (`parentCustomerId`); a quote acceptance/version panel refreshes
   * its version subroute (`parentQuoteId` + `parentVersionId`). Absent for a customer/
   * calculation/job panel (whose owner id IS the route id). No client path ever reaches
   * `revalidatePath()` (epic-8 review finding).
   */
  readonly parentCustomerId?: string;
  readonly parentQuoteId?: string;
  readonly parentVersionId?: string;
  /** Work orders render on their parent job route. Used only for cache revalidation. */
  readonly parentJobId?: string;
  /**
   * A data-testid NAMESPACE suffix. When multiple panels render on the SAME page (e.g. the
   * customer's own panel PLUS a panel per facility/contact), the SECONDARY panels pass a
   * unique suffix (e.g. the facility id) so their testids stay individually addressable and
   * the page's canonical `entity-file-panel` resolves to the PRIMARY (owner) panel only.
   * Absent → the canonical unsuffixed testids (the primary panel + the E2E contract).
   */
  readonly testIdSuffix?: string;
}

export function EntityFilePanel(props: EntityFilePanelProps) {
  const [state, action, pending] = useActionState(
    uploadFileAction,
    UPLOAD_ACTION_INITIAL,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedName, setSelectedName] = useState("");

  // React resets the native form during action settlement, even when JSX onReset is silent.
  useEffect(() => {
    const input = fileInputRef.current;
    const form = input?.form;
    if (!input || !form) return;
    const syncAfterReset = () => {
      queueMicrotask(() => setSelectedName(input.files?.[0]?.name ?? ""));
    };
    form.addEventListener("reset", syncAfterReset);
    return () => form.removeEventListener("reset", syncAfterReset);
  }, []);

  // Namespace the testids when a suffix is provided (secondary panels on a multi-panel page).
  const suffix = props.testIdSuffix ? `-${props.testIdSuffix}` : "";
  const tid = (base: string) => `${base}${suffix}`;
  // The client-side pre-check verdict (blocked-type / too-large) computed on file selection —
  // instant feedback BEFORE the server round-trip. The server re-validates identically.
  const [clientError, setClientError] = useState<UploadErrorState | null>(null);

  // The effective error state to render: the client pre-check verdict (instant) OR the
  // server-classified state from the last submit.
  const errorState: UploadErrorState | null =
    clientError ?? (state.status === "error" ? state.errorState : null);
  const errorMessage =
    clientError !== null
      ? UPLOAD_ERROR_MESSAGES[clientError]
      : state.status === "error"
        ? state.formError
        : null;

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0] ?? null;
    setSelectedName(file?.name ?? "");
    if (!file) {
      setClientError(null);
      return;
    }
    const mime = (file.type || "").trim().toLowerCase();
    if (!isAllowedMimeType(mime)) {
      setClientError("BLOCKED_TYPE");
      return;
    }
    if (!isWithinSizeLimit(file.size)) {
      setClientError("TOO_LARGE");
      return;
    }
    setClientError(null);
  }

  const headingId = `entity-file-panel-heading${suffix}`;
  const inputId = `entity-file-input${suffix}`;

  return (
    <section
      data-testid={tid("entity-file-panel")}
      aria-labelledby={headingId}
      className="@container min-w-0 rounded-lg border border-zinc-200 bg-white p-4 text-sm"
    >
      <h3 id={headingId} className="mb-2 font-medium text-zinc-800">
        Filer
      </h3>

      {/* The owning entity + purpose — each file has a clear owner + purpose (AC1). */}
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-zinc-700">
        <dt className="text-zinc-500">Ägare</dt>
        <dd className="min-w-0 wrap-anywhere" data-testid={tid("file-panel-owner")}>{props.ownerLabel}</dd>
        <dt className="text-zinc-500">Syfte</dt>
        <dd data-testid={tid("file-panel-purpose")}>
          {PURPOSE_LABEL[props.purpose] ?? props.purpose}
        </dd>
      </dl>

      <div className="grid min-w-0 items-start gap-4 @min-[40rem]:grid-cols-2">
        <div className="min-w-0 rounded-control border border-dashed border-border-strong bg-sunken p-4">
          {/* Allowed types + size expectation (from the Task-1 policy display strings). */}
          <p id={tid("file-panel-allowed-types")} data-testid={tid("file-panel-allowed-types")} className="text-label text-text-secondary">
            Tillåtna filtyper: {ALLOWED_TYPES_DISPLAY}.
          </p>
          <p id={tid("file-panel-size-limit")} data-testid={tid("file-panel-size-limit")} className="text-label text-text-secondary">
            Max filstorlek: {MAX_UPLOAD_SIZE_DISPLAY}.
          </p>

          {/* The upload form — a file <input> + submit. NO raw path / bucket / tenant field. */}
          <form
            action={action}
            className="mt-3 flex min-w-0 flex-col items-start gap-2"
          >
            <input type="hidden" name="owner_type" value={props.ownerType} />
            <input type="hidden" name="owner_id" value={props.ownerId} />
            <input type="hidden" name="purpose" value={props.purpose} />
            <RevalidateFields
              parentCustomerId={props.parentCustomerId}
              parentQuoteId={props.parentQuoteId}
              parentVersionId={props.parentVersionId}
              parentJobId={props.parentJobId}
            />
            <label
              htmlFor={inputId}
              className="relative inline-flex min-h-control-md max-w-full items-center rounded-control border border-border-strong bg-white px-ds-6 text-label font-medium text-text-primary hover:bg-active focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink max-sm:min-h-control-lg pointer-coarse:min-h-control-lg"
            >
              Välj en fil att ladda upp
              <input
                id={inputId}
                ref={fileInputRef}
                data-testid={tid("file-input")}
                type="file"
                name="file"
                onChange={onFileChange}
                aria-describedby={[
                  tid("file-panel-allowed-types"),
                  tid("file-panel-size-limit"),
                  tid("file-panel-selected-name"),
                ].join(" ")}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <p id={tid("file-panel-selected-name")} aria-live="polite" className="max-w-full wrap-anywhere text-label text-text-secondary">
              {selectedName ? <bdi>{selectedName}</bdi> : "Ingen fil vald"}
            </p>
            {/* The submit stays ENABLED even on a client pre-check verdict — the client error is
                ADVISORY (instant feedback); the SERVER remains the authority and re-validates on
                submit (a client bypass is still rejected server-side, R-808). Only a pending submit
                disables it. */}
            <Button
              type="submit"
              variant="primary"
              className="max-sm:min-h-control-lg pointer-coarse:min-h-control-lg"
              disabled={pending}
              data-testid={tid("file-upload-submit")}
            >
              {pending ? "Laddar upp…" : "Ladda upp fil"}
            </Button>
          </form>

          {/* Success announcement (non-color text cue, announced). */}
          {state.status === "success" ? (
            <p role="status" data-testid={tid("file-upload-success")} className="mt-2 text-green-800">
              Filen laddades upp.
            </p>
          ) : null}

          {/* The FOUR distinct user-safe error states — each a role="alert" with its data-testid.
              Only the ACTIVE state renders; the four testids never collapse into one region. */}
          {errorState === "BLOCKED_TYPE" ? (
            <p role="alert" data-testid={tid("file-error-blocked-type")} className="mt-2 text-red-800">
              {errorMessage ?? UPLOAD_ERROR_MESSAGES.BLOCKED_TYPE}
            </p>
          ) : null}
          {errorState === "TOO_LARGE" ? (
            <p role="alert" data-testid={tid("file-error-too-large")} className="mt-2 text-red-800">
              {errorMessage ?? UPLOAD_ERROR_MESSAGES.TOO_LARGE}
            </p>
          ) : null}
          {errorState === "NETWORK_OR_SERVER" ? (
            <p
              role="alert"
              data-testid={tid("file-error-network-or-server")}
              className="mt-2 text-amber-800"
            >
              {errorMessage ?? UPLOAD_ERROR_MESSAGES.NETWORK_OR_SERVER}
            </p>
          ) : null}
          {errorState === "PERMISSION" ? (
            <p role="alert" data-testid={tid("file-error-permission")} className="mt-2 text-red-800">
              {errorMessage ?? UPLOAD_ERROR_MESSAGES.PERMISSION}
            </p>
          ) : null}
        </div>

        {/* The existing linked-files list (own-tenant only; RLS enforces). */}
        <div className="min-w-0">
          <h4 className="mb-1 font-medium text-zinc-700">Uppladdade filer</h4>
          {props.readError ? (
            <p role="alert" data-testid={tid("file-panel-list-error")} className="text-red-800">
              {props.readError}
            </p>
          ) : (
            <ul data-testid={tid("file-panel-existing-list")} className="flex flex-col gap-1">
              {props.files.length === 0 ? (
                <li data-testid={tid("file-panel-empty")} className="text-zinc-500">
                  Inga filer uppladdade ännu.
                </li>
              ) : (
                props.files.map((f, i) => (
                  <FilePreviewRow
                    key={f.linkId}
                    file={f}
                    tid={tid}
                    index={i}
                    purpose={props.purpose}
                    ownerType={props.ownerType}
                    ownerId={props.ownerId}
                    parentCustomerId={props.parentCustomerId}
                    parentQuoteId={props.parentQuoteId}
                    parentVersionId={props.parentVersionId}
                    parentJobId={props.parentJobId}
                    uploadInputId={inputId}
                  />
                ))
              )}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/** The allowed MIME types re-exported for a client accept hint (kept in sync with the policy). */
export const ENTITY_FILE_ACCEPT = ALLOWED_MIME_TYPES.join(",");
