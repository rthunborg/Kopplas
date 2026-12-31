# Epic 19 E2 adoption — approved 19.2 Slice A Aktiva jobb

Status: HISTORICAL TEST-DESIGN ADOPTION ONLY; all execution and residual-risk outcomes pending as of 2026-12-11. Author identity and internal model routing redacted; no current execution or admission is recorded.

Edit/reuse route: bmad-testarch-test-design. Original protected `_bmad-output/test-artifacts/test-design-epic-19.md` is immutable: commit `7fd8808842f6bfd5cd2ad56f5f3f72d282484e40`, blob `c8844d54ab463be7ea065483cbdf1f280df5dd4a`. Reuse its risk definitions, runners, evidence distinctions and R19-D3; do not replay 19.1 design or reinterpret planned cases as passed evidence. Original approved Slice A spec SHA256 `ea7d8976d01985cde965fd59dc386bf462e1507cef4749acc2648aa7d0236661` is a historical approval target; it does not match the retained specification snapshot and does not authenticate these redacted mirrors. Owner approval and independent metadata/manifest review remain historical facts.

## Exact adoption and retained scope

Only Aktiva jobb moves from deferred horizon into approved Slice A planning. Existing E16 accessible jobs/RLS are the provider. Read-only manager-default widget: trusted tenant, Dashboard.View AND Jobs.ViewAll, source-side nonarchived created/in_progress filter, updated_at DESC/id ASC, limit6, first5 plus hasMore, inline missing-date markers. No totals, inferred work activity, recency threshold, money or mutations. A1–A7 remain the final-spec authority.

R19-D1/D2/D4 remain deferred for the other widgets. Full19.2/E19 cannot close on Slice A. The historical 19.1-only exact registry set is extended only when actual Slice A integration is admitted: quote-pipeline plus active-jobs, both real producer registrations. Manifest remains Coordinator-only shared custody under retained35.8 serialization, excluded from worker write_paths; do not enroll active-jobs in a metadata-only commit without its real registration. No grant, schema, helper/config, CI carrier, scheduling, time-reporting, onboarding behavior or job-workspace change is added.

## Story TEA risk triage

Probability/impact use original1–3 scale; score=P×I. All mitigations are PLANNED/OPEN, not reduced by this document. Priority is independent of score. Implementation/test owner supplies evidence; distinct High reviewer verifies security/data boundaries; Coordinator controls custody/admission. All deadlines are before Slice A delivery, with source review before live enrollment.

| Risk | Category | P×I | Priority | Required mitigation / evidence |
| --- | --- | --- | --- | --- |
| R19-D3 adopted for A: unauthorized tenant/job/status/date detail or broad card data leaks | SEC | 2×3=6 | P0 | Real request-bound two-tenant/current-membership checks; excluded role no-loader; normalized mixed roles; explicit six-field row DTO only; browser delivery checks later |
| R19-A1: capped/status-filtered prefix or failed read becomes successful empty | DATA | 3×3=9 | P0 | Actual source tenant/archive/status/order BEFORE limit6; >1000 newer terminal rows plus older active row; malformed/null/error is unavailable; true empty is distinct; six-row hasMore never a total |
| R19-A2: manifest/registry/result dispatch diverges or a shared writer bypasses custody | TECH | 2×2=4 | P1, mandatory | Current actual registry coherence, distinct widget result/load dispatch, exact one-entry Coordinator manifest integration, no placeholder registration or worker manifest write |
| R19-A3: new loading/retry/card composition damages pipeline/onboarding or phone usability | BUS | 2×2=4 | P1, mandatory | Eligible-widget page fallback, sibling failure isolation, retained pipeline/onboarding, states/links/keyboard/focus at360×640 and desktop |
| R19-A4: mocks, skips or unavailable General browser are reported as completed verification | OPS | 2×3=6 | P0 | Named exact-head commands/counts; actual RLS adapter proof; separate General/visual custody; no completion claim until required executed evidence |

R19-A1 score9 blocks Slice A delivery until its mitigation is demonstrated; it does not prohibit the authorized implementation work needed to mitigate it. No performance/freshness SLA or stress program is invented. Query bound6 is a functional contract to prove, not a latency claim. No new line-coverage target.

## Atomic coverage and AC mapping

| ID / level | Priority | AC / risk | Falsifiable assertion |
| --- | --- | --- | --- |
| 19.2-A-UNIT-01 / Node | P0 | A4/A5; D3 | Denied/unknown/empty roles invoke no jobs loader; Dashboard.View separate from Jobs.ViewAll; role union works; current-lead-only does not become manager default |
| 19.2-A-UNIT-02 / Node | P0 | A1/A3/A4/A6; A1 | Adapter builds tenant/archive/status filters and stable unique ordering before limit6; no post-limit eligibility removal; 0/1/5/6 rows and hasMore; null/nonarray/error/throw/duplicate/malformed/order violations fail whole card |
| 19.2-A-UNIT-03 / Node | P0 | A2/A6; D3/A1 | Exact allowlisted DTO excludes persistence/card/money/contact keys; each missing-date combination, status labels and actual timestamp; no invented totals/window |
| 19.2-A-UNIT-04 / Node | P1 | A7/CAP-A2/A3; A2/A3 | Actual registry/manifest and discriminated dashboard results stay coherent; eligible loading fallback, generic link-label default, error isolation, pipeline/onboarding remain functional |
| 19.2-A-INT-01 / real RLS | P0 | A4/A5; D3 | Actual thin loader with authed A/B clients returns only selected tenant; inactive/revoked membership cannot reuse prior rows; mixed roles and pure excluded roles/current-lead-only follow selected widget rule; existing row relationship authority unchanged |
| 19.2-A-INT-02 / real RLS | P0 | A1–A4/A6; A1 | Distinct owned fixture has >1000 newer terminal jobs and older eligible active job, archive controls and stable ties; actual DB filtering returns correct bounded first5/hasMore; no false empty or claimed total |
| 19.2-A-E2E-01 / production browser | P0/P1 | A1–A7; D3/A3/A4 | Actual allowed/denied cards and safe payload/links, loading/empty/error/retry/revocation, first5/hasMore/date markers; keyboard/focus and360×640+desktop; retained pipeline/onboarding; view actual visual output |

Node fake transport proves adapter decisions, not SQL/RLS. Real DB proves source/authority, not hydrated browser behavior. Browser covers representative real delivery/retry and presentation; do not multiply all pure truth tables through UI. Malformed synthetic rows supplement actual DB constraints, not evidence that DB-invalid records are reachable. Error injection must reach the actual app read boundary; browser interception alone is not DB failure proof.

## Exact runners and separate resource gates

From the admitted candidate cwd, using its pinned toolchain and only after source files exist:

```text
node --experimental-strip-types --import ./tests/support/register.mjs --test tests/unit/server/read-models/dashboard-active-jobs.test.ts tests/unit/server/read-models/dashboard.test.ts tests/unit/components/dashboard/widget-state.test.ts
```

Run the existing manifest-coherence Node suite and current package typecheck/lint as appropriate to the exact changed files. These commands do not start an application, browser or DB. Record native exit, head/tree, executed/failed/skipped counts and applicable source pins. No test has run in this adoption.

Only AFTER separate guard-owned DB/synthetic fixture admission, set SUPABASE_TEST_REQUIRED=1 in that test child and run:

```text
pnpm exec vitest run --project integration-parallel tests/integration/rls/dashboard-active-jobs.rls.test.ts
```

Reuse existing withWorkspaceFixture -> withJobsDepthFixture, distinct owned IDs and existing cleanup contract. No shared fixture/config write is implied. Required DB suites must execute; skips leave the mitigation open. Resource guard acceptance is not readiness. No demo/production target, unmanaged local stack, reset/prune teardown or broad DB ownership is granted here.

`tests/e2e/dashboard/dashboard-active-jobs.e2e.spec.ts` is SOURCE preparation only until separate General browser admission. Blocked35.6 retains the General/CRM runtime custody. An isolated worktree or successful Node/DB test does not clear it. Coordinator must obtain the actual holder-specific serialized domain/resource disposition, configure the existing production-mode webserver rather than next dev, and only then select the focused existing dashboard production browser entry/config. No broad General run, new workflow/carrier, fixture or browser launch is authorized by this addendum. Visual generation and human/independent inspection remain distinct; neither is waived.

## E2 completion and evidence ledger

This addendum completes focused E2 test-design adoption and story risk triage only. Original design remains immutable. Entry for implementation still requires approved metadata, actual native source/path assignment and exact base/preimages; manifest is a separate Coordinator integration step. All four above unit groups, both real RLS groups, applicable coherence/CI regressions and admitted production-browser assertions remain required for Slice A delivery. P0 must pass100%; no missing consequential required P1 assertion may be hidden behind a percentage. Actual unresolved score>=6 needs independent High disposition with evidence; no waiver is created.

Historical ledger: planning ADOPTED; code NOT_REVIEWED; units NOT_RUN; DB/RLS NOT_RUN/RESOURCE_ADMISSION_PENDING; General/visual PENDING_CRM_CUSTODY; NFR/release/merge/production/acceptance NOT_EVALUATED. No source, claim, runtime or provider action occurred. Other four widgets remain undelivered. Recorded next action at the time: Coordinator records this bounded addendum/triage, then continues only separately admitted Slice A source work; do not start held General runtime.
