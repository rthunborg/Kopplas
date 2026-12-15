---
status: draft
type: feature
created: "2026-12-13"
story_id: "21.1"
canonical_story_key: "21-1-rentals-activation-and-item-register"
epic: E21
title: "Rentals activation and item register"
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
implementation_authorized: false
---

# Story 21.1 — Rentals activation and item register

**Draft for review · FR110-1.** The [owner decision](../owner-decision.md) settles sequencing and product rules. Apply the [entry and evidence requirements](README.md), [checkpoint assessment](../readiness.md), [technical contract](../contract.md) and [Swedish vocabulary](../oracle.md). Technical details remain subject to independent review and admission.

## Story

As a rental coordinator, I want to register, find, inspect, duplicate and archive the individual items my company rents out, so I can identify the correct equipment before promising it to a customer.

**Entry.** Require the E21 checkpoint, an approved first-surface scope and verified E11 role and E13 notification contracts. No prior rental data or E22 register is required. D1, D3 and D4 establish one bookable physical item per record, a daily sales rate and access for active Företagsadmin and Projektledare only. Both roles may set the rate. Review the field and uniqueness design before adoption.

## Acceptance Criteria

1. **Activation.** Given the pending module, when this implementation lands, the same PR marks `rentals` active in B2 with E21, actual activation date, just `rental_items`, a single capability-gated `/rentals` route and matching matrix entries. Remove its `deferredFileToken`. All other pending tokens, including `asset`, remain. No PDF owner, notification, widget, public endpoint or later-story control appears.
2. **Register and detail.** Given an entitled user opening `Uthyrning` under the Resurser design grouping, show a tenant-filtered list with stable identity, item name, active/archive state and entitled rate. Provide clear first-item creation from empty, stable paging, and date-independent detail reachable by keyboard and direct authorized URL. Create and maintain the minimal item fields with a distinct tenant-local identifier, nonblank trimmed name and validated daily SEK excluding VAT. Reject invalid or duplicate identifiers, invalid amounts and stale edits without overwriting persisted data.
3. **Duplicate.** Given an active source, `Duplicera` opens a new unsaved item with reusable description and permitted rate only. Require a fresh identity. Cancelling leaves the list unchanged. Saving creates one distinct active item with fresh provenance and no copied archive state, rentals, events, customer links, documents or billing history. Reconfirm the source revision on save.
4. **Archive.** Given a still-active item and the reviewed version, announce the consequence and require confirmation. On commit keep the item inspectable as archived, exclude it from active selection and prevent further maintenance or duplication from an obsolete form. A stale archive must refresh. Story 21.2 must interlock this command with reservation before that feature launches. No hard delete.
5. **Authority and recovery.** Require `Rentals.View` for the register and `Rentals.ManageItems` for mutations. Apply the approved sales-price read/edit rules to every projection, mutation and duplicate. Hidden controls confer no rights. Revocation suppresses stale detail and actions. On uncertain save, show a recovery path to the authoritative item before retrying.

## Tasks / Subtasks

- [ ] **AC1, 5** — Extend the current [manifest](../../../../../src/scope/manifest.ts), [permission and field matrices](../../../../../src/server/authz/permission-matrix.ts), [shell labels and icons](../../../../../src/components/app-shell/nav-items.ts) and server route guard together. Keep the existing shell structure. Verify the derived navigation, authenticated tenant context and role catalogue.
- [ ] **AC2–5** — Add a forward migration under `supabase/migrations/` for tenant-owned items, stable identity, version, actor/time, archive facts, tenant-scoped uniqueness and validated öre bounds. Enable RLS and the approved command boundary. Ensure the write, idempotency outcome and audit agree. Add database types through the repository convention.
- [ ] **AC2–5** — Implement the server read model, item commands and form parsing under `src/server/read-models/`, `src/server/commands/rentals/` and `src/features/rentals/`. Add the list and item detail in `src/app/(app)/rentals/` with components in `src/components/rentals/`. Preserve the selection and Back context on desktop and phone.
- [ ] **AC1–5** — Prove activation, valid and denied operations and visible outcomes against the tests below. Record the candidate revision and evidence under the [shared gate](README.md#required-future-evidence).

## Dev Notes

At this baseline the route expectation is derived in `src/scope/nav-registry.ts`, while shell labels are authored. Updating just one leaves drift. The matrix currently places `Economy.ViewSalesPrice` and `Economy.EditSalesPrice` under `quotes`. Explicitly bind the approved rental field authority without changing quote grants or granting rental access to every price reader. Reuse `isOreAmount` and `formatOreAsKronor` from `src/lib/money/ore.ts`. If item and rate readers differ, protect the rate at the database boundary per architecture §3.6 before exposing it.

## Verification

- **Unit.** Exercise validation, Swedish currency parsing/display, role combinations and safe duplication. Update real activation expectations in `tests/unit/scope/manifest-{derivations,invariants}.test.ts`. Keep synthetic pending-token and unsupported owner tests meaningful. Removing a deny token does not allow arbitrary uploads.
- **Integration.** Exercise `tests/integration/rls/rls-inventory-gate.int.test.ts` and rental isolation. Race two same-identifier saves and two stale edits, reconcile a lost duplicate response, and inject audit failure. Expect one winner or complete rollback with no cross-tenant collision signal.
- **Browser.** Create the first item, reload its detail, duplicate, archive one and verify that the other stays active. Capture empty, loaded, denied and retry states. Verify the unaffected Documents route and pending Assets absence.

### References

[FR110 and P39](../../../../planning-artifacts/prd-phase-b.md#L400) · [UX nav](../../../../planning-artifacts/ux-design-specification-phase-b.md#L103) · [Architecture §§3.3–3.6](../../../../planning-artifacts/architecture-phase-b.md#L162) · [five-table outline](../../../../planning-artifacts/architecture-phase-b.md#L718).

## Dev Agent Record

Preparation used gpt-6.3-astra High. Implementation, review, test counts, revision, changed-file list and delivery evidence remain unrecorded. The implementation author supplies the verified review order under [the project convention](../../../../../docs/process/review-order.md).
