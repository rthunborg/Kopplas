---
title: "Gruppförteckning, bulk edit, duplicate and print/PDF"
type: feature
created: "2026-12-13"
status: draft
review_loop_iteration: 0
story_id: "24.2"
canonical_story_key: 24-2-gruppforteckning-bulk-edit-duplicate-and-print-pdf
epic: E24
wave: B2
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
owner_scope_approved: true
implementation_authorized: false
depends_on:
  - 24-1-panels-activation-and-register-detail
context:
  - AGENTS.md
  - _bmad-output/auto-bmad/preparation/epic-24/owner-decision.md
  - _bmad-output/planning-artifacts/epic-24-electrical-panels/checkpoint.md
  - _bmad-output/planning-artifacts/epic-24-electrical-panels/spec-24-1-panels-activation-and-register-detail.md
  - docs/process/agent-workflow.md
  - docs/quality/frontend-quality-gate.md
---

# Story 24.2 · Edit, duplicate and print a circuit schedule

**Draft · [Product scope approved](../../auto-bmad/preparation/epic-24/owner-decision.md) on December 13. Implementation admission remains pending.** FR115 C–F, P45, NFR42–44/53. Require qualified, integrated 24.1 including actual schema, authority, revision, receipt and audit contracts. Reconfirm the current integration base, the independent E20 and E21 sequencing decisions, the approved E24 exception and amendments to epics Rules 5–6 and architecture §§9.3/14 before dispatch. Require independent High review of the specific 24.2 SQL signatures, grants and shared audit guard extension.

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

As an authorized project manager, I can maintain the ordered groups and manually recorded RCD information for one panel, apply a change to selected groups and print a legible schedule from the saved version.

## Boundaries & Constraints

**Always.** Require current tenant membership and `Panels.View` on the live parent for every read. Require `Panels.Edit` for writes and `Panels.Export` for either output. Only the approved tenant Admin and Projektledare roles grant access. All other roles alone and unrelated job assignments confer no rights. Preserve the accepted 24.1 boundary and generic denial.

**Scope and gates.** The [checkpoint](checkpoint.md) covers the approved manual schedule, bulk editing, within-schedule row duplication and private A4 PDF. Keep whole-panel cloning, extra electrical fields, retained output and unrequested external formats outside this scope. Require current story authority, reviewed shared SQL custody and fresh assignment before implementation.

**Never.** No new manifest surface, cross-panel import or move, AI, image extraction, calculation or safety advice, public PDF link, stored artifact, background job, offline replay, attachment or hard delete. No 24.3 or legacy data transfer.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected behavior | Failure handling |
| --- | --- | --- | --- |
| Single edit | Live parent, expected revision, existing row ID or explicit new row | Update the addressed row or append with fresh identity. Preserve order and optional blanks. | Reject control characters, unsupported glyphs, excessive lengths or a duplicate designation. Identify the cell. |
| Bulk change | Explicit unique selected IDs, nonempty allowlisted patch | Omitted fields stay unchanged. Explicit clear sets null. Apply to selected rows only. | Reject empty or duplicate selections, unknown keys, mixed parents and stale IDs as one failed operation. |
| Duplicate | Selected rows and fresh designations | Copy editable values in source order at the end with new IDs. Originals unchanged. | Require distinct targets before save. Collision or stale source rolls back the batch. |
| Print/download | Authorized saved revision and complete ordered rows | Same printable PDF content for both actions. | Empty, unsaved, stale or failed read has no successful export. Distinguish correction, reload and retry. |

</frozen-after-approval>

## Code Map

- Extend `src/app/(app)/panels/[panelId]/page.tsx`, `src/components/panels/` and `src/features/panels/` with the schedule, row editor, selection and typed actions.
- Extend `src/server/read-models/panels.ts`, `src/server/commands/panels/` and `src/server/commands/envelope.ts`. Add a forward-only `supabase/migrations/*_panel_schedule.sql` for child RLS and checked mutations. Update exact policy and H4 fixtures.
- New authenticated `src/app/(app)/panels/[panelId]/pdf/route.ts` and `src/server/panel-pdf/`. Use the existing pinned server-only `pdf-lib` and deterministic rendering precedent in `src/server/quote-pdf/render.ts`. Keep quote logic and its provenance independent.

## Tasks & Acceptance

- [ ] **AC1 — Round-trip.** Enable child reads only through current authorized tenant and live parent. Reopen saved rows by positive position. Require trimmed unique `Grupp` (1–32). Allow nullable `Betjänar` (120), `Säkring (A)` (24), `Ledningsarea (mm²)` (24), `Jordfelsbrytare (JFB)` (40) and `Märkutlösningsström (mA)` (24). Enforce single-line printable text at input and persistence. Preserve leading zeroes, commas, RCD blanks and explicit values. No electrical inference.
- [ ] **AC2 — Selection.** Show selected count, explicit deselection, `Massredigera` and `Duplicera`. Bulk edits allow only the five optional fields with independent keep/set/clear controls. Preview selected changes. Require new group designations for copies. Cancel leaves persisted data unchanged. Reset stale selection after parent, revision or authorization changes.
- [ ] **AC3 — Atomicity.** Bind `panel.schedule.save`, `panel.schedule.bulk` and `panel.schedule.duplicate` to Edit. Lock authority and parent consistently with 24.1, validate the entire selection, expected revision and proposed final rows in SQL. Serialize append positions. Commit all rows, one parent revision increment and one safe audit together. Use the [protected receipt](checkpoint.md#checked-writer-contract) below. Reauthorize before exact replay and reject mismatched reuse before mutation. No direct end-user DML. Any failure leaves all rows and version intact.
- [ ] **AC4 — Output.** `Skriv ut` opens inline and `Ladda ned PDF` downloads via a fresh authenticated request. Independently authorize the handler, never trust submitted row contents. Read one coherent current snapshot matching the requested revision. Recheck access and currentness before release. Generate privately with no shared cache or persistent file. After rendering, record only a checked export authorization. No event attests generation, delivery or printing. Discard all bytes on incomplete read, rendering, authorization or audit failure.
- [ ] **AC5 — Interaction.** Provide keyboard-operable inputs, row/column labels, visible focus, announced errors and selected counts, connected 360×640 card editing with the same actions, and explicit retry preserving transient unsent values. Only report saved after commit. Conflict requires review and reload before resubmission. Never silently replace edits or render unsaved data as current.

### Required write and export boundaries

1. Use only `public.panel_schedule_save`, `public.panel_schedule_bulk` and `public.panel_schedule_duplicate` with checkpoint signatures. Keep 24.1 authenticated-only DEFINER wrappers, private INVOKER logic, least-privilege owner, empty search path and qualified references. Derive `auth.uid()`, acquire tenant gate, membership and ordered role locks, then parent and affected children by ID. Recheck current View, Edit and live ancestry under lock.
2. Match only a DB-protected non-null `audit_events.panel_command_id` within tenant, actor and operation. Bind normalized target, expected revision, field presence/clear semantics, selected IDs and source-to-copy mapping in the canonical digest. Exact replay returns original IDs, revision and count even after a later edit. Changed reuse fails. Enforce final uniqueness and one SQL audit in the same commit, with no second envelope audit. Ordinary audit text and metadata carry no replay authority.
3. Read one complete ordered aggregate with header, all printable rows, revision, count and digest. Verify completeness before rendering in memory. Before sending any bytes, call the [export authorization wrapper](checkpoint.md#export-authorization-and-proof) `public.panel_export_authorize` with a fresh attempt ID. Under the established lock order, recheck View, Export, live ancestry, current revision, count and snapshot digest. Commit only `panel.export.authorized` with the protected marker, actor, parent, revision and count. Reject replayed attempts. Keep the revision unchanged. An authenticated direct call can establish authorization alone.

## Spec Change Log

2026-12-13 · Round 1 amendments bind replay to protected outcomes and narrow the export audit to checked permission. The targeted preparation review closed these draft findings. Initial preparation only. No runtime, PDF or visual evidence claimed.

2026-12-13 · Recorded the three approved scope choices. The [E24 architecture amendment](../architecture-phase-b.md#e24-checked-panel-operations) specifies the planned writer and audit controls. Final review and current-base admission remain separate.

## Design Notes

Use a dense semantic table with labelled inputs on desktop and a full-screen row editor on phone, 44 px controls and 48 px primary field actions. Keep a meaningful empty state with `Lägg till grupp`. Use Swedish labels from the UX and proposed RCD expansion. October 15 policy replaces historic oracle checks with documented design rationale.

Use landscape orientation for the approved A4 output to give the six columns room. Repeat panel designation, location, `Gruppförteckning`, column headings with units and page numbering. Wrap long text, keep each row together, repeat headers across page breaks and display a dash for null. No clipped glyphs, form controls, internal IDs or hidden metadata. Never silently drop rows.

## Verification

1. Test the I/O matrix, server and DB validation parity, two tenants, each seed role, direct RPC and handler denial, revocation, archived ancestry, cross-parent IDs, duplicate command IDs, concurrent append/edit, stale revisions, partial read and forced audit rollback. Include a multipage synthetic PDF fixture with ÅÄÖ, mm², long words and blank RCD. Compare parsed output to every persisted row in order using a fixture larger than one normal page. Verify page breaks. Test same-key impersonation by an ordinary historical audit, two concurrent duplicates, changed source mapping, exact replay after later edits and denied replay after revocation. Test direct-call rejection of generation claims, reordered or truncated snapshots, revision or authorization changes after rendering, reused authorization and audit failure. Verify zero bytes released on every failure.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm build`, bundle/service-role containment, isolated full `pnpm test:int` with `SUPABASE_TEST_REQUIRED=1` and required recovery-storage checks. Record actual executed/skipped counts. Never use demo.
3. Production-server Playwright smoke in proposed `tests/e2e/panels/schedule.e2e.spec.ts` covers edit, bulk, duplicate, retry, reload, keyboard, phone and both output paths. Require revision-bound 1440×900 and 360×640 captures of finished, loading, empty, error, selection, stale and denied states, independent image review or explicit manual acceptance and owner acceptance for new references. Require independent High review, actual implementation-author review order and completion gate. Track exhaustive device and physical printer checks separately from development completion.
