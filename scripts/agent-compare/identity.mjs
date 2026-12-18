import {comparisonPins} from './comparison-pins.mjs';
import { getTarget } from './check.mjs';

const audience = 'https://github.com/rthunborg';
const workflow = 'rthunborg/Kopplas/.github/workflows/agent-compare.yml@refs/heads/main';
export const identityHeader = 'x-vercel-trusted-oidc-idp-token';
const refuse = () => { throw Error('identity'); };

// These local checks bind the job and returned claims. Vercel verifies the JWT
// signature against GitHub's issuer; decoding alone is not authentication.
export function dispatchIdentity(env) {
  if (env.GITHUB_REPOSITORY !== 'rthunborg/Kopplas' ||
      env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.GITHUB_REF_PROTECTED !== 'true' || env.GITHUB_RUN_ATTEMPT !== '1' ||
      env.GITHUB_WORKFLOW_REF !== workflow || env.GITHUB_WORKFLOW_SHA !== env.GITHUB_SHA ||
      !/^[0-9a-f]{40}$/.test(env.GITHUB_SHA ?? '') || env.REVIEWED_MAIN !== env.GITHUB_SHA ||
      !/^\d+$/.test(env.GITHUB_RUN_ID ?? '')) refuse();
}

function verifyClaims(token, env, now) {
  if (typeof token !== 'string' || token.length > 20000 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) refuse();
  let claims;
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); }
  catch { refuse(); }
  const expected = {iss:'https://token.actions.githubusercontent.com', aud:audience,
    repository_id:'1269069679', repository_owner_id:'53317458', repository_owner:'rthunborg',
    repository:env.GITHUB_REPOSITORY, ref:env.GITHUB_REF, sha:env.GITHUB_SHA,
    environment:'agent-compare-preview', event_name:'workflow_dispatch',
    workflow_ref:workflow, workflow_sha:env.GITHUB_SHA, run_id:env.GITHUB_RUN_ID, run_attempt:'1'};
  for (const [key, value] of Object.entries(expected)) if (claims?.[key] !== value) refuse();
  if (!['repo:rthunborg/Kopplas:environment:agent-compare-preview',
        'repo:rthunborg@53317458/Kopplas@1269069679:environment:agent-compare-preview'].includes(claims.sub)) refuse();
  if (!Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.nbf) ||
      !Number.isSafeInteger(claims.iat) || claims.nbf > now || claims.iat > now ||
      claims.exp <= now + 15 || claims.exp > now + 600 || claims.exp <= claims.iat) refuse();
  return claims.exp;
}

export async function acquireIdentity(key, env = process.env, request = fetch, now = () => Math.floor(Date.now()/1000)) {
  const target = getTarget(key);
  const {token, expires} = await mint(env, request, now);
  return ordinaryIdentity(target, token, expires, now);
}

async function mint(env, request, now) {
  dispatchIdentity(env);
  let endpoint;
  try { endpoint = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL); } catch { refuse(); }
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password || endpoint.hash ||
      !(endpoint.hostname.endsWith('.actions.githubusercontent.com')) ||
      !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN || endpoint.searchParams.has('audience')) refuse();
  endpoint.searchParams.set('audience', audience);
  const response = await request(endpoint.href, {method:'GET', redirect:'error',
    headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},
    signal:AbortSignal.timeout(10000)});
  if (!response.ok) refuse();
  const {value:token} = await response.json();
  const expires = verifyClaims(token, env, now());
  return {token, expires};
}

// Separate from browser forwarding. One immutable comparison destination,
// no caller-supplied headers, and no retry on timeout or refusal.
export async function proofHeaders(env, proof, request = fetch) {
  const url = 'https://' + comparisonPins(env.COMPARE_TARGET)[6] + '/login';
  if (!Object.isFrozen(proof) || proof.url !== url ||
      !/^[0-9a-f]{64}$/.test(proof.challenge) || !(Date.now() < proof.deadline)) refuse();
  const {token} = await mint(env, request, () => Math.floor(Date.now()/1000));
  if (Date.now() >= proof.deadline) refuse();
  return {[identityHeader]: token, 'x-kopplas-compare-challenge':proof.challenge};
}

function ordinaryIdentity(target, token, expires, now) {
  // The token never becomes a browser/context header, environment variable,
  // action output, artifact or page value. Only a policy-approved fetch uses it.
  return Object.freeze({
    headers(href, original = {}) {
      const headers = {...original};
      for (const name of Object.keys(headers))
        if (name.toLowerCase() === identityHeader) delete headers[name];
      let url;
      try { url = new URL(href); } catch { refuse(); }
      if (url.username || url.password || url.hash) refuse();
      if (url.origin === target.origin) {
        if (expires <= now() + 15) refuse();
        headers[identityHeader] = token;
      }
      return headers;
    }
  });
}

// Kept outside Playwright so refused destinations and private-header handling
// can be proven with inert requests and a send counter, without network.
export async function forward(guard, identity, req, send, navigation = false) {
  let response;
  const allowed = await guard.allow(req.method, req.url, async () => {
    response = await send({headers:identity.headers(req.url, req.headers),
      maxRedirects:0, timeout:15000});
    return response;
  }, navigation);
  return allowed ? response : undefined;
}
