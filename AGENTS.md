# Agent Instructions

Current project phase: Phase B / Legacy Parity Release. Product implementation
requires an approved story (or an ADR-backed task) AND must respect the scope
manifest — the single machine-readable source of truth for what surface is
active vs pending: `src/scope/manifest.ts` (ADR-B003). A module's **live surface**
(nav, tenant tables, widgets, notification categories, public surfaces, file
owner types) may exist only when that module is `active`; a module is flipped
`pending → active` in the **same PR** as its first schema/nav change (per-epic
activation, FR129). **`deferredFileToken` is the deliberate exception — it is
PENDING-only governance metadata, not live surface:** a pending module carries
the token that its module's files would use, and the file-index deny-list is
DERIVED from exactly those pending tokens (a token on an `active` module would
mean the deny-list blocks a shipped module's own files, so activation drops it).
Do not read the active-only rule as applying to deferred tokens — the manifest,
its coherence validator, and the deny-list tests all encode the opposite.

Mandatory rules:

- Treat the Lovable app as a behavioral oracle only. Do not copy code by default.
- Baseline plan: [docs/planning/saas-rebuild-phased-plan-2026-06-07.md](docs/planning/saas-rebuild-phased-plan-2026-06-07.md); Phase B/C direction: [docs/planning/post-phase-a-plan-2026-07-08.md](docs/planning/post-phase-a-plan-2026-07-08.md).
- **Scope is manifest-governed.** Phase B delivers the legacy parity inventory plus the two sanctioned additions (Fortnox integration, multi-tenant productization), wave-tagged B1a/B1b/B2/B3 in `src/scope/manifest.ts`. Every scope guardrail (the file-index deny-list, the nav guardrail expected set, the H4 tenant-table inventory, the deferred-token scope scans) DERIVES from the manifest; the coherence validator enforces presence AND coherence. Fail-loud is retained: any surface not manifest-listed fails CI (FR129/FR130).
- **Deferred to Phase C (hard exclusions — the Phase C ledger, PRD §14). No exceptions without a new owner decision:** all AI flows (DoU/self-inspection/tender/panel-image/KNX/supplier AI parsing, RAG chat, any AI job or mutation); live supplier vendor APIs (Ahlsell/Rexel/Solar/Sonepar — file import only in Phase B); customer portal / online acceptance (BankID/portal signing — end customers do not log in); bookkeeping integrations beyond Fortnox; the public anonymous suggestion endpoint (P70); net-new features beyond the parity inventory + the two sanctioned additions; the full-release legal/GDPR program parked in Phase A (customer-facing disclaimer wording `A22`-tax, retention program, authoritative tax-number ownership NFR15); a native mobile app; self-serve tenant signup (until N-2 resolves).
- Phase B module stories DO create database migrations, add dependencies, and modify app code — under manifest governance (an activation story flips the module `active` in the same PR as its schema/nav change). Process-only / docs-only tasks still do NOT create migrations, add dependencies, edit `.env`, or modify app code.
- No service-role access from client paths. No unauthenticated privileged functions. Unauthenticated surfaces are limited to the ADR-B004 closed set of three (calendar feed, asset QR, email unsubscribe), each carrying no privileged capability.
- Use the deeper docs in `docs/process`, `docs/quality`, `docs/security`, and `_bmad-output/project-context.md`.
- A live demo deployment exists (Vercel `enhancior/kopplas` + Supabase `Kopplas`): see [docs/process/demo-environment.md](docs/process/demo-environment.md). Migrations flow repo→demo via `supabase db push` after merge; CI and tests never target the demo project.

## Standing production migration authorization — owner decision 2026-10-29

Until the owner reports that Kopplas has real users, applying production database
migrations for approved project work is standing-authorized; do not request
separate migration-application approval for each story. The owner confirms the
project has never been released and has no older released callers. This does not
waive independent sensitive-work review, exact target/source verification,
ordered forward-only migrations, applied-migration immutability, post-application
verification or stopping to reconcile uncertain/partial outcomes before retrying.
CI and tests must still use isolated resources, never the production/demo project.
This authorization does not authorize database resets, history rewrites or
unrelated destructive operations. Once real users are reported, reassess the
production migration approval and compatibility policy before further application.

## Agent Model and Effort

Use the newest released available Sol model (currently `gpt-6.2-sol` on the
qualified desktop executor) by default for Codex primary agents, generic subagents, named
roles and external Codex review. Owner-authorized exception: non-sensitive
planning, coordination, readiness assessment and task decomposition may use
the newest released available Astra model with `low` effort. This applies to
primary agents and planning/coordination subagents. Keep implementation and
review delegates explicitly on Sol; never inherit Astra into those roles.
Sensitive decisions require the selected Sol model at High effort in a delegate, even inside planning. Use `low` by default for ordinary
BMAD development AND review, including implementation, documentation, planning
and follow-up review; `high` for tenant isolation, tenancy/provisioning, RBAC,
permissions, authentication/authorization, security/RLS, secrets/public tokens,
money/tax, transactional integrity and critical conflict resolution. Use Medium
only when a non-sensitive Low attempt needs additional reasoning. This owner
decision supersedes the installed BMAD instructions' older model preferences.

Owner decision — 2026-12-01: for every future assignment, select the newest
released model actually available to the executing account and environment
within that role's already assigned family. Resolve Sol, Astra, Terra and Luna
independently wherever genuinely assigned; never infer matching version numbers
or invent model IDs. Historical profile names never change a Sol role's family.
Configuration IDs are qualified seeds, not version locks. Reuse the executing
host's model catalog and existing capability preflight; record the exact resolved
ID in route evidence and pass that same ID to the executor. Routine same-family
version upgrades require no new owner decision. Preserve effort floors,
independent review and required delegation. Retained active assignments and
historical evidence stay unchanged; resolve anew for future dispatches without
restarting agents or repeating completed verification merely for a version.

Apply the policy to every nested handoff as well as the orchestrator. Record
BMAD route choices before dispatch, retain independent review, and escalate an
in-flight task's effort with a recorded reason instead of changing models.
Effort selection and escalation are already authorized: never ask permission
for them. A Low orchestrator explicitly spawns a High delegate for sensitive
work; every nested implementation/review handoff does the same. Select from
the actual task/diff, not the mere presence of tenancy boilerplate in this
multi-tenant project. Do not inherit Low for a sensitive task or claim the
running primary session was reconfigured when only a delegate was changed.
See [the routing policy](docs/process/agent-model-routing.md) for settings,
phase defaults, task-specific overrides and session reload limits.

## Development completion policy

**Owner decision — 2026-10-19:** Follow [development completion and release validation](docs/process/development-completion-policy.md). Ordinary completion requires applicable static/build checks, focused unit/integration integrity evidence, independent review and essential browser smoke. Track exhaustive browser matrices, screenshots, visual/manual checks and polish as deferred release validation; never mark unexecuted work passed. Distinguish development complete from release ready. After two failed attempts choose a simpler safe route or record blocker owner, evidence, next action and resume condition. Reuse unchanged independent review with verified provenance. Keep heartbeats compact. Deliver one final epic PR; concrete narrow prerequisites are allowed, while split publication needs owner approval before publication. Existing paused chats stay paused until explicitly resumed. Preserve resource guard, sensitive review, scope and merge/deployment approval boundaries.

## Parallel development ownership

Ordinary Auto-BMAD epic runs remain sequential. Concurrent story implementation
requires the opt-in coordinator/worker protocol in
[docs/process/parallel-auto-bmad.md](docs/process/parallel-auto-bmad.md), explicit
shared claims and separate worktrees. A copied epic anchor is not a new assignment.
Keep existing legacy sessions excluded by their actual write scope. Only the
coordinator updates aggregate progress and integrates verified worker results.
Do not hot-upgrade a running loop or use heartbeat age alone to take its work.

## Preview deployments and production merges

**Owner decision — 2026-11-03:** [Automatic deployments and merged-main Preview delivery are restored](docs/process/automatic-deployment-delivery-2026-11-03.md). Production remains the existing `main` Git integration; `codex/merged-main-preview` mirrors merged main for its distinct stable Preview. This supersedes the October16 Preview disable and the corresponding October25 restrictions. Existing required CI, independent review and merge requirements remain; do not run automatic post-merge retry/redeployment loops. The owner separately authorized the current-main production deployment. Keep actual provider and backend evidence separate from release readiness; `release_ready=false` remains until its existing release-validation requirements are met.

## Code Review Rules

- Future completed implementation stories must contain one author-written `## Suggested Review Order`, following [the project convention](docs/process/review-order.md). The implementation/fix author refreshes rationale, verified stops and evidence after fixes; reviewers check it against the final change. Use the project BMAD hooks and section scaffold; do not backfill historical stories. The auto-bmad root delegates this work and never authors story code or spec content.

- Report concrete, production-reachable defects introduced by the PR that affect correctness, security, tenant isolation, data integrity, or customer-visible output. Before reporting a missing guard, verify whether an enforced downstream validator, database constraint, trigger, or authorized wrapper already blocks the path; if it does, report only an identified bypass.
- On follow-up commits, prioritize regressions in changed lines and unresolved consequential findings. After three completed review rounds, do not start another broad pass; limit follow-up review to regressions in the latest fixes and unresolved serious findings. Distinguish a reachable defect from optional defense-in-depth by naming the caller, authorization level, and invariant bypass.
- Leave deterministic formatting, lint, and schema-shape checks to CI. Do not restate them as review findings unless the PR disables or bypasses the check.

<!-- bmad:context -->
<!-- Verified 2026-09-23 against f92e47c9f9e1ca82568c2bb3af1a8d0160a2e826. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## Kopplas

The product was renamed from ElproSaas on 2026-10-09. Follow
[ADR-B013](docs/decisions/ADR-B013-kopplas-product-name-and-compatibility.md):
use Kopplas for current branding, preserve historical records and versioned
compatibility identifiers, and consult the [rename status](docs/process/kopplas-rename-status.md)
for current deployment addresses.

Kopplas is a multi-tenant application for electrical contractors, built with Next.js, TypeScript, and Supabase. Planning lives under `_bmad-output/planning-artifacts/`; shared governance lives in this file and `docs/`.

## Where things are

- For Phase B architecture changes, read `_bmad-output/planning-artifacts/architecture-phase-b.md`; current amendments supersede historical Phase A guidance.
- For money/tax changes, follow architecture-phase-b §12A and the shared `src/lib/money/` implementation.
- For quote lifecycle or PDF-provenance changes, read `docs/decisions/ADR-B008-quote-review-authority-and-derived-artifact-validity.md`.
- For role, permission, or operator-console changes, follow architecture-phase-b §§3.3 and 15.4; `Platform.Operator.Access` is non-granting platform metadata.
- For hosted tenant provisioning, follow `docs/decisions/ADR-B010-tenant-provisioning-production-enablement.md` and `docs/security/tenant-provisioning-production-readiness.md`; require its recorded release approval before enablement.
- For deeper domain and implementation conventions, read `_bmad-output/project-context.md`; retain its recorded lessons while checking historical claims against current decisions and the scope manifest.
- For local database or browser verification, read `docs/process/local-setup.md`, including resource ownership and cleanup requirements.

## Running and verifying

- For required integration/RLS evidence, set `SUPABASE_TEST_REQUIRED=1` and inspect executed/skipped counts; unavailable services can otherwise skip suites. Explicitly skipped tests are not coverage.
- Use Playwright's configured production web server; do not substitute `next dev`, whose HMR socket prevents hydration in headless Chromium.

## Conventions that differ from defaults

- Follow ADR-B009 for field workflows: connected responsive web at 360×640, explicit failure/retry, and success only after server-confirmed persistence. PWA installation, durable offline storage, queues, and synchronization remain Phase C.

<!-- /bmad:context -->

## Frontend PR labeling

- Any agent creating or updating a PR that changes frontend pages, layouts,
  components, styles, or other user-facing UI must add the `agent-fix` label
  and verify that it is present before handing off the PR.
- This also applies to mixed frontend/backend PRs.
- Respect an explicit owner opt-out from labeling for a particular PR.
- The label does not bypass the remediation policy, required reviews, checks,
  or separate authorization to merge or deploy.

## Manual visual acceptance — owner decision 2026-10-28

Whenever an agent requests manual visual review or acceptance, its final chat
message must end with the relevant images embedded using Markdown. Label each
image with the screen, state, viewport and candidate revision; distinguish
implemented captures from design references and controlled/synthetic states.
Use absolute local image paths in Codex and durable revision-bound image links
for PR evidence. If embedding is unavailable, provide exact clickable image
links in that same message and explain the limitation. A PR or folder link alone
is insufficient. For larger sets, embed the primary desktop/mobile views and
provide exact links to the remaining acceptance images. Refresh the images after
visual fixes, disclose missing evidence, and distinguish preliminary feedback
from formal acceptance. Never ask the owner to locate the images themselves.

## Sequential Auto-BMAD publication — owner decision 2026-10-28

Fresh ordinary sequential epics assess approved actual visible scope once: any
UI selects isolated main-target PRs for every story; no UI retains the epic PR.
Existing anchors, 35.2, single-story and explicit parallel routes remain unchanged.
Follow `.agents/skills/auto-bmad/references/sequential-pr-strategy.md`; keep source
order/checkpoints, qualified merged dependencies, current-head gates and merge
authorization. Pending review/visual/merge is resumable and never epic completion.
