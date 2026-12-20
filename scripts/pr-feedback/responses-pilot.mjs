import { isDeepStrictEqual } from 'node:util';
import { OPT_IN_LABEL, selectFeedback, validateChangedFiles } from './policy.mjs';

export const FILE = 'docs/help/responses-pilot.md';
export const BEFORE = '# Responses pilot\n\nThis draft checks a documantation fix.\n';
export const AFTER = BEFORE.replace('documantation', 'documentation');
export const COMMENT = 'Please change “documantation” to “documentation” in docs/help/responses-pilot.md.';

const PILOT_HEAD = 'b7343a6896fbcc7562816d7b0068339330583c3e';
const REPO = 'rthunborg/Kopplas';
const REF = 'codex/agent-fix-responses-pilot';
const owner = (user) => user?.type === 'User' && user.id === 53317458 && user.login === 'rthunborg';
const positiveId = (id) => Number.isSafeInteger(id) && id > 0;
const oid = (sha) => typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha) && sha !== '0'.repeat(40);

function verifyComment(comment, pin, created) {
  if (comment?.id !== pin.commentId || !owner(comment.user) || comment.performed_via_github_app ||
      comment.issue_url !== `https://api.github.com/repos/${REPO}/issues/${pin.number}` ||
      comment.body !== COMMENT || typeof created !== 'string' || comment.created_at !== created ||
      comment.updated_at !== created || !(Date.parse(created) <= Date.now())) {
    throw new Error('Expected the original, unedited owner comment on the pilot PR.');
  }
}

// read must supply the complete PR diff and current owner permission from GitHub.
function admit({ pr, comment, permission, files }, pin, created) {
  if (pr?.number !== pin.number || pr.state !== 'open' || pr.draft !== true ||
      pr.base?.repo?.full_name !== REPO || pr.base.ref !== 'main' ||
      pr.head?.repo?.full_name !== REPO || pr.head.ref !== REF || pr.head.sha !== pin.sha ||
      !Array.isArray(pr.labels) || !pr.labels.some(({ name }) => name === OPT_IN_LABEL)) {
    throw new Error('Expected the pinned, opted-in draft PR and head.');
  }
  verifyComment(comment, pin, created);
  if (!selectFeedback({ comments: [comment], permissions: { rthunborg: permission } }).length) {
    throw new Error('Stale or unauthorized feedback.');
  }
  if (!isDeepStrictEqual(files, [{ path: FILE, status: 'added', mode: '100644', contents: BEFORE }]) ||
      pr.changed_files !== 1) {
    throw new Error('Expected only the regular pilot document at its original contents.');
  }
  validateChangedFiles(files);
}

// Trusted caller supplies independent pins and adapters. No branch code is loaded.
export async function runPilot({ event, pin: { number, sha, commentId }, read, reserve, propose, check, publish }) {
  const pin = { number, sha, commentId };
  if (number !== 203 || sha !== PILOT_HEAD || !positiveId(commentId) ||
      event?.action !== 'created' || event.repository?.full_name !== REPO ||
      event.issue?.number !== number || !event.issue.pull_request ||
      typeof event.issue.pull_request !== 'object' || Array.isArray(event.issue.pull_request) ||
      !owner(event.sender)) {
    throw new Error('Expected a pinned PR issue_comment creation from the owner.');
  }
  const created = event.comment?.created_at;
  verifyComment(event.comment, pin, created);
  admit(await read(), pin, created);

  // One reservation for the entire pinned draft, including failed attempts.
  if (await reserve({ number, sha }) !== true) throw new Error('Pilot already attempted or unavailable.');
  const proposal = await propose({ feedback: COMMENT, contents: BEFORE });
  if (!isDeepStrictEqual(proposal, { path: FILE, before: BEFORE, after: AFTER })) {
    throw new Error('Rejected proposal outside the exact pilot correction.');
  }
  if (await check({ path: FILE, contents: AFTER }) !== true) throw new Error('Pilot checks failed.');
  admit(await read(), pin, created);

  const report = { prNumber: number, headSha: sha, feedbackIds: [{ kind: 'issue-comment', id: commentId }], files: [FILE] };
  if (publish === undefined) {
    return { ...report, dryRun: true, commitSha: null, status: 'dry-run', message: 'Pilot checks passed. No commit or notification.' };
  }
  // The publisher must atomically compare the ref against expectedHeadOid.
  const commitSha = await publish({ number, ref: REF, expectedHeadOid: sha, path: FILE, contents: AFTER });
  if (!oid(commitSha) || commitSha === sha) throw new Error('Publication unconfirmed. Verify the head before retrying.');
  return { ...report, dryRun: false, commitSha, status: 'ci-pending',
    message: `A fix candidate was committed: https://github.com/${REPO}/commit/${commitSha}. CI and human review are pending.` };
}
