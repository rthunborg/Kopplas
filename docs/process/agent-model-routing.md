# Project agent model routing

Owner decisions: 2026-10-06, 2026-10-07 and 2026-12-01. Codex primary agents, named roles,
generic/nested subagents and external reviewers default to `gpt-6.2-sol`.
Non-sensitive planners, coordinators, readiness assessors and task-decomposition
agents may instead use `gpt-6.2-astra` with `low` effort (UI: Astra Low).
This is an allowed alternative, not a change to the project default. Ordinary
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

## Version selection for future assignments

Select the newest released model actually available to the executing account and
environment **within the role's assigned family**. Resolve Sol, Astra, Terra and
Luna independently wherever genuinely assigned; matching family versions must
never be assumed. No new owner decision is needed for routine same-family
version selection. Historical profile names never authorize Terra/Luna for a
role now assigned to Sol. Existing role responsibilities and effort floors stay.

The literal IDs below and in `.codex`/profile files are qualified configuration
seeds, not version locks. This desktop advertises Sol `gpt-6.2-sol` and Astra
`gpt-6.2-astra`; Terra and Luna must be resolved separately. The actual executor's
catalog wins: do not infer CLI availability from desktop availability.

For CLI execution use the refreshed account catalog (`codex debug models`, never
`--bundled`) via `model_policy.py --family sol`. The shared resolver admits only
listed, API-supported, numbered release IDs, compares numeric versions, and
fails closed if the catalog or assigned family is unavailable. Desktop native
subagents use that host's actual offered model catalog and record the selected
exact slug through the same family-validating route capsule. Do not query a CLI
catalog as evidence for another execution host.

`effort_policy.py` resolves its Sol seed before returning the existing nine-key
capsule. `route-select` validates role/family/effort and verifies newest available
selection for new capsules. For native subagents supply the fresh actual host
catalog as `--model-catalog <json>` to both `effort_policy.py` and `route-select`
(the JSON has a `models` list of released `slug`, `visibility: list`, and
`supported_in_api: true` entries). Omit it only for actual CLI execution. Use the returned exact `model` and `effort`
for launch; `cli_delegate.py --codex-model <model> --codex-effort <effort>` checks
and uses that same ID in `-m`. After persistence pass `--route-state <state>`
as well: it binds the launch to the recorded story/phase/model/effort and permits
a still-available retained version without silently upgrading an in-flight task. Generated external reviews resolve at execution,
persist a sibling `<DIFF_FILE>.route.yaml` capsule and launch the recorded ID.
All in-tool fan-out parents still pass the existing capability/nesting preflight
with their **resolved** model IDs. Independent reviewers remain context-free.

Retained active assignments are not restarted. Exact resume capsules and
completed route ledgers are preserved, including historical family IDs; no
completed verification is repeated to update a version. New tasks resolve anew.
An in-flight version change retains its effort floor and records a reason;
changing the version never permits an effort downgrade or family substitution.
Integration and activation in retained environments remain Coordinator-owned.

## Automatic dispatch from a Low session

`.codex/config.toml` sets the primary and generic-subagent model to
`gpt-6.2-sol` and effort to Low. Named roles are explicitly registered there.
Money and security roles remain High; ordinary PR, scope and test-gap reviews
start at Low. A leaf-only reviewer reports newly discovered sensitive scope as
facts to its parent; the parent routes that scope at High without a permission
question. Oracle exploration retains its Medium role setting.

The running primary agent's inference effort cannot be changed by editing a
file. A Low orchestrator **spawns a generic, context-free High delegate** for
sensitive work, explicitly setting `model="gpt-6.2-sol"`,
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

Project config provides defaults; explicit session selections can override them.
Start a fresh chat after changing roles. Existing chats/spawned agents are not
retroactively reconfigured. Codex ignores named `profiles` in project-local
config; for an explicit CLI launch use `-c model_reasoning_effort="high"` or the
subagent's explicit effort argument instead of a project-local `--profile`.

## Auto-BMAD routing

The live settings are `_bmad-output/auto-bmad/config.yaml`; the two installed
Auto-BMAD copies carry matching defaults. `default`, `light`, `standard` and
`diverse_review` use Low. `critical` uses High. The security layer is inherently sensitive and stays High. Final settling
is Low unless its actual scope involves sensitive domains or critical conflict;
its phase name alone does not force High. Ordinary follow-up/independent review and epic test work use Low unless
their actual scope requires High. Historical profile/layer identifiers remain
for compatibility, but implementation, review and test execution routes continue to use Sol.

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

Persist the returned nine-key capsule with `state_update.py route-select` before
launch. Low-to-High escalation is immediate and owner-authorized; record its
reason, with no intervening Medium run or permission prompt. Do not lower effort
within the same in-flight task; later independent ordinary tasks can start Low.
Keep completed historical state and ledgers intact.

For CLI-routed phases, pass the resolved effort to `cli_delegate.py
--codex-effort high` (or low/medium) so the command's setting matches the persisted
capsule. The external independent review defaults to Low; its generated
instruction authorizes replacing only the effort value with High for sensitive
diffs. Resolve the current Sol version at execution, record its route and keep the read-only sandbox.

The developer persona, Build, Build Auto and Code Review customization files
load this policy. Delegate prompts carry it through all nesting. Re-run
`/auto-bmad reprovision` after profile/template changes. BMAD reinstall can
replace installed tooling; reconcile it with this owner policy before running.

## Optional Astra planning and coordination

Select Astra Low when starting a fresh planning/coordinator chat, or
explicitly dispatch a generic planning subagent with model `gpt-6.2-astra` and
reasoning_effort `low`. Do not use a named implementation/review role for this.
Astra may inspect readiness evidence, decompose work, schedule assignments and
coordinate results. It must explicitly dispatch implementation, review, test
execution and integration repairs to Sol under the existing effort policy.
Sensitive planning judgments also go to Sol High without asking permission.

For recorded planning handoffs, route-select accepts Astra Low only for phases
`planning`, `coordination`, `readiness` and `task_decomposition`. Supply the
explicit nine-key route capsule; effort_policy.py continues to select Sol for
its existing execution phases. Worker submission evidence still records Sol
implementation/review routes; it does not substitute a coordinator model for
the model that actually performed the work. The parallel coordinator itself
has no model lock in its shared claim store.

If an Astra planning task needs more reasoning, delegate to Sol Medium for
non-sensitive work or Sol High for sensitive work and record the reason.
Light is the UI label; configuration and API arguments remain `low`.
Existing sessions are not reconfigured by this policy update.

Fresh claim responses add `model_family: sol`, a historical `model_seed` and `model_selection_policy`; resolve at dispatch rather than launching a seed. Retained/status/recovery assignment responses preserve their exact original packet shape, including the compatibility `model` field. That field is historical data, never authority to bypass newest-version resolution for a future dispatch. No claim or ledger is rewritten.
