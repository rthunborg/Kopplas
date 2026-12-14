# Epic 21 · Rentals | Owner checkpoint

**Early sequencing approved for 21.1–21.5 only.** The [13 December decision](owner-decision.md) settles D1–D5. Independent review, verified dependencies and ownership remain open until evidenced. At preparation baseline `9bd8c277c23fc133c6e0060269fca8adc127c469`, FR110 was coarse and Rentals pending. This checkpoint and [technical proposal](contract.md) grant no assignment, activation, merge, deployment or release.

## 1. Apply the bounded sequencing decision

The normal route is the recorded B1b → B2 checkpoint. [PRD PB-D10, AC-B1b-1–8 and AC-B2-8](../../../planning-artifacts/prd-phase-b.md) and [Cross-Epic Rule 6](../../../planning-artifacts/epics-phase-b.md#cross-epic-delivery-rules-binding-on-every-phase-b-story) require a mini-retrospective, next-wave revalidation, expansion of coarse requirements, full stories and re-estimation as needed. Finalize B2 schema under [architecture §9.3](../../../planning-artifacts/architecture-phase-b.md) and record checkpoint outcomes.

At the baseline, the [October sequencing decision](../../../planning-artifacts/sprint-change-proposal-2026-10-07.md) and [Documents exception](../../../planning-artifacts/early-b2-documents-checkpoint-2026-10-07.md) cover E20/FR109 alone. [Sprint status](../../../implementation-artifacts/sprint-status.yaml) records E14–16 and E20 done, E17–18 backlog, E19 in progress with 19.2 outstanding, E21 backlog without story keys. Job economy, field completion, money evidence and the remaining dashboard therefore lack B1b exit proof here. A terminal-job prerequisite on main does not establish E17 completion. Reconcile any newer Coordinator records before admission.

**2026-12-13 update.** The separate [E21 amendment](owner-decision.md) permits early sequencing of FR110 only. The PRD, epics and architecture carry the dated amendment. Preserve B1b acceptance and the regular checkpoint for FR111–118. Require recorded FR110 expansion, schema and UX disposition, reviewed full stories, dependency and effort reassessment and explicit eligibility before dispatch. The Coordinator owns shared updates, sprint keys, claims and admission. No general B2 exception follows.

## 2. Preserve the six original planning slots

[PRD §6 P39–P40 and FR110](../../../planning-artifacts/prd-phase-b.md), [E21 original candidates](../../../planning-artifacts/epics-phase-b.md#L1688) and the [historical inventory](../../../../docs/oracle/initial-system-audit-2026-06-01.md#rentals) bound the work. The inventory includes returns by item and by order. The following candidate wording is retained for traceability.

| Slot | Original candidate | Scope |
| --- | --- | --- |
| 21.1 | Rentals activation + item register (list/detail/archive/duplicate). | P39 |
| 21.2 | `Snabbuthyrning` fast-path flow. | P39 |
| 21.3 | Rental orders (incl. grouped) with lifecycle (reserved → out → returned). | P39 |
| 21.4 | Delivery notes + return flows producing PDF documents (`Följesedel`, `Retur`). | P39 |
| 21.5 | Rental history, item availability views, and rental billing records ("väntar på underlag" until E26 consumes). | P39/P40 |
| 21.6 | Rentals data migration — **VOID (owner decision 2026-07-20: no Lovable→app data migration; parallel-run cutover). Do not create this story.** | Closed |

[Owner answers 8.1, 8.2 and N-1](../../../planning-artifacts/owner-signoff-questions.md#L223), PRD §11 and Cross-Epic Rule 4 settle the stale sprint comment, NFR52/AC-B2-7 import references and local N-1 note. Existing jobs finish in the old system and new work starts in Kopplas. No import, migration-classification checkpoint, sixth key or replacement feature. Forward schema changes and golden tests still apply.

## 3. Separate established UX from product choices

[UX annex lines 29–37, 103, 416 and 497](../../../planning-artifacts/ux-design-specification-phase-b.md), [design authority](../../../planning-artifacts/design-transition-2026-10-23/authority-crosswalk.md) and the [screen crosswalk](../../../planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/screen-state-crosswalk.md) apply together. DESIGN governs appearance, EXPERIENCE shared interaction and the annex detailed behavior. The `tillgangar` prototype groups several future modules and grants none of their functionality. Use `Resurser → Uthyrning`, `/rentals`, list/detail, `Duplicera`, a list dialog for item + kund + period, per-item history and the defined Swedish document/status terms.

The [terminology record](oracle.md) applies the 2026-10-15 decision and [agent workflow](../../../../docs/process/agent-workflow.md#L28). No legacy browsing or new parity evidence is required. Historical evidence does not settle inventory, pricing or authority. The [owner's 2026-12-13 answers](owner-decision.md) settle the following business rules. Technical details in the contract still require independent review.

| Decision | Approved rule |
| --- | --- |
| D1 · Stock and time | One independently bookable physical item per line. Use Europe/Stockholm calendar dates, start inclusive and end exclusive. Block overlap and overdue outstanding equipment without override. |
| D2 · Grouping and returns | One customer and period per order. Quick rental reserves one item. Issue the group together, then return one line or all remaining lines atomically. |
| D3 · Price and billing | Företagsadmin and Projektledare maintain daily rates in SEK excluding VAT. Freeze at reservation, use planned calendar days and apply no early/late adjustment. Authorized return approves one source per returned line. E26 resolves and validates tax and account mappings before inclusion. |
| D4 · Scope and links | Authorize active Företagsadmin and Projektledare within the tenant. Require an authorized customer. Omit a job link and notification fan-out. |
| D5 · Exceptions | Allow audited release of a whole reservation before issue. An overdue item blocks a later handout until actual return. Preserve issued/returned history, hold disputed sources out of billing and require an audited correction decision before re-use. No silent expiry, automatic reversal or destructive edit. |

### E21 sequencing amendment · 2026-12-13

> Under PB-D10 and AC-B2-8, E21/FR110 may proceed before full B1b exit under the owner's bounded amendment, subject to independent review, dependency revalidation and verified ownership. Record the FR110 expansion, design disposition, schema and sensitive review, story review, estimate and Coordinator admission. E21 remains B2. The E20 amendment remains unchanged. This decision closes no B1b obligation and grants no exception to FR111–118 or authority to merge or deploy. Retain the normal wave checkpoint for every outstanding obligation.

**Expanded FR110** — An authorized tenant user can maintain, duplicate and archive rental items, reserve one through Snabbuthyrning or multiple through an order, issue them, document delivery and item/order returns, inspect current availability and item history, and supply one attributable billing source per returned line to E26. Every write rechecks current authority and stock, preserves prior facts and reconciles retries. The following clauses map the approved rules to the story drafts.

| Clause | Observable outcome |
| --- | --- |
| FR110-1 · P39 · 21.1 | Activate only Rentals with a working register and detail, protected rate editing, independent duplicate identity, archival without history loss and role/tenant negatives. |
| FR110-2 · P39 · 21.2 | A valid customer, active item and period produce one persisted reservation with frozen terms. Reject a conflicting or stale request without a partial order. |
| FR110-3 · P39 · 21.3 | A group is reserved and issued as one unit. Release only before issue. Each confirmed return frees precisely the selected outstanding items, preserves the remainder and records source facts exactly once. |
| FR110-4 · P39 · 21.4 | Produce event-specific private Följesedel and Retur PDFs. Retry document failures without replaying fulfillment. Require current source authority for discovery and signed access. |
| FR110-5 · P39/P40 · 21.5 | Show tenant-scoped per-item availability/history and one immutable source per returned line, including earlier E21 returns. Show “väntar på underlag” until E26 consumption. Preserve holds, prevent duplicates and keep billing actions absent. |

**Re-estimate and revalidation** — Six historic slots become five usable vertical slices. Provisional engineering ranges are 3–5 person-days for 21.1, 4–6 for 21.2, 5–8 for 21.3, 4–7 for 21.4 and 4–6 for 21.5, or 20–32 person-days including focused tests and review. These planning estimates assume D1–D5, existing shared infrastructure and sequential delivery. External waiting and final release validation are excluded. Re-estimate if pooled stock, multi-period pricing, corrections, project restrictions or new storage authority changes the design. Recheck the following dependencies against the integrated revision and active claims at admission.

## 4. Check dependencies before any build

| Evidence at the baseline | Consequence |
| --- | --- |
| [Manifest](../../../../src/scope/manifest.ts), [role matrix](../../../../src/server/authz/permission-matrix.ts), [E13 registry](../../../../src/server/notifications/registry.ts) | E11 and E13 are active. Rentals has empty arrays, pending token `rental`, no matrix row or notification category. No current rental product route or schema was found. |
| [E14–15 scheduling](../../../../src/features/scheduling/types.ts), [E16 job scope](../../../../src/server/authz/job-command-scope.ts), [terminal guard](../../../../supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql) | People, booking conflicts, time reporting and the job workspace exist. They grant no stock reservations or rental access. D4 excludes job links, so the existing terminal guard and job status remain untouched. |
| [Documents source registry](../../../../src/server/read-models/document-sources.ts) and [E16 file policy precedent](../../../../supabase/migrations/20261020200000_e16_16_3_work_orders.sql) | E20 is active, aggregates existing entity files and validates every active owner. The new source needs end-to-end enrollment with its PDFs. |
| [E22 and E26 outlines](../../../planning-artifacts/epics-phase-b.md), [architecture §§7.3, 9.3, 13](../../../planning-artifacts/architecture-phase-b.md) | Assets and Billing are pending. Keep E22 assignments, QR, mileage and faults separate. E26 consumes E17/E21/E23 sources and owns assembly, locks and export. E32 owns later Customer 360 aggregation. |
| [Completion policy](../../../../docs/process/development-completion-policy.md) and [frontend gate](../../../../docs/quality/frontend-quality-gate.md) | A new sequential UI epic uses isolated main-target story PRs in source order. Recheck dependencies and ownership at each step. Frontend evidence and independent sensitive review remain required. No runtime, visual, merge or deployment outcome is claimed here. |

**Next action for the Coordinator** — verify independent review, current merged dependencies and ownership against the five [story drafts](stories/README.md) before implementation admission.
