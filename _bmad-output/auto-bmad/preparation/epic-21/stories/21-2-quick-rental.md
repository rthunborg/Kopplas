---
status: draft
type: feature
created: "2026-12-13"
story_id: "21.2"
canonical_story_key: "21-2-quick-rental"
epic: E21
title: "Quick rental"
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
implementation_authorized: false
---

# Story 21.2 — Quick rental

**Draft for review · FR110-2.** The [owner decision](../owner-decision.md) settles sequencing and product rules. Apply the [entry and evidence requirements](README.md), [checkpoint assessment](../readiness.md), [technical contract](../contract.md) and [Swedish vocabulary](../oracle.md). Technical details remain subject to independent review and admission.

## Story

As a project manager, I want to reserve one item directly from the rental list for a specified customer and period, so I can commit its availability without entering a grouped order.

**Entry.** Verify the merged [21.1 register](21-1-rentals-activation-and-item-register.md), current customer access, item archive/version checks and approved database contract. D1–D5 apply. A quick rental creates a reservation only. Provide a usable confirmation, read-back and pre-issue release path even before the full order workspace arrives.

## Acceptance Criteria

1. **Start from a real item.** Given an active item, opening `Snabbuthyrning` from the list shows its identity, a current authorized customer selector, start date, exclusive end date and daily SEK rate excluding VAT. Show planned day count and the reservation consequence before confirmation. Require one customer, one item and a valid nonempty period. Preserve valid input on validation or connection failure. Closing without confirmation changes nothing.
2. **Calendar and stock.** Use Europe/Stockholm calendar dates, never elapsed 24-hour units. A reservation for 10–12 May includes 10 and 11 May. Another may start on 12 May if otherwise eligible. Reject equal/reversed dates and overlap with an occupying reservation or outstanding rental. An overdue item still out blocks availability until actual return. A preview is advisory. Recheck under lock and never offer a scheduling override.
3. **Atomic save.** Given current active membership, `Rentals.View`, `Rentals.ManageOrders`, customer read and applicable rate visibility, re-resolve the current same-tenant customer, active item, source revision and rate. A changed price requires fresh confirmation. Commit one reserved order, one line with immutable item/rate/period facts, a reservation event and audit together. Return the persisted reference and state. No job, notification, handout, PDF or billing source is created.
4. **Conflict and recovery.** Concurrent overlaps, archive and price changes cannot invalidate a committed reservation. A losing request reports conflict without another customer's identity. A lost response followed by reconciliation returns the existing order once. Changed input under the same key fails. Stale, foreign, inactive or unauthorized input leaves no partial order. An item with an open reservation cannot be archived.
5. **Read back and release.** After reload show the confirmed reservation and permitted release action. Confirm release against fresh state, append the attributed release event and audit, preserve the original facts and free its stock atomically. Reject an already issued order. No automatic expiry, deletion, charge or silent change to another reservation.

## Tasks / Subtasks

- [ ] **AC1–3** — Extend the approved matrix and manifest in the same PR as forward migrations for `rental_orders`, `rental_order_lines` and append-only `rental_order_events`. Add RLS and tenant-bound references through order, line, item, customer and actor. Enforce one physical item per line and no repeated item within an order.
- [ ] **AC2–5** — Implement a shared reservation and release command boundary under `src/server/commands/rentals/` with one database transaction per operation, stable item locking, idempotency, state guards and audit. Extend 21.1 archive/maintenance to participate in the same locking protocol. Reject incomplete or overflowing price calculations before reservation.
- [ ] **AC1, 3–5** — Extend the register in `src/app/(app)/rentals/` and `src/components/rentals/`. Separate form state in `src/features/rentals/` from server-owned reads and commands. Implement bounded authorized customer selection and direct read-back without depending on 21.3.
- [ ] **AC1–5** — Capture focused criteria evidence and the [shared gate](README.md#required-future-evidence). Preserve the single-item route as a regression case for 21.3.

## Dev Notes

[CRM reads](../../../../../src/features/crm/read.ts) already use request-scoped RLS. Reuse the customer identity and `Customers.View` rule without exposing unrelated customer details. An empty lookup due to a failed query must offer retry. Never trust a submitted tenant, display price, grant or availability flag. Use the same calendar and collision predicate for group creation and 21.5 availability. Keep the reservation contract distinct from E14 booking warnings, assignees and overrides.

## Verification

- **Unit.** Validate date parsing, leap day, adjacent intervals and both Stockholm clock changes. The intervals 28–30 March and 24–26 October 2026 each count two days. Verify safe integer öre, stale price and accessible error focus.
- **Integration.** Race overlapping requests from independent sessions, then adjacent intervals, archive versus reserve, customer deactivation and release versus replay. Assert exact row/event counts, stable response recovery and rollback on a failing event or audit write. Verify new tables in the RLS inventory and parity with allowed roles.
- **Browser.** Reserve from the register, read after reload, reject a second overlapping attempt without losing the form, release and reserve again. Exercise a narrow dialog with keyboard, empty customer list and recoverable failure.

### References

[UX rental flow](../../../../planning-artifacts/ux-design-specification-phase-b.md#L416) · [Architecture §§9.3 and 14](../../../../planning-artifacts/architecture-phase-b.md#L718) · [Current capability helper](../../../../../src/server/authz/require-capability.ts).

## Dev Agent Record

Preparation used gpt-6.3-astra High. Implementation, review, test counts, revision, changed-file list and delivery evidence remain unrecorded. The implementation author supplies the verified review order under [the project convention](../../../../../docs/process/review-order.md).
