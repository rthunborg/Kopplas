---
status: draft
type: feature
created: "2026-12-13"
story_id: "21.3"
canonical_story_key: "21-3-grouped-orders-and-lifecycle"
epic: E21
title: "Grouped orders and lifecycle"
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
implementation_authorized: false
---

# Story 21.3 — Grouped orders and lifecycle

**Draft for review · FR110-3.** The [owner decision](../owner-decision.md) settles sequencing and product rules. Apply the [entry and evidence requirements](README.md), [checkpoint assessment](../readiness.md), [technical contract](../contract.md) and [Swedish vocabulary](../oracle.md). Technical details remain subject to independent review and admission.

## Story

As a rental coordinator, I want one order for a customer's equipment, so I can issue the group together and account for each item as it comes back.

**Entry.** Require the merged [21.2 reservation and release contract](21-2-quick-rental.md). Keep single-item orders operable without re-entry. Apply D1–D5 to every order and obtain independent High review of transition, authority, amount and audit rules. This story owns physical transitions and their facts. Documents and billing records arrive separately.

## Acceptance Criteria

1. **Reserve a group.** Given a customer, a shared Stockholm date interval and distinct active physical items, review each item, rate and planned charge before confirming. Reuse 21.2 for single or grouped reservation. Reject empty, repeated, foreign, stale or conflicting selections as one unit. No line can change customer or period independently. The order list and detail show stable references, status, period and line states for both entry paths.
2. **Issue or release.** From reserved, issue all lines together within the agreed window after rechecking current stock, actor, customer authority and order revision. An outstanding item blocks handout even after its planned end. Retain the later reservation and allow recheck after actual return. The alternative pre-issue release frees the whole group with audit. Exactly one of concurrent release and issue can win. Reject partial issue, release after issue and skipped or reversed states.
3. **Return by item or order.** Given an out order, `Retur` shows exactly one selected outstanding line or all remaining lines, item identifiers, planned service period, daily rate and charge. Explain that confirmation approves the displayed source for each returned line. Confirm once against the reviewed set. Actual return time is separate from billing dates. Return frees only those items. With one of two returned the order stays out and shows 1 of 2 returned. The final return closes it. Reject changed, mixed-order or repeated selections without charging or releasing twice.
4. **Preserve evidence.** Each successful issue or return atomically persists the affected line IDs, tenant/order identity, actor, server time, immutable customer display facts, item descriptions, planned periods, state changes and audit. For each authorized return also record approval actor/time, frozen rate, planned day count and net öre exactly once. Early or late return changes none of those amounts. Retain facts sufficient for 21.4 and 21.5 with no present dependency on a PDF or billing table.
5. **Protect exceptions.** A disputed charge receives an attributable hold against the affected source, remains excluded from billing and preserves the original issue, return and approval. No automatic reversal, stock change, price rewrite or release of a hold. Require an audited correction decision before re-use. On failed or uncertain commands, reconcile the original operation and show actual status. A permission change during confirmation or replay prevents further access.

## Tasks / Subtasks

- [ ] **AC1–3** — Extend the existing rental commands, order list/detail read models and order UI under `src/server/commands/rentals/`, `src/server/read-models/`, `src/app/(app)/rentals/` and `src/components/rentals/`. Support explicit group selection, focusable actions, line counts and review of the exact return set on connected mobile.
- [ ] **AC1–5** — Extend 21.2 by forward migration. Serialize on reviewed order revision and inventory in stable tenant/item order across all paths. Revalidate under lock and enforce legal line/order transitions, append-only facts and command-key uniqueness in the database. Preserve prior single orders. Keep `Rentals.ManageOrders` for reservation/release and require `Rentals.Fulfill` and authorized sales-price access for fulfillment and source confirmation. Apply current rental and source permissions to dispute actions.
- [ ] **AC3–5** — Freeze enough event data to render one issue document and one document for each return event without exposing economic fields to the renderer. Persist one approval per returned line even when several share one event. Use shared `lineNetOre` and `sumOre` validation. Preserve the earlier rate through register changes.
- [ ] **AC1–5** — Cover all transition edges, interleavings and error recovery below. Verify earlier reservation and archive tests alongside the [shared gate](README.md#required-future-evidence).

## Dev Notes

Keep a single order lifecycle. Derive partial progress from remaining lines. A release must remain distinguishable from a fulfilled return and produce no document or billing approval. Never mutate earlier event payloads to add a dispute or correction. Project timestamp, actor and event identity from server data. Avoid client loops over line commands and avoid coupling the commit to storage, E13 delivery, E22 assets or E26 availability.

## Verification

- **Unit.** Exercise each legal and forbidden transition, grouped total overflow, one-line and all-remaining selections, and a reviewed set changing during confirmation. Verify planned price across a Stockholm clock change, earlier/later physical returns and edits to the live rate.
- **Integration.** Reserve A+B and race B+C. Only one conflicting group commits. Race issue/release, single/all-remaining return, return/reissue, late revocation and same-key replays. With B overdue, block another B issue until return. Inject a final audit failure and verify complete rollback. Check event membership, source approval cardinality, active-stock archive denial and dispute history across tenants.
- **Browser.** Open a prior quick reservation, then issue a grouped order, return A, refresh, return the remainder and verify final status. Show a stale return recovery and a billing hold. No control promises a PDF or consumed basis.

### References

[Item and order return inventory](../../../../../docs/oracle/initial-system-audit-2026-06-01.md#rentals) · [UX lifecycle](../../../../planning-artifacts/ux-design-specification-phase-b.md#L416) · [Shared money](../../../../../src/lib/money/ore.ts) · [Architecture §14](../../../../planning-artifacts/architecture-phase-b.md#L992).

## Dev Agent Record

Preparation used gpt-6.3-astra High. Implementation, review, test counts, revision, changed-file list and delivery evidence remain unrecorded. The implementation author supplies the verified review order under [the project convention](../../../../../docs/process/review-order.md).
