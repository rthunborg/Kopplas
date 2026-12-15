---
id: SPEC-job-terminal-status-prerequisite
companions:
  - "Kopplas-Story-17.1-Contract(1).md"
  - "../../../docs/process/review-order.md"
sources: []
---

> Private prerequisite-only draft. The adopted approved contract is preserved in full; only its E17-1-ADMISSION permanent-status prerequisite is assigned by this kernel. This is neither a runnable story package nor Material completion.

# Permanent terminal job status — prerequisite to Story 17.1

## Why

The approved Material contract requires verified cross-writer terminal enforcement before its usage writer can be admitted. Existing authorized job updates lack the permanent-status protection at the reviewed source. Establish that prerequisite independently so later Material work cannot rely on its own lock or status check as proof of permanence.

## Capabilities

- **CAP-1**
  - **intent:** A job that reaches `done` or `cancelled` remains terminal.
  - **success:** Ordinary database status writes cannot leave either terminal state or interchange them. Historical status-only terminal jobs are protected without inventing completion facts.
- **CAP-2**
  - **intent:** Authorized ordinary job operations retain their existing contract.
  - **success:** Allowed open-state transitions, same-status updates and unrelated permitted edits preserve existing authorization, protected facts, lock ordering, event/audit atomicity and rollback. Authority and state are rechecked after waiting where required; no revoked legacy execution route is restored.
- **CAP-3**
  - **intent:** My Day can prove terminal absence and membership filtering independently.
  - **success:** The source-matched fixture proves terminal `f.job` absent, distinct open `f.otherJob` present, and that open job absent after membership archival, without reopening the terminal fixture. Existing linkage, marker/read/capture, pending and cleanup invariants remain unchanged.

## Constraints

- The approved source companion SHA256 is `4a02312afe83f014d36c29e1173837c1922b1acdd0f389f2bf4c41ea0a7fca01`. The public-safe companion SHA256 is `8bcd745ecae3e331b986143a5a325633b3d1d259f8770e60c652f033dd9e4ad9`; it differs only by replacing two operational Desktop session IDs on line 97 with role names. The exact approved source remains in the private project record. Preserve its full Material contract and original history; this distinct prerequisite does not complete or admit that writer.
- Bound the implementation to enabled ordinary database status writes. Preserve current authorization/RLS, grants, operation identities, parent locking, protected projections and audit rollback. Administrative DDL/trigger disabling and the broader terminal edit matrix are outside this guarantee.
- Use the separately reviewed forward status-guard migration and preserving update-job/My Day test scope only after then-current source, exact path and migration-prefix holders qualify. Private SQL and E05 derivatives are preparation, not applied source, operative consent or runtime proof.
- Required evidence must exercise terminal exit/interchange refusals, legitimate allowed cases, effective writer/privilege coverage, audit/transaction rollback and the preserving My Day fixture. Report executed/skipped counts; skipped or unavailable required coverage is not success.
- Current retained context is main `572a876985e1befa4c6b29e216ad7ca99d6a69f5`, tree `b02507ff38bbeb5456f51e70829cb8a2105b1caf`; requalify the actual implementation base and postimages. Preserve held E15/35.2 scopes, histories and all other claims.
- Follow Sol High sensitive implementation and distinct High review. The eventual implementation author supplies the genuine review trail under the adopted project convention; this draft invents no code locations or execution evidence.
- Keep the separate identity `spec-job-terminal-status-prerequisite-1`. Normal recorded checkpoints, source adoption and ready story planning precede native assignment; this headless draft sets none.

## Non-goals

- Material usage/request implementation, schema surfaces, UI, notifications, writer admission or full Story 17.1 completion.
- General reopening, broader terminal edit/financial/child-policy changes, fabricated historical records, production cutover or ownership/capacity bypass.

## Success signal

The integrated guard rejects terminal exits across effective ordinary writers while allowed operations and audit rollback remain correct, with real source-matched required DB and preserving My Day evidence. Only then can the Material usage-writer admission dependency be considered fulfilled; no such runtime result is claimed here.

## Open Questions

- Record the actual Story Breakdown checkpoint choices and invoke note through the eligible normal route before creating the runnable index and ready story.
- Bind the then-current qualified source, exact postimages, holder/prefix dispositions and actual worker/capacity route before implementation. These remain factual admission conditions, not new product requirements.
