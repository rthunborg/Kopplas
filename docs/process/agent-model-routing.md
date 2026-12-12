# Project agent model routing

The 2026-12-12 owner decision requires exactly gpt-6.3-astra for every
new Codex assignment, including planning, coordination, named roles,
generic and nested agents, and independent external review. Ordinary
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

Verify exactly gpt-6.3-astra on the executing host. Stop if it is absent,
hidden, unsupported or unavailable. Never substitute a newer or older version,
another family or an inherited session model. On 2026-12-12 Desktop offered
this ID, while the refreshed CLI account catalog did not. CLI dispatch and
external review must stop until that executor offers the exact ID.

Use the actual Desktop catalog for native dispatch. For CLI execution,
model_policy.py --family astra uses codex debug models without --bundled.
The selector requires the exact listed, API-supported ID. The effort helper
and route-select verify this selection for new capsules. For native subagents supply the fresh actual host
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
`gpt-6.3-astra` and effort to Low. Named roles are explicitly registered there.
Money and security roles remain High; ordinary PR, scope and test-gap reviews
start at Low. A leaf-only reviewer reports newly discovered sensitive scope as
facts to its parent; the parent routes that scope at High without a permission
question. Oracle exploration retains its Medium role setting.

The running primary agent's inference effort cannot be changed by editing a
file. A Low orchestrator **spawns a generic, context-free High delegate** for
sensitive work, explicitly setting `model="gpt-6.3-astra"`,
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
for compatibility, but implementation, review and test execution routes require gpt-6.3-astra.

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
diffs. Verify gpt-6.3-astra at execution, record its route and keep the read-only sandbox.

The developer persona, Build, Build Auto and Code Review customization files
load this policy. Delegate prompts carry it through all nesting. Re-run
`/auto-bmad reprovision` after profile/template changes. BMAD reinstall can
replace installed tooling; reconcile it with this owner policy before running.

## Planning and parallel claims

Use Low for ordinary planning, coordination, readiness and task decomposition.
Use Medium after a non-sensitive Low attempt needs more reasoning and High for
sensitive decisions. Preserve the existing nine-key route capsule and record
the actual implementation and independent review assignments separately.

Fresh claims reserve capacity before the executor catalog check. They return
model_family astra, model_seed gpt-6.3-astra and model_selection_policy exact.
A claim does not authorize dispatch. Verify the exact model and persist the
route before launch. The claim transaction records an immutable claim_models row by run and
story. Status, heartbeat, block, submission and amendment keep the same exact
policy, including after a generation change. A mismatched worker identity or
model stops the operation. Historical claims without that marker retain their
original packet shape, model field and receipt validation. New claims require
the exact model for every submitted route and independent review. Active runs keep their pinned helper
through completion, including submission. Do not upgrade a running loop.
