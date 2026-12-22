import { LIMITS, OPT_IN_LABEL, STATE_MARKER, planAttempt, selectFeedback, validateChangedFiles } from './policy.mjs';
import { digest, repo } from './responses-fix.mjs';

export const workflow = 'responses-comments.yml';
const owner = u => u?.id === 53317458 && u.login === 'rthunborg' && u.type === 'User';
const project = r => r?.id === 1269069679 && r.full_name === repo && r.private === false;
const optIn = item => item.labels?.some(l => l.name === OPT_IN_LABEL);
const oid = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) && !/^0+$/.test(value);
const positive = n => Number.isSafeInteger(n) && n > 0;
export class Refused extends Error {}
export function requireThat(condition, code) {
  if (!condition) throw new Refused(code);
}

export function pin(event, env) {
  const { issue, comment, repository, sender } = event;
  const main = env.GITHUB_SHA;
  requireThat(oid(main) && env.COMMENTS_MAIN === main && env.GITHUB_WORKFLOW_SHA === main &&
    env.GITHUB_WORKFLOW_REF === repo + '/.github/workflows/' + workflow + '@refs/heads/main' &&
    env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_REF_PROTECTED === 'true' &&
    env.GITHUB_REPOSITORY === repo && env.GITHUB_REPOSITORY_ID === '1269069679' &&
    env.GITHUB_EVENT_NAME === 'issue_comment' && env.GITHUB_RUN_ATTEMPT === '1' &&
    env.GITHUB_ACTOR === 'rthunborg' && env.GITHUB_ACTOR_ID === '53317458' &&
    env.GITHUB_TRIGGERING_ACTOR === env.GITHUB_ACTOR && env.RUNNER_DEBUG !== '1' &&
    env.PR_FIX_ENABLED === 'false' && !env.RESPONSES_FIX_TARGET && !env.RESPONSES_203_CONTROLLER_SHA &&
    positive(Number(env.GITHUB_RUN_NUMBER)) && positive(Number(env.GITHUB_RUN_ID)), 'inactive-or-replay');
  requireThat(project(repository) && repository.default_branch === 'main' && owner(sender) &&
    event.action === 'created' && issue.pull_request && issue.state === 'open' && optIn(issue) &&
    positive(issue.number) && positive(comment.id) && owner(comment.user) && !comment.performed_via_github_app &&
    ![203,216,217,218].includes(issue.number), 'ineligible-event');
  return { main, pr: issue.number, comment: comment.id, run: Number(env.GITHUB_RUN_ID),
    number: Number(env.GITHUB_RUN_NUMBER) };
}

// GitHub allocates run numbers before scheduling jobs. Only earlier numbers
// count, regardless of out-of-order starts. Refuse missing/deleted history.
export async function reserve(p, get, created, comments) {
  const prefix = 'Feedback PR ' + p.pr + ' comment ';
  const runs = new Map();
  const slots = new Set([p.comment]);
  let next = p.number;
  for (let page = 1; page <= 5; page++) {
    const data = await get('/actions/workflows/' + workflow + '/runs?per_page=100&page=' + page);
    for (const r of data.workflow_runs) runs.set(r.run_number, r);
    while (runs.has(next)) {
      const r = runs.get(next);
      requireThat(r.path === '.github/workflows/' + workflow && r.event === 'issue_comment' &&
        Number.isFinite(Date.parse(r.created_at)), 'history-gap');
      if (next === p.number) {
        requireThat(r.id === p.run && r.run_attempt === 1 && r.head_sha === p.main && r.head_branch === 'main' &&
          owner(r.actor) && r.display_title === prefix + p.comment, 'run-mismatch');
      } else if (Date.parse(r.created_at) < created) return;
      if (next !== p.number && owner(r.actor) && r.display_title.startsWith(prefix)) {
        const id = Number(r.display_title.slice(prefix.length));
        requireThat(positive(id), 'history-gap');
        requireThat(id !== p.comment, 'duplicate');
        const prior = comments.find(item => item.id === id);
        // An edited or missing request cannot refund a possible spend. Ordinary
        // unedited conversation outside the grammar never reserves a slot.
        if (!prior || !owner(prior.user) || prior.created_at !== prior.updated_at || intent(prior.body)) slots.add(id);
        requireThat(slots.size <= LIMITS.perPr, 'budget');
      }
      if (--next === 0) return;
    }
    if (data.workflow_runs.length < 100) break;
  }
  throw new Refused('history-gap');
}

// Only public navigation vocabulary. At most one unknown word, one elementary
// spelling change from a known word. Never forward a comment, patch or JSX.
const words = new Set((
  'the a an on in and to your for from this page help guide documentation document open close select ' +
  'choose click next previous new save cancel button list view show menu return back please now again try ' +
  'search filter customer customers job jobs work order overview dashboard edit name title description dialog ' +
  'den det en ett för till och på i din ditt från här denna sidan sida hjälp guiden dokumentation dokumentationen ' +
  'öppna stäng välj klicka nästa föregående ny nytt spara avbryt knappen lista listan visa menyn tillbaka ' +
  'igen försök sök filter kund kunder jobb arbetsorder översikt redigera namn rubrik beskrivning dialogruta'
).split(' '));

function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length,b.length) < 3) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length ? a.slice(i+1) === b.slice(i) : b.slice(i+1) === a.slice(i);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

export function edits(before, task) {
  requireThat(typeof before === 'string' && before.length <= 160 &&
    /^[A-Za-zÅÄÖåäö][a-zåäö]{0,19}( [a-zåäö]{1,20}){0,23}\.?$/.test(before), 'unsupported-text');
  const stop = before.endsWith('.') ? '.' : '';
  const tokens = before.replace(/\.$/, '').split(' ');
  const missing = tokens.filter(w => !words.has(w.toLowerCase()));
  if (task === 'shorten' && !missing.length) {
    return tokens.flatMap((w,i) => i && w === tokens[i-1] ?
      [tokens.filter((_,k) => k !== i).join(' ') + stop] : []);
  }
  requireThat(task === 'proofread' && missing.length === 1, 'no-safe-edit');
  const [word] = missing;
  return [...words].filter(w => near(word.toLowerCase(), w)).map(w => {
    const replacement = word === word.toLowerCase() ? w : w[0].toUpperCase() + w.slice(1);
    return tokens.map(token => token === word ? replacement : token).join(' ') + stop;
  });
}

function intent(body) {
  if (typeof body !== 'string' || body.length > 240) return null;
  return /^(?:please )?(proofread|fix (?:the )?typo|correct the spelling|shorten|remove the duplicate word|rätta stavfelet|korrekturläs|ta bort det dubbla ordet)(?: (?:on |på )?(?:line|rad) ([1-9]\d{0,4}))?(?: (?:in|i) ([A-Za-z0-9./_-]{1,180}?\.(?:md|tsx)))?[.!]?$/i.exec(body.trim());
}

function selectLine(files, body) {
  const match = intent(body);
  requireThat(match, 'unsupported-request');
  const task = /shorten|remove|ta bort/i.test(match[1]) ? 'shorten' : 'proofread';
  const options = [];
  for (const file of files) {
    const path = file.filename;
    if (match[3] && path !== match[3]) continue;
    const ui = path.startsWith('src/components/') && path.endsWith('.tsx');
    requireThat(ui || path === 'README.md' || /^docs\/help\/[a-z][a-z-]{0,62}\.md$/.test(path), 'unsupported-path');
    let line, additions = 0;
    for (const row of file.patch.split('\n')) {
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
      if (hunk) line = Number(hunk[1]);
      else if (row.startsWith(' ')) line++;
      else if (row.startsWith('+')) {
        additions++;
        const value = row.slice(1);
        const before = ui ? /^\s*(?:aria-label="([^"]+)"|<(?:span|p|label)>([^<>]+)<\/(?:span|p|label)>)\s*$/.exec(value)?.slice(1).find(Boolean) : value;
        if (before && (!match[2] || Number(match[2]) === line)) {
          try {
            if (edits(before, task).length) options.push({ path, line, before, task, blob: file.sha });
          } catch (e) { if (!(e instanceof Refused)) throw e; }
        }
        line++;
      }
    }
    requireThat(additions === file.additions, 'incomplete-diff');
  }
  requireThat(options.length === 1 && positive(options[0].line), options.length ? 'ambiguous-line' : 'no-safe-edit');
  return options[0];
}

export async function collect(event, env, get, now = Date.now()) {
  const p = pin(event, env);
  const path = '/pulls/' + p.pr;
  const pr = await get(path);
  const head = pr.head.sha;
  const created = Date.parse(pr.created_at);
  requireThat(owner(pr.user) && project(pr.head.repo) && project(pr.base.repo) && pr.number === p.pr &&
    pr.base.sha === p.main && oid(head) && head !== p.main && /^codex\/[a-z0-9][a-z0-9-]{0,90}$/.test(pr.head.ref) &&
    created >= now - LIMITS.journalDays * 86400000 && pr.draft === false && optIn(pr), 'ineligible-pr');
  const access = await get('/collaborators/rthunborg/permission');
  requireThat(owner(access.user) && access.permission === 'admin', 'actor');
  const c = await get('/issues/comments/' + p.comment);
  const time = Date.parse(c.created_at);
  requireThat(c.id === p.comment && owner(c.user) && c.performed_via_github_app === null &&
    c.issue_url === 'https://api.github.com/repos/' + repo + '/issues/' + p.pr &&
    c.created_at === c.updated_at && c.created_at === event.comment.created_at && c.body === event.comment.body &&
    typeof c.body === 'string' && c.body.length <= 240 && time >= created && time <= now && now-time <= 3600000, 'comment-changed');
  const comments = await get('/issues/' + p.pr + '/comments?per_page=100');
  requireThat(comments.length < 100 && comments.some(item => item.id === c.id && owner(item.user) &&
    item.body === c.body && item.updated_at === c.updated_at && item.performed_via_github_app === null) &&
    comments.every(item => typeof item.body === 'string' && !item.body.includes(STATE_MARKER)), 'comment-history');
  const feedback = selectFeedback({ comments: [c], permissions: { rthunborg: access.permission }, headSha: head, now });
  const plan = planAttempt({ pr, feedback, dryRun: true, now });
  requireThat(plan.eligible, 'ineligible-pr');
  requireThat(intent(c.body), 'unsupported-request');
  await reserve(p, get, created, comments);
  // issue_comment supplies main, not a PR head. Require an independent
  // GitHub timestamp linking this PR to the exact head before the comment.
  const ci = await get('/actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + head + '&per_page=100');
  requireThat(ci.total_count === ci.workflow_runs.length && ci.workflow_runs.some(r =>
    r.head_sha === head && r.event === 'pull_request' && r.head_repository?.id === 1269069679 &&
    r.head_branch === pr.head.ref && Date.parse(r.created_at) < time &&
    r.pull_requests.some(a => a.number === p.pr && a.head.sha === head)), 'head-not-established');
  // Historical CI alone cannot rule out A -> B -> comment -> A. Require
  // the original comment on a complete, uninterrupted PR timeline as well.
  const timeline = await get('/issues/' + p.pr + '/timeline?per_page=100');
  requireThat(Array.isArray(timeline) && timeline.length < 100 &&
    timeline.some(e => e.event === 'commented' && e.id === p.comment && e.created_at === c.created_at) &&
    timeline.every(e => typeof e.event === 'string' &&
      !/^(?:head_ref_|base_ref_|closed$|reopened$)/.test(e.event)), 'head-history');
  const files = await get('/compare/' + p.main + '...' + head);
  requireThat(files.merge_base_commit.sha === p.main && files.files.length === pr.changed_files &&
    files.files.every(f => ['added','modified'].includes(f.status) && oid(f.sha) &&
      typeof f.patch === 'string' && Buffer.byteLength(f.patch) <= LIMITS.fileBytes), 'incomplete-diff');
  try { validateChangedFiles(files.files); } catch { throw new Refused('unsupported-path'); }
  const target = selectLine(files.files, c.body);
  const binding = { ...p, head, ref: pr.head.ref, feedback: plan.fingerprint, ...target };
  for (const [ref, sha] of [['main', p.main], [binding.ref, head]]) {
    const live = await get('/git/ref/heads/' + ref);
    requireThat(live.ref === 'refs/heads/' + ref && live.object.type === 'commit' && live.object.sha === sha, 'stale-head');
  }
  return { binding, id: digest(JSON.stringify(binding)) };
}
