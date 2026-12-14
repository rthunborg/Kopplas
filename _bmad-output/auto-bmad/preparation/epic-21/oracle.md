# Epic 21 Rentals terminology decisions

2026-12-13 · Preparation baseline `9bd8c277` · Stories 21.1–21.5

## Outcome

No live comparison or sign-in is required. The [2026-10-15 owner decision](../../../planning-artifacts/ux-design-specification-phase-b.md#current-design-authority--owner-decision-2026-10-15) and [agent workflow](../../../../docs/process/agent-workflow.md#L28) supersede legacy terminology checks. Browser inventory alone was checked. No legacy application was opened and no live behavior was verified.

## Owner-authorized design decisions

Carry these choices and rationale into the relevant stories before build. The authority is the existing Swedish UX specification and the owner's rule for resolving missing design details.

| Story | Decision | Rationale |
| --- | --- | --- |
| 21.1 | Use `Uthyrning` for the register and navigation under `Resurser`. | Matches the navigation entry and glossary. |
| 21.4 | Use `Följesedel` for the delivery note and its PDF heading. | Keeps the document name consistent from the order to the PDF. |
| 21.4 | Use `Retur` for the return flow and its PDF heading. | Distinguishes the return document from the delivery note without implying that opening the flow completes a return. |

The [UX specification](../../../planning-artifacts/ux-design-specification-phase-b.md) lines 103, 416 and 497 covers all three marked terms. The [epic outline](../../../planning-artifacts/epics-phase-b.md) lines 523–530 and 1687–1696 repeats the document labels. Preserve the UX's `Snabbuthyrning`, `Duplicera` and `väntar på underlag` in 21.2, 21.1 and 21.5 respectively. Line and adjustment terminology belongs to E26.

## Evidence and limits

The [June audit](../../../../docs/oracle/initial-system-audit-2026-06-01.md#rentals) used static review and lists register, duplication, quick rentals, grouped orders, delivery notes, item/order returns, history and billing support. It establishes historical inventory only. [Phase B PRD](../../../planning-artifacts/prd-phase-b.md) P39–P40 and FR110 define parity scope. The proposed UI, PDF behavior and billing handoff remain subject to story verification.

No outstanding terminology blocker. Escalate only material ambiguities such as the effect of an item return on a grouped order if approved requirements leave them unresolved. Keep sensitive lifecycle and billing decisions with High review. This record grants no implementation approval or activation. Story 21.6 remains void.