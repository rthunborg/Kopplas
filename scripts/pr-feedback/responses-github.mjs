import { createHash } from 'node:crypto';
import { OPT_IN_LABEL } from './policy.mjs';
import { responsesClient } from './responses-client.mjs';
import { BEFORE, FILE, runPilot } from './responses-pilot.mjs';

const repo = 'rthunborg/Kopplas';
const repoId = 1269069679;
const api = `https://api.github.com/repos/${repo}`;
const head = 'b7343a6896fbcc7562816d7b0068339330583c3e';
// This reviewed tree binds FILE to the regular (100644) blob below.
const tree = '55558366c0a01cbd3eea3f5d6c908d79efc25027';
const blob = 'de8b719e04eefd7c27fc33cd96f390b6e17e88d0';
const requestDigest = '855ef8ef05280a9b83e61d812ce8418ff07b762c86db4f87c47fc342e00439e5';
const owner = user => user?.type === 'User' && user.id === 53317458 && user.login === 'rthunborg';

function requirePilot(ok) {
  if (!ok) throw new Error('Pilot refused.');
}

export async function execute(event, env, transport) {
  try {
    const { GITHUB_RUN_ID: run, GITHUB_SHA: main, GITHUB_TOKEN: token, PILOT_KEY: key } = env;
    requirePilot(env.GITHUB_EVENT_NAME === 'issue_comment' && env.GITHUB_REPOSITORY === repo &&
      env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_ACTOR === 'rthunborg' &&
      env.GITHUB_RUN_ATTEMPT === '1' && typeof run === 'string' && /^[1-9]\d*$/.test(run) &&
      env.PILOT_RUN_ID === run && typeof main === 'string' && /^[a-f0-9]{40}$/.test(main) &&
      main !== '0'.repeat(40) && env.PILOT_CONTROLLER_SHA === main &&
      event.repository?.id === repoId && event.issue?.pull_request?.url === `${api}/pulls/203` &&
      Array.isArray(event.issue.labels) && event.issue.labels.some(label => label?.name === OPT_IN_LABEL) &&
      typeof token === 'string' && /^\S+$/.test(token) && !token.startsWith('sk-') &&
      typeof key === 'string' && /^sk-proj-[A-Za-z0-9_-]{20,512}$/.test(key));
    const commentId = event.comment.id;

    async function get(path) {
      const response = await transport(api + path, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      });
      requirePilot(response.status === 200);
      return response.json();
    }

    async function read() {
      const commit = await get(`/git/commits/${head}`);
      requirePilot(commit.sha === head && commit.tree?.sha === tree);
      const data = await get(`/git/blobs/${blob}`);
      requirePilot(data.sha === blob && data.encoding === 'base64' && data.size === Buffer.byteLength(BEFORE) &&
        data.content.replace(/\n/g, '') === Buffer.from(BEFORE).toString('base64'));
      const files = await get('/pulls/203/files');
      requirePilot(Array.isArray(files) && files.length === 1 && files[0].filename === FILE &&
        files[0].status === 'added' && files[0].sha === blob && !('previous_filename' in files[0]) &&
        (!('mode' in files[0]) || files[0].mode === '100644'));
      const comment = await get(`/issues/comments/${commentId}`);
      const access = await get('/collaborators/rthunborg/permission');
      requirePilot(owner(access.user) && access.permission === 'admin');
      const pr = await get('/pulls/203');
      // GitHub may retain a historical base on this unchanged draft. Only
      // accept the observed base, the reviewed integration, or current main.
      // None of these substitutes for checking the live ref on both reads.
      requirePilot(pr.base?.repo?.id === repoId && pr.head?.repo?.id === repoId &&
        pr.base.ref === 'main' && owner(pr.user) && [main,
          '4ed0aefb06cf2e3075ac3d3aad1a8402529edb55',
          '6b70621d22875dccb2dc012c62f1bbc2487eedc2',
        ].includes(pr.base.sha));
      const live = await get('/git/ref/heads/main');
      requirePilot(live.ref === 'refs/heads/main' && live.object?.type === 'commit' &&
        live.object.sha === main);
      return { pr, comment, permission: access.permission,
        files: [{ path: FILE, status: 'added', mode: '100644', contents: BEFORE }] };
    }

    // The protected environment grants one run ID, first attempt, one invocation.
    // Consume authorization before transport, including timeout or ambiguous failure.
    let permit;
    const propose = responsesClient((url, options) => {
      requirePilot(permit === run && url === 'https://api.openai.com/v1/responses' &&
        options.method === 'POST' && options.redirect === 'error' &&
        createHash('sha256').update(options.body).digest('hex') === requestDigest);
      permit = null;
      return transport(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${key}` } });
    });
    return await runPilot({
      event, pin: { number: 203, sha: head, commentId }, read, propose,
      reserve: () => {
        if (permit !== undefined) return false;
        permit = env.PILOT_RUN_ID;
        return permit === run;
      },
      check: candidate => candidate.path === FILE &&
        candidate.contents === BEFORE.replace('documantation', 'documentation'),
    });
  } catch {
    // Never forward provider errors, JSON parse excerpts, or credential-bearing exceptions.
    throw new Error('Pilot stopped. Verify usage before any further attempt.');
  }
}
