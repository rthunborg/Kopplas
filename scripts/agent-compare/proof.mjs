import {get} from 'node:https';
import {pathToFileURL} from 'node:url';
import {githubReader} from './attest.mjs';
import {proofHeaders} from './identity.mjs';
import {freshProof} from './fresh-proof.mjs';

// Node HTTPS preserves duplicate headers, has no cookie jar and never follows
// redirects. Each invocation gets its own connection and one absolute deadline.
async function readDocument(url, headers, signal, send) {
  const request = send(url, {headers, signal, agent:false});
  request.maxHeadersCount = 0; // retain all fields within Node's header byte cap
  const response = await new Promise((resolve, reject) => {
    request.once('error', reject);
    request.once('response', resolve);
  });
  const chunks = [];
  let size = 0;
  try {
    if (response.statusCode !== 200 || response.rawTrailers.length) throw Error('status');
    for await (const chunk of response) {
      size += chunk.length;
      if (size > 2000000) throw Error('size');
      chunks.push(chunk);
    }
    if (!response.complete || response.rawTrailers.length) throw Error('incomplete');
    return {url, method:'GET', signedOut:true, followed:false, status:response.statusCode,
      rawHeaders:response.rawHeaders, html:new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))};
  } finally { response.destroy(); }
}

export async function prove(env, request = fetch, send = get) {
  if (!env.COMPARE_REVIEW || env.DEMO_PASSWORD || env.DEMO_EMAIL) throw Error('inputs');
  const proof = await freshProof(env, env.COMPARE_REVIEW, githubReader(env, request));
  const headers = await proofHeaders(env, proof, request);
  const remaining = proof.deadline - Date.now();
  if (remaining <= 0 || remaining > 15000) throw Error('deadline');
  const response = await readDocument(proof.url, headers, AbortSignal.timeout(remaining), send);
  const result = proof.check(response);
  if (!result.resolverVerified || result.loginAllowed !== false) throw Error('verdict');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await prove(process.env)));
  } catch {
    console.log('Signed-out Preview proof incomplete');
    process.exitCode = 1;
  }
}
