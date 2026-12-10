---
title: 'Epic 15 BookingEditor styling and desktop framing'
type: 'bugfix'
created: '2026-12-10'
status: 'ready-for-dev'
review_loop_iteration: 0
baseline_commit: '4bc7ad84bf76f4e5dbec169785d6b6a69271ffaa'
context:
  - '{project-root}/docs/process/review-order.md'
  - '{project-root}/docs/quality/frontend-quality-gate.md'
  - '{project-root}/docs/process/development-completion-policy.md'
  - '{project-root}/docs/decisions/epic-15-scheduling-ux-disposition-2026-10-09.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Kopplas-2026-10-23/DESIGN.md'
---

<frozen-after-approval reason="owner-approved existing Epic15 followup; preserve exact scope and evidence">

## Intent

**Problem:** BookingEditor still paints primary Save/Boka ändå/Retry and local keyboard focus blue, contrary to locked ink design; the existing three desktop week booking close-ups do not provide their header/view context.

**Approach:** Change local paint/focus tokens only, and add three separately identified `header-plus-booking` frames alongside untouched originals. These are two independently shippable followups intentionally retained together under existing owner scope, not a new numbered story or native anchor.

## Boundaries & Constraints

**Always:** Preserve dimensions, wrapping, sticky alert/action grouping, handlers, focus restoration, disabled predicates/opacity, server-confirmed behavior, all original functional assertions and capture names/order. Use existing ink/white primary tokens; general focus2px ink with2px offset; text-entry focus1px inset ink. Distinguish control types. Preserve current COMP003 passed source and historical69.75px failure on their own heads. No new layout/clearance conclusion follows from styling.

**Ask First:** Reconcile an actually required additional path/effect through Root/Coordinator before writing it. Routine exact allocation, checks and unchanged-scope checkpoints use existing owner authority; do not ask generic business approval again. New sensitive privacy decisions require separate High qualification. Merge, production and formal visual/release acceptance retain their existing gates.

**Never:** Change Dialog, global tokens, helper/fixture/config/product behavior, layout, clearance, role, viewport, disabled/opacity semantics or legacy YAML/native claims. No crop, stitching, masking, visibility/focus forcing, weakening assertions or relabeling historical images. No context-file writes or alternate spec path. This plan alone authorizes no product/test/runtime/provider work.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Primary/focus | Existing enabled draft, pending, error/Retry controls | Ink primary/visible focus without geometry or handler changes | Failing compiled or keyboard proof remains failure |
| Three context states | Existing manager, h.seed(true),1440x1000 week subcases | One exact PNG/JSON pair per mapped state; originals unchanged | Contract below decides fixed non-success outcome |
| Identity/privacy | Owned header tenant/manager not proven or menu open | No successful context PNG credit; only safe booleans/null and generic refusal | No actual/expected text, IDs or hashes |
| Coexistence/scroll | Required anchors cannot coexist or restoration fails | Accurate limitation/failure, no successful frame credit | Restore/verify in finally; operational/cleanup failure remains failure |
| Consumer negatives | Wrong/unknown/oversized/unpaired/substituted data | Strict refusal, zero success credit, original consumer unchanged | No relaxed parser or cross-retry reconstruction |

## Exact additive capture contract

This JSON is normative for the test-local producer and future immutable private consumer. It defines three frame states and four outcome values. Candidate/profile/runtime admission remains separate; no new tracked helper is needed. Compare header tenant/current-user to this invocation's owned tenantA.name/h.users[0].email in RAM before PNG; serialize only the four safe observations. A captured pair requires the same relevant booking and required unobstructed context simultaneously. Restore/verify selected scroll owners before resuming the original booking-scroll sequence.

```json
{
  "schemaVersion": 1,
  "status": "REQUIRED_PRIVATE_PLAN_AMENDMENT_NOT_RUNTIME_ADMISSION",
  "sidecar": {
    "schemaVersion": 1,
    "evidence": "scheduling-context-framing",
    "frameRole": "header-plus-booking",
    "exactTopLevelKeys": [
      "schemaVersion",
      "evidence",
      "frameRole",
      "view",
      "mode",
      "role",
      "attachment",
      "originalAttachment",
      "viewport",
      "coordinateSpace",
      "synthetic",
      "anchors",
      "scroll",
      "outcome",
      "reasons"
    ],
    "mode": "week",
    "role": "manager",
    "viewport": {
      "width": 1440,
      "height": 1000
    },
    "coordinateSpace": "viewport-css-px",
    "maxUtf8Bytes": 16384,
    "unknownKeys": "reject at every object"
  },
  "mapping": [
    {
      "view": "Schema",
      "attachment": "desktop-schema-week-context",
      "metadata": "desktop-schema-week-context-framing",
      "originalAttachment": "desktop-schema-week",
      "requiredAnchors": [
        "header",
        "selected-view-tab",
        "week-toolbar",
        "view-region",
        "booking"
      ]
    },
    {
      "view": "Resurser",
      "attachment": "desktop-resources-week-context",
      "metadata": "desktop-resources-week-context-framing",
      "originalAttachment": "desktop-resources-week",
      "requiredAnchors": [
        "header",
        "selected-view-tab",
        "week-toolbar",
        "seeded-resource-row",
        "booking"
      ]
    },
    {
      "view": "Min kalender",
      "attachment": "desktop-personal-calendar-week-context",
      "metadata": "desktop-personal-calendar-week-context-framing",
      "originalAttachment": "desktop-personal-calendar-week",
      "requiredAnchors": [
        "header",
        "selected-view-tab",
        "week-toolbar",
        "own-week-region",
        "booking"
      ]
    }
  ],
  "pairing": {
    "case": "[P1] 15.1-E2E-006 SCOPE-001 AC1",
    "maxPairsPerNativeAttempt": 3,
    "maxPairsPerSubcasePerNativeAttempt": 1,
    "nativeIdentityFromExactEnclosingProfile": [
      "candidateSha",
      "tree",
      "specAffinity",
      "buildAffinity",
      "run",
      "attempt",
      "project",
      "case",
      "retry"
    ],
    "sameAttemptAndSubcaseRequired": true,
    "duplicates": "reject",
    "crossRetryMerge": "reject"
  },
  "png": {
    "mime": "image/png",
    "maxBytes": 8388608,
    "width": 1440,
    "height": 1000,
    "fullPage": false,
    "scale": "css",
    "clip": false,
    "stitch": false,
    "mask": false
  },
  "synthetic": {
    "exactKeys": [
      "tenantMatchesOwnedFixture",
      "managerMatchesOwnedFixture",
      "closedHeaderMenus",
      "bookingMatchesSeededRole"
    ],
    "valueType": "boolean or null if unobserved",
    "capturedRequires": "all true",
    "tenantExpected": "current owned generated fixture tenantA.name, compared only in memory to tenant-context",
    "managerExpected": "exact per-invocation h.users[0].email after h.signIn(manager), compared only in memory to current-user",
    "neverSerialize": [
      "header text",
      "email",
      "credentials",
      "tenant/user/member/resource/booking UUID",
      "identity-derived hash"
    ],
    "failureMessage": "fixed generic refusal; no actual/expected values"
  },
  "anchors": {
    "maxItems": 8,
    "uniqueAliases": true,
    "aliases": [
      "header",
      "selected-view-tab",
      "week-toolbar",
      "view-region",
      "seeded-resource-row",
      "own-week-region",
      "booking",
      "scheduling-heading"
    ],
    "exactKeys": [
      "alias",
      "rect",
      "visible",
      "insideViewport",
      "unobstructed"
    ],
    "rectExactKeys": [
      "x",
      "y",
      "width",
      "height"
    ],
    "rect": "null if unobserved; otherwise finite numbers with x/y -1000000..1000000 and width/height 0..1000000",
    "observations": "boolean or null if unobserved",
    "capturedRequires": "all required aliases exactly once with non-null rect, positive dimensions and visible/insideViewport/unobstructed true; same relevant role booking, no forced focus or artificial visibility"
  },
  "scroll": {
    "maxItems": 4,
    "uniqueAliases": true,
    "aliases": [
      "window",
      "app-main",
      "view-scrollport",
      "resource-row-scrollport"
    ],
    "exactKeys": [
      "alias",
      "before",
      "capture",
      "restored",
      "restorationVerified"
    ],
    "positionExactKeys": [
      "x",
      "y"
    ],
    "position": "finite numbers -1000000..1000000, or null if unobserved",
    "restorationVerified": "boolean or null if unobserved",
    "capturedRequires": "every moved/possibly moved selected owner present, before/restored exact equal and restorationVerified true",
    "sourceBehavior": "record before additive normal scrolling, restore and verify in finally before original booking-scroll sequence"
  },
  "outcomes": [
    "captured",
    "framing-unavailable",
    "privacy-refused",
    "operational-failed"
  ],
  "reasons": {
    "maxItems": 4,
    "unique": true,
    "enum": [
      "synthetic-unverified",
      "header-menu-open",
      "anchor-unavailable",
      "outside-viewport",
      "obstructed",
      "coexistence-unavailable",
      "scroll-unavailable",
      "restoration-unverified",
      "capture-unavailable",
      "capture-oversized",
      "metadata-unavailable"
    ],
    "captured": "empty reasons; PNG required",
    "other": "at least one fixed reason; no successful context PNG credit"
  },
  "scope": {
    "captureTrackedFile": "tests/e2e/scheduling-views.atdd.e2e.spec.ts",
    "testLocalHelper": true,
    "existingOriginalHelperAndCalls": "unchanged",
    "privateConsumer": "exact immutable successor name/path to be bound during implementation, no tracked helper addition required",
    "metadataSpec": "_bmad-output/implementation-artifacts/spec-15-booking-editor-styling-and-desktop-framing.md",
    "runtime": "later ordinary exact admission; this contract grants none"
  },
  "negativeQualification": [
    "wrong mapping/frame role/role/mode/case/attempt/profile affinity",
    "duplicate/unpaired attachment",
    "unexpected MIME/key/alias/reason",
    "PNG/JSON oversize or malformed/dimension mismatch",
    "nonfinite/out-of-domain geometry",
    "synthetic identity false/null or menu open",
    "clipped/obstructed/missing required anchors",
    "false/null restoration or mismatched offsets",
    "cross-attempt/cross-retry substitution",
    "unchanged original reader and images"
  ]
}
```

</frozen-after-approval>

## Code Map

- `src/components/resources/BookingEditor.tsx:19-20` — `fieldClass`/`buttonClass` local blue focus; preserve existing sizing/disabled opacity. `:316-318` sticky alert/action group and shared primary Save/Retry paint; no grouping/handler changes.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:249` — original local `attachVisual`, viewport-only PNG. `:378` parent `[P1] 15.1-E2E-006 SCOPE-001 AC1`; `:745-752` week branch and original booking scroll/capture. Add distinct local helper/calls only for Schema/Resurser/Min kalender week.
- `src/components/crm/Dialog.tsx` — unchanged outer scroll authority, Git95689b6ead312e75eed3a3cd5762cc21741a2795; excluded write path.
- Locked DESIGN230-236/268: ink/white primary and ink focus; no BookingEditor blue waiver located in checked records. Retained assessment6970bf8f and Coordinator plan158fa7f0 are source/authority inputs, not new runtime evidence.
- Baseline BookingEditor Git3a47b9336da506a1da46900c59324243d8207d6b; scheduling spec126951166f75629aab1223fad6e57750980a897e. Root supplied current clean4bc/tree0bb branch readback; this metadata author does not mutate Git.

## Tasks & Acceptance

**Execution:**
- [ ] `src/components/resources/BookingEditor.tsx` — local ink submit/Retry and approved type-appropriate focus only; exact source allocation precedes edit.
- [ ] `tests/e2e/scheduling-views.atdd.e2e.spec.ts` — add exact contract producer and three capture calls before original booking scroll, with RAM identity proof and finally restoration; qualify finite positive/negative contract scenarios without altering original helper/calls/assertions.
- [ ] Private immutable consumer successor, exact name/path bound through Root — implement/qualify the same closed contract and all negativeQualification rows with High review; no tracked helper addition, no acquisition until exact runtime/intake admission.
- [ ] This spec — record actual checks, candidate/profile/fixture/build affinity, first/retry/skipped/cleanup facts; author refreshes final review trail.

**Acceptance Criteria:**
- Given affected draft/error/Retry controls, when real Tab and Shift+Tab traverse enabled controls, then visible approved ink focus appears and disabled skip/readability, save/retry/no-replay and geometry assertions remain intact.
- Given each mapped week subcase, when ordinary framing proves all contract predicates, then one distinct pair accompanies its unchanged original; otherwise fixed accurate non-success has zero successful PNG credit.
- Given any contract-negative matrix row, when producer/strict consumer is exercised, then it refuses safely without identity leakage or original-reader regression.
- Given a final candidate, when production CSS/browser evidence is reviewed, then its actual source/build/fixture/run bindings and remaining acceptance limits are explicit; no source-only or old-head proof substitutes.

## Spec Change Log

2026-12-10 planning: reused private v2 after distinct Low d4f380cf and High d1a08d37 correction readback. Corrected exact execution-spec path; excluded all context writes; incorporated closed capture contract and synthetic-header proof. No source implementation review round consumed; existing broad-review cap/history retained. Future review-loop changes append here.

## Design Notes

Coordinator compiler utility receipt f4caa5d951c04479e5ad77215ac6e2d9d98c3578e27b0d9f1ac3deb4c105c4f2 is utility-only evidence. Actual candidate production CSS must prove winning computed rules; prior ring-inset token collision makes utility spelling insufficient. Preserve sizing and disabled opacity even where wider design guidance differs: this authorized correction is paint/focus only.

Three frames remain1440x1000; affected BookingEditor verification also includes connected360x640 and the applicable desktop. Capture finished/loading/error/empty or record concrete per-state inapplicability; actual Tab/Shift+Tab and Retry remain distinct facts. Original11 run48092616808/attempt1 images/human judgments remain immutable. No successful current result is claimed.

## Verification

After separate source activation, run targeted `pnpm exec eslint src/components/resources/BookingEditor.tsx tests/e2e/scheduling-views.atdd.e2e.spec.ts` and `pnpm exec tsc --noEmit --incremental false` under verified pinned dependencies and candidate-owned generated/cache outputs. Run a production build and configured Playwright production server, never next dev; bind exact commands/configured case selector only after runtime/fixture/guard readiness. No install/build/browser starts during this metadata checkpoint.

Qualify exact private producer/reader positive and negative scenarios before actual capture. Inspect actual compiled CSS ordering/computed style for text/select/buttons. Run affected existing draft/error/Retry/COMP003 assertions and real keyboard checks; capture three additive pairs with strict source/profile provenance and restoration. Record actual executed/failed/retried/skipped counts; skips confer no coverage. Required integration/RLS evidence uses SUPABASE_TEST_REQUIRED=1 where applicable. Existing local ACL failure remains preserved: supported runtime, fixture access, build affinity and guard ownership are unestablished technical prerequisites, not new permission questions. Name actual blocker/fallback if readiness fails; do not copy auth across custody or weaken migration/ACL gates.

Before completed frontend/review-ready claims, require revision-bound actual visual acceptance and run `node scripts/quality/frontend-controller.mjs local --base 4bc7ad84bf76f4e5dbec169785d6b6a69271ffaa` through applicable project policy. Required CI/independent review, physical/AT/daylight/workload/combined final-base/formal release gates remain separate. Existing review provenance governs the three-broad-round cap; later review is fix regressions/unresolved serious findings, not a reset. Validate final author trail with `node scripts/verify/check-review-order.mjs _bmad-output/implementation-artifacts/spec-15-booking-editor-styling-and-desktop-framing.md` once real implementation/evidence exist.

## Suggested Review Order

Planning-author guide only, not a completed implementation trail. The actual implementation author refreshes rationale/stops/results against final changed lines before review, retaining one section.

### Local paint preserves behavior

Review locked focus/primary intent at local entry points, checking that geometry and handlers are unchanged.

- `src/components/resources/BookingEditor.tsx:19` — `fieldClass`: text/control focus locus.
- `src/components/resources/BookingEditor.tsx:20` — `buttonClass`: shared button focus locus.
- `src/components/resources/BookingEditor.tsx:318` — `booking-retry`: shared primary/error action locus.

### Add evidence without changing the journey

Review the closed contract and restoration before paired frames, then actual candidate CSS/keyboard evidence and cleanup limits.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:249` — `attachVisual`: preserve original viewport capture.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:378` — `15.1-E2E-006`: exact existing parent case.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:752` — `attachVisual`: preserve original week capture calls.

## Metadata planning checkpoint

Only this exact spec and ignored `_bmad/render/bmad-build/` outputs were activated. Descriptive freeform followup route leaves story_key unset; no context compilation, new story/native/epic anchor or legacy YAML update. Retained actual gpt-6.1-sol Low metadata author; High contract decisions reused from named independent review, no new Low sensitive decision. Current Root clean/head/tree supplied from version control; Root owns Git.

Unchanged-scope K/A authority is already present in Root activation. Size exceeds the normal1600-token target because the exact privacy-bounded contract is retained rather than paraphrased; keep together under that approval. Planning checkpoint is not development-complete, accepted, release-ready or source activation. Product/test author and runtime operators remain STOP pending separate exact Root activation/admission.