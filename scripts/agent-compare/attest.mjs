import {comparisonPins} from './comparison-pins.mjs';
import {createHash, randomBytes} from 'node:crypto';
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
  return verifyPinned(target, target.sha, number, deployment, sha, facts, receipt, now);
}

function verifyPinned(target, head, number, deployment, sha, facts, receipt, now) {
  const {main, pr, deploy, status, provider} = facts;
  if (!/^[0-9a-f]{40}$/.test(sha) || main.protected !== true || main.commit.sha !== sha ||
      pr.number !== number || pr.state !== 'open' || pr.base.ref !== 'main' ||
      pr.head.repo.full_name !== target.repo || pr.head.sha !== head ||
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

export function githubReader(env, request = fetch) {
  if (!env.GH_TOKEN) throw Error('metadata');
  return async path => {
    const r = await request('https://api.github.com/repos/rthunborg/Kopplas/' + path, {
      headers: {Authorization:'Bearer ' + env.GH_TOKEN, Accept:'application/vnd.github+json'},
      redirect:'error', signal:AbortSignal.timeout(10000)
    });
    if (!r.ok) throw Error('metadata');
    return r.json();
  };
}

export async function attest(key) {
  const target = getTarget(key);
  const [pr, deployment] = targets[key];
  const env = process.env;
  dispatchIdentity(env);
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.GITHUB_REPOSITORY !== target.repo || env.GITHUB_RUN_ATTEMPT !== '1' ||
      env.GITHUB_SHA !== env.REVIEWED_MAIN || !env.GH_TOKEN) throw Error('dispatch');
  const read = githubReader(env);
  const [main, pull, deploy, statuses, checks] = await Promise.all([
    read('branches/main'), read('pulls/' + pr), read('deployments/' + deployment),
    read('deployments/' + deployment + '/statuses?per_page=1'),
    read('commits/' + target.sha + '/status')
  ]);
  return verify(key, env.GITHUB_SHA, {main, pr:pull, deploy, status:statuses[0],
    provider:checks.statuses.find(item => item.context === 'Vercel')}, approvals.get(target.id));
}

// Comparison-only policy. No input from a PR or dispatch selects these pins.
// Only trusted metadata and reviewed receipts may enter here. Browser
// login stays disabled. A matching unsigned marker never grants access.
export function beginComparison(key, sha, facts, receipt) {
  const parent = getTarget(key);
  const [deployment, guard, guardTree, child, tree, id, host] = comparisonPins(key);
  const ref = 'codex/compare-' + key + '-20261219';
  const origin = 'https://' + host;
  const {guardCommit:c, commit:d, vercel:v} = facts;
  const files = c.files;
  if (c.sha !== guard || c.commit.tree.sha !== guardTree ||
      !Array.isArray(c.parents) || c.parents.length !== 1 || c.parents[0].sha !== parent.sha ||
      !Array.isArray(files) || files.length !== 2 ||
      !files.every(f => f.status === 'modified') ||
      files[0].filename !== 'next.config.ts' || files[0].sha !== '71a9fa8db7d8c5a6d264081f81c774831021288b' ||
      files[1].filename !== 'src/server/db/supabase-env.ts' || files[1].sha !== 'edec4a543a1d7c051119ddd379a8272857163b31' ||
      d.sha !== child || d.commit.tree.sha !== tree ||
      !Array.isArray(d.parents) || d.parents.length !== 1 || d.parents[0].sha !== guard ||
      !Array.isArray(d.files) || d.files.length !== 1 || d.files[0].status !== 'added' ||
      d.files[0].filename !== 'src/app/(auth)/login/layout.tsx' ||
      d.files[0].sha !== '4027c7150bd8b068eaf504579a3a0128f5d36309' ||
      facts.branch.name !== ref || facts.branch.commit.sha !== child ||
      facts.deploy.ref !== child || facts.provider.context !== 'Vercel' ||
      v.projectId !== 'prj_QYRxEeUBlCStlPL0YZd72y8245rg' || v.teamId !== 'team_jvgtCLGEU7h6atn0TyGLNncd' ||
      v.id !== id || v.url !== host || v.state !== 'READY' || v.environment !== 'preview' ||
      v.source !== 'git' || v.repo !== parent.repo || v.ref !== ref || v.sha !== child ||
      v.protected !== true || v.gitBuildVerified !== true || v.overrides !== false ||
      receipt?.parent !== parent.sha || receipt?.tree !== tree || receipt?.main !== sha ||
      receipt?.ref !== ref || receipt?.projectId !== v.projectId) throw Error('comparison');
  const start = Date.now();
  verifyPinned({...parent, sha:child, origin, host, id}, parent.sha, targets[key][0],
    deployment, sha, facts, receipt, start);
  const expires = receipt.expires;
  const url = origin + '/login';
  const challenge = randomBytes(32).toString('hex');
  const expected = createHash('sha256').update([
    'kopplas-resolver-v1', id, child, host, '/login', challenge, 'true'
  ].join('\n')).digest('hex');
  let used = false;
  return Object.freeze({url, challenge, check(response) {
    if (used) throw Error('consumed');
    used = true;
    const now = Date.now();
    if (now < start || now - start >= 15000 || now >= expires ||
        response.url !== url || response.method !== 'GET' || response.signedOut !== true ||
        response.followed !== false || response.status !== 200 ||
        typeof response.html !== 'string' || response.html.length > 2000000 ||
        !Array.isArray(response.rawHeaders) || response.rawHeaders.length % 2) throw Error('response');
    const headers = new Map();
    for (let i=0; i<response.rawHeaders.length; i+=2) {
      const name = response.rawHeaders[i].toLowerCase();
      const value = response.rawHeaders[i+1];
      if (!/^[a-z0-9-]+$/.test(name) || typeof value !== 'string' || /[\r\n]/.test(value) ||
          headers.has(name) || ['location','set-cookie','x-nextjs-prerender'].includes(name)) throw Error('headers');
      headers.set(name, value.trim());
    }
    const date = Date.parse(headers.get('date'));
    const cache = headers.get('cache-control')?.toLowerCase().split(',').map(s => s.trim());
    if (!Number.isFinite(date) || date < start-2000 || date > now+2000 ||
        !/^text\/html(?:;|$)/i.test(headers.get('content-type')) ||
        headers.get('x-kopplas-compare-build') !== 'v1.'+id+'.'+child ||
        headers.get('x-vercel-cache') !== 'MISS' || headers.get('age') !== '0' ||
        !cache?.includes('private') || !cache.includes('no-store') || cache.includes('public')) throw Error('cache');
    const markers = response.html.match(/<meta\b[^>]*kopplas-resolver-v1[^>]*>/gi) ?? [];
    if (markers.length !== 1 || !new RegExp('^<meta name="kopplas-resolver-v1" content="'+expected+'"\\s*/?>$').test(markers[0]))
      throw Error('marker');
    return {comparison:key, child, resolverVerified:true, loginAllowed:false};
  }});
}
