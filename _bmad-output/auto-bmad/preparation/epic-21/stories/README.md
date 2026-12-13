# Epic 21 · Rentals · draft story index

**Preparation only.** The [13 December owner decision](../owner-decision.md) permits early E21 only and settles D1–D5. These drafts expand FR110 under that exception. They have no effect on sprint registration, permissions, claims, activation or readiness. Baseline `9bd8c277c23fc133c6e0060269fca8adc127c469` includes the E20 Documents destination and a pending `rentals` module. The [checkpoint assessment](../readiness.md), [proposed shared contract](../contract.md) and [terminology record](../oracle.md) travel with all five drafts.

## Scope and order

| Draft | Use case and parity source | Proposed incremental database footprint |
| --- | --- | --- |
| [21.1 · Rentals activation and item register](21-1-rentals-activation-and-item-register.md) | P39 · list, detail, archive and duplicate | Activate E21 with `rental_items` |
| [21.2 · Quick rental](21-2-quick-rental.md) | P39 · reserve a single item from the list | Add `rental_orders`, `rental_order_lines`, `rental_order_events` |
| [21.3 · Grouped orders and lifecycle](21-3-grouped-orders-and-lifecycle.md) | P39 · reserve a group, issue and return by line or order | Extend transition and event rules on those tables |
| [21.4 · Delivery notes and return PDFs](21-4-delivery-notes-and-return-pdfs.md) | P39 · produce both event-bound documents | Enroll `rental_order` in the shared file model and Documents |
| [21.5 · History, availability and billing records](21-5-history-availability-and-billing-records.md) | P39/P40 · item history, availability and rental source records | Add `rental_billing_records` and reconcile prior E21 returns |

**21.6 is void.** The 2026-07-20 parallel-run cutover decision in [the Epic 21 candidates](../../../../planning-artifacts/epics-phase-b.md#L1687) explicitly prohibits creating a Lovable migration story. The six-candidate sprint comment and historical N-1 wording do not reinstate it. New product schema migrations and reconciliation of this application's own events remain distinct work.

## Entry and ownership

1. Recheck [PRD FR110 and AC-B2-1/8](../../../../planning-artifacts/prd-phase-b.md#L507), PB-D10, the recorded checkpoint outcome, approved expansion, authorization and exact merged dependencies at admission. E20's earlier exception covers FR109 alone. The E21 decision preserves normal B1b exit and the remaining B2 checkpoint. Require independent review, verified dependencies and ownership. Escalate actual conflicts before adoption.
2. Keep the product slices sequential. Use the qualified merged predecessor and preserve all previous behaviors. Check E11 authority and E13 readiness. The owner excluded job links and notifications. E21 emits no email, category, background scan or notification success. A changed outcome needs approved producer, audience and failure semantics first.
3. Keep each slice usable independently with the next slice absent. Re-read the actual updated files and compare the current schema, grants, consumers, input validation and test allocations before coding. Candidate file paths describe likely integration points only. Follow [model routing](../../../../../docs/process/agent-model-routing.md) with High for sensitive implementation and independent sensitive review. Follow the selected authorization, write scope and publication route separately.
4. Keep rental stock independent from E22 equipment, assignments, QR, faults, mileage and service. E26 will consume eligible source snapshots. No basis assembly, approvals of bases, export, invoicing, provider synchronization, public links or additional Phase C flows enter E21.

## Common acceptance contract

- **Authority.** Resolve tenant, current active membership and actor from the authenticated request. Pair each matrix grant with its PostgreSQL predicate, enforce same-tenant composite references and deny unapproved direct mutations. Resolve applicable field, customer and file authority at use. Return a generic denial without foreign IDs, counts or values. Do not send sensitive fields to unauthorized roles. Never use a client service role. Record attributed domain/audit evidence atomically with sensitive mutations.
- **Consistency.** Validate typed input server-side. Bind mutation identity to tenant, actor, action and canonical input. Recheck authority before replay. A repeat with identical input reconciles the original result, a changed payload conflicts, and stale versions require review. Persist no partial transitions on rejection. Protect idempotency and expected state in the database even across sessions. Preserve historical facts through later edits and archive.
- **Interaction.** Follow [DESIGN](../../../../planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/DESIGN.md), [EXPERIENCE](../../../../planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/EXPERIENCE.md), the [E21 crosswalk](../../../../planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/screen-state-crosswalk.md#L72) and ADR-B009. Use Swedish labels, visible keyboard focus and status text, associated validation and focus restoration. Preserve identity on narrow screens. Handle loading, empty, unavailable, stale, submitting, denied/revoked and confirmed states distinctly. Retain safe unsent input only in the current context. Reconcile unknown outcomes before explicit retry. No offline queue or unconfirmed success.

## Required future evidence

1. Map each criterion to focused unit, database and browser checks using the [project TEA route](../../../../../docs/process/development-completion-policy.md). Capture observed failures before implementation and verify the completed paths after. Test two tenants, authorized and denied roles, inactive membership, anonymous access, forged references, unsupported direct writes, rollback and concurrent requests with independent real sessions. Check matrix parity, manifest derivations and the H4 inventory for every added table.
2. On isolated resources under [local setup](../../../../../docs/process/local-setup.md), record applicable lint, typecheck, production build, unit tests, full required integration/RLS with `SUPABASE_TEST_REQUIRED=1`, recovery-storage checks and exact executed/skipped counts. Never test against demo or production. Record failures and unexecuted suites separately.
3. Run each essential journey through Playwright's production server. Follow [the frontend gate](../../../../../docs/quality/frontend-quality-gate.md) on the candidate revision at desktop and connected 360×640, including applicable state captures and affected shared consumers. Obtain independent image review or explicit authenticated owner acceptance, plus owner acceptance for initial screens, foundations and reference changes. Verify the frontend PR label when publication is authorized.
4. Record the actual reviewed diff, independent review and delivery evidence through the project completion gate. Track exhaustive device and release validation separately, with evidence, owner and next action. These drafts provide no runtime evidence, acceptance, merge, deployment or release approval.

## Source hierarchy

[Phase B epics, lines 1687–1696](../../../../planning-artifacts/epics-phase-b.md#L1687) define numbering. [PRD P39–P40](../../../../planning-artifacts/prd-phase-b.md#L231) and [Phase B UX](../../../../planning-artifacts/ux-design-specification-phase-b.md#L416) define visible scope. [Architecture §§3.3–3.6, 7.3, 9.3, 12, 12A, 13–14](../../../../planning-artifacts/architecture-phase-b.md) governs authority, data, money, files and commands. The [E20 activation precedent](../../../../implementation-artifacts/spec-20-1-documents-activation-and-source-authorized-aggregation.md) documents the selected-link boundary. The [project context](../../../../project-context.md) applies subject to later owner decisions and current source. No live legacy observation is claimed.

## Proposed canonical insert for the Epic 21 planning section

Use the following headings and backlog keys together after review. The [expanded requirements](../readiness.md) and each draft's numbered criteria define their scope. No sixth heading is eligible.

### Story 21.1: Rentals activation and item register

Canonical backlog key: `21-1-rentals-activation-and-item-register`. FR110-1 · P39 · [21.1 acceptance criteria](21-1-rentals-activation-and-item-register.md#acceptance-criteria). Activate Rentals and protect the register, rate, archive and duplicate actions.

### Story 21.2: Quick rental

Canonical backlog key: `21-2-quick-rental`. FR110-2 · P39 · [21.2 acceptance criteria](21-2-quick-rental.md#acceptance-criteria). Reserve one active item for a customer and period with frozen terms and atomic conflict checks.

### Story 21.3: Grouped orders and lifecycle

Canonical backlog key: `21-3-grouped-orders-and-lifecycle`. FR110-3 · P39 · [21.3 acceptance criteria](21-3-grouped-orders-and-lifecycle.md#acceptance-criteria). Reserve and issue a group, release before issue and record item or whole-order returns exactly once.

### Story 21.4: Delivery notes and return PDFs

Canonical backlog key: `21-4-delivery-notes-and-return-pdfs`. FR110-4 · P39 · [21.4 acceptance criteria](21-4-delivery-notes-and-return-pdfs.md#acceptance-criteria). Generate and retrieve private, recoverable delivery and return documents from confirmed events.

### Story 21.5: History, availability and billing records

Canonical backlog key: `21-5-history-availability-and-billing-records`. FR110-5 · P39/P40 · [21.5 acceptance criteria](21-5-history-availability-and-billing-records.md#acceptance-criteria). Show item history and availability and retain one immutable source per returned line for E26.
