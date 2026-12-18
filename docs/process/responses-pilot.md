# Responses pilot for draft [#203](https://github.com/rthunborg/Kopplas/pull/203)

Keep the draft disposable. Never mark it ready or merge it. Apply this controller
patch only to a separate trusted checkout of
`4ed0aefb06cf2e3075ac3d3aad1a8402529edb55`. The draft branch
`codex/agent-fix-responses-pilot` contains only the added help file at
`b7343a6896fbcc7562816d7b0068339330583c3e`. Any other head stops this pilot.

## Offline rehearsal

Run `node --test scripts/pr-feedback/responses-pilot.test.mjs` with Node 24.
The test replays a created PR conversation comment with the real draft identifiers
and file bytes. The event, permission, reservation, API response, checks and
expected-head publication are local fixtures. There is no live runner or token
lookup. The owner uses the existing **agent-fix** label and an ordinary comment.
The only permitted feedback for this rehearsal is

> Please change “documantation” to “documentation” in docs/help/responses-pilot.md.

Do not post it on the owner's behalf. The controller checks the sender and
current commenter, write access, age, original text, label, draft, repository,
base, head and complete diff twice. Only one exact spelling correction can pass.
A dry run returns the PR, input head, feedback ID, file and status without
notification. A mock commit returns a candidate link with CI and review pending.
No review request, CI success, App journal or delivery is simulated as real.

GitHub [issue_comment](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment)
uses the default branch. The main workflow excludes drafts. Neither a comment
on this draft nor dispatching an unmerged definition exercises this controller.
Do not change the main workflow, switch a secret, enable another trigger or
relax the draft gate. Edited comments, inline reviews, scheduled polling,
automatic CI follow-up and reviewer notifications are outside this rehearsal.

## Before one billed dry run

1. Review the trusted controller commit, exact payload and credential route with
   the owner. Confirm the model ID is available for Responses in the intended
   project and approve one request and its cost. Provision a separate restricted
   project credential via a secret manager only after approval. Never reuse
   the repository key or pass credentials via chat, command arguments or files.
2. After owner confirmation and their comment, a trusted GitHub reader must pin
   its ID, verify the event against the live issue and fetch current permission,
   PR and entire diff at the pinned head. Restrict the reader to read access.
   Reject partial data, renames, missing mode or mismatched blob. Reserve once
   atomically in durable trusted storage by PR and head before billing. A failed
   or ambiguous request consumes that reservation. The test uses in-memory state.
3. Wire the isolated transport to POST only to https://api.openai.com/v1/responses
   with the dedicated credential added as a bearer header by the transport.
   No GitHub token, branch checkout, environment dump or other source goes to
   the model. The JSON input is the quoted comment, path and three-line fixture.
   The request uses gpt-6.3-astra, store=false, no tools, strict structured
   output and at most 1024 output tokens. Disable retries and redirects.
4. Keep publication absent. Validate the returned before/after replacement,
   run checks in a fresh credential-free environment and inspect the dry-run
   report. Real adapters are deliberately unwired. A later write needs separate
   review, a fresh reservation plan, trusted publisher with atomic
   expectedHeadOid, exact-head CI and actual reporting under
   [the existing policy](pr-feedback-remediation.md) and [docs/process/mvp.md](mvp.md).
