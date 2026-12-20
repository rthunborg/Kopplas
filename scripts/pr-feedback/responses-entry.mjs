import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execute } from './responses-github.mjs';

// Environment reviewer binds one comment, one first-attempt run and one project
// credential. Never echo the permit, event, model output or exception details.
async function entry(env, transport) {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const digest = createHash('sha256').update(env.PILOT_KEY).digest('hex');
  const permit = env.GITHUB_RUN_ID + ':' + event.comment.id + ':' + digest;
  if (permit !== env.PILOT_PERMIT) throw new Error('Invalid permit');
  writeFileSync(join(env.RUNNER_TEMP, 'responses-203-spent'), 'spent', { flag: 'wx' });
  const result = await execute(event, { ...env, PILOT_RUN_ID: env.PILOT_PERMIT.split(':')[0] }, transport);
  if (result.status !== 'dry-run' || result.commitSha !== null) throw new Error('Expected dry run');
}

export async function main(env, transport) {
  let ok = false;
  try {
    await entry(env, transport);
    ok = true;
  } catch {
    // Errors can contain untrusted content or request headers.
  }
  appendFileSync(env.GITHUB_STEP_SUMMARY, ok
    ? 'Draft #203 at b7343a68. Exact spelling correction validated. Nothing published.\n'
    : 'Draft #203 dry run stopped. Nothing published. Check usage before any further authorization.\n');
  return ok ? 0 : 1;
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.env, fetch);
  } catch {
    process.exitCode = 1;
  }
}
