---
title: "Panels activation and register/detail"
type: feature
created: "2026-12-13"
status: draft
review_loop_iteration: 0
story_id: "24.1"
canonical_story_key: 24-1-panels-activation-and-register-detail
epic: E24
wave: B2
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
owner_scope_approved: true
implementation_authorized: false
depends_on: []
context:
  - AGENTS.md
  - _bmad-output/auto-bmad/preparation/epic-24/owner-decision.md
  - _bmad-output/planning-artifacts/epic-24-electrical-panels/checkpoint.md
  - _bmad-output/planning-artifacts/architecture-phase-b.md
  - docs/process/agent-workflow.md
  - docs/quality/frontend-quality-gate.md
---

# Story 24.1 · Activate electrical panels and maintain the register

**Draft · [Product scope approved](../../auto-bmad/preparation/epic-24/owner-decision.md) on December 13. Implementation admission remains pending.** FR115 A/B/F, P45, FR67–68/129–130, AC-B2-1/8, NFR42–44/51/53. First E24 story. No hard E22 dependency. Current `panels` entry is pending. No legacy migration story exists.

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

As an authorized project manager, I can record an electrical panel, recognize it by designation and location and reopen the saved detail, so my team can maintain the correct schedule in 24.2.

## Boundaries & Constraints

**Always.** Bind reads and commands to fresh authenticated tenant context. `Panels.View`, `Panels.Create`, `Panels.Edit` and `Panels.Export` grant only `tenant_admin` and `projektledare`. Require View plus the relevant operation. Union active tenant roles and deny ungranted actions. Never infer a grant from the route, operator status or job leadership.

**Scope and gates.** The owner approved independent early E24 and manager-only access. This supersedes the older UX Montör entry. No job relationship is included. Preserve E20 and E21 when reconciling the [checkpoint](checkpoint.md) and actual canonical sources. Verify independent High review of epics Rules 5–6 and architecture §§9.3/14 amendments, approved story authority and exclusive ownership of shared SQL, audit and authority changes before implementation.

**Never.** No grid UI, export path, placeholder, job/CRM/asset linkage, QR, AI/image import, file owner, uploads, customer access, destructive lifecycle or offline queue. Keep 24.3 void under epics Rule 4.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected behavior | Failure handling |
| --- | --- | --- | --- |
| Create | `Beteckning` 1–80 and optional `Placering` ≤120 characters | Trim, store blank location as null, return new ID and revision 1. Labels may repeat. | Reject invalid or unknown fields. Preserve correctable input. |
| Edit | UUID, expected revision, editable text and command ID | Save only this live panel, increment once and show confirmed values. | Stale version prompts reload before reapplying. No silent overwrite. |
| Duplicate submission | Same actor, tenant, request ID and digest | Return original outcome after current authorization. | Changed payload rejects, failed audit rolls back. |
| Invalid or hidden ID | Missing, wrong tenant, inactive, archived, restricted or deleted | Same unavailable response without identity, labels or counts. | Genuine read failure offers retry. Clear stale tenant data on context change. |

</frozen-after-approval>

## Code Map

- `src/scope/manifest.ts`, `src/server/authz/permission-matrix.ts` and `src/server/commands/envelope.ts` own registration and command capability binding.
- `src/components/app-shell/nav-items.ts` and `AppShell.tsx` supply icon, label and grouping. Exercise `src/server/authz/phase-a-surface.ts` and `RouteAccessBoundary.tsx`.
- New `src/app/(app)/panels/` and `[panelId]/`, `src/components/panels/`, `src/features/panels/`, `src/server/read-models/panels.ts` and `src/server/commands/panels/` own this vertical slice.
- New ordered `supabase/migrations/*_panels_activation.sql`. Extend `tests/integration/rls/tenant-table-inventory.ts` fixtures and `migration-reset.int.test.ts` exact policy expectations.

## Tasks & Acceptance

- [ ] **AC1 — Activation.** Given an approved base, when the first schema/nav PR lands, `panels` becomes active with E24, B2, actual date, one `/panels` route requiring View and exactly `panels` and `panel_groups`. Add all matrix rows, H4 and per-role negatives together. Other surfaces remain empty. There is no panel deferred token to remove. Preserve unrelated derivations and landing routes.
- [ ] **AC2 — Data authority.** Create the [checkpoint schema](checkpoint.md#activation-and-authority-matrix) and field dictionary with forced RLS, explicit grants, immutable identity, composite tenant/parent FK, positive revision and ordered unique current groups. Deny direct user writes and all user access to groups until 24.2. Limit header SELECT to permitted live rows and display-safe columns. Exclude command receipts and lifecycle internals. Prove ACLs, helper restrictions and tenant isolation with real roles.
- [ ] **AC3 — Register and detail.** Given View, show only authorized headers, ordered by designation then stable ID. A bounded page offers deterministic continuation and a return path preserving list position. The same row opens by keyboard or touch. Empty, loading, read failure and unavailable detail are distinct. Authorized detail displays confirmed designation, location and revision. Keep operational audit private under the existing Admin-only audit policy. No history UI or expanded audit access.
- [ ] **AC4 — Commands.** Bind `panel.create` and `panel.edit` through `defineCommand`. Validate the matrix cases at command and DB boundaries. Use only the [checked writer contract](checkpoint.md#checked-writer-contract). No direct SQL authority from client input. Prove lost-response replay, two concurrent writers, membership revocation and rollback on audit failure.
- [ ] **AC5 — Connected UI.** Provide `Ny elcentral`, `Redigera`, `Spara` and `Avbryt` only when applicable. Retain transient unsent input across request failure, label it `Ej sparat` and allow explicit retry. Show success only after commit. Confirm dirty dismissal, restore focus, announce results and label errors. Cover desktop and 360×640.

### Required transaction contract

1. At implementation, `public.panel_create` and `public.panel_edit` use the checkpoint signatures, authenticated-only DEFINER wrappers and private INVOKER logic under a dedicated non-login, non-inheriting owner without RLS bypass. Pin an empty search path and qualify references. Deny direct DML, inherited execution and unauthorized helpers. Require only scoped SELECT/INSERT/UPDATE and lock privileges, with membership changes forbidden.
2. Derive `auth.uid()`. Take the tenant transaction gate before create or lookup, then actor membership and sorted role locks. Check View and operation permission, look up the protected key, lock the parent including an existing create result, and recheck current authority and live ancestry before replay. A new create gets a DB-generated ID.
3. Enroll a nullable `audit_events.panel_command_id uuid` without backfill. Guard the marker, `panel.*` namespace and panel target at insertion for the exclusive writer. Require a unique partial key over tenant, actor, command and non-null marker. SQL binds the normalized command, target, expected revision and submitted values to a canonical digest. An authorized exact replay returns original result IDs, revision and count before stale rejection. Changed reuse fails. Commit header, revision and one protected audit atomically. No second envelope audit or receipt in the panel header.

## Spec Change Log

2026-12-13 · Round 1 amendments address protected outcomes, private audit and independent E21 sequencing. The targeted preparation review closed these draft findings. Initial preparation only. No product implementation or evidence claimed.

2026-12-13 · Recorded the three approved scope choices. The [E24 architecture amendment](../architecture-phase-b.md#e24-checked-panel-operations) specifies the planned writer and audit controls. Final review and current-base admission remain separate.

## Design Notes

Use Swedish `Resurser → Elcentraler` per UX lines 106/499. Add an explicit shell section because unknown routes currently fall through to Dokument. Follow the shipped CRM list's lifecycle pattern, dense rows on desktop, stacked cards on phone and an accessible edit sheet with 44 px controls and 48 px primary field actions. The October 15 workflow decision supersedes historical oracle tasks. No legacy screen verified.

## Verification

1. Add matrix, manifest, route, command and validation units. Under `tests/integration/rls/` exercise two tenants, each seed role with both denied command and RLS negative, allowed positives, mixed roles, anonymous access, direct RPC, inactive membership, immutable IDs, child isolation, replay and transaction failure. Verify H4, policy enumeration, effective privileges and real lock behavior. A pre-activation same-key text/metadata event must neither satisfy nor obstruct a real command. Prove generic Admin and direct callers cannot forge the marker, changed payloads cannot reuse a key, concurrent create commits once, authorized replay after a later edit returns the original revision, and revocation suppresses replay. Preserve unrelated audit behavior and Admin-only reads.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm build`, containment checks and required full `pnpm test:int` with `SUPABASE_TEST_REQUIRED=1` on isolated infrastructure, plus required recovery-storage checks. Record actual counts and skips. Never test against demo.
3. Production-server Playwright smoke in proposed `tests/e2e/panels/register.e2e.spec.ts` covers create, reload, edit, retry, direct denial and nav regression. Supply revision-bound 1440×900 and 360×640 state captures including shared shell consumers, independent image review or explicit manual acceptance and owner acceptance for new references. Require independent High review, actual implementation-author review order, completion gate and qualified 24.1 merge before 24.2. Track remaining release checks separately.
