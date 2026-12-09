---
title: 'Material Usage and Material Requests'
type: 'feature'
created: '2026-12-08'
status: 'ready-for-dev'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/process/review-order.md'
  - '{project-root}/docs/process/development-completion-policy.md'
  - '{project-root}/docs/process/local-setup.md'
  - '{project-root}/docs/quality/ci.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem.** Current job members need a connected way to record material used and submit requests. Responsible handlers need to manage requests while protected valuation and each workflow's history remain distinct.

**Approach.** Deliver one entitled Material tab in the existing Jobb/Projekt workspace. Bind all twelve numbered requirements and their scenarios to the [exact approved contract](<../Kopplas-Story-17.1-Contract(1).md>) and [SPEC kernel](../SPEC.md).

## Boundaries & Constraints

**Always.** Resolve one current company and current actor. Booking alone never grants Material access. Retain independently entitled member, manager and handler rights. Keep field reads and errors price-free. Preserve transactional history, audit, valuation, receipt and applicable notification event as specified. The permanent job-status guard was integrated and finalized at `6a37b202dd6bee32eac30d2da3e6b2ceb3f1aef4`. Recheck current authority and status after waiting and preserve existing lock order.

**Block if.** Exact source, holder scope, migration order, normal capacity, worktree/actor allocation or separate write release is missing. Bind the independent valuation authority before exposing financial correction. Resolve required runtime/closeout evidence under this story's own plan. The previous waiver applies to the prerequisite only. This file's status describes source readiness for review and supplies no dispatch authority.

**Outside scope.** Payment plans, economy rollup, billing, supplier and stock/purchasing flows, uploads, AI, customer portal, email release, and offline/PWA. Keep existing Jobs visibility and the permanent status guard.

</intent-contract>

## Code Map

- `supabase/migrations/`, `src/scope/manifest.ts` and `tests/integration/rls/` — gated schema, current tenant/role contracts, exact H4 inventory and policy proof. Root assigns one forward migration after serialization.
- `src/server/commands/jobs/`, `src/server/read-models/job-workspace.ts`, and `src/features/jobs/job-workspace-domain.ts` — checked action and read seams. The existing job route hosts both container types.
- `src/server/notifications/registry.ts`, `src/server/jobs/producers.ts` and `src/app/api/jobs/run/route.ts` — in-app enrolment and authenticated bounded dispatch.
- `src/app/(app)/jobs/[jobId]/page.tsx` and `tests/e2e/jobs/job-workspace.e2e.spec.ts` — connected workspace and existing guarded smoke entry.

## Tasks & Acceptance

Read the companion's scenarios as written. The rows below route each requirement to evidence for the same candidate.

| Contract requirement | Required proof |
| --- | --- |
| `E17-1-ACCESS` | Read/action/reconciliation matrix for own-job member, booking-only user, independently entitled handler or manager, out-of-scope and other-company actors, and revoked entitlement. |
| `E17-1-T-ARTICLE-PRICE-ABSENT` | Distinct real units, actionable absent-unit validation, changed-unit reconfirmation and no monetary exposure. |
| `E17-1-T-USAGE-QUANTITY` | Positive decimal through three fractional places, no rounding/conversion of input, atomic physical facts and capture-time sell snapshot, distinct absent/evidenced-zero cost. |
| `E17-1-USAGE-LINEAGE` | Reasoned author/manager void or replacement against current revision, immutable originals, entitled valuation successor for incurred facts and permanent terminal physical freeze. |
| `E17-1-RECEIPT` | Durable authorized receipt, duplicate/conflict and rollback proof for usage and request, original-identity reconciliation after response loss, generic denial after revocation. |
| `E17-1-REQUEST-CREATE` | Lead-first, responsible Projektledare fallback and explicit unassigned, plus eligible manager assignment with usage unchanged. |
| `E17-1-T-REQUEST-TRANSITIONS` | Exact state/actor matrix, ordered history, reasons, contention and reassignment. Fulfilment changes request state only. |
| `E17-1-TERMINAL` | Entitled history and reasoned manager cancel-only exception for existing unfinished requests under both terminal statuses, including historical status-only done. Preserve incurred facts. |
| `E17-1-T-REQUEST-NOTIFY-AFTER-COMMIT` | Single default-enabled nonessential in-app category, current recipient rules, opt-out, stale/self suppression, dedupe, retry without repeat mutation, and checked destination. |
| `E17-1-UI` | Real persistence and recovery on Jobb and Projekt at 360×640 and manager laptop width, accessible labels/controls/status, honest loading/empty/denied/pending/error/confirmed and isolated drafts. |
| `E17-1-ADMISSION` | Inherit the integrated guard, then verify both capture/terminal lock orders and authority loss while waiting on the new exact head. |
| `E17-1-SCOPE-EVIDENCE` | Active jobs manifest, exact H4 inventory and named RLS policy/command/roles, aligned in-app registry and constraints, correct Materialförfrågan/Materialförfrågningar, and exact-head evidence. |

## Spec Change Log

## Review Triage Log

## Verification

Record exact-head unit, static, build and containment results, empty reset and required-mode DB/RLS and recovery results, and guarded connected Chromium with owned Stops. Record executed, failed and skipped counts for the required cases, independent High review, and exact-head CI. Re-verify the actual integration candidate through the normal story-PR lifecycle. Development evidence and production release authority are separate.
