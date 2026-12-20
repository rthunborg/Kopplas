import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BEFORE, AFTER, COMMENT, FILE } from './responses-pilot.mjs';
import { main } from './responses-entry.mjs';

const hash = body => createHash('sha256').update(body).digest('hex');
const root = 'https://api.github.com/repos/rthunborg/Kopplas/';
const sha = 'b7343a6896fbcc7562816d7b0068339330583c3e';
const blob = 'de8b719e04eefd7c27fc33cd96f390b6e17e88d0';

async function replay(t, mutate = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'responses-203-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {
    RUNNER_TEMP: dir, GITHUB_EVENT_PATH: join(dir, 'event'), GITHUB_STEP_SUMMARY: join(dir, 'summary'),
    GITHUB_REPOSITORY: 'rthunborg/Kopplas', GITHUB_REF: 'refs/heads/main',
    GITHUB_ACTOR: 'rthunborg', GITHUB_EVENT_NAME: 'issue_comment',
    GITHUB_RUN_ID: '12345', GITHUB_RUN_ATTEMPT: '1', GITHUB_TOKEN: 'mock-github',
    GITHUB_SHA: 'a'.repeat(40), PILOT_CONTROLLER_SHA: 'a'.repeat(40),
    PILOT_KEY: 'sk-proj-' + 'X'.repeat(32),
  };
  env.PILOT_PERMIT = '12345:42:' + hash(env.PILOT_KEY);
  const user = { login: 'rthunborg', id: 53317458, type: 'User' };
  const repository = { full_name: env.GITHUB_REPOSITORY, id: 1269069679 };
  const time = new Date().toISOString();
  const comment = { id: 42, user, body: COMMENT, issue_url: root + 'issues/203',
    created_at: time, updated_at: time };
  const labels = [{ name: 'agent-fix' }];
  const event = { repository, sender: user, action: 'created', comment,
    issue: { number: 203, labels, pull_request: { url: root + 'pulls/203' } } };
  const pr = { number: 203, state: 'open', draft: true, labels, changed_files: 1, user,
    head: { ref: 'codex/agent-fix-responses-pilot', repo: repository, sha },
    base: { ref: 'main', repo: repository, sha: env.GITHUB_SHA } };
  const routes = {
    ['git/commits/' + sha]: { sha, tree: { sha: '55558366c0a01cbd3eea3f5d6c908d79efc25027' } },
    ['git/blobs/' + blob]: { sha: blob, encoding: 'base64', size: Buffer.byteLength(BEFORE),
      content: Buffer.from(BEFORE).toString('base64') + '\n' },
    'pulls/203/files': [{ filename: FILE, status: 'added', sha: blob }],
    'issues/comments/42': structuredClone(comment),
    'collaborators/rthunborg/permission': { permission: 'admin', user },
    'pulls/203': pr,
    'git/ref/heads/main': { ref: 'refs/heads/main', object: { type: 'commit', sha: env.GITHUB_SHA } },
  };
  const state = { env, event, pr, routes, patch: { path: FILE, before: BEFORE, after: AFTER } };
  mutate(state);
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event));
  const calls = [];
  const code = await main(env, async (url, options) => {
    const headers = new Headers(options.headers);
    const api = url === 'https://api.openai.com/v1/responses';
    calls.push(api ? 'post' : url.slice(root.length));
    assert.equal(options.redirect, 'error');
    if (!api) {
      assert.ok(url.startsWith(root));
      assert.equal(options.method ?? 'GET', 'GET');
      assert.equal(headers.get('authorization'), 'Bearer mock-github');
      return Response.json(routes[url.slice(root.length)]);
    }
    assert.equal(options.method, 'POST');
    assert.equal(headers.get('authorization'), 'Bearer ' + env.PILOT_KEY);
    assert.equal(hash(options.body), '855ef8ef05280a9b83e61d812ce8418ff07b762c86db4f87c47fc342e00439e5');
    if (state.mainMoved) routes['git/ref/heads/main'].object.sha = 'b'.repeat(40);
    if (state.stale) pr.head.sha = 'c'.repeat(40);
    if (state.quota) return new Response('do not log', { status: 429 });
    return Response.json({ status: 'completed', output: [{ type: 'message', role: 'assistant',
      status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(state.patch) }] }] });
  });
  const repeats = [];
  assert.equal(await main(env, async () => repeats.push('unexpected')), 1);
  assert.deepEqual(repeats, []);
  const summary = readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /Nothing published/);
  assert.doesNotMatch(summary, /mock-github|sk-proj-|do not log|documantation|12345|responses-pilot/);
  return { code, calls, summary };
}

test('comment entry checks GitHub twice around one identical Responses request', async t => {
  const { code, calls, summary } = await replay(t);
  assert.equal(code, 0, calls.join(','));
  assert.match(summary, /validated/);
  assert.equal(calls.filter(c => c === 'post').length, 1);
  assert.equal(calls.filter(c => c === 'pulls/203').length, 2);
});

for (const [reason, mutate] of Object.entries({
  disabled: s => delete s.env.PILOT_CONTROLLER_SHA,
  wrongBaseRef: s => s.pr.base.ref = 'other',
  wrongLiveRef: s => s.routes['git/ref/heads/main'].ref = 'refs/tags/main',
  wrongLiveType: s => s.routes['git/ref/heads/main'].object.type = 'tag',
  missingLive: s => delete s.routes['git/ref/heads/main'],
  staleLiveWithKnownBase: s => {
    s.pr.base.sha = '4ed0aefb06cf2e3075ac3d3aad1a8402529edb55';
    s.routes['git/ref/heads/main'].object.sha = s.pr.base.sha;
  },
  otherMain: s => s.pr.base.sha = 'b'.repeat(40),
  rerun: s => s.env.GITHUB_RUN_ATTEMPT = '2',
  otherRun: s => s.env.GITHUB_RUN_ID = '23456',
  missingKey: s => delete s.env.PILOT_KEY,
  wrongKey: s => s.env.PILOT_KEY += 'y',
  missingPermit: s => delete s.env.PILOT_PERMIT,
  labelCase: s => s.event.issue.labels = [{ name: 'Agent-Fix' }],
  wrongActor: s => s.env.GITHUB_ACTOR = 'bot',
  fork: s => s.event.repository.id++,
  wrongUrl: s => s.event.issue.pull_request.url += '0',
  edited: s => s.routes['issues/comments/42'].body += '!',
  otherComment: s => s.event.comment.id++,
  otherTree: s => s.routes['git/commits/' + sha].tree.sha = '0'.repeat(40),
  otherBlob: s => s.routes['git/blobs/' + blob].content = 'AAAA',
  otherFile: s => s.routes['pulls/203/files'][0].filename = '.env',
  staleHead: s => s.pr.head.sha = 'd'.repeat(40),
  ready: s => s.pr.draft = false,
  permission: s => s.routes['collaborators/rthunborg/permission'].permission = 'read',
})) {
  test('deny before POST: ' + reason, async t => {
    const { code, calls } = await replay(t, mutate);
    assert.equal(code, 1);
    assert.ok(!calls.includes('post'));
  });
}
for (const mutate of [s => s.mainMoved = true, s => s.stale = true, s => s.quota = true, s => s.patch.after += '!']) {
  test('no retry after ' + mutate, async t => {
    const { code, calls } = await replay(t, mutate);
    assert.equal(code, 1);
    assert.equal(calls.filter(c => c === 'post').length, 1);
  });
}

for (const snapshot of ['4ed0aefb06cf2e3075ac3d3aad1a8402529edb55', '6b70621d22875dccb2dc012c62f1bbc2487eedc2']) {
  test('historical base requires live main before and after POST ' + snapshot, async t => {
    const { code, calls } = await replay(t, s => { s.pr.base.sha = snapshot; });
    assert.equal(code, 0);
    assert.deepEqual(calls.filter(v => v === 'post' || v === 'git/ref/heads/main'),
      ['git/ref/heads/main', 'post', 'git/ref/heads/main']);
  });
}
