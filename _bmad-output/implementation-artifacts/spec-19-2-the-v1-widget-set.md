---
title: 'Story 19.2: The Remaining Five v1 Widgets — approved Slice A Aktiva jobb'
type: 'feature'
story_id: '19.2'
sprint_key: '19-2-the-v1-widget-set'
created: '2026-12-11'
status: 'in-progress'
phase: 'Phase B / Legacy Parity Release'
baseline_revision: 'e5b452094ba0914ed2fc96916289c608f30bf7d1'
baseline_ref: 'origin/main'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - 'AGENTS.md'
  - '_bmad-output/project-context.md'
  - '_bmad-output/planning-artifacts/epics-phase-b.md'
  - '_bmad-output/planning-artifacts/architecture-phase-b.md'
  - '_bmad-output/planning-artifacts/ux-design-specification-phase-b.md'
  - 'docs/process/agent-model-routing.md'
  - 'docs/process/parallel-auto-bmad.md'
  - 'docs/process/review-order.md'
  - 'docs/process/local-setup.md'
deferred: []
---

> Historical specification snapshot from 2026-12-11. Personal and local routing details are redacted. Recorded status and evidence do not create a current claim, custody grant or permission to resume.

<intent-contract>

## Intent and exact approval

Deliver ONLY Slice A Aktiva jobb of existing story19-2-the-v1-widget-set. The owner directly approved the V3 Slice A custody/test plan. This historical snapshot records source-preparation and final independent metadata/intent review requirements. Ready-for-dev is SPEC status, not a native claim or source activation. No new story identity exists.

## Capabilities

CAP-A1: Admin/PL with Dashboard.View and Jobs.ViewAll can inspect recent active jobs, status and missing planned-date markers under current tenant/RLS authority.
CAP-A2: Loading, empty, loaded and failed reads are distinct card-local states; failures never produce fresh zero rows and never blank pipeline/onboarding.
CAP-A3: Manifest/registry enroll exactly active-jobs on already-active jobs in the same delivered PR. Browser DTO contains no money, card payload or contact fields. No new privilege, RPC or migration.
## Slice A acceptance: Aktiva jobb

A1. For an eligible viewer, display real nonarchived jobs whose existing status is created or in_progress; exclude done/cancelled. Reuse shared Swedish status labels. An empty successful read says no active jobs; read failure is a retry state, not zero jobs. This is the bounded first-slice design choice under the accepted maintainable-design authority: existing lifecycle semantics, factual updated_at recency, inline missing-date markers and no invented totals or threshold. It does not retire any adopted 19.2 obligation.
A2. Order updatedAt descending, id ascending for ties and show actual last-updated date/time. 'Recently active' means this factual ordering; do not invent a 7-day threshold or infer field work from updated_at. Flag missing planned start OR end using explicit Swedish text. Both/no/one missing date fixtures are required. No guessed duration, expected hours or money.
A3. Display at most FIVE rows, with a sixth eligible row used only to set hasMore. The primary deep link is /jobs and row links are /jobs/[id]. Label this 'Senast uppdaterade aktiva jobb'; no tenant-total, status-total or missing-date-total is displayed. Say 'Visar de 5 senast uppdaterade' when hasMore=true. The result is a bounded current read, not a transactional audit/history summary.
A4. SELECTED no-migration route: new cookie-bound thin jobs table read, not application filtering of capped read_job_cards. Resolve tenant context and both Dashboard.View and Jobs.ViewAll first; return no widget/no query on denial. Query shape is from('jobs').select('id,title,status,planned_start_date,planned_end_date,updated_at').eq('tenant_id', trustedTenantId).is('archived_at',null).in('status',['created','in_progress']).order('updated_at',{ascending:false}).order('id',{ascending:true}).limit(6). These are existing supported client operators: direct jobs reads already select under request RLS; pipeline uses in/order; existing queries use limit. Status filtering and deterministic unique tie-break ordering occur server-side BEFORE the six-row transport bound. Local protected max_rows=1000 is larger than six; that cap is not read completeness or a total. Thus 1000 newer terminal rows cannot hide a later active row. This is equivalent existing read authority, not a new SECURITY DEFINER function or a grant.
A5. The existing jobs_select_own policy was altered to job_can_read(tenant_id,id) by 20261019133151; its current 20261019191746 definition checks auth.uid and manager role, montor current relationship or current job lead. SQL RLS remains authoritative under the cookie/anon client. Widget visibility for this first slice is explicitly Dashboard.View AND Jobs.ViewAll, matching accepted UX section4.10 default Admin/PL. A Montör-only, seller-only, economy-only or current-lead-only user gets no Aktiva jobb card; no read query is issued from this registration. Mixed-role viewers use union of effective existing capabilities, never the first role. Do not copy the RPC's broad card/money fields or change any role/relationship grant.
A6. Success requires an array of 0..6 well-formed rows with unique valid IDs, allowed status, valid updated_at and valid nullable planned dates, in the requested stable order. Any query exception/error, missing/null/non-array data or malformed/duplicate/order-violating row makes THIS widget unavailable with retry; never publish partial rows or empty success. Zero valid successful rows alone yields 'Inga aktiva jobb'. Five or fewer rows are displayed, the sixth is not a total. No source pagination is needed for this top-five contract because source eligibility and ordering precede the bound in ONE query. No post-limit filtering may remove a row silently. A future requirement for aggregate totals/all missing-date jobs would be a different query contract and cannot reuse these six rows as a complete source.
A7. Dashboard routing/landing stays unchanged; Montör still lands on Min dag and may open dashboard if permitted, without this role-default card. No permission matrix or RLS migration is proposed.
## Boundaries and retained story obligations

Accepted first-slice design: five most recently updated unarchived created/in_progress jobs, sixth hasMore, inline missing-date markers, no totals or numeric recency threshold. No new owner parity checkpoint or legacy exploration prerequisite. Preserve existing quote pipeline, onboarding, dashboard layout and permission/money contracts. Montor landing remains Min dag; pure montor/seller/economy/current-lead-only does not get this card.

Uppföljningar quick complete is NOT approved for implementation in this Slice A assignment. Veckans bokningar, Konflikter and Tidläget also remain required undelivered19.2 obligations. All FIVE widgets still govern full19.2/E19 completion. Do not mark the story or epic done after Slice A; record only bounded slice progress. No invented19.2a key, placeholder registration or silent scope retirement.

Excluded writes: scheduling/bookings/resources/time-reporting/Min dag/job workspace hosts; quote action/RPC; permission matrix/envelope/RLS migrations; Auth/Material/migration queue; global CSS/Dialog; onboarding behavior; Epic15 Preferences; CI/workflow/config/runtime carriers. No database or browser launch is authorized by this spec.

## Exact proposed implementation paths

Leaf additions:
- src/server/read-models/dashboard-active-jobs.ts
- src/components/dashboard/ActiveJobsWidget.tsx
- tests/unit/server/read-models/dashboard-active-jobs.test.ts
- tests/integration/rls/dashboard-active-jobs.rls.test.ts
- tests/e2e/dashboard/dashboard-active-jobs.e2e.spec.ts (source preparation only; General execution remains held)

Bounded shared integration, exact preimages before assignment:
- src/scope/manifest.ts: only jobs.widgets [] -> [active-jobs], exact independently reviewed postimage; Coordinator finite shared custody/native disposition required.
- src/scope/widget-registry.ts
- src/server/read-models/dashboard.ts
- src/components/dashboard/WidgetCard.tsx
- src/app/(app)/dashboard/page.tsx (REQUIRED page-owned eligible-widget loading fallback, no onboarding change)
- tests/unit/server/read-models/dashboard.test.ts
- tests/unit/components/dashboard/widget-state.test.ts

Bookkeeping: only this canonical spec plus own _bmad-output/auto-bmad/state/19-2-the-v1-widget-set.yaml and reports/19-2-the-v1-widget-set.md after actual native assignment. Worker cannot edit aggregate sprint-status, epic anchor/reports, global deferred ledger or workflow/config. SELECTED disposition: manifest is Coordinator-owned shared_paths ONLY, excluded from worker write_paths and retained under existing35.8 serialization for a separate exact integration step after source review. Worker may implement the other allowed A seams and browser-test SOURCE conditional on the eventual manifest gate. No claim that the slice is live/completed while activation or required evidence is pending. Native base_sha will be actual spec-only metadata commit, a direct child of protected7fd; no future hash is fabricated here.

## Executable tasks and verification

1. Implement thin guarded server source/filter/order/limit6 and allowlisted result; tests for all status/archive/missing-date combinations, equal timestamps/id tie, six-row hasMore, malformed/null/error versus zero and >1000 newer terminal jobs before an eligible active row. No post-limit eligibility filter.
2. Add ActiveJobsWidget with status text, factual updated time, missing-date marker, safe row links, primary /jobs link and loading/empty/error-retry/loaded/freshness states. Generalize only necessary WidgetCard label and discriminated dashboard load/render; per-widget failure isolation and page fallback retain pipeline/onboarding.
3. Run protected Node unit runner from admitted candidate: node --experimental-strip-types --import ./tests/support/register.mjs --test tests/unit/server/read-models/dashboard-active-jobs.test.ts tests/unit/server/read-models/dashboard.test.ts tests/unit/components/dashboard/widget-state.test.ts. Run typecheck/lint/manifest coherence per current repository package scripts. Record actual commands/results, not this planned intent as proof.
4. After SEPARATE guard-owned DB/synthetic fixture admission: child SUPABASE_TEST_REQUIRED=1 pnpm exec vitest run --project integration-parallel tests/integration/rls/dashboard-active-jobs.rls.test.ts. Use withWorkspaceFixture -> withJobsDepthFixture, distinct owned IDs/cleanup; prove current tenant, revoked membership, mixed roles, pure excluded roles and actual source filtering beyond1000 terminal rows. Capture executed/skipped counts; skips do not qualify. No General browser domain is consumed by these unit/isolated DB checks.
5. General browser runtime remains retained by blocked35.6. Source spec may be prepared, but production-mode browser/visual execution at360x640+desktop requires separate actual serialized resource/domain admission. Inspect loading/empty/error/retry/focus/links/hasMore and pipeline/onboarding regressions. No browser/fixture/DB/server starts from this plan; no final visual or Slice A completion before required executed evidence.

</intent-contract>

## Suggested Review Order

Author: implementation author for Story 19.2 Slice A.
Refreshed against the worker checkout based on `e5b452094ba0914ed2fc96916289c608f30bf7d1` after the 11 product/test paths were written.

### Dashboard entry and card states

Each eligible widget has its own loading boundary. Aktiva jobb uses the shared card shell and the existing dashboard refresh pattern, with Swedish labels from the job lifecycle.

- `src/app/(app)/dashboard/page.tsx:15` — `DashboardPage` keeps the existing onboarding sections above the widget grid.
- `src/app/(app)/dashboard/page.tsx:31` — `DashboardWidgets` resolves authority before choosing per-widget loading fallbacks.
- `src/components/dashboard/ActiveJobsWidget.tsx:25` — `ActiveJobsWidget` presents the bounded rows, job links, update times and missing-date markers.
- `src/components/dashboard/ActiveJobsWidget.tsx:77` — `ActiveJobsRetry` refreshes current server data while the affected card shows loading.

### Authority and result shape

The approved Slice A query applies the tenant, archive and lifecycle predicates in the source before ordering and limiting. The sixth row establishes whether the list has more. The existing permission matrix and SQL RLS govern access.

- `src/scope/widget-registry.ts:35` — `widgetRegistry` enrolls only the exact jobs manifest entry and preserves the quote registration.
- `src/scope/widget-registry.ts:47` — `eligibleWidgets` checks the dashboard and producer capabilities after validating actual manifest and registry coherence.
- `src/server/read-models/dashboard-active-jobs.ts:48` — `readDashboardActiveJobs` checks current authority before the cookie-bound jobs query.
- `src/server/read-models/dashboard-active-jobs.ts:79` — `projectActiveJobs` validates all rows, compares PostgreSQL microseconds and produces an allowlisted result or a local error.

### Verification and remaining gates

The server units exercise the approved query chain and bounded shape with injected responses. The synthetic manifest proves continued quote availability on a jobs read error. The integration and browser sources identify the checks to run after their separate admissions.

- `tests/unit/server/read-models/dashboard-active-jobs.test.ts:44` — `applies trusted tenant` verifies A1–A5 query shape, including newer terminal rows and active/archive filters.
- `tests/unit/server/read-models/dashboard-active-jobs.test.ts:109` — `refuses any malformed` verifies A6 failure without partial success, including an invalid sixth row.
- `tests/unit/server/read-models/dashboard.test.ts:606` — `Aktiva jobb activates only` exercises the manifest/capability intersection, local read fault and independent widget selection.
- `tests/unit/components/dashboard/widget-state.test.ts:189` — `Aktiva jobb loading` prepares markup checks for local state semantics, links and successful empty.

### Actual RLS and browser verification

- `tests/integration/rls/dashboard-active-jobs.rls.test.ts:9` — `Aktiva jobb reads only the current tenant` prepares the authenticated database query proof with 1,001 newer terminal rows.
- `tests/integration/rls/dashboard-active-jobs.rls.test.ts:51` — `Aktiva jobb honors the current role union` prepares role, current job lead and membership revocation checks with the owned workspace fixture.
- `tests/e2e/dashboard/dashboard-active-jobs.e2e.spec.ts:59` — `distinguishes empty from top-five` prepares the production-server happy path at 360×640 and desktop.
- `tests/e2e/dashboard/dashboard-active-jobs.e2e.spec.ts:80` — `streams a local skeleton` prepares held-read, retry and sibling availability assertions for a separately admitted dashboard proxy.

Evidence: Node 22.23.2 executed the two read-model unit files and the existing widget-registry and manifest-coherence unit files. 64 passed, zero failed or skipped. Tracked whitespace checks passed.
Limits: Manifest activation stays with the Coordinator. Dependency-backed markup, typecheck, lint, production build, authenticated RLS, browser/visual and route-level onboarding verification are pending. The source-only Playwright proxy scenario needs a separately admitted runtime and test selection. The four remaining 19.2 widgets and all broader completion and release decisions remain open.

## Execution progress

- Owner approved Slice A only. Implementation source and test preparation are present in the 19.2 worker checkout. Shared manifest enrollment remains Coordinator-owned and pending.
- Author ran the dependency-free Node 22.23.2 suite covering the two dashboard server unit files, widget registry and manifest coherence. 64 passed, zero failed or skipped. Tracked whitespace checks passed.
- Dependency-backed markup unit, typecheck, lint and production build are pending. Isolated RLS requires an admitted workspace fixture and SUPABASE_TEST_REQUIRED=1. The 360×640 and desktop browser tests are source-only. The General browser domain is held by Story 35.6, and the fault and retry case additionally needs the supported dashboard read proxy.
- The author prepared a verified review trail for the exact source handoff. The planning review order inside the intent contract is preserved until its canonical reconciliation is approved.
- Uppföljningar, Veckans bokningar, Konflikter and Tidläget remain in Story 19.2. Development completion, release readiness, visual acceptance and publication have no qualifying evidence from this author step.
