---
title: "Electrical panels | Early B2 checkpoint"
date: 2026-12-13
status: draft
scope: E24 / FR115 / P45
wave: B2
baseline_revision: 9bd8c277c23fc133c6e0060269fca8adc127c469
owner_scope_approved: true
implementation_authorized: false
---

# Epic 24 · Electrical panels

**Scope approved on December 13. Implementation remains pending.** The [direct owner decision](../../auto-bmad/preparation/epic-24/owner-decision.md) settles all three product choices. This planning packet grants no admission, path reservation, migration or release.

## Approved scope

1. **Sequence.** Keep E24 independent from E22 and authorize its own early B2 checkpoint for FR115/P45. No equipment assignment or public QR dependency.
2. **Access.** Only active Admin or Projektledare tenant roles grant access. This decision supersedes the Montör entry in the older UX table. No assigned-job exception.
3. **Manual deliverable.** Maintain a manual `Gruppförteckning` including RCD data, bulk editing and selected-row duplication within one schedule. Print or download a private A4 PDF. No AI, image import, whole-panel cloning, public link or retained file.

## Sequencing and integration

Preserve the October 7 E20/FR109 exception and the separate December 13 E21/FR110 decision for five Rentals stories with their own conditions. E24 retains the B2 tag. FR111–114 and FR116–118 keep the regular checkpoint along with the remaining B1b exit, retrospective, next-wave validation, re-estimation, schema, time-report and E26 work. No E19 completion follows.

Protected base `9bd8c277` records E20 alone. The E21 checkout carries separate changes to the PRD, epics and architecture. The E24 amendments apply independently. Reconcile both sets against the actual integration base and preserve each decision in either landing order. Keep the reserved UX and sprint files untouched until their owners can reconcile the older role and migration comments. See [coordination evidence](../../auto-bmad/preparation/epic-24/coordination.md).

## What the repository establishes

| Evidence at the recorded base | Consequence |
| --- | --- |
| [PRD](../prd-phase-b.md) §§5–6, FR115, FR129–130, AC-B2-1/8, §14 and [session](../phase-b-party-session-2026-07-18.md) PB-D4 | P45 covers manual register/detail, schedule, RCD, bulk edit, duplicate and print/PDF. P46 and all AI remain Phase C. The inventory label “Live” describes intended parity. |
| [Epics](../epics-phase-b.md) lines 44–54, 550–557 and 1719–1725 | No hard E22 dependency. Rule 4 and explicit 24.3 VOID supersede the generic N-1 notes and conditional AC-B2-7. The 2026-07-20 parallel-run cutover leaves existing work in the old system. **Never author, schedule or run 24.3.** |
| [Sprint](../../implementation-artifacts/sprint-status.yaml) lines 247–325, [E20 checkpoint](../early-b2-documents-checkpoint-2026-10-07.md), [lane handoff](../../../docs/process/phase-b-second-lane-handoff-2026-10-07.md) | Sprint lists E17/E18 backlog, E19 in progress, E20 done, E22/E24 backlog. The E24 “3 candidates” comment counts the void item. No E24 story rows. The October 7 amendment covers E20 alone on this base. The later Rentals decision is separate. Check current assignments separately. |
| [Manifest](../../../src/scope/manifest.ts) lines 338–348 and [architecture](../architecture-phase-b.md) §§3.3A–3.5, 5.5, 9.3, 12, 12B, 14 | E24 is pending with six empty surface arrays and no deferred file token. Only two outline tables. No approved public or file surface. E22 owns its own deferred asset token. |
| [Historical audit](../../../docs/oracle/initial-system-audit-2026-06-01.md) lines 127–134, 284, [UX](../ux-design-specification-phase-b.md) lines 106, 419, 499, §§6–11 and [workflow](../../../docs/process/agent-workflow.md) lines 28, 59–62 | Historical capability list and a CRM diagram edge supply no exact fields, grants or relationship contract. The 2026-10-15 decision supersedes earlier oracle checks. Use approved requirements, current components and accessibility rules. No browsing, sign-in or new oracle proof required. |

## FR115 expansion and design decisions

| ID | Testable contract | Story |
| --- | --- | --- |
| A | Activate only private `panels` with nav, matrix, two tenant tables and denial tests in one PR. | [24.1](spec-24-1-panels-activation-and-register-detail.md) AC1–2 |
| B | Find, create, open and edit a named panel and location. Persist once, protect against stale edits and expose only authorized metadata. | 24.1 AC3–5 |
| C | Edit and reopen ordered groups with explicit RCD data. Preserve blank values and row identity. | [24.2](spec-24-2-gruppforteckning-bulk-edit-duplicate-and-print-pdf.md) AC1 |
| D | Change or duplicate selected rows in one authorized revision. Never partially apply or repeat the operation. | 24.2 AC2–3 |
| E | Print/download the same saved schedule in Swedish, including all groups and RCD information, with legible page breaks. | 24.2 AC4 |
| F | Support keyboard and connected 360×640 use, explicit failure, transient drafts, retry and confirmed success. | Both AC5 |

**Vocabulary and provenance.** Use `Resurser → Elcentraler`, `/panels`, singular `Elcentral` and `Gruppförteckning` from the UX and PRD glossary. RCD means residual-current device. Use `Jordfelsbrytare (JFB)` for its manually recorded designation. The remaining labels, field bounds, page layout and copy interaction details implement the approved scope as design choices. They are not additional owner statements. Historical evidence does not establish exact wording, column set, units, numbering gaps, linked records, role grants, duplicated object, bulk clear semantics or printed layout. These differences are documented here for product review. No exact legacy comparison, electrical validation or standards certification is claimed.

**Proposed field dictionary.** Plain trimmed single-line text, Unicode character limits shared by UI, command and database. Reject control characters, unsupported print glyphs and overlength input explicitly. Never silently truncate. Blank optional fields persist as null and display as a dash on paper. Use literal text for user-entered designations and ratings to preserve leading zeroes, ranges, commas and unit notation without electrical inference.

| Entity | Visible fields in order | Rules |
| --- | --- | --- |
| `panels` | `Beteckning` (1–80), `Placering` (optional, 120) | Distinct UUID identity. Same label may recur in different places. No CRM or job FK proposed. |
| `panel_groups` | `Grupp` (1–32), `Betjänar` (120), `Säkring (A)` (24), `Ledningsarea (mm²)` (24), `Jordfelsbrytare (JFB)` (40), `Märkutlösningsström (mA)` (24) | Only group designation required. Trimmed designation unique per panel among current rows, case-sensitive. JFB and rating are independently optional. No default rating, recommended value, unit conversion or inferred protection. |

## Activation and authority matrix

The role boundary is owner-approved. The capability names and enrollment steps are its planned implementation. The default denial applies to unknown capabilities, inactive memberships, wrong tenants, anonymous callers and operator-only identities. For active memberships combine valid tenant roles by union. No job-only role supplies a global grant.

| Operation | Proposed matrix row under `panels` | Admin / Projektledare | Montör / Säljare / Ekonomi alone |
| --- | --- | --- | --- |
| Nav, register, detail, schedule | `Panels.View` | Current tenant only | Deny |
| Create header | View + `Panels.Create` | Allow | Deny |
| Edit header, add/edit/bulk-copy rows | View + `Panels.Edit` | Allow | Deny |
| Print or download | View + `Panels.Export` | Allow | Deny |
| Hard delete, publish, upload, share or administer access | None | Deny | Deny |

Record all rows at activation. Map `panel.create` and `panel.edit` in 24.1, then `panel.schedule.save`, `panel.schedule.bulk` and `panel.schedule.duplicate` in 24.2 to the matching rows in `src/server/commands/envelope.ts`. Export has a fresh server guard. Presenting an action is never authority. Verify the effective-permissions viewer and direct route checks against the same source.

**Assignment boundary.** The current `public.job_can_read` also grants leads in `supabase/migrations/20261019191746_e16_16_2_job_members.sql`. It cannot grant panel rights. Do not introduce a job selector or a job, CRM or asset dependency.

## Migration and transaction design

| Boundary | Proposed work and required proof |
| --- | --- |
| 24.1 activation | In `src/scope/manifest.ts` activate the existing B2 E24 entry with actual activation date, one `/panels` nav item requiring `Panels.View` and both tables. Leave other arrays empty. Extend `nav-items.ts` and `AppShell.tsx` together. The shell's current fallback groups unknown routes under Dokument. Register Resurser explicitly. Cover `phase-a-surface.ts`, `RouteAccessBoundary.tsx`, manifest × matrix coherence and landing regression. |
| Forward schema | One ordered migration creates both tables together, UUID IDs, tenant FKs, unique `(tenant_id,id)`, timestamps, immutable parent and tenant, §12B lifecycle fields for identifiable records, no hard delete. Header owns positive monotonic revision and label/location. The protected audit marker below is the sole replay source for all writes, including create. Child stores positive position, designation and the five optional fields, with composite `(tenant_id,panel_id)` FK, no cascade. Unique current positions and designations per parent. Index tenant/list order and parent/position. No public child access until 24.2. |
| ACL and RLS | Enable and force RLS on both. Explicit authenticated SELECT only for authorized live parents in 24.1, add authorized live child SELECT in 24.2. No direct end-user DML. Exclude archived, restricted and deleted ancestry. Deny anonymous access. Enumerate exact policies, owners, grants and routines in isolation tests. Register both in H4 including fixtures for child isolation even while closed. |
| 24.2 | Separate ordered migration for child authority, schedule operations and export authorization. No additional tables, persistent file, signed link, storage object or E20 owner. A retained file would require scope review and E20 owner/purpose/source integration. No legacy data migration. |

### Checked writer contract

**Engineering decision.** [Epics Rule 5](../epics-phase-b.md#cross-epic-delivery-rules-binding-on-every-phase-b-story) and [architecture §§9.3/14](../architecture-phase-b.md#e24-checked-panel-operations) specify the narrow wrapper exception and protected audit change for planned implementation. Require exclusive Coordinator custody of shared SQL, authority, audit, generated contracts and fixtures, plus independent High review of the final amendments and actual signatures, grants, policies, locks and existing callers. The [prior review](../../auto-bmad/preparation/epic-24/independent-review.md) closed the initial draft findings only.

1. **Entry points.** Expose only `public.panel_create` and `public.panel_edit` in 24.1, then `public.panel_schedule_save`, `public.panel_schedule_bulk` and `public.panel_schedule_duplicate` in 24.2. Each takes `(tenant uuid, command_id uuid, correlation_id uuid, panel_id uuid, expected_revision bigint, payload jsonb)`. Only create requires null panel ID and revision. The DB supplies the new ID. Each wrapper fixes one command from the matrix and returns only panel ID, affected row IDs, committed revision and count. The envelope validates capability and input. SQL owns the sole transactional audit. No application audit duplicate.
2. **Privileges.** Use authenticated-only `SECURITY DEFINER` wrappers owned by a dedicated `panels_writer` NOLOGIN NOINHERIT NOBYPASSRLS non-superuser with no table ownership or role membership path from application roles. Internal functions are private `SECURITY INVOKER`, executable only by this owner. Empty search path and qualified references throughout. Revoke PUBLIC, anonymous, service-role and inherited execution. Allow the writer only checked panel SELECT/INSERT/UPDATE, scoped receipt SELECT/INSERT, membership and role reads/locks and required helper execution. Give lock-only authority on membership records through minimum column privileges and RLS forbidding changes, prove actual locks work and DML fails. No general audit read, direct client writes, DELETE, grants to a service client or new ability to change roles.
3. **Order.** Derive actor from `auth.uid()`. Reject null identity or invalid inputs. Use the existing tenant transaction gate `pg_advisory_xact_lock(hashtextextended(tenant_id::text,0))` before any lookup for replay or create. Lock the actor's membership by ID then roles by membership ID and role FOR SHARE. Check fresh active membership, View and operation permission. Resolve any prior protected receipt within this scope. Lock the target parent then affected children by ID FOR UPDATE, including the recorded target on create replay. A new create has no parent lock yet. Recheck authority and current live ancestry under lock before disclosing anything. See [E16.2 ordering](../../../supabase/migrations/20261019191746_e16_16_2_job_members.sql#L91).
4. **Provenance.** Add only a nullable typed `panel_command_id uuid` without default or backfill to `public.audit_events`. A BEFORE INSERT invoker guard reserves `panel.*` commands/events, target type `panel` and any non-null marker to `current_user = panels_writer`. Require a non-null marker, matching active actor/tenant, fixed operation/event pair, panel target and closed safe metadata for the writer. Enforce this on every insertion path, including generic audit and privileged seed inserts. Keep append-only enforcement, existing Admin visibility and unrelated event behavior. Historical rows and ordinary metadata cannot set or substitute for this column. The [generic Admin RPC](../../../supabase/migrations/20261009091121_story_20_2_documents_lifecycle_origin_and_restore.sql#L254) currently protects Documents alone. No change to its signature or general audit reader is required.
5. **Replay.** Enforce a unique partial index on `(tenant_id,actor_user_id,command,panel_command_id) WHERE panel_command_id IS NOT NULL`. Mutations use their fixed command and `<command>.committed` event. SQL computes a versioned SHA-256 digest of normalized, unambiguous canonical input including actor, tenant, command, target (null on create), expected revision, field presence/clear semantics, selected IDs and source-to-copy mapping. Ignore correlation ID. Reject duplicate IDs before canonicalization. Store digest, original result IDs, committed revision and count in allowlisted metadata. Never store raw inputs or printable content. After renewed access, match the typed key and digest before stale rejection. Return the original result for an exact retry even after a later edit. Mismatched reuse fails without writes. For a new operation validate revision and every row, enforce final uniqueness, then commit changes, one revision and one protected receipt together. Any failure rolls back all effects.

### Export authorization and proof

Use a single authenticated read of the complete ordered live schedule at one revision, with the canonical header, all printable child values, database row count and snapshot digest. Return one aggregate to avoid page truncation. Fail on count, order or digest mismatch. Render in memory. Before releasing any bytes, call the dedicated `public.panel_export_authorize(tenant uuid, command_id uuid, correlation_id uuid, panel_id uuid, expected_revision bigint, expected_count bigint, expected_digest text)` under the same wrapper controls. Lock in the same order, recheck View and Export, live ancestry, revision, full count and digest. Require a fresh attempt ID and append only `panel.export` / `panel.export.authorized` with a protected marker, revision and count. Return authorization only after commit. Never replay a prior authorization for release. No revision increment. A direct RPC can establish current permission only. No caller can assert rendering, generation, delivery or printing. On any failure discard bytes and return a safe error.

### Required falsification tests

- Seed a pre-activation matching generic event and same-key metadata, then prove a real command succeeds once. Exercise generic Admin and direct inserts, reserved names, forged markers and unsupported success claims. Null-marker rows cannot satisfy, block or replace a legitimate request. Check unrelated audit writes, existing Documents protections and Admin-only reads still work.
- Exercise inherited privileges and policy enumeration, lock-only membership access and failed mutation, concurrent same-key create and duplicate, altered payload/target/revision, exact replay after later edits, role revocation, cross-tenant reuse and forced audit rollback. Assert the original IDs/count/revision, one committed audit and no partial writes.
- Compare rendered content to a database fixture larger than one normal page. Test truncation, changed order, generation error, revision change or revocation between render and authorization, replayed attempt and failed audit. A direct call can log only checked authorization. No failed path releases bytes.

## Proposed ownership and order

These are future write candidates. Before admission, resolve exact paths, migration versions, test files, active claims and mutable resource ownership on the actual integration base. No reservations made.

| Owner | Proposed responsibility | Shared collision points |
| --- | --- | --- |
| Coordinator | Canonical planning and sprint, pinning, scope and effort routing, admission, independent review, integration | Current worktrees, claims, migration order, isolated DB/ports, browser evidence and CI. Preserve active loops. |
| 24.1 author | `src/app/(app)/panels/`, `src/{features,components}/panels/`, `src/server/{commands/panels/,read-models/panels.ts}`, one new `supabase/migrations/*_panels_activation.sql` and tests | Manifest, nav and shell, permission matrix, envelope, shared audit marker, guard and index, membership lock privileges, generated DB contracts, H4, policy enumeration, audit and role tests. |
| 24.2 author | Integrated panel detail, grid, commands and read model, new `src/server/panel-pdf/`, authenticated panel PDF handler, `supabase/migrations/*_panel_schedule.sql` and tests | Same panel paths, command map, approved audit guard expansion for schedule and export, DB/ACL fixtures and test inventories. Reuse server-only `pdf-lib`, leave quote and Documents code untouched. |
| Independent reviewers | Scope and tests, High for authority, transaction semantics and SQL, frontend evidence per policy | Review actual diff and approved assumptions. No self-certification. |

Use the [sequential UI strategy](../../../.agents/skills/auto-bmad/references/sequential-pr-strategy.md) for a fresh approved run. Each story would have its own main-target PR and verified `agent-fix` label. Require integrated, qualified 24.1 before 24.2. Follow [model routing](../../../docs/process/agent-model-routing.md), [development completion](../../../docs/process/development-completion-policy.md) and [frontend acceptance](../../../docs/quality/frontend-quality-gate.md). Pin the reviewed planner and exact test paths for selected story TEA phases. Complete applicable story audit, test gate and independent review before promotion. Approval, merge, deployment and release remain separate.

### Proposed sprint fragment

After canonical review and exclusive registration admission, the Coordinator would replace the stale E24 block in `development_status` and reconcile the E22 comment. Keep both stories in source order. The [unapplied patch](registration.patch) changes only the E24 block. It has no scheduling effect here.

```yaml
  epic-24: backlog  # Independent B2, FR115 / P45. 24.3 void by parallel-run decision.
  24-1-panels-activation-and-register-detail: backlog
  24-2-gruppforteckning-bulk-edit-duplicate-and-print-pdf: backlog
  epic-24-retrospective: optional
```

**Resume condition.** Independently review and integrate the canonical amendments and both specs, establish approved story or ADR authority, obtain exclusive registration and ordered migration custody, then verify the current base and assignment gates. No implementation, live oracle observation, resource launch, runtime verification or release readiness is asserted.
