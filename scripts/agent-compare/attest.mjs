import { getTarget } from './check.mjs';
import { dispatchIdentity } from './identity.mjs';

const targets = {crm: [127, 8643486219], kalkyl: [168, 8636181107]};
export const backend = 'https://wmqmzznmwpheswjjozhq.supabase.co';

// Protected-main review records only. Neither current deployment has a verified
// server binding or approved machine access. Never infer these from client JS.
const approvals = new Map();

export function verify(key, sha, facts, receipt, now = Date.now()) {
  const target = getTarget(key);
  const [number, deployment] = targets[key];
  const {main, pr, deploy, status, provider} = facts;
  if (!/^[0-9a-f]{40}$/.test(sha) || main.protected !== true || main.commit.sha !== sha ||
      pr.number !== number || pr.state !== 'open' || pr.base.ref !== 'main' ||
      pr.head.repo.full_name !== target.repo || pr.head.sha !== target.sha ||
      deploy.id !== deployment || deploy.sha !== target.sha || deploy.environment !== 'Preview' ||
      deploy.production_environment !== false || deploy.creator.login !== 'vercel[bot]' ||
      status.creator.login !== 'vercel[bot]' || status.state !== 'success' ||
      status.environment_url !== target.origin || provider?.state !== 'success' ||
      provider.target_url !== 'https://vercel.com/enhancior/kopplas/' + target.id.slice(4)) throw Error('deployment');
  if (!receipt || receipt.id !== target.id || receipt.sha !== target.sha ||
      receipt.origin !== target.origin || receipt.deployment !== deployment ||
      receipt.server !== backend || receipt.browser !== backend ||
      receipt.receiver !== backend + '/auth/v1/token?grant_type=password' ||
      receipt.company !== 'Elpro Demo AB' || receipt.demoOnly !== true ||
      receipt.protected !== true || receipt.machineAccess !== true ||
      !Number.isSafeInteger(receipt.expires) || receipt.expires <= now ||
      !/^[0-9a-f]{64}$/.test(receipt.reviewHash ?? '')) throw Error('trust');
  return {...target, environment:'preview', state:'READY', protected:true, reviewed:true,
    demoBackendVerified:true, serverBackendVerified:true, receiverVerified:true};
}

export async function attest(key) {
  const target = getTarget(key);
  const [pr, deployment] = targets[key];
  const env = process.env;
  dispatchIdentity(env);
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.GITHUB_REPOSITORY !== target.repo || env.GITHUB_RUN_ATTEMPT !== '1' ||
      env.GITHUB_SHA !== env.REVIEWED_MAIN || !env.GH_TOKEN) throw Error('dispatch');
  const read = async path => {
    const r = await fetch('https://api.github.com/repos/rthunborg/Kopplas/' + path, {
      headers: {Authorization:'Bearer ' + env.GH_TOKEN, Accept:'application/vnd.github+json'},
      redirect:'error', signal:AbortSignal.timeout(10000)
    });
    if (!r.ok) throw Error('metadata');
    return r.json();
  };
  const [main, pull, deploy, statuses, checks] = await Promise.all([
    read('branches/main'), read('pulls/' + pr), read('deployments/' + deployment),
    read('deployments/' + deployment + '/statuses?per_page=1'),
    read('commits/' + target.sha + '/status')
  ]);
  return verify(key, env.GITHUB_SHA, {main, pr:pull, deploy, status:statuses[0],
    provider:checks.statuses.find(item => item.context === 'Vercel')}, approvals.get(target.id));
}
