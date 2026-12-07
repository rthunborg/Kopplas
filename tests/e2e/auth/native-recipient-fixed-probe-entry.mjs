/** Private inactive bridge for the existing hosted recipient controller and browser service. */
import { createHash } from 'node:crypto';

const ACTIVE = true;
const ENDPOINT = 'ws://127.0.0.1:33171/';
const STAGES = new Set(['INACTIVE', 'SOURCE', 'CONNECT', 'PROBE', 'DISCONNECT', 'COMPLETE']);
const bounded = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('FIXED_PROBE_DEADLINE')), ms);
  })]).finally(() => clearTimeout(timer));
};
let stage = 'INACTIVE', browser = null, result = null, disconnected = false, sourceDigest = null;
try {
  if (!ACTIVE || process.argv.length !== 2) throw Error('INACTIVE_FIXED_PROBE');
  stage = 'SOURCE';
  const { assertHosted } = await import('./native-recipient-runtime-metadata.mjs');
  const { requireSingleDependencyGraph, appLocations } = await import('./native-recipient-exact-app.mjs');
  const { BROWSER_ENDPOINT } = await import('./native-recipient-fixed-tls-browser.mjs');
  const { createRequire } = await import('node:module');
  const { join } = await import('node:path');
  assertHosted();
  const source = requireSingleDependencyGraph();
  if (BROWSER_ENDPOINT !== ENDPOINT || process.env.PW_TEST_CONNECT_WS_ENDPOINT !== ENDPOINT) throw Error('FIXED_ENDPOINT_REQUIRED');
  sourceDigest = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  const require = createRequire(join(appLocations().app, 'package.json'));
  if (require('@playwright/test/package.json').version !== '1.61.1') throw Error('PINNED_DRIVER_REQUIRED');
  const { chromium } = require('@playwright/test');
  const { runFixedRedirectGuardProbes } = await import('./fixed-three-redirect-probes.mjs');
  stage = 'CONNECT';
  browser = await chromium.connect(ENDPOINT, { timeout: 5000 });
  stage = 'PROBE';
  result = await bounded(runFixedRedirectGuardProbes(browser), 12000);
  if (result.status !== 'OBSERVED') throw Error('PROBE_NOT_OBSERVED');
  stage = 'DISCONNECT';
} catch { process.exitCode = 2; }
finally {
  if (browser) {
    try {
      // Same public connected-browser close/disconnect used by the retained driver readiness.
      // The service/container Stop remains solely with the existing controller's original finally path.
      await bounded(browser.close(), 2000);
      disconnected = !browser.isConnected();
    } catch { process.exitCode = 2; }
  }
  if (result?.status === 'OBSERVED' && disconnected && process.exitCode !== 2) stage = 'COMPLETE';
  const output = { kind: 'ERA_FIXED_REDIRECT_PROBE_BRIDGE_V1',
    status: stage === 'COMPLETE' ? 'OBSERVED' : 'UNAVAILABLE',
    stage: STAGES.has(stage) ? stage : 'INACTIVE', sourceDigest,
    probe: result, clientDisconnected: disconnected, browserServiceStop: 'EXISTING_EXTERNAL_CONTROLLER', acceptance: 0 };
  const raw = JSON.stringify(output);
  if (Buffer.byteLength(raw) > 4096) {
    process.stdout.write('{"kind":"ERA_FIXED_REDIRECT_PROBE_BRIDGE_V1","status":"UNAVAILABLE","stage":"PROBE","acceptance":0}\n');
    process.exitCode = 2;
  } else process.stdout.write(raw + '\n');
}