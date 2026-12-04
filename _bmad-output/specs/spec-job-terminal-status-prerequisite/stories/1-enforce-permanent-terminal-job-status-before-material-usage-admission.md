---
title: 'Enforce permanent terminal job status before Material usage admission'
type: 'bugfix'
created: '2026-12-03'
status: 'ready-for-dev'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/process/review-order.md'
  - '{project-root}/docs/process/development-completion-policy.md'
  - '{project-root}/docs/process/local-setup.md'
  - '{project-root}/docs/quality/ci.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** The approved Story 17.1 contract requires permanent terminal job status across ordinary database writers before admitting its Material usage writer. The current checked job update locks the job but does not prevent leaving `done` or `cancelled`; My Day E05 also reopens its terminal fixture to test membership loss.

**Approach:** Add the separately reviewed forward database status guard, prove its enforcement through the effective checked writer and ordinary SQL updates, and derive E05 from current main so terminal absence and membership loss use different jobs. This story establishes only the prerequisite and preserves the full approved Material contract for later admission.

## Boundaries & Constraints

**Always:** Reject every status exit from either terminal state, including interchange. Protect historical status-only terminal rows without manufacturing completion data. Preserve existing roles, RLS, grants, checked command identities, protected source facts, legitimate open-state transitions, same-state/non-status edits, row locking, and transactional event/audit behavior. Recheck current authority and state after waiting wherever required by the approved contract. Use High sensitive implementation and distinct High review under the current model-routing policy. Preserve other owners' assignments and historical evidence.

**Block If:** The actual base, migration order, exact path/preimage, retained-holder consent, or operative allocation differs from the qualified package; required isolated verification is unavailable; or real testing exposes an authorization/locking conflict that requires changes outside the narrowly approved guard and tests. Report the exact gap for reconciliation rather than silently relaxing an assertion or extending scope. Planning readiness alone grants no source activation, worker launch, resource use, publication, or merge.

**Never:** Implement Material tables, usage/request writers, UI, notifications, or writer admission; reopen a terminal fixture; disable a trigger or alter protected history to make tests pass; restore revoked direct application writes; add client service-role access; change global fixtures, consumers, or unrelated product behavior; claim DDL/trigger-disabling resistance, broader terminal financial/child-edit policy, production readiness, or whole Story 17.1 completion. Tests never target the demo or production database.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Terminal exits | `done` or `cancelled` to each of the other three statuses | All six transitions rejected; original row, lifecycle events, and audit remain unchanged | Database `23514`; checked command returns generic `VALIDATION_FAILED`, without SQL text or protected values |
| Historical terminal row | Terminal status without fabricated completion metadata | Same permanence as a newly terminal row | No backfill or invented completion/event facts |
| Legitimate operations | Authorized open-state transition, terminal same-status patch, permitted title/date edit, or id-only no-op | Existing allowed behavior, protected facts, and audit/no-op contract retained; no lifecycle event for unchanged status | Existing validation and authorization remain authoritative |
| Invalid authority | Anonymous, foreign-tenant, unauthorized role, or revoked authority where recheck is required | Existing generic denial and no mutation/disclosure | No new grants or privileged fallback |
| Contention and rollback | Independent transactions contend on one job; a status transition or surrounding transaction rolls back | Waiting writer sees current terminal state and cannot reopen; rollback restores original row/event/audit state | No sleep-only race proof; unsettled or skipped evidence is not success |
| Independent My Day filters | Terminal `f.job`; distinct open membership-only `f.otherJob`; later archival of that membership | Terminal row absent; open row positively present before archival and absent after reload | Neither job is reopened; booking entitlement cannot accidentally satisfy the membership-loss case |

</intent-contract>

## Code Map

The planning base is protected main `572a876985e1befa4c6b29e216ad7ca99d6a69f5`, tree `b02507ff38bbeb5456f51e70829cb8a2105b1caf`. Requalify the admitted implementation base; these pins are source evidence, not execution results.

- `supabase/migrations/20260907171252_role_aware_phase_a_policy_evolution.sql:1644–1652,1676–1707` — effective role assertion and `update_job_with_audit`: authenticated Admin/Projektledare route, `FOR UPDATE`, closed patch, database-owned lifecycle timestamp and audit in one transaction. Authorization currently precedes the row lock. Direct authenticated job/event table writes are revoked; do not describe them as an available bypass.
- `supabase/migrations/20260711120000_accepted_record_lock.sql:208–242`, `20260709120000_acceptance_to_job_model.sql`, and `20261020210000_e16_16_4_job_upgrade_and_scheduling.sql` — preserve existing source/commitment locks, timestamp and type guards. Verify effective enabled trigger ordering and function properties in the actual catalog, not just migration text.
- `supabase/migrations/20261202150143_provisioning_signer_pairing_check.sql` — current latest migration. The reviewed proposed `20261203111934_story_17_1_permanent_terminal_job_status_guard.sql` is absent at the planning base and sorts after it. Absence/order checks do not authorize a new migration or its application.
- `src/server/commands/jobs/jobs.ts:56–86` — live `updateJob` invokes the audited RPC and preserves the id-only no-op. Its trailing commented legacy writer is not executable authority. `src/server/commands/jobs/jobs-audit-db.ts:6–16` maps `23514` to `VALIDATION_FAILED`. `src/features/jobs/actions.ts:47` connects the existing server action; no new application write surface is needed.
- `tests/integration/commands/update-job.int.test.ts` — reuse real sent/accepted/job creation, authenticated role clients, tenant negatives, database timestamp and exact event/audit assertions. `tests/factories/admin-sql.ts::adminSession` provides dedicated local-only connections; always settle and roll back transactions before release. Do not change the global helper or install global fault triggers for this story.
- `tests/integration/rls/migration-reset.int.test.ts`, `tests/integration/rls/jobs-depth.rls.test.ts`, and `tests/integration/rls/job-members.rls.test.ts` — existing effective catalog, tenant isolation and membership coverage to retain. `tests/support/stack-gate.ts` makes missing required services a failure with `SUPABASE_TEST_REQUIRED=1`.
- `tests/e2e/my-day.e2e.spec.ts:494–528` — current-main E05, Git blob `104502982edd8f24d43437b19308d6a02bd8bcef`, LF SHA-256 `cee311e11a7185aff7ecd76ea697539f5d2b5937b3cc52a0869d0d4a0e196c7a`. Preserve registration, pending branch, designation/marker/status/link/navigation assertions, and cleanup. The terminal reset is at lines 519–526.
- `tests/e2e/my-day.e2e.spec.ts:59–91` and `tests/e2e/support/time-reports-atdd.ts` — existing bookings attach to `f.job`; `f.otherJob` supplies independent own membership. Preserve fixture identities and cleanup. `supabase/migrations/20261025085310_story_15_6_my_day_projection.sql` and `src/server/read-models/my-day.ts` enforce open jobs and membership-or-booking visibility.
- Approved prerequisite kernel CAP-1–3 and the adopted Story 17.1 contract E17-1-ADMISSION govern this assignment. The broader contract's Material concurrency, child, financial, notification and UI scenarios remain future work; they are not implemented or passed here. The previously reviewed E15-lineage E05 file is a comparison source only, not a transplant onto current main.

## Tasks & Acceptance

**Execution:**

- [ ] `supabase/migrations/20261203111934_story_17_1_permanent_terminal_job_status_guard.sql` — after exact migration-prefix admission and collision/order recheck, adopt the reviewed `job_status_terminal_guard_internal` / `jobs_status_terminal_guard` forward migration: enabled row-level `BEFORE UPDATE OF status`, `SECURITY INVOKER`, empty `search_path`, fixed `23514` rejection for a changed terminal status, closed function ACL, no grants or historical updates. Preserve all existing triggers and types; no fresh migration numbering without reconciliation.
- [ ] `tests/integration/commands/update-job.int.test.ts` — add table-driven six-transition and legitimate-operation cases using fresh independent jobs; exercise authenticated Admin and Projektledare RPC paths and test-only ordinary SQL DML. Keep existing role/cross-tenant/anonymous/immutable-field tests. Verify generic mapper output, exact row/event/audit effects, real rollback and two-session contention, including terminal state after a wait. Add local transaction helpers inside this test only; use bounded database waits and observable lock barriers, with rollback in `finally`. Establish required post-wait authority behavior or stop with the precise scope gap before claiming completion.
- [ ] `tests/integration/commands/update-job.int.test.ts` — assert the actual effective trigger/function definition, enabled row/status firing, invocation security, search path, ACL and existing table/RPC grants after applying migrations. Verify the invariant across the actual effective writer inventory; a source-only truth table is supplemental, not DB evidence. Preserve H4/RLS inventory and all unrelated policies; no new tenant table is introduced.
- [ ] `tests/e2e/my-day.e2e.spec.ts` — change only E05's terminal/membership sequence: finish `f.job`, reload and assert it absent; assert still-open `f.otherJob` present; archive only its own membership; reload and assert both absent. Preserve every earlier assertion and the existing full title, fixture, marker, navigation, pending and cleanup behavior. Prove a bounded inverse against the current-main callback; preserve separate E15 capture/diagnostic lineage and reconcile both retained holders before any later convergence.
- [ ] This story document — the implementation author records actual exact-head results, executed/skipped counts, scope reconciliation and remaining holds, then supplies a genuine final `Suggested Review Order` under project policy after implementation. Independent High review validates final source and evidence; planning creates no fictional final trail.

**Acceptance Criteria:**

- Given the final admitted source and newly applied isolated database, when the required tests exercise the matrix through both the effective authenticated RPC and ordinary SQL with enabled triggers, then every terminal exit fails and legitimate cases retain their exact prior permissions, protected facts and atomic effects; failures and same-state cases append no false lifecycle transition.
- Given a real competing transaction that commits a terminal transition while another status writer waits, when the second resumes, then it cannot reopen or interchange the current terminal row; authorization and state checks satisfy the approved post-wait contract. Given rollback instead, when the original transaction settles, then no partial row, event or audit change survives. Actual database observations, not pure models or timed sleeps alone, establish these results.
- Given the actual production-server My Day view and the corrected source-matched fixture, when E05 executes, then all original route/designation/link/marker/pending checks still pass and terminal absence is independent of membership loss. No terminal reset, assertion weakening or unrelated fixture edits are accepted.
- Given completed implementation, when the independent reviewer evaluates final-head static/build, required integration/RLS/recovery and browser evidence plus exact-head CI, then required cases have genuinely executed with no skipped-as-pass credit, all contract gates and holder boundaries are reconciled, and only this prerequisite can be marked development-complete. Material admission, final integration/release and other E15 acceptance remain separate.

## Spec Change Log

## Review Triage Log

## Design Notes

A table trigger is needed because a Material-local lock/check cannot bind other ordinary status writers. It must reject status changes without inventing a broader prohibition on every edit to terminal jobs. Actual enabled catalog/ACL/order and transaction tests are indispensable; the previously reviewed finite SQL checks prove no live database behavior.

My Day visibility is membership OR booking entitlement. Completing the membership-only row and then restoring it defeats permanence; archiving membership on a row still entitled through booking defeats the intended independent test. Keep booking-related `f.job` terminal and the distinct membership-only `f.otherJob` open until its membership is archived.

## Verification

All commands below are future implementation checks, not results from this planning run. Start any needed isolated local services only through the authorized resource guard and recorded ownership route; never copy obsolete unguarded lifecycle instructions from test comments. Use the supported image-based isolated database/migration application route. No service is launched by this plan.

**Commands:**

- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm run test:unit` — exact candidate must pass the normal static/build/unit gates. Build requires its separate bounded resource/admission route.
- `pnpm run test:int -- tests/integration/commands/update-job.int.test.ts` with `SUPABASE_TEST_REQUIRED=1` in the admitted isolated test environment — focused real writer/trigger/rollback/contention checks, with explicit pass/fail/skip counts and catalog pins. Missing required services or skipped cases block qualification.
- `pnpm run test:int` with the same required-mode guard and applicable isolated recovery integrity proof — full required integration/RLS/H4 and recovery evidence under `docs/quality/ci.md`; preserve serial DDL partitions and actual reset/apply evidence. Never forge hosted wrapper metadata locally.
- `pnpm run test:e2e -- tests/e2e/my-day.e2e.spec.ts --grep "15.6-E05 active jobs render own current designation and preserve identity; pending jobs contribute no UI"` — production-server focused functional proof; full applicable smoke and CI remain required. Do not substitute `next dev` or count list-only/pure fixtures as browser coverage.
- `pnpm run verify:development` and final-head required CI under the normal admitted route — final development closure only after independent High review and exact evidence reconciliation. Determine frontend visual-gate applicability from the actual diff; this planned backend/test-only change neither changes styling nor inherits previous-head image acceptance.

Keep raw database errors, credentials and private execution metadata out of the story and public evidence. Planning readiness and later development completion are distinct from source admission, integration, deployment and release approval.

## Auto Run Result

Status: ready-for-dev

Planning completed through the normal Build Auto folder-and-story-ID route and its rendered Step 2 readiness gate. Halted after planning as requested. The plan was re-read against the actionable, ordered, testable, surface-anchored, complete, sufficient and coherent criteria. The oversized warning is retained because the transactional and source-lineage boundaries require explicit coverage.

No implementation, behavioral test, database/catalog observation, application build, browser session, resource launch, worker admission, native-state update, publication or merge was performed. All verification listed above remains required and unrun. The completion hook preserves this planning-only result; an implementation review trail and frontend acceptance are not fabricated. Distinct High plan review and the existing exact source/holder/admission route remain next.
