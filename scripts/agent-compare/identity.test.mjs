import test from 'node:test';
import assert from 'node:assert/strict';
import {acquireIdentity, dispatchIdentity, forward, identityHeader} from './identity.mjs';
import {getTarget} from './check.mjs';
import {policy} from './policy.mjs';
import {backend} from './attest.mjs';

const sha = 'a'.repeat(40), now = 1000;
const env = {GITHUB_REPOSITORY:'rthunborg/Kopplas', GITHUB_EVENT_NAME:'workflow_dispatch',
  GITHUB_REF:'refs/heads/main',GITHUB_REF_PROTECTED:'true',GITHUB_RUN_ATTEMPT:'1',
  GITHUB_WORKFLOW_REF:'rthunborg/Kopplas/.github/workflows/agent-compare.yml@refs/heads/main',
  GITHUB_WORKFLOW_SHA:sha,GITHUB_SHA:sha,REVIEWED_MAIN:sha,GITHUB_RUN_ID:'123',
  ACTIONS_ID_TOKEN_REQUEST_URL:'https://example.actions.githubusercontent.com/token?api-version=2.0',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN:'INERT_GITHUB_REQUEST'};
const claims = {iss:'https://token.actions.githubusercontent.com',aud:'https://github.com/rthunborg',
  sub:'repo:rthunborg/Kopplas:environment:agent-compare-preview',
  repository_id:'1269069679',repository_owner_id:'53317458',repository_owner:'rthunborg',
  repository:env.GITHUB_REPOSITORY,ref:env.GITHUB_REF,sha,
  environment:'agent-compare-preview',event_name:'workflow_dispatch',
  workflow_ref:env.GITHUB_WORKFLOW_REF,workflow_sha:sha,run_id:'123',run_attempt:'1',
  nbf:now-5,iat:now-5,exp:now+300};
const jwt = payload => 'eyJhbGciOiJpbmVydCJ9.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.aW5lcnQ';
const reply = (code=200, location) => ({status:()=>code,headers:()=>({location})});

test('job binding rejects every changed identity field before minting',async()=>{
  dispatchIdentity(env);
  for (const field of Object.keys(env).filter(key=>!key.startsWith('ACTIONS_'))) {
    let sent = 0;
    await assert.rejects(acquireIdentity('crm',{...env,[field]:'invalid'},()=>{sent++;},()=>now));
    assert.equal(sent,0,field);
  }
});

test('identity endpoint and redirects are restricted before requesting a token',async()=>{
  for (const url of ['http://example.actions.githubusercontent.com/token',
    'https://example.invalid/token','https://actions.githubusercontent.com.invalid/token',
    'https://user@example.actions.githubusercontent.com/token',
    'https://example.actions.githubusercontent.com/token#a',
    'https://example.actions.githubusercontent.com/token?audience=other']) {
    let sent=0;
    await assert.rejects(acquireIdentity('crm',{...env,ACTIONS_ID_TOKEN_REQUEST_URL:url},()=>{sent++;},()=>now));
    assert.equal(sent,0);
  }
  let sent=0;
  await assert.rejects(acquireIdentity('crm',env,async(url,options)=>{
    sent++;
    assert.equal(new URL(url).searchParams.get('audience'),claims.aud);
    assert.equal(options.redirect,'error');
    assert.deepEqual(options.headers,{Authorization:'Bearer INERT_GITHUB_REQUEST'});
    return {ok:false};
  },()=>now));
  assert.equal(sent,1);
});

test('claims require exact repository IDs, workflow, environment and short expiry',async()=>{
  const make = payload => acquireIdentity('crm',env,async()=>({ok:true,json:async()=>({value:jwt(payload)})}),()=>now);
  await make(claims);
  await make({...claims,sub:'repo:rthunborg@53317458/Kopplas@1269069679:environment:agent-compare-preview'});
  for (const field of Object.keys(claims)) await assert.rejects(make({...claims,[field]:'invalid'}),field);
  for (const changes of [{exp:now+15},{exp:now+601},{nbf:now+1},{iat:now+1},
    {sub:'repo:rthunborg/Kopplas:ref:refs/heads/main'}]) await assert.rejects(make({...claims,...changes}));
});

for (const key of ['crm','kalkyl']) {
  const target=getTarget(key), receiver=backend+'/auth/v1/token?grant_type=password';
  const credential='INERT_DEMO_CREDENTIAL';
  const req=(method,url)=>({method,url,headers:{'X-Vercel-Trusted-Oidc-Idp-Token':'PAGE_SUPPLIED',
    ...(method==='POST'?{'content-type':'application/json'}:{})}});
  const identity=await acquireIdentity(key,env,async()=>({ok:true,json:async()=>({value:jwt(claims)})}),()=>now);
  test(key+' injects only on approved exact Preview; auth receives no identity',async()=>{
    const guard=policy(target), sends=[];
    const send=async(options)=>{sends.push(options);return reply();};
    await forward(guard,identity,req('GET',target.origin+'/login'),send,true);
    assert.equal(sends[0].headers[identityHeader],jwt(claims));
    assert.equal(sends[0].maxRedirects,0);
    assert.equal(Object.keys(sends[0].headers).filter(n=>n.toLowerCase()===identityHeader).length,1);
    guard.arm();
    await forward(guard,identity,req('POST',receiver),async options=>{
      assert.equal(Object.keys(options.headers).some(n=>n.toLowerCase()===identityHeader),false);
      sends.push({...options,body:credential});return reply();
    });
    assert.equal(sends.length,2);
    assert.equal(sends[0].body,undefined);
  });
  test(key+' refused targets send neither identity nor credentials and latch refusal',async()=>{
    const urls=['https://example.invalid/login',backend+'/other',target.origin+'.invalid/login',
      target.origin.replace('https:','http:')+'/login',target.origin+'/api/send',
      target.origin+'/login#fragment','https://user@'+target.host+'/login',
      getTarget(key==='crm'?'kalkyl':'crm').origin+'/login'];
    for (const url of urls) {
      let getSends=0;
      assert.equal(await forward(policy(target),identity,req('GET',url),()=>{getSends++;return reply();},true),undefined);
      assert.equal(getSends,0,'fresh GET must not send identity or credentials');
      const guard=policy(target); let sends=0, bodies=0;
      const send=()=>{sends++;bodies++;return reply();};
      assert.equal(await forward(guard,identity,req('POST',url),send),undefined);
      assert.equal(await forward(guard,identity,req('GET',target.origin+'/login'),send,true),undefined);
      assert.equal(sends,0); assert.equal(bodies,0);
    }
  });
  test(key+' external redirect is refused with zero subsequent destination sends',async()=>{
    const guard=policy(target); let sends=0;
    assert.equal(await forward(guard,identity,req('GET',target.origin+'/login'),async options=>{
      sends++;assert.equal(options.maxRedirects,0);return reply(302,'https://example.invalid/login');
    },true),undefined);
    assert.equal(await forward(guard,identity,req('GET','https://example.invalid/login'),()=>{sends++;}),undefined);
    assert.equal(sends,1);
  });
}

test('expired identity stops before sending and returned object does not serialize token',async()=>{
  let time=now;
  const identity=await acquireIdentity('crm',env,async()=>({ok:true,json:async()=>({value:jwt(claims)})}),()=>time);
  assert.equal(JSON.stringify(identity),'{}');
  time=claims.exp-15;
  let sends=0;
  await assert.rejects(forward(policy(getTarget('crm')),identity,
    {method:'GET',url:getTarget('crm').origin+'/login',headers:{}},()=>{sends++;},true));
  assert.equal(sends,0);
});
