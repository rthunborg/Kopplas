---
title: 'Enforce permanent terminal job status before Material usage admission'
type: 'bugfix'
created: '2026-12-03'
status: 'blocked'
baseline_revision: 'ef547716e690e65b4615562431be5b544778c6fc'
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

- [ ] `supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql` — adopt the exact reviewed SQL bytes at the admitted operative literal, after all 124 prior migrations. The historical planning literal above remains source history. Verify the enabled row-level `BEFORE UPDATE OF status`, `SECURITY INVOKER`, empty `search_path`, fixed `23514` rejection, closed function ACL, unchanged historical rows, triggers, types and grants in the isolated database before completion.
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

### 2026-12-05 — Admitted source checkpoint

The operative new migration is `20261204101125_story_17_1_permanent_terminal_job_status_guard.sql`, following all 124 prior migrations, most recently `20261204084301_company_invitation_seven_day_validity.sql`. The earlier filename in the Code Map remains historical planning evidence. The admitted product base is `997dbcd0e3eb7c825682cbe48b329337c1e6333c`; this invocation starts at the parent's route-only checkpoint `ef547716e690e65b4615562431be5b544778c6fc`. The parent's released assignment is the authorization for these four author paths; no native assignment or parent state was changed by this delegate.

Adopted the reviewed SQL bytes without modifying their predicate, security, ACL or trigger declaration. Applied only the reviewed E05 derivation. Integration additions are confined to this test file and preserve every existing test; two existing isolated Windows-1252 `0xe4` bytes in the Projektledare title/assertion were converted to UTF-8 `ä` because `apply_patch` could not read the original invalid UTF-8 file. No fixture, helper, product function, policy, grant, type, configuration or dependency was changed.

## Review Triage Log

No implementation review round has executed. `review_loop_iteration: 0`, `followup_review_recommended: false` and `deferred: []` are unchanged; these are not review approval. The parent owns the pending distinct Sol High read-only review against the committed result. No finding was rejected or deferred in place of required acceptance.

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

Status: blocked — source checkpoint only; implementation verification cannot execute and the required post-wait authority invariant needs scope reconciliation.

### Historical planning result

Planning completed through the normal Build Auto folder-and-story-ID route and its rendered Step 2 readiness gate. Halted after planning as requested. The plan was re-read against the actionable, ordered, testable, surface-anchored, complete, sufficient and coherent criteria. The oversized warning is retained because the transactional and source-lineage boundaries require explicit coverage.

No implementation, behavioral test, database/catalog observation, application build, browser session, resource launch, worker admission, native-state update, publication or merge was performed. All verification listed above remains required and unrun. The completion hook preserves this planning-only result; an implementation review trail and frontend acceptance are not fabricated. Distinct High plan review and the existing exact source/holder/admission route remain next.

### 2026-12-05 implementation checkpoint

Folder-and-ID dispatch resolved this exact existing ready story. Build Auto was rendered once through its supported `uv run --no-cache .../render_skill.py --project-root ... --skill .../bmad-build-auto` entry; the author followed the implementation route at the parent's already-selected Sol High effort. Only the four allocated author paths changed:

- The operative migration adopts all 882 reviewed bytes, raw SHA-256 `96ae9576987323c1c5c633aed4429c91b8a08730c0d2f55ee0cce729b927ba08`, Git blob `514a907f7d0435383d3fd0087bbf081a2ac3f5ea`.
- `tests/integration/commands/update-job.int.test.ts` adds defensive cases for six terminal exits on Admin and Projektledare command routes with both checked and historical origins; six ordinary service-role SQL refusals; legal open-state transitions; every same-status state, permitted edits and id-only no-ops; exact row/event/audit rollback; effective enabled trigger/function/ACL/order; current-role denials; and deterministic two-transaction commit, rollback and authority-after-wait cases. Existing tests remain registered. Test-local transactions use database timeouts, refreshed activity snapshots and exact backend blocking-PID observations. Every pending SQL operation is joined and transactions are settled in `finally`; no sleep is used as race evidence.
- `tests/e2e/my-day.e2e.spec.ts` preserves the committed preimage `104502982edd8f24d43437b19308d6a02bd8bcef` and produces exactly blob `1095e79f39940d1a09fae45eb97f3751a4682e3d`. Its LF-canonical SHA-256 is `1cbd83722b6e1e97d468f90c2500fb8acc8c007200f44efa2d6f4c6439470daa`. The terminal `f.job` and membership-only `f.otherJob` assertions are independent, with no reopen.
- This story records the admitted literal, evidence limitations, exact scope gap and author reading order. Its intent contract and historical planning records remain intact.

Source verification used this working tree against full baseline `ef547716e690e65b4615562431be5b544778c6fc` on Windows with explicitly selected `C:/nvm4w/nodejs/node.exe` v22.23.2:

| Check | Actual result | Evidence boundary |
|---|---|---|
| `node --experimental-strip-types --check tests/integration/commands/update-job.int.test.ts` and corresponding My Day command | Both exit 0 | Syntax only; no import, typecheck or test execution |
| `git diff --check` | Exit 0 | Whitespace only |
| `node scripts/verify/check-lockfiles.mjs` | Exit 0 | Existing pnpm lockfile guard |
| `node scripts/verify/check-service-role-containment.mjs` | Exit 0 | Static client-path containment only |
| `node scripts/verify/check-review-order.mjs <this-story>` | Exit 0, 16 references, 0 errors | Author trail references only; no independent approval |
| `python -X utf8 -B -` read-only source checks | Exit 0 | Both review-record hashes and immutable source hashes matched; SQL blob/raw bytes exact; My Day LF-canonical bytes exact; bounded E05 inverse restored committed preimage; all 124 prior SQL migrations unchanged and ordered |
| `node scripts/quality/frontend-controller.mjs local --base ef547716e690e65b4615562431be5b544778c6fc` | Exit 0, `not-applicable`, four-path inventory | Backend, tests and story only; no frontend-bearing implementation path or rendered-surface change; no browser acceptance claimed |

An initial raw My Day equality probe failed because the checkout retains CRLF whereas the immutable snapshot is LF. The corrected Git/LF-canonical comparison and inverse passed without normalizing the working file. An initial external-review argv resolution lacked the executable on PATH; the command-local native CLI PATH resolved successfully with `ok:true`, model `gpt-6.1-sol`, effort `high`, read-only sandbox and this worker root. Resolution is capability evidence only. No external reviewer, nested verification worker or configured review layer was launched; the parent explicitly owns that review next. The existing independent SQL/E05 source-only review records were read and their supplied raw hashes verified; they do not review these new integration tests or establish runtime behavior.

All required DB, catalog, migration/reset, full integration/RLS, recovery, unit, lint, typecheck, production build, bundle, browser and hosted checks are unexecuted: 0 runtime tests executed, 0 passing credit and 0 skipped-as-pass credit; no runner collected failure/skip counts. The required four named checks (`terminal-job-guard-db-matrix`, `terminal-job-guard-db-catalogue`, `terminal-job-guard-db-rollback-contention`, `my-day-e05-browser`) remain unearned. No dependency installation, environment edit, resource launch, shared-service attachment, provider call, publication, integration or deployment occurred.

### Blocking conditions and next action

1. **Runtime unavailable.** This checkout has no `node_modules`, `.env.test` or `.env.local`; the parent's readback confirms no owned stack. The committed Compose configuration requires the missing environment file and interpolation not supported by the guard adapter. No materialized literal private Compose configuration is allocated. The parent must reconcile a supported isolated verification route separately; no dependency borrowing, environment/configuration edits or shared stack attachment is authorized here. Applicable static/build/unit, required-mode real integration/RLS/recovery, production-server My Day and exact-head CI remain required.
2. **Required job-role authority after waiting is outside the exact SQL adoption.** The effective `update_job_with_audit` in `20260907171252_role_aware_phase_a_policy_evolution.sql` asserts roles at line 1681, then waits for `FOR UPDATE` at line 1693 and proceeds to mutation without a subsequent job-role assertion. Its downstream audit recorder at line 270 validates authenticated identity AND active tenant membership; that enforced downstream membership check already protects disabled memberships and must not be reported as missing. It does not recheck Admin/Projektledare roles when membership remains active. The new status-only invoker trigger examines `OLD.status` and `NEW.status` and cannot add that role check. The defensive test retains the required `42501` after an observed wait and active membership's role loss, always rolls back the waiting transaction and restores the original fixture role. It has not executed; no bypass reproduction or runtime exploit claim is made. Satisfying this AC requires a separately approved checked-writer/authority change beyond the immutable guard bytes and allocated tests, or an explicit contract reconciliation. The author did not weaken the assertion or alter product functions.
3. **Independent implementation review pending.** Parent arranges distinct Sol High read-only review of the exact committed result. No completed review round or configured-layer approval is claimed. Preserve the three-round cap and review the current source, not historical source-only approvals.

HALT: `blocked`, blocking condition `implementation verification failed: unavailable admitted runtime; post-wait authority scope gap`. Parent retains native state/report/heartbeat ownership. `followup_review_recommended=false` reflects no scored review pass; independent High review is still mandatory. Deferred review finding count: 0. No development-complete, Material-admitted or release-ready result is claimed. Required gates are blockers, not deferred release polish.

## Current disposition for 2026-12-06

This dated evidence summary supersedes the earlier blocked narrative as the current disposition. The original checkpoint history and native state remain intact.

Exact `9b212db4` ordinary run `47656965490`, attempt 1, passed seven ordinary jobs and skipped four specialist jobs. The terminal receipt supplies job and step outcomes. The full-baseline frontend applicability check exited 0 with `not-applicable`.

The Windows failures and approved split results remain part of the evidence. Final independent review, operative documentary allocation and the Coordinator's completion gate are pending. Material usage and release remain held with `release_ready=false`.

## Suggested Review Order

### 2026-12-06 — Source and evidence refresh

The existing admitted implementation worker prepared this documentary reconciliation. This trail binds final authored candidate `9b212db4c8b4423c923055710ceca47f52719f72`, sole parent `4b984d08d8a1776162a15acfbd2b702da8b0840b`, against admitted product base `997dbcd0e3eb7c825682cbe48b329337c1e6333c`.

The approved product and acceptance contract at `82731e4da16ea8adf74f87174c270a5754c37dab` is unchanged. Earlier planning, implementation, blocked-review and failed-verification sections remain historical evidence. Development completion remains pending.

### Enforce permanence at the shared database boundary

The enabled status trigger rejects changes away from `done` or `cancelled` while preserving existing rules for unrelated edits and lifecycle facts. The command retains its audited RPC and generic error mapper.

- `src/server/commands/jobs/jobs.ts:78` — `await executeJobAuditedMutation`: existing checked command entry.
- `supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql:11` — `if old.status`: terminal-change predicate.
- `supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql:20` — `revoke all`: closed trigger-helper execution ACL.
- `src/server/commands/jobs/jobs-audit-db.ts:10` — `VALIDATION_FAILED`: existing generic SQLSTATE mapping.

### Preserve legitimate behavior and atomic effects

Review complete persisted row/event/audit snapshots, legitimate edits, same-status behavior and id-only no-op behavior. Catalogue assertions cover the effective enabled trigger, invocation security, search path, ACL and prior trigger order.

- `tests/integration/commands/update-job.int.test.ts:91` — `async function jobSnapshot`: observes persisted facts together.
- `tests/integration/commands/update-job.int.test.ts:279` — `VALIDATION_FAILED`: terminal exits through both authorized roles and historical/checked origins.
- `tests/integration/commands/update-job.int.test.ts:368` — `restores the entire row`: explicit and error-driven surrounding transaction rollback.
- `tests/integration/commands/update-job.int.test.ts:423` — `effective terminal trigger`: effective catalogue, security, ACL and order.

### Recheck authority and terminal state after the job-lock wait

The final migration preserves the checked writer and its entry role check, adding the same role predicate immediately after lock acquisition and missing-row handling, before mutation. The earlier unresolved-authority narrative documents the earlier checkpoint.

- `supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql:27` — `create or replace function public.update_job_with_audit`: effective writer replacement.
- `supabase/migrations/20261204101125_story_17_1_permanent_terminal_job_status_guard.sql:46` — `perform public.story_11_2_assert_job_roles`: post-lock authority recheck.
- `tests/integration/commands/update-job.int.test.ts:145` — `async function waitForJobLock`: observes the exact waiting/blocking backend pair.
- `tests/integration/commands/update-job.int.test.ts:503` and `tests/integration/commands/update-job.int.test.ts:542` — committed-terminal and rollback controls.
- `tests/integration/commands/update-job.int.test.ts:580` — `required current Projektledare authority`: defensive post-wait role-loss acceptance on the corrected candidate.

### Prove the two My Day filters independently

E05 leaves the booking-related job terminal and positively checks the distinct open membership-only job before archiving that membership. Preserve the full scenario, pending branch, designation, marker, navigation and cleanup.

- `tests/e2e/my-day.e2e.spec.ts:494` — `15.6-E05`: complete existing scenario.
- `tests/e2e/my-day.e2e.spec.ts:523` — `f.job.id`: terminal job absent after reload.
- `tests/e2e/my-day.e2e.spec.ts:524` — `toBeVisible`: independent positive open-job proof.
- `tests/e2e/my-day.e2e.spec.ts:529` — `f.job.id`: terminal absence retained after membership loss.

### Preserve genuine AuditTrail history at both existing viewports

The `4b984d08` fixture correction retains both registrations, all assertions and cleanup. Each job moves through `in_progress`, then `created`, then one terminal status. Desktop uses `done` and phone uses `cancelled`. Creation plus three genuine checked transitions retain four history rows.

- `tests/e2e/jobs/job-workspace.e2e.spec.ts:742` — `viewport.width === 1280`: legal status sequence with the terminal state last.
- `tests/e2e/jobs/job-workspace.e2e.spec.ts:768` — `events.rows.slice(-3)`: compact newest-three assertion.
- `tests/e2e/jobs/job-workspace.e2e.spec.ts:774` — `assertRows(full, events.rows)`: full history with preserved identity, Swedish labels and exact Stockholm-time assertions.

### Review only the two Windows normalization reads in the final child

The complete `4b984d08` → `9b212db4` delta is confined to this test file. SQL, fixture data, guards, assertions and unrelated bytes are unchanged. Exact derivation and inverse were verified.

- `tests/unit/scripts/ci/with-calendar-feed-runtime.test.ts:2099` — first repaired test declaration; line 2100 normalizes the migration read before the existing exact comparison.
- `tests/unit/scripts/ci/with-calendar-feed-runtime.test.ts:2344` — second repaired test declaration; line 2348 normalizes the adapter before the existing fragment split.

### Keep execution credit on its actual revision

| Revision and evidence | Recorded result |
| --- | --- |
| `616da25a`, run `47535518847`, attempt 1 | Targeted DB matrix 54, catalogue/ACL 1, rollback/contention 13 and My Day E05 1 passed, with zero failed/skipped/unrun in those scopes. Ordinary smoke had two unexpected results attributed to Job Workspace at file level. Exact historical assertions remain unknown. |
| `4b984d08`, run `47545708410`, attempt 1 | Ordinary checkpoint passed. Closed DB counts: 2,436 registered, 2,384 executed/passed, zero failed, 52 skipped/unexecuted. Browser: 206 executed/expected passes, zero failures, flaky cases, skips or global errors. Both AuditTrail viewports passed first attempt. Recovery-storage-loader evidence is job-level. |
| Windows `4b984d08`, original full wrapper | Native exit 1: 4,050 registered, 4,047 passed, two failed, one skipped. BMAD, Auto-BMAD, build and bundle did not start. Original failure identities were not retained. |
| Windows `4b984d08`, unit-only diagnostic | Native exit 1 with the same aggregate. The diagnostic identified declarations 2099 and 2344; it did not recover the original wrapper’s discarded assertions. |
| Windows `9b212db4`, approved split | Two repaired cases passed. BMAD 2 and Auto-BMAD 41/10/5 passed. First build failed after compilation at static generation and left bundle unrun by fail-fast stop. A separate build and bundle invocation passed with exits 0/0. First-build cause remains unknown. |
| Hosted `9b212db4`, run `47656965490`, attempt 1 | Completed successfully. All seven ordinary jobs passed, including Verify, DB, recovery-storage-loader and essential E2E. Four specialist jobs were skipped. Evidence is at job and step level. |

The Root-approved local evidence follows the split route. The full local `verify:development` wrapper failed on `4b984d08` and was unrun on `9b212db4`. The listed hosted execution revisions remain the source of execution credit.

Dashboard, exhaustive browser and specialist modes skipped on the old ordinary checkpoint supply no execution or release credit. The retained local stack stopped at predecessor migration `20261021102723_calendar_feed_preparsed_actor_identity.sql`, ledger 115/125, with `SOURCE_ACL_NOT_COMPARABLE`; the candidate migration, seed and four local checkpoints remained unrun.

### Reconcile review, custody and completion without releasing held effects

Carry forward the scoped independent reviews with their original evidence. These cover six-path High review at `84661bfd`, qualified lockfile boundary at `616da25a`, exact AuditTrail source review at `4b984d08`, and the separately High-reviewed, holder-consented two-read correction at `9b212db4`. Final independent evidence and documentary-postimage review remains pending.

- `_bmad-output/specs/spec-job-terminal-status-prerequisite/stories/1-enforce-permanent-terminal-job-status-before-material-usage-admission.md:76` — prerequisite completion contract. Only executed passes earn coverage.
- `_bmad-output/auto-bmad/state/spec-job-terminal-status-prerequisite-1.yaml:100` — retained recorded native hold.
- `_bmad-output/auto-bmad/reports/spec-job-terminal-status-prerequisite-1.md:8` — historical blocked disposition to preserve, with a dated appendix rather than a rewritten result.
- `.agents/skills/auto-bmad/scripts/delivery_gate.py:14` — truthful executed evidence and independent-review contract.
- `scripts/quality/completion-gate.mjs:7` — normal pre-transition route with the full recorded baseline.

The full-baseline local frontend applicability check exited 0 with `not-applicable` on `9b212db4` against `997dbcd0e3eb7c825682cbe48b329337c1e6333c`. See `root-17-1-exact-9b-frontend-applicability-20261206.json` SHA-256 `10e051b4cb6f3f2a91b66bfb19464f7d16b40a69e04cd685a18d6183c34bc7eb`. The exact terminal receipt is `root-17-1-exact-9b-ordinary-terminal-20261206.json` SHA-256 `d264f26efea74285aeff09357732bdcd9727baea7319789465680bfc04373d3d`.

At this dated author handoff, final independent evidence review, documentary allocation and the Coordinator's completion gate remain pending. Development completion, integration, migration application, release and Material usage admission remain held.

Independent High evidence/document review passed on 2026-12-06T14:23:03.119Z, receipt dot-17-1-ordinary-local-wrapper-20261205/independent-final-evidence-document-review-9b212db4-20261206-01.json SHA-256 d2b24988fbc8f83872b4009dae07f9d3d493b9991fa5a26cb2f6bd76ed1946fc, against exact terminal-bound snapshot0553c087 and its three pinned postimages. This supersedes only pending-independent-review language in the preserved author handoff above. It does not itself grant documentary writes, native completion, integration, migration/application, production, release or Material admission; release_ready=false.
