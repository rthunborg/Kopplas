# One dry run on [draft #203](https://github.com/rthunborg/Kopplas/pull/203)

This is a disabled-by-default candidate. The owner reported that the Windows
test validated the correction (118 input and 54 output tokens) and that the
temporary key was revoked. That tested the API, not GitHub. Do not reuse that
key, existing environment, App credentials or any PR_FIX settings.

## Before integration

Run `node --test scripts/pr-feedback/responses*.test.mjs` with Node 24.
The tests mock GitHub and Responses. The earlier controller suite also
simulates publication. The Actions entry supplies no publisher. Review the
whole diff under [docs/process/mvp.md](mvp.md). Require separate owner
approval to integrate the disabled workflow through normal main protections.
Do not merge #203 or move it out of draft.

GitHub [issue_comment](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment)
uses the default branch. A workflow only on a feature branch cannot prove
the actual trigger. The new workflow listens only for created comments.
Existing automation still receives events and excludes drafts. Wait for the
existing feedback queue to be idle to avoid displacing pending work.

## One separately authorized trial

1. Verify the integrated main SHA, workflow and controller files, immutable
   action pins and unchanged live fixer. Verify no organization or repository
   secrets or variables share the pilot names. Under Settings → Environments
   create **responses-203** with only the selected branch main (no tags),
   a trusted required reviewer and no administrator bypass. Prefer a second
   reviewer with self-review prevented. If enforced approval is unavailable,
   stop. Leave the environment empty. Never run with debug logging.
2. Verify draft #203 still has label **agent-fix**, head
   `b7343a6896fbcc7562816d7b0068339330583c3e` on
   `codex/agent-fix-responses-pilot`, and only the original help file.
   After approval of one paid test, set Settings → Secrets and variables →
   Actions → Variables → repository variable `RESPONSES_203_CONTROLLER_SHA`
   to the reviewed **integrated main SHA**. Rasmus posts one ordinary
   conversation comment with the exact curly quotes below, without edits.

> Please change “documantation” to “documentation” in docs/help/responses-pilot.md.

3. Confirm the **Responses 203 dry run** job is waiting for review. Remove
   the repository variable to prevent new runs (queued runs use their
   original repository variable snapshot). Check the run URL's numeric
   /actions/runs/ ID, first attempt, actor, workflow path, controller SHA,
   draft and numeric comment ID from #issuecomment- on the copied comment
   link. Reject other pending deployments. Do not approve if main moved.
4. Create a fresh user-owned restricted project key with only Responses
   creation and required model request access in a separate OpenAI project.
   Allow gpt-6.3-astra. Compute the lowercase SHA-256 of the exact key locally
   without a newline, using a private Windows PowerShell terminal with
   recording off. Do not send the key or permit to chat. This prints the
   digest only.

   ```powershell
   $secret = Read-Host "New pilot key" -AsSecureString
   $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
   $hasher = [Security.Cryptography.SHA256]::Create()
   try {
     $bytes = [Text.Encoding]::UTF8.GetBytes([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
     [BitConverter]::ToString($hasher.ComputeHash($bytes)).Replace("-", "").ToLowerInvariant()
   } finally {
     if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
     [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
     $hasher.Dispose()
     $secret.Dispose()
   }
   ```

5. In Settings → Environments → responses-203 → Environment secrets,
   add `RESPONSES_203_KEY` with that new key and `RESPONSES_203_PERMIT`
   with `RUN_ID:COMMENT_ID:LOWERCASE_KEY_SHA256` (actual values, no spaces).
   [Environment secrets](https://docs.github.com/en/actions/reference/security/secrets)
   are read at job start. Review the exact pending job again before approving
   only that deployment. The environment limits refs, not workflow identity.
   The approval is a security boundary.
6. Inspect the Actions job summary. Only a successful validation counts.
   A skipped, interrupted, timed-out or ambiguous run is not a pass. Revoke
   the key immediately regardless of outcome, remove both environment
   secrets, verify the variable is absent and cancel any pending jobs.
   Keep the environment protected and empty until the workflow is retired.
   Never retry or issue another permit without a new decision.

## Evidence and limits

The runner checks out only trusted main scripts. GitHub reads verify the
owner, exact event, live permission, PR, added path, tree and blob before and
after inference. The single POST to /v1/responses is pinned to the reviewed
739-byte JSON payload, including the quoted comment, help path, three-line
fixture, spelling instruction and strict patch schema. No tools, store=false,
1024 output tokens maximum. Only the exact spelling correction passes.
The summary reports the result without raw provider output or comment text.

A unique run and comment permit, first attempt, immutable run artifact
containing only "reserved", exclusive runner marker and in-process guard
bound the attempt. Keep the artifact intact. These controls cannot prove
provider billing after network failure. Verify usage separately. A changed
head after the request invalidates the result but cannot undo billing.

This tests neither write access nor publication, CI monitoring or reviewer
delivery. Before considering a separate write pilot require owner approval,
isolated credential-free candidate checks, atomic expected-head publication,
exact-head CI, reporting and rollback evidence under the
[existing policy](pr-feedback-remediation.md). Any cutover needs a separate
decision. Do not disable the Codex Action.
