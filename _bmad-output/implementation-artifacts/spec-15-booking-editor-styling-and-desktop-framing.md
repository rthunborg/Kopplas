---
title: 'Epic 15 BookingEditor styling and desktop framing'
type: 'bugfix'
created: '2026-12-10'
status: 'in-progress'
review_loop_iteration: 0
baseline_commit: '4bc7ad84bf76f4e5dbec169785d6b6a69271ffaa'
metadata_checkpoint_commit: '84dbed844682904b41d0f8646af17f94367c4f86'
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

**Approach:** Change local paint/focus tokens only; add three separately identified1440x1600 `header-plus-booking` frames alongside untouched1440x1000 originals, and observe actual phase-correct keyboard focus in the existing COMP003 journey. Existing owner scope and Coordinator method adoptions retain these bounded followups together; no new numbered story or native anchor.

## Boundaries & Constraints

**Always:** Preserve dimensions, wrapping, sticky alert/action grouping, handlers, focus restoration, disabled predicates/opacity, server-confirmed behavior, all original functional assertions and capture names/order. Use existing ink/white primary tokens; general focus2px ink with2px offset; text-entry focus1px inset ink. Distinguish control types. Preserve current COMP003 passed source and historical69.75px failure on their own heads. No new layout/clearance conclusion follows from styling.

**Ask First:** Reconcile an actually required additional path/effect through Root/Coordinator before writing it. Routine exact allocation, checks and unchanged-scope checkpoints use existing owner authority; do not ask generic business approval again. New sensitive privacy decisions require separate High qualification. Merge, production and formal visual/release acceptance retain their existing gates.

**Never:** Change Dialog, global tokens, helper/fixture/config/product behavior, layout, clearance, role, original viewport/capture behavior, disabled/opacity semantics or legacy YAML/native claims. The sole added viewport is fixed1440x1600 for the three supplemental frames, restored to1440x1000 before original journey resumes. No crop, stitching, masking, visibility/focus forcing, weakening assertions or relabeling historical images. No context-file writes or alternate spec path. This plan alone authorizes no product/test/runtime/provider work.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Primary/focus | Existing enabled draft, pending, error/Retry controls | Ink primary/visible focus without geometry or handler changes | Failing compiled or keyboard proof remains failure |
| Three context states | Existing manager, h.seed(true), original1440x1000 week subcases; additive1440x1600 only | One exact1600 PNG/JSON pair per mapped state after viewport then all-scroll restoration;1000 originals unchanged | Contract below decides fixed non-success outcome |
| Identity/privacy | Owned header tenant/manager not proven or menu open | No successful context PNG credit; only safe booleans/null and generic refusal | No actual/expected text, IDs or hashes |
| Coexistence/scroll | Required anchors cannot coexist or restoration fails | Accurate limitation/failure, no successful frame credit | Restore/verify in finally; operational/cleanup failure remains failure |
| Consumer negatives | Wrong/unknown/oversized/unpaired/substituted data | Strict refusal, zero success credit, original consumer unchanged | No relaxed parser or cross-retry reconstruction |

## Exact additive capture contract

This JSON is normative for the test-local producer and future immutable private consumer. It defines three frame states and four outcome values. Candidate/profile/runtime admission remains separate; no new tracked helper is needed. Compare header tenant/current-user to this invocation's owned tenantA.name/h.users[0].email in RAM before PNG; serialize only the four safe observations. A captured pair requires the same relevant booking and all five required visible anchors simultaneously: header, selected tab, week toolbar, scheduling heading and booking. Retain the complete semantic-region rect as diagnostics and4 exact context booleans; never claim whole-grid or resource-row-label visibility. Restore original1440x1000 viewport first, then all selected actual scroll owners and recheck viewport before attaching a successful pair and resuming original booking-scroll sequence. Exact closed failure tuples preserve observed1000/1600/null; unsupported sizes refuse without coercion or PNG credit.

```json
{
  "schemaVersion": 3,
  "status": "REQUIRED_PRIVATE_PLAN_AMENDMENT_NOT_RUNTIME_ADMISSION",
  "sidecar": {
    "schemaVersion": 3,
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
      "reasons",
      "context",
      "viewportRestoration"
    ],
    "mode": "week",
    "role": "manager",
    "viewport": {
      "width": 1440,
      "height": 1600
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
        "scheduling-heading",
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
        "scheduling-heading",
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
        "scheduling-heading",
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
    "height": 1600,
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
    "capturedRequires": "All five required aliases exactly once with non-null finite rect, positive dimensions and visible/insideViewport/unobstructed true. Also retain exactly one full semantic-region alias from the corresponding original mapping (view-region, seeded-resource-row, own-week-region): its rect and three observation truths remain unmodified full-container diagnostics, not a crop or visible-fragment alias. Its rect must be non-null/finite with positive dimensions and visible true; only its insideViewport/unobstructed truths are diagnostic-only because the complete semantic container may exceed the viewport. The full region must not be omitted or have fabricated geometry. Same relevant role booking, no forced focus or artificial visibility."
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
    "unchanged original reader and images",
    "missing/duplicate/renamed/fabricated full semantic-region diagnostic",
    "full semantic region nonfinite/null/zero/hidden even when visible witness fits",
    "false/null bookingWithinOwnedContext, wrong resource row, wrong own-week wrapper or booking from a different workspace",
    "unselected view tab, non-week Period or false/null fixed-title same-workspace witness proof",
    "semantic diagnostic substituted for visible witness, clipped/obstructed heading/tab/toolbar/booking",
    "old schemaVersion1 or context unknown key/alias/observation type",
    "additive wrong/missing viewport, original viewport not1440x1000, missing/false/null/mismatched final viewport restoration, original-image viewport substitution"
  ],
  "context": {
    "exactKeys": [
      "semanticRegionAlias",
      "visibleWitnessAlias",
      "bookingWithinOwnedContext",
      "selectedViewMatches",
      "weekModeMatches",
      "visibleWitnessMatchesWorkspace"
    ],
    "semanticRegionByView": {
      "Schema": "view-region",
      "Resurser": "seeded-resource-row",
      "Min kalender": "own-week-region"
    },
    "visibleWitnessAlias": "scheduling-heading",
    "observations": "The four observations are boolean or null if unobserved; captured requires all true. No identity string, selector, text, ID or hash is serialized.",
    "bookingWithinOwnedContext": "In RAM prove exactly one visible original h.ids.role booking is a descendant of the same unique semantic region whose complete rect is recorded. Schema uses the visible section[aria-label=\"Schema\"] inside the exact scheduling workspace; Resurser uses the exact h.row(h.people[0]) resource-row identity inside Resurser; Min kalender uses the exact visible [aria-label=\"Egen veckokalender\"] wrapper inside Min kalender. Compare only RAM IDs/DOM references, never attach them. Preserve synthetic.bookingMatchesSeededRole as an independent required true field.",
    "selectedViewMatches": "The corresponding exact scheduling-view-{schema,resources,personal} tab is unique, visible, role=tab and aria-selected=true inside the same workspace; both structural identity and selected state must be observed without clicking or changing view.",
    "weekModeMatches": "The unique exact Period SELECT inside the same workspace has value week at the framing observation; no selection/change is made.",
    "visibleWitnessMatchesWorkspace": "The independently named scheduling-heading anchor is the actual unique direct h1 child of [data-testid=\"scheduling-workspace\"], whose fixed public title is Planering. It must belong to the same actual workspace element as the exact selected tab, toolbar, semantic region and booking. Compare fixed public text in RAM and serialize only the boolean. Measure the actual h1 DOM rect and full unobstructed containment; never synthesize an intersection/union/crop or reuse the semantic region alias for this witness.",
    "failedOrUnobserved": "framing-unavailable with fixed anchor-unavailable or coexistence-unavailable; no PNG credit. An operational observation/restoration failure remains operational-failed, even if a quality observation already refused."
  },
  "viewportRestoration": {
    "exactKeys": [
      "before",
      "restored",
      "restorationVerified"
    ],
    "viewportExactKeys": [
      "width",
      "height"
    ],
    "before": {
      "captured": {
        "width": 1440,
        "height": 1000
      },
      "operationalFailedOneOf": [
        {
          "width": 1440,
          "height": 1000
        },
        {
          "width": 1440,
          "height": 1600
        },
        null
      ],
      "otherOutcomes": {
        "width": 1440,
        "height": 1000
      }
    },
    "restored": {
      "captured": {
        "width": 1440,
        "height": 1000
      },
      "operationalFailedOneOf": [
        {
          "width": 1440,
          "height": 1000
        },
        {
          "width": 1440,
          "height": 1600
        },
        null
      ],
      "otherOutcomes": {
        "width": 1440,
        "height": 1000
      }
    },
    "restorationVerified": "boolean or null if unobserved. Captured requires true and before/restored both exact1440x1000. Framing-unavailable/privacy-refused also require completed original-viewport restoration. Operational-failed may retain false/null; true is allowed only with before/restored both exact1440x1000 and actual viewport restoration verified, with an operational failure elsewhere. Never infer this observation from successful source control flow alone.",
    "sourceBehavior": "Snapshot original viewport and all selected actual scroll-owner offsets before additive resize/normal scroll. Require original1440x1000. Use only fixed1440x1600 during additive framing. In finally restore1440x1000 first, then restore/verify every retained scroll owner and recheck actual viewport. Emit successful pair only after both viewport and scroll restoration. Any missing/false restoration is operational-failed. Retain PNG in RAM until then. No original capture or original viewport operation changes.",
    "failureReason": "restoration-unverified",
    "alternatives": "No larger/adaptive viewport, source/layout modification, zoom, cropping, masking, stitching, visibility or focus forcing.",
    "failureOutcomeRules": {
      "sidecarKeysUnchanged": true,
      "captured": "Unchanged: before/restored exactly1440x1000, verification true, every selected scroll owner restored/verified, all original success predicates, PNG only after both restorations.",
      "operationalFailed": "Snapshot before/restored independently using exact closed union1440x1000|1440x1600|null-unobserved. Retain the actual observed tuple or null; no fabricated expected value. Verification false/null requires fixed restoration-unverified reason. Verification true additionally requires both snapshots1440x1000, actual verified restoration and an operational failure elsewhere. No PNG or successful context credit.",
      "otherOutcomes": "Framing-unavailable/privacy-refused retain only original1440x1000 before/restored with verification true. A viewport restoration failure takes operational-failed precedence even if framing/privacy already refused.",
      "unsupported": "Any actually observed dimensions outside both fixed tuples are an unsupported/unavailable schema refusal with zero PNG/credit, never coerced to either tuple or to unobserved null. Reader never echoes unsupported values.",
      "scrollUnchanged": "Existing selected-scroll-owner observations, restoration predicates, finally ordering and failure precedence remain unchanged. No new sidecar field or arbitrary numeric viewport domain."
    }
  }
}
```


## Exact phase-specific keyboard contract

Method-v3 retains four original COMP003 insertion sites after their original PNGs; literal runtime payload remains schemaVersion2 as explicitly frozen, not method version3. Native SELECT status and textarea description use Field1px inset ink; Close/Save/Retry use general2px solid ink outline/offset2. Draft seeks description by actual Tab up to64 then8 fixed keys; Retry observes inherited-disabled description/status/BookClose, exact two enabled stops, header Close transit only, and actual forward/reverse adjacency bypass with Tab and Shift+Tab arrival samples on primary. No click/Enter/Escape/Space, fabricated disabled skip, proof-target focus or form mutation. Four calls,154 keys maximum, original180000/15000/30000ms budgets, one16KiB JSON/no newPNG. Original live-reference cleanup focus(preventScroll) earns zero keyboard credit; exact3-owner scroll/focus restoration and handle disposal remain mandatory.

The following literal contract and exact JSON Schema are jointly normative. The complete literal schema is retained byte-for-byte at `C:/DEV/Kopplas/tmp/private/e15-booking-style-and-frames-autonomous-20261210/execution-spec-alignment-v2/keyboard-v3-literal.schema.json.snapshot`,52595 bytes, SHA256 d7d130192b0981efa03339bf8cf85991e8ffb501466a2e799a90f7b3fdef8e37, copied from the exact immutable combined producer and bound by keyboard schema freeze1fe44dc1cd775a611b49bc36458483d9344e88d6395381beb60a2ef74f415fc3. Consume that literal schema, never an inferred replacement; it closes exact keys/types/enums/phase/sample/disabled/transit populations. Parent profile supplies exact candidate/tree/spec/build/run/attempt/project/case/retry; no cross-attempt/retry merge. Partial/missing facts, unknown fields, overflow, unsafe content, pale CSS, wrong phase/viewport/targets or unverified cleanup cannot pass. acceptance remains false independently of native status.

```json
{
  "schemaVersion": 2,
  "status": "PRIVATE_SCHEMA_AND_SNAPSHOT_ONLY_NOT_CANONICAL_ACTIVATION",
  "attachment": "booking-editor-keyboard-focus",
  "mime": "application/json",
  "maxUtf8Bytes": 16384,
  "maxKeys": 154,
  "maxCalls": 4,
  "newPngs": 0,
  "phaseOrder": [
    "phone-draft",
    "desktop-draft",
    "phone-retry",
    "desktop-retry"
  ],
  "sourcePath": "tests/e2e/scheduling-views.atdd.e2e.spec.ts",
  "sourcePreGit": "404779252026208451387582fa2fd4162e75d04e",
  "methodFreeze": "31bf492cfedfa54ff2874284bc573ba661322c3e88c98b81e5ee1f258b377632",
  "methodReview": "8faed58be2455f8856169aed2c5f6001b79216fecac7f1eb4908adc0bc8826d8",
  "profileRequired": [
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
  "pairing": "One attachment per native attempt; no duplicate, cross-retry/cross-attempt merge, substituted case/project/profile, missing/extra phases or unknown keys. Parent profile native outcome remains separately authoritative.",
  "success": {
    "all": "Exact four unique rows in phaseOrder, entered/completed true, outcome passed, no reasons, false overflow, complete true, keyTotal equals actual row totals and <=154, acceptance false. All observed input/restoration booleans true; every styled sample enabled/focused/focusVisible/inkFocus/viewportContained/paneContained/footerClear/interiorHit true with finite positive rect. Primary ink/white true; other samples primary paint fields null.",
    "draft": "Each exact viewport, source state readyConflictFree=true, unresolvedSave=false, busyFalse=true, expectedTargets=true, expectedDisabled=false; retryTabPopulation and initialFocusAllowed null; disabled empty and disabledSkipped null; all transit fields null. Exact sample population ordered status:Tab, description:Shift+Tab, close:Tab, primary:Tab; seek at most64 Tab then eight fixed keys; total8..72; all four Shift+Tab fixed keys counted, no fabricated disabled-skip.",
    "retry": "Source state readyConflictFree=true, unresolvedSave=true, busyFalse=true, expectedTargets=true, expectedDisabled=true, retryTabPopulation=true, initialFocusAllowed=true. Samples primary:Tab then primary:Shift+Tab only. Disabled exact three aliases description/status/close with inheritedDisabled=true, active=false, forwardBypass=true, reverseBypass=true; disabledSkipped=true requires all actual forward/reverse bypass checks and DOM order proof. All transit fields true; seek0..2 Tab then exact Tab, Shift+Tab, Shift+Tab; key total3..5 with exactly2 Shift+Tab. Header close is transit only, no paint sample or activation."
  },
  "style": {
    "ink": "rgb(13,13,15)",
    "white": "rgb(255,255,255)",
    "description": "single winning inset shadow 0px 0px 0px 1px ink; no outline claim",
    "status": "same Field1px inset ink as description; no outline claim",
    "general": "buttons only: winning outline2px solid ink with2px offset; footprint expansion4px",
    "primary": "general focus plus ink background/white text"
  },
  "restoration": "RAM original live active reference and exact window/app-main/editor-pane positions before each call. Cleanup focus(preventScroll) only to that same reference, no proof credit; original viewport unchanged. Restore and verify all owner offsets and original focus; dispose handle. Any unverified/failed cleanup fails row/native helper. No fallback target.",
  "failure": "Emit only fixed reason categories/closed fields, never error text. Missing/incomplete phase cannot pass. Record partial facts without accepting them. Throw fixed generic native error after row settlement on probe failure. Finalize exactly once in a case-local outer finally preserving primary original exception and original fixtures/afterEach. Attachment failure remains native failure if no primary already exists.",
  "privacy": "All original active references, form values, text, classes, computed strings, DOM paths/IDs, UUIDs, names, credentials, URLs and caught errors stay in RAM. Serialize only schema fields; no raw error or identity-derived hash. No click/Enter/Escape/Space, forced proof focus, hidden visibility, DOM/style mutation, save or replay added.",
  "methodCurrentReview": "2605d6c684e78e3ad407e3abd3960f9939a6677e189e428a9b44870cbaa841d3",
  "payloadVersionExplanation": "Runtime closed payload schemaVersion2 is the newly frozen phase shape; method-v3 corrects Field classification only. No earlier runtime reader version is adopted."
}
```

</frozen-after-approval>

## Code Map

- `src/components/resources/BookingEditor.tsx:19-20` — `fieldClass`/`buttonClass` local blue focus; preserve existing sizing/disabled opacity. `:316-318` sticky alert/action group and shared primary Save/Retry paint; no grouping/handler changes.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:249` — original local `attachVisual` retained. Proposed immutable868921ab source: `:293` attachWeekContext; `:780` E2E006; `:1152-1155` additive helper before original booking scroll/capture. `:500` phase-specific keyboard observer; `:647` finalizer; `:2490,2492,2523,2534` four calls after original draft/error PNGs. These are proposed-source line pins, not current canonical404779 or actual runtime facts.
- `src/components/crm/Dialog.tsx` — unchanged outer scroll authority, Git95689b6ead312e75eed3a3cd5762cc21741a2795; excluded write path.
- Locked DESIGN230-236/268: ink/white primary and ink focus; no BookingEditor blue waiver located in checked records. Retained assessment6970bf8f and Coordinator plan158fa7f0 are source/authority inputs, not new runtime evidence.
- Baseline BookingEditor Git3a47b9336da506a1da46900c59324243d8207d6b; scheduling spec126951166f75629aab1223fad6e57750980a897e. Root supplied current clean4bc/tree0bb branch readback; this metadata author does not mutate Git.

## Tasks & Acceptance

**Execution:**
- [x] `src/components/resources/BookingEditor.tsx` — local ink submit/Retry and approved type-appropriate focus source implemented under exact activation; static checks passed, browser/compiled CSS acceptance remains pending.
- [ ] `tests/e2e/scheduling-views.atdd.e2e.spec.ts` — separately assigned High author prepared exact private rounded-F1 successor868921ab producer: V4/schema3 framing plus phase-correct keyboard-v3/payload2, literal schema and finite local qualification. Private actual pair/reader qualification is now GO43dcc4d8 only for the exact frozen pair; operative canonical copy and runtime remain pending, with original helpers/calls/assertions preserved by author raw inverse.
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

Three new frames use fixed1440x1600 only; original frames remain1440x1000. Affected BookingEditor keyboard verification uses connected360x640 and original1440x1000 desktop. Capture finished/loading/error/empty or record concrete per-state inapplicability; actual Tab/Shift+Tab and Retry remain distinct facts. Original11 run48092616808/attempt1 images/human judgments remain immutable. No successful current result is claimed.

## Verification

After separate source activation, run targeted `pnpm exec eslint src/components/resources/BookingEditor.tsx tests/e2e/scheduling-views.atdd.e2e.spec.ts` and `pnpm exec tsc --noEmit --incremental false` under verified pinned dependencies and candidate-owned generated/cache outputs. Run a production build and configured Playwright production server, never next dev; bind exact commands/configured case selector only after runtime/fixture/guard readiness. No install/build/browser starts during this metadata checkpoint.

Qualify exact private producer/reader positive and negative scenarios before actual capture. Inspect actual compiled CSS ordering/computed style for text/select/buttons. Run affected existing draft/error/Retry/COMP003 assertions and real keyboard checks; capture three additive pairs with strict source/profile provenance and restoration. Record actual executed/failed/retried/skipped counts; skips confer no coverage. Required integration/RLS evidence uses SUPABASE_TEST_REQUIRED=1 where applicable. Existing local ACL failure remains preserved: supported runtime, fixture access, build affinity and guard ownership are unestablished technical prerequisites, not new permission questions. Name actual blocker/fallback if readiness fails; do not copy auth across custody or weaken migration/ACL gates.

Before completed frontend/review-ready claims, require revision-bound actual visual acceptance and run `node scripts/quality/frontend-controller.mjs local --base 4bc7ad84bf76f4e5dbec169785d6b6a69271ffaa` through applicable project policy. Required CI/independent review, physical/AT/daylight/workload/combined final-base/formal release gates remain separate. Existing review provenance governs the three-broad-round cap; later review is fix regressions/unresolved serious findings, not a reset. Validate final author trail with `node scripts/verify/check-review-order.mjs _bmad-output/implementation-artifacts/spec-15-booking-editor-styling-and-desktop-framing.md` once real implementation/evidence exist.

## Suggested Review Order

Authors: retained Low BookingEditor/spec author and separately assigned High scheduling producer. Refreshed against Book ad7b45205a795dae7dda616ebd9621c0113606a1 and exact PRIVATE proposed scheduling868921ababc0f529b5a71c23193264e9a57e0890, not current canonical404779. Private actual whole-pair GO43dcc4d8 qualifies only source868921ab plus framing consumer7671 and unchanged keyboarddf42 binding; actual runtime/caller-carrier/visual gates remain pending. Following stops use the immutable proposed source; revalidate after canonical copy before running the normal trail checker.

### Local paint without behavior drift

Three exact paint groups preserve sizing/disabled/handlers. Actual compiled emitted rules are qualified independently; rendered keyboard/geometry remains unproved.

- `src/components/resources/BookingEditor.tsx:19` — `fieldClass`: Field inset1px ink.
- `src/components/resources/BookingEditor.tsx:20` — `buttonClass`: buttons outline2px/offset2.
- `src/components/resources/BookingEditor.tsx:318` — `booking-retry`: shared primary ink/white.

### Add complete context without replacing originals

Inspect RAM identity proof, real semantic diagnostics and five visible anchors, then viewport-first/all-scroll restoration and zero-credit failure precedence. No whole-grid or label-visible assertion is added.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:293` — `attachWeekContext`: bounded1600 producer.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:457` — `viewportRestoration.restored`: original viewport restoration.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:1152` — `attachWeekContext`: additive call before original scroll.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:1155` — `attachVisual`: unchanged original week capture.

### Real key observations and exact evidence limits

Review draft Field expectations versus Retry inherited-disabled bypass/header transit, then finally settlement and strict private consumer. Synthetic helper cases prove local method only; actual candidate/browser and acceptance remain separate.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:500` — `observeBookingKeyboard`: phase-specific bounded keys.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:647` — `finalizeBookingKeyboard`: one closed attachment.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:2490` — `phone-draft`: original PNG before probe.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:2549` — `finalizeBookingKeyboard`: retain primary native exception.

## Metadata planning checkpoint

Only this exact spec and ignored `_bmad/render/bmad-build/` outputs were activated. Descriptive freeform followup route leaves story_key unset; no context compilation, new story/native/epic anchor or legacy YAML update. Retained actual gpt-6.1-sol Low metadata author; High contract decisions reused from named independent review, no new Low sensitive decision. Current Root clean/head/tree supplied from version control; Root owns Git.

Unchanged-scope K/A authority is already present in Root activation. Size exceeds the normal1600-token target because the exact privacy-bounded contract is retained rather than paraphrased; keep together under that approval. Planning checkpoint is not development-complete, accepted, release-ready or source activation. Product/test author and runtime operators remain STOP pending separate exact Root activation/admission.
## Ordinary styling execution result — 2026-12-10

Normative baseline_commit remains4bc7ad84bf76f4e5dbec169785d6b6a69271ffaa. metadata_checkpoint_commit84dbed844682904b41d0f8646af17f94367c4f86 records the implementation-start metadata-only child; its app/source preimages match4bc. Use4bc for required completion/frontend gates and84db for focused latest-code delta where appropriate. No conflicting implementation baseline is introduced. story_key remains unset, so rendered sprint-sync is skipped with no YAML write.

Only three local paint substitutions in BookingEditor: field focus inset-ring1/ink, button focus outline2/offset2/ink, shared primary background ink. Raw inverse equals the preimage byte-for-byte; no dimensions, wrapping, sticky grouping, handlers, disabled opacity/predicates or Dialog change. Book postimage37150 raw bytes, rawSHA256 a156a1009b6ef98f6d5bb01bfe90619a58b2d6ac41fee01156a08623c632dbab, LFSHA256350aeea77e1360c12315e04282293911118df1b53c20b90a4a7d361877b08ba0, Git ad7b45205a795dae7dda616ebd9621c0113606a1.

Candidate-only frozen install using pnpm10.24.0/private store passed exit0 in37.2s,398 packages; no project prepare/postinstall script. ExplicitNode22.23.2 direct eslint --no-cache on BookingEditor passed exit0. Direct tsc --noEmit --incremental false passed exit0. next-env.d.ts and candidate.next generated types were absent, so this is static source coverage, not production-generated Next coverage. Package raw c99d0f968710a0d3de9d5cd496579947a4cef854399b329d2e266728f4fb7030 and lock raw10d85a920dc4702fba0190763bb1f9d7a290f103025ad05fc263e8500544836b stayed exact before/after install. All cache/TEMP/store writes are candidate-owned/private; no shared junction installation.

At the original Low source/static handback no production build had been attempted. No real.env was present or Supabase names bound in that child environment; getSupabasePublicEnv requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. High runtime planning must bind a supported nonproduction build/runtime route if needed; no demo/real/shared credentials used. At that historical handback final compiled CSS, real Tab/Shift+Tab, affected flow/geometry and visual acceptance were pending; later compile-only evidence is recorded below and never supplies browser credit. No runtime, browser, server, fixture, DB, provider or intake launched.

Low author did not edit scheduling spec; its tenant/header evidence producer is exclusively routed to the separately named High author through Root. NotificationPreferences Git6230caa7e0149822902d6d535c64c317c3675d16 and notifications E2E Gitcf3b9cad49c7b06acdec40553fc9c836e9b9673c were positively rehashed unchanged; these are preservation pins, never writable allocation. No rebase or projected35.15 tree adoption.

Tasks and matrix/browser ACs remain incomplete; stay in Step3/in-progress. Root owns all Git/checkpoints. Ordinary source author STOP after this static handback, with no queued command or managed resource; no broad review, presentation/done or development-complete claim.

## Private method alignment and subsequent proof record — 2026-12-10

Normative baseline4bc and metadata checkpoint84db remain unchanged; status staysin-progress. This privately prepared successor awaits independent review and Root's sole canonical copy. Method changes are bound by Coordinator framing adoption82222cd1 (selected82473635) and failure-side adoption40d33f7678c07bae1cf31ccfbf5b463857a32abe2195741569cf8ad3a89fc6ba (clarifiedddddb3bb, High method9cf37d77). Keyboard-v3 freeze31bf492cfedfa54ff2874284bc573ba661322c3e88c98b81e5ee1f258b377632/current method review2605d6c684e78e3ad407e3abd3960f9939a6677e189e428a9b44870cbaa841d3 corrects SELECT Field classification and phase-specific Retry observations, not product behavior. Prior contracts/history remain immutable; this exact successor replaces only their operative planned method.

Source affinity: exact canonical scheduling preimage404779252026208451387582fa2fd4162e75d04e/raw e0fdb5c09a573dba6f23e642e2b12ec043721b0137061b553b0fcc2c4ca066b5; proposed combined868921ababc0f529b5a71c23193264e9a57e0890/rawf44ee32cea091f63172f2012098f9df86d6a50d28759a1d23d484456f0f2e4c8/LFc0e9e36bad1d6e622a9a3567b92bb9dfdea9fec89ceb59886e5820351b95bc98. High author freeze5f48785b and handbacka6f9dcc3 retain raw inverse of original native cases/assertions/PNG order/afterEach/cleanup/no-replay and single durable Retry save. Author-recorded compiler-host substitution and stdin ESLint exit0 plus19 framing helper,12 keyboard helper and8 inset-parser finite synthetic scenarios are private-source evidence only; not rerun by this spec author, not independent pair GO, browser actions0/runtime0/acceptance0. That earlier pending private pair status is superseded by exact whole-pair GO43dcc4d8 below; runtime/caller-carrier admission remains pending.

Ordinary-author freeze db610fd1ee112d1e0ff4190fcb1cbfa11b99a6be52c17c356d173843a82c21dc preserves concrete install/lint/source-only-tsc/review-order exits0 and before/after package/lock pins, zero child handles. Source review36d8 is source-only. Subsequent Root compile first exited1 with SecurityFatalError notice; native documented nudge continuation exited0, using same pinned version/command and synthetic build-only public placeholders after removing inherited service configuration. No upgrade or notice suppression config ran; original failure and security-warning maintenance remain separate. This synthetic build must not be served or treated as a final-head browser build.

Independent compiled-style review a06dbe06844085fb4879a84e7e40af1576290446a9d9f268c5867d1edc691f57/freeze0582 observes CSS SHA040d1c3ccdf5ea9cc52f0802156bdbde57ee2fc94667f0ffb006528c58055e33,53527 bytes: ink background/white text, distinct inset-ring1px ink variable, button outline2px/offset2/color ink/solid. Old global ring-inset collision exists elsewhere but is not used by these three Book groups. Corrected actual project tsc exited0 with4 generated Next type files, source/package/lock unchanged; initial absent-node no-process and wrong-CWD help exit1 are preserved, not successful project checks. Neither compiler nor generated-type result proves real :focus-visible, target clipping/hit, keyboard traversal, natural1600 fit, final-head runtime or visual acceptance.

Canonical Book/test/spec staySTOP until Root separately admits reviewed exact copy; private method/schema/readers do not authorize a launch, artifact read, publication, native change, acceptance or release. No context/YAML/render rerun, fixture/helper/config/Dialog/global/layout/disabled expansion. Independent visual review, actual keys/captures, cleanup, physical/AT/daylight/workload/combined final-base/formal release gates remain pending. Root may append later actual pair GO by a separately scoped execution note; no final GO is inferred here.


## Focused private source/SRO rebind — rounded F1 successor

This exact child preserves the prior e7fd42e7 alignment and literal framingdddd/keyboard31bf contracts. Only proposed scheduling-source affinity, corresponding line stops and this focused status note change. New immutable source868921ababc0f529b5a71c23193264e9a57e0890 is214840 raw bytes/SHA f44ee32cea091f63172f2012098f9df86d6a50d28759a1d23d484456f0f2e4c8,212280 LF bytes/SHA c0e9e36bad1d6e622a9a3567b92bb9dfdea9fec89ceb59886e5820351b95bc98. Source freeze031e6896/handback5afb3def replaces only new context-helper painted-interior probes; actual keyboard helper df42bc79 and its literal schema/contract are byte-identical. Bookad7b, canonical scheduling404779, baseline4bc, metadata84 and existing static/CSS/package proofs remain unchanged.

F1 correction uses supported CSS corner radii with overlap normalization to choose four distinct strict painted-interior corner-quadrant points plus center. It retains full bbox/ancestor clipping and rejects actual foreign interior hits and unsupported own shape. These five bounded point probes are not general occlusion coverage, complete-perimeter proof, physical/contrast/visual acceptance or actual natural1600 fit. Parent3cb7 source/function synthetic evidence remains historical; the successor author separately reports28 finite source-function cases and exact raw inverse to3cb7 then canonical404779, plus unchanged keyboard checks. No test/check rerun by this spec author, no new browser/runtime result or final-head build claim.

Prior disposition (superseded only by the private implementation GO below): F1/F2 HOLD until focused independent High source GO and exact matching per-view reader/profile/caller qualification. Producer keeps view-specific aliases; do not infer F2 repair from an old all-view profile or a producer-only synthetic result. S1 early privacy refusal is unchanged and supplies0PNG/empty anchors/scroll/null context observations; never invent unobserved restoration. Root will bind final full pair GO and finite copy separately. Canonical and source writers remainSTOP; no broad plan/contract rewrite, canonical copy, Git, runtime, artifact acquisition or acceptance effect.


## Final private whole-pair qualification — 2026-12-10

Exact independent High receipt43dcc4d8be0a7ef0840960dad36a093fef001cd9637256fc01fc89912f6b9970, freeze2ded7a134ba2000214b0a847ab2f61fccd01791166c3a1410dc3f50eca2a9813, supersedes the earlier current F1/F2 HOLD for PRIVATE IMPLEMENTATION/SOURCE-DATA PAIR ONLY. Scope is producer868921ababc0f529b5a71c23193264e9a57e0890/freeze031e6896 with exact framing reader freeze7671f886760968449fa0ea9715471e74f4261e0a539badf6ea1d92e0e5376838/readerSHA ea135d30fbee0b24d15a6051dcad31980072a4f639f87846aee31a368473f9eb and contractddddb3bb. No source/SRO line, literal contract, Book, package/static/CSS proof, baseline4bc or metadata84 change follows from this status note.

F1: painted-interior fix independently retained; complete actual-source rounded three-view synthetic outputs pass the strict reader. F2: fixed exact per-frame owner maps replace global union; actual complete three-view outputs accept and missing/extra/wrong-view/profile substitutions refuse. Reviewer verified15 reader members and19 linked inputs, replayed270 frozen reader controls plus42 actual-source-to-reader synthetic scenarios (28 source scenarios,1 complete triple,13 substitutions), failed0/skipped0, with byte-equal retained results and original files unchanged. This spec author reran none of them. These are native-shaped synthetic DOM/hit/PNG-in-RAM controls, not actual browser/native execution.

Keyboard earned half a6dc7759b331480f4f197808cd5675079f2af1a63e23279bad0cbb0561ca75d2/freeze a12a1b44851e90dde9e30c8404bdc878feb8d1446af9e27202df364a773cd00f is rebound to unchanged helperdf42bc79c36d462446c0c019008c3fffbe14aaddd0cbf80db6dfc2e64034d04b, literal schema/contract and4 calls. Earned203 reader controls and12 attachment/8 style controls are reused without a broad keyboard review rerun. Trusted DOM-event fact is NOT_OBSERVED_IN_PAYLOAD; do not promote synthetic key adapters or payload facts to actual trusted browser events.

S1 is exactly NOT_OBSERVED_PRE_CAPTURE_PRIVACY_REFUSAL: source pre-owner branch only, fixed synthetic refusal/mapping, empty anchors and scroll, null context observations, observed original1000 viewport before/restored verification,0PNG/zero complete-context credit. No successful scroll restoration is inferred where not observed; partial/late/malformed variants remain strict. Conservative scrollFail remains RESTORATION_REASON refusal because capture offsets were unobserved before failure; native failure stays failed, with no fabricated restoration or acceptance bypass.

All actual browser/native passes/retries/unrun, natural1440x1600 simultaneous fit, actual Tab/Shift+Tab, viewport/scroll/fixture cleanup/Auth/physical disposal, visual/contrast/physical/AT/daylight/workload/final-base/formal acceptance remain PENDING. Finite point samples are not general occlusion or perimeter proof. Canonical finite-copy actor/Root activation and exact candidate/tree/build/list/fixture/run/artifact/archive/profile/live authority, caller/carrier, publication/Preview, dispatch, acquisition/retention and managed runtime routes remain separately PENDING. This GO grants no implementation allocation, runtime/acquisition authority or acceptance. Historical failures and consumed evidence remain immutable. Root may now obtain independent metadata review and exact finite canonical release; no repeat human count approval is introduced.
