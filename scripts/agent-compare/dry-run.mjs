import assert from 'node:assert/strict';
import {check, getTarget} from './check.mjs';
// Inert fake page, no Playwright import, file input, network, or actual account.
const cases = {
  success:'complete', stale:'preview', unexpectedOrigin:'preview', unreviewed:'preview',
  backendUnknown:'preview', production:'preview', challenge:'vercel', cold:'hydration',
  stalled:'hydration', unavailable:'private-input', denied:'tenant', otherCompany:'tenant',
  wrongRoute:'route', routeError:'route', changedTenant:'route', cleanup:'cleanup'
};
const gates = ['preview', 'private-input', 'route'];
const refusals = new Map();
for (const [i, stage] of gates.entries()) {
  for (const [field, value] of [
    ['repo', 'another/Kopplas'], ['serverBackendVerified', false], ['receiverVerified', false],
  ]) {
    const mode = field + '-' + stage;
    cases[mode] = stage;
    refusals.set(mode, { call: i + 1, field, value });
  }
}
assert.throws(() => getTarget('__proto__'));
assert.throws(() => getTarget(['crm']));
let count=0;
for (const key of ['crm','kalkyl']) for (const [mode,expected] of Object.entries(cases)) {
  const crm = key==='crm';
  const origin = crm ? 'https://kopplas-jzlx29snj-enhancior.vercel.app' : 'https://kopplas-f62akx61h-enhancior.vercel.app';
  const id = crm ? 'dpl_4dYm57jycpjqEgPjbGvR4gELRu9y' : 'dpl_4vB63oe3vLVvX8FbxNEyYV6pGDFW';
  const binding = getTarget(key);
  assert.ok(Object.isFrozen(binding));
  assert.equal(binding.id, id);
  assert.equal(binding.origin, origin);
  assert.equal(binding.path, crm ? '/customers' : '/jobs');
  const refusal = refusals.get(mode);
  let url='', fills=0, reads=0, closes=0, attests=0, contexts=0;
  const fail=()=>{throw new Error('DUMMY_PRIVATE_VALUE')};
  const page = {
    setDefaultTimeout(){}, url:()=>url,
    goto(u) {
      if (u!==origin+'/login') reads++;
      url=mode==='challenge'||(reads && mode==='wrongRoute') ? 'https://invalid.example/' : u;
      return {ok:()=>true};
    },
    getByRole(role,{name}) {
      assert.equal(name,role==='button'?'Logga in':crm?'Kunder':'Jobb/Order');
      return {waitFor(){},evaluate(fn){if(mode==='cold')fail();if(mode==='stalled')return new Promise(()=>{});return fn({__reactProps:1})},
        click(){url=origin+(mode==='denied'?'/login':'/dashboard')}};
    },
    getByLabel(name){return {getAttribute:()=>name==='E-post'?'email':'password',fill(){fills++}}},
    waitForURL(u){if(u!==url)fail()},
    getByTestId(id){
      assert.ok(['tenant-context',crm?'customers-failed':'job-list-error'].includes(id));
      return {waitFor(){},innerText:()=>mode==='otherCompany'||(reads && mode==='changedTenant')?'Dummy':'Elpro Demo AB',
        count:()=>Number(mode==='routeError')};
    }
  };
  const runner = {
    confirmTenant: () => true,
    attest(actual){attests++; assert.equal(actual,id); return {repo:'rthunborg/Kopplas', team:'enhancior', project:'kopplas', id,
      sha:mode==='stale'?'invalid':crm?'a824f85933a967ec6e69b026264b43ac71c06078':'91d979a8e843294287540fdd28759253b853151a',
      origin:mode==='unexpectedOrigin'?origin+'.invalid':origin, environment:mode==='production'?'production':'preview',
      state:'READY',protected:true,reviewed:mode!=='unreviewed',demoBackendVerified:mode!=='backendUnknown',
      serverBackendVerified:true, receiverVerified:true,
      ...(attests===refusal?.call ? {[refusal.field]:refusal.value} : {})}},
    freshRestrictedContext(actual){contexts++;assert.equal(actual,origin);return {newPage:()=>page,close(){closes++;if(mode==='cleanup')fail()}}},
    fillDemoOnly({email,password}){if(mode==='unavailable')fail();email.fill('demo@example.invalid');password.fill('DUMMY_PRIVATE_VALUE');return true}
  };
  const result=await check(key,runner);
  assert.equal(result.stage,expected,mode);
  assert.equal(result.ok,mode==='success');
  assert.equal(contexts,expected==='preview'?0:1);
  if (refusal) assert.equal(attests,refusal.call);
  if (mode==='success') assert.equal(attests,3);
  assert.equal(fills,['tenant','route','complete','cleanup'].includes(expected)?2:0);
  assert.equal(reads,['route','complete','cleanup'].includes(expected)?1:0);
  assert.equal(closes,expected==='preview'?0:1);
  assert.ok(!JSON.stringify(result).includes('DUMMY_PRIVATE_VALUE'));
  count++;
}
console.log(count+' offline mock cases passed. No live access tested.');
