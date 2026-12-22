# Responses feedback proposals

This optional replacement starts disabled. Keep `PR_FIX_ENABLED=false`, the #203
pilot variable absent and `RESPONSES_FIX_TARGET` absent. Leave the legacy fixer
and #203 untouched. Merging this draft would neither enable a model call nor
authorize publication. The Windows API smoke and the cancelled pilot supply
no hosted evidence for this workflow.

## Supported feedback

Use a fresh, open, non-draft, same-repository owner PR labelled `agent-fix`.
Its sole commit must have current protected main as its only parent, with
one regular README.md or docs/help/*.md addition or modification. Use a
lowercase, hyphenated help filename and a simple codex/ branch. The existing
feedback policy still applies. Only the original unedited owner issue comment
is eligible. Use one of these forms with the actual line, path and full SHA.

```text
Please proofread line 3 in docs/help/feedback-example.md at <head>.
Please shorten line 3 in docs/help/feedback-example.md at <head>.
```

The owner reviews the selected public sentence **before** permitting transfer.
It must contain no personal, confidential or sensitive material. Only that
sentence and the operation go into the model input. The grammar and denial
list reduce exposure but cannot classify the meaning of arbitrary prose.
Skip unknown or sensitive requests. The first scope covers a one-letter
correction, adjacent letter swap or deletion of one redundant word.
Review meaning manually. Code changes, security tasks, arbitrary instructions,
other reviews and automatic queue processing stay outside this scope.

## First use requires separate authorization

1. Integrate the reviewed workflow through normal protected main checks.
   Recheck the integrated SHA, model, action pins and clean queue. Prove the
   PR is new with no prior paid attempt or legacy journal. Reject missing,
   deleted or ambiguous history. The workflow rejects a second visible dispatch
   for the PR, pagination and 100 or more workflow runs. Retained history cannot
   prove that no administrator deleted a run.
2. Before setting any switch, verify two dedicated environments
   `responses-fix-model` and `responses-fix-release`. Require selected branch
   main only, no tags, Rasmus as required reviewer and no administrator bypass.
   The owner may be both dispatcher and reviewer. This supplies no independent
   second person. If these protections cannot be enforced, leave it off.
   [GitHub environment rules](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments)
   retain reviewer approval with `deployment: false`. Use no custom deployment
   rules, inherited secret names, debug logging or shared credentials.
3. After separate approval for one call, set repository variable
   `RESPONSES_FIX_TARGET` to `mainSHA:prNumber:headSHA:commentID`.
   Manually dispatch Responses feedback proposal on main with the matching
   three string inputs. Clear the variable when queued. Variables are snapshots.
   Clearing the variable alone does **not** revoke an admitted run.
4. At the model review, verify the live SHA, run ID and attempt 1, actor,
   original comment, opted-in head, selected sentence, plan and request digests.
   Recompute the request with the reviewed `requestFor` and `digest` functions
   offline. Do not approve any other pending run. Only after these checks,
   supply the one-run model secrets below and approve this job.
5. The validator rereads GitHub independently. Check the exact proposed text,
   meaning, file SHA-256 and proposal digest in its public summary. Recheck
   the live head and current main. If accepted, set only `RELEASE_PERMIT` in
   the release environment to `runID:headSHA:proposalDigest` and approve that
   review. This clears a proposal for human handoff only. The workflow has no
   write token, push, comment or merge path.

## Credential handling and stop

- Use a new restricted project key for Responses creation and the approved
  model only. No account-wide key, App token, tools or other endpoints.
  Use an isolated project with budget monitoring. The request uses
  [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
  no tools, `store: false`, a 1,024 output-token limit and one 30-second POST.
  Review provider retention and charges separately.
- Enter `RESPONSES_FIX_KEY` and `MODEL_PERMIT` through the protected model
  environment only. The latter is `runID:planDigest:requestDigest:keyDigest`.
  Compute the last field privately as lowercase SHA-256 over the exact UTF-8
  key without newline. Never use a key in a command argument, chat, source
  file, repository variable, log or PR. The model step gets no GitHub token.
  Its preceding read step uses a separate read-only credential.
- Treat approval as spent even on timeout or cancellation. The static
  reservation artifact is per run, with seven-day retention. It contains no
  request or response. Never retry. Revoke the key promptly, remove both
  model secrets and the release permit, check usage, cancel pending jobs
  and confirm all switches are off. Apply the same stop procedure on drift,
  ambiguous history, unsafe content or failed checks.
- For an independently approved real update, a human must recheck the full
  binding, apply only the validated one-line edit on the pinned head, verify
  the resulting file digest, and use the normal expected-head PR process.
  Preserve normal CI, status reporting and any required review. Stop on
  drift. Roll back a published edit by reviewed revert. Re-enabling the old
  fixer is a separate decision.

## Disposable end-to-end proposal

After integration and separate approval, create one new disposable branch
`codex/responses-feedback-example` on the exact qualified main, with only
`docs/help/feedback-example.md` containing these 48 UTF-8 bytes with final LF.

```text
# Feedback sample

Open the documantation page.
```

Use one non-draft fixture PR with the label and proofread comment above.
Record the actual PR, parent, commit, file, comment and run identifiers
before approval. Branch creation and normal PR CI/Preview effects require
their own authorization. Never substitute #203. The expected input blob is
`ba6e27f8d67cc7a07676352b5dc0c5f25475aed1` and the request digest is
`085f540fdc4c3ce2dede611dc98f58a11a219b6b4197a9e34f07d32dcac5cd89`.
Expect only “documentation” in place of “documantation” and full file
SHA-256 `dfcb2e2b8921120276422c4ed6fd943052a4069c6f03bbc8b3d0c154e4d4e08a`.
Stop at the protected proposal handoff. No publication or merge. Verify no ref
change and record actual usage and cleanup. Close only with separate authority.

Offline checks run with `node --test scripts/pr-feedback/responses*.test.mjs`.
The unit suite also enrolls the workflow boundary and inert mocks.
