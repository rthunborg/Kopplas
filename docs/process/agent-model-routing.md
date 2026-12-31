# Project agent model routing

Read [MVP policy](mvp.md) at launch and resume. It controls verification, team scope and shared edits.

The 2026-12-14 owner decision applies to all Codex sessions, including existing
assignments, planning, coordination, named roles, generic and nested agents,
and independent external review. Ordinary
BMAD development **and review** start at Low, including planning, implementation,
follow-up review and independent review. The owner starts Auto-BMAD at Low and
has already authorized autonomous effort selection and escalation. Never ask
permission just to select or increase effort. This supersedes older model,
same-effort inheritance and automatic High-for-all-review instructions.

| Effort | Work |
| --- | --- |
| Low | Ordinary development, planning, review, mechanical edits, documentation and triage |
| Medium | A non-sensitive Low attempt needs additional reasoning |
| High | Tenant isolation, tenancy/provisioning, RBAC, permissions, authentication/authorization, security/RLS, secrets/public-token boundaries, money/tax, transactional integrity and critical conflict resolution |

Classify the **actual task or diff**. Changing or reviewing tenant boundaries,
RLS policies, permission checks or privileged entry points requires High.
Routine work using existing validated tenant/permission helpers does not become
High merely because this is a multi-tenant app or its context contains security
boilerplate. If investigation discovers a sensitive boundary, escalate before
implementing, judging or fixing that part. Mixed tasks use High for the sensitive
scope; do not drop required coverage or weaken a validator to keep work at Low.

## Fast for project launches

Request Fast when available for the current model. Keep the assigned effort,
approval policy and isolation unchanged. Never restart an active turn for speed.

- Select Fast on Desktop creation or before the next turn on resume. Check
  the returned setting. Native children inherit the parent speed where supported.
- Trusted checkouts request Fast in project configuration. For direct CLI
  resumes check the executing catalog for priority before explicitly passing
  `-c service_tier=fast`. Review this project default when switching models.
- Phase, layer and independent CLI review use the same catalog as model
  selection. Without a matching priority offer they omit the explicit override.
  A project default may still apply. Neither a request nor a catalog entry
  proves delivered speed.
- Hosted PR feedback uses separate trusted settings. Local defaults do not
  establish its service tier.

## Select the current model on every operation

Read the top-level `model` in the protected workflow's `.codex/config.toml` once
for the next turn, worker operation, retry or review. Never resolve from a PR,
a copied story instruction, profile, saved assignment or past receipt. Keep the
story's authorship, scope, risk and approval requirements.

1. Check the actual executor's catalog for the exact visible, API-supported ID.
   For native and Desktop dispatch supply its fresh `--model-catalog <json>` to
   `preflight.py`, `effort_policy.py` and `state_update.py route-select` (`models` with `slug`, `visibility: list`, `supported_in_api: true`).
   Include the actual `multi_agent_version` for build, follow-up review and
   final convergence. A nested parent requires V2 at depth 1. V1 or absent
   version metadata requires depth 2 for nested delegation. CLI and inline
   parents run as root. Disabled and leaf-only models cannot own fan-out.
   CLI checks use `codex debug models` without `--bundled`. Stop on missing
   access or capability, even for an identical retry. Retain the nesting check
   for every parent that delegates. Never substitute another model.
2. Select the ID and effort explicitly where supported, including subsequent
   Desktop turns. Use the resolved ID only for execution. Let running inference
   and CLI jobs finish or stop normally. Never start a duplicate actor.
3. For a future change edit only that top-level setting, then run
   `python scripts/maintenance/sync_codex_model.py` and
   `python scripts/maintenance/sync_codex_model.py --check` from the workflow
   root. Review the generated static client settings with the change. A clean
   check only proves consistency. Verify executor access separately.

Keep completed work and receipts intact. Ignore prior model fields on read.
Do not migrate an assignment or repeat verification because the ID changed.
Integration and activation remain Coordinator-owned.

## Automatic dispatch from a Low session

The project defaults primary and generic subagents to Low and registers named roles.
Money and security roles remain High; ordinary PR, scope and test-gap reviews
start at Low. A leaf-only reviewer reports newly discovered sensitive scope as
facts to its parent; the parent routes that scope at High without a permission
question. Oracle exploration retains its Medium role setting.

The running primary agent's inference effort cannot be changed by editing a
file. A Low orchestrator **spawns a generic, context-free High delegate** for
sensitive work, explicitly setting the current project model,
`reasoning_effort="high"`, `fork_turns="none"`. It waits synchronously and uses
the result. Carry the task, ownership, approved scope, evidence paths and this
policy into the prompt. A delegate already dispatched at the chosen effort does
its task there; it does not recursively delegate solely to change effort.

Every nested implementation/review handoff selects its own appropriate effort;
never cap a sensitive child at the Low parent's effort. If a Low worker discovers
sensitive work after dispatch, it hands off that scope at High and reports the
selected effort and reason in its existing result. Already authorized effort
changes do not introduce a human checkpoint. All other authorization, sandbox,
resource, merge and quality requirements continue to apply.

Editing a file cannot reconfigure a running inference or force an open Desktop
client to reload. Verify settings on the next action. For an explicit CLI launch
use `-c model_reasoning_effort="high"` or the subagent's effort argument.

## Auto-BMAD routing

The live settings are `_bmad-output/auto-bmad/config.yaml`; the two installed
Auto-BMAD copies carry matching defaults. `default`, `light`, `standard` and
`diverse_review` use Low. `critical` uses High. The security layer is inherently sensitive and stays High. Final settling
is Low unless its actual scope involves sensitive domains or critical conflict;
its phase name alone does not force High. Ordinary follow-up/independent review and epic test work use Low unless
their actual scope requires High. Historical profile/layer identifiers remain
for compatibility. They select effort independently of the project model.

Before each dispatch, assess risk from the approved task/context and any current
scope facts. The orchestrator's no-code-reading rule remains: its planning/build
or review delegates inspect actual files and escalate when discovery requires
it. `effort_policy.py` resolves the assessed domains deterministically; it does
not infer risk from keyword scans or launch agents:

```powershell
python .agents/skills/auto-bmad/scripts/effort_policy.py --phase followup_review
python .agents/skills/auto-bmad/scripts/effort_policy.py --phase build --risk-domain rbac --risk-domain tenant-isolation
```

The first returns Low; the second returns High. Supported sensitive domains:
`tenant-isolation`, `tenancy`, `provisioning`, `rbac`, `permissions`,
`authentication`, `authorization`, `security`, `rls`, `secrets`, `public-tokens`,
`money-tax`, `transactional-integrity`, `critical-conflict`. Unknown domains fail
closed. `--retry` selects Medium for unresolved non-sensitive work;
`--current-effort` retains an in-flight effort floor on resume. For a Codex CLI
route, pass the actual `--host`, `--tier` and `--route cli:codex`.

Record the assessed phase, role, profile, effort, host, tier, route, risk
domains and escalation reason with `state_update.py route-select` before launch.
Keep the same-task effort floor. Direct Low-to-High escalation is authorized
and requires a reason. Independent ordinary tasks may start Low.

Intervening reviews retain the unfinished task’s effort and risk. Only the
corresponding `phase-done` checkpoint closes that task.

For CLI phases and `--layer-argv` pass `--route-state <state>` and the matching
`--story-key <story>` to `cli_delegate.py`. An explicit
`--codex-effort` must match recorded effort. Resolve independent review at
execution with the protected workflow root and candidate as working directory.

```powershell
python "<WORKFLOW_ROOT>/.agents/skills/auto-bmad/scripts/model_policy.py" --review-diff "<DIFF_FILE>" --root . --effort low
```

Use High for sensitive diffs. Preserve reviewer isolation, the read-only sandbox
and duplicate review protection. Keep the review result with the exact candidate.

The developer persona, Build, Build Auto and Code Review customization files
load this policy. Delegate prompts carry it through all nesting. Re-run
`/auto-bmad reprovision` after profile/template changes. BMAD reinstall can
replace installed tooling; reconcile it with this owner policy before running.

## Planning and parallel claims

Use Low for ordinary planning, coordination, readiness and task decomposition.
Use Medium for eligible retries and High for sensitive decisions. Record implementation and independent review separately.
Claims reserve capacity. They grant no dispatch authority. For either schema,
use the [current controller](parallel-auto-bmad-contract.md) outside the
candidate tree on every operation. Preserve owner, generation, checkpoint,
plan, source and exact candidate evidence across resume and amendment.
