# Model-family version routing maintenance — 2026-12-01

Owner-authorized maintenance from protected-main target `origin/main`, full base
`36c166e7e4a69477d4e1a3990d5d4c881fcd7c94`. Isolated checkout:
`C:/DEV/Kopplas-model-routing`, branch `codex/model-family-version-routing`.
No product code, dependencies, migrations, runtime activation or delivery claims change.

## Admission and scope

The owner explicitly assigned this session preparation, implementation, focused
verification, independent review and draft publication of model-version routing.
The existing Coordinator remains responsible for Epic 15/35, integration and
retained-environment activation. The primary checkout and retained workers were
not edited, reset or restarted. The shared claim SQLite store was opened read-only.

Existing maintenance/admission coordination was contacted in the active
`Coordinator` chat (`01a19bf5-183b-7ae1-ab86-8bd5804dcb6f`); the older Root route
was archived and rejected delivery, so it was not unarchived. No Coordinator
acknowledgment is claimed. The owner authorization in this maintenance request is
the scope authority; the requests and final handoff use the existing chat route.

Inventory found no reserved Auto-BMAD/.codex/custom-routing paths. The retained
35.2 path-level AGENTS.md exclusion was inspected at its cited actual output
`22ad29f3c1ca176c3cb81fc404e791a4d7a32ff6`: that change only adds the Manual visual
acceptance section, and its checkout has no pending AGENTS.md edit. This task's
owner-authorized allocation is limited to the separate **Agent Model and Effort**
section. The manual-acceptance section and every retained claim/reservation remain
unchanged. This is a narrow maintenance allocation, not release or adoption of 35.2.
The Coordinator must reconcile this recorded allocation before integrating it.

Owned changes: the AGENTS model section; routing policy; repository .codex model
seeds/named roles; live Auto-BMAD model seeds; both maintained Auto-BMAD copies'
model resolver, preflight catalog reader, effort/route validation, CLI planning,
generated independent-review launch, parallel assignment/evidence routing,
delegation instructions, defaults and focused tests; generated BMAD routing
customizations; this maintenance evidence. No broad aggregate progress writes.

## Verified behavior

- Select numeric newest released/listed/API-supported model inside the assigned
  family, excluding hidden IDs and unnumbered/preview aliases. Missing catalog
  or family fails closed; no bundled or cross-family fallback.
- Native subagents use their executing host's catalog snapshot. CLI discovery
  and launch pin the same absolute executable and project context. This matters
  here: the PowerShell npm shim exposes an older catalog than the desktop binary.
- The actual Python executor catalog confirmed Sol `gpt-6.2-sol`, Astra
  `gpt-6.2-astra`, Terra `gpt-6.1-terra`, Luna `gpt-6-luna` independently.
  These are observations, not promised future versions. Sol roles stay Sol.
- New route capsules verify the selected newest ID. Launch plans bind to the
  recorded story, phase, model and effort via `--route-state`; the exact model
  reaches `-m`. Generated independent reviews persist a sibling route capsule
  before launching the same ID with read-only sandbox and a 1200-second bound.
- Same-task effort downgrades remain forbidden across model versions. Sensitive
  domains and the security layer still require High; ordinary work remains Low,
  non-sensitive retry may use Medium, and current effort is retained.
- Exact retained capsules resume without ledger mutation or forced version
  upgrades. A retained launch requires its recorded version still be available.
  Historical evidence remains readable. Fresh claim responses expose the
  assigned family and a clearly historical seed; retained/status/recovery responses
  preserve their original packet, including the compatibility model field; evidence accepts qualified Sol
  versions without accepting another family. No live claim is rewritten.
- Independent context-free review and actual resolved-model nesting/capability
  preflight remain required. Both maintained Auto-BMAD copies match byte-for-byte.

## Verification

- Required routing entry: `python -X utf8 .agents/skills/auto-bmad/scripts/tests/test_routing_migration.py -q` — **41 passed, zero skipped**. Includes 15 new focused model-policy tests.
- CLI contracts: `test_parallel_cli.py -q` — **13 passed, zero skipped**.
- Windows PID contracts: `test_cli_delegate_windows_pid.py -q` — **10 passed, zero skipped**.
- Both maintained script trees compile; `git diff --check` passes.
- Parallel helper suite: `test_parallel_run.py -q` — **70 passed, zero skipped** (700.777 seconds on Windows).
- Live model/effort resolution selects Sol 6.2 Low for ordinary build and Sol 6.2 High for permission scope; actual nested-delegation preflight reports V2/ok for Sol 6.2.
- Independent review: `/root/routing_review`, native `gpt-6.2-sol`, Low, context-free,
  read-only. Ordinary routing maintenance determines effort; sensitive product
  boundaries are unchanged. Author fixed family override, retained resume,
  importlib compatibility, stale generated launch, assignment seed ambiguity,
  story/effort binding and catalog/executable consistency findings. Targeted follow-up
  approved both remaining catalog-warning/exact-executor fixes; no unresolved
  findings. The reviewer independently reran all 38 routing tests and diff checks.

Auxiliary built-in self-tests are not claimed passed: state_update's historical
`review_unverified` assertion, preflight's synthetic Claude depth assertion and
build_auto_custom's legacy shell/newline assertions fail on this Windows host.
The unmodified origin/main archive reproduces their failures. They are separate
from the passing required routing entry and focused contracts; no runtime guard
or required PR check was weakened to hide them.

Product/browser/database verification is inapplicable to this routing-only change.
Release readiness is not asserted. Required PR checks and provider outcomes remain
separate evidence; automatic Preview, if produced, is not runtime activation.

## Suggested Review Order

1. `docs/process/agent-model-routing.md` — assigned families, future dispatch vs retained work, effort rules and native/CLI catalog distinction.
2. `.agents/skills/auto-bmad/scripts/model_policy.py` — numeric resolution, actual executable and recorded independent-review launch.
3. `state_update.py`, `effort_policy.py`, `cli_delegate.py` in the same scripts directory — role/family validation, effort floor, exact capsule and launch binding.
4. `preflight.py`, `parallel_run.py` — reused catalog capability checks and historical evidence/assignment compatibility.
5. `scripts/tests/test_model_policy.py` and `test_routing_migration.py` — regression cases and the existing required CI entry.
6. Matching .claude copy, .codex/default/live configurations and `_bmad/custom/bmad-build-auto.toml` — coherent seeds, portable generated command and preserved review capabilities.
7. `AGENTS.md` model section and the admission limits above — narrow owner-authorized scope; Coordinator integration/activation remains outstanding.

## Integration handoff

Draft publication and required CI are authorized; merge and activation remain with
the applicable Coordinator process. Integrate the reviewed candidate through that
route, reconcile the narrow AGENTS model-section allocation with retained custody,
and activate only future dispatches after qualifying each retained executor's
actual catalog. Do not restart active agents or rewrite historical records.

## CI compatibility follow-up

Initial PR head `1c5e71724620d2576b892116ed2fb71d72c970ca` produced a successful
Vercel Preview. General `verify` failed at dependency audit, reporting critical
`cross-spawn` advisory `GHSA-ghv9-86vm-4v8m` (1 critical, 0 high, 11 moderate).
The dependency graph and audit policy are unchanged by this PR. No exception,
waiver, dependency repair or rerun is introduced here. Coordinator owns its
separate prerequisite; this remains a blocking check, not a passed gate.

The runtime-admission job exposed an actual test-coupling regression: the old
cold-recovery fixture enumerated today's workflow and asserted the historical
100-file before/after hashes. Adding current routing files invalidated that old
fixture's source. The focused fix changes only its test inputs to an immutable
LF-normalized snapshot from the original base `36c166e7`; original 100-file,
BEFORE_PIN, AFTER_PIN, actual native recovery and generation assertions remain.
The archived workflow is test data and never installed or used for dispatch.

Fixture: `tests/fixtures/coordinator-cold-workflow-v1.tar.gz`, SHA-256
`c303d5d0216e98d96c9a770a9fef4c0ea348e638698fc74deae641408c43d550`.
Every member is an exact LF-normalized `git show 36c166e7:<path>` blob from the
original helper's WORKFLOW_PATHS enumeration. There are exactly 100 members.
Independent targeted Sol 6.2 Low review verified the archive digest, all member
paths/contents and preserved recovery assertions and approved this correction.
This adds the one existing test fixture source and immutable input archive to the
owner-authorized focused compatibility-test allocation; read-only inventory
found no retained reservation on that exact test path. No recovery production
code, approved pins, claim store or workflow CI gates changed.

Focused cold-protocol runtime test result and final PR checks are reported in the
PR handoff. No claim is made that the unrelated dependency audit is green.

The first focused native cold test progressed past the source/pin checks and then
caught an assignment-packet shape regression. The safe correction restores the
exact historical default packet in both schemas, including `model: gpt-6.1-sol`;
only genuinely fresh claim returns add family/seed/policy metadata. No retained
packet is reinterpreted or rewritten. This critical compatibility reconciliation
was explicitly escalated to implementation delegate `/root/retained_packet_fix`,
`gpt-6.2-sol` High, then separate independent High reviewer
`/root/retained_packet_review`. New full-shape tests compare canonical historical
packets exactly and preserve sensitive-effort evidence validation. Both maintained
routing entries pass **41 tests, zero skips**; the earlier 38-test Low review
remains applicable to unchanged routing scope.

Scoped independent High approval: historical packet defaults and fresh-only claim
metadata have no unresolved findings. Reviewer independently passed all 15
model-policy tests and five real disposable Git/SQLite tests covering concurrent
claims, stale heartbeat/capacity, amendment byte/history conservation, old
generation rejection and qualified-main story-PR claim. Both mirrors match.
The final full cold generation-two runtime case was still running when this
follow-up commit was prepared; its result is reported in the PR handoff rather
than being falsely credited here.

## Finalization-fixture qualification follow-up

On head `06948a4e6b548fd286d9f1e17b9d146eaa14bb78`, both Windows runtime
admission groups and the 77-test Ubuntu admission job passed. The Ubuntu and
Windows contracts jobs then failed in the same 21-test finalization suite: its
separate temporary maintenance checkout copied `parallel_run.py` but omitted
its newly required sibling `model_policy.py`. Actual isolated processes raised
FileNotFoundError, including both competing finalization requests failing rather
than one winning. These were PR-specific failures, not pending checks or shared
dependency failures.

Both maintained finalization fixtures now copy the current sibling before
creating the synthetic reviewed-tooling commit. The real executable, dependency
and evidence therefore share the committed tooling identity. No finalization,
concurrency, identity, raw-evidence, rollback or one-winner assertion changes.
The immutable 100-file cold archive and original pins are unchanged (archive
SHA-256 remains `c303d5d0216e98d96c9a770a9fef4c0ea348e638698fc74deae641408c43d550`).

Independent targeted review `/root/routing_review`, native Sol 6.2 Low, approved
the fixture-only packaging correction; no production validator changed. The
41-test routing entry passes and both fixture copies are byte-identical. Full
native Windows finalization execution is in progress when this correction is
published; its final executed count and required exact-head CI/Preview outcomes
are recorded in the PR handoff rather than pre-credited here.

The shared dependency blocker is separate: the retained audit identifies
`eslint -> cross-spawn 7.0.6`, Critical `GHSA-ghv9-86vm-4v8m`; the lockfile is
identical here and on current main. Owner-provided upstream correction is 7.1.0,
permitted by ESLint's ^7.0.6 range. The existing Coordinator route was asked to
reuse an existing dependency-maintenance assignment or allocate the smallest
compatible targeted lockfile correction with audit/lint/compatibility evidence.
No current dependency PR was found; historical audit-policy branches were not
resumed or treated as a fresh assignment. No ownership acknowledgment is inferred,
no dependency file is changed here, and the audit gate remains intact. Coordinator
owns dependency assignment/integration and routing activation.

The packaging correction's full local run passed 20 of 21 tests and exposed one
additional loader-origin error in the existing identity-negative test. That test
intentionally changes the module's `__file__` to a forbidden live location. The
new sibling loader followed the changed value before the separate-maintenance
validator could issue its required refusal. The assertion was preserved.

The narrow safe correction binds `model_policy.py` to the actual loaded engine's
checkout at module initialization and lazily loads that exact dependency. It also
avoids ambient model-policy substitution. Executable-path identity checks,
recovery_tool_sha256, validation order, packet defaults and every finalization
assertion remain unchanged. No historical archive or pin changes.

This critical identity reconciliation was explicitly routed before execution to
`/root/retained_packet_fix`, native Sol 6.2 High, and independently reviewed by
`/root/retained_packet_review`, native Sol 6.2 High. The author passed the existing
identity/Low-review negative test and all 41 routing tests in each mirror. The
reviewer verified each bound sibling still accepts historical/current Sol and
refuses Astra after `__file__` reassignment with an injected failing ambient
policy; no ambient policy was called. Both mirrors match and diff checks pass.
Full 21-test finalization qualification and exact-head CI/Preview are reported in
the PR handoff after this reviewed correction; no in-progress result is credited.
