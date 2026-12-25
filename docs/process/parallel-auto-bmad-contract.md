# Parallel Auto-BMAD helper contract

Read [MVP policy](mvp.md) at launch and resume. It controls verification, team scope and shared edits.

Protocol: schema_version 1 remains operative for sprint/epic-PR. The restricted
schema-2 stories/story-PR contract is below; synthetic qualification is complete; operational/adoption gates remain. The helper is
`.agents/skills/auto-bmad/scripts/parallel_run.py` (mirrored under `.claude`).
Use absolute paths. For both schemas, run each operation from a clean, separate
registered controller checkout of the same repository. Fetch main and qualify
the controller against `refs/remotes/origin/main`. Use current protected files
even for existing assignments. Never execute a worker's copy.

```powershell
python -I -B "<controller>/.agents/skills/auto-bmad/scripts/parallel_run.py" --repo "<integration>" status --run "<run>" --owner "<owner>"
```

At rollout let active operations finish normally. Check for competing checkout or runtime writers, then run status through the qualified controller. Its
first successful transaction installs the shared store guards. A virtual column
prevents an older integration helper from reading a run and merging Git changes
before a SQL write. Triggers also reject writes from unregistered connections.
These checks apply to the shared local automation store only. Existing plans,
ownership, generations and checkpoints stay intact.

Refresh the protected checkout before each subsequent operation. Stop if current
main cannot be established or the checkout no longer matches it. Never edit
SQLite, copy historical tooling or refresh the stored plan to resume work.
Keep previous model and workflow fields as historical metadata only. Omit
them from new work records. Apply [current routing](agent-model-routing.md)
to every launch, including independent reviews. Successful calls emit one JSON
object with `ok: true`; a nonzero exit/refusal is not permission to continue.
The helper coordinates and validates; it does not launch LLM sessions or test services.

## Inputs and commands

Global argument: `--repo <registered-worktree>`, before the subcommand.
Run identity and ownership are explicit; do not substitute a different owner to
recover a session. Run and evidence JSON are data, not executable commands.

| Command | Arguments beyond --repo | Purpose |
| --- | --- | --- |
| version | none | Inspect the target checkout’s workflow digest for diagnostics only. |
| plan | --plan FILE | Read-only dependency/admission report. |
| init | --plan FILE --owner ID | Transactionally establish a run/coordinator. |
| status | --run ID --owner ID | Read current assignments, admission and journal. |
| claim | --run ID --owner ID --story ID --worker ID --branch REF --worktree PATH | Reserve one clean isolated worker checkout; returns assignment. |
| heartbeat | --run ID --owner ID --story ID --worker ID --generation N | Revalidate worker identity and update liveness. |
| block | heartbeat arguments plus --reason TEXT | Retain ownership and record a blocker. |
| submit | heartbeat arguments plus --evidence FILE | Validate committed worker result and independent evidence. |
| integrate | --run ID --owner ID --story ID --expected-head SHA | Serialize/journal a ready result's merge. |
| repair | integrate arguments plus --evidence FILE | Validate an authorized scoped repair and its fresh evidence. |
| verify | --run ID --owner ID --story ID --evidence FILE | Validate combined evidence before marking integrated. |
| finalize | --run ID --owner ID --evidence FILE | Close a fully integrated run with final gate evidence. |
| amend-blocked | --run ID --owner ID --story ID --worker ID --generation N --request FILE | Separately invoked coordinator recovery at a verified stopped-writer checkpoint. |

Read each command's `--help` before use. A saved assignment includes the coordinator
and repository needed for worker commands. Keep assignment/evidence JSON outside
tracked worker files unless a specific artifact path is owned by the assignment.
The store itself lives in Git's shared directory, not a branch or portable checkout.

## Plan fields

All required fields are explicit. Unknown fields are rejected. Use exact Git
commit IDs and SHA256 of LF-normalized committed spec bytes.
The helper normalizes CRLF to LF so Windows checkout conversion cannot change identity.

| Field | Meaning |
| --- | --- |
| schema_version / story_source | 1 / sprint. |
| run_id / epic / coordinator | Nonempty string identities; each epic has one active coordinator. |
| integration_branch / integration_worktree | Dedicated codex/ branch and registered absolute checkout. |
| base_sha | Exact approved base commit. |
| max_workers | Integer from 1 to 20. The repository-wide cap of 20 also applies. |
| stories | The complete set of required assignments for this run. |
| integrated_prerequisites | External prerequisites with exact commit, passing gates and provided contracts. |
| legacy_reservations | Ongoing work outside this protocol, including active maintenance sessions. |
| shared_paths | Additional integration repair scope. Workers can propose overlapping edits within their declared diff. |
| final_required_checks | Explicit names for all required epic/release-candidate gates. |

Declare one canonical module:<key> per story in conflict_domains. Known legacy aliases are resolved by team_module. One run per module, maximum six concurrent teams. Use an identical resource ID for actual shared facilities.

Each story records:
- id, approved (true only from approved intent), spec_path, spec_revision;
- prerequisites (story IDs), write_paths (exact relative POSIX paths or trailing-slash directory prefixes);
- conflict_domains, contracts, requires_contracts (objects with story and contract);
- risk_domains from the project effort policy, required_checks (nonempty check names).

Use precise relative candidate paths without globs. Across checkouts a shared filename does not imply a shared writer.
Literal square brackets in filenames, including Next.js `[customerId]` route
segments, are accepted as exact characters. They never act as glob character
classes; `*` and `?` remain forbidden. Ownership uses literal equality or a
declared trailing-slash directory prefix.
Declare a common semantic domain for migrations touching the same schema contract,
shared registries, permissions, package/lockfile changes and shared test datasets.
Any ownership under supabase/migrations/ requires the schema:migrations domain;
version 1 serializes migration writers and starts the next from the integrated base.

Each integrated prerequisite has id, commit, checks_passed and contracts.
Each legacy reservation has epic, stories, reason, registered worktree,
write_paths and conflict_domains. An empty stories list does not mean empty
scope. Preserve worktrees, actual resources and candidate records. Files can overlap.

Legacy anchors are also scanned across registered worktrees. Parallel-owned
artifacts use parallel_run_id, but a marker alone must not create authority.
Do not change a legacy marker to evade the existing owner's reservation.

## Worker evidence

Required top-level fields:
schema_version, run_id, story_id, worker, generation, base_sha, result_sha,
spec_revision, changed_paths, checks, review, routes.

changed_paths must exactly match Git's sorted changed-path set. Include actual
story artifacts in ownership before dispatch. Aggregate sprint/epic/deferred state,
workflow configuration and other stories' bookkeeping remain coordinator-owned.

Each check records name, argv (array of strings, never executed by this helper),
result (passed), executed (positive integer), skipped (zero), commit (exact SHA);
environment is optional data. A skipped required test is not coverage. Report
actual test counts, and record SUPABASE_TEST_REQUIRED=1 for mandatory DB/RLS suites.
Check names containing a delimited rls, integration, database or db token require
that exact environment evidence; use descriptive names rather than hiding the suite type.
For a single non-test command, executed counts the completed check.

Review records approved, reviewer, commit, effort, unresolved. It must
be independent of the author, target the exact result and carry no unresolved
consequential findings. Routes record phase, effort, risk_domains and
reason, including the build route. Sensitive scope requires High for the build
and review; ordinary work uses the established Low default.

## Combined and final evidence

Fields: schema_version, run_id, integration_sha, checks, review, unresolved.
Bind every check/review to that exact integration commit. Final evidence includes
all required story checks and the plan's explicit final_required_checks.
Populate it after the real gates run; never manufacture evidence to unlock a claim.

For repairs, inspect command help and the journal's expected HEAD. A repair must
remain within the assignment's paths plus explicitly declared coordinator shared_paths, retain the merged result in
history, and carry fresh independent review/check evidence. Scope expansion
requires deliberate replanning; it is not a recovery shortcut.

## Supported recovery boundary

Heartbeat age is informational, not an automatic lease expiry. Version 1 does not
automatically transfer ownership, clean up branches, delete worktrees or reset Git.
Reopen the same coordinator identity/worktree after interruption and reconcile its
journal against Git ancestry. A prepared operation with an already-created valid
merge can recover without reapplying the work.

If Git reports a conflict, stop normal integration. Have an authorized author
resolve only the assigned scope and obtain fresh review/combined verification.
Never use a broad "take theirs" resolution for shared metadata. If safe recovery
cannot be proven, retain the journal/worktree and report the exact blocker.

## Additive blocked-claim recovery

`amend-blocked` is a deliberate, separately reviewed maintenance operation. Run the
reviewed recovery executable from a separate tooling checkout with `--repo` naming
the existing coordinator checkout. Do not install or cherry-pick that executable
into the active coordinator or worker. Preserve the approved
run base/spec pins. The next generation's
claim submission base is deliberately reanchored to its validated checkpoint,
as described below. This is not permission to
change product scope or ignore failed checks.

The operation requires the exact coordinator and worker identities, a blocked
claim, clean registered checkouts, exact current integration/worker checkpoint
HEADs, preserved worker base ancestry, qualified controller, no journal for
this claim, and no prepared integration anywhere in the repository. Already merged
or verified claims cannot be amended. All checkpoint changes must already fit the
old claim; files requiring admission remain untouched until recovery succeeds.

The request is a strict version-1 JSON object with these fields:

| Field | Required value/evidence |
| --- | --- |
| schema_version / request_id | Integer 1 / unique nonempty token, at most 128 ASCII identifier characters. |
| run_id / story_id / owner / worker / expected_generation | Exact existing identities; generation must also be passed explicitly on the CLI. |
| expected_plan_hash | SHA256 of canonical current plan JSON: sorted keys, compact separators, Python JSON ASCII escaping. |
| expected_integration_sha / checkpoint_sha | Exact clean coordinator HEAD and immutable worker checkpoint HEAD. |
| add_write_paths | Nonempty list of additional exact relative POSIX filenames. No prefixes, globs, already owned files or case-fold duplicates. |
| add_conflict_domains | Explicit additional semantic domains; may be empty. Existing domains cannot be repeated or removed. |
| reason / scope_approval_ref | Concrete frozen-scope necessity and reference to its independently assessed authorization. References are data. |
| recovery_tool_sha256 | SHA256 of LF-normalized bytes of the independently reviewed recovery executable. |
| quiescence | Object described below. |

`quiescence` requires `coordinator` equal to the owner, `attested: true`,
`complete_writer_inventory: true`, and an absolute `evidence_path` with
`evidence_sha256` of its **raw bytes**. The referenced strict JSON has:
`schema_version: 1`, `run_id`, `story_id`, `worker`, integer `generation`, `branch`,
`worktree`, `checkpoint_sha`, and nonempty `writers`. Each writer has unique
`identity`, nonempty `role`, `state: "stopped"`, and nonempty `evidence_ref` to the
actual terminal chat/delegate status. Include the assigned worker with
`identity == worker` and `role: "worker"`, and every write-capable delegate.

The coordinator must inspect those source statuses and verify the complete writer
inventory before attesting. An arbitrary "quiesced" sentence or stale heartbeat
does not qualify. The helper binds structured evidence to its artifact digest and
checkpoint, rechecks Git facts and evidence immediately before mutation, but cannot
authenticate external status references or prove that an omitted agent stopped.
Do not resume writers while recovery is running. Git and agent state cannot join
SQLite's transaction; a false attestation defeats that operational boundary.

The helper admits only additive paths/domains. It preserves approval, spec hash,
base, checks, risks, prerequisites, contracts and shared paths. Existing aggregate,
workflow, symlink/submodule and migration numbering checks remain. Other branches may edit the same path. Preserve legacy checkouts and enforce actual resource separation.

One `BEGIN IMMEDIATE` transaction performs plan-hash and claim-generation
compare-and-swap, increments generation exactly once, sets the next claim's
`base_sha` to the validated `checkpoint_sha`, clears stale submission evidence/result
from the current claim and returns it to `claimed`. Validation of the complete
previous-claim-base-to-checkpoint diff happens against the old ownership first.
The original
plan artifact is never rewritten. `runs.plan` becomes the explicitly revised
effective projection; complete before/after plan and claim snapshots, the request,
stopped-writer receipt and response are appended to `claim_amendments`. Database
triggers reject updates/deletes of that audit. Original review/checkpoint evidence,
block reason and prior result remain in the before snapshot; Git/history and
integration journals are untouched. This is supported audited readmission, not a
direct SQLite administrative workaround.

The run's approved base/spec pins and the prior claim base remain immutable in
their original artifact/snapshots. The response includes `previous_base_sha` as
provenance. Reanchoring the new generation is necessary: pinned v1 enforces result
ancestry from the claim base, so it now rejects a clean divergent result that
descends from the earlier base but discards the reviewed checkpoint. New worker
evidence uses checkpoint-to-final `changed_paths`; checks and independent review
still target the entire exact final commit. Integration validates the complete
merged scope, and its history includes all checkpoint work. Retain original-base
review provenance and assess only the new delta/unresolved serious findings within
the existing review cap. A result equal to the new checkpoint without committed
fixes remains refused by v1.

Save the full response as a new assignment artifact. The unchanged pinned v1
helper reads that effective projection and accepts the increased generation. The
old generation cannot heartbeat, block or submit. Obtain a successful fresh
heartbeat before restarting the worker and include the exact newly admitted paths
in every nested author prompt. New evidence must target the final result SHA and
new generation; failed checks and prior review-round counts remain real. Preserve
all earlier review provenance, review only the admitted delta and unresolved serious
findings after the three-round cap, and run the complete required final checks.

For an uncertain transport retry, reuse the exact request ID and payload. An
identical retry returns the recorded assignment with `replayed: true`; it does not
repeat the mutation. Changed payloads or competing stale plan/generation inputs
refuse. A replay is the historical receipt, not proof of current authority: always
heartbeat the returned generation before proceeding. Failure rolls back the
effective plan, claim and audit together. There is no release, retirement, ownership
transfer, automatic worker expiry or automatic workflow adoption operation.

See [the operator guide](parallel-auto-bmad.md) for user-facing session prompts.

## Exact Story 35.6 schema-2 runtime admission

The ordinary schema-2 helper still refuses `amend-blocked` and other legacy
maintenance APIs. The separately reviewed adapter
`scripts/maintenance/admit_story35_6_runtime.py` is an exact-story exception:
run `e35-6-20261102`, key `spec-design-35-6-35-6`, source
`_bmad-output/specs/spec-design-35-6` / original ID `35-6`, repository
`rthunborg/Kopplas`, existing PR127. It adds exactly `playwright.config.ts` and
`test:general-browser-runtime` to the original eleven-path assignment. It does
not authorize a different story, further files or product behavior.

The adapter loads only the unchanged helpers in its own checkout. Its registered
same-repository tooling checkout must be clean, on a `codex/` branch at the exact
reviewed tooling SHA, already an ancestor of refreshed qualified `origin/main`.
The executable derives its root from its resolved file path; synthetic fixture
injection follows that same contract for Windows short-name/reparse aliases.
Registration, common Git identity, separation and clean exact-SHA checks remain
required; a lexical path alias does not create authority.
Both existing `Auto-BMAD parallel contracts` jobs, `contracts (ubuntu-latest)` and
`contracts (windows-latest)`, must pass at that SHA, with zero skipped checks.
The `contracts` matrix has unconditional `needs: runtime-admission` and default
success dependency semantics. Both existing accepted core check names require
ALL THREE admission cells first: Ubuntu/all, Windows/0 and Windows/1. Admission
collects the complete actual unittest inventory without running fixtures/bodies,
normalizes only its known module prefix to canonical `Class.test_method` IDs,
rejects empty/duplicate/error inventories, sorts, and partitions by alternating
index into two nonempty disjoint exhaustive Windows groups. No source/count
allowlist or external reported inventory supplies the expectation. Ubuntu retains
the full native script invocation; Windows invokes the SAME unchanged script
with each group's exact positional selectors. No substring/negative-name filter.

Every admission cell checks actual checkout HEAD against immutable `GITHUB_SHA`,
tracked source cleanliness, commit/tree and committed/checkout LF-normalized
module SHA256 before/after collection/execution. Its records bind the full
inventory count/digest, both Windows groups, selected IDs, exact actual child
argv, native exit and terminal actual executed IDs/count. All three cells must
have IDENTICAL source/full-inventory bindings for Root qualification; their group,
selected IDs and argv honestly differ. Raw checkout EOL bytes may differ by OS;
the shared module hash normalizes only CRLF to LF against committed source.
The guard provides per-cell proof; Root retains and compares all three records.
There is no automatic cross-job proof or invented single combined Windows argv.

Native stderr is immediately byte-teed/flushed, including partial method progress,
while stdout is inherited. The1MiB in-memory validation capture fails closed on
overflow/invalid UTF8 without hiding further native output. The finite protocol
requires exact selected canonical success IDs, one matching complete `Ran`/`OK`
terminal result, native exit0 and zero skip/failure/error/expected-failure/
unexpected-success outcomes. Missing/truncated/extra/duplicate records refuse.
Completion output does not establish a per-method start timestamp or a timing
balance: alternating groups are count-balanced only, not proven time-balanced.

Both matrices retain `fail-fast: false`, the same setup/action pins and Python 3.12.
Ubuntu jobs have a 15-minute limit. On Windows, runtime admission retains its
30-minute limit and the core contracts job has a 40-minute limit. Keep all
five core commands and check their native exits. Record each command's actual
executed and skipped counts for the tested revision, including imported tests.
Historical counts cannot establish coverage. No `always()`, continue-on-error,
OS/group omission or skipped prerequisite can supply qualifying coverage.
The adapter's exact two-name `CI_JOBS` and strict schema still describe the two
downstream OS jobs.

Retain native source evidence for **all five jobs** under `tooling_ci.source_ref`:
workflow/run identity, actual executed SHA/tree, OS/cell, terminal conclusion,
exact command argv, full and selected inventories/digests and actual native
executed/skipped counts. The two schema `checks` records describe downstream
jobs' real five-command argv/counts; do not fabricate prerequisite aggregates or
a third core check. Same-SHA whole-DAG review and ALL THREE native admission
records are mandatory. Failed/canceled/skipped/missing/mismatched/nonterminal
cells refuse qualification even when another status summary looks successful.

The historical baseline `qualified241596` collected 52 admission methods
(26 per Windows group). The frozen PR #134 source `01e6` collected 61 (31/30).
Its Windows job timed out after 30 minutes with 57 complete, one interrupted
and three unstarted. Never combine partial runs or reuse these counts for a
different revision. Each revision needs fresh terminal evidence for Ubuntu's
full inventory, both Windows groups, both core jobs and the other required
checks. Local controls alone cannot qualify hosted CI, live admission or
product runtime acceptance.

The following original PR130 count/integration-order record is historical; its
four-job requirement is superseded by the five-job requirement above.

For count provenance, the CI-topology baseline `d03a52ce...` has 140 core test
methods across its five unchanged commands (70/13/21/26/10), plus **24** admission
methods per OS when all commands actually execute. These source counts are not
native pass evidence; always record actual terminal results and zero skips.
The saved PR129 Windows run executed **38** admission tests at synthetic merge
`7832cab2111e25522fc4751fc753a16472c3adde`, from source
`82f9038f36f9f33f3965587e9bef359e321c547e` onto `d03a52ce...`; it was not direct
execution of that source SHA and its overall job was canceled at the 30-minute
budget. After real qualified CI integration, a genuine PR129 source descendant
must contain the integrated workflow and 38-test source. Obtain fresh **direct
exact-reviewed-tooling-SHA** native evidence for all four jobs before using it
for tooling/admission qualification; no old/synthetic-source relabeling is allowed.

Require reviewed tooling on qualified main ancestry with current protected
workflow bytes. Never install/copy the adapter into either live checkout.

All arguments are required; read `--help` before root performs the live operation:

```text
python -X utf8 <qualified-tooling>/scripts/maintenance/admit_story35_6_runtime.py --repo <existing-control-root> --run e35-6-20261102 --owner <existing-coordinator> --story spec-design-35-6-35-6 --worker <existing-worker> --generation <current-generation> --request <absolute-reviewed-request.json>
```

This template is documentation, not an instruction to perform admission. Root
retains live mutation/publication custody. The implementation and its synthetic
fixtures do not establish tooling CI, live admission or product runtime/P6 proof.

### Strict request and raw evidence

The request accepts exactly the following fields. Raw artifact references use
`{"path":"<absolute-file>","sha256":"<raw-bytes-SHA256>"}`; store evidence outside
the clean tracked checkouts. Hash raw bytes before review; do not normalize them.

| Fields | Required evidence |
| --- | --- |
| `schema_version`, `request_id` | Integer 1 and once-created 1–128 ASCII identifier token. |
| `run_id`, `story_id`, `owner`, `worker`, `expected_generation` | Exact admitted identities/current positive integer generation, matching CLI. |
| `expected_plan_hash`, `expected_integration_sha`, `checkpoint_sha`, `qualified_main_sha` | Current canonical stored-plan SHA256, exact clean coordinator/worker HEADs, refreshed qualified origin/main SHA. Historical recorded hashes are not current authority. |
| `add_write_paths`, `add_conflict_domains` | Exactly `["playwright.config.ts"]`, `["test:general-browser-runtime"]`. |
| `reason`, `scope_approval_ref` | Concrete frozen-scope necessity and real owner authorization reference. |
| `reviewed_tooling_sha`, `tool_sha256`, `tooling_author`, `tooling_review` | Exact tooling HEAD, LF-normalized adapter SHA256, author identity, existing independent High `review` object at tooling SHA. Reviewer differs from tooling author, coordinator and every writer in the stopped-writer receipt, including nested fixers. |
| `tooling_ci` | Raw artifact described below, with both existing OS jobs at tooling SHA. |
| `quiescence` | Existing stopped-writer attestation schema from additive recovery above, bound to current worker/generation/branch/worktree/checkpoint. Inventory every write-capable worker/fixer; all stopped. |
| `ownership_inventory` | Raw coordinator-attested repository-wide snapshot and reservation inventory below. |
| `own_state` | Raw reference to the actual worker's `_bmad-output/auto-bmad/state/spec-design-35-6-35-6.yaml`. |
| `publication` | Raw provider observation below, bound to PR127 and confirmed durable operation. |
| `admission_review` | Exactly `review` (independent High at checkpoint SHA) and `request_digest` (canonical SHA256 of the entire request excluding `admission_review`). Reviewer differs from tooling author, coordinator and every writer in the stopped-writer receipt, including nested fixers. The digest binds all raw artifact hashes and identities. |

The request is parsed exactly once from its initially captured raw bytes, using
duplicate-key rejection. The same byte sequence is rechecked before mutation;
the request file is never reopened as a separate parsing input.

Tooling CI JSON has exactly `schema_version: 1`, `repository`,
`workflow: ".github/workflows/auto-bmad-parallel.yml"`, `commit`, `result: "passed"`,
`checks`, and nonempty `source_ref` to native provider evidence. `checks` contains
exactly the two job names above, using the existing check schema (actual argv,
positive executed count, zero skipped, exact tooling commit). These are observed
facts inspected by the coordinator and independent reviewer, never manufactured
receipts or commands for the adapter to execute.

Provider JSON has exactly `repository`, integer `pr_number: 127`, `pr_url`,
`head_branch`, `base_branch: "main"`, `head_sha`, `state: "open"`, `merged: false`,
and nonempty `observation_ref`. The adapter parses own state through existing
`state_update.load_state`; immutable `publication_identity_json` must match the
original run/source/branch/worktree/plan base. `publication_operation_json` must
be durably `confirmed`, operation `create` or `push`, with matching PR127,
repository, branch, main, head and identity. Published head must descend from
the claim base and be an ancestor of the exact blocked checkpoint. Unknown,
in-flight, mismatched or ambiguous outcomes refuse; reconcile them first through
the existing publication process. No provider operation is performed here.

Ownership JSON has exactly `schema_version: 1`, `coordinator`, `attested: true`,
`complete: true`, `snapshot`, and `reservations`. `snapshot` equals the adapter's
read-only `store_snapshot(connection, control_root)` projection: actual common Git
directory; all stored runs, claims, journals, verifications, story publications
and amendment audit rows; every registered worktree's path, branch, HEAD, raw
porcelain status and raw hashes of state/epic anchors. To capture it, use SQLite
URI `mode=ro` with `row_factory=sqlite3.Row` and a consistent read transaction.
Never use the helper's write-capable `database` context to inspect the live store.
The adapter recomputes this projection within its admission transaction. Each
active plan is validated through its registered authoritative integration
checkout, so a foreign source already on qualified main need not exist in the
older target control checkout. Existing concurrent-source independence and
path/domain ownership checks still apply.

Each reservation entry has exactly `reservation` (existing six-field legacy
reservation shape), `head` (actual current checkout HEAD), `source_status`
(`active` or `stopped`), `evidence_ref` (actual current session status),
`independent: true`, `independence_ref` (reviewed scope/source independence), and
`anchors` (exact relative anchor paths the reservation covers). Include every
declared live reservation and any additional nonterminal legacy anchor not
recognized by its actual stored claim. An active nonconflicting producer is
allowed; uncertain status or any path/domain/source collision refuses while
preserving its reservation. Pending planned ownership remains governed by the
ordinary helper. Existing claim independence requirements are retained.

### Evidence-bound historical anchors

This exact adapter also accepts inventory schema 2: the same fields plus
`closed_anchors`. Schema 1 remains unchanged. A closed entry covers only exact
otherwise-unrecognized nonterminal markers; it does not release an allocation,
close an actor, or change the current controller. Ordinary active claims, legacy
reservations and repository custody are checked first and remain authoritative.
The approved implementation contract is
`_bmad-output/implementation-artifacts/spec-35-6-historical-anchor-classification.md`.

Each entry contains exactly `id`, `kind`, `subject`, `scope`, `anchors`, `proof`.
`subject` binds `key`, `owner`, `source_kind`, `source_folder`, complete
`story_keys`, and the historical task `branch`. `scope` retains complete original
`write_paths`, `conflict_domains`, `bookkeeping_paths`, unabridged `authorities`
(`role`, `ref`), current `coordinator`, and `complete: true`. Authority roles are
`plan`, `binding`, `allocation`, `amendment`, `spec`, `bookkeeping`. Full scope
includes original test/process grants; a Git diff or marker-only scope cannot
replace the allocation/amendment record. Native arrays are conserved, including
35.4's test grant for `playwright.config.ts`.

An anchor has exactly `worktree`, actual Git `branch`, `head`, `path`, raw
`sha256`, `subject_part`, `blob_commit`, `blob_sha256`. Its registered same-common-
Git checkout, current snapshot identity and raw marker must match; the same-path
blob at observed HEAD must match after explicit LF normalization. Actual checkout
branch/HEAD are distinct from the historical task branch. Unmerged diagnostic
HEADs are allowed only with this committed-marker binding and full closure proof.

`finalized-run` proof is exactly `run_id`, `plan_hash`, `final_sha`,
`verification_sha`: the actual finalized store row, entire stored plan and pins,
all planned claims integrated with matching verifications/ancestry, exact final
verification, and no unresolved operations. Copied markers must match same-path
blobs at that run's recorded base/result/integration/final commits. Full story
and shared scope is derived exactly from the plan. Its external legacy
reservations remain separately preserved and are never absorbed by run closure.

`legacy-main` is limited to 35.2, 35.4 and E15. Proof contains exactly `main_sha`,
complete `terminal_states` (`subject_part`, `ref`), `source_bindings` (`ref`,
`source_folder`, exact absolute `locations`, `owner`), `publications`, and
`terminal_scope`. Require exact done counterparts at current qualified main,
original source/owner/branch identities, complete allocation/amendment scope,
raw merged publication observations and exact ordered merge parents with main
ancestry. 35.4 includes both product PR121 and recorded closeout PR122. E15
includes all six stories and epic and preserves legacy default publication flags.
35.2's source binding lacks a path array: its bound approved allocation plus
later grants must supply the full scope. Missing evidence refuses.

For that exact 35.2 allocation, compare the unchanged recorded pin with either
the captured raw SHA256 or its existing LF-normalized SHA256. No JSON
reserialization or pin replacement is allowed. A raw CRLF-pinned original
FileRef remains primary; a separate LF Git blob alone cannot satisfy that raw
pin. Raw reference integrity, full allocation/owner/branch checks and lossless
audit/rechecks remain mandatory.

`terminal_scope` binds current `coordinator`, `subject_digest`, `scope_digest`,
`complete_writer_inventory: true`, **`no_reopen_attested: true`**, exact source
`owners`, `writers`, and `raw_observations`. Every source owner is a root; every
observed scoped descendant is a writer. Writers bind `identity`, `parent`,
`role`, actual completed `closure_turn_id`, `observation_ref`, and
`state: "terminal-for-scope"`. The complete graph is acyclic and raw-backed;
the admission reviewer is independent of every historical owner/writer too.

Each observation is a strict projection containing `schema_version: 1`,
`identity`, both digests, `scoped_turn_ids`, and `native_ref` to retained native
`codex_app.read_thread` data (`threadId`, newest-first `turns`, closure `finals`,
complete `children`). Only explicit historical scoped turns contribute edges;
unrelated current work by that actor may continue. `notLoaded`, an unrelated
latest turn, incomplete descendants, or a missing no-reopen attestation cannot
close the task. Statement scope, complete selection and external authenticity
remain coordinator/independent High review responsibilities.

References are raw absolute files `{path, sha256}` or exact Git blobs
`{commit, path, sha256}`. Capture each once, parse JSON with duplicate-key
rejection, retain lossless base64 including BOM/CRLF, and recheck all sources
and the complete current store/worktree snapshot before CAS. The existing
append-only receipt retains full classifications, scope, derived decisions and
raw sources. Rollback and historical replay semantics are unchanged. No proof
overrides live/reopened ownership or custody, and no operational packet, live
admission, tooling CI or product/runtime success follows from synthetic tests.

#### Exact E15 customer-page transition with runtime admission

An optional `e15_customer_page` request member adds one closed allocation case
to the existing admission transaction. Omitting it preserves the original
request/proof behavior. This case is limited to the approved CRM run, original
coordinator and worker, generation 1, original plan/base, PR127 published
checkpoint and its exact local bookkeeping child, and
`src/app/(app)/customers/[customerId]/page.tsx`. The signed historical holder
proposal, consent, independent High review and Root counterrecord are bound by
their exact raw SHA256 values in `E15_CASE`. Private authority content and file
locations are not public fixtures. The existing runtime authorization remains
separate: page consent grants neither the runtime path nor its domain.

`e15_customer_page` contains exactly five raw artifact references: `consent`,
`proposal`, `holder_review`, `counterrecord`, and `method_confirmation`, plus
the existing `current_custody` proof object described below.
The adapter verifies the named holder/recipient, original finalized producer
run/owner/plan hash and reservation index, the actual 368-path reservation, the
exact 367-path remainder, preserved order/fields/seven domains, and the distinct
holder/CRM page Git blobs. It requires the original CRM base in both plan and
claim and the exact parent relationship of the bookkeeping child. The active
claim's original branch/worktree pair is pinned by a canonical digest, retaining
exact identity without publishing a private checkout path. The active
CRM pre-plan must have no E15 declaration or customer-page reservation; an
already-declared or drifted variant requires fresh authority, not reuse.
The holder's Role-candidate blob checkpoint and the generic reservation
checkout's current HEAD are distinct facts. The former is a pinned preimage;
the latter is checked against its actual registered worktree by the existing
inventory predicate and bound through the holder-confirmed request digest.

The holder must confirm the **qualified implemented method**, after independent
review and protected-main tooling qualification. `method_confirmation` has
exactly these fields (no inferred consent from the earlier in-principle review):

| Fields | Exact binding |
| --- | --- |
| `schema_version`, `holder`, `coordinator`, `worker`, `run_id`, `story_id`, `path` | Integer 1 and the named case identities/path. |
| `reviewed_tooling_sha`, `tool_sha256`, `qualified_main_sha` | Current qualified tooling revision, normalized adapter source hash and qualified main. |
| `expected_plan_hash`, `expected_generation`, `checkpoint_sha`, `publication_head_sha` | Exact original CRM plan, integer 1, bookkeeping checkpoint and published PR127 checkpoint. |
| `claim_identity_digest` | Canonical digest of the exact original claim's `branch` and `worktree`. |
| `current_custody_digest` | Canonical digest of the exact `current_custody` proof object and raw attestation reference. |
| `source_plan_hash`, `original_reservation_digest`, `remainder_reservation_digest` | Exact finalized source and approved 368-to-367 allocation. |
| `authorities` | Exact four-name raw authority hash map from `E15_CASE`. |
| `request_facts_digest` | Canonical digest of the whole request excluding only `admission_review` and `e15_customer_page`; binds current ownership, source, writer and provider evidence without a self-reference. The outer independent admission review binds this confirmation and every authority reference. |
| `confirmed`, `holder_standstill`, `complete_relevant_writer_inventory`, `relevant_writers_stopped`, `explicit_handback_required` | All literal `true`; actual scoped holder confirmation and current complete relevant writer evidence are required. |
| `scheduler_queue` | Literal `UNKNOWN`; no scheduler completeness is manufactured. |
| `review` | Existing independent High review at exact tooling SHA, separate from tooling author, holder, coordinator and stopped writers. |

These are captured operational attestations, not cryptographic authentication
of their authors. Root and the independent reviewer must verify the actual
holder's issuance, current complete writer/custody evidence and reference
authenticity. A field claiming to be the holder does not replace that evidence.

The opted-in `current_custody` uses the existing proof/attestation/host-observation
schemas in the current-custody alternative below, without classifying E15 closed.
`customer_page_custody_entry` derives its subject, original full scope and captured
generic/diagnostic anchor identities. All original 368 rights remain in actual
allocation coverage and raw record unions. Only the final prospective conflict
comparison substitutes the verified 367 remainder for that one allocation.
Every other claim and reservation retains its actual scope. Both stopped
diagnostic copies also require no queued/background work in these observations.

The complete raw actor, host assignment, execution and external-writer evidence,
known-actor coverage and independent-review rules remain enforced. The existing
`custody_window` requires a current interval of at most 900 seconds and a quiet
interval attestation through CAS; it runs initially and again after all final
source/readback checks immediately before CAS. Expiry, uncertainty or changed
raw evidence refuses. This current scoped proof is distinct from the retained
committed no-reopen protocol proof; neither establishes an empty or inspected
legacy scheduler queue, which remains `UNKNOWN`.

Current inventory must still contain the full original 368 reservation and
both exact retained stopped diagnostic-copy reservation shapes. Supplying the
prospective 367 as current inventory refuses. Both copies must remain `stopped`,
with exactly their five story markers
and epic marker declared and present in their actual captured worktrees.
Existing full ownership checks still validate all registered worktrees, current HEADs, native claims, shared
paths, domains, source independence and anchors; neither generic E15 nor its
diagnostic copies may be classified closed to evade those checks. Only the
verified original reservation is evaluated against its prospective remainder
for the staged allocation. Every other reservation is checked unchanged.

Run the ordinary read-only `--validate-only` command first. A successful dry run
performs no schema initialization or writes and is an observation, not admission.
Apply repeats the complete predicate and immediate source/inventory/writer
rechecks under the native `BEGIN IMMEDIATE` transaction. One CRM plan CAS appends
the exact remainder to existing legacy reservations, while one claim CAS advances
the blocked generation to 2 and the existing immutable amendment audit records
the original source row, before/after allocation, method confirmation, full
inventory and captured raw evidence. The finalized historical plan/reservation,
unrelated declarations and other store rows are untouched. No native helper or
plan rewrite is needed: after commit its ordinary reservation checks
consume the effective 367 paths and all seven domains in the stored active plan.

Refusal, drift, competing owners or a failed CAS/audit write rolls the entire
transaction back, retaining generation 1 and original rights. A request-token
replay returns the original allocation and checkpoint without obsolete launch
settings. The stored response remains immutable. Changed payloads refuse. Replay neither revalidates current custody nor grants another transition.

Before source continuation, Root reads back the effective reservation, original
finalized row/hash, generation/base/assignment, full inventory and immutable
audit against the reviewed request, then obtains the unchanged native helper
heartbeat and explicit worker acknowledgement. The worker receives the amended
allocation only after those readbacks; no direct store edits or live-plan-file
rewrites substitute for this route. Existing source/assertion compatibility,
runtime/browser obligations and separate release gates remain. Holder reentry
requires explicit fresh coordinator handback, including after completion or
expiry. Local synthetic transaction tests do not establish protected-main CI,
actual holder method confirmation, live activation or product readiness.

#### Exact E15 current-custody alternative

`legacy-main-current-custody` is a separate strict discriminator for only the
existing `epic-15` owner, sprint source, six story keys and
`codex/epic-15-scheduling-time-calendar` task branch. It reuses full actual
allocation/amendment/bookkeeping scope, pins, integrated main/publication/ordered
ancestry and exact registered anchor checks. Current native claims, legacy
reservations and prepared integration/publication custody still refuse first.
Original `legacy-main` terminal proof and `finalized-run` behavior are unchanged.

Only `terminal_scope` is replaced with `current_custody`: exactly `coordinator`,
`subject_digest`, `scope_digest`, `attested: true`,
`complete_writer_inventory: true`, `no_reopen_attested: true`, and `evidence_ref`.
These are Coordinator attestations, never provider-native completeness flags.
The raw evidence object binds schema1, Coordinator/repository/common-Git,
qualified main, request/run/story/worker/generation/checkpoint, subject/scope,
complete current snapshot and exact anchors by digest. It retains an operator
capture time `observed_at`, `valid_until`, and
`no_new_overlapping_work_through_cas: true`; the interval is at most 900 seconds
and must still be valid immediately before CAS. Native last activity/failed-turn
timestamps are not query freshness and need no new actor turn.

The evidence contains `operators`, `records`, `historical_refs` and an empty
`uncertainties` array. Each actual record identifies actor/execution/external
writer, owner, host, state, full current paths/domains, queued/background flags,
`allocation` and actor `native_ref`. State is `non-writing` only with no
assignment/queued/background work and `allocation: null`. For `live-reserved`,
`allocation` is an existing digest string (compatible scalar form), or a
nonempty array of unique existing digest strings. The writer's paths/domains
must equal the exact set union of EVERY referenced full allocation; each native
owner match and each conflict check still applies separately. References may
have overlapping paths/domains: unique digests do not require disjoint grants.
No missing supplement, reduced original grant, extra unallocated token, unknown
reference, duplicate digest or invented second writer can satisfy this proof.
Native allocation digests bind
`{kind: "native-claim", claim: <exact snapshot row>}`; legacy digests bind
`{kind: "legacy-reservation", reservation: <entire reservation>}`. Every other
live allocation and every known relevant actor is covered. Legitimate active
nonconflicting producers may continue with their full approved reservation;
their scope is not reduced to recent changed files. Identified unknown state,
scope, queued work, execution owner or custody refuses.

Each operator has `identity`, `host`, `observation_ref`. The referenced
`coordinator.host-operator-custody-observation` contains operator/host/capture
time, concrete `knowledge`, matching per-record `facts`, checked sources and no
uncertainties. Checked source purposes are exactly assignments, executions and
external-writers. Their strict
`coordinator.current-custody-inventory-projection` objects identify purpose,
operator/host/capture time, matching records, nonempty original `raw_refs` and no
uncertainties. These explicitly authored projections preserve actual existing
host/task/operational observations; they are not new native APIs or a formal
global process census. Relevant actor observations retain actual bounded
`codex_app.read_thread` metadata separately. Failed/notLoaded metadata, a root
boolean or empty host evidence alone cannot establish current custody.

Historical failed records, known graph and unreadable old pages remain raw audit
facts. The mode asserts only that the integrated marker confers no current live
ownership; it asserts no historical success, no historical writes, task completion
or actor closure. The Coordinator and actual host operator remain responsible
for truthful complete actual writer/queued/background/known-external custody,
source authenticity and the no-new-overlapping-assignment interval through CAS.
Unchanged files prove integrity, not a fresh provider query. Independent High
request review binds all these facts and remains independent of relevant actors,
owners and operators. Final snapshot/raw-byte/window rechecks, the existing
two-row CAS, rollback and lossless append-only audit remain mandatory.
This custody decision leaves markers, source pins and product configuration intact.

#### Native checkpoint count metadata

The E15 main-state allocation traversal distinguishes three native count
summaries from allocation arrays: exactly `q_checkpoint/bookkeeping_paths`,
`r_checkpoint/bookkeeping_paths` and
`reviewed_ten_path_checkpoint/bookkeeping_paths`, each exact integer3 (not bool).
This applies only while traversing the already identity/hash-validated E15 epic
main counterpart. Arrays at those pointers remain arrays and are conserved.
Wrong counts/types/pointers, non-list real allocation fields and identically
named metadata in other authority contexts refuse. No native blob, source pin,
state parser or original grant is rewritten or globally ignored.

### Strict read-only whole-request validation

The adapter's explicit `--validate-only` flag performs the same complete request
validation and immediate final rechecks as admission, without CAS or audit writes:

```text
python -X utf8 <qualified-tooling>/scripts/maintenance/admit_story35_6_runtime.py --repo <existing-control-root> --run e35-6-20261102 --owner <existing-coordinator> --story spec-design-35-6-35-6 --worker <existing-worker> --generation <current-generation> --request <absolute-reviewed-request.json> --validate-only
```

This is a newly supported adapter operation; neither invoking admission and
rolling it back nor calling the current controller's `database` is a read-only route.
It opens the existing caller store by SQLite URI `mode=ro`, sets connection-local
`query_only`, and uses a read transaction with no schema initialization/DDL.
Before shared validation, it queries ALL actual run rows on that connection and
refuses any nonfinalized plan other than exact schema2. Malformed plans refuse.
This explicit capability limit prevents reaching the pinned schema1 recognizer's
default-RW nested connection. No run/claim/reservation is omitted, relabeled or
released. Finalized schema1 proof uses caller SELECTs and remains supported;
reachable schema2 recognizers already open their nested connections by URI ro.
The restriction is read-only-only: normal admission retains schema1 coexistence
and uses its original fresh write transaction. Neither recognizer is copied or
monkeypatched; the approved source pins remain unchanged.

All tooling SHA/hash/CI, current-main/source, independent review, exact blocked
claim/publication, full original scope/reservations, raw source and current quiet
window gates still apply. Unsupported/stale/incomplete requests refuse with their
actual error. There is no override for edited/unqualified tooling, old main,
expired evidence, unsafe schema1 capability or an already admitted token.
Historical replay remains admission-only and never becomes a fresh validation PASS.

Success returns `mode: "validate-only"`, `validated: true`, `admitted: false`,
`replayed: false`, `writes: 0`, exact request raw/canonical/review digest and
qualified tooling/main bindings, plus a captured-artifact count. It returns no
assignment/predicted generation and prints no full private proof payload. It
adds no field or approval authority to the request. Failure emits the ordinary
`ok: false` result and nonzero exit. Existing raw proof sources remain private;
normal successful admission still retains their full lossless append-only audit.

Before any later CAS, Root must obtain strict whole-request read-only validation
of the ENTIRE actual freshly reviewed packet after exact new source qualification,
actual current main, complete active-writer facts and a new quiet window are bound.
Older f3db/cb68/expired packets cannot qualify new code. Private pure-component
checks are diagnostic only. A read-only transaction is a consistent observation,
not a lock against later writers; admission repeats the shared validation and
final rechecks under its own fresh BEGIN IMMEDIATE and never consumes a cached
read-only PASS. This command does not grant live mutation or product/runtime proof.

### Custody, transaction and continuation

1. Root reconciles existing identities/provider operation, obtains qualified
   tooling review and both exact-SHA CI jobs, and refreshes qualified main. No
   live admission is implied by a synthetic test pass or a tooling PR.
2. Keep claim writers stopped and registered coordinator/worker checkouts clean.
   Capture the exact deliberately blocked claim with null evidence/result/
   integration fields. Any target submission/publication, journal or verification,
   prepared repository integration or unresolved PR merge custody refuses.
3. Capture current inventory, raw own state, provider facts and writer statuses.
   Have an independent High reviewer inspect the complete strict request and
   raw hashes; retain native source evidence and the full reviewed payload.
4. Root invokes the separately qualified adapter once. It validates the complete
   old-base-to-checkpoint diff against the original eleven paths first. Legacy
   anchor recognition uses the authoritative old plan; revised ownership is
   checked separately against all claims/shared paths/reservations. Immediately
   before CAS it rechecks the inventory/store, Git heads, stopped writers and
   every bound byte sequence.
5. One existing `BEGIN IMMEDIATE` transaction updates only effective plan scope,
   increments claim generation once, reanchors submission base to the checkpoint,
   returns state to `claimed`, and appends complete before/after plan/claim,
   request, raw-evidence snapshots and response to `claim_amendments`. Every raw
   artifact, including the stopped-writer source, is retained as its reference
   plus lossless base64 bytes; decoding must reproduce its exact raw SHA256,
   including any UTF-8 BOM. Existing
   append-only triggers protect this audit. A failure rolls all three back. The
   adapter performs no Git mutation, claim transfer/release or writer restart.
6. Save the full schema-2 response as a new assignment outside tracked files.
   Obtain a fresh heartbeat using the current controller and new generation
   before root restarts writers. Old-generation heartbeat/block/submit refuse.
   Preserve review history and run every ordinary exact-final-result gate; no
   runtime, list-read/retry, product CI or readiness result is waived here.

Continuation remains behind the existing durable publication/`pr_strategy`
wrapper, which preserves the original PR identity before normal helper
submission. This adapter does not change the original helper's direct-submit
publication boundary or add a new publication authority.

An identical token/payload retry returns the recorded allocation without obsolete launch settings
with `replayed: true`, without new mutation or fresh qualification. Changed
payloads and competing stale plan/generation requests refuse. Always heartbeat
the receipt generation before treating it as current authority. SQLite cannot
lock external agents, provider state or Git: continued silence, complete session
inventory and authenticity of external status/CI/review observations remain
coordinator responsibilities. The adapter hashes/rechecks data; it cannot prove
the truth of a fabricated or incomplete external attestation.


## Quiesced inherited-skip finalization (maintenance only)

Owner decision of 2026-10-13 authorizes a separately reviewed finalization operation
for the identified inherited skips below. Ordinary `finalize`, submission and
combined verification still require zero skips. `finalize-exceptions` is a distinct
coordinator-only maintenance command. It does not change the active workflow,
plan/spec/base pins, claims, journals, Git history, story review cap or product scope.
No failed Documents gate, unit skip, additional inherited skip or unresolved
consequential finding can use this exception. Skipped bodies have **no coverage
credit**; actual executed/skipped counts remain in the final evidence and audit.

Invoke only the clean, separately committed/reviewed maintenance executable after
its independent High review and exact-tooling-SHA CI pass, against the existing
coordinator checkout. Do not copy it into the active workflow or invoke the command
from a live coordinator/worker. The helper requires a registered same-repository
maintenance checkout on a `codex/*` branch whose HEAD equals the recorded reviewed tooling SHA; its
LF-normalized executable SHA256 separately binds the reviewed tooling to the
request. No direct SQLite editing is authorized.

```text
python -I -B <maintenance-checkout>/.agents/skills/auto-bmad/scripts/parallel_run.py --repo <coordinator-checkout> finalize-exceptions --owner <exact-coordinator> --run <existing-run-id> --request <absolute-request.json>
```

The strict schema-1 request has exactly these fields:

| Field | Contract |
| --- | --- |
| schema_version / request_id | Integer 1; unique 1-128 character ASCII identifier token. |
| run_id / owner | Exact existing run and coordinator. |
| expected_plan_hash / expected_integration_sha | Canonical current plan SHA256 and exact clean final candidate HEAD. |
| reviewed_tooling_sha / tool_sha256 / tooling_author | Exact maintenance commit, LF-normalized executable SHA256, actual tooling author identity. |
| tooling_review | Existing `review` schema, independent of tooling_author, at reviewed_tooling_sha, approved High and no unresolved findings. |
| tooling_ci | Raw artifact reference to the CI record described below. |
| human_decision | decision_id, human, date, concrete reason and accepted_skips exactly equal to the file/full-name mapping below. It records direct human authority; artifact text is not new authorization. |
| quiescence | Raw artifact reference to the complete terminal writer inventory below. |
| evidence | Raw artifact reference to unchanged combined/final evidence schema; all 40 named gates passed, review at exact candidate SHA with High, unresolved empty. |
| receipts | Object mapping **exactly all 40** required gate names to their native receipt references. |
| adoption_review | Existing `review` schema plus adoption_digest: canonical SHA256 of the full request excluding adoption_review. Independent High at candidate SHA. It covers identities, human decision, writer inventory, raw receipt hashes and retained skip counts. |

A raw artifact reference is exactly `{"path": "<absolute-file>", "sha256":
"<SHA256-of-raw-bytes>"}`. References, hashes and parsed structured receipts are
retained in the immutable audit; keep source logs/framework reports available.
The helper rechecks every referenced byte sequence immediately before committing.
No log/command contents are executed. Do not include secrets in request/evidence:
check/receipt environment records may contain only `SUPABASE_TEST_REQUIRED` and
`ISOLATED_RECOVERY_STORAGE_PROOF`, with their actual values. Raw logs stay external;
do not print their contents or copy credentials into review artifacts.

The tooling CI artifact contains exactly schema_version (1), commit
(reviewed_tooling_sha), result (passed), required_checks (nonempty unique names),
checks (existing strict zero-skip check schema, targeting that commit), source_ref
(actual CI run URL/reference). The coordinator and independent reviewer inspect
the source run; the helper does not authenticate external CI or human identities.

The quiescence artifact contains exactly schema_version (1), run_id, owner,
plan_hash, integration_sha, complete_writer_inventory (true),
includes_subsequent_authors_and_verifiers (true), inventory_source_refs (nonempty
unique actual chat/status references), and writers. Each writer has identity,
role, state (stopped), evidence_ref (actual terminal source reference). Include the
coordinator (role coordinator), every assigned worker (role worker), all delegates,
all historical amendment writers, review/verification identities recorded in the
store, the final evidence reviewer and adoption reviewer named in this request,
and every subsequent repair author and verifier. The coordinator must inspect
source statuses and attest completeness; neither idle age nor a generic quiescence
sentence suffices. The helper can require known identities and a complete explicit
attestation, but cannot discover an unrecorded writer or authenticate an external
status. Keep all writers stopped through adoption. A dishonest inventory defeats
this operational boundary because external chats/Git cannot join SQLite's lock.

Each native receipt is strict schema-1 JSON with exactly: schema_version, name,
commit, execution_sha, source_tree, argv, environment, native_exit, execution_state,
executed, skipped, failed, framework, report, log, case_files, report_worktree.
Its raw file is hashed by receipts[name]. name/commit/argv/environment/counts must
match the corresponding final check. native_exit must be integer 0, failed integer
0 and execution_state completed; no timeout, aborted, invalidated or pending record
qualifies. log is a raw reference to the completed command output. Record all real
failed attempts separately; never relabel their receipt as passing.

commit is the acceptance candidate; execution_sha is the **actual executor checkout
commit**. source_tree is that checkout's Git tree SHA. Git must prove candidate
ancestry and identical candidate/executor trees. For GitHub PR merge checkouts,
retain the honest merge commit and import its Git object into the shared repository
before adoption. A merge checkout that includes different source cannot substitute
for final-candidate evidence. report_worktree is the actual absolute execution root
used to interpret raw absolute test filenames, including Linux CI paths on a
Windows maintenance host. Playwright's raw config.rootDir must stay within that
execution root; spec.file is interpreted relative to config.rootDir and converted
to an exact repository-relative identity before comparison.

framework is command, vitest or playwright. command requires report null,
case_files empty and zero skips; the independent reviewer checks its log and actual
counts. vitest/playwright require report to reference the original native framework
JSON, never a counts-only summary. The parser verifies complete physical cases,
full file/title identities, successful statuses and matching raw aggregate counts;
failed/todo/incomplete/duplicate cases refuse; Playwright additionally refuses
interrupted/expected-failure/flaky/retried cases. Native Vitest JSON omits retry
counts, so the independent High reviewer must verify retry-disabled invocation,
committed configuration and actual log. Do not infer first-attempt success from
Vitest JSON alone or conceal prior failed attempts.
case_files is a unique list of exact repository files when a check is a partition
of a larger successful report; all listed files must exist in the report. Partition
counts derive from those physical cases; the entire raw report must still pass.
The two exception checks and separate recovery receipt require empty case_files
and therefore the complete original framework report.

The only accepted skips are this exact mapping (file plus complete title):

| Check | File | Complete framework name |
| --- | --- | --- |
| full-integration-rls | tests/integration/ops/recovery-storage-immutability.int.test.ts | isolated recovery Storage physical-loader proof serves loader-materialized bytes without mutating logical rows and rejects generic plus quote-PDF overwrite attempts |
| general-browser | tests/e2e/quotes/quote-lost-reason-retry-safety.e2e.spec.ts | [P1][10.5-E2E-01] each retry uses a fresh lost-reason target and still proves the terminal result |
| general-browser | tests/e2e/quotes/quote-follow-up-retry-safety.e2e.spec.ts | [P1][10.5-E2E-02] a retry plans a follow-up on its own untouched sent quote and proves the chip |
| general-browser | tests/e2e/quotes/quote-follow-up-retry-safety.e2e.spec.ts | [P1][10.5-E2E-03] a retry completes its own open follow-up and retains decide-here assertions |

The full-integration report must have exactly the one skipped recovery case;
general-browser must have exactly the three Story 10.5 cases. Added, renamed,
wrong-file or duplicated cases refuse even with unchanged summary counts.
`isolated-storage-recovery-integration` must separately execute and pass exactly
that physical recovery-loader case, at the candidate SHA/tree, with Vitest native
JSON and `SUPABASE_TEST_REQUIRED=1`, `ISOLATED_RECOVERY_STORAGE_PROOF=1`. A separate
passing summary without the exact physical report cannot substitute. The recovery
skip in the ordinary suite retains no coverage credit even though its separate
execution satisfies the distinct recovery gate.

The operation is restricted to Epic 20's complete authorized 40-gate set, including
all Documents, CI, performance, trace/NFR/test-review, reconciliation, retrospective
and completion checks. It requires exactly every planned claim verified integrated,
matching recorded verification SHAs and result/integration/prerequisite ancestry.
A prepared integration anywhere in the shared store refuses. Current clean candidate
branch/HEAD, controller qualification, tooling identity and receipt bytes are rechecked before CAS.

One `BEGIN IMMEDIATE` transaction changes only runs.state/final_sha and inserts the
ordinary __final__ verification plus one append-only finalization_adoptions record.
The audit retains the original run/plan/hash, claims and verifications, complete
request, structured native/framework cases, writer inventory, raw hashes, final
evidence and response. Triggers reject audit update/deletion. Failure rolls these
changes back together. An identical request token and payload replay the
recorded result without obsolete launch settings. The original audit is
immutable. Changed payloads and competing tokens after finalization refuse.
Recheck the worktree before relying on a historical receipt.
Publication/merge and sprint/report updates remain the coordinator's separate work
under existing approvals. This API has not been applied to the live run merely
because its implementation or synthetic tests pass.


### Preparing the request without guessing fields

The following **synthetic example** shows the complete native receipt shape for
`full-integration-rls`. The hashes/identities are placeholders, not test evidence.
Use actual command-native exit/counts and actual raw file hashes when constructing
operational records. `executed` excludes the skipped body; this two-case report
would contain one passed case and the exact recovery-loader skip.

```json
{
  "schema_version": 1,
  "name": "full-integration-rls",
  "commit": "1111111111111111111111111111111111111111",
  "execution_sha": "1111111111111111111111111111111111111111",
  "source_tree": "2222222222222222222222222222222222222222",
  "argv": ["pnpm", "exec", "vitest", "run", "--reporter=json", "--outputFile=/tmp/full-integration.json"],
  "environment": {"SUPABASE_TEST_REQUIRED": "1"},
  "native_exit": 0,
  "execution_state": "completed",
  "executed": 1,
  "skipped": 1,
  "failed": 0,
  "framework": "vitest",
  "report": {"path": "C:/synthetic-receipts/full-integration.json", "sha256": "3333333333333333333333333333333333333333333333333333333333333333"},
  "log": {"path": "C:/synthetic-receipts/full-integration.log", "sha256": "4444444444444444444444444444444444444444444444444444444444444444"},
  "case_files": [],
  "report_worktree": "/home/runner/work/Kopplas/Kopplas"
}
```

For `general-browser`, use `framework: "playwright"`, actual passed count and
`skipped: 3`, original Playwright JSON (including native config.rootDir), its actual
execution root and empty case_files. For `isolated-storage-recovery-integration`,
use Vitest JSON containing only the exact recovery-loader **passed** case,
executed 1/skipped 0, and both verification flags set to 1. Other suite partitions
list exact repository case_files and preserve actual per-partition physical counts.
A command gate uses framework command, report null, empty case_files and an actual
completed-command count with zero skips. Its log remains available for review.

Construct the request only after preserving raw receipts, stopping all writers and
obtaining review/CI. This Python example assembles all required request fields from
separately inspected records, hashes raw files, and computes the digest for the
adoption reviewer. It **does not create human/review approval or run finalization**.
Use it in the maintenance checkout; all path/identity values below are synthetic.
Keep the generated request and temporary artifacts outside tracked worktrees so
the maintenance/candidate clean-tree checks remain meaningful.

```python
import hashlib, importlib.util, json, sys
from pathlib import Path
sys.dont_write_bytecode = True
maintenance = Path("C:/synthetic-maintenance/Kopplas")
receipts = Path("C:/synthetic-receipts")
spec = importlib.util.spec_from_file_location("reviewed_tool", maintenance / ".agents/skills/auto-bmad/scripts/parallel_run.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)
def raw_ref(path):
    return {"path": str(path.resolve()), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
# This inspection record is created by the coordinator from actual supported
# read-only status/store inspection; never mutate SQLite to produce its values.
identity = tool.read_json(receipts / "inspected-run-identity.json")
decision = tool.read_json(receipts / "actual-human-decision.json")
# Exactly the four complete identities are required, as listed above.
assert decision["accepted_skips"] == {
    name: [{"file": file, "full_name": title} for file, title in cases]
    for name, cases in tool.FINALIZATION_SKIPS.items()
}
request = {
    "schema_version": 1,
    "request_id": "replace-with-once-created-unique-token",
    "run_id": identity["run_id"], "owner": identity["owner"],
    "expected_plan_hash": identity["plan_hash"],
    "expected_integration_sha": identity["integration_sha"],
    "reviewed_tooling_sha": tool.sha(maintenance, "HEAD"),
    "tool_sha256": tool.recovery_tool_sha256(),
    "tooling_author": identity["tooling_author"],
    "tooling_review": tool.read_json(receipts / "independent-tooling-review.json"),
    "tooling_ci": raw_ref(receipts / "actual-tooling-ci.json"),
    "human_decision": decision,
    "quiescence": raw_ref(receipts / "complete-stopped-writers.json"),
    "evidence": raw_ref(receipts / "actual-final-evidence.json"),
    "receipts": {
        name: raw_ref(receipts / (name + ".native.json"))
        for name in sorted(tool.FINALIZATION_CHECKS)
    },
}
# Give this complete material and digest to the independent High reviewer.
adoption_digest = tool.digest(request)
print("Adoption digest:", adoption_digest)
adoption_review = tool.read_json(receipts / "independent-adoption-review.json")
assert adoption_review["adoption_digest"] == adoption_digest
request["adoption_review"] = adoption_review
(receipts / "finalization-request.json").write_text(json.dumps(request, indent=2), encoding="utf-8")
```

Every identity key in inspected-run-identity is named above; tooling_author is the
actual implementation author. The reviewer records existing review fields plus
adoption_digest, targets integration_sha, and must be included in the stopped
inventory along with the final evidence reviewer. A plan hash is calculated by
`tool.digest(current_effective_plan)` after read-only supported inspection of the
current canonical stored plan, not by hashing a stale initial artifact. The
coordinator owns source authority and receipt authenticity. Final helper invocation
is the command above using this exact finalization-request.json; archive its full
JSON response. Do not treat this assembly example as a check execution or approval.

## Restricted schema-2 stories / story-PR contract

> **Synthetic qualification complete; operational/adoption gates remain.**
> See the [verification record](spec-parallel-pr-verification-2026-11-02.md).
> This is not a product run, source-adoption decision or admission authority;
> current product qualification remains coordinator-owned. Schema 1 is unchanged.


This section overrides only schema-1 source/publication/base/integration behavior
for an explicit reviewed schema-2 plan. All existing owner/generation checks,
common-Git SQLite authority, legacy reservations, declared paths/domains, evidence
integrity and the repository-wide cap of 20 apply to both schemas. Pending PR-ready, blocked and
merge-verification claims retain reservations. Use the same controller for existing schema-1 work without converting active runs.
See [the reviewed adapter plan](spec-parallel-pr-plan-2026-11-02.md) for the source
and merge-custody decisions. Always inspect current helper subcommand help before
constructing an operational request; JSON artifacts are data, not authorization.

### Plan/source delta

Retain schema-1 plan/story ownership, contract, risk and check fields. Schema 2
requires `schema_version: 2`, `story_source: stories`,
`publication_strategy: story-pr`, `repository: owner/repository`,
`base_branch: main`. The integration branch/worktree is coordinator control only.
The grouping `epic` does not replace original source identities. Each story `id`
is its unchanged story_plan key; its `source` records the original `spec_folder`,
`story_id`, `story_key`, zero-based `position`, boolean `spec_checkpoint` and
`done_checkpoint`, and `files` entries containing `path` and LF-normalized
`sha256` for committed SPEC.md and stories.yaml. Existing spec_path/spec_revision
pin the exact approved individual story file.
Optional per-story `independent_of_pending` is boolean and defaults to false.
When true, `concurrency_approval_ref` must be a nonempty reference to reviewed
permission. Both ready_pairs reporting and actual concurrent claim admission require both
stories to record this independence, in addition to dependency and path/domain checks. These fields
record inspected source permission; they do not create it.


Use story_plan.py's parser/resolver, never a looser duplicate YAML parser. Each selected folder must contain exactly one story entry; preserve its original
position/checkpoints. Multi-entry continuation is unsupported. Full canonical
repository-relative folder plus original source ID is authority; reject case/path
aliases, escaping symlinks, ambiguous/prefix-colliding IDs and basename-derived
state/report collisions. Multiple explicitly planned folders are supported. Source
files/specs must already be committed on qualified main. Unresolved approval,
checkpoint continuation or dependency evidence blocks admission. No new source
status/dependency fields are added to stories.yaml.

Protect SPEC.md, stories.yaml, .memlog.md, RETROSPECTIVE.md, aggregate spec reports,
epic anchors/reports, global ledgers and workflow/configuration. Workers require
exact own story spec/state/report ownership and may not own sibling bookkeeping.
A copied parallel_run_id alone never bypasses registered inherited-base provenance.

### Claim, publication and custody delta

Schema-2 `claim` additionally supplies `--expected-head SHA`, the refreshed
qualified origin/main revision and exact clean worker HEAD. Plan base must be its
ancestor and pins unchanged. Operational fetch/CI qualification is still required.
Dependencies need verified actual main merges; open PRs, branch CI and done markers
are insufficient. Workers never branch from coordinator control HEAD or stack
unmerged prerequisite code.

Workers reuse the existing per-story story-PR pipeline and publication validators,
including immutable publication_identity_json and durable publication_operation_json.
This is the explicit exception to worker Phase 8/9 publication prohibition and the
sequential reference's fresh-only scope. Preserve per-story delivery/closeout
wrappers, operational CI/review/Preview/authorization gates;
aggregate trace/reconcile/archive/retrospective and ledger remain coordinator-only.

Submission retains worker evidence and adds provider-observed publication bound
to repository, immutable PR number/URL, branch, main base and actual candidate head,
with immutable observation reference and the existing pr_strategy publish snapshot.
Accepted submission is `pr-ready`, never integrated. Before merge custody the same
owner may resubmit a fixed candidate on the same PR identity; stale head receipts
are invalidated. No replacement PR or automatic fixer authority is created.

The coordinator prepares repository-wide durable merge custody before invoking
the existing authorized provider merge route. Preparation requires exact candidate,
refreshed expected main, existing merge validators and quiescent writer evidence;
it freezes worker/fixer mutations. Observation must reuse that intent and bind
actual provider-merged facts to a Git commit whose exact ordered parents are
`[prepared_main, prepared_candidate]`, reachable on qualified main. Open/unknown
outcomes, wrong identity or changed head/base retain custody and require
reconciliation. A timeout never permits a second blind merge request.

Combined verify evidence targets exact current qualified main Q, includes the
stored merge/candidate ancestry and real checks/independent review. Moving main
invalidates Q evidence. Only verified integration releases reservations/custody.
Finalize requires every required claim integrated with real main ancestry and all
exact-head final/trace/reconcile/retro/delivery obligations. No final epic product
PR is created. Any closeout artifact publication follows existing separate gates.

### Operational boundary

No product source adapters are created by this contract. At the tooling planning
checkpoint, 35.6/35.7 were blocked for enrollment. Current product source
qualification, approved amendments and dependency interpretation belong to the
coordinator. Historical proposed identities and preparation requirements are not
current pins, claim authority or product approval; obtain current reviewed source
and ownership evidence before admission.
Auto-BMAD has no customize.toml surface for these step changes: retain the existing
project extension/mirrors without invented configuration or global modifications.

### Coordinator integration of a submitted UI candidate

Use `submit-integrated --run RUN --owner OWNER --story KEY --evidence FILE` from
the qualified controller with the same `--repo` as other schema-2 commands.
This operation records an already observed publication. It grants no push,
merge, deployment or worker authority. Ordinary worker submit stays unchanged.

The initial claim must be blocked and unsubmitted. Preserve its registered
branch, generation and clean checkpoint. Use a separate clean registered
`codex/` integration checkout. The result must have exactly two ordered parents,
the prior public PR head and current qualified main. The worker must retain
the prior head and assignment base. Compare the original PR delta against its
merge base and the result against current main. Require identical path sets,
unchanged submitted content except explicitly reconciled two-sided test
changes, and no protected workflow edits. Review each such test for preserved
functional coverage. Product overlaps require separate resolution.

Use the schema-2 submission evidence with the original worker identity and
base, result-bound checks, independent High review, actual build route and
High `integration` route including `critical-conflict`. Supply the following
additional evidence.

- `integrator` contains absolute `worktree`, local `branch`, `worker_head`,
  `main`, exact sorted `reconciled_tests` and `prior_publication`. The latter
  contains `repository`, `pr_number`, `pr_url`, `head_branch`, `base_branch`,
  `head` and `observation_ref`. The published branch stays the existing PR
  branch. Verify both observations independently with the provider.
- `quiescence` uses the merge evidence format and includes the stopped worker,
  Coordinator as integration writer and every delegate. Refresh at merge
  preparation. The independent reviewer must be absent from both the submitted
  and refreshed writer inventories, including delegated conflict fixers.
  The controller checks identities and supplied evidence,
  while the Coordinator verifies actual writer state.

If main advances before merge intent, a fresh submission may supersede a
PR-ready integrated result with the prior result as first parent, advanced
main as second parent, unchanged worker checkpoint and new evidence. The
controller retains earlier evidence. Merge preparation, observation and
post-merge verification check both checkout identities. Existing Preview OK,
agent-fix, merge authorization, exact provider parents and final checks apply.

### Exact schema-2 command/payload additions

```text
python -I -B "<controller>/.agents/skills/auto-bmad/scripts/parallel_run.py" --repo <control-root> claim --run <run> --owner <owner> --story <canonical-key> --worker <worker> --branch <branch> --worktree <worker-root> --expected-head <qualified-main-sha>
python -I -B "<controller>/.agents/skills/auto-bmad/scripts/parallel_run.py" --repo <control-root> prepare-pr-merge --run <run> --owner <owner> --story <canonical-key> --expected-head <candidate-sha> --expected-main <qualified-main-sha> --evidence <absolute-evidence.json>
python -I -B "<controller>/.agents/skills/auto-bmad/scripts/parallel_run.py" --repo <control-root> observe-pr-merge --run <run> --owner <owner> --story <canonical-key> --request <absolute-observation.json>
```

These are templates, not commands to launch a product pilot. Retain exact actual
identities and native command receipts. Schema 2 refuses schema-1 `integrate`,
`repair`, `amend-blocked` and `finalize-exceptions`; do not route around refusal.

Submit publication is the existing `pr_strategy.py publish` observation plus
`repository`, integer `pr_number`, `pr_url`, `head_branch`, `base_branch: main`,
`head` equal to result_sha, `observation_ref`, and boolean `visible_ui`.
Preparation evidence contains exactly:

```json
{
  "schema_version": 2,
  "run_id": "ACTUAL_RUN",
  "story_id": "ACTUAL_CANONICAL_KEY",
  "worker": "ACTUAL_WORKER",
  "generation": 1,
  "request_id": "ONCE_CREATED_TOKEN",
  "publication": {},
  "quiescence": {
    "complete_writer_inventory": true,
    "writers": [{"identity": "ACTUAL_WORKER", "state": "stopped", "evidence_ref": "ACTUAL_TERMINAL_STATUS"}]
  }
}
```

`publication` must contain the current actual publication plus every existing
pr_strategy merge gate field; the empty object above is a placeholder, never
valid evidence. Inventory every writer/fixer, including the claim worker. A
quiescence attestation must be independently inspected and remain true while
custody is held. Do not fabricate human approval or provider observations.

Observation request contains exactly `schema_version: 2`, `request_id`, `run_id`,
`story_id`, `generation`, `repository`, integer `pr_number`, `pr_url`, `head_branch`,
`base_branch: main`, `head_sha` (prepared candidate), `merged: true`, `merge_sha`,
`observation_ref`, and `qualified_main_sha` (refreshed origin/main). Bind the same
token/generation/identity; inspect provider facts independently. Combined verify
and finalize retain the existing combined evidence shape with schema_version 2
and integration_sha equal to exact current qualified origin/main.

The bounded schema-2 source route accepts exactly one story entry per selected
folder (up to two explicitly planned folders). Terminal done_checkpoint is
preserved: stop after the own PR, retain pending status until verified main merge.
Unfulfilled spec_checkpoint approval and multi-entry continuation fail closed;
no new checkpoint scheduler or source flag rewrite is introduced.

### Exact migration assignment for retained numbering records

Use this optional route only for one schema-2 story when the integrator has
confirmed that specific historical migration labels no longer represent an
active numbering operation. A matching filename, an idle checkout or an old
permission alone is insufficient. Leave the existing plans and claims intact.

1. Reconcile the ordered migration queue, including approved files outside main.
   Obtain the holders’ actual numbering dispositions, confirm no competing or
   queued writer, and verify an independently provisioned synthetic fixture.
   Keep the evidence private. The controller checks identities and Git state.
   The integrator and independent reviewer verify the underlying evidence.
2. Keep `schema:migrations` and exactly one new literal path under
   `supabase/migrations/`. Declare the real isolated fixture domain in place
   of the shared fixture only if the work actually uses that isolated resource.
   Include every relevant reservation row unchanged. Retain the normal module,
   capacity, concurrent independence and review requirements.
3. Add a top-level `migration_assignment` to the private plan with the exact
   `parent` commit on main, `path`, `worker`, `branch`, absolute `worktree`,
   `fixture` (the declared `resource:isolated-…` identity) and `dispositions`.
   Each disposition contains `reservation` (the controller’s canonical digest
   of the complete row), `head` (its registered checkout commit) and
   `evidence` (the verified receipt reference). Reconcile distinct rows across
   nonfinalized runs. Only the exact reviewed numbering conflicts can clear.
4. Before initial issuance, use the existing protocol store and separate
   qualified controller. Align the clean registered integration and worker
   checkouts to the proposed parent. Set both plan base and parent to that
   commit. Use a clean controller checkout outside all active assignments.
   Run `preview-numbering --owner <coordinator> --plan <private-plan>`
   with the normal controller and integration arguments. Resolve any refusal
   before proposing a digest. A successful preview does not reserve capacity.
   The integrator and reviewer independently compute the controller’s
   `digest` of the complete plan with `base_sha` set to `parent`. Issue only
   that lowercase digest and LF in `.codex/migration-assignments/<version>.sha256`
   through a separately authorized protected-main change. The file must be
   new and the only change against the first parent. Never publish the private
   plan or treat a locally created file as approval.
5. Set only `base_sha` to the resulting protected commit. Use ordinary plan,
   init and claim with that exact current main. Preserve this base through
   submission and merge preparation. Drift requires stopping for reconciliation.
   Only the assigned worker can submit. The controller compares the submitted
   migration tree to integrated main at verification. A failure grants no
   integration credit, reassignment, recovery shortcut or production authority.

### Recover a numbered run before its first claim

Use this route only when a numbered schema-2 run was initialized but never
claimed. The same coordinator retains the run, worker, story, fixture, checkout
identities and approved scope. Keep the existing protected file and the original
plan. A successful preview provides a proposed digest only.

1. Fetch main. Verify the approved source and the actual queue, including pending
   migrations outside main. Review independence against each pending assignment
   and record the decision in `concurrency_approval_ref` before setting
   `independent_of_pending` to true. A reference records permission. The
   integrator and reviewer must verify the decision and its scope themselves.
   Use `replace-unclaimed:<old-plan-hash>:<anchor-commit>:<review-reference>`
   as the complete reference. The protected digest binds both full hashes and
   the nonempty permission reference.
2. Pin the stored plan hash and the clean integration commit containing the run
   anchor and epic test design. Preserve that commit. Align the clean worker
   checkout to qualified main. Prepare a private successor plan with a fresh
   forward version, matching SQL path and both `base_sha` and
   `migration_assignment.parent` equal to that main commit.
3. From the separate qualified controller, run the preview below. Stop on any
   refusal. Independently check the digest and obtain separate authorization for
   the sole new protected file as in step 4 above. A preview reserves nothing.
4. After protected integration, fetch and verify the exact first parent, sole
   file and digest. Change only the successor plan’s `base_sha` to the new
   protected commit. Fast-forward the clean worker to that commit. Merge that
   commit locally into the coordinator branch with the old anchor commit as
   first parent and the approved main commit as second parent. Preserve only
   the unchanged epic anchor and test design as local differences.
   Stop on conflict, unexpected changes or another main update.
5. Run the replacement below with the same original hash and anchor. The
   controller rechecks admission inside the write transaction. Prior use,
   changed ownership, a concurrent claim or stale evidence must stop replacement.
   Verify the audit receipt and status before a separate normal claim. Leave
   the integration checkout clean at the recorded `integration_head` through
   the first claim so the approved checkpoint stays in place. Keep
   main stable through submission and merge preparation. Never reset a run or
   edit the shared store by hand.

```text
python -I -B <controller>/parallel_run.py --repo <integration> preview-unclaimed --owner <coordinator> --run <run> --expected-plan-hash <old-hash> --anchor <old-commit> --plan <private-plan>
python -I -B <controller>/parallel_run.py --repo <integration> replace-unclaimed --owner <coordinator> --run <run> --expected-plan-hash <old-hash> --anchor <old-commit> --plan <private-plan>
```

### Correct a blocked numbered story before the first edit

Before a numbered proposal, declare the exact selected outputs under the
story’s own evidence directory. The controller checks declared artifacts
against the protected resolver. Phase selection and verification still
belong to the story workflow.

Use this route only for a generation 1 worker blocked on the old flat
`atdd-checklist-<spec-stem>.md` allocation after a recorded unclaimed
replacement. The coordinator, worker, branches, worktrees and epic design
must stay the same. Keep every writer stopped through recovery. A result,
publication, later generation or worker delta disqualifies this operation.

1. Verify the stopped worker at its claimed base, the coordinator at the
   recorded integration head and the original epic anchor. Preserve all three
   commits. Review current protected main, migration order and isolation.
   Replace the obsolete checklist in the private plan with the two exact
   files `atdd-checklist.md` and `automation-summary.md` under
   `_bmad-output/test-artifacts/<story-key>/`. Use a fresh integrator-issued
   forward version for the same migration. Set the proposed parent and
   `base_sha` to current main. Preserve all product scope, checks and rights.

   Before independent review, use the separate qualified controller to check
   the proposed plan against the existing stopped claim. Supply the same
   private request described below with only the `review` field omitted.
   Bind the original plan hash, block reason, assignment and complete stopped
   writer evidence from retained receipts. Missing evidence stops the check.

   ```text
   python -I -B "<controller>/.agents/skills/auto-bmad/scripts/parallel_run.py" --repo "<integration>" inventory-tea-correction --owner <coordinator> --run <run> --expected-plan-hash <blocked-plan-hash> --anchor <original-epic-anchor> --plan <private-plan> --request <inventory-request>
   ```

   The inventory reads one existing rollback-journal store in SQLite read-only
   mode with query-only enforcement. A WAL header, recovery sidecar, unknown
   ownership, active assigned writer, fixture conflict or stale input causes
   refusal. It runs no bootstrap, repair, status transaction, claim change or
   worker launch. It suppresses controller bytecode writes. Success returns
   `state=inventory`, `reserved=false`, the qualified revision, generation and
   claim state, checked fingerprints and conflict and downstream record facts.
   It exposes no plan contents or other owners. This snapshot grants no rights
   and cannot replace independent review or the fresh preview in step 2.

2. Independently review the assignment digest and request below. Run
   `preview-tea-correction` from the separate qualified controller with both
   original checkouts at their stopped checkpoints. Verify the proposed
   digest, owner and main. Preview grants no writes or reservation.
3. Obtain separate authorization for the sole new protected assignment file.
   Verify the exact first parent, one-file diff, digest and current main.
   Change only `base_sha` in the private proposal to that approved commit.
   With the writers stopped, fast-forward the clean worker to that commit.
   On the integration branch merge with
   the previous integration head as first parent and the approved commit as
   second parent. Retain only the unchanged epic anchor and test design.
   Stop on drift or conflict.
4. Recheck stopped writers and run `correct-blocked-tea` with the same
   request. Check the returned assignment, append-only amendment and
   generation 2 status before resuming the original worker. If the result
   is uncertain, reconcile the audit and Git checkpoints before acting.
   Do not issue another claim or restore an older plan by hand.
5. The original worker verifies a fresh generation 2 heartbeat, pins the new
   native assignment and uses the [story TEA route](development-completion-policy.md#story-scoped-tea-dispatch)
   for each selected phase. Keep main stable through submission and merge
   preparation. All original development and release requirements still apply.

Use a private request with integer `schema_version` and `expected_generation`
both equal to 1. Include `request_id`, `run_id`, `story_id`, `owner`, `worker`,
`expected_plan_hash`, `expected_integration_sha`, `checkpoint_sha`,
`scope_approval_ref`, `recovery_tool_sha256` and `quiescence` as defined for
blocked amendments above. Bind the original stopped worker checkpoint and
include every writer. Verify external permission and actual writer status
independently. Set `assignment_digest` to the canonical proposed plan hash
with its base set to the proposed parent. The independent `review` requires
`approved: true`, a distinct `reviewer`, `commit` equal to that parent,
`effort: high` and an empty `unresolved` array.

Confirm that the specific blocker is the obsolete evidence allocation.
Set `expected_block_reason_sha256` to the lowercase SHA-256 of the stored
block reason encoded as UTF-8 without trimming or appending a newline.
A changed reason requires fresh review. Check the entire worker evidence
directory for uncommitted changes, including ignored files. Preserve any
unexpected content and resolve it with its owner before continuing.

```text
python -I -B <controller>/parallel_run.py --repo <integration> preview-tea-correction --owner <coordinator> --run <run> --expected-plan-hash <blocked-plan-hash> --anchor <original-epic-anchor> --plan <private-plan> --request <request>
python -I -B <controller>/parallel_run.py --repo <integration> correct-blocked-tea --owner <coordinator> --run <run> --expected-plan-hash <blocked-plan-hash> --anchor <original-epic-anchor> --plan <private-plan> --request <request>
```

## Failure-only reporter integration on the f0 lineage (2026-11-05)

Owner-approved process continuation selectively reuses the reviewed PR1388773
failure reporter in the ordinary current admission guard. This is reusable
observability for the NEXT instrumented refusal, not a Git fix, materially
discriminating causal experiment or recovery of historical f0's unlogged code.
Original f0 qualification failed Windows0 before test collection; Ubuntu52 and
Windows1-26 successes do not qualify Windows coverage or either skipped core.

At each of the three existing binding phases, keep exactly one original
`git diff --quiet <captured HEAD>` with unchanged argv, environment, inherited
streams, PATH executable resolution and no added timeout. No new diagnostic
Git/index/stat/version/executable operation precedes that predicate. Only retain
its integer returncode; on zero, no reporter query/read/output runs and original
guards continue. On nonzero, reporting is failure-only and the static fatal
refusal is unconditional. The exact Git returncode is a metadata fact, separate
from the Python guard's fatal exit1; capture success/empty/exception/timeout cannot
mask or replace it. Added imports/definitions do not prove timing equivalence.

The reused reporter emits one bounded safe JSON line in native job logs, with
immutable actual checkout SHA, fixed phase/cell, original integer code,
allowlist state and bounded name/status comparisons. It uses only the fixed
postfailure tracked ls-tree, cached HEAD/index and index/worktree queries with
reviewed no-optional-locks/no-pager/no-replace-objects/no-lazy-fetch and comparison
no-ext-diff/no-textconv/no-renames flags. Preserve the six-second total deadline,
2MiB allowlist/256KiB comparison input caps,16 display rows,32KiB safe output cap,
full-capture parser/path allowlist, bounded waits and daemon/descriptor ownership.
No raw query stdout/stderr, payload, arbitrary path, configuration, URL or token
is added to reporting. Native original streams stay inherited. Failure metadata
is best effort; failed/late/partial capture is not complete evidence.

Later observations are AFTER_ORIGINAL_NONZERO_NON_ATOMIC and cause remains
UNKNOWN. They cannot reconstruct original changed paths atomically, recover its
before-index state, attribute an actor or prove cause. No index-byte observer,
Trace2, config/filter/pin change, cleanup, refresh or repeated quiet is introduced.
Code other than1 or a different later pattern conditionally narrows only that
future observation. Git1/later-empty repeats the already known PR138 pattern;
no refusal provides zero causal information gain. Neither is a repair claim.

Root binds reviewed source/tree to actual executor checkout/tree, base,
run/job/attempt and fixed cell. Retain actual PR synthetic merge identity and
identical-tree/ancestry proof separately from candidate source. Frozen routine
and adaptation hashes bind observer-tool provenance; existing Python/checkout
Git version logs do not attest original PATH-resolved binary bytes/hash/build.

Only the reporter component, necessary threading/time imports and literal phase
plumbing are consumed in one f0-descendant lineage. Root records consumed versus
remaining frozen PR138 index-observer/comparator work. Preserve its branch,
evidence and reservations; no wholesale import, duplicate later integration,
automatic PR138 close, merge or claim transfer follows. New overlap/conflict or
remaining-scope disposition needs fresh reconciliation.

Validation order is bounded local targeted/source controls, independent High
source review, then ONE newly approved publication/automatic set containing
ordinary CI with full unchanged hosted unit plus3admission+2core when dependencies
pass and all applicable existing required gates. No local full suite, manual
diagnostic/E09 dispatch or rerun. Stop after that set regardless outcome; preserve
first failures and all35.6/35.7/live-adoption/merge/deployment holds. Actual normal
first-clean gates may earn exact-source evidence, never cause, historical repair
or automatic hold release. Current E09 mode/jobs/observer, ci.yml, cold four,
tests/readers/helpers, dependencies and PRIMARY remain unchanged.

## CRM committed protocol-quarantine proof

The fixed-run private recovery amendment of 2026-11-20 adds an executable custody
alternative only for `e35-6-20261102` / `spec-design-35-6-35-6`. Its development and
qualification authority never permits another cold transfer. Only the committed audit may be verified.

For runtime admission, `quiescence.kind = committed-protocol-quarantine` adds
`cold_request_id` and `cold_request_digest` to the existing coordinator,
attestation, complete-writer inventory and evidence fields. The referenced
writer evidence retains the ordinary strict shape and actual current worker /
delegate closure. It cannot describe OLD or the retired successor as stopped
based on an unavailable scheduler record.

The runtime validator reads the single append-only `coordinator_successions` row
from the same transaction used for its own admission. It binds the exact cold
request/digest, original and resulting native snapshots, original plan and
byte-preserving publication-state reassessment, qualified cold-tool source,
committed protocol receipt and unchanged current generation-1 assignment.
Missing, altered, wrong-run or stale proof refuses. Source and external evidence
are captured and independently rechecked immediately before compare-and-swap.
The ordinary stopped-quiescence request shape remains available.

The closed historical cold proof recorded scheduler state `UNKNOWN` and distinct old /
installed workflow pins. The one-off command is retired. Current owner checks reject the retired old
assignment. The subsequent runtime transition increments the existing claim to
generation 2 through its existing audit and request/review gates. Old generation
validation continues through the generic helper. The proof neither releases
unrelated reservations nor resolves their ownership classifications.

Current boot, named actor/command/handle observations and independently reviewed
exact requests are real execution inputs. Synthetic adapter fixtures establish
code behavior only. Runtime tests, applicable Preview OK, PR qualification and
release validation retain their recorded requirements.

## Active Jobs schema-1 successor checkpoint

`adopt-active-jobs-successor --owner <recorded-owner> --run <recorded-run>
--story <recorded-story> --request <reviewed-json>` is a one-time, pinned tooling
operation for the retained generation-3 Active Jobs awaiting-verification claim.
It is **not** a generic repair/merge waiver, a claim replacement, worker release,
verification, finalization or permission to operate a real assignment. Tooling
publication/integration and a subsequent exact operational authorization remain
separate decisions. The generic `repair` merge/path guards are unchanged.

The original plan digest, run/story, generation, base, submitted result and native
integration checkpoint are committed constants. Coordinator/worker identities
come from the authenticated retained plan and registered claim, not a new identity
in the request. The source is exactly `3667d38e80930f40301d7239ad49e41f75487254`,
tree `f11de7ab5b4bcf4aea02a406a2a85063cda7c769`. No alternate source is supported.

Prepare the successor **outside this command**, only with separate Git/custody
authority. Its exact ordered parents must be the original native integration,
then the independently qualified current protected main, then that source. Main
must descend from protected `438de827143917498fc64d02444b7295b0aae6b3`. Changes
since that baseline are confined to this repair's two controller mirrors, two
targeted test mirrors and this contract. Unrelated later main changes refuse;
this command does not silently rebase or resolve them. This allows delivery of
the reviewed controller on main without an impossible pre-delivery-main pin.

The full successor tree is checked as an exact overlay of the pinned source
delta from c800 onto **current main**, retaining all other main files, including
the exact protected migration-assignment blob. A changed overlay preimage,
missing assignment, unexpected file/mode, extra parent or symlink/submodule
change refuses. The three historical epic/test-artifact carry files must match
the native checkpoint; they do not become worker-owned paths. Only these exact
additional paths are appended to the otherwise byte-preserved plan:

- `playwright.config.ts`
- `tests/e2e/dashboard/playwright.config.ts`
- `tests/support/dashboard-active-jobs-browser.ts`

The request binds schema1, a unique request ID, the recorded run/story/owner and
worker, exact generation/plan/checkpoint, source SHA/tree, current-main/tooling
SHA and executable digest, the exact additions, scope-approval reference/reason,
hashed qualified-main CI and stopped-writer artifacts, and an independent High
review of the exact successor. The CI artifact uses the existing check format
and includes all seven applicable normal jobs. The complete writer inventory
uses the existing final-writer format, binding the original plan and proposed
checkpoint, covering the coordinator, assigned worker, previous reviewers and
all subsequent authors/verifiers with terminal source references. The adoption
reviewer must be outside that entire roster. Evidence is an independently
reviewed attestation, not automatic proof of scheduler state or external grants.

The qualified, clean separate maintenance controller remains mandatory. The
registered integration branch must already equal the reviewed successor; the
stopped worker branch remains at the submitted result. No prepared repository
journal, existing verification or previous successor is admitted. Existing
legacy/resource checks remain enforced. Exact case-insensitive file/prefix
overlaps for the three additions against other active claims/shared paths and
retained reservations are reported in the audit response. Consistent with the
existing contract, cross-checkout path overlap alone is not a new global lock
or authority transfer; actual shared-resource conflicts still refuse.

Immediately before compare-and-swap, checkout/main identities, clean state and
hashed artifact bytes are rechecked. One transaction appends an immutable
`active_jobs_successors` audit and updates only the plan's three additions and
claim integration checkpoint. The original journal, result/evidence, generation,
base, owner, branch and claim state are preserved. Transactional failure rolls
back all these changes; duplicate requests refuse. The command performs read-only
Git validation, with no Git mutation, provider, test, service, fixture or worker
operation.

State remains `awaiting-verification`. Original story checks, exact-head
independent review and final checks retain their ordinary validators. Historical
RLS/browser receipts are evidence for their recorded SHAs only. They are never
relabeled as successor passes. This repair's local tests cover read-only tree
validation and synthetic refusals/rollback; they do not exercise successful live
adoption. All 16 targeted cases live directly in the already-enrolled
`test_parallel_run.py` mirrors, so the existing Claims, recovery and integration
CI step discovers them without a workflow edit. Focused local execution is not
a claim that the full enrolled module or hosted qualification has run.
