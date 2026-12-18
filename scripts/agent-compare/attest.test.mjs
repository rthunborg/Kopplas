import test from 'node:test';
import assert from 'node:assert/strict';
import { verify, backend } from './attest.mjs';
import { policy } from './policy.mjs';
import { getTarget } from './check.mjs';

for (const key of ['crm','kalkyl']) {
  const t = getTarget(key);
  const number = key === 'crm' ? 127 : 168;
  const id = key === 'crm' ? 8643486219 : 8636181107;
  const sha = 'a'.repeat(40);
  const creator = {login:'vercel[bot]'};
  const facts = {
    main:{protected:true,commit:{sha}},
    pr:{state:'open',number,base:{ref:'main'},head:{repo:{full_name:t.repo},sha:t.sha}},
    deploy:{id,sha:t.sha,environment:'Preview',production_environment:false,creator},
    status:{creator,state:'success',environment_url:t.origin},
    provider:{state:'success',target_url:'https://vercel.com/enhancior/kopplas/'+t.id.slice(4)}
  };
  const receiver = backend + '/auth/v1/token?grant_type=password';
  const review = {id:t.id,sha:t.sha,origin:t.origin,deployment:id,server:backend,browser:backend,
    receiver,company:'Elpro Demo AB',demoOnly:true,protected:true,machineAccess:true,
    expires:101,reviewHash:'b'.repeat(64)};
  test(key+' requires independent server, receiver and access evidence', () => {
    assert.equal(verify(key,sha,facts,review,100).id,t.id);
    assert.throws(()=>verify(key,sha,facts,undefined,100));
    for (const field of Object.keys(review)) {
      assert.throws(()=>verify(key,sha,facts,{...review,[field]:null},100));
    }
    assert.throws(()=>verify(key,sha,facts,review,101));
    for (const [part, changes] of [['deploy',{production_environment:true}],['main',{protected:false}],
      ['pr',{state:'closed'}],['status',{environment_url:t.origin+'.invalid'}],
      ['provider',{target_url:'https://example.invalid'}]]) {
      assert.throws(()=>verify(key,sha,{...facts,[part]:{...facts[part],...changes}},review,100));
    }
  });
  const reply = (code=200, location) => async()=>({status:()=>code,headers:()=>({location})});
  const route = t.origin+t.path;
  test(key+' requires authenticated root, tenant and explicit navigation',async()=>{
    const g=policy(t);
    const deny=()=>assert.fail('unexpected request');
    assert.equal(await g.allow('GET', t.origin+'/',deny),false);
    g.arm();
    assert.equal(await g.allow('POST',receiver,reply()),true);
    assert.equal(await g.allow('GET',t.origin+'/?_rsc=inert',reply(307,'/dashboard')),true);
    assert.equal(await g.allow('GET',route,deny,true),false);
    assert.equal(g.confirmTenant(),true);
    assert.equal(await g.allow('GET',route,deny),false);
    assert.equal(g.success(),false);
    assert.equal(await g.allow('GET',route,reply(),true),true);
    assert.equal(g.success(),true);
    assert.equal(await g.allow('POST',receiver,deny),false);
    assert.equal(g.success(),false);
  });
  test(key+' rejects redirects, failed Auth and writes',async()=>{
    const g=policy(t);
    g.arm();
    assert.equal(await g.allow('POST',receiver,reply(401)),false);
    assert.equal(g.confirmTenant(),false);
    const h=policy(t);
    h.arm();
    await h.allow('POST',receiver,reply());
    assert.equal(await h.allow('GET',t.origin+'/',reply(307,'https://example.invalid/dashboard')),false);
    assert.equal(h.confirmTenant(),false);
    for(const url of [route,receiver+'.invalid',t.origin+'/api/send']) {
      assert.equal(await policy(t).allow('POST',url,()=>assert.fail('unexpected write')),false);
    }
  });
}
