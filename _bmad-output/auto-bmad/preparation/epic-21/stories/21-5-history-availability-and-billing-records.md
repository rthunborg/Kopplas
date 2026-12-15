---
status: draft
type: feature
created: "2026-12-13"
story_id: "21.5"
canonical_story_key: "21-5-history-availability-and-billing-records"
epic: E21
title: "History, availability and billing records"
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
implementation_authorized: false
---

# Story 21.5 — History, availability and billing records

**Draft for review · FR110-5.** The [owner decision](../owner-decision.md) settles sequencing and product rules. Apply the [entry and evidence requirements](README.md), [checkpoint assessment](../readiness.md), [technical contract](../contract.md) and [Swedish vocabulary](../oracle.md). Technical details remain subject to independent review and admission.

## Story

As a rental coordinator, I want to see when each item can be promised, inspect its history and verify the charge from each return, so future billing can use the agreed terms exactly once.

**Entry.** Require the merged [21.4 document surface](21-4-delivery-notes-and-return-pdfs.md), the [21.3 return and approval facts](21-3-grouped-orders-and-lifecycle.md), shared money rules and reviewed D1–D5 source contract. E26 is a future consumer. The rental workflow must function while Billing remains pending.

## Acceptance Criteria

1. **Item history.** Given a permitted active or archived item, its history tab lists only its reservation, release, issue, return and applicable dispute facts with event time, affected order, permitted context and safe document navigation. Use stable event-time and ID ordering across pages. Duplicate items start without inherited history. A partial return appears only on the returned item's timeline. No third-party activity is exposed through rows, totals or paging.
2. **Availability.** For the requested Stockholm date interval, use the same validated dates, occupancy rules and current stock facts as 21.2–21.3. Show reserved, out, overdue, archived and available conditions in words. Returning one item frees only that item subject to other claims. An overdue handout blocks further issue. Never infer availability from failed reads or a missing page. Revalidate on save even when a prior read said available.
3. **One source per returned line.** An authorized confirmed return saves one immutable economic record per affected line in the same transaction as the return, approval, event and audit. A group return may share an event but never a billing identity. Preserve one stable source on replay. A prior 21.3/21.4 return with complete approval evidence produces the same result during upgrade. A reservation, release, unreturned item, PDF retry or copied item creates no source. Missing provenance must be reported and withheld from eligibility.
4. **Terms and holds.** Freeze the planned day count, description and daily ex-VAT rate from the reservation. Use integer öre with zero discount and no early or late adjustment. At 12,345 öre per day, 28–30 March 2026 yields 24,690 öre per line. A later rate change cannot reprice it. Show `väntar på underlag` until consumed, with a separate visible hold when disputed. An audited hold blocks eligibility while preserving the original return and approval. No automatic reversal or duplicate replacement.
5. **Handoff only.** Require `Rentals.View`, `Rentals.ViewBilling` and applicable price entitlement for monetary views. Only approved, undisputed, unclaimed and uninvoiced sources may be considered by E26. Provide stable source facts without inventing account or tax defaults. No E21 basis assembly, consumption command, lock, export, invoicing, provider integration, job link or new Ekonomi access. No consumed status without an authoritative consumption fact.

## Tasks / Subtasks

- [ ] **AC1–2** — Add tenant-filtered, bounded reads in `src/server/read-models/` and item history/period views in `src/app/(app)/rentals/` and `src/components/rentals/`. Reuse order/event links, the shared availability predicate, customer visibility and current Documents authorization. Distinguish initial empty, incomplete, denied, retry and stale states.
- [ ] **AC3–4** — Enroll `rental_billing_records` with its first forward migration, matrix, sensitive-field rows, RLS and H4 coverage. Enforce unique tenant/line identity and exact tenant/order/line/event membership. Preserve immutable economics and derive holds from audited facts. Upgrade the 21.3 return transaction and reconcile earlier Kopplas events under the same uniqueness guard, covering concurrent cutover writes without a gap.
- [ ] **AC3–5** — Implement a typed projection under `src/features/rentals/` backed by checked server reads. Freeze approved terms, validate `isOreAmount`, `lineNetOre` and `sumOre` bounds, and fail closed on missing source evidence. Do not copy stale display totals or accept browser-calculated amounts.
- [ ] **AC1–5** — Verify fresh and incremental installations, database integrity, source fixtures, operator journeys and the [shared gate](README.md#required-future-evidence).

## Dev Notes

Use [contract §5](../contract.md#5-hand-billing-facts-to-e26) as the proposed interface. Supply tenant, `sourceType = rental`, stable billing record ID, customer, order, line and return event IDs, description, start and exclusive end, quantity, day unit, ex-VAT unit price in öre, zero discount, net öre, approval actor/time and dispute state. Physical timestamps never replace the agreed service period.

E26 validates VAT type/rate, deduction classification, account, project and cost center, including dimension applicability, before inclusion. It owns versioned copy-by-value basis lines and the database claim on tenant/type/source ID, atomically with line creation. It must recheck approval, hold and consumption under lock. A contract fixture in E21 cannot prove that future transaction. Preserve document-level category VAT under §12A and leave invoice calculations to the approved consumer.

## Verification

- **Unit and golden.** Cover adjacent dates, clock changes, early/late returns, stale item rates, overflow, zero discount, partial group totals, held or incomplete approval and source projection with no invented tax data. Check failure, authorized and withheld DTOs.
- **Integration.** Upgrade from prior single and group returns. Race reconciliation with a new return and same-key retry. Assert one stable row per line with exact event membership, no cross-tenant exposure, protected frozen amounts and preserved holds. Fail the billing insert and verify no partial return. Confirm source counts against committed returned lines and report every gap.
- **Browser.** Inspect an archived history, a fresh duplicate, a partially returned group, a blocked overdue pickup and a held charge. Reload after a rate change and confirm the original displayed amount. Verify recovery from an availability failure and absence of billing actions.

### References

[P39–P40](../../../../planning-artifacts/prd-phase-b.md#L231) · [N-5 source contract](../../../../planning-artifacts/architecture-phase-b.md#L376) · [Money §12A](../../../../planning-artifacts/architecture-phase-b.md#L825) · [E26 ownership](../../../../planning-artifacts/epics-phase-b.md#L1738).

## Dev Agent Record

Preparation used gpt-6.3-astra High. Implementation, review, test counts, revision, changed-file list and delivery evidence remain unrecorded. The implementation author supplies the verified review order under [the project convention](../../../../../docs/process/review-order.md).
