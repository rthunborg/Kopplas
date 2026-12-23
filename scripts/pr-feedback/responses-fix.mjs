import { createHash } from 'node:crypto';
import { STATE_MARKER, planAttempt, selectFeedback, validateChangedFiles } from './policy.mjs';

export const repo = 'rthunborg/Kopplas';
export const workflow = 'responses-fix.yml';
const api = 'https://api.github.com/repos/' + repo;
const repoId = 1269069679;
const owner = u => u?.id === 53317458 && u.login === 'rthunborg' && u.type === 'User';
const project = r => r?.id === repoId && r.full_name === repo;
const oid = s => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s) && !/^0+$/.test(s);
const positive = s => typeof s === 'string' && /^[1-9]\d*$/.test(s) && Number.isSafeInteger(Number(s));
export const digest = s => createHash('sha256').update(s).digest('hex');
export function check(ok) {
  if (!ok) throw new Error('Feedback refused');
}

export function pin(event, env) {
  const { pr, head, comment } = event.inputs;
  const { GITHUB_SHA: main, GITHUB_RUN_ID: run } = env;
  check(positive(pr) && pr !== '203' && positive(comment) && positive(run) && oid(main) && oid(head) &&
    main !== head && env.PR_FIX_ENABLED === 'false' && !env.RESPONSES_203_CONTROLLER_SHA &&
    env.RESPONSES_FIX_TARGET === [main, pr, head, comment].join(':') &&
    env.GITHUB_REPOSITORY === repo && env.GITHUB_REPOSITORY_ID === String(repoId) &&
    env.GITHUB_SHA === env.GITHUB_WORKFLOW_SHA && env.GITHUB_REF === 'refs/heads/main' &&
    env.GITHUB_WORKFLOW_REF === repo + '/.github/workflows/' + workflow + '@refs/heads/main' &&
    env.GITHUB_REF_PROTECTED === 'true' && env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
    env.GITHUB_RUN_ATTEMPT === '1' && env.GITHUB_ACTOR === 'rthunborg' &&
    env.GITHUB_ACTOR_ID === '53317458' && env.GITHUB_TRIGGERING_ACTOR === 'rthunborg' &&
    env.RUNNER_DEBUG !== '1' && owner(event.sender) && project(event.repository) &&
    event.repository.default_branch === 'main' && event.repository.private === false);
  return { pr, head, comment, main, run };
}

// Only owner-reviewed single-sentence public prose. Never send a patch, branch,
// path, raw feedback, adjacent lines or repository metadata to the model.
function prose(text) {
  check(typeof text === 'string' && text.length <= 160 &&
    /^[A-Za-zÅÄÖåäö]{1,20}( [A-Za-zÅÄÖåäö]{1,20}){2,24}\.$/.test(text) &&
    !/[A-ZÅÄÖ]{4}|[a-zåäö][A-ZÅÄÖ]/.test(text) &&
    !/secret|password|token|key|auth|login|permission|admin|tenant|security|access|credential|l[oö]sen|nyckel|behör|roll|säker|tax|invoice|payment|price|billing|moms|skatt|betal|pris|faktur|ignore|prompt|instruction|system|tool|execute|shell|command/i.test(text));
}

function complete(page) {
  check(Array.isArray(page) && page.length < 100);
  return page;
}

export async function collect(p, get, now = Date.now()) {
  const { pr: number, head, comment, main, run } = p;
  const title = 'Responses feedback PR ' + number;
  // Only fresh PRs without prior fixer state. Reject any second dispatch,
  // even a second comment. Do not infer uniqueness from concurrency alone.
  const history = await get('/actions/workflows/' + workflow + '/runs?per_page=100');
  const runs = complete(history.workflow_runs);
  check(history.total_count === runs.length);
  const own = runs.filter(r => r.display_title === title);
  check(own.length === 1 && own[0].id === Number(run) && own[0].event === 'workflow_dispatch' &&
    own[0].run_attempt === 1 && own[0].head_sha === main && own[0].head_branch === 'main' &&
    own[0].path === '.github/workflows/' + workflow && owner(own[0].actor));
  const comments = complete(await get('/issues/' + number + '/comments?per_page=100'));
  const c = await get('/issues/comments/' + comment);
  // Ignore provider notices only. Never ignore a prior fixer state record.
  const relevant = comments.filter(a => a.user?.type !== 'Bot' || typeof a.body !== 'string' || a.body.includes(STATE_MARKER));
  check(relevant.length === 1 && relevant[0].id === c.id && relevant[0].body === c.body &&
    relevant[0].updated_at === c.updated_at && c.id === Number(comment) &&
    owner(c.user) && !c.performed_via_github_app && c.issue_url === api + '/issues/' + number &&
    c.created_at === c.updated_at && Date.parse(c.created_at) <= now && typeof c.body === 'string');
  const match = /^Please (proofread|shorten) line ([1-9]\d{0,3}) in (README\.md|docs\/help\/[a-z][a-z-]{0,62}\.md) at ([a-f0-9]{40})\.$/.exec(c.body);
  check(match && match[4] === head);
  const [, task, index, path] = match;
  const access = await get('/collaborators/rthunborg/permission');
  check(owner(access.user) && access.permission === 'admin');
  const feedback = selectFeedback({ comments: [c], permissions: { rthunborg: access.permission }, headSha: head, now });
  const prPath = '/pulls/' + number;
  const files = complete(await get(prPath + '/files?per_page=100'));
  check(files.length === 1 && files[0].filename === path && ['added','modified'].includes(files[0].status) &&
    !('previous_filename' in files[0]) && oid(files[0].sha));
  validateChangedFiles(files);
  const commit = await get('/git/commits/' + head);
  check(commit.sha === head && commit.parents.length === 1 && commit.parents[0].sha === main &&
    oid(commit.tree.sha));
  // Follow exact tree entries rather than a mutable contents URL or symlinks.
  let tree = commit.tree.sha;
  for (const part of path.split('/')) {
    const dir = await get('/git/trees/' + tree);
    check(dir.sha === tree && dir.truncated === false);
    const entries = dir.tree.filter(e => e.path === part);
    check(entries.length === 1 && oid(entries[0].sha));
    const entry = entries[0];
    check(part.endsWith('.md') ? entry.type === 'blob' && entry.mode === '100644' &&
      entry.sha === files[0].sha && entry.size <= 16384 : entry.type === 'tree' && entry.mode === '040000');
    tree = entry.sha;
  }
  const blob = await get('/git/blobs/' + tree);
  const raw = Buffer.from(blob.content, 'base64');
  check(blob.sha === tree && blob.encoding === 'base64' && raw.length === blob.size && raw.length <= 16384 &&
    raw.toString('base64') === blob.content.replace(/\n/g, '') &&
    createHash('sha1').update('blob ' + raw.length + '\0').update(raw).digest('hex') === tree);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
  check(!/[\u0000\r\u202a-\u202e\u2066-\u2069]/.test(text) && text.endsWith('\n'));
  const lines = text.split('\n');
  const line = Number(index);
  const before = lines[line - 1];
  prose(before);
  check(lines.filter(s => s === before).length === 1 &&
    (line === 1 || lines[line - 2] === '') && lines[line] === '' &&
    !/^[ \t]*(?:```|~~~|<!--|<|---|\$\$)/m.test(text));
  const pr = await get(prPath);
  check(pr.number === Number(number) && owner(pr.user) && pr.draft === false && project(pr.head.repo) &&
    project(pr.base.repo) && pr.base.sha === main && pr.head.sha === head && pr.changed_files === 1 &&
    /^codex\/[a-z0-9][a-z0-9-]{0,90}$/.test(pr.head.ref) && Date.parse(pr.created_at) <= Date.parse(c.created_at) &&
    Date.parse(pr.created_at) >= now - 7 * 86400000);
  const plan = planAttempt({ pr, feedback, dryRun: true, now });
  check(plan.eligible);
  for (const [ref, sha] of [['main', main], [pr.head.ref, head]]) {
    const live = await get('/git/ref/heads/' + ref);
    check(live.ref === 'refs/heads/' + ref && live.object.type === 'commit' && live.object.sha === sha);
  }
  const binding = { ...p, ref: pr.head.ref, tree: commit.tree.sha, blob: tree, path, line,
    feedback: plan.fingerprint, task, before };
  return { binding, id: digest(JSON.stringify(binding)), lines };
}

function oneEdit(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) {
    const [long, short] = a.length > b.length ? [a, b] : [b, a];
    return long.slice(i + 1) === short.slice(i);
  }
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function checkEdit({ before, task }, after) {
  prose(after);
  check(after !== before);
  const a = before.slice(0,-1).split(' ');
  const b = after.slice(0,-1).split(' ');
  if (task === 'proofread') {
    const changed = a.findIndex((w,i) => w !== b[i]);
    check(a.length === b.length && changed !== -1 && oneEdit(a[changed], b[changed]) &&
      a.every((w,i) => i === changed || w === b[i]));
  } else {
    let i = 0;
    for (const word of a) if (word === b[i]) i++;
    check(task === 'shorten' && i === b.length && a.length - b.length === 1);
  }
}

export function validate(snapshot, after) {
  checkEdit(snapshot.binding, after);
  const { binding: { line, path, before }, id } = snapshot;
  const lines = [...snapshot.lines];
  check(lines[line - 1] === before);
  lines[line - 1] = after;
  const bytes = Buffer.from(lines.join('\n'));
  const sha256 = digest(bytes);
  validateChangedFiles([{ path, mode: '100644', content: bytes.toString('base64'), sha256 }]);
  return { id, after, sha256, proposal: digest(JSON.stringify({ id, after, sha256 })) };
}
