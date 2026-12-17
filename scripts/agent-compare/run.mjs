import {check, getTarget} from './check.mjs';
import {attest} from './attest.mjs';
import {acquireIdentity, forward} from './identity.mjs';

import {policy} from './policy.mjs';
const key = process.env.COMPARE_TARGET;
let browser, result, guard, failure = 'deployment';
try {
  const target = getTarget(key);
  await attest(key);
  if (process.argv[2] === 'preflight') {
    console.log('Deployment and receiver verified');
  } else if (process.argv[2] === 'compare') {
    failure = 'identity';
    const identity = await acquireIdentity(key);
    failure = 'browser';
    const {chromium} = await import('playwright-core');
    browser = await chromium.launch({chromiumSandbox:true, env:{
      HOME:process.env.HOME, PATH:process.env.PATH, LANG:'C.UTF-8'
    }});
    guard = policy(target);
    result = await check(key, {
      attest: () => attest(key),
      async freshRestrictedContext(origin) {
        const context = await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
        await context.routeWebSocket('**/*', socket => socket.close());
        await context.route('**/*', async route => {
          const req = route.request();
          try {
            const response = await forward(guard, identity,
              {method:req.method(),url:req.url(),headers:req.headers()}, options => route.fetch(options),
              req.isNavigationRequest() && req.frame() === req.frame().page().mainFrame());
            if (!response) return await route.abort();
            await route.fulfill({response});
          } catch { await route.abort().catch(()=>{}); }
        });
        return context;
      },
      confirmTenant: () => guard.confirmTenant(),
      async fillDemoOnly({origin,email,password}) {
        if (origin !== target.origin || !process.env.DEMO_EMAIL || !process.env.DEMO_PASSWORD)
          return false;
        await email.fill(process.env.DEMO_EMAIL);
        await password.fill(process.env.DEMO_PASSWORD);
        guard.arm();
        return true;
      }
    });
    failure = result.ok ? 'auth' : result.stage;
    if (!result.ok || !guard.success()) throw Error('refused');
  } else throw Error('mode');
} catch (error) {
  if (error.message === 'trust') failure = 'missing deployment-specific approval';
  process.exitCode = 1;
} finally {
  if (browser) {
    try { await browser.close(); if (browser.isConnected()) throw Error(); }
    catch { failure = 'browser cleanup'; process.exitCode = 1; }
  }
  if (result) console.log(JSON.stringify({
    ...result, tenant:result.tenant && guard.success(), route:result.route && guard.success(),
    ok:result.ok && guard.success() && !process.exitCode,
    stage:process.exitCode ? failure : 'complete'
  }));
  if (process.exitCode) console.log('Agent Compare stopped at ' + failure);
}
