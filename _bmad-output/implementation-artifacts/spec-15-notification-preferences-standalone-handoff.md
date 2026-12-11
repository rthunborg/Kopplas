---
title: 'Standalone notification preferences handoff'
type: 'bugfix'
created: '2026-12-10'
status: 'in-progress'
baseline_commit: '1d8dc53544cd14477a901201a37a317a7448a71d'
protected_source_base: '7fd8808842f6bfd5cd2ad56f5f3f72d282484e40'
review_loop_iteration: 0
context:
  - '{project-root}/docs/process/review-order.md'
  - '{project-root}/docs/quality/frontend-quality-gate.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Preferences flatten categories instead of grouping active modules. Story 35.15 needs the reviewed component/test independently of booking and full Epic 15 release.

**Approach:** Carry the two exact donor blobs onto protected `7fd8808842f6bfd5cd2ad56f5f3f72d282484e40`; preserve other files. Qualify before integration/handoff.

## Boundaries & Constraints

**Always:** Preserve active-manifest ordering, essential/channel, persistence, error and accessibility semantics. Root owns Git/allocation/runtime. Named ACK and source activation precede copy.

**Ask First:** Additional paths/runtime require Coordinator reconciliation; changed product intent requires owner decision.

**Never:** No donor helper/wrapper/workflow, Auth/API/schema/dependency/fixture/category/YAML/claim changes, historical acceptance inference, or external effects through metadata authority.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected behavior | Failure handling |
|---|---|---|---|
| Grouping | Active registry categories | Separate module legends/tables; no empty/pending groups | Preserve essential and offered-channel rules |
| Save | Owned toggle change | PUT200 and GET/reload verify stored value | Restore original persisted value |
| Pending/error | Held exact own-origin PUT, then controlled503 | Original checked value; pending disabled, recovered error enabled | Settle handler, remove exact route, restore viewport, reload/no alert; preserve primary failure |

</frozen-after-approval>

## Code Map

- `src/components/notifications/NotificationPreferences.tsx`: baseline `e77cc8f559fbc2591b67adfe6a1d2d642325f107` → donor `6230caa7e0149822902d6d535c64c317c3675d16`; group existing categories using `SCOPE_MANIFEST`. Save/load handlers remain unchanged.
- `tests/e2e/notifications/notifications.atdd.e2e.spec.ts`: `556d4e43256a48820276cd318b5e8237c148e2c6` → `cf3b9cad49c7b06acdec40553fc9c836e9b9673c`; retain all 19 configured cases and original assertions; add matching grouping, save/readback/restoration and bounded desktop/phone pending/error captures.
- Registry, manifest, preferences API, config, setup/teardown, package and lock: exact base/donor equality; read-only.
- `tests/support/calendar-feed-ci-contract.ts`: protected613d differs from donor; no import from slice/config/setup/teardown. Preserve protected tuple; no third executable dependency.

## Tasks & Acceptance

**Execution:**
- [x] `src/components/notifications/NotificationPreferences.tsx` — after allocation/ACK/activation, copy exact7232-byte LF donor blob above; validate raw/LF/Git against frozen manifest.
- [x] `tests/e2e/notifications/notifications.atdd.e2e.spec.ts` — copy exact25357-byte LF donor blob above; validate frozen raw/LF/Git and two-file diff. Current preimages are CRLF; no silent normalization.
- [ ] This spec — record actual source, static/runtime/visual results and refresh review stops after implementation; retain all open gates.

**Acceptance Criteria:**
- Given protected dependencies, when groups render, then categories stay in their module and essential controls stay disabled.
- Given synthetic state, when save/failure resolves, then persisted readback/restoration satisfy original assertions.
- Given the candidate, when verification runs, then report native counts/retries/cleanup without historical credit.
- Given current desktop/phone states, when independently reviewed, then qualify this slice only; retain human/physical/AT/formal25/release holds.

## Spec Change Log

## Design Notes

Freeform source-carry, not a numbered epic story: no context/sprint rewrite. Phase B UX §4.4 requires grouping; accepted DESIGN.md governs existing tokens/accessibility. No new paint. Source GO is not completion.

## Verification

After separate source and execution admissions: `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test:e2e tests/e2e/notifications/notifications.atdd.e2e.spec.ts` from the exact candidate using its frozen dependencies and configured production server. Planned only: separately bind resources, synthetic fixtures, candidate build and cleanup; no demo/customer data or `next dev`.

Run all19 with configured retries. Qualify1280×800/360×640 pending/error plus separate finished/default images. Old four PNGs were hashed, not viewed. Additional default-capture seam requires exact allocation; ordinary protected checks remain.

Historical runs48092616808/4bc7ad84 and48144994866/61c34d51 passed19 first attempts on exact donor test. Prior09a7031c supports source only; current UI/visual acceptance pending.

## Suggested Review Order

### Preserve the existing save boundary while grouping

Exact donor carry preserves save/load handlers; grouping follows active manifest order. Current bounded runtime failed overall; see the qualified N14 result below, which grants no capture or acceptance credit.
- `src/components/notifications/NotificationPreferences.tsx:13` — `NotificationPreferences`: owns rendered preferences.
- `src/components/notifications/NotificationPreferences.tsx:19` — `loadPreferences`: preserves persisted-state recovery.

### Verify owned interaction and cleanup evidence

The exact donor profile case retains grouping, persistence and controlled error recovery assertions. Current N14 failed both retries with source region and cause UNKNOWN; original assertions and six-role promotion guards remain intact.
- `tests/e2e/notifications/notifications.atdd.e2e.spec.ts:183` — `Profile preferences group`: starts the affected journey.
- `playwright.config.ts:65` — `command`: retains configured production build/start.

## Execution Status

Exact two-file LF carry completed under Root finite activation; raw/LF/Git payloads matched. Step03 actual baseline is `1d8dc53544cd14477a901201a37a317a7448a71d`; original protected source base remains7fd. Frozen intent unchanged. Freeform story_key is unset, so resolved sprint sync is skipped. Index/HEAD remain unchanged; Root alone checkpoints. No install/static/build/runtime/provider action or completion/acceptance claim. Source author STOP after this handback; verification and visual gates remain pending.

## Qualified bounded N14 runtime — 2026-12-11

IN: exact tested head8b9c3d175a76dcbeec8954fc9b10d18225d6546a/tree039b6ca1494b766d89f986c5a4d2322285a0d2cc, workflow449750176/run48802059081/attempt1/job150042440315. Status remains in-progress. Eighteen cases passed first attempt; N14 (ordinal13) failed retries0 and1, both with errorObservedtrue and sourceRegion UNKNOWN. Global errors0, native result NATIVE_REJECTED and privacy CLEAR do not qualify the failed case. Initial eligible overrides and the actual failure cause remain unverified. Qualified captures0; acceptance credit0.

All19 case identities, original assertions, conditional default-pair observation, save/reload/recovery/restore behavior and six-role promotion guards remain preserved. A future method proposal is unimplemented and supplies no new diagnosis or evidence. No 35.15 handoff, integration, visual acceptance or release readiness is established.

Independent High closed-facts review1ae80ede990d8f4f08ed72444cfa4267197a894f32afa2de22c7e9996e9201d1 (freeze72650c8e,71 members) and Root qualified handback12be6136b3637bbc8254188f7c03bd5ded72395a92487d2ddc83584dc7a9402c/freezeb5e97c58 qualify only this bounded failed result and its explicit limits. This notes author reran no reader, tests or runtime. Earlier source/static proofs remain separate from this actual failed execution.

External Stop steps13/14 and upload15 succeeded. CLI process group settled; Playwright teardown was reported and the fixture returned observably. Detached server, Auth, remaining rows and physical shutdown/destruction remain UNKNOWN. Reported teardown/return and external Stop success do not establish physical or Auth absence.

Artifact16530489841 was read exactly once under admission2bcc: same foreground PTY12095, two physical handoffs, reader native0, raw archive/native disk/PNG retention0 and read budget consumed/closed. Prior874 two-GET history is distinct and remains closed. A local pre-GET INPUT_REFUSED from the imported145 versus CLI166 source-bound runtime mismatch was corrected only in private Root data assembly after exact argument-parser declaration-prefix High GO47c8129c; no caller/code/product change followed. The generic exception's internal cause remains unknown and is not attributed to the native N14 failure. No further read or run is implied.

Tested-source Preview pointer only: https://vercel.com/enhancior/kopplas/HpdMGci8XUVd8dnuuuWvTqhnrvSx (metadata receipt5d1f0b286bd9532d1059d306499f1fd5e311690a3ee5a9f33aa1e07b7ede8eab). This is not UI proof. DEFERRED: successful current all19/six-role capture qualification, human/physical/AT/formal25 and release gates. SEAM: any later notes materialization, source correction, integration/handoff or runtime/evidence action requires its own applicable exact allocation; this private postimage activates none. Existing reservations, historical failures and acceptance holds remain intact.
