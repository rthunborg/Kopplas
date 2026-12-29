/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in contracts. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const registry=require('./scenarios.cjs');
const source=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
const scope=source.slice(source.indexOf('async function captureDocumentHours('),source.indexOf('module.exports = async function captureRegistered'));
const id='413c1994-11c1-4996-a962-716ead8a1111';
test('all six earlier recipe digests remain exact; no existing target is reused',()=>{
 const pins={crm:'4794e0f0b0356f9dfcf305639a220041c7728e71631f1194a3e9cbe690af3114',kalkyl:'cf2a43099c30074ee0f1c92236521a32ad4dd7c86f5ac8d65384b72f78fccacc',notifications:'4672536c6aad1cff7f200b3f6c12fa323969e00d4468e96589a347d848028c5b',offers:'39b57d126d920c7fa2c5db8169039b4bcbf48d2454cd803bc6cecefe9c4ed21d','offer-follow-up':'299751000c9342bb55be63c32741e591646ca764c340df0d9d3bb2b1e11d8fe1','work-hours':'95a0559fa68d0e759a3af4af566403e46148ba95b067b83df2754f5371242d55'};
 for(const [name,digest] of Object.entries(pins))assert.equal(registry.receipt(name).recipeDigest,digest);
 assert.equal(registry.get('document-owner-read').recipe,'document-owner-read');
 assert.equal(registry.get('person-schedule-draft').recipe,'person-schedule-draft');
});
test('new routes bind only exact local fixture membership and fixed files surface',()=>{
 assert.equal(registry.route('document-owner-read',{}),'/files');
 assert.equal(registry.route('person-schedule-draft',{adminUserManagement:{resourceProfileMembershipId:id}}),'/admin/users/'+id);
 for(const bad of ['../elsewhere','',null])assert.throws(()=>registry.route('person-schedule-draft',{adminUserManagement:{resourceProfileMembershipId:bad}}));
 for(const name of ['document-owner-read','person-schedule-draft']){
  assert.equal(registry.receipt(name).exactReference,'absent');
  assert.ok(registry.get(name).fields.every(x=>!/(Pending|Success|Recovered|Retention)/.test(x)));
 }
});
test('documents use real read-only repeated failure, never file or recovery operation',()=>{
 assert.match(scope,/files\?cursor=malformed/);
 assert.match(scope,/request\.method\(\)==='GET'/);
 assert.match(scope,/response\.finished\(\)/);
 assert.match(scope,/Läs in ägarlistorna igen/);
 assert.doesNotMatch(scope,/setInputFiles|requestSubmit|route\.fetch|route\.fulfill|\.submit\(|download|\.press\('Enter'\).*resource-save/);
 assert.ok(!scope.includes("name:'Försök läsa arbetstid igen'"));
 assert.ok(!scope.includes("name:'Försök igen',exact:true}).click"));
 assert.match(registry.get('document-owner-read').coverage,/remount UNVERIFIED/);
});
test('schedule validates actual fixture role, local unsaved state, no action and no fake status',()=>{
 assert.match(scope,/fixture\.workRole\.id/);assert.match(scope,/selectOption\(fixture\.workRole\.id\)/);
 assert.match(scope,/resource-unsaved-status/);assert.match(scope,/resource-save-status'\)\)\.toHaveCount\(0\)/);
 assert.doesNotMatch(scope,/resource-save'\)\.(?:click|tap|press)|resource-retry-save|plan-follow-up-confirm|\bsetContent\b/);
 assert.match(registry.get('person-schedule-draft').coverage,/#240 read-retry selector is absent/);
 assert.match(scope,/offerRequestAllowed\(request\.url\(\),request\.method\(\),signedIn\)/);
 assert.match(scope,/finally\{if\(context\)await context\.close\(\);\}/);
});
test('nearest document source is actual pinned master, never fallback state parity',()=>{
 const design=fs.readFileSync(path.join(__dirname,'design.cjs'),'utf8');
 assert.equal(registry.get('document-owner-read').reference,'nearest-document-upload');
 for(const text of ['Dokumentering','Foton och dokumentation','Släpp filer här'])assert.ok(design.includes(text));
 assert.equal(registry.get('person-schedule-draft').reference,'nearest-controls-only');
 assert.match(design,/else throw Error\('Unsupported canonical recipe'\)/);
});
