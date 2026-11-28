---
title: '15.4 shared field surface correction'
type: bugfix
created: '2026-11-28'
status: in-progress
review_loop_iteration: 0
baseline_commit: 'db72f963c2c07d9ef759ecdaa84a426d29a0179c'
context:
  - docs/process/review-order.md
  - docs/process/agent-model-routing.md
  - docs/quality/frontend-quality-gate.md
  - docs/process/bounded-workflow-operating-policy.md
  - _bmad-output/implementation-artifacts/epic-15-context.md
  - _bmad-output/auto-bmad/preparation/story-15-4/current-contracts-and-design.md
  - _bmad-output/planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/EXPERIENCE.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Known white time-report sheet/page consumers retain legacy white fields, gray borders and blue outer focus rings instead of the accepted contextual fill and inset ink focus.

**Approach:** Correct only the shared timeReportFieldClass export, preserving dimensions, semantics and data behavior. This is a bounded correction to completed Story15.4, not a new story or release acceptance.

## Boundaries & Constraints

**Always:** Change only the export at src/components/time-reports/TimeReportForm.tsx:5 after fresh holder allocation, plan validation, writer ACK and activation. Preserve min-height/width/padding/font/radius, native input/fieldset/disabled/required/validation semantics, labels, all handlers, authority, operation identity, retry and persistence behavior. Root owns Git/state/bookkeeping.

**Ask First:** Return any need for another product path or runtime authority to the existing coordinator allocation route; do not infer permission or a new human checkpoint.

**Never:** Edit NoTenantAccess, other exports/markup/consumers, schema/dependencies/environment/tests or old Story15.4 spec/state/delivery. No provider dispatch, merge, deployment, native claim change or resource launch from this plan. Full25, human canonical, physical/AT and final-base gates stay open.

</frozen-after-approval>

## Code Map

- Form:5 defines the export; :25-35 consumes it for select/date/text/datetime-local/textarea; fieldset and linked-job disabled semantics remain unchanged.
- TimeReportWorkspace:27,31 week/person/job filters; TimeReportReview:31 textarea. TimeReportEntry shares white Dialog through Workspace, My Day, scheduling BookingBlock and resources BookingEntry. Applicability: retained shared-field-surface readback.
- DESIGN:120,230,236,268 owns contextual n050 fill/borderless/inset1px ink. globals.css binds sunken/ink; DocumentFilters:16 is a utility example only, not a rendered oracle. EXPERIENCE preserves keyboard, labels and dialog behavior.
- Baseline `3b51ccca8a30e0556e9fea210ec0704c4176872d`; Form blob `ff51b40c8ce4a51e2f4e5e38587d5f3466ca21d8`. Exact pins/full verification matrix remain in the frozen private author plan; current correction preserves Story15.4 context and history.

## Tasks & Acceptance

**Execution:**
- [x] `src/components/time-reports/TimeReportForm.tsx` — replace only timeReportFieldClass value with `min-h-12 w-full rounded-md border border-transparent bg-sunken px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink`.
- [ ] `_bmad-output/implementation-artifacts/spec-15-4-shared-field-surface-correction.md` — maintain this separately allocated correction record and author its actual review trail after evidence exists.
- [ ] `_bmad-output/implementation-artifacts/epic-15-context.md` — normal generated context in new owned checkout only, if its actual cache-validity check fails; follow context-boundary/context-boundary.md. Preserve old checkout cache/history.

**Acceptance Criteria:**
- Given known white consumers, when enabled fields rest, then sunken fill and transparent visible border replace white/gray styling with unchanged box geometry.
- Given Tab/Shift+Tab navigation, when each field type gains visible focus, then a 1px inset ink line replaces the outer blue ring without layout movement or obstruction.
- Given required/invalid/disabled/locked states, when inspected or navigated, then validity, labels, values, focus eligibility and existing state behavior remain unchanged.
- Given final diff, when reviewed, then only this product export changes.

## Spec Change Log

- Initial canonical correction derives the validated private draft; frozen intent is byte-preserved. Prior records remain immutable.

## Design Notes

Retain the existing transparent 1px border allocation to avoid changing auto-height/content geometry. Keep min-h-12/w-full/px-3/py-2/text-sm and rounded-md (default6px) unchanged; canonical8px radius is a residual outside this correction. Inset ring changes paint without outer expansion. Preserve existing fieldset opacity/disabled styling rather than silently expanding scope.

## Verification

After activation: exact diff/postimage, `pnpm exec eslint src/components/time-reports/TimeReportForm.tsx`, `pnpm exec tsc --noEmit`, `git diff --check`; inspect generated token/inset CSS. No class-string mirror tests. Record revision/outcomes.

Candidate-bound production render and Tab checks at1280x800 and360x640 cover Form field types, Workspace week/person/job filters and Review textarea, rest/focus/invalid/disabled plus overflow/scroll reachability. Open/focus/close shared sheet from all four entry routes; full type sweep can use one positively equivalent sheet. Reuse disposable fixtures; no saves solely for styling. Unreachable locked states remain explicit pending evidence.

Runtime requires candidate-bound production server, fixture/browser custody and current guard admission; no next dev/demo or launch now. Missing route means runtime pending. Prior40 captures/six raster samples are references, not changed-field acceptance. Frontend quality gate requires current-head affected-surface evidence and independent image review or authenticated owner acceptance; reference approval remains separate. Preserve all-five exact-head CI and full25/human/physical/AT/final-base gates. Review only correction regressions/unresolved serious findings; no fourth broad pass. Author writes one current Suggested Review Order after actual evidence and validates references, without historical backfill.


## Current Implementation Evidence

Author `/root/e15_shared_field_author_low`, Sol Low. Source activation binds actual baseline `db72f963c2c07d9ef759ecdaa84a426d29a0179c`. Only the approved class value changed; exact replacement reversal reproduces every original source byte including CRLF. Min-height/width/padding/font/radius/border width and all nonliteral code are unchanged. This is source evidence, not rendered geometry or contrast acceptance.

Normal sprint sync is a no-op: original Story15.4 is already done, later than in-progress; the sync substep prohibits regression. No old story/sprint/state/context/delivery edit was made. This correction remains in-progress and incomplete. Step03 cannot exit until its actual acceptance requirements are met. Dependency-qualified ESLint and TypeScript passed; generated CSS, candidate-bound production renders/Tab states, frontend acceptance, narrow independent review and applicable final gates remain unrun/pending. No delivery/status completion or Step04 broad review is invoked.

## Suggested Review Order

Author: `/root/e15_shared_field_author_low` (implementation author).
Refreshed against the working-tree one-export correction over `db72f963c2c07d9ef759ecdaa84a426d29a0179c`; not a completed frontend handoff.

### Shared field paint with unchanged behavior

Keep the allocated 1px border transparent to preserve content sizing; use sunken fill and inset 1px ink focus on the positively established white consumers. Preserve rounded-md and every nonliteral source byte so this correction cannot alter operation or validation handlers.

- `src/components/time-reports/TimeReportForm.tsx:5` — `timeReportFieldClass`: sole product delta; token/focus changes only.
- `src/components/time-reports/TimeReportForm.tsx:23` — `fieldset`: existing locked/disabled behavior preserved.
- `src/components/time-reports/TimeReportWorkspace.tsx:27` — `timeReportFieldClass`: week-date shared consumer.
- `src/components/time-reports/TimeReportWorkspace.tsx:31` — `timeReportFieldClass`: person/job filter shared consumers.
- `src/components/time-reports/TimeReportReview.tsx:31` — `timeReportFieldClass`: locked review textarea shared consumer.

### Evidence and remaining gates

Exact pre/post replacement-reversal check demonstrates all bytes outside the allowed value are unchanged. `git diff --check` checks whitespace only. Source inspection establishes caller applicability, not visual outcomes. Dependency-qualified direct Node ESLint (selected Form, --no-cache and admitted fresh cache path) passed exit0 in5.97s; direct Node TypeScript (--noEmit --incremental false --pretty false, actual project tsconfig) passed exit0 in42.77s. Both emitted zero diagnostics. Child cwd was this checkout and compile-cache was verified DISABLED; all37 named dependency/config pins and source matched afterward, with no admitted lint cache/buildinfo/generated Next types produced. Existing next-env.d.ts and .next/types were absent: this is ordinary configured source checking, not generated-route or production-build coverage. The retained installation junction is preserved; posthash equality does not prove no transient writes. Generated CSS and visual checks remain pending. Candidate-bound production render, keyboard/validation/disabled-state checks and frontend quality acceptance remain pending; prior40 captures and six bounded raster samples do not prove these changed field states. The three historical broad review rounds remain consumed; subsequent review is confined to this correction and unresolved serious findings. No source-complete, all-ACs-met, development-complete, release, physical/AT or final-base claim is made.


Static evidence: admitted direct Node argv and complete empty stdout/stderr are frozen privately under static-check-execution/two-check-results-01.json and postflight-01.json. No package-manager/install/build/server/browser/fixture/provider action occurred. The focused source change remains unchanged; frontend completion and Step03 exit remain blocked.

Review-order checker: direct Node scripts/verify/check-review-order.mjs on this correction spec passed exit0, one section and five references, zero errors; this validates references, not design acceptance. git diff --check passed.
