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
  Historical evidence remains readable. Parallel assignment responses expose the
  assigned family and a clearly historical seed; evidence accepts qualified Sol
  versions without accepting another family. No live claim is rewritten.
- Independent context-free review and actual resolved-model nesting/capability
  preflight remain required. Both maintained Auto-BMAD copies match byte-for-byte.

## Verification

- Required routing entry: `python -X utf8 .agents/skills/auto-bmad/scripts/tests/test_routing_migration.py -q` — **38 passed, zero skipped**. Includes 12 new focused model-policy tests.
- CLI contracts: `test_parallel_cli.py -q` — **13 passed, zero skipped**.
- Windows PID contracts: `test_cli_delegate_windows_pid.py -q` — **10 passed, zero skipped**.
- Both maintained script trees compile; `git diff --check` passes.
- Parallel helper suite: running at time of this record; final result recorded below.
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
