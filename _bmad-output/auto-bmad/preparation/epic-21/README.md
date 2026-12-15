# Epic 21 · Rentals preparation and admission

**Owner approved early sequencing for FR110 on 13 December 2026.** The product loop is stopped before E1. The authoritative sprint has no Rentals keys. Neither a draft story nor the rehearsal below allocates a writer.

## Review order

1. [Owner decision](owner-decision.md), [wave checkpoint](readiness.md) and [Swedish terminology](oracle.md). The scope is 21.1–21.5. The historical import slot 21.6 stays void.
2. [Five stories and dependency order](stories/README.md), [architecture and E26 handoff](contract.md) and [synthetic qualification](qualification/README.md). These are preparation artifacts. Story implementation authors still own final review order and delivery evidence.
3. [Claims, legacy reservations and Coordinator handoff](ownership.md). E15 retains sprint rights. Check the unrelated E12 change and E24 proposal before any registration. Preserve the active blocked claims and existing assignments.
4. [Backlog registration rehearsal](registration.json) and [unapplied patch](registration.patch). The evidence pins the baseline sprint blob and proposed planning blob. The patch changes only the E21 comment and adds five backlog keys. Never apply it to a changed sprint without reconciliation.
5. [Sequential publication procedure](../../../../.agents/skills/auto-bmad/references/sequential-pr-strategy.md). Run fresh E0 after registration and custody resolution. Inspect the approved visible scope and dependencies and pin the helper result once at E1. Expect five isolated main-target story PRs in order. Never use this preparation branch as a product base.

## Coordinator checks

Base for preparation is `9bd8c277c23fc133c6e0060269fca8adc127c469`. Codex native subagents use `gpt-6.3-astra`. Adjacent route files are preparation receipts only. They are outside the sprint and epic state directories. The owner authorized unattended progression through eligible steps. Preserve the default follow-up review, TEA, evidence, CI and merge gates. No parallel story workers, new lease or takeover.

The official sprint picker succeeds on both the canonical and isolated copies. The epic reader reports `epic 21 has no stories in sprint-status` on the canonical file. On a private copy with the proposed patch, the same reader and individual lookups must resolve the five ordered titles at backlog and reject 21.6. Run from the repository root with Python 3.11+.

~~~powershell
$prep = '_bmad-output/auto-bmad/preparation/epic-21'
$reader = '.agents/skills/auto-bmad/scripts/story_plan.py'
git apply --check "$prep/registration.patch"
python $reader --epic 21 --sprint-status _bmad-output/implementation-artifacts/sprint-status.yaml --planning-dir _bmad-output/planning-artifacts
python -I -B "$prep/inspect_ownership.py"
node --experimental-strip-types --test "$prep/qualification/check.mjs"
~~~

The last two checks require the shared local registry and repository Node version respectively. No live database, product browser or release evidence is produced. E20's retrospective was accepted with open items. Retain the bounded test-maintenance backlog and E15-specific Documents adoption follow-up. Neither is an E21 grant.

## Resume condition

The incumbent Coordinator must serialize the shared registration, reconcile the specific conflicting paths and domains, and verify an exclusive writer at the current revision. Recheck all dependencies, approved sources, current main and runtime isolation before admitting 21.1. Resume with `/auto-bmad epic --epic 21`. A blocked worker or stale heartbeat never releases custody. Required frontend checks include current production-build desktop and 360×640 evidence and owner acceptance of new screens. Track broader device and manual validation, accessibility and performance evidence separately through release validation. No product merge, deployment or release is approved by this packet.
