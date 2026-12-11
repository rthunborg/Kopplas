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

### Selected prospective owned-footer/quality successor — source pins pending

Selected independent method9f09224ca06c281dd5ca9cb063f9410616473642bb4f2b0ee4def7d02986ab7d/review8e89c12724dcbb02a728120c69040e51e97ba32bca81d3e0cf19271d9226db2b supersedes no historical result. Current tested applicationca1085ca73bee6eaa4a513ce5e32dd0de5abb1a8 retains scheduling868921ab and Bookad7b. Source classification025bb2a7c26425ba3e4d495578d0a621720b2769ff33b8bf501f7b0236eb7626 provides the bounded map, not an actual failure-edge attribution.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:500,529,546,562` in immutable868921ab: observer/sample, primary-row resolution, current contained-footer expanded-box predicate. Only exact owned-row resolution/local guards and that predicate may change prospectively; High Capture owns its private source/method preparation. Future postimage/helper/line pins are pending null, not inferred from old source.
- Owned action control branch must resolve the exact live dialog/form/editor pane, exactly one save OR retry primary and exactly one distinct Close, both direct children of the same owned action row inside the same form/pane. The sampled primary/close alias must equal its exact resolved element. Missing/duplicate/both-save-and-retry/cross-form/indirect/disconnected/wrong-owner data refuses; no footer.contains or arbitrary-descendant exemption.
- For that branch require finite positive visible row geometry, non-clipping computed overflow in both axes and the control BORDER BOX wholly within the row. Preserve actual4px expanded button outline containment inside viewport/editor pane/every real clipping ancestor, all5 control-interior hit probes, computed winning style/paint, enabled/focused/focus-visible state, actual key sequence, phase populations, input equality and finally restoration/disposal. This does not prove every ring pixel or general occlusion.
- Body fields retain expanded bottom<=row.top clearance, with no exemption for unrelated descendants or save-error alerts. Preserve original alert/footer clearance, all original assertions/PNG order/scroll restoration/no-replay/single durable Retry save/afterEach. No Book/Dialog/layout/style/disabled/fixture or framing-algorithm edit is proposed.
- Private quality successor must call the byte-identical pinned full V4 framing reader on exact mapped sidecars FIRST; only after validated result may it copy an exact frozen whitelist of already-validated reasons/anchors/context/scroll/viewportRestoration. Existing outcomes/success/PNG/provenance/owner mappings and all old refusals remain authoritative. High Runtime owns its new closed literal/projection/caller/capsule preparation; old files remain immutable. No producer/framing algorithm change or new raw data is needed for this projection.

### Available immutable Capture source-stage bindings — actual A GO, metadata B pending

Private successor test Gitdb6958aaebecaa2ad5c1f21cdf7d39264892daf2,218503 raw bytes/SHA a2d9927894699aaeb3a1923cc67fce3d4d2cb835c2655e27ea527f8d35648c44, LF SHA2f2deac6a1624c78a6fd8dae02cda01ede3da26a8a3b58ba01a03c3f83bc895c is now available from immutable Capture implementation freeze609ea8612af689e26a583facf9752969b09cec95b86892357701a2a7d5b0f42e/handback b5f0c7f143d5f83534df15a126e3fe9c5d24048b2c64b2298eb9c203b508a517. Actual Capture source-only GO11a98d84 below now qualifies these exact private bytes; canonical materialization and metadata B remain pending. The earlier parent-draft Capture source/helper nulls are superseded only for these available exact bytes; all future actual-source review/Runtime final/candidate pins remain pending.

Current immutable source stops: observer500, sample530, exact owner destructure547, control border-box/nonclip-row branch580, body-field clearance581 and live owner resolution610-617. Scope/retry imported callback registration catalogue is exactly808:5 and2460:5, catalogue SHA d1e96ee5a2c48f81516f9d442279b28f9a124e2cf9aee2ad140139cad9e800d9. These are private-source locations, not actual runtime line attribution and not a claim that the original failed edge is known.

Whole helper SHA80f4e2eafc919910fbaaee603e99c2a335271012bcd002cc65b673640d45e030. Root adoption752d3da18dbaa83e54a82a5de1e6744b9a0d7b00656307a020d61136bcee6bc0 distinctly selects CONTRACT_SHA256296474964ab575f29f26433a05992a5a724d6234414d893b148ea69d2162330a, METHOD_SHA2564d2783ce5d3d141dd4084d8c602934a31f9886e961a0d53eb91015f04cbd4440 and METHOD_REVIEW_SHA256c7971821f1dd2fa34689ec641f42853882268c42422da6e86d60ab72877b5789. They are affinity/profile inputs only, not fields added to the unchanged eight-key schemaVersion2 keyboard payload (schema d7d130).

FullV4-first private quality wrapper1dc525f9640d57ef4fb375c6461132aa43c1c989cdefa1f55e79226617582fd8/closure f42a7648924b6ac017fce19251dcb26b6c7e47df6ad5f0f31b1a3ce61bb33fde and exact quality contract426bf4a514cd931b7565793b076a15b956bcbe92a12cf2aeb4cbe037373ad2c6 are available. Wrapper private consumeAttempt is at41 and calls unchanged FULL.consumeAttempt first at49. Historical full validator ea135d/parser ae1f7 and emitted framing schema/predicate remain unchanged. Available contract identity is root schemaVersion4/kind PRIVATE_C1_QUALIFIED_PROJECTION_V8_FRAMING_QUALITY with19 keys; this is not a final Runtime/caller/profile binding or authority.

## Tasks & Acceptance

**Execution:**
- [x] `src/components/resources/BookingEditor.tsx` — local ink submit/Retry and approved type-appropriate focus source implemented under exact activation; static checks passed, browser/compiled CSS acceptance remains pending.
- [ ] `tests/e2e/scheduling-views.atdd.e2e.spec.ts` — separately assigned High author prepared exact private rounded-F1 successor868921ab producer: V4/schema3 framing plus phase-correct keyboard-v3/payload2, literal schema and finite local qualification. Private actual pair/reader qualification is now GO43dcc4d8 only for the exact frozen pair; operative canonical copy and runtime remain pending, with original helpers/calls/assertions preserved by author raw inverse.
- [ ] Private immutable consumer successor, exact name/path bound through Root — implement/qualify the same closed contract and all negativeQualification rows with High review; no tracked helper addition, no acquisition until exact runtime/intake admission.
- [ ] This spec — record actual checks, candidate/profile/fixture/build affinity, first/retry/skipped/cleanup facts; author refreshes final review trail.

**Selected successor tasks — all PENDING:**
- [ ] High Capture private `tests/e2e/scheduling-views.atdd.e2e.spec.ts` postimage — qualify only the exact owned-footer predicate and minimal owner guards, plus required method/helper/source-location affinity updates. Positive edge-contained controls may paint outside a non-clipping row only while expanded actual clip/viewport/pane checks still pass. Refuse missing/duplicate/wrong owner, border-box escape, clipped/offscreen outline, actual row clipping/hidden ancestry, foreign interior hit, lost focus/style/key order, fabricated disabled skip, input change, incomplete phase or failed restoration/disposal; retain body overlap and original alert-clearance negatives. New source/method exact pins and independent actual producer+reader+caller GO remain pending.
- [ ] High Runtime private quality wrapper — freeze distinct projection kind/schema and exact nested quality shape BEFORE implementation; preserve the19 root-key set if feasible and extend only each scope framing pair with a required closed quality object. Freeze exact existing reason/alias/rect/boolean/null/owner/dimension rules and source correspondence; no guessed kind/schema, defaults, sorting, substitution or normalized success. Actual Node output, Python child-output and repeated pre-retention validators must refuse old/mixed/extra nested outputs and unexpected images. Runtime code/capsule and all actual pins remain pending.
- [ ] New immutable affinity successors — exact changed source/helper/method/review, driver source/registration-location operands, shared workflow checksum/event/ref construction and private reader/profile/caller/capsule pointers must be independently rebound without circular self-review. Preserve collector/native/R01-R21/privacy/transport/cleanup/build/trust boundaries and historical C1 schemaf7 bytes. The separately selected future C1 successor may change ONLY its two cases/lifecycle sourceParent const values to actual observed source checkpoint M, plus required transitive hashes/source-parent operands; all field meaning, shape, keywords and validator controlflow remain unchanged. A private spec draft is not shared-file allocation or canonical-copy/runtime authority.
- [ ] Qualify finite source-paired positives/negatives and maximum six-frame enriched output with both keyboard/native/diagnostics/build fields under unchanged caps; then apply the selected acyclic gates: actual Capture source/helper/wrapper GO A, source-stage spec metadata GO B, then the exact two-M source checkpoint; after that bind actual D/W and full producer/reader/caller pair GO C before the direct two-A carrier checkpoint and any publication/runtime. Final candidate/caller/external admission D remains separate. Later carrier/candidate hashes are not prerequisites for sealing the source-stage spec. No tests or implementation of this successor have been performed by this spec author.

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

### Actual locations run and selected successor verification plan

Qualified closeout4ce3971441c634f80819804e45b24d4fb77016501804dc9951505bdd5601b9e4 binds run48774990002 attempt1 to ca1085ca73bee6eaa4a513ce5e32dd0de5abb1a8/tree5cc7af06d07748b26a665e2715d551eff11edccd. Run conclusion failure. LIST and APPLICATION reporter phases accepted, privacy CLEAR. Emitted scope native retries0/1 passed (250788/239112ms,error0); all3 context roles were framing-unavailable on both emitted scope retries. The closed projection discarded exact quality reasons/measurements; no missing anchor or failed framing branch may be reconstructed or selected. Raw ZIP/native/PNG retained0, image inventory empty, one logical GET consumed/closed and no reread/retry authority.

Retry-case emitted retries0/1 failed (4646/4076ms,error1 each), both in phone-draft after4Tab/1ShiftTab. Observed status/description/close/primary focus-visible ink/pane/viewport/interior-hit flags true; primaryInk/primaryWhite true, primary footerClear=false. Input unchanged and recorded originalLive/focusRestored/scrollRestored/handlesDisposed true on those partial phases. Later desktop/retry phases, disabled skip and original save/Retry continuation were not observed; do not infer them failed or passed. Exact failed row edge/clipping cause and historical causes remain UNKNOWN. Existing failed retries cannot be reclassified by the new method.

Wrapper/carrier exit1; dbClosed true; keyDeleted false in receipt with keyOutcome unverified, failureCount2. External browser/stack Stops success are separate from physical destruction/shutdown/Auth erasure, all unverified/UNKNOWN. No fullUI/keyboard/visual/release credit. Partial recorded restoration facts do not close physical/key/Auth uncertainty.

Successor quality whitelist is only existing fixed reasons(unique<=4),<=8 unique exact anchor aliases with exact finite-bounded rect/boolean-or-null observations, exact mapped semantic/witness/context booleans,<=4 unique allowlisted source-view scroll owners with unchanged observed before/capture/restored values, and existing truthful fixed1000/1600/null viewport-restoration rules. Source-valid null/false/empty pre-capture observations remain unchanged; privacy/nonclear/refused inputs receive zeroUI/PNG. Metadata parse/identity/schema failure remains refusal, never fabricated quality. No new raw text/label/selector/class/identity hash/error fields. Unknown/missing/duplicate/malformed/mismatched values and cross-case/retry/run/head/tree/spec/build/artifact swaps must refuse through unchanged full reader and C1 pair; no old rejected input may pass this wrapper.

Unchanged limits: archive download64MiB and aggregate uncompressed64MiB; memberJSON16KiB/memberPNG8MiB; control/final projection65536B; root handoff4096B; diagnostics4096B; foreground480s; max42 archive files,4 emitted attempts and6 scope frame pairs. Prove literal maximum enriched six-frame shape plus existing two keyboard/native/diagnostics/build fields fits65536 before implementation, then enforce same cap before output and retention. Overflow refuses with no projection/second-handoff/PNG; never truncate, omit facts or enlarge caps. If the literal maximum cannot fit, narrow the frozen field whitelist or report that exact boundary. Prefetch source/dependency/code/profile drift still0 namespace/intent/fetch; known/derived build affinity and two physical handoffs unchanged. No HTTP definitions execute in private synthetic qualification.

Planned Given/When/Then checks: Given exact owned Close/primary at a non-clipping row edge, when border box fits row and expanded real clips/viewport/pane and all existing focus/style/key/hit guards pass, then only the corrected footer predicate may pass; every listed ownership/clip/body/alert/phase/restoration negative still refuses. Given already validated full-reader metadata, when the exact frozen quality wrapper copies its allowed fields, then source values/outcome/completion/credit remain identical; any schema/source/cap/caller mismatch refuses before retention. Given the prospective successor, when exact candidate/runtime evidence is eventually admitted, then all actual phases, frame quality and cleanup results remain separate from this private plan and historical ca108 observations.

Exact forthcoming immutable bindings intentionally remain pending, represented as null in the private handback: footer source Git/raw/LF/helper/method/contract/source-review; quality projection kind/schema/contract/wrapper/reader; caller/bridge/profile/code-capsule/carrier/workflow source-location bindings and their review. Do not invent or freeze them in this draft. Root may request a narrow pin/line-affinity refresh after upstream High freezes. No source/runtime execution, completion/done, visual acceptance or waiver follows from this planning state.

## Suggested Review Order
Current tested-source readback is b105c750b5e4bf4971c4a8c7c9f711b40841ac2b only. See "Actual bounded conditional-scroll runtime — 2026-12-11" below for the latest qualified closed results and remaining FAIL/zero-credit limits. Earlier e752 runtime results and prospective/source-pending paragraphs are preserved as chronology, not current successor approval. The existing conditional-scroll review anchors remain source-bound; no notes descendant inherits the tested-head claim.

### Current conditional-scroll evidence and remaining boundaries

Both original cases and four keyboard phases passed, while required context frames remain unavailable. Read the five-anchor constraint before the enclosing driver's evidence-completeness exit and the stock wrapper's conservative teardown latch; neither a passed native case nor an external Stop proves complete framing or physical/Auth/key absence.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:269` — `contextFrameDecision`: five whole anchors; semantic region stays diagnostic.
- `scripts/diagnostics/e15-booking-style-and-frames.mjs:477` — `nativeFirstPassComplete`: evidence completion remains separate from passed native rows.
- `scripts/ci/with-calendar-feed-runtime.mjs:732` — Nonzero child latches conservative browser teardown uncertainty.

Current prospective owned-footer/closed-quality successor: historical source8689 stops below remain reference evidence only; new exact source/helper/consumer/caller pins and final line stops are null/PENDING until separate High freezes. Root will refresh only those pins after upstream freeze; do not run the old trail as if it covered changed source. Historical private pair GO and actual ca108 partial facts are not successor approval.

Authors: retained Low BookingEditor/spec author and separately assigned High scheduling producer. Refreshed against Book ad7b45205a795dae7dda616ebd9621c0113606a1 and exact PRIVATE proposed scheduling868921ababc0f529b5a71c23193264e9a57e0890, not current canonical404779. Private actual whole-pair GO43dcc4d8 qualifies only source868921ab plus framing consumer7671 and unchanged keyboarddf42 binding; actual runtime/caller-carrier/visual gates remain pending. Following stops use the immutable proposed source; revalidate after canonical copy before running the normal trail checker.

### Local paint without behavior drift

Three exact paint groups preserve sizing/disabled/handlers. Actual compiled emitted rules are qualified independently; rendered keyboard/geometry remains unproved.

- `src/components/resources/BookingEditor.tsx:19` — `fieldClass`: Field inset1px ink.
- `src/components/resources/BookingEditor.tsx:20` — `buttonClass`: buttons outline2px/offset2.
- `src/components/resources/BookingEditor.tsx:318` — `booking-retry`: shared primary ink/white.

### Add complete context without replacing originals

Inspect RAM identity proof, real semantic diagnostics and five visible anchors, then viewport-first/all-scroll restoration and zero-credit failure precedence. No whole-grid or label-visible assertion is added.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:438` — `attachWeekContext`: bounded1600 producer.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:610` — `viewportRestoration.restored`: original viewport restoration.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:1335` — `attachWeekContext`: additive call before original scroll.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:1338` — `attachVisual`: unchanged original week capture.

### Real key observations and exact evidence limits

Review draft Field expectations versus Retry inherited-disabled bypass/header transit, then finally settlement and strict private consumer. Synthetic helper cases prove local method only; actual candidate/browser and acceptance remain separate.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:655` — `observeBookingKeyboard`: phase-specific bounded keys.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:830` — `finalizeBookingKeyboard`: one closed attachment.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:2673` — `phone-draft`: original PNG before probe.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:2732` — `finalizeBookingKeyboard`: retain primary native exception.

### Selected owned-footer predicate and closed quality preservation — pending source

Inspect exact live action-row ownership and border-box-only row containment while retaining expanded real clipping/focus/keyboard guards. Then inspect unchanged full framing validation before whitelisted quality copying, exact literal/cap proof and all validators; do not attribute an old failure edge/reason or grant new credit. New final source-line stops await immutable High postimages; these are current8689 classification stops only.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:685` — `const sample`: existing sampling and guard path.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:765` — `const primary`: current row-resolution seam.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:735` — `footerClear`: current contained-footer predicate.

### Source-stage exact review stops — Capture GO pending

These refreshed stops refer only to immutable proposed testdb6958, not canonical8689 or an executed successor. Review the exact control ownership and row-border-box branch while preserving expanded actual clips and body clearance; preserve old review/history above. Actual Capture GO A is11a98d84ee69cca473573b7b5ff2f8018350b84e0f508a9013052dc43edeb6fe; metadata B and later gates remain pending. No new method or product edit is selected by this metadata alignment.

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:685` — `const sample`: changed callback under selected scope.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:702` — `const { dialog`: exact resolved owners.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:735` — `footerClear`: owned control border-box condition.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:736` — `footerClear`: preserved body clearance.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:765` — `const primary`: unique primary/Close/row ownership resolution.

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

## Source-stage dependency alignment — actual Capture A GO recorded

This private child preserves the prior six-member draft freeze8e374fd8 and all original review/history/frozen intent/baseline4bc/statusin-progress/current nonpass. The only task sequencing correction removes the mistaken requirement for a future Runtime whole-pair before source materialization. Explicit Root-selected order is A actual Capture source/helper/wrapper GO → B source-stage spec metadata GO → exact two-M source checkpoint → C actual D/W and whole producer/reader/caller pair GO → direct two-A carrier checkpoint → D candidate/caller/external admission. Actual full pair remains required before carrier materialization/publication/runtime. No approved method/product/payload change follows from this correction.

Minimal acyclic source-stage inputs are immutable Capture source/helper/inverse/catalogue, exact literal contracts2964/426b, method packet4d27 and method-only reviewc797, wrapper closuref42a, Root adoption752d and actual-source review A11a98d84ee69cca473573b7b5ff2f8018350b84e0f508a9013052dc43edeb6fe. Source/helper review judges those exact bytes against existing canonical intent8b79 and selected9f method, never against a future spec-postimage hash. Spec metadata review B consumes A, not vice versa. The later D/W parent binding consumes the actual source checkpoint. Therefore final Runtime/caller/carrier/candidate/run hashes stay explicitly null/PENDING and do not prevent sealing the SOURCE-STAGE spec after A.

Capture author reports38 actual callback controls,36 fullV4-first wrapper controls,5 source-constructed fixture families, source diagnostics0/ESLint errors0/warnings0, exact imported callback catalogue and all-original-outside-helper inverse. Its local six-pair/two-result measurements14917B and static component bound25066B remain limited author qualification; full caller+keyboard+pre-retention composition and final cap/pair remain pending RuntimeHigh. No controls rerun by this spec author, independent actual Capture A source GO now recorded below, with no new browser/native/keyboard/framing or acceptance result. Historical ca108 failure/partial phone-draft facts, exact failed-edge/cause UNKNOWN, read closed/raw0 and cleanup/key/physical/Auth uncertainty remain unchanged.

Runtime phase1-checkpoint-01 is IMMUTABLE INTERIM ONLY: its handback records24 pure Node quality controls,24 pure Python quality controls, four Python and three keyboard default-unbound refusals, Node syntax exits0, unchanged C1f7/B8/schema-engine/HTTP definitions, D/W snapshots0, liveAuthority null. It is not the final D/W/caller/capsule/profile/whole-pair/candidate package, and none of its provisional pointers is promoted to final affinity here.

Actual Capture implementation/source GO A is recorded below. This immutable SOURCE-STAGE spec is ready for independent metadata B; ordinary exact holder/materializer binding and finite activation still precede canonical copy. Final Runtime/carrier/caller/candidate evidence remains pending after the source checkpoint and is not required to seal this source-stage spec. No BMAD wrapper/context/YAML/render rerun, canonical source/Git/provider/runtime/GET or completion/waiver is authorized by this private draft.

## Actual Capture A GO and source-stage metadata handoff

Exact independent High source review11a98d84ee69cca473573b7b5ff2f8018350b84e0f508a9013052dc43edeb6fe,7197B, freeze1904f68c34ad3b51faf65e545a3fabe1f93c30189d93a3c23ba034cca915085e qualifies only immutable Capture testdb6958aaebecaa2ad5c1f21cdf7d39264892daf2/helper80f4e2ea/wrapper1dc525f9 and closuref42a, exact method adoption752d and literal2964/4d27/c797 operands. Findings0. It is not matching Runtime/spec/whole-pair/candidate/external approval and is not a recursive replacement for METHOD_REVIEWc797. No emitted schemaVersion2 keys change.

Reviewer independently matched46 members and exact helper-only inverse, live native control ownership/row-border-box method with real expanded clipping, body clearance and original traversal/restoration/native boundaries; fullV4-first wrapper/parser/schema engine and imported808:5/2460:5 catalogue were independently checked. Retained38 callback/36 wrapper controls and source-only diagnostics/lint0 remain local author proof. Review added3 inert actual-callback controls: nonclip row-edge passes; separate real X/Y clipping ancestors refuse with footerClear stilltrue and paneContainedfalse. These are source/inert controls with0 real browser/key/test-body actions; do not aggregate into runtime/native coverage. Full root/caller/keyboard/binary/pre-retention/max-cap composition remains pending RuntimeHigh.

This source-stage spec consumes A and is ready for metadata B. Selected order remains A→B→two-M source checkpoint→C actual D/W and full producer/reader/caller pair→direct two-A carrier checkpoint→D candidate/caller/external admission. Actual pair is required before carrier materialization/publication/runtime. Later candidate/ref/tree/build/run/artifact/read/retention authority, final Runtime/caller/profile/capsule/carrier hashes and live startup/fixture/cleanup/slot remain null/PENDING and do not create a hash cycle or prevent source-stage sealing. Runtime phase1 is interim only. Existing ca108/run48774990002 failure/partial observations, unavailable context frames, raw0/readclosed and key/physical/Auth uncertainty stay unchanged. No completed/done/waiver/fullUI/visual/release claim is made.

## Selected future C1 parent-literal binding exception — source-stage seal

Coordinator-selected Root adoption1ca2f828d4a7e1e0c896307276e516ebe5ffe07af9db3ea659494e7898029c24 preserves historical schemaf7ada2c3f9a28732894ce496e5bb168d03e0cefeeef62059316e50d04c93ce8c and historical actual immediate parenta41264e0bff646a161e2ee989578e7e2ef9b661a. Neither is silently redefined. Future M is the actual two-M test/spec source checkpoint and remains null until Root observes that real commit. sourceParent continues to mean ACTUAL IMMEDIATE PARENT, never a separate protected/base/source-lineage semantic.

Only after actual M is observed may Runtime High prepare a distinct immutable literal successor: definitions.cases.properties.sourceParent.const=M and definitions.lifecycle.properties.sourceParent.const=M, plus the required transitive schema hashes and actual source-parent binding operands. C1/diagnostics grammar, fields, keywords, shape, validation controlflow, guards/caps/privacy/native/cleanup/promotion and transport/auth/method/custody remain unchanged. Historical f7 and b8 bytes remain immutable. Coordinator additionally affirmed the required transitive diagnostics-literal successor: historical b8.completeEnvelopeSchema binds the actual old absolute schema file, so a NEW immutable diagnostics literal must bind the actual NEW schema absolute path, SHA256 and independently verified byte length after actual M (23013 only if verified unchanged). Do not combine active old b8 bytes with a different current completeEnvelopeSchema or reinterpret its path/hash/length as historical metadata. Required transitive schema/contract/code/profile hashes and source-parent operands follow those actual successor bytes; exact future values remain null/PENDING, not guessed. Prior byte-identity statements remain true only for their historical/interim evidence; prospective verification includes the selected two-const schema successor and this necessary pointer-only literal successor. No schema successor or M value is invented in this source-stage spec.

Qualification must prove exact literal reversal to historical f7, exact actual M/source graph and direct-parent carrier affinity, and old/wrong/mixed-parent refusals in BOTH validators, followed by focused exact successor source/whole-pair GO. Root verifies the actual source checkpoint when created and the actual carrier direct-parent graph before external admission; no a412-as-M substitution, guessed parent or future acceptance. Canonical and runtime authority are not granted here.

A Capture GO11a98 and source-stage spec metadata B precede the actual two-M source checkpoint; after that, C covers actual D/W and full producer/reader/caller pair including this conditional successor, then the direct two-A carrier checkpoint and D candidate/caller/external admission. Actual pair remains required before carrier materialization/publication/runtime. M, final schema successor bytes/hashes, Runtime/caller/carrier/candidate/run/evidence authority remain null/PENDING and do not prevent source-stage sealing. All frozen human intent/normative literal contracts/baseline/history/current nonpass remain unchanged.

The existing unmodified review-order checker result is retained against the exact parent draftd645: nativeexit1,19refs/13 source-ahead errors because it read current canonical8689 instead of proposeddb6958. All19 proposed-source/Book anchors are resolved in the private metadata proof. This child does not claim that checker ran on its new hash, and no overlay/copy was manufactured. Full canonical review-order checking is required after exact source/spec copy and before the source checkpoint. No source/runtime/Git/provider/check rerun is performed by this child.

## Actual bounded owned-footer runtime — 2026-12-11

IN: observed results below bind only tested head e752b34a713c9623fe96e292d3247ed412f66157/tree84f91a3af6aee3abd342150830b57f6a71f06764, workflow448432148/run48805087675/attempt1/job150053150590. Status remains in-progress. Completed intake dfcf6b5eae70d877794f4454ff36d2b26bcac25e9e79f59444248e38a29fef3e and actual-intake-freeze3835a677c49eac27ab012fa388a9b6339ef0933ecfb361cd676334936692c945 retain the exact closed facts; this notes author ran no tests or reader. Independent High closed-facts GO06ca149fc46092e7b0689d5c6aa50942b1d9c6722f1c3b3f6a4e8e137b25035d (freeze1220578318b24fd9ac3ebeb1bb7becfe33f4037a5d62ba62bbef4d75bf48006d) qualifies these safe closed facts only, with all21 actual safe pins independently verified. Root qualified handbackf924b0c93e7c106bfccfc8f27dd3ac534e143c851a6c0e109eb50666a3a81bba/freeze7f08b46c572eda2a77f666c4b5aba6a6057a8b0f488612602fbd782632601e2c preserves the same limits; neither is full UI or release acceptance.

Both original E006 scope and COMP003 retry tests passed first attempt, application child exit0; both originalComplete observations are true. All four keyboard phases (phone/desktop draft and phone/desktop Retry) passed: 12 Tab calls, 12 Shift+Tab calls, 12 computed-focus samples and six disabled-control forward/reverse bypass observations across the Retry phases. These are source-bound real Playwright key calls; trusted DOM key-event property remains NOT_OBSERVED_IN_PAYLOAD. This does not confer full UI or release acceptance.

Schema, Resurser and Min kalender additive desktop context frames all remain framing-unavailable with outside-viewport, obstructed and coexistence-unavailable reasons. Each reports all four context booleans true and every selected owner plus original viewport restoration true. This preserves useful context/restoration observations without complete-context, whole-grid, general occlusion, visual or acceptance credit. Original captures and all prior failed runs remain immutable; no PNG is retained by this intake.

The enclosing result remains FAIL: wrapper/carrier exit1, driver COMPLETE/FAIL, closed projection incomplete and qualifiedUI false. Native application success is distinct from wrapper CHILD_NONZERO and BROWSER_TEARDOWN_UNVERIFIED. DB is reported closed; keyOutcome is unverified. External Stop steps15/16 and upload17 succeeded, while physical destruction/shutdown and Auth absence/revocation remain UNKNOWN/unverified. Runtime, visual-acceptance and release-acceptance credit are all0. Generated build digest is producer-reported only; generated output bytes were not independently observed.

Artifact16534439896 has one consumed, closed logical GET with no refetch authority. Foreground session53900 completed native0 with two physical handoffs, no live handles, raw archive/native disk retention0 and PNG retention0. The earlier UTC_REQUIRED pre-startup/profile refusal is retained separately from the corrected UTC-Z intake. No further read, run, launch, publication, acceptance or release is inferred.

Tested-source Preview pointer only: https://vercel.com/enhancior/kopplas/B44h6WfmUBNpxjqWxXRq7883rALa (status receipt1226c68f02c2bf1d1a108cfa20b89d11fc55c14edd48c02dcc48ecf91fc151c5). It is not UI proof. DEFERRED: complete context framing, independent visual/human acceptance, physical/AT/daylight/workload evidence, combined final-base, merge and release gates. SEAM: any later source copy, notes checkpoint/publication, runtime or evidence operation needs its own exact applicable allocation; this private notes postimage activates none.


## Selected conditional normal-scroll private successor — implementation, no runtime credit

Owner-directed private implementation consumes method-review fdffaa263914e1e9ad1a6c266ac5d7d49b7e7953b1cce15d63252dfe251179da and exact boundary36846b0d7984caad912f69957da680699cb03eaffeebb2d9cdca4a72b6fe72f2, plus Coordinator-selected refinementB. This private source has no canonical/Git/provider effect, future candidate/sourceM/carrier/read/run/acceptance binding. Actual fit stays UNOBSERVED; unavailable is legitimate. Published notes0537 and all actual tested e752/native/keyboard/cleanup facts above remain historical and unchanged.

The sole changed test method is attachWeekContext normal framing, with pure bounded constraint helpers. Actual measured legal Y offsets on the same3retained owners and X only on the same per-view port determine ONE simultaneous deterministic candidate; current portX is preserved when already valid. No blind scrollIntoView preparation or retries. Unsupported owner/range/style/nonaffine geometry or empty whole-box/clip intersection is unavailable, using existing reasons/output shape. All5actual anchor handles, original viewport/allclip/five painted-interior/4context/privacy checks and literal original viewport-first/reverse-owner/recheck restoration survive. Extra target handles are disposed after that restoration; any disposal error remains operational-failed. No product/layout/CSS/fixture/selected-booking/stage or cleanup/exit/key change.

Mandatory961802807fcabd4d9dc095d847887105cb2916c76326b5531ad06fc7978e99a3 chronology applies: Schemaweek precedes Schema-month drilldown, Resourceweek follows it but precedes capacity, Min follows capacity, with original view/date/period/filter assertions reapplied. The selected role is the real09:00–10:00 four-assignee article; no duration-height or ancestor-box substitution. Existing semantic region remains diagnostic, not a sixth full-fit anchor.

Independent actual source/unchanged-shape producer-reader review and later exact source/catalogue/parent/schema/literal/carrier/caller/startup affinity are required. No future approval or source checkpoint is fabricated. Current fullV4-first validator/quality426,C1privacy/native/transport/cleanup/caps remain unchanged. No browser/app/DB/project workload or acquisition ran in this scope.

### Conditional-scroll review anchors (private successor)

- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:298` — Bounded4-prefix difference constraints.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:323` — Same-owner joint XY candidate and currentX preservation.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:333` — Actual RAM-only owner/range/clip model and one apply.
- `tests/e2e/scheduling-views.atdd.e2e.spec.ts:438` — Unchanged final guards/restoration and truthful unavailable.

## Actual bounded conditional-scroll runtime — 2026-12-11

IN: these observed results bind only tested head b105c750b5e4bf4971c4a8c7c9f711b40841ac2b/tree eb172964f5e6f837e7cdf3bb5e38c20434306b4c, workflow 448432148/run 48861929395/attempt 1/job 150254866689. Status remains in-progress and aggregate FAIL/incomplete. Independent closed-facts GO 9c5e99741f7bf7c21c33c9876e718488e8d0f7904540a110c23a55dd120abbb8/freeze 86cc2ab6ee44a12c48e8595c76ae70212e2b3281b9eb794d2d6af23fcd6dd839 qualifies the bounded actual facts only. Independent boundary GO 0901413bb2c9748e260e36bbdae0f364d75850ed785e14ca9230cfad8521a8c5/freeze 747916b7b3ce204d89280f7dae1d5239161b966598b30bcc6d4ec601da31347c qualifies the source distinction below, not a new method or acceptance. Earlier e752 results and all failed historical runs remain immutable; this section supersedes only their latest-result/prospective-status wording for this exact tested source.

Both original E006 scope and COMP003 retry cases passed first attempt with zero native errors and Playwright application child exit 0; both originalComplete observations are true. All four phone/desktop draft/Retry keyboard phases passed: 12 computed-focus samples, six disabled-control observations with verified forward/reverse bypass in Retry, 12 Tab and 12 Shift+Tab calls (24 keys). Input and all recorded focus/scroll/handle restorations passed. These are source-bound Playwright key calls and computed paint/focus observations; trusted DOM key-event property remains NOT_OBSERVED_IN_PAYLOAD. They do not prove exhaustive visual, human, physical or release acceptance.

All three additive Schema, Resurser and Min kalender context frames remain framing-unavailable, with outside-viewport, obstructed and coexistence-unavailable reasons. All four context booleans and every selected-owner/original-viewport restoration are true. Only header, selected tab, week toolbar, scheduling heading and real booking article are required whole-frame anchors; the enormous semantic-region rectangles are extra diagnostic context, not a sixth fit requirement. No context PNG or other image was retained; completeContextEvidence, qualifiedUI and fullCompletion remain false. Actual legal owner ranges, client clips and solver/model/application disposition are not established by the retained unchanged offsets. No font/layout cause, guaranteed fit, new owner, threshold/style change or next probe is approved.

The source-compatible enclosing chain remains incomplete evidence -> owned driver exit 1 -> stock wrapper nonzero-child teardown-uncertainty latch and key-delete skip. Wrapper/carrier exit 1, CHILD_NONZERO plus BROWSER_TEARDOWN_UNVERIFIED, two fixed failures, keyDeleted false/keyOutcome unverified and dbClosed true remain factual. A later settled owned group and external Stop steps 15/16 success do not clear that conservative latch or establish actual nested browser/server teardown failure. Actual cleanup cause, physical shutdown/destruction, Auth absence/revocation and captured key absence remain UNKNOWN/unverified; no key deletion credit or overall PASS is inferred. Exit/latch/cleanup changes are outside this notes scope.

Artifact 16563737168 has one consumed CLOSED logical GET. The approved foreground intake completed native exit 0 with two physical handoffs, no retry/substitute, no live handles, raw ZIP/native/log disk retention 0 and PNG retention 0. No new read/capture/run authority remains. Privacy was CLEAR under the unchanged bounded observer/protocol contract; generated build digest remains producer-reported, not independently observed generated bytes. Runtime, visual-acceptance and release-acceptance credit are all 0.

Human pointers for that tested source only: [exact run](https://github.com/rthunborg/Kopplas/actions/runs/48861929395), [application-source M to tested carrier comparison](https://github.com/rthunborg/Kopplas/compare/a9f6a6a1f6d5112da33d6dd1a4d5eae279bf6541...b105c750b5e4bf4971c4a8c7c9f711b40841ac2b), and [tested-source Vercel Preview deployment record](https://vercel.com/enhancior/kopplas/3Q1d81DVWv1oH7GbKtVn8j8CGgR3). Publication readback dc234abd2d9702c2b61e64117ec53a832070ad56f457a3696a0f0cf6a42b4cd7 and terminal readback 3a52444f1d85d3374eaa5fed565c6a15744cbc5696bbc654700535640172d56c bind those pointers. The comparison contains the two carrier additions above source M; the Preview pointer is not UI proof and does not attest a future notes descendant.

DEFERRED: complete context framing and exhaustive visual/human acceptance; physical/assistive-technology/daylight/workload/performance checks; combined final-base, required CI/independent review, merge and formal release gates. Every existing hold remains. SEAM: these private notes activate no source copy, publication, service, runtime, cleanup or evidence operation. A later exact one-path notes allocation, named actor acknowledgement and Root activation remain separate from this private preparation and independent notes review.
