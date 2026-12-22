import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collect, edits, pin, Refused, requireThat } from './comment-proposal.mjs';
import { digest, repo } from './responses-fix.mjs';
import { requestFor } from './responses-fix-entry.mjs';

async function read(response, limit, code) {
  requireThat(response.status === 200, code);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    requireThat(size <= limit, code);
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64');
const open = env => join(env.RUNNER_TEMP, 'comment-plan.json');

async function propose(env, p, transport) {
  const { binding, id } = JSON.parse(readFileSync(open(env), 'utf8'));
  requireThat(!env.GITHUB_TOKEN && !env.GH_TOKEN && !env.NODE_OPTIONS &&
    id === env.PLAN && id === digest(JSON.stringify(binding)) &&
    Object.keys(p).every(k => p[k] === binding[k]) && edits(binding.before, binding.task).length &&
    /^sk-proj-[A-Za-z0-9_-]{20,512}$/.test(env.COMMENT_KEY), 'model-configuration');
  writeFileSync(join(env.RUNNER_TEMP, 'comment-spent'), id, { flag: 'wx', mode: 0o600 });
  const result = await read(await transport('https://api.openai.com/v1/responses', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.COMMENT_KEY },
    body: requestFor(binding),
  }), 32768, 'model-http');
  requireThat(result.status === 'completed' && !result.error && Array.isArray(result.output), 'model-incomplete');
  const messages = result.output.filter(item => item.type !== 'reasoning');
  const [message] = messages;
  requireThat(messages.length === 1 && message.type === 'message' && message.role === 'assistant' &&
    message.status === 'completed' && message.content?.length === 1 &&
    message.content[0].type === 'output_text', 'model-format');
  const edit = JSON.parse(message.content[0].text);
  requireThat(Object.keys(edit).length === 1 && edits(binding.before, binding.task).includes(edit.after), 'no-safe-proposal');
  return { output: 'candidate=' + encode({ id, after: edit.after }), note: 'Received. Independent validation pending.' };
}

export async function execute(stage, event, env, transport) {
  const p = pin(event, env);
  if (stage === 'model') return propose(env, p, transport);
  requireThat(['collect','refresh','validate'].includes(stage) && !env.COMMENT_KEY &&
    typeof env.GITHUB_TOKEN === 'string' && env.GITHUB_TOKEN.length > 0, 'reader-configuration');
  const snapshot = await collect(event, env, async path => {
    const response = await transport('https://api.github.com/repos/' + repo + path, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json' },
    });
    return read(response, 4 * 1024 * 1024, 'github-read');
  });
  const { binding, id } = snapshot;
  const receipt = 'PR #' + p.pr + ' at ' + binding.head + ', comment ' + p.comment + ', run ' + p.run + '.';
  if (stage === 'collect') return { output: 'plan=' + id, note: 'Admitted ' + receipt };
  requireThat(id === env.PLAN, 'stale-plan');
  if (stage === 'refresh') {
    writeFileSync(open(env), JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 });
    return { note: 'Live admission matched. ' + receipt };
  }
  requireThat(env.CANDIDATE?.length <= 1024, 'missing-result');
  const { after } = JSON.parse(Buffer.from(env.CANDIDATE, 'base64').toString('utf8'));
  requireThat(env.CANDIDATE === encode({ id, after }) && edits(binding.before, binding.task).includes(after), 'invalid-result');
  return { note: '### Proposal only. No PR edit.\n\n' + receipt + '\n\n' +
    '[' + binding.path + ' line ' + binding.line + '](https://github.com/' + repo +
    '/blob/' + binding.head + '/' + binding.path + '#L' + binding.line + ')\n\n    - ' + binding.before +
    '\n    + ' + after + '\n\nReview against this exact revision before applying.' };
}

export async function main(stage, env, transport) {
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const result = await execute(stage, event, env, transport);
    if (result.output) appendFileSync(env.GITHUB_OUTPUT, result.output + '\n');
    appendFileSync(env.GITHUB_STEP_SUMMARY, result.note + '\n');
    return 0;
  } catch (error) {
    const code = error instanceof Refused ? error.message : 'unavailable-or-invalid';
    appendFileSync(env.GITHUB_STEP_SUMMARY, 'Feedback stopped at ' + stage + ' (' + code + '). No edit or retry.\n');
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv[2], process.env, fetch);
