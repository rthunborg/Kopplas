/* eslint-disable @typescript-eslint/no-require-imports -- pure fixed-environment regression. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'stack.cjs'),'utf8').replaceAll('\r\n','\n');
const start=source.indexOf('function clean(root) {'),end=source.indexOf('\nfunction regularTool(',start);
assert.ok(start>=0&&end>start);
// Execute only the existing pure environment constructor, not the stack module.
const clean=vm.runInNewContext('('+source.slice(start,end)+')',{
 path:path.posix,process:{env:{SUPABASE_INTERNAL_IMAGE_REGISTRY:'UNTRUSTED_PARENT_REGISTRY',EXTRA_PARENT:'UNTRUSTED_PARENT_VALUE'}}
});
test('fixed child environment selects the exact registry already required by image policy',()=>{
 assert.equal(clean('/inert/owned-root').SUPABASE_INTERNAL_IMAGE_REGISTRY,'public.ecr.aws');
});
test('all other closed environment operands remain exact with no parent inheritance',()=>{
 const env=clean('/inert/owned-root');
 const expected={PATH:'/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',HOME:'/inert/owned-root/home',DOCKER_HOST:'unix:///var/run/docker.sock',SUPABASE_NO_UPDATE_NOTIFIER:'1',SUPABASE_TELEMETRY_DISABLED:'1',DO_NOT_TRACK:'1',SUPABASE_SERVICES_HOSTNAME:'127.0.0.1',SUPABASE_INTERNAL_IMAGE_REGISTRY:'public.ecr.aws'};
 assert.deepEqual(Object.keys(env).sort(),Object.keys(expected).sort());
 for(const [key,value] of Object.entries(expected))assert.equal(env[key],value);
 assert.equal(Object.values(env).some(v=>v.includes('UNTRUSTED_PARENT')),false);
});
test('actual aggregate remains ordered over the changed stack plus the same three runtime modules',()=>{
 const pin=source.slice(source.indexOf('const sourcePin ='),source.indexOf('\nconst containerFormat'));
 assert.equal(pin,"const sourcePin = () => hash(Buffer.concat([fs.readFileSync(__filename), fs.readFileSync(path.join(__dirname, 'stack-policy.cjs')), fs.readFileSync(path.join(__dirname, 'stack-cli-evidence.cjs')), fs.readFileSync(path.join(__dirname, 'stack-relay-evidence.cjs'))]));");
 assert.equal((source.match(/SUPABASE_INTERNAL_IMAGE_REGISTRY/g)||[]).length,1);
});
