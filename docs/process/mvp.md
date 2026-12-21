# Kopplas MVP operating policy

Owner decision effective 15 December 2026 until changed. Read on every launch, resume and delegation. This policy supersedes conflicting development order, reservation, screenshot and verification instructions in earlier plans and templates. Preserve historical evidence and actual failures. Follow platform rules and existing review, merge, resource and deployment authority.

## Decide by behavior

Use **Strict** only for money, VAT, ROT, Grön Teknik, RLS, company isolation, permissions, login, password recovery, invitations, production database migrations and work risking customer-data loss or corruption. Run full applicable tests and verify the actual target. Preserve runtime validation and negative cases. In mixed suites keep every Strict assertion. Treat failed or unavailable Strict checks as blockers. A skipped case provides no evidence.

For each production migration confirm the destination, exact pending version and digest. Require an additive change and a fresh verified restorable backup covering the affected schemas before each file. Apply one version at a time. Verify the resulting ledger, objects, permissions and applicable behavior before continuing. Stop on mismatch or uncertainty.

For **Fast** work run build, lint, type checking and non-UI tests. Demonstrate one happy path for changed non-UI behavior. UI alone requires no automated UI check, screenshot, visual receipt or happy-path test. Keep functional Strict coverage even when exercised through a browser. Use one [Known issues list](../known-issues.md) for non-Strict defects. Keep Strict failures out of that deferral path.

GitHub requires `verify`, `db` and `recovery-storage-loader`. The first includes the build and every selected Strict browser result. Fast-only changes recognized by the classifier skip browser jobs. Unknown or mixed effects take the broader functional route. Use the [exact-SHA checkpoint](../quality/ci.md) with `--release-validation true` for the full browser suite. No skipped check earns credit.

## Develop and integrate

1. Rasmus selects the next new product slice. Keep approved scope, manifest activation and genuine technical dependencies. There is no fixed Epic 35 design sequence. Use the new design for new modules and restyle existing screens incidentally.
2. One team per module, six active teams maximum. Declare a consistent `module:<key>` in conflict domains. Use the controller’s canonical aliases for existing modules. New unmapped teams must declare their module. Use resource:<id> or runtime:<id> consistently for actual shared facilities. Never share a writable checkout, branch or index. Preserve active work, candidates, authorizations and actual shared resources.
3. Different checkouts may edit the same path or logical entry. Do not reserve files, require timed windows or handbacks, or wait for separate backlog registration. Declare intended changes for candidate validation. A path list bounds the candidate, without excluding other branches. Keep actual shared runtime and shared mutable data exclusive. Resume via the current qualified controller at a safe boundary. Never sweep live claims or replace a running controller in place.
4. One integrator reconciles shared file edits, behavioral conflicts and migration numbering daily through the normal checks and merge controls. Recheck the combined candidate. Never overwrite another team's work just because a merge is textual. Keep ordinary changes in product PRs. This policy PR is the specific exception.
5. For UI, verify the GitHub `agent-fix` label, give the owner the current Preview URL and short click steps, and obtain a simple OK for the current head before merge. The Coordinator records the actual reply, never invents it. A changed head needs a fresh OK. Feedback from eligible human comments goes through the trusted PR feedback workflow. Neither CI nor a comment grants merge or deployment permission.

## UI story references

For ordinary app actions, use [the shared Button](../../src/components/ui/Button.tsx) with the existing Inter and semantic tokens. Buttons are content-width by default (including inside stacked forms); use `fullWidth` only when the cited design state calls for it. Use one ink primary action per view, outlined secondary for alternatives, and semantic colors for state or destructive feedback rather than decorative blue. Use shared semantic field and typography tokens for new controls; when replacing a legacy control, preserve native submission, keyboard focus, accessible names, disabled/loading behavior and permissions. Migrate older screens in small batches; this introduces no test or merge gate.

Use the [Claude Design export](../design/claude-design/v1/handoff/Verksamhetssystem.dc.html) and its [component source](../design/claude-design/v1/handoff/design-system-source/) as the visual target across the working app. Apply this to existing stories, including #127 and #168, and to new UI work.

1. Before work starts on any UI story, record the exact Claude Design export location, screen, route and state in the story spec. If the screen or state is absent, say what is missing and cite the closest canonical design-system example. Add annotations only when they materially clarify the intended behavior or layout.
2. Surface material deviations or scope conflicts before implementation. Preserve approved features, accessibility, live permissions, tenant boundaries, calculation rules and data safeguards. Never substitute sample data for real records.
3. Keep planned controls visible only within the approved story, active manifest scope and the user's role. Clearly mark unimplemented actions as unavailable. Pointer or keyboard activation must give accessible Swedish feedback such as “Funktionen är inte tillgänglig ännu.” Apart from that feedback, do not change state, navigate, write data, imply success or disclose restricted information. Keep implemented actions that are ineligible in the current state distinct and respect their actual eligibility and permission rules.
4. Verify the protected Preview points to the exact current PR head. Pair it with the cited reference and short steps to reach the matching state. Ask Rasmus for his OK. Technical checks cannot supply that decision.

### Optional Agent Compare

For routine comparison, manually run [Execute Agent Compare](../../scripts/agent-compare/README.md) in GitHub Actions from protected `main` against the exact reviewed head SHA of a PR in this repository. Use normal sign-in with synthetic accounts in the isolated job and verify cleanup. This requires no Vercel sign-in or deployment.

The reviewing agent must privately open both renders before reporting a comparison. Check the app and design show the intended role, screen, state and viewport. Record material differences and any limits with the reviewed SHA. A successful job alone establishes no visual result. Keep `agent-fix`, Strict checks, provider verification and the owner's current-head Preview OK separate.

## Delivery and reporting

List non-Strict defects, preserve failed evidence, verify Strict effects and applicable Preview OK, and satisfy actual branch protection. Never treat a previous failure as a pass. Report weekly in one page with new user workflows, known issues and Preview links and steps. Keep pilot messages as drafts unless sending is expressly approved.
