/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const admit = require('./admit.cjs');
const file = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replaceAll('\r\n', '\n');
const workflow = file('../../.github/workflows/agent-compare.yml');
const env = { PR: '127', TARGET: 'crm', CANDIDATE: 'a'.repeat(40),
  REVIEWED_MAIN: 'b'.repeat(40), GITHUB_SHA: 'b'.repeat(40) };
const repo = { full_name: 'rthunborg/Kopplas' };
const pr = { number: 127, state: 'open', base: { ref: 'main', repo }, head: { repo, sha: env.CANDIDATE } };
const api = (pull = pr, main = env.GITHUB_SHA) => endpoint => {
  if (endpoint === 'git/ref/heads/main') return { object: { sha: main } };
  assert.equal(endpoint, 'pulls/127');
  return pull;
};
for (const TARGET of ['crm', 'kalkyl', 'notifications', 'work-hours']) {
  test('admits exact revisions for ' + TARGET, () => admit({ ...env, TARGET }, api()));
}
for (const [field, value] of Object.entries({ PR: '../1', TARGET: 'url', CANDIDATE: 'main', REVIEWED_MAIN: env.CANDIDATE })) {
  test('rejects invalid ' + field + ' before lookup', () => {
    let calls = 0;
    assert.throws(() => admit({ ...env, [field]: value }, () => calls++));
    assert.equal(calls, 0);
  });
}
test('rejects stale main', () => assert.throws(() => admit(env, api(pr, env.CANDIDATE))));
for (const [reason, change] of Object.entries({
  closed: { state: 'closed' }, mismatch: { number: 128 }, moved: { head: { repo, sha: env.GITHUB_SHA } },
  fork: { head: { sha: env.CANDIDATE, repo: { full_name: 'other/Kopplas' } } },
  deleted: { head: { repo: null } }, retargeted: { base: { ref: 'develop', repo } },
})) test('rejects ' + reason, () => assert.throws(() => admit(env, api({ ...pr, ...change }))));
test('only protected manual runs, no deployment, grant or application secrets', () => {
  assert.match(workflow, /\non:\n  workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^  (?:push|pull_request\S*|workflow_run|schedule|workflow_call):|id-token:|: write|secrets\.|vercel|environment:|git push/im);
  for (const token of ['github.ref_protected', 'github.workflow_sha == github.sha', 'github.run_attempt == 1',
    'refs/heads/main', 'github-hosted', 'ubuntu-24.04', '2b4f52d6917578682f625ee37ea733b2d5a78744']) assert.ok(workflow.includes(token));
  assert.equal(workflow.match(/persist-credentials: false/g)?.length, 2);
  assert.ok(workflow.indexOf('admit.cjs') < workflow.indexOf('path: candidate'));
});
test('only the sealed pair can upload after both cleanup steps', () => {
  assert.match(workflow, /Stop owned browser.*?always\(\).*?Stop isolated stack.*?always\(\).*?fixture\.json.*?if: success\(\).*?upload-artifact.*?path: .*?\/pair\.bin\n.*?retention-days: 1/s);
  assert.equal(workflow.match(/upload-artifact/g)?.length, 1);
  assert.match(workflow, /--retries 0 .*--trace off/);
});
test('both renderers have fixed phases and matched viewports', () => {
  for (const script of ['app.cjs', 'design.cjs']) {
    const source = file(script);
    assert.match(source, /width: 1440, height: 960/);
    const marks = [...source.matchAll(/require\('\.\/phase\.cjs'\)\('([^']+)'\)/g)];
    assert.ok(marks.length >= 8);
    for (const [, mark] of marks) assert.ok(file('phase.cjs').includes("'" + mark + "'"));
  }
});
test('registry dispatch and nonvisual skip precede candidate code and expensive steps',()=>{
 assert.match(workflow,/target:\n        type: string/);assert.doesNotMatch(workflow,/options: \[crm/);
 assert.match(workflow,/id: recipe/);
 const candidate=workflow.indexOf('path: candidate');
 assert.ok(workflow.lastIndexOf("if: steps.recipe.outputs.visual == 'true'",candidate)>workflow.indexOf('admit.cjs'));
 for(const name of ['Verify source and canonical reference before install','Install frozen dependencies and verify Playwright','Start pinned loopback browser','Provision empty synthetic stack','Render paired synthetic views once'])assert.ok(workflow.includes(name+"\n        if: steps.recipe.outputs.visual == 'true'"));
 assert.ok(workflow.indexOf('bind.cjs')<workflow.indexOf('pnpm install'));
 assert.match(file('stack.cjs'), /'network',\s*'create',\s*'--internal'/);
 assert.ok(workflow.includes('stack.cjs start'));assert.ok(workflow.includes('stack.cjs stop'));
});
