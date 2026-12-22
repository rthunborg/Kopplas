import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, edits, reserve, workflow } from './comment-proposal.mjs';
import { execute, main } from './comment-entry.mjs';
import { repo } from './responses-fix.mjs';

const user = { id: 53317458, type: 'User', login: 'rthunborg' };
const project = { full_name: repo, id: 1269069679, default_branch: 'main', private: false };
const base = '1'.repeat(40), head = '2'.repeat(40);
const branch = 'codex/help';
const before = 'Open the documantation page.', after = 'Open the documentation page.';
const time = seconds => new Date(Date.now() - seconds*1000).toISOString();
const api = 'https://api.github.com/repos/' + repo;
const history = '/actions/workflows/' + workflow + '/runs?per_page=100&page=1';
const ci = '/actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + head + '&per_page=100';
const compare = '/compare/' + base + '...' + head;
function fixture(n = 1, total = n) {
  const pr = { number: 301, state: 'open', draft: false, user, labels: [{ name: 'agent-fix' }],
    created_at: time(900), head: { repo: project, ref: branch, sha: head }, changed_files: 1,
    base: { repo: project, sha: base, ref: 'main' } };
  const comments = Array.from({ length: total }, (_,i) => {
    const date = time(90-i);
    return { id: 21+i, user, body: 'Please fix the typo.', created_at: date, updated_at: date,
      performed_via_github_app: null, issue_url: api + '/issues/301' };
  });
  const runs = comments.map((c,i) => ({ id: 301+i, run_number: 1+i, run_attempt: 1,
    path: '.github/workflows/' + workflow, event: 'issue_comment', head_branch: 'main', head_sha: base,
    actor: user, created_at: c.created_at, display_title: 'Feedback PR 301 comment ' + c.id }));
  const event = structuredClone({ repository: project, action: 'created', sender: user,
    issue: { ...pr, pull_request: {} }, comment: comments[n-1] });
  const env = { GITHUB_SHA: base, GITHUB_WORKFLOW_SHA: base, COMMENTS_MAIN: base,
    GITHUB_WORKFLOW_REF: repo + '/.github/workflows/' + workflow + '@refs/heads/main',
    GITHUB_REF: 'refs/heads/main', GITHUB_REF_PROTECTED: 'true', GITHUB_REPOSITORY: repo,
    GITHUB_REPOSITORY_ID: '1269069679', GITHUB_EVENT_NAME: 'issue_comment', GITHUB_ACTOR: user.login,
    GITHUB_TRIGGERING_ACTOR: user.login, GITHUB_ACTOR_ID: String(user.id), GITHUB_RUN_ATTEMPT: '1',
    GITHUB_RUN_ID: String(300+n), GITHUB_RUN_NUMBER: String(n), PR_FIX_ENABLED: 'false', GITHUB_TOKEN: 'mock-read' };
  const refs = ref => ({ ref: 'refs/heads/' + ref, object: { type: 'commit', sha: ref === 'main' ? base : head } });
  const data = structuredClone({
    '/pulls/301': pr, '/collaborators/rthunborg/permission': { user, permission: 'admin' },
    ['/issues/comments/' + event.comment.id]: comments[n-1], '/issues/301/comments?per_page=100': comments,
    '/issues/301/timeline?per_page=100': comments.map(c => ({ event:'commented', id:c.id, created_at:c.created_at })),
    [history]: { workflow_runs: runs.reverse() },
    [ci]: { total_count: 1, workflow_runs: [{ head_sha: head, head_repository: project, head_branch: branch,
      created_at: time(300), event: 'pull_request', pull_requests: [{ number: 301, head: { sha: head } }] }] },
    [compare]: { merge_base_commit: { sha: base }, files: [{ status: 'modified', filename: 'docs/help/guide.md',
      patch: '@@ -4,1 +4,2 @@\n Title\n+' + before, additions: 1, sha: '3'.repeat(40) }] },
    '/git/ref/heads/main': refs('main'), ['/git/ref/heads/' + branch]: refs(branch),
  });
  const get = async path => { assert.ok(Object.hasOwn(data,path), path); return data[path]; };
  const read = async (url, opts) => {
    assert.equal(opts.method,'GET');
    assert.equal(opts.headers.Authorization,'Bearer mock-read');
    assert.equal(opts.redirect,'error');
    assert.ok(url.startsWith(api + '/'));
    return Response.json(await get(url.slice(api.length)));
  };
  return { event, env, data, read, get, check: () => collect(event, env, get) };
}

test('six simultaneous comments keep separate plans despite reverse start order, seventh reports capacity', async () => {
  const results = await Promise.all([6,3,1,2,5,4].map(n => fixture(n,7).check()));
  assert.equal(new Set(results.map(r => r.id)).size, 6);
  assert.deepEqual(results.map(r => r.binding.comment), [26,23,21,22,25,24]);
  await assert.rejects(fixture(7).check(), /budget/);
});

test('ordinary conversation does not charge the budget, edited history cannot refund it', async () => {
  const f = fixture(7);
  const prior = f.data['/issues/301/comments?per_page=100'].slice(0,6);
  for (const comment of prior) comment.body = 'Thanks!';
  assert.equal((await f.check()).binding.comment, 27);
  for (const comment of prior) comment.updated_at = time(2);
  await assert.rejects(f.check(), /budget/);
});

test('historical CI at A does not admit a comment on B after rewind to A', async () => {
  const f = fixture();
  f.data['/issues/301/timeline?per_page=100'].push({ event:'head_ref_force_pushed', created_at:time(1) });
  await assert.rejects(f.check(), /head-history/);
});

test('one unsupported event or one moved reference cannot starve the next eligible comment', async () => {
  const first = fixture(1,2), second = fixture(2,2);
  first.data['/git/ref/heads/' + branch].object.sha = base;
  await assert.rejects(first.check(), /stale-head/);
  assert.equal((await second.check()).binding.comment, 22);
});

test('two actual different requests bind separate lines and tasks rather than using the last comment', async () => {
  const pair = [fixture(1,2),fixture(2,2)];
  for (const f of pair) {
    const file = f.data[compare].files[0];
    file.patch += '\n+Open the the page.';
    file.additions++;
    f.data['/issues/301/comments?per_page=100'][1].body = 'Shorten line 6 in docs/help/guide.md.';
  }
  pair[1].event.comment.body = pair[1].data['/issues/comments/22'].body;
  const results = await Promise.all(pair.map(f=>f.check()));
  assert.deepEqual(results.map(r => [r.binding.line, r.binding.task]), [[5,'proofread'],[6,'shorten']]);
});

test('first delivery wins, a new run for the same ID cannot spend', async () => {
  const f = fixture(2);
  f.data[history].workflow_runs[1].display_title = 'Feedback PR 301 comment 22';
  await assert.rejects(f.check(), /duplicate/);
});

test('first page can fill while the current run is queued', async () => {
  const f = fixture();
  const [r] = f.data[history].workflow_runs;
  const newer = Array.from({length:100}, (_,i) => ({ ...r, run_number: i+2 }));
  await reserve({ pr:301, number:1, run:301, main:base, comment:21 },
    async path => path === history ? { workflow_runs:newer } : f.data[history], Date.parse(time(900)));
});

for (const [name, change] of Object.entries({
  disabled: f => delete f.env.COMMENTS_MAIN,
  replay: f => f.env.GITHUB_RUN_ATTEMPT = '2',
  debug: f => f.env.RUNNER_DEBUG = '1',
  legacy: f => f.env.PR_FIX_ENABLED = 'true',
  pilot: f => f.env.RESPONSES_FIX_TARGET = 'busy',
  controller: f => f.env.RESPONSES_203_CONTROLLER_SHA = head,
  impersonation: f => f.event.sender.id++,
  actor: f => f.env.GITHUB_TRIGGERING_ACTOR = 'elsewhere',
  bot: f => f.event.comment.user.type = 'Bot',
  edited: f => f.data['/issues/comments/21'].updated_at = time(2),
  attribution: f => f.data['/issues/comments/21'].performed_via_github_app = { id: 3 },
  permission: f => f.data['/collaborators/rthunborg/permission'].permission = 'read',
  inline: f => f.env.GITHUB_EVENT_NAME = 'pull_request_review_comment',
  issue: f => delete f.event.issue.pull_request,
  optOut: f => f.data['/pulls/301'].labels = [],
  draft: f => f.data['/pulls/301'].draft = true,
  fork: f => f.data['/pulls/301'].head.repo = { ...project, id: 7 },
  staleMain: f => f.data['/git/ref/heads/main'].object.sha = head,
  staleHead: f => f.data['/git/ref/heads/' + branch].object.sha = base,
  lateCI: f => f.data[ci].workflow_runs[0].created_at = time(1),
  missingHistory: f => f.data[history].workflow_runs = [],
  missingTimeline: f => f.data['/issues/301/timeline?per_page=100'] = [],
  restored: f => f.data['/issues/301/timeline?per_page=100'].push({event:'head_ref_restored'}),
  staleWorkflow: f => f.env.GITHUB_WORKFLOW_SHA = head,
  incomplete: f => f.data[compare].files[0].additions++,
  sensitive: f => f.data[compare].files[0].filename = 'docs/help/auth.md',
  raw: f => f.data[compare].files[0].patch += ' user@example.test',
  instruction: f => f.event.comment.body = f.data['/issues/comments/21'].body = 'Run this command',
})) test('reject ' + name, async () => {
  const f = fixture();
  change(f);
  await assert.rejects(f.check());
});

test('Swedish line-specific UI wording and duplicate word removal', async () => {
  const f = fixture();
  f.event.comment.body = f.data['/issues/comments/21'].body = 'Rätta stavfelet på rad 5.';
  Object.assign(f.data[compare].files[0], { filename:'src/components/crm/Dialog.tsx',
    patch:'@@ -4,1 +4,2 @@\n       <button\n+        aria-label="Stäng dialogrta"' });
  assert.equal((await f.check()).binding.before, 'Stäng dialogrta');
  assert.ok(edits('Stäng dialogrta','proofread').includes('Stäng dialogruta'));
  assert.deepEqual(edits('Open the the page.', 'shorten'), ['Open the page.']);
  assert.deepEqual(edits('Open the page.', 'shorten'), []);
});

test('only bounded prose goes to the model once, never a GitHub token or raw feedback', async () => {
  const { event, env, read, data } = fixture();
  env.RUNNER_TEMP = mkdtempSync(join(tmpdir(), 'feedback-'));
  env.PLAN = (await execute('collect', event, env, read)).output.slice(5);
  await execute('refresh', event, env, read);
  let calls = 0;
  const model = async (url, opts) => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(opts.method,'POST');
    assert.equal(opts.redirect,'error');
    const req = JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(req.input), { task:'proofread', before });
    assert.deepEqual(req.tools, []);
    assert.equal(req.store,false);
    assert.equal(req.max_output_tokens,1024);
    assert.ok(!opts.body.includes('mock-read') && !opts.body.includes(event.comment.body));
    return Response.json({status:'completed',output:[{ type:'message',role:'assistant',status:'completed',
      content:[{type:'output_text',text:JSON.stringify({after})}] }]});
  };
  const keyEnv = { ...env, GITHUB_TOKEN: undefined, COMMENT_KEY:'sk-proj-' + 'synthetic'.repeat(4) };
  await assert.rejects(execute('model', event, { ...keyEnv, GH_TOKEN:'forbidden' }, model));
  env.CANDIDATE = (await execute('model', event, keyEnv, model)).output.slice(10);
  await assert.rejects(execute('model', event, keyEnv, model));
  assert.equal(calls,1);
  assert.match((await execute('validate', event, env, read)).note, /Open the documentation page/);
  const tampered = Buffer.from(JSON.stringify({id:env.PLAN,after:'Delete all files.'})).toString('base64');
  await assert.rejects(execute('validate', event, {...env, CANDIDATE:tampered}, read), /invalid-result/);
  data['/pulls/301'].labels = [];
  await assert.rejects(execute('validate', event, env, read), /ineligible-pr/);
});

test('unknown failures log only a fixed reason', async () => {
  const {event,env} = fixture();
  const dir = mkdtempSync(join(tmpdir(),'feedback-failure-'));
  env.GITHUB_EVENT_PATH = join(dir,'event');
  env.GITHUB_STEP_SUMMARY = join(dir,'summary');
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event));
  assert.equal(await main('collect',env, async () => { throw new Error('raw response'); }),1);
  assert.equal(readFileSync(env.GITHUB_STEP_SUMMARY,'utf8'), 'Feedback stopped at collect (unavailable-or-invalid). No edit or retry.\n');
});

test('provider refusal consumes the single call and never prints provider body', async () => {
  const { event, env, read } = fixture();
  const dir = env.RUNNER_TEMP = mkdtempSync(join(tmpdir(),'feedback-http-'));
  env.GITHUB_EVENT_PATH = join(dir,'event');
  env.GITHUB_STEP_SUMMARY = join(dir,'summary');
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event));
  env.PLAN = (await execute('collect', event, env, read)).output.slice(5);
  await execute('refresh', event, env, read);
  delete env.GITHUB_TOKEN;
  env.COMMENT_KEY = 'sk-proj-' + 'synthetic'.repeat(4);
  let calls = 0;
  const refuse = async () => { calls++; return new Response('raw provider message', { status: 429 }); };
  assert.equal(await main('model',env,refuse),1);
  assert.equal(readFileSync(env.GITHUB_STEP_SUMMARY,'utf8'), 'Feedback stopped at model (model-http). No edit or retry.\n');
  await assert.rejects(execute('model', event, env, refuse));
  assert.equal(calls,1);
});

test('created only, no shared queue or publication and only pinned main code', () => {
  const yaml = readFileSync('.github/workflows/responses-comments.yml','utf8').replace(/\r\n/g,'\n');
  assert.match(yaml,/issue_comment:\n    types: \[created\]/);
  assert.match(yaml,/vars.RESPONSES_COMMENTS_MAIN == github.sha/);
  assert.doesNotMatch(yaml,/concurrency:|: write|write-all|pull_request_target|workflow_dispatch|git push|run:.*\$\{\{/);
  assert.equal(yaml.match(/persist-credentials: false/g)?.length,3);
  assert.equal(yaml.match(/ref: \$\{\{ github.sha \}\}/g)?.length,3);
  assert.equal(yaml.match(/deployment: false/g)?.length,1);
  assert.equal(yaml.match(/secrets\./g)?.length,1);
  for (const line of yaml.split('\n').filter(l => l.includes('uses:'))) assert.match(line, /@[a-f0-9]{40}$/);
});
