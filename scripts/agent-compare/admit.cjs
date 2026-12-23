/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const { execFileSync } = require('node:child_process');
const repo = 'rthunborg/Kopplas';
const sha = /^[a-f0-9]{40}$/;

function admit(env, read) {
  const { PR, TARGET, CANDIDATE, REVIEWED_MAIN, GITHUB_SHA } = env;
  if (!['crm', 'kalkyl'].includes(TARGET) || !/^[1-9][0-9]{0,8}$/.test(PR) ||
      !sha.test(CANDIDATE) || !sha.test(REVIEWED_MAIN) || REVIEWED_MAIN !== GITHUB_SHA) {
    throw Error('Invalid target, PR number or reviewed revision');
  }
  if (read('git/ref/heads/main')?.object?.sha !== GITHUB_SHA) throw Error('Protected main moved');
  const pr = read('pulls/' + PR);
  if (pr?.state !== 'open' || pr.number !== Number(PR) || pr.base?.ref !== 'main' ||
      pr.base.repo?.full_name !== repo || pr.head?.repo?.full_name !== repo ||
      pr.head.sha !== CANDIDATE) throw Error('Expected open same-repository PR with reviewed head');
}
module.exports = admit;
if (require.main === module) {
  admit(process.env, path => JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + '/' + path],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })));
}
