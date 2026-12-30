/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const registry = require('./scenarios.cjs');
const projections = Object.freeze({
 'users-directory': 'id,invited_email,status,role,created_at,invitation_expires_at',
 notifications: 'id,category,title,body,route,read_at,created_at',
 'work-hours': 'id,default_work_role_id,employment_percentage,person_work_hours(weekday,starts_at,ends_at,entry_kind,local_date,exception_kind)',
});
const controlPath = () => path.join(process.env.RUNNER_TEMP, 'compare-read-control.json');
const hitPath = () => path.join(process.env.RUNNER_TEMP, 'compare-read-hit.json');
function owned(file, cap = 2048) {
 const s = fs.lstatSync(file);
 if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || s.size > cap || s.uid !== process.getuid() || (s.mode & 0o077)) throw Error('Read control refused');
 return s;
}
function validate(value, now, run = process.env.GITHUB_RUN_ID) {
 if (!value || Array.isArray(value) || Object.keys(value).sort().join() !== 'actorId,expiresAt,kind,membershipId,nonce,run,scenario,tenantId' ||
   value.kind !== 'COMPARE_DENY_OWN_READ_V1' || value.run !== run || !/^[1-9][0-9]{0,19}$/.test(run || '') ||
   !['notifications','work-hours','users-directory'].includes(value.scenario) || !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= now || value.expiresAt > now + 30000) throw Error('Read control refused');
 for (const key of ['actorId','tenantId','nonce']) registry.uuid(value[key]);
 if(['notifications','users-directory'].includes(value.scenario)){if(value.membershipId!==null)throw Error('Read control refused');}else registry.uuid(value.membershipId);
 return value;
}
function matches(url, method, claims, control) {
 if (method !== 'GET' || url.origin !== 'http://127.0.0.1:54321' || url.username || url.password || url.hash || claims?.sub !== control.actorId || claims?.aud !== 'authenticated') return false;
 if (url.searchParams.get('tenant_id') !== 'eq.' + control.tenantId) return false;
 if(control.scenario==='users-directory'){
  const keys=['limit','offset','order','select','tenant_id'];
  return [...url.searchParams.keys()].sort().join()===keys.join() && url.pathname==='/rest/v1/tenant_memberships' && url.searchParams.get('select')===projections['users-directory'] && url.searchParams.get('offset')==='0' && url.searchParams.get('limit')==='500' && url.searchParams.get('order')==='created_at.desc,id.desc';
 }
 const keys=control.scenario==='notifications'?['limit','order','recipient_user_id','select','tenant_id']:['membership_id','select','tenant_id'];
 if([...url.searchParams.keys()].sort().join()!==keys.join())return false;
 if (control.scenario === 'notifications') return url.pathname === '/rest/v1/notifications' && url.searchParams.get('recipient_user_id') === 'eq.' + control.actorId && url.searchParams.get('select') === projections.notifications && url.searchParams.get('limit')==='100' && url.searchParams.get('order')==='created_at.desc';
 return url.pathname === '/rest/v1/person_profiles' && url.searchParams.get('membership_id') === 'eq.' + control.membershipId && url.searchParams.get('select') === projections['work-hours'];
}
const normalizedTag=Object.getOwnPropertySymbols(net._normalizeArgs([{}])).find(s=>net._normalizeArgs([{}])[s]===true);
function loopbackConnect(args) {
 let normalized;
 if(args.length===1&&Array.isArray(args[0])) {
  normalized=args[0];
  if(!normalizedTag||normalized[normalizedTag]!==true||normalized.length!==2||Object.keys(normalized).join()!=='0,1'||Object.getOwnPropertySymbols(normalized).length!==1||(normalized[1]!==undefined&&normalized[1]!==null&&typeof normalized[1]!=='function'))throw Error('Comparison server outbound refused');
 } else normalized=net._normalizeArgs(args);
 const options=normalized[0];
 if(!options||typeof options!=='object'||Array.isArray(options)||![Object.prototype,null].includes(Object.getPrototypeOf(options)))throw Error('Comparison server outbound refused');
 for(const key of ['host','port','path','lookup'])if(Object.getOwnPropertyDescriptor(options,key)?.get)throw Error('Comparison server outbound refused');
 const host=options.host===undefined?'localhost':options.host;
 if((options.path!==undefined&&options.path!==null)||options.lookup!==undefined||typeof host!=='string'||!['127.0.0.1','localhost','::1'].includes(host)||!['number','string'].includes(typeof options.port)||! /^(3000|54321)$/.test(String(options.port)))throw Error('Comparison server outbound refused');
}
function checkedConnect(original){return function(...args){loopbackConnect(args);return Reflect.apply(original,this,args);};}
function install() {
 // Only the trusted generated Next-start command opts in. Not global setup,
 // build, dependency install, arbitrary NODE_OPTIONS or production startup.
 if (!process.argv.some(x => /(?:^|[/\\])next$/.test(x)) || !process.argv.includes('start')) throw Error('Comparison preload refused');
 const connect = net.Socket.prototype.connect;
 net.Socket.prototype.connect = checkedConnect(connect);
 const original = globalThis.fetch;
 globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!['http://127.0.0.1:3000','http://127.0.0.1:54321','http://localhost:54321'].includes(url.origin) || url.username || url.password) throw Error('Comparison server outbound refused');
  let control;
  try { owned(controlPath()); control = validate(JSON.parse(fs.readFileSync(controlPath(),'utf8')), Date.now()); } catch { return original(input, init); }
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  let claims;
  try { const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(headers.get('authorization') || ''); claims = token && JSON.parse(Buffer.from(token[1].split('.')[1],'base64url').toString('utf8')); } catch { /* No matching authenticated read. */ }
  if (!matches(url, init?.method || (input instanceof Request ? input.method : 'GET'), claims, control)) return original(input, init);
  const hit = { kind: 'COMPARE_OWN_READ_DENIED', nonce: control.nonce, scenario: control.scenario };
  try { fs.writeFileSync(hitPath(),JSON.stringify(hit),{flag:'wx',mode:0o600}); } catch { owned(hitPath()); if (fs.readFileSync(hitPath(),'utf8') !== JSON.stringify(hit)) throw Error('Read evidence refused'); }
  return Response.json({code:'COMPARE_READ_UNAVAILABLE',message:'Controlled isolated read unavailable'},{status:400});
 };
}
function arm(target, fixture, membershipId) {
 registry.get(target);
 const control = validate({kind:'COMPARE_DENY_OWN_READ_V1',run:process.env.GITHUB_RUN_ID,scenario:target,nonce:randomUUID(),actorId:fixture.adminA.id,tenantId:fixture.tenantA.id,membershipId:['notifications','users-directory'].includes(target)?null:membershipId,expiresAt:Date.now()+30000},Date.now());
 fs.writeFileSync(controlPath(),JSON.stringify(control),{flag:'wx',mode:0o600});
 const identity = owned(controlPath());
 return () => {
  const actual = owned(controlPath());
  if (actual.dev !== identity.dev || actual.ino !== identity.ino || fs.readFileSync(controlPath(),'utf8') !== JSON.stringify(control)) throw Error('Read control custody refused');
  let observed=false;
  try {
   owned(hitPath());
   if (fs.readFileSync(hitPath(),'utf8') !== JSON.stringify({kind:'COMPARE_OWN_READ_DENIED',nonce:control.nonce,scenario:target})) throw Error('Read fault not observed');
   observed=true;
  } finally {
   // Our exact still-owned control is removed even if a fault was never hit;
   // an unknown/mismatched hit is never deleted or called cleanup success.
   fs.unlinkSync(controlPath());
   if(observed) fs.unlinkSync(hitPath());
  }
 };
}
if (process.env.AGENT_COMPARE_SERVER_PRELOAD === '1') install();
module.exports = { validate, matches, loopbackConnect, checkedConnect, arm, projections };
