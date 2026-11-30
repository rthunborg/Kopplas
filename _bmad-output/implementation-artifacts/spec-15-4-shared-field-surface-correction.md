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
- [x] `src/components/time-reports/TimeReportForm.tsx` — replace only timeReportFieldClass value with `min-h-12 w-full rounded-md border border-transparent bg-sunken px-3 py-2 text-sm focus-visible:outline-none focus-visible:inset-ring-1 focus-visible:inset-ring-ink`.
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

Normal sprint sync is a no-op: original Story15.4 is already done, later than in-progress; the sync substep prohibits regression. No old story/sprint/state/context/delivery edit was made. This correction remains in-progress and incomplete. Step03 cannot exit until its actual acceptance requirements are met. Dependency-qualified ESLint and TypeScript passed; generated CSS, candidate-bound production renders/Tab states, frontend acceptance and applicable final gates remain unrun/pending; the narrow latest-source review is recorded below. No delivery/status completion or Step04 broad review is invoked.

## Suggested Review Order

Current radius/mobile correction guide for testedbd352e1975d4ba615da84eaa890d4e0c7fcb2560. Historical quoted trails remain unchanged. Current bounded browser/visual evidence is recorded at the end; broader acceptance gates remain open.

### Match the accepted shape and readable phone grouping

- `src/components/time-reports/TimeReportForm.tsx:5` — `timeReportFieldClass`: existing radius-control8px token only.
- `src/components/time-reports/TimeReportWorkspace.tsx:31` — `review&&authority?.canReview`: phone one column, desktop two, same native controls.

### Keep actual keyboard and visual evidence separate

- `tests/e2e/shared-field-surfaces.e2e.spec.ts:120` — `expect(rest.radius)`: strict8 source/native assertion passed in both original cases.
- `tests/e2e/shared-field-surfaces.e2e.spec.ts:122` — `rest.viewportContained && rest.centerHit`: genuine hit safety and bounded phone full-row geometry passed.
- `tests/e2e/shared-field-surfaces.e2e.spec.ts:184` — `review-person-filter`: original two cases retain real keyboard traversal and image linkage.

### Preserve exact product-source affinity in the field-only producer

- `.github/workflows/auto-bmad-parallel.yml:826` — `c900c90f`: checkout guard retains exact corrected Form binding.
- `.github/workflows/auto-bmad-parallel.yml:1694` — `c900c90f`: generated projector retains the same exact binding.

Both exact guards and strict radius8 predicate remain enforced in the tested successor. Independent paired evidence review and bounded current visual comparison qualify only this source/run and sampled states. The notes-only child must preserve complete tested-code identity; passing this narrow run does not close exhaustive matrix, human visual, physical/AT/daylight, workload, combined final-base, merge or release gates.

## Latest Compiled Focus Fix

Actual production CSS for181d exposed a token collision: ring-inset emitted both inset geometry and a pale color selector after ring-ink. Earlier static checks passed but did not detect that visual regression. Corrected only the focus utilities to focus-visible:inset-ring-1 and focus-visible:inset-ring-ink. Actual installed Tailwind4.3.1 compiler, using current globals.css and its installed full theme/preflight, emits `--tw-inset-ring-shadow: inset 0 0 0 1px var(--tw-inset-ring-color, currentcolor)` and `--tw-inset-ring-color: #0d0d0f`; no competing pale focus color occurs for these candidates. No global tokens changed. Exact byte reversal reproduces the181d Form source; sizing,6px radius, disabled/validation and behavioral code remain unchanged.

Evidence is the private author-compiled-focus-fix/compiler-proof-01.json with old/corrected emitted CSS and exact installed compiler/input hashes; child-only compile cache was disabled. This is actual compiler evidence, not corrected production UI acceptance. The retained181d build and earlier ESLint/tsc results remain historical to their exact source; Corrected-source direct Node ESLint passed exit0 in2.18s and TypeScript passed exit0 in23.85s with no diagnostics; final reference checker passed exit0 in0.06s (five references, zero errors). Exact commands/results and37 unchanged before/after pins are retained in current-static-final-handback-01.json. Source and spec were frozen throughout that static pass; no generated Next types existed. Corrected production build/render/keyboard/visual gates remain pending. Preserve all broader human/physical/AT/final-base holds, the three broad-review cap and in-progress status. This correction's independent review targets latest-fix regressions only.


## Current Corrected-Source Review and Static Evidence

The independent latest-source review completed under the original three-round cap, targeting this focus correction only (Root-bound receipt68b36a and freezedbbb133). It does not establish frontend visual acceptance. The installed compiler proof remains the exact isolated candidate-utility evidence: 1px inset ring and ink color, no competing pale selector. The181d production CSS pale-ring regression remains retained; its production build cannot prove the corrected source.

Corrected-source ESLint and TypeScript both passed with empty stdout/stderr; reference checker passed. The static handback SHA256 is cb6eaa321d2b3fa5f09d8f5e60b8e6b1e02c9f136355d69db72170e0fa0fb543. All37 named controls matched afterward, cache/buildinfo/next-env/.next/types stayed absent, and the junction was preserved. This is source/static evidence with no generated-route coverage or transient-write attestation. Author refreshes the same Suggested Review Order against frozen Form blob57a36f55874784bcb2365d78f8104035c82c54d2; its source/consumer stops remain unchanged. Corrected production build, current-head rendered field states, keyboard checks, frontend gate and broader human/physical/AT/final-base gates remain pending; in-progress/Step03 incomplete persists.

## Approved Isolated Hosted Verification — 2026-11-28

### Authority, frozen product and staged ownership

The owner approved decision packet `d1f6a70a81d8eefd93e30afc5d917c6e2c38d99590c2f36899043c541b3b2705` in turn `01a2232d-09b9-79b3-aab5-09e216685e9f`, message `01a2232d-0d65-78d0-b2c2-1a1792c2d6aa`. Fresh coordinator scope `fe94bcd780ad541d3a9db5f279389a8687fe640969e84f8565a7ea8287312340` and allocation `578749a03a5f16d6e5a348d33f1f92eb56042ab32007352c723b62ecc5f18968` authorize exactly the four verification paths below. This is the explicit verification-only exception to the original kernel's no-test/no-runtime-plan scope; the original kernel, product intent and one-export behavioral boundary above remain byte-preserved. It adds no product feature, live surface or schema capability.

Sole author `/root/focused35_native_intake_prep_high`, Sol6.1 High, uses clean isolated branch `codex/e15-shared-field-hosted-verification-20261128` at base `4fbbf4e1c3b90d678639a9223cc0f228927a71c2`, tree `66085995b197cce1c4229263250cfe5598b1af54`. Product Form blob `57a36f55874784bcb2365d78f8104035c82c54d2` is READ-ONLY. Initial source preimages are workflow blob `44ecb4a6ea61249d002a7dda8e41f4ca59811abb`, spec blob `951fb02ab5e73c978e0dcec4b279c461945c36fd`; the new test/config are absent. Positive author ACK `9a8fa508ce9c717751122f39569bf4e5a9d71d5e681c357a47f326b96cdbec77` precedes this write.

**Current activation: SPEC PREPARATION ONLY.** This spec is the only writable source now. Independent High specification GO and Root's staged activation must precede the other three paths. After activation the same sole author owns:

| Exact path | Approved verification-only work |
| --- | --- |
| `.github/workflows/auto-bmad-parallel.yml` | Default-off field selector, exact source/checkpoint admission, isolated field job and disjoint ordinary/E09 guards. |
| `tests/e2e/shared-field-surfaces.e2e.spec.ts` | Exactly two native viewport cases and bounded real field/keyboard captures using existing strict fixtures. |
| `playwright.shared-fields.config.ts` | Only that spec, configured production build/start and the existing pinned hosted browser topology; no unrelated global fixture. |
| `_bmad-output/implementation-artifacts/spec-15-4-shared-field-surface-correction.md` | This contract, author review order and revision-bound actual evidence. |

No other product, workflow, controller, test, helper, dependency, environment, migration/ACL, canonical context, sprint/state/native-claim or older checkout is writable. The old docs-only1a9 child remains preserved separately; its content cannot silently replace this branch. Root alone performs Git, publication/provider/controller/resource/runtime operations. Existing three broad review rounds remain consumed; specification validation and latest-diff sensitive review do not reset them.

### Hosted acceptance contract

1. **Default-off, mutually exclusive routing.** Add `field_surface_observation` boolean default false. Existing push/PR and manual-both-false ordinary behavior stays unchanged; valid E09-only behavior and its forced nonqualification stay unchanged. A valid field-only dispatch skips both ordinary contract matrices and E09, then runs only field admission and the field job. Dual-true must produce an explicit admission failure before either diagnostic backend starts, with ordinary cells skipped. A selector alone is insufficient: both existing ordinary-job guards and both diagnostic admission/backend predicates must enforce this matrix. Malformed SHA, UUID, event, ref or rerun attempt refuses before workload checkout/setup.
2. **Exact candidate identity.** Reuse `expected_sha` and `checkpoint_id` as data. Require lowercase SHA40 equal to the actual dispatch/checkout HEAD, UUIDv4, `workflow_dispatch`, branch ref and attempt1. Root pins immutable successor commit/tree, test/config/workflow blobs, unchanged Form57a36 and current default-workflow registration/capability. An active workflow ID alone is not candidate capability. No latest-run/ref fallback, implicit mode selection or unbound input is allowed.
3. **Compatible isolated hosted stack.** Reuse the reviewed E09 Linux/pinned browser service, CLI2.115.0, repository Supabase configuration, frozen package lock and exact reset/recovery verifier semantics. All current migration versions, seed and Auth readiness must qualify before fixtures. A partial ledger, ACL refusal, missing seed or ambiguous recovery stops the job. No local Docker/Supabase lifecycle, alternate image, default-ACL reconciliation, migration waiver, schema edit or namespace escape is authorized. This is the separately approved ephemeral hosted route only.
4. **Exactly two native field cases.** Implement `[P0] 15.4-FIELD-001 shared field surfaces at 1280x800` and `[P0] 15.4-FIELD-002 shared field surfaces at 360x640`, project `chromium`, with fixed viewports1280x800 and360x640 respectively. Each follows the matrix below with fresh strict source-owned fixtures. No existing functional case changes, general browser suite, ordinary Auth smoke or REL22 case execution earns these identities.
5. **Real production and keyboard proof.** The dedicated config builds then starts actual Next production against its own hosted local stack. No `next dev`, mock/prototype, stale build or generated picture. Reuse capture03's actual Tab/Shift+Tab semantics: leave an already-active target via real Shift+Tab, assert it unfocused before the rest sample, then reach it by real Tab. Preserve required-empty values. Record rest and focus styles/width/height, actual focus-visible ink inset1px and absence of layout expansion; do not call locator.focus, fake blur/focus, patch DOM/CSS or fabricate events.
6. **Privacy, provenance and failure retention.** Use fixed aliases, enums, booleans and bounded numeric geometry/style facts. Never serialize credentials, fixture IDs, customer/user data, text/values, URLs, arbitrary errors/stacks or DOM content in observation metadata. Private actual PNGs may show the synthetic fixture labels. Freeze exact attachment names/schema/closed keys/case/viewport/state/attempt/ordinal/PNG-style linkage in source before actual intake; attachment existence alone proves no positive state. Preserve native first/retry/flaky/failure/skipped/unrun and capture/cleanup failures separately. Unsupported shape or missing proof is UNKNOWN/refused, not pass.
7. **Custody and bounds.** One worker, zero native retries,120s per viewport case and300s native controller bound in this new dedicated mode, with the E09-precedent45-minute hosted job ceiling. Existing global/E09/release budgets are untouched. Each PNG<=4MiB, each closed JSON<=32KiB; source limits total approved PNG<=32MiB across the two viewport cases. Intake remains100 ZIP members/64MiB decoded report total with strict path/duplicate/member binding, bounded raw acquisition and no raw native/ZIP/log retention. Do not enlarge caps to consume an oversized report. No automatic rerun/redispatch or retry loop.
8. **Owned fixture and lifecycle cleanup.** Reuse `withTimeReportBrowserFixture(...,{e09Strict:true})`, existing real normal-JWT job creation, `seedReviewReports`, sign-in and bounded owned SQL factories. Credential values remain RAM-only; no broad `.auth` fixture/globalSetup or raw-report upload. Keep strict transaction cleanup, source-owned browser/page/context/server/pool ownership and `always()` hosted cleanup on failure. Retain actual stage/child/cleanup outcomes. A Stop invocation or generic false flag is not proof of no execution or physical Auth deletion. Cleanup unverified/failure cannot become success.

### Two-viewport state and consumer matrix

Both cases must open/focus/close the actual shared sheet from My Day, Workspace standalone, scheduling BookingBlock and resources BookingEntry on the actual job-schedule host. A full field sweep may use one sheet only after positive same-Form/class/source/state equivalence; each other entry still needs actual opening, representative field state, close and restoration facts.

| Surface/state | Required observation | Explicit limitation |
| --- | --- | --- |
| Form date, mode, hours, optional job, note, conditional booking select, interval start/end | Rest and actual keyboard focus;48px minimum, border-box, transparent allocated1px border, sunken fill,14px text and stable focused width/height. | Missing conditional booking select is NOT_RENDERED, not covered. Radius remains existing6px. |
| Required hours empty/invalid | Preserve empty value; record native required/valueMissing/invalid before/after keyboard traversal. | No style-only persistence or validity bypass. |
| Linked-job disabled select | Actual disabled state, unchanged geometry and no focus via Tab. | This does not prove pending/locked fieldset behavior. |
| Workspace week/person/job filters; Review textarea | Real finished production state, keyboard/style/geometry and scroll reachability at both viewports. | Deliberate Review seed uses the existing owned fixture; no review save solely for style. |
| Entry close/discard | Source-correct `L\u00e4mna utan att spara` selector, actual Escape/discard and focus restoration. | No synthetic restoration claim. |
| Loading/error/empty, pending/locked/retry/permission states | Source applicability and actual observed or unrun status stay separate from finished captures. | Pending/locked fieldset remains explicitly UNEXERCISED in this narrow capture scope; all relevant missing states remain frontend-gate gaps, never waived. |

Compare owned report/audit snapshots around the style-only entry/form journey; after explicit Review fixture seeding compare against its new baseline. Do not write a valid report or review merely for styling. Native end-failure remains failure even if some styles/images passed. Actual geometry/style claims are separate from raster quality, physical paint, reachability, device/AT and owner acceptance.

### Planned execution and review tasks

- [x] Independent High validated this exact specification (38checks, GO2be11b9c); Root committed spec-onlyf77186cc and activated exact4paths via9954bf40 after author ACK9e6d7828.
- [x] Implemented only the other three allocated paths; original product/kernel/default/E09 semantics and fixed two-case/state/custody contract preserved. Actual independent latest-diff review remains pending.
- [x]71 meaningful finite actual-source routing/default/E09/field/dual-true/SHA/UUID/rerun/cap/privacy/refusal checks passed;3 inlineJS syntax checks, ESLint and TypeScript passed; Playwright LIST ONLY found exact2cases. No extra repository test path is allocated; any concrete necessity goes back to Root before edit.
- [ ] Freeze exact source blobs/raw+LF hashes, attachment schema/allowlist/state matrix and author Suggested Review Order against actual implemented lines; obtain distinct latest-diff High review and holder handback. No fourth broad pass.
- [ ] Root gate one isolated branch publication, possible normal automatic Vercel Preview and one exact hosted dispatch using fresh current actor/ref/main/workflow/capacity/capability/state/UUID/intent. Native CI dispatcher hardcodes ci.yml and is not a generic controller for this workflow; use a separately reviewed private one-shot Root controller, no repository controller edit.
- [ ] Root admit exact terminal run/job/artifact IDs/sizes/digests, finite archive metadata, exact member selection and source-bound native/capture intake. Prepare a targeted private intake profile from final source, reviewed before any raw read; no old run/case binding reuse.
- [ ] Independent actual screenshot/provenance/quality evaluation or authenticated owner manual acceptance; retain unmet state/visual/full release gates. Do not mark development-complete or Step03 complete on source/static/hosted green alone.

The one publication/automatic Preview/one-run authority is approved but gated, not already exercised. New successor SHA/ref/workflow ID/default registration/Preview URL/checkpoint UUID/run/job/artifact/member/digests and actual results remain UNKNOWN until Root binds them. Branch publication must be isolated and its possible automatic effects admitted; no merge, manual Vercel deployment/promotion, production deployment or unrelated cohort is authorized. No35.8 implementation or acceptance credit transfers.

### Retained actual evidence and current limits

Corrected4fbb isolated install and production build passed; the separately reviewed native same-command acknowledgement was used once after the real Next SecurityFatalError notice. The first181d and corrected notice failures remain retained. The security recommendation to upgrade Next remains open as a separate dependency/security follow-up; no upgrade/flag/cache/receipt fabrication is part of this scope. Actual corrected production CSS was independently qualified; it proves compiled ink styling, not rendered field/keyboard acceptance.

The owned local image-based stack failed atomically at `20261021102723_calendar_feed_preparsed_actor_identity.sql` with SOURCE_ACL_NOT_COMPARABLE. Read-only catalog proof found115 committed of122 source migrations, not116 applied:116 is the announcement of the uncommitted failed migration. All eight canonical function bodies/shapes match; broader five-grantee ACLs fail the source guard before mutation. Same known image-default baseline is recorded in35.7P55/152; its old story-specific CI authority is CLOSED and not reused. No local ACL/DDL repair, seed or field fixture ran. Read-only client closed; Root's Stop acknowledgment preserves the stack/data and is not physical shutdown proof. No author query/resource use remains.

Private exact evidence remains under `e15-shared-field-correction-plan-20261128`: `local-db-acl-diagnosis/diagnosis-freeze-01.json` SHA `d394ef605e73db7e68111076be24e3343784f1bf98d15fe79c8cd7c792ff66d3`; runtime capture03 independent method receipt SHA `be6cf8fce2faa43610c0184e57984d027084b17deeeec07705dbddca0dd4ad22` was conditional on full migration/seed readiness and was never executed locally. Current author stage changes only this spec, with no dependency/install/build/SQL/fixture/browser/provider/Git action.

Status remains in-progress. Prior40 captures/six bounded raster samples, all historical failures/retries and stored-missing/quality dispositions retain their original scope. They do not accept changed shared fields. Full25, five exact-head CI, canonical/reference/human, physical/AT, final-base and release/merge/deployment approvals remain independent and open. The original three broad-review count and canonical context/state/sprint histories are untouched.

### Exact selected-mode interface for staged source implementation

The new input is exactly `field_surface_observation` (boolean false by default); existing `my_day_e09_observation`, `expected_sha` and `checkpoint_id` remain. A valid Root request supplies field=true, E09=false, the exact successorSHA and fresh UUIDv4. The selected display title is exactly `checkpoint:field:{checkpoint_id}:{expected_sha}`. Use a field-only run-name expression with an empty fallback so omitted/default non-field titles keep GitHub's native event-specific behavior; do not replace default/E09 titles with the workflow name. Invalid/dual-true has no admitted workload/backend and no discovery fallback.

Job IDs are `field-admission` and `shared-field-observation`, with display names `field-diagnostic-admission` and `field-diagnostic-observation`. Field backend requires its successful admission and exclusive field-only selection. Existing E09 admission additionally rejects field=true before its backend; the valid E09-only path remains unchanged. Ordinary job selectors exclude either diagnostic flag, including dual-true. The private controller's one-shot monitor uses a separately reviewed finite60-minute deadline from its sole POST;45-minute job and2-minute admission limits remain authoritative, and exceeding the monitor deadline never authorizes another dispatch.

The fixed native invocation is `pnpm exec playwright test tests/e2e/shared-field-surfaces.e2e.spec.ts --config=playwright.shared-fields.config.ts --project=chromium --workers=1 --retries=0 --reporter=list,json --trace=off`. It must run only the two fixed identities. Artifact names are exactly `native-shared-field-observation` and `runtime-shared-field-observation`; no general Playwright report, raw stdout/stderr, raw native error body, auth fixture or unselected attachment is uploaded. A finite source-owned projector must preserve canonical native outcome/identity/attempt/global-failure facts and approved PNG/closedJSON attachment facts while removing untrusted messages/paths/private values; absence/incomplete native identity remains unrun/UNKNOWN and fails qualification. Its closed nested schema, attachment names/ordinals and source bindings are frozen in actual implementation and reviewed before intake, not guessed by a future consumer. Runtime artifact retains exact source/run/job association, browser/runtime identity and actual bounded lifecycle/cleanup outcomes. Missing cleanup never becomes a successful absence claim.

All capture, server and fixture functions are implementation work and remain STOP at this specification-only stage. Source/pure contract checks can be private finite probes within the author preparation allocation; no additional repository path or controller implementation is authorized for this source author.

Controller capability clarification (Root relayed primary-source verification during specification preparation): GitHub dispatch with `--ref` resolves the selected immutable ref YAML input schema. Main/default must contain the registered `workflow_dispatch`, but need not declare the new candidate-only field flag. Verify active workflow registration and default trigger separately from the exact selected candidate input/job/title/source capability. Do not require a main merge, invent a dry-run POST or relax candidate checks; the actual sole POST remains future and gated.

## Hosted Verification Implementation and Offline Validation

Implementation author is `/root/focused35_native_intake_prep_high`, Sol6.1 High. Actual implementation base is clean `f77186cc74cf63affe74f4c459abea566b34018f`, tree `e3c11a6071ae4bfadf23b5ce75679342a99a7155`, containing the independently validated spec49d678f9. Root activation SHA `9954bf401f8eb58cb76f92512d1d5c9577373c5458831971084e04c2d312c08d` and before-write author ACK `9e6d78286e20f3da6e22a97aadd94cff1acba9d579e5b9978134d7cc997a9a45` bind the exact four-path allocation. No product Form bytes or frozen kernel changed.

Workflow implementation adds the false-by-default field flag, field-only title/UUID concurrency, explicit field admission and isolated field backend; it does not alter the valid E09-only job body or ordinary job bodies. Actual admission-shell probes reject dual-true, malformed flags/SHA/UUID, wrong event/ref and rerun attempt. Source semantic comparison covers all24 event/flag cells and unchanged default/E09 concurrency. The source has no existing general test suite invocation in this selected mode. Existing bounded reset/recovery verifier must pass exact ledger/seed/Auth before the native command. The same source-pinned browser endpoint is bound in the child environment immediately after helper startup because GITHUB_ENV changes apply only to later steps.

The new spec defines exactly FIELD-0011280x800 and FIELD-002360x640. It records actual four-entry journeys, per-control rest/focus samples, native invalid/disabled facts and real keyboard proof; positive rest is explicitly unfocused. Open-image names do not claim a field-rest state merely from opening a dialog. The source retains negative field/geometry/cleanup observations in a FAILED receipt instead of discarding them as unsupported. Physical Auth absence/shutdown and broader visual/state acceptance remain UNKNOWN/pending.

Raw native JSON and child stdout/stderr remain private ephemeral producer inputs, never artifacts. The finite workflow projector preserves canonical reporter outcomes/counts/global-failure/identity and fixed closed observation records plus exact original PNG bodies. It drops raw messages, stacks, stdout, paths, private IDs and unrelated attachments. Native state UNAVAILABLE contains no fabricated results/counters. It enforces finite two identities, one retry0 attempt, aliases/keys/geometry/bounds, PNG signature/dimensions/hash/ordinal/receipt linkage and JSON/report caps. Root's independent intake must additionally validate actual PNG decoding/raster/provenance and exact terminal run/job/artifact/member identities; source/native green alone is not image or release acceptance.

**Actual offline results:** direct Node ESLint on the two new TypeScript files with `--no-cache` and fresh absent private cache-location passed exit0 in2.373s, zero stdout/stderr. Configured full-project TypeScript `--noEmit --incremental false --pretty false` passed exit0 in38.945s, zero stdout/stderr. Playwright `test ... --config=playwright.shared-fields.config.ts --project=chromium --workers=1 --retries=0 --reporter=list --list` passed exit0 in2.653s and listed exactly two cases; no fixture/setup/server/browser/test body ran. All37 named source/config/tool/dependency pins match afterward. Root's owned node_modules junction was used read-only; Node compile cache was disabled and Playwright transform output was confined to private preparation. ESLint cache, .next, next-env.d.ts and tsconfig buildinfo stayed absent. These named before/after pins are not a full installation census or independent transient-write attestation. This is not generated Next-type or production-build coverage on the successor.

All three actual YAML-extracted Node heredocs passed `node --check`.71 finite offline source probes passed: default/selected/dual truth table, byte-equivalent valid old job semantics, real bounded Git Bash admission commands, source positive and negative observation/native projection, global failure/unrun, metadata/image caps and private-canary refusal/privacy. Synthetic24-byte PNG header fixtures exercise transport/digest structure only; they are not valid raster/application screenshots or acceptance evidence. No dependency install, production build, SQL, fixture, server, browser, provider, Git mutation or hosted execution was performed by this author.

Exact implementation contract is private `e15-shared-field-hosted-preparation-20261128/source-author/actual-field-source-artifact-contract-05.json`, SHA `6797550f31416b35bca67b2b589353dcb4e48e7557ea3d98c053c02a7a327518`. It freezes both artifact schemas/closed nested keys/enums/bounds, source-defined aliases and image names, native2case/project/attempt identities, source hashes and future binding gates. Raw Windows/normalized LF/Git object hashes are distinguished; future hosted source equality must use the reviewed actual candidate/object and platform bytes, not assume Windows CRLF equals Linux raw bytes. Expected single-file ZIP members native.json/runtime.json remain source expectations until actual finite inventory confirms ordinal/name/digests; no live artifact binding exists.

Source-only trigger analysis inspected all12 workflow definitions: a push to this isolated codex branch matches none of their source push-branch filters. A new PR can trigger ordinary contracts, general CI and quality workflows, so branch-only publication must not be relabeled PR isolation. Current remote PR absence, default-provider triggers/integration and capacity require Root's fresh binding. vercel.json does not disable this new branch, so the already approved possible normal automatic Preview remains a potential publication effect. No deployment/promotion/merge authority or actual provider result is implied.

The author now freezes actual files and STOPs for independent latest-diff High review; the original three broad-round cap remains. Root alone may commit/publish, finalize its one-shot controller, verify current candidate/default capability, admit the single run and exact artifact intake. All actual source/runtime/private-resource bindings not yet observed remain UNKNOWN. Existing local115/122 failure/Stop acknowledgement, Next security recommendation and full frontend/full25/canonical/human/physical/AT/final-base/release holds remain unchanged.

## Exact Two-Finding Follow-up — Source Only

Root allocation `f907766c8f948f3b4961a3fda55e6afe07c724c2f7d055267afb3d32d367ccd3` and before-write author ACK `ffdfd59e2c7d8633552f2e990ba3c8a69ea27ab5b185dfc3846de71c258f0a6d` bind only FIELD-FUNCTIONAL-01 and HIGH-FIELD-001. Old freeze86ef/profile80f remain immutable and unexecuted. Product Form57a36, original kernel, default/E09 behavior and two120s viewport cases/300s/no-retry native budget are unchanged.

My Day intentionally focuses its stable Min dag heading before opening the report host (MyDayWorkspace52, existing My Day test1049). Close restoration now checks that heading; Workspace, scheduling and resources retain their source-button targets. Exact reversal reproduces the previous spec bytes; no other native case behavior changed.

Pinned Playwright1.61.1 launchProcess creates detached non-Windows sessions; workers use detachedfalse. Prior pnpm-only spawnSync timeout could not dispose detached descendants or bound their pipes. The replacement native-only Linux supervisor verifies hosted/subreaper/pidfd/proc capability, starts the fixed native command in its own session and tracks only its own children/adopted descendants with birth identities and pidfds. TERM/KILL reaches only immutable owned handles, including detached Next groups. No process-name/port/global-proc/environment inventory or cleanup is used. Raw output is capped/discarded and no PID/birth values are serialized.

Native300s remains strict, including a late observed exit0; up to6s disposal/drain follows. Separate async supervisor transport310s/8s/2s bounds are a failure/UNKNOWN envelope, not native-budget waiver. Native exit, timeout, stdio overflow, residual termination, EOF, root reaping, coverage and handle closure stay separate. Native writeahead intent precedes launch; both browser and DB stops require a matching source/run verified native disposal receipt. Unverified custody holds both stops and fails the job; eventual VM teardown earns no300s cleanup credit. PRE_NATIVE_BOUNDARY is source control position, not physical no-execution/Auth-absence proof. Unsupported platform/capability, unkillable processes and held pipes remain failed/unverified without fallback.

Actual focused checks: updated71 existing source/default/E09/privacy/admission probes passed;16 fake kernel/ancestry/birth/pidfd/timeout/KILL/stdio/late-pipe probes and18 fake async transport/cleanup-gate probes passed. No real Linux process/proc/prctl/pidfd operation was exercised. Three actual Node heredocs and the Python supervisor passed syntax compilation. Updated ESLint0 in2.472s, full configured TypeScript noEmit/nonincremental0 in26.476s, both empty diagnostics. Playwright LIST ONLY0 in2.138s found exact two cases, with no fixture/setup/server/browser/body execution. All37 named controls match; caches/generated Next types/buildinfo remain absent. Source-only checks do not prove actual Linux runtime/render acceptance.

Current contract05 SHA `6797550f31416b35bca67b2b589353dcb4e48e7557ea3d98c053c02a7a327518` freezes revised runtime nested nativeScope/cleanup fields and per-entry focus meaning. Old80f controller/intake bindings remain HOLD, not silently compatible. Publication sourceproof05 is refreshed against current workflow bytes: the isolated codex ref matches none of12 workflow push filters; PR creation can trigger general cohorts. Remote PR absence/default-provider settings still need Root's fresh readback; normal automatic Preview is possible and approved but unobserved. No provider/Git/publication/runtime/SQL action occurred here.

Author STOP after final source/profile freeze for targeted High/Low latest-fix review, preserving the three-round broad-review cap. Root alone owns commit, publication/current bindings and the single hosted run. All frontend/full25/canonical/human/physical/AT/final-base/security/release holds remain.

## Workflow Run-Length Split — Local Source Only

Fresh local two-path allocation SHA `fae3f24ebd0bc48d4ec4a804c61860bc6992b10c451b8c8b4eeb0d847b04ea20`, coordinator workflow consent6ecee7fa and author before-write ACK `4805c7ff15cb6a7550fd0c9b51c70afdacbc08c99abf843b7ce38fee402ec716` bind clean base801ac310560bd3b35dc83a84d9094702be9d0de6. The exact platform blocker was the full decoded combined field run script22853 characters, exceeding GitHub Actions'21000-character run limit. Prior binding checks did not establish that platform limit; source05/runtime evidence and the old held12a/ce208 binding remain preserved and unexecuted.

The only workflow change splits quoted supervisor-file creation into `field_supervisor` immediately before unchanged `field_workload`. The Python and JavaScript payload bytes are identical. Both shells explicitly use `set -euo pipefail` and `umask077` so the separate shell does not lose the native step's original private permissions. RUNNER_TEMP path and job environment are unchanged. Default success sequencing means failed preparation skips native execution; existing always-cleanup/source disposal gates remain unchanged. No selector/default/E09, native identity, fixture, process lifetime, schema, timeout, retry, artifact or capability semantics changed. Test/config/Form bytes are untouched.

Pinned js-yaml4.3.2 and independent Python literal-block/plain-scalar extraction agreed on all25 full decoded run strings. Preparation14155, native8726, and maximum19445 characters/UTF8 bytes are each<=21000.19 finite checks cover exact reverse reconstruction of the previous workflow, program bytes, inherited env/path, ordering, failure/default/E09 behavior and negative size/sequence/env/permission/program-drift cases. This is static validation only. Unchanged source/script syntax and existing lint/TypeScript/list results are reused by exact byte equality; all37 named controls still match. No duplicate app cohort or runtime test was run.

Current profile06 SHA `87b0ea0108c27c73bf340381cf3cf5b99fb5fd4b14755ed008daab15ddb376d9` records new source hashes and split sizes; its runtime/native/capture schemas are unchanged from profile05. It is a local candidate only, awaiting focused latest-diff High review and Root commit. Second publication/possible Preview requires the separately held precise owner extension; the one hosted POST is unused. No source author Git/provider/managed runtime/SQL/browser/build/fixture/artifact read occurred. Original Preview801ac metadata readiness gives no field/UI acceptance. All previous security/local115/122/frontend/full25/canonical/human/physical/AT/final-base/release holds remain.


## Private Closed Reporting and Matching Intake — 2026-11-29

This is a proposed notes postimage prepared privately against exact94f. No canonical workflow/notes change, local candidate branch, publication, Preview, provider read/run or managed resource was performed by this preparation. The frontmatter/frozen intent/tasks and every other historical section remain unchanged. Earlier dated statements about unused hosted capacity or pending review describe their original stage; the current record below governs this private proposal's present status only. Correction status remains in-progress; Step03/full25/human canonical/physical/AT/final-base gates remain open.

### Consumed original run and unrecoverable observation

Original run46243749365, attempt1/job141286152234/head94f failed. Capability/browser/stack/reset and full-schema-seed-auth stages returned0; the native command launched and returned root1/ROOT_NONZERO without a verified native report. Closed native identities therefore have no verified attempts/UNRUN, not proof that no native process or case ran. Native stdout1964/stderr0 are counters: the source pipe pump discarded the child chunks. Separate supervisor599-byte receipt metadata does not contain that original text. Source trace and bounded retained inventory found no supported retained text-recovery route. The original cause remains UNKNOWN; this proposal does not reclassify it or search for lost text.

Exactly two admitted original artifacts were read into RAM, closed projection retained and zero PNGs retained. Native owned scope disposal/drain/handles and direct stop-call outcomes are qualified only to their exact receipts; physicalShutdown and physicalAuthAbsence remain UNKNOWN. The original local image-baseline ACL failure and all historical native/loading/Save/cleanup failures remain separate and unchanged. Original closed projection SHA2561b6000b942f1c04230d3110af8ac8c8783aadb74c65a2aa9a954240fb254c318 is immutable. Its one hosted run/read grants are consumed and closed.

### Exact qualified private content

Proposed full workflow snapshot C6 SHA256c6e67e2e352c32fc88cebf364cbc6535465d026ecac341eeb6fdb69e41ec0f58 is unchanged. Producer prototype freeze8f550752… and independent fix GO1cc226d1… retain29 finite checks, v2 adapter/onEnd-undefined proof and all26 serialized run scalars <=21000 (max20215). Reporter phases only mean callback observations, WEB_SERVER is aggregate build/start and unrecognized causes remain unclassified; report-gate categories do not establish the historical root cause. Native case/allPassed/disposal/gate semantics are preserved.

The full strict private matching reader bundleb4dc84db… received GOca0024e5… after16groups/30actual-frozen-function synthetic cases and36artificial PNGs. Its deliberately synthetic-only interface is historical and unchanged. Complete actual-capable reader3631b106bf7131859954e374e130d034691762a300b038a9d25f79686400762f, freeze6a3d107a…, received independent High GO9afa04f2d7883dec05c8cbfa5816ebcbf6bb41fcfb430d52724b0b96dcd341af (86checks/0findings). Eight additional actual-binding rehearsal groups passed; genuine fullcore actual-flag path is exercised but public rehearsal outputs remain synthetic/zero actual credit. Immutable profile grammar/caps/producer contents, captured external trust, source/case/read chain and no fallback are enforced. Reader semantic actual-mode gap is closed; current NULL templates refuse.

A complete private caller now connects that exact factory to the existing five-AST RAM-only transport. The old historical wrapper3fc and first callera21 remain closed/immutable. Review finding8e91fa59… showed first caller's incomplete known-record prefetch checks could consume reads before final factory refusal. New callerb9054cbb530b4290d841aa10dc2e1e78ee18c5bf29d17e0cf0869487cafaf687, freezead9e1c7c…, compares all five known documents to the exact factory shapes/fields before any intent or GET. Only inventory-dependent member/completed-custody/dependent trust records wait until the first package handoff. Existing final factory checks, transport60s/caps/95s settlement/480s whole bound, same RAM archives and second PNG retention handoff are unchanged. Independent focused GOc79bfeab043547fc84f92f54c2cc9cc872d47605ab897c921c494a4c8868ad12 (91checks/0findings) resolves CALLER-P2-001. Final8protocol groups pass (exit0/2.530s);2targeted groups/80semantic probes pass (exit0/0.404s), all80probes have zero fake GETs and zero intents. The two original finding witnesses now refuse before any write/wait/fetch. No real provider or runtime was exercised.

Initial reader expected-code mismatch and caller RETENTION_CASE harness failure remain retained alongside corrected finite results; no implementation guard was weakened to pass them. Counterfactual IDs/PNGs and positive mathematical predicates are not actual Git/run/evidence/acceptance. Reader+caller semantic code is complete after these focused reviews; operational instantiation still needs exact trusted DATA/staging and independent Root authority, not guessed identities or automatic old-wrapper adoption.

### Concrete local scope and later operational inputs

The proposed local materialization target is C:/DEV/Kopplas/tmp/private/e15-field-native-reporting-candidate-20261129, branch codex/e15-field-native-reporting-20261129, parent94f727efa195ef3f06fd1fba25c1d6d100571055. These are proposals only, not created or allocated by this note. Exact two canonical paths are .github/workflows/auto-bmad-parallel.yml (coordinator-reserved; fresh exact grant required) and this correction-notes path (retained Epic15 holder; fresh exact allocation required). Workflow C6 and this full notes postimage are the concrete proposed bytes; test/config/Form and unrelated paths stay outside the delta. Candidate commit/tree are NULL until actual authorized materialization; no speculative Git identity is asserted.

Future caller use requires separately prehashed b905/caller-method review plus unchanged3631/factory review, staged fifteen immutable source buffers and exact profile/upstream/affinity, five preread known records and captured exact acquisition scope before GET. After safe finite RAM inventory, Root supplies the externally prehashed factory package with exact selected member facts, completed read custody, bodybinding, caseAdmission/operatorAuthority and external trust last. Direct create_reader(...).project_archives uses the same RAM buffers. Second exact retention admission must match emitted closed projection/fully decoded approved-original metadata, including valid empty retention. Future actual run/job/artifact IDs/provider digests, caller method/case/read/retention authority and staged files are absent now. No hidden semantic reader or caller change remains; concrete future data/materialization/independent review and live-effect authority still do.

Any future isolated publication (and possible automatic Preview), one field-only attempt1 dispatch, bounded exact intake/approved originals and cleanup needs its own positively bound candidate/effect admission. No new hosted run, provider GET, merge, production,35.8 work or custody/native change is authorized by these private reviews. Full migrations/seedAuth/fixture and original native failure/disposal/cleanup gates must still pass in an actual admitted run. Formal frontend/canonical/human/physicalAT/final-base/release gates stay separate. This note makes no actual field success, full completion or release claim.

### Frozen author provenance addendum (verbatim private record)

The following previously frozen addendum is preserved as written. Its forward-looking phrase about pending qualification belongs to its original author stage; the exact later GO9afa and caller GOc79 are recorded above. It grants no current effect.

## Proposed actual-capable reporting reader note (private; not applied)

The matching full strict reader now has a reviewed-for-qualification actual-capable counterpart with externally captured Root trust and complete candidate/method/source/terminal/artifact/read-custody bindings. The original immutable parser/native/PNG/readiness/disposal predicates are reused; reporting never substitutes native evidence. Materialized mode uses the actual-flag full core, while counterfactual rehearsals are explicitly clamped to zero actual credit. Null current authority refuses; no actual-mode fallback exists.

Eight additional finite groups pass, using four actual frozen-producer counterfactual outputs including36 artificial PNGs. The earlier16-group/30-case and29-group source proofs remain unchanged. Initial expected-error-code mismatch is retained and corrected only in the test expectation. No actual runtime/provider/canonical action occurred; original failed run/causeUNKNOWN and all historical failures/physicalUNKNOWN distinctions remain.

After focused successor qualification, remaining work is exact future data/materialization and authority, not another semantic actual-mode reader implementation. Workflow/notes ownership, real Git/case/profile/reader/method/read records, publication/possible Preview/hosted/intake authority are all pending. Proposed branch/checkout remain uncreated/ungranted.

### Suggested Review Order

Review captured Root trust and immutable grammar/candidate/source/case chain; then actual-flag kernel/final provenance gate and retained synthetic branch. Inspect counterfactual producer lineage, eight executed groups and retained earlier failure, followed by content affinity/null template and explicit future data/effects boundaries. Preserve all UI/visual/canonical/human/physicalAT/final-base/release gates.


## Historical94f Author Review Trail — Verbatim Quoted Record

This preserves the previous author trail as historical text; only the current single level-two Suggested Review Order above is operative guidance for the proposed bytes.

> ## Suggested Review Order
>
> Original product author: `/root/e15_shared_field_author_low`. Current verification-only author: `/root/focused35_native_intake_prep_high` (Sol6.1 High).
> Existing product stops remain verified at `4fbbf4e1c3b90d678639a9223cc0f228927a71c2`, Form blob57a36; original implementation baseline remains db72. Current stage is authored hosted verification implementation with offline static/list checks, frozen for distinct latest-diff High review. New stops below resolve to actual files; no hosted/fixture/image result or completed frontend handoff is claimed.
>
> ### Isolated exact-candidate operator entry
>
> Default-off field selection adds its own admission/backend. Both ordinary guards exclude either diagnostic flag; dual-true fails both diagnostic admissions before either backend. The71 actual-source offline checks compare unchanged default/E09 job bodies and concurrency, execute admission shell guards, and exercise privacy/refusal boundaries. They are not hosted execution.
>
> - `.github/workflows/auto-bmad-parallel.yml:2` — `run-name:`: binds only field titles; native non-field fallback remains empty.
> - `.github/workflows/auto-bmad-parallel.yml:779` — `field-admission:`: refuses malformed identity before field workload.
> - `.github/workflows/auto-bmad-parallel.yml:535` — `test "$FIELD_SELECTED" = false`: blocks E09 admission on dual selection.
>
> ### Actual field observations with existing custody
>
> The dedicated production config and strict fixture select exactly two viewports without the ordinary Auth/global fixture. Real Shift+Tab leaves an active target before rest measurement; real Tab obtains focus. No style-only save or fake focus/DOM mutation is used.
>
> - `playwright.shared-fields.config.ts:10` — `testMatch`: selects only the two-case field spec.
> - `tests/e2e/shared-field-surfaces.e2e.spec.ts:66` — `sample`: requires real unfocused baseline and keyboard focus.
> - `tests/e2e/shared-field-surfaces.e2e.spec.ts:114` — `withTimeReportBrowserFixture`: reuses strict owned fixture and cleanup boundary.
>
> - `tests/e2e/shared-field-surfaces.e2e.spec.ts:105` — `returnTarget`: follows My Day heading and other source entry targets.
>
> ### Closed evidence and bounded owned cleanup
>
> Source-owned projection rejects unknown/private metadata and binds each original PNG to its fixed case/ordinal/measurement receipt. Native failures/unrun and cleanup outcomes remain separate; lifecycle invocation is not physical shutdown or Auth absence.
>
> - `.github/workflows/auto-bmad-parallel.yml:1362` — `observation`: admits only closed bounded field facts.
> - `.github/workflows/auto-bmad-parallel.yml:1400` — `projectNative`: preserves native identities and approved originals without raw errors.
> - `.github/workflows/auto-bmad-parallel.yml:1328` — `intent`: binds stack cleanup to this job and source config.
>
> ### Native descendants settle before their dependencies
>
> Playwright creates detached Next sessions. The native-only Linux subreaper tracks owned ancestry/birth identities and uses pidfds across detached groups; bounded pipe drain/disposal receipts gate both dependency stops. Static fakes do not qualify actual Linux capability.
>
> - `.github/workflows/auto-bmad-parallel.yml:1042` — `supervise`: enforces300s and bounded owned termination/drain.
> - `.github/workflows/auto-bmad-parallel.yml:1311` — `nativeDisposalState`: holds dependency cleanup while native custody is unverified.
>
> ### Shared field paint with unchanged behavior
>
> Keep the allocated 1px border transparent to preserve content sizing; use sunken fill and inset 1px ink focus on the positively established white consumers. Preserve rounded-md and every nonliteral source byte so this correction cannot alter operation or validation handlers.
>
> - `src/components/time-reports/TimeReportForm.tsx:5` — `timeReportFieldClass`: sole product delta; token/focus changes only.
> - `src/components/time-reports/TimeReportForm.tsx:23` — `fieldset`: existing locked/disabled behavior preserved.
> - `src/components/time-reports/TimeReportWorkspace.tsx:27` — `timeReportFieldClass`: week-date shared consumer.
> - `src/components/time-reports/TimeReportWorkspace.tsx:31` — `timeReportFieldClass`: person/job filter shared consumers.
> - `src/components/time-reports/TimeReportReview.tsx:31` — `timeReportFieldClass`: locked review textarea shared consumer.
>
> ### Historical product evidence and remaining gates
>
> This paragraph is the original product-source handback; subsequent Root4fbb build/CSS and new verification static results are recorded below. Exact pre/post replacement-reversal check demonstrates all bytes outside the allowed value are unchanged. `git diff --check` checks whitespace only. Source inspection establishes caller applicability, not visual outcomes. Dependency-qualified direct Node ESLint (selected Form, --no-cache and admitted fresh cache path) passed exit0 in5.97s; direct Node TypeScript (--noEmit --incremental false --pretty false, actual project tsconfig) passed exit0 in42.77s. Both emitted zero diagnostics. Child cwd was this checkout and compile-cache was verified DISABLED; all37 named dependency/config pins and source matched afterward, with no admitted lint cache/buildinfo/generated Next types produced. Existing next-env.d.ts and .next/types were absent: this is ordinary configured source checking, not generated-route or production-build coverage. The retained installation junction is preserved; posthash equality does not prove no transient writes. Generated CSS and visual checks remain pending. Candidate-bound production render, keyboard/validation/disabled-state checks and frontend quality acceptance remain pending; prior40 captures and six bounded raster samples do not prove these changed field states. The three historical broad review rounds remain consumed; subsequent review is confined to this correction and unresolved serious findings. No source-complete, all-ACs-met, development-complete, release, physical/AT or final-base claim is made.
>
>
> Static evidence: admitted direct Node argv and complete empty stdout/stderr are frozen privately under static-check-execution/two-check-results-01.json and postflight-01.json. No package-manager/install/build/server/browser/fixture/provider action occurred. The focused source change remains unchanged; frontend completion and Step03 exit remain blocked.
>
> Review-order checker: direct Node scripts/verify/check-review-order.mjs on this correction spec passed exit0, one section and five references, zero errors; this validates references, not design acceptance. git diff --check passed.
>
>
>

## Private Fixed-Tag Paired Qualification — 2026-11-30

This is a private notes postimage against baselinefa1dd3d3b562c8b7fd593990a8b25bf40ad91e91, not a canonical materialization, Git commit, publication or hosted authorization. The frozen intent/frontmatter/tasks and every historical section outside the refreshed current Suggested Review Order remain byte-preserved. The shared-workflow path remains coordinator-reserved and notes holder-owned; fresh exact local allocation and later separate publication/possible Preview/run/intake authority are required.

Current accepted actual run46273864000/attempt1/job141380596831 remains failed: closed reporter AVAILABLE/ENDED/failed, globalErrorCount0/categories[] and caseStartCount2; native UNAVAILABLE with both accepted identities UNRUN/no verified attempts; report gate ATTACHMENT/UNAVAILABLE/REJECTED_ATTACHMENT. Callback count does not establish unique case identity or completed assertions; global onError categories do not cover per-test failure reasons. The accepted closed projection2ea8eb8eea47b4ffbab4896ae091c20a0f1b15886b89640b9e18c9db8798f654 and all prior consumed-read/operator failures are immutable. Exact underlying cause remains UNKNOWN. The primary Playwright error-context MIME is a source-supported hypothesis only, not an observed attachment or actual failure cause. Original46243749365, local ACL baseline failure and all earlier source/native/disposal/cleanup facts remain separate.

The privately authorized fixed-tag V2 proposal changes only two existing field-path heredocs in the full workflow: companion and projector. Literal15 known tag families plus UNKNOWN distinguish attachment predicates without retaining name/path/MIME/Markdown/error/message/stack/DOM/private-body hash. Known tags require the validated fixed case ordinal0 or1 and ATTACHMENT/UNAVAILABLE/REJECTED_ATTACHMENT; all other states require UNKNOWN/null. Failure wrappers rethrow the same original exception, preserve predicate ordering, fallback/stat/native/PNG/disposal/allPassed gates and never whitelist another MIME. Reporting callbacks remain observations; no onTestEnd witness is added.

Complete local content pins: workflow9d506ffe20a7bf83a269057498ac3de7ebfbae6b98b872e364a6290f09739a60; profile6e0455aaf297e76e73afcbbe5b7df3c1cf1a2b2a03c9c0990cc6ddbe3f2ee7ab; full actual-capable reader12cc69713852f363f3eaea3de721b0b30b8c98382a6bf913118853e36af4453d; caller132c0e4b5d7be67ade49fb256cdcfb219ce21f39a4d67f13e4d376add4bc0729. Freeze6198f4236c0908e3b3259d370a20f75c7777c09fbfaa9e6da2234d9b2c0dab98 holds46 immutable members; contract freeze02fba2893ca40a6f6a1efca754404741bb77b438e3001df513c82f59190a416f37 holds the separate10-member contract. Independent High private-pair receipt fixed-tag-local-qualification-20261130/review/paired-01/paired-implementation-review-01.json, SHA652c9aca258a6d8092242c5e75532b1703ed7c8217e50b7582ff3cab64a6e3b0, is GO with0 consequential findings; review freezef938675a125edf594d14b6671b21984c90e081131d0a5529852826ba43c20d5c binds the exact independent checks. Reviewer regenerated50 producer payloads byte-for-byte, reran all8 groups exit0/0 failures/errors/skips (including36 distinct positive originals), independently qualified26 YAML commands/max20333 and primary privacy outputs, and conserved77 pin records. This qualifies private content and composition only; no actual capability or source materialization is granted.

Actual bounded local execution: complete real producer functions generated50 synthetic cases; all eight paired groups passed exit0 with0 failures/errors/skips.81 complete reader decodes include repeated assertions;39 strict refusals,5 preread semantic zero-GET probes, and3 same-RAM fake-only caller completions were exercised. A positive case has36 artificial originals (repeated total PNG decodes are not unique captures). Exact public Playwrightv1.61.1 packages/playwright/src/index.ts commit39e3553a4f283a41134d75d7e404484bd9e6865a/SHA846b4e505acf3631933bb1c0d25b0b1dfeab45800ba6ae6140a694076681109f supplies the actual path-based error-context/text-markdown object shape; synthetic Markdown bytes at both ordinals are rejected before read and never leak into closed output. Altered allowed tag/ordinal values refuse against unchanged trusted artifact/custody bytes; schema validation alone is not an independent source-truth oracle if trusted metadata is also rebound. Old strictV1 refusesV2, V2 refuses old/mixed metadata. Complete raw-cap/duplicate/depth/nonfinite/native/observation/PNG/disposal gates and public zero-credit are retained.

Full serialized YAML has26 run commands, maximum20333 characters below21000; default/validE09/dual-true guards and all other jobs remain unchanged. Form/test/config bytes are unchanged. Initial smoke/fixture/parser/quoting failures, source history and earlier results remain preserved. No installer, app/build/browser/DB/provider/Git/publication/runtime/resource action occurred in this private qualification. Canonical candidate/head/tree/run/job/artifact/read/retention authority remains NULL; later exact materialization/data/method review and independently admitted operational effects are still required. Actual two-viewport keyboard verification, design/canonical/human/physicalAT/final-base/full25 and release gates remain open, with zero actual field, visual or release acceptance.

## Case-level non-attachment diagnostic preparation — 2026-11-30

The owner-authorized successor adds bounded per-case sidecars and a V3 runtime join while preserving the strict native report and both original tests. Setup/scenario/cleanup are the existing coarse fixture categories; the diagnostic preserves the first caught checkpoint before masking and separately observes finally/pool-close/observation/generic-throw stages. Sidecars carry fixed aliases and allowlisted Measure booleans/numbers only, never raw errors, names, paths, URLs, DOM, attachment bodies or error-derived hashes. Missing observations stay null. No shared fixture edit or accepted-path MIME bypass is proposed.

Private contract9a20ea18 and independent contract GO1a6b5cc997e12f28ab7805430bcee1a80e1227c14c3bdebac07ed8cebbb40a8a govern this implementation. Latest-diff source/privacy/full-roundtrip review remains pending. All historical failures, native UNAVAILABLE/UNRUN meanings and process-versus-physical cleanup limits remain; private qualification cannot reclassify them.

## Focused disabled Tab count correction — 2026-11-30

Independent review9742047e found six ordinary disabled rows whose real Tab promise resolved at checkpoint23 and disabled-skip assertion19 passed, while tabPressCount remained0. Prior e934 source results and the finding/witness remain immutable; none is reclassified as product/runtime acceptance. This is one diagnostic counter correction, not a change to original keyboard operations/assertions, native selection/report/PNG/disposal gates or historical cause.

The new source increments only after checkpoint23 or enabled21 resolves. Disabled count is exactly1 when23 PASSED and0 otherwise; disabled branch and null/unentered counter relationships are checked in both producer and strict full reader. Pending/rejected promise does not prove absence of a physical keypress, so that outcome remains UNKNOWN. The actual original test callbacks produce18 focused source checks/7 outcomes across both viewports, including six corrected rows, pending/rejected/resolved continuations, later failed skip assertions and repeated enabled presses. The complete archive/full-reader/same-RAM-caller regression passes16 checks with36 artificial positive PNGs and source-derived partial-failure counts. All public actual/visual/release credit stays0.

The metadata-helper successor changes only one fixed source prefix and five code/index/profile pins; exact reversal recovers frozen2e2d. Its existing method architecture GO43bb is retained, while the exact corrected source/factory and helper-binding addendum remain separately pending. Five selected actual-source synthetic outcomes at the reserved9bfa namespace pass the helper's five groups, with no network/staging/authority. A pure data constructor exact-affinity/NULL smoke also passes. The prior177 source checks,9 boundaries,118 full-path and17 guard checks remain reusable only for unchanged predicates under exact latest-diff lineage; this entry does not pretend their older bytes were rerun as the successor.

Corrected test ESLint exit0 has0 errors and the same16 inert unused-parameter warnings; targeted test/declaration/transitive TypeScript exit0 has0 diagnostics. Previous full-project TypeScript evidence remains attached to the unchanged type/operation AST except two loader digest literals; no production-generated Next types were created. Initial test-harness assumptions (unindented YAML replacement, an absent next-env root, guessed partial PNG count) were corrected in private harnesses and retained, without weakening code or source gates. Complete YAML27/max20814 and source-schema maximum runtime19627B/conservative28045B remain within original limits. Actual Git candidate/head/tree/provider IDs/read authority stayNULL; canonical source and hosted operations require Root's normal exact review/allocation/admission route.

## Same-control selector and ordinary framing correction — 2026-11-30

This private successor is based on immutable984f58cea29827ab190f01a5d906007f7d58ffa3. It proposes only the field test and necessary notes; workflow8fcb25e7, Form57a36f55, configuration60725dd3 and shared fixtures are unchanged. Frozen specification37c9c3b7 and independent specification GO6c7cdc8c cover the exact label-wrapper/native-select and ordinary center-scroll seams. Actual field completion remains unverified. Earlier failed runs and unknown historical causes remain immutable.

PRESENT and ABSENT booking are independent typed branches: each case expects18 or17 approved source PNGs, mixed two-case35 is permitted, total36/34 remains within original caps. Rendered malformed/hidden/duplicate booking cannot become ABSENT. Source-generated negative continuations retain visible/cardinality/native-kind, persistent obstruction, containment and focus-loss failures; no waived assertion or forced focus is introduced. The complete paired strict reader validates those source-produced branches and still rejects unsupported native attachment projection. Existing case counters, resolved disabled Tab consistency and catch/finally precedence are retained.

Literal-only private profile/helper/factory/caller/source-index and metadata-helper successors bind the new test and current specification; their code grammar and transport semantics are unchanged. The pure data constructor supplies an acyclic content-profile/upstream/reader-affinity chain once Root has a real exact candidate. The fixed future ref is codex/e15-field-selector-framing-20261130 and reserved checkpoint381c39df-3d0a-4dab-b626-f17e50a7e1d8. Root alone may materialize/review the exact two paths, bind actual Git source and later fresh owner/source/method/case/read/retention records. Current future head/tree/run/job/artifact/read authority remains NULL and refuses operation. The old consumed namespace/intents are preserved; no old helper/decoder/state is silently adopted. Existing same-PTY two-handoff RAM-only transport, exact one-GET budgets and explicit PNG retention apply only after an actual scoped admission. No canonical/publication/provider/browser/DB/managed-resource action was performed by this private author.

## Actual focused field verification — 2026-11-30 (qualified evidence; acceptance gates separate)

Root's verified actual intake completion1bdad9a6a02799f7eb1725e5e2b220a258ba981f7d02cd7aa8036fdbefb336ca binds run46417282178/attempt1 at exact source7f4fd908d3dd2f1b14450888a4ec4afd801b7cc7. Strict projection348f68b4442773915349f493ecb475b16bc9d197a2171babdfa0f29317d1c3ac and completee0b897c2a8e9501d1a34389615a2b5d307c7fc5e811492e641383685c52b9c2e retain the two exact native case identities. FIELD-001/1280×800 and FIELD-002/360×640 each passed once at retry0, no errors, no skipped/unexpected/flaky cases. Actual native availability and the focused field-diagnostic qualification are true; broader acceptance remains0. Independent High actual-evidence receipt ed8a7ce0eda761ff43bb81e05435f0b798e3ed53d2a9d8e1ff758ec3b234dc8a and its freeze ebf80eb2a904cd2307003dd78300aafb42b4931ab2a43ccb6dd2831de3f00bf7 qualify this exact bounded evidence. Keyboard/field map1f11709e9a6a6097f6226011962b5d2a48d9d6f0859a916cd1e2e518480846cd is part of that frozen review. The High reviewer verified source/trust/custody/full-raster provenance and native facts, not pixel appearance.

The same-PTY62058 driver and shell exited0 after two logical artifact GETs, two input handoffs and zero local handoff/decoding retries. The explicit retention persisted36 approved originals totaling1746240 bytes; raw ZIP/native buffers were discarded. Exact local PNG hashes and IHDR dimensions match the source-bound full-raster decode proof. Root attests the same foreground RAM custody; credential RAM-only custody remains source-asserted. No independent pixel/contrast result follows from raster decoding. Namespace recovery addressed a pre-acquisition expired review window without consuming the pair: held28 metadata/old empty output and earlier refused scope records were preserved, and the independently reviewed fixed wrapper rebound only the exact input/output parents and helper context. Namespace methodf8e00a2bf7539d655ec16afb29cdaa92d795081e7d1c3b0c3a22c225c2e23c4d and fresh scope8280cfc78d74697d28d47b1a7d2a7968514055520b0a08354a5eddec8d53127c preceded the actual same-RAM acquisition. The fix created no additional hosted run or publication and did not waive native/report/PNG/privacy/cleanup predicates.

Each viewport has all16 fixed field aliases,16 rest and13 keyboard-focus samples (29 state rows),13 enabled Tab/focus/Shift+Tab exit records,3 disabled skip records and booking PRESENT. Each source-ordered case records49 resolved field Tabs (46 enabled traversal presses plus3 disabled-skip presses) and16 Shift+Tabs (3 initial departures plus13 exits), total98/32 across both cases. These are actual Playwright keyboard.press operations followed by the original focus/paint/geometry assertions; no separate DOM-trusted event stream, hardware keyboard or assistive-technology proof is claimed. All8 entry journeys opened, closed and restored focus. The original entry/form and review no-write assertions and source-ordered fixture/pool completion passed. Native supervisor disposal is VERIFIED: root reaped, descendants settled, pipes drained/handles closed,4 groups/13 births, exit0/no signal/no residual. Hosted readiness is source-asserted from successful exact stages. Browser/stack stop commands exited0, which does not establish physical shutdown or Auth absence.

Current written comparison9250c4269bc213dfbcf54430ec782617bbe66fc7e1431fdf13a744f57f0ea6df individually inspected all36 current source-bound originals against the locked written DESIGN/EXPERIENCE direction. Addendum21ef2097ceb35d1661749b0f0f2f43c674a385ef5ee81bed784499adadaefc03 joins independent provenance GO; final comparison freeze37679f8bba941488002b27eb703f0d14011d49a40f2763f800292a56f32df11a preserves the original conditional receipt rather than rewriting it. Light contextual fill/transparent allocated border and dark inset focus support the intended field correction in both viewports. This is a bounded written/style comparison, not an approved exact raster golden or automated pixel/contrast/perimeter comparison. Retained6px radius versus written8px remains an unresolved residual; narrow phone job-select text truncation and lower-content clipping in scroll-position/open frames remain recorded. Own focused frames and native hit/viewport predicates establish sampled target visibility only, not simultaneous whole-form visibility. Locked fieldset, loading/error/empty and broader contrast/variant states remain unexercised. No product change, residual waiver, human canonical acceptance or formal frontend/release decision is introduced.

Earlier run46406821887 and all older failures remain unchanged, with their exact observed checkpoints and unknown underlying causes. Success of the corrected selector/framing seam does not retroactively prove a sticky-footer, hidden-element, disabled-pointer, MIME/name or masked-error cause in those failed runs. Physical shutdown/physical Auth absence are UNKNOWN and assistive technology was not exercised. Human canonical acceptance, full25 dispositions, physical/AT, final protected-base integration, merge and release decisions remain open or separately recorded. In-progress status and the frozen intent/tasks are preserved. This notes-only successor changes no source/style/behavior and needs no new hosted runtime merely to refresh documentation; canonical copy still requires Root's fresh one-path allocation and explicit activation after exact review.

## Owner-approved radius and phone review-filter correction — private source 2026-11-30

Owner approval: Coordinator turn01a22d78-0364-7522-872d-c4d5a250a483/message01a22d78-0963-73b1-8619-7293a0fb6db7. This explicit narrow amendment supersedes only the historical preserve-radius and no-other-consumer constraints for the two changes below. All other frozen constraints and historical records remain. Both product paths are retained Epic15-owned; canonical materialization requires fresh exact allocation/activation. This is a private postimage, not canonical execution, Git checkpoint, publication or runtime.

Baseline is clean notes3c7500962b02972a431d325100a69b0c7a704a3c/code-tested7f4fd908d3dd2f1b14450888a4ec4afd801b7cc7. Form changes only timeReportFieldClass rounded-md to existing rounded-control8px, matching locked DESIGN.d73d7fd8 and globals.css token. Workspace changes only review Person/Job grouping to grid grid-cols-1 gap-3 sm:grid-cols-2 and removes flex-1 from its two labels; native selects, labels/options/values, authority, query/load handlers and DOM order are unchanged. Shared field sizing, fill, padding, inset ink focus, validation, disabled semantics and data behavior remain unchanged.

Phone142px default Job option truncation is confirmed despite passing hit/keyboard checks. Candidate must expose full static default text in existing candidate-bound phone originals; geometry/DOM value alone cannot prove paint. Desktop must retain two columns. Arbitrary long names/native popup/AT are unknown. Only normal scrolling and real Tab/Shift+Tab are allowed.

Actual checks in this private author step: exact allowed Form and Workspace source substitutions reverse to original bytes. No full ESLint/TypeScript/build/browser check was run. New runtime remains PENDING. Strict8 test/workflow/projector/core/profile/reader/caller qualification is separately High-owned and PENDING; never accept6-or8 or normalize8 to6. Same2cases/19Measure/schema3/36captures, true Tab/Shift+Tab/disabled skip/centerHit/containment/no-write/fixtures/cleanup gates remain.

The private reviewed amendment specifies a proportional same-checkpoint12 diagnostic.async phone predicate using ephemeral common-row/two-select geometry (full row width within1CSSpx, equal origins, Job below Person), no serialized field addition. Genuine original hit/containment remains. A failed combined predicate cannot identify unretained conjuncts. Existing PNG visual confirmation is separately required. Added measurement/intake/product scope must be returned before expansion.

Historical run46417282178 facts remain bound to tested7f4f; both passes, keyboard/cleanup and bounded36-image comparison remain unchanged, as do all earlier failures and unknown causes. Historical captures cannot prove this new candidate. Human/canonical/full25/physical/Auth/AT/final-base/merge/release gates remain open; status stays in-progress.
## Focused Form-affinity correction in private verification successor — 2026-11-30

The reviewed private verification amendment identified two consumed current-Form guards in the existing workflow (checkout preflight826 and projector1694), with generated projector duplicate97. They still expected original Form57a36f55874784bcb2365d78f8104035c82c54d2 and therefore refused approved corrected Formc900c90f1f93b87eb7574f81f25931987d57f0a2. This is a deterministic private source-pair affinity mismatch, not evidence of the cause of any retained hosted failure.

The necessary workflow successor now includes exact radius predicate6→8 PLUS both exact current-Form guard rebinds57a→c900; generated projector02 must be extracted byte-exact from workflow02 and use the corresponding new binding. All check operations and refusal paths remain: no either-blob acceptance, removed guard, source normalization or schema/transport expansion. Historical original/preimage/reversal references are preserved as historical evidence rather than globally replaced.

Reviewed scope: private form-affinity-spec-freeze-01 SHA2a2e7032b6e4786ccd79d992af440c265f8be9090b7a921445b5cf1d49a0c903 and independent GOa24b98a669a7de7a0b43a416d8963e786ffe90937b789990ba3a9024b8c6a92c. Root supplied source-freezea5d8b00ffb1a663738c8d41b79f17de25a49abb8dddc8f4b8e43d8ec5534c300 and workflow02 SHA65fe8788ba9d39344a95b511dd3abeeaf721219976ac1b87274b4ca3e00521b9. The delegated actual extracted local checkout guard accepts newc900 and refuses old57a/unrelated; delegated actual generated projector accepts newc900 and refuses old57a. Those are bounded local source-guard checks, not a whole paired archive/caller/runtime result. Distinct latest-fix review and complete exact producer/core/profile/reader/caller/helper/controller qualification remain pending in this notes version.

Old8eee snapshot/inventory01 and conditional consent1052 are held and were never materialized; no promotion or silent replacement of those frozen inputs is implied. Fresh joined exact postimages, current consent/allocation, candidate materialization and independent current binding are still required. This new notes version supersedes only the earlier private notes postimage for future candidate joining; Form/Workspace frozen9afc product bytes and every older notes/evidence file remain immutable.

No actual candidate, full static, production browser, actual keyboard, default-option readability or release acceptance is established by this amendment. Both original7f4f cases remain historical passes with their recorded limitations; all older failures, cause unknowns, cleanup limits, privacy/native/PNG/disposal guards and open human/full25/physical/Auth/AT/final-base/release gates remain unchanged. No canonical Git, provider, resource or state operation occurred in this notes-only preparation.
## Actual radius8 and mobile review-filter verification — 2026-11-30

Tested sourcebd352e1975d4ba615da84eaa890d4e0c7fcb2560/treea9a1782a39211ca411ce3bbc7ad3b1e4bdc1b87d, field-only [run46490010451 attempt1](https://github.com/rthunborg/Kopplas/actions/runs/46490010451). The automatic [tested Preview](https://kopplas-ij5w552pv-enhancior.vercel.app) is READY (deploymentdpl_4HCQKfUytJc5mokpG8VMxDVRuTLG); this is a later human-review pointer, not a human visual or production release decision. A later notes-only child must preserve complete tested-code identity tobd35; no new run is justified merely by appending these notes.

Independent actual paired review1d8e607efa5a27b3b08d6af63ce85bee859291c5e5a1fafe409b20b6f6adec33/freeze2999158437145d274f48041c3bf012bae219ee4b483d5f9fda18b15a49a284d1 confirms the exact two expected original viewport cases passed first attempt without retries, errors, flaky or skipped cases: desktop1280×800 in15675ms and phone360×640 in10425ms. Both cases contain16 fixed field aliases/29 state samples; all58 samples have radius8. Each case records13 enabled Tab/focus/Shift+Tab exits,3 disabled skips,49 resolved Tab and16 resolved Shift+Tab operations (98/32 total). These are actual source-ordered page.keyboard operations and original focus/style/geometry assertions; no hardware/isTrusted event-stream or assistive-technology proof is claimed. Phone full-row checkpoint12 passed while retaining original containment/centerHit. Original no-write and entry/review assertions remain in the source-ordered successful case contract.

The36 approved originals were independently verified by digest, byte count and PNG IHDR (1743769bytes total). Current visual comparison686324eef2b35e653f09cc1bb9db73f65a69a5f34e56f4134ed38974b5e8ff7d/freeze0818f30fe70dfeb49de31ffe8b0a9900f0aeedf571ff1326f869297a35c6ad9c directly viewed all36 and rehashed12 locked references. Phone review Person/Job focused originals14/15 show full-width stacked native filters and complete static default Job text; desktop13–15 retain two columns. Pale fields, rounded corners and dark inset focus are consistent with the accepted written direction. Exact8px comes from source/native predicates, not a pixel measurement. No new narrow visual gap was found.

Off-target phone initial-sheet/footer occlusion is expected framing, not proof of simultaneous whole-form visibility. This bounded written/state comparison is not an exact raster golden, general long-option/native-popup guarantee, contrast/perimeter measurement, physical device, daylight or AT evidence. Locked fieldset and loading/error/empty states remain unexercised. Exhaustive matrix, human visual, physical/AT/daylight, workload, combined final protected-base integration, formal25, merge and release gates remain open. No general Epic15 completion or acceptance waiver is claimed; closed intake acceptanceCredit remains0.

Fixture COMPLETED and pool-closed facts are successful source assertions. Native supervisor disposal is VERIFIED/exit0,4 groups/14 births. Direct dependency stop commands exited0; physical shutdown and physical Auth absence remain UNKNOWN. These cleanup evidence levels are distinct. Paired review corrected an initial flat-binding-schema inspection assumption without production edits; that reviewer correction is not a runtime failure or historical cause attribution.

Prior actual ESLint/TypeScript static results1054 at584 are reused only through verified complete code identity tobd35; existing canonical review-trail check had7 references/zero errors. The current notes postimage receives its own meaningful review-trail check againstbd35 source before handback. Generated-production/build and actual browser facts come from this exact hosted route, not stale Next output. All preceding records remain historical, including original local image-based ACL failure, all hosted/test/operator failures and unknown causes, consumed read budgets and tested7f passes. This successful correction does not retroactively attribute any historical failure. Primary/legacy state, unrelated scopes and retained reservations stay untouched.