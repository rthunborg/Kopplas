import {beginComparison} from './attest.mjs';
import {dispatchIdentity} from './identity.mjs';

const reject = () => { throw Error('review refused'); };
const windowMs = 60 * 60 * 1000;

export function reviewedChallenge(dispatch, github, record) {
  dispatchIdentity(dispatch);
  const key = dispatch.COMPARE_TARGET;
  if (typeof record !== 'string' || record.length > 8192) reject();
  let grant;
  try { grant = JSON.parse(record); } catch { reject(); }
  // Reject ambiguous duplicate keys and noncanonical encodings.
  if (!grant || JSON.stringify(grant) !== record) reject();
  const {target, workflow, environment, guard, issued, receipt, vercel} = grant;
  const now = Date.now();
  if (target !== key || workflow !== dispatch.GITHUB_WORKFLOW_REF ||
      environment !== 'agent-compare-preview' || guard !== github.guardCommit?.sha ||
      receipt?.main !== dispatch.GITHUB_WORKFLOW_SHA ||
      !Number.isSafeInteger(issued) || issued > now || issued < now-windowMs ||
      !Number.isSafeInteger(receipt?.expires) || receipt.expires <= now ||
      receipt.expires - issued > windowMs || typeof receipt.reviewHash !== 'string') reject();
  // GitHub facts are read separately. Never let a receipt replace them.
  const proof = beginComparison(key, dispatch.GITHUB_SHA, {...github, vercel}, receipt);
  return Object.freeze({...proof, deadline:Math.min(now + 15000,receipt.expires)});
}
