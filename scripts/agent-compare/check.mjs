// Trusted-runner contract. No CLI, environment secrets or browser startup.
function target(sha, id, host, path, heading, failure) {
  return Object.freeze({
    repo: 'rthunborg/Kopplas', team: 'enhancior', project: 'kopplas',
    sha, id, host, origin: 'https://' + host, path, heading, failure,
  });
}
const targets = Object.freeze({
  crm: target('a824f85933a967ec6e69b026264b43ac71c06078', 'dpl_4dYm57jycpjqEgPjbGvR4gELRu9y',
    'kopplas-jzlx29snj-enhancior.vercel.app', '/customers', 'Kunder', 'customers-failed'),
  kalkyl: target('91d979a8e843294287540fdd28759253b853151a', 'dpl_4vB63oe3vLVvX8FbxNEyYV6pGDFW',
    'kopplas-f62akx61h-enhancior.vercel.app', '/jobs', 'Jobb/Order', 'job-list-error'),
});
function requireTrue(ok) { if (ok !== true) throw new Error('check refused'); }

export function getTarget(key) {
  requireTrue(typeof key === 'string' && Object.hasOwn(targets, key));
  return targets[key];
}

export async function check(key, runner) {
  const result = { preview:false, vercel:false, tenant:false, route:false, closed:false };
  let stage = 'preview', context;
  try {
    const { repo, team, project, sha, id, origin, path, heading, failure } = getTarget(key);
    const verify = async () => {
      const d = await runner.attest(id);
      requireTrue(d.repo === repo && d.team === team && d.project === project && d.id === id &&
        d.sha === sha && d.origin === origin && d.environment === 'preview' && d.state === 'READY' &&
        d.protected === true && d.reviewed === true && d.demoBackendVerified === true &&
        d.serverBackendVerified === true && d.receiverVerified === true);
    };
    await verify();
    result.preview = true;
    stage = 'vercel';
    context = await runner.freshRestrictedContext(origin);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const at = p => requireTrue(page.url()===origin+p);
    const open = async p => {
      const response = await page.goto(origin+p,{waitUntil:'domcontentloaded'});
      requireTrue(response?.ok());
      at(p);
    };
    await open('/login');
    const submit = page.getByRole('button',{name:'Logga in',exact:true});
    await submit.waitFor({state:'visible'});
    result.vercel = true;
    stage = 'hydration';
    // Protected 95f362d3 login-and-tenant-context.e2e.spec.ts 36–67.
    let timer;
    try {
      requireTrue(await Promise.race([
        new Promise(resolve => { timer = setTimeout(()=>resolve(false),15000); }),
        submit.evaluate(el => new Promise(resolve => {
          const tick = () => Object.keys(el).some(k=>k.startsWith('__react'))
            ? resolve(true) : requestAnimationFrame(tick);
          tick();
        }),undefined,{timeout:15000})
      ]));
    } finally { clearTimeout(timer); }
    stage = 'private-input';
    await verify();
    at('/login');
    const email = page.getByLabel('E-post',{exact:true});
    const password = page.getByLabel('Lösenord',{exact:true});
    requireTrue(await email.getAttribute('type')==='email' && await password.getAttribute('type')==='password');
    requireTrue(await runner.fillDemoOnly({origin, email, password}));
    at('/login');
    stage = 'tenant';
    await submit.click();
    await page.waitForURL(origin+'/dashboard');
    const tenant = async p => {
      const label = page.getByTestId('tenant-context');
      await label.waitFor({state:'visible'});
      requireTrue((await label.innerText()).trim()==='Elpro Demo AB');
      at(p);
    };
    await tenant('/dashboard');
    requireTrue(await runner.confirmTenant());
    result.tenant = true;
    stage = 'route';
    await open(path);
    await tenant(path);
    await page.getByRole('heading',{name:heading,exact:true}).waitFor({state:'visible'});
    requireTrue(await page.getByTestId(failure).count()===0);
    await verify();
    await tenant(path);
    result.route = true;
    stage = 'complete';
  } catch { /* Only emit fixed stage codes. */ }
  finally {
    if (context) {
      try { await context.close(); result.closed=true; }
      catch { stage='cleanup'; }
    }
  }
  return {...result, stage, ok:stage==='complete' && result.closed};
}
