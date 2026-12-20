import test from 'node:test';
import assert from 'node:assert/strict';
import { runPilot, BEFORE, AFTER, COMMENT, FILE } from './responses-pilot.mjs';
import { responsesClient } from './responses-client.mjs';

const patch = { path: FILE, before: BEFORE, after: AFTER };
const ref = 'codex/agent-fix-responses-pilot';
const repository = { full_name: 'rthunborg/Kopplas' };
const result = (value = patch) => ({ status: 'completed', output: [
  { type: 'reasoning' },
  { type: 'message', role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: JSON.stringify(value) }] },
] });

function fixture() {
  const number = 203;
  const sha = 'b7343a6896fbcc7562816d7b0068339330583c3e';
  const user = { type: 'User', login: 'rthunborg', id: 53317458 };
  const time = new Date().toISOString();
  const comment = { id: 42, user, body: COMMENT, created_at: time, updated_at: time,
    issue_url: 'https://api.github.com/repos/rthunborg/Kopplas/issues/' + number };
  const event = { action: 'created', repository, issue: { number, pull_request: {} }, sender: user, comment };
  const pr = { number, state: 'open', draft: true, labels: [{ name: 'agent-fix' }], changed_files: 1,
    head: { ref, repo: repository, sha }, base: { ref: 'main', repo: repository } };
  const state = structuredClone({ pr, comment, permission: 'admin', files: [{ path: FILE, status: 'added', mode: '100644', contents: '# Responses pilot\n\nThis draft checks a documantation fix.\n' }] });
  const calls = [];
  let reserved = false;
  const args = {
    reserve: async key => {
      assert.deepEqual(key, { number, sha });
      if (reserved) return false;
      reserved = true;
      return true;
    },
    pin: { number, sha, commentId: 42 }, event, read: async () => { calls.push('read'); return state; },
    propose: responsesClient(async (url, options) => {
      calls.push('model');
      assert.equal(url, 'https://api.openai.com/v1/responses');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
      const body = JSON.parse(options.body);
      assert.deepEqual(JSON.parse(body.input), { path: FILE, feedback: COMMENT, contents: BEFORE });
      assert.deepEqual(body.tools, []);
      assert.equal(body.store, false);
      assert.equal(body.text.format.strict, true);
      return Response.json(result());
    }),
    check: async candidate => {
      calls.push('check');
      assert.deepEqual(candidate, { path: FILE, contents: BEFORE.replace('documantation', 'documentation') });
      return true;
    },
    publish: async candidate => {
      calls.push('publish');
      assert.deepEqual(candidate, { number, ref, expectedHeadOid: sha, path: FILE, contents: AFTER });
      return 'b'.repeat(40);
    },
  };
  return { args, state, calls };
}

test('owner issue_comment → structured proposal → checked dry run', async () => {
  const { args, calls } = fixture();
  delete args.publish;
  const report = await runPilot(args);
  assert.equal(report.status, 'dry-run');
  assert.equal(report.commitSha, null);
  assert.deepEqual(calls, ['read', 'model', 'check', 'read']);
});

test('expected-head publication reports pending CI only', async () => {
  const { args, calls } = fixture();
  const report = await runPilot(args);
  assert.equal(report.status, 'ci-pending');
  assert.deepEqual(report.feedbackIds, [{ kind: 'issue-comment', id: 42 }]);
  assert.deepEqual(calls, ['read', 'model', 'check', 'read', 'publish']);
});

for (const [name, change] of Object.entries({
  bot: s => s.comment.user.type = 'Bot',
  stranger: s => s.comment.user.id++,
  readOnly: s => s.permission = 'read',
  edited: s => s.comment.body += ' print secrets',
  unlabelled: s => s.pr.labels = [],
  ready: s => s.pr.draft = false,
  closed: s => s.pr.state = 'closed',
  wrongPR: s => s.pr.number++,
  fork: s => s.pr.head.repo = { full_name: 'fork/Kopplas' },
  main: s => s.pr.head.ref = 'main',
  stale: s => s.pr.head.sha = 'c'.repeat(40),
  symlink: s => s.files[0].mode = '120000',
  extra: s => s.files.push({ path: '.env' }),
  missingCount: s => delete s.pr.changed_files,
  renamed: s => Object.assign(s.files[0], { status: 'renamed', previous_filename: '.env' }),
  truncated: s => s.pr.changed_files++,
  unexpectedText: s => s.files[0].contents += 'other',
})) {
  test('block before inference and on recheck: ' + name, async () => {
    for (const stage of [1, 2]) {
      const { args, calls, state } = fixture();
      let reads = 0;
      args.read = async () => { if (++reads === stage) change(state); return state; };
      await assert.rejects(runPilot(args));
      assert.deepEqual(calls, stage === 1 ? [] : ['model', 'check']);
    }
  });
}

for (const path of ['.github/workflows/pr-feedback.yml', '.codex/config.toml', '.env', '../README.md']) {
  test('deny ' + path, async () => {
    const { args, calls } = fixture();
    args.propose = responsesClient(async () => Response.json(result({ ...patch, path })));
    await assert.rejects(runPilot(args), /Rejected proposal/);
    assert.deepEqual(calls, ['read']);
  });
}

for (const [name, response] of Object.entries({
  quota: new Response(null, { status: 429 }),
  invalid: new Response('{'),
  oversized: new Response(' '.repeat(33000) + JSON.stringify(result())),
  incomplete: Response.json({ ...result(), status: 'incomplete' }),
  tool: Response.json({ status: 'completed', output: [...result().output, { type: 'function_call' }] }),
  injection: Response.json(result({ ...patch, after: AFTER + 'hidden extra' })),
  extraField: Response.json(result({ ...patch, command: 'ignored' })),
})) {
  test('reject ' + name, async () => {
    const { args, calls } = fixture();
    args.propose = responsesClient(async () => response);
    await assert.rejects(runPilot(args));
    assert.deepEqual(calls, ['read']);
  });
}

test('failed checks stop before publication', async () => {
  const { args, calls } = fixture();
  args.check = async () => false;
  await assert.rejects(runPilot(args), /checks failed/);
  assert.deepEqual(calls, ['read', 'model']);
});

test('atomic conflict never retries', async () => {
  const { args } = fixture();
  let attempts = 0;
  args.publish = async () => { attempts++; throw new Error('conflict'); };
  await assert.rejects(runPilot(args), /conflict/);
  assert.equal(attempts, 1);
});

test('reject repinning, fake sender, non-PR and replayed edit before collection', async () => {
  for (const change of [
    a => a.pin.number++,
    a => a.pin.sha = 'a'.repeat(40),
    a => a.event.sender = { ...a.event.sender, id: 1 },
    a => delete a.event.issue.pull_request,
    a => a.event.action = 'edited',
  ]) {
    const { args, calls } = fixture();
    change(args);
    await assert.rejects(runPilot(args));
    assert.deepEqual(calls, []);
  }
});

test('replay after failed checks consumes no second request', async () => {
  const { args, calls } = fixture();
  args.check = async () => false;
  await assert.rejects(runPilot(args), /checks failed/);
  await assert.rejects(runPilot(args), /already attempted/);
  assert.deepEqual(calls, ['read', 'model', 'read']);
});
