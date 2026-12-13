---
status: draft
type: feature
created: "2026-12-13"
story_id: "21.4"
canonical_story_key: "21-4-delivery-notes-and-return-pdfs"
epic: E21
title: "Delivery notes and return PDFs"
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
implementation_authorized: false
---

# Story 21.4 — Delivery notes and return PDFs

**Draft for review · FR110-4.** The [owner decision](../owner-decision.md) settles sequencing and product rules. Apply the [entry and evidence requirements](README.md), [checkpoint assessment](../readiness.md), [technical contract](../contract.md) and [Swedish vocabulary](../oracle.md). Technical details remain subject to independent review and admission.

## Story

As a rental coordinator, I want a delivery note and a receipt for each actual return, so I can verify which items changed hands without repeating the transaction.

**Entry.** Verify merged [21.3 immutable event data](21-3-grouped-orders-and-lifecycle.md), E20 source authorization, private file lifecycle, signing and checked audit behavior. Review the attachment identity and the authority of each storage path before implementation. D2 determines included lines. D4 limits access. No legacy inspection or public document surface.

## Acceptance Criteria

1. **Correct evidence.** For an issued order, produce `Följesedel` from the exact committed issue event. For each confirmed return produce `Retur` for exactly that event's lines. Two separate returns produce two separate receipts. An all-remaining return excludes previously returned items. Use the same path for earlier 21.3 events. A reservation, release, cancelled confirmation or failed transaction cannot produce a document.
2. **Content.** Use the same heading in the order and the PDF. Include order reference, frozen customer display identity, item identities and descriptions, planned period with end convention, actual handout or return time and a stable event reference. Verify Swedish characters and long groups. Later register or customer changes leave historical content unchanged. Exclude rates, charges, internal approval, audit details, private paths and unrelated personal data.
3. **Provenance.** Commit at most one trusted private document per tenant, order, event and purpose. Bind the server-derived bytes, type, size and digest to the correct source, `files` row and `file_links` identity. Verify before finalization. Lock committed metadata and link identity. Generic uploads, other event types, another order's files or mutable display names cannot establish fulfillment provenance. Preserve all quote and other source protections.
4. **Safe discovery.** Show an authorized order's documents in context and in `Dokument`, including source, purpose, relevant dates, preview/download and contextual return. Check live tenant, rental, source and file rights and the exact selected link. Apply `Documents.View` for Documents and the checked signing path. Hidden sources leave no filter, count, label or preview. Require current authority and audit before issuing a short-lived URL. A committed document cannot be silently archived, replaced, detached or deleted through generic lifecycle actions.
5. **Failure and retry.** A render, upload, verification or finalization failure preserves the physical outcome and clearly marks the PDF unavailable. Incomplete files cannot be discovered or signed. Reconcile a lost response by the same event identity. Explicit retries after reauthorization create at most one committed file/link and never repeat fulfillment, approvals or billing. A failed preview reports a separate retry. No automatic external delivery.

## Tasks / Subtasks

- [ ] **AC1–3** — Enroll `rental_order` in the active Rentals manifest and the closed source/purpose checks for `delivery_note_pdf` and `return_pdf` together. Review a forward migration for event identity, private metadata, lifecycle and storage guards. Keep a single tenant-first `tenant-files` model without a dedicated bucket, second file repository or per-entity file FK.
- [ ] **AC1–3, 5** — Implement a server-only renderer and idempotent finalization command in the rental module. Load the authorized event and approved display projection by ID. Reserve metadata, use a unique server-derived path, verify stored bytes and recheck source/authority on finalization. Preserve incomplete artifacts under the existing retention policy.
- [ ] **AC3–5** — Extend [source validation](../../../../../src/server/read-models/document-sources.ts), [filters](../../../../../src/features/documents/filters.ts), [context navigation](../../../../../src/features/documents/context-navigation.ts), [checked signing](../../../../../src/server/commands/documents/signed-access.ts), lifecycle and SQL policies together. Keep successful confirmation, document state and retry controls separate in the order UI.
- [ ] **AC1–5** — Verify the [shared gate](README.md#required-future-evidence), prior events, multi-link behavior and file integrity under failures.

## Dev Notes

The E20 source registry asserts exhaustive active owner enrollment at module load. It currently rejects unknown artifact kinds and has quote-specific validity checks. Add explicit rental handling without relaxing those checks or widening the upload owner list. Require applicable `Rentals.View`, `Rentals.Fulfill` for generation, `Files.Create` for creation and `Files.View` for access. Use [the existing Documents boundary](../../../../implementation-artifacts/spec-20-1-documents-activation-and-source-authorized-aggregation.md) to review direct Storage separately from checked signing. Document residual access of already-issued URLs until expiry. Escalate an incompatible storage or privileged-authority requirement before implementation.

## Verification

- **Unit and PDF.** Compare extracted text and rendered layout for issue A+B, return A, return B, long identifiers and multi-page orders. Check distinct event identity, redacted fields and all registry/purpose combinations.
- **Integration.** Race render retries, source revocation and signing. Inject upload and finalization failures and lost replies. Check raw Storage, metadata, generic signing, multi-link and lifecycle paths with two tenants. Extend [the lock-race tests](../../../../../tests/integration/commands/documents-signed-access-lock-races.int.test.ts) and existing Documents RLS tests. Verify historical quote PDFs still enforce their own validity rules.
- **Browser.** From an earlier issue and a new partial return, open the exact PDF, navigate through Documents and back, then recover a failed document without changing stock or event counts. Include narrow preview, keyboard close/focus return and denied access.

### References

[File contract §12](../../../../planning-artifacts/architecture-phase-b.md#L818) · [UX terminology](../../../../planning-artifacts/ux-design-specification-phase-b.md#L497) · [Documents source registry](../../../../../src/server/read-models/document-sources.ts).

## Dev Agent Record

Preparation used gpt-6.3-astra High. Implementation, review, test counts, revision, changed-file list and delivery evidence remain unrecorded. The implementation author supplies the verified review order under [the project convention](../../../../../docs/process/review-order.md).
