import {comparisonPins} from './comparison-pins.mjs';
import {dispatchIdentity} from './identity.mjs';
import {reviewedChallenge} from './reviewed-challenge.mjs';

export async function freshProof(dispatch, record, read) {
  dispatchIdentity(dispatch);
  const key = dispatch.COMPARE_TARGET;
  if (!['crm','kalkyl'].includes(key) || !record) throw Error('unapproved');
  const prNumber = key === 'crm' ? 127 : 168;
  const deployment = comparisonPins(key)[0];
  const branch = await read('branches/codex/compare-' + key + '-20261219');
  const child = branch.commit.sha;
  if (!/^[a-f0-9]{40}$/.test(child) || typeof child !== 'string') throw Error('branch');
  const commit = await read('commits/'+child);
  const guard = commit.parents[0].sha;
  if (commit.sha !== child || commit.parents.length !== 1 ||
      typeof guard !== 'string' || !/^[a-f0-9]{40}$/.test(guard)) throw Error('parent');
  const [guardCommit, deploy, statuses, checks, pr, main] = await Promise.all([
    read('commits/'+guard), read('deployments/'+deployment),
    read('deployments/'+deployment+'/statuses?per_page=1'),
    read('commits/'+child+'/status'), read('pulls/'+prNumber), read('branches/main')
  ]);
  const vercel = checks.statuses.filter(item => item.context === 'Vercel');
  if (vercel.length !== 1 || !Array.isArray(statuses) || statuses.length !== 1)
    throw Error('status');
  return reviewedChallenge(dispatch, {
    main, pr, branch, deploy, status:statuses[0], provider:vercel[0], guardCommit, commit
  }, record);
}