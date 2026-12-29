/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const crypto = require('node:crypto');
const DESIGN = '0ae91050880d2adefa921f09eced6d0fc0e23733';
const TREE = '2b4f52d6917578682f625ee37ea733b2d5a78744';
const desktop = Object.freeze({ width: 1440, height: 960 });
const mobile = Object.freeze({ width: 360, height: 640 });
const states = ['Ordinary', 'Empty', 'Error', 'Recovered'];
const appFields = states.flatMap(state => ['Desktop', 'Mobile'].map(view => 'app' + view + state));
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
// Only protected-main reviewed code may register a recipe. Dispatch never
// accepts routes, selectors, scripts, args, fixture paths or reference URLs.
const targets = freeze({
 crm: { version: 1, recipe: 'legacy-crm', fields: ['appSummary','designSummary','appDetail','designInlineCard'], reference: 'inline-card-only', referenceReason: 'The master has no separate linked customer record screen.', coverage: 'Legacy ordinary summary/detail only; mobile/error/retry unverified.' },
 kalkyl: { version: 1, recipe: 'legacy-kalkyl', fields: ['app','design'], reference: 'matched-workflow', referenceReason: 'Pinned master first job calculation section.', coverage: 'Legacy desktop ordinary only; mobile/error/retry unverified.' },
 notifications: { version: 1, recipe: 'personal-notifications', fields: [...appFields,'appDesktopFilteredEmpty','appMobileFilteredEmpty','appDesktopEmptyError','appMobileEmptyError','appDesktopEmptyRecovered','appMobileEmptyRecovered','appDesktopLeave','appMobileLeave','designDesktopNearest','designMobileNearest'], reference: 'nearest-only', referenceReason: 'No notification center, empty inbox, read failure or retry reference exists in the pinned master. Overview/Påminnelser is aggregate styling only; mobile master clips.', coverage: 'Attempted ordinary list, filtered reset, genuine empty unseeded recipient/read retry, bell/focus, scoped read denial, GET recovery and settled held-response leave. Check observations; no acknowledgement.' },
 'work-hours': { version: 1, recipe: 'membership-resource', fields: [...appFields,'appDesktopLeave','appMobileLeave','designDesktopNearest','designMobileNearest'], reference: 'nearest-controls-only', referenceReason: 'NO EXACT REFERENCE: the master has no private work-hours form or resource read failure/retry. Settings/Bjud in användare shares form-control styling only; invitation is not a schedule workflow and is never submitted.', coverage: 'Attempted ordinary disabled profile, active unconfigured profile, active resource read denial, refresh recovery, unsent lifecycle draft and held-response leave. Check observations; no form submission.' },
});
function dimensions(field) { return field.includes('Mobile') ? mobile : desktop; }
function uuid(value) { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw Error('Invalid synthetic fixture identity'); return value; }
const observationIds=Object.freeze(['ordinaryState','emptyState','errorState','recoveredState','tenantCue','filteredReset','emptyRetry','emptyBellFreshness','emptyFocus','bellFreshness','bellFocus','focus','mobileFit','lateReplies','lateCancellation','unsentControls','leaveHeldRead']);
function create(entries=targets) {
 for(const [name,value] of Object.entries(entries)) {
  if(!value||Object.keys(value).some(k=>!['version','recipe','fields','reference','referenceReason','coverage','route','heading'].includes(k))||value.version!==1||typeof value.referenceReason!=='string'||value.referenceReason.length<1||value.referenceReason.length>2000||typeof value.coverage!=='string'||value.coverage.length<1||value.coverage.length>2000)throw Error('Invalid reviewed registry');
  if(!/^[a-z][a-z0-9-]{0,39}$/.test(name)||!value||!['legacy-crm','legacy-kalkyl','personal-notifications','membership-resource','read-page','nonvisual'].includes(value.recipe)||!['none','nearest-only','nearest-controls-only','inline-card-only','matched-workflow'].includes(value.reference)||!Array.isArray(value.fields)||value.fields.length>20||new Set(value.fields).size!==value.fields.length||value.fields.some(x=>typeof x!=='string'||!/^(app|design)[A-Za-z]*$/.test(x)))throw Error('Invalid reviewed registry');
  if(value.recipe==='read-page'&&(typeof value.route!=='string'||!/^\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*$/.test(value.route)||value.route.length>80||typeof value.heading!=='string'||value.heading.length<1||value.heading.length>100||/[\u0000-\u001f]/.test(value.heading)))throw Error('Invalid reviewed read route');
  if(value.recipe!=='read-page'&&(Object.hasOwn(value,'route')||Object.hasOwn(value,'heading')))throw Error('Unexpected route descriptor');
  if(value.recipe==='nonvisual'&&(value.fields.length||value.reference!=='none'))throw Error('Invalid nonvisual recipe');
 }
 freeze(entries);
 function get(target){if(typeof target!=='string'||!Object.hasOwn(entries,target))throw Error('UNVERIFIED_UNREGISTERED_RECIPE');return entries[target];}
 function isLegacy(target){return ['legacy-crm','legacy-kalkyl'].includes(get(target).recipe);}
 function receipt(target){const r=get(target);return {recipeDigest:crypto.createHash('sha256').update(JSON.stringify(r)).digest('hex'),exactReference:r.reference==='matched-workflow'?'present':r.reference==='inline-card-only'?'partial-inline-only':'absent',referenceCoverage:r.reference,referenceReason:r.referenceReason,stateCoverage:r.coverage};}
 function route(target,fixture,empty=false){const r=get(target);if(r.recipe==='personal-notifications')return '/notifications';if(r.recipe==='membership-resource')return '/admin/users/'+uuid(empty?fixture.adminUserManagement?.resourceProfileMembershipId:fixture.adminUserManagement?.deactivatedResourceProfileMembershipId);if(r.recipe==='read-page')return r.route;throw Error('NOT_APPLICABLE_NO_READ_ROUTE');}
 function observations(){return Object.fromEntries(['Desktop','Mobile'].flatMap(view=>observationIds.map(id=>[view+id,'UNVERIFIED'])));}
 function validateObservations(value){const keys=Object.keys(observations());if(!value||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)||typeof value[k]!=='string'||!['PASSED','OBSERVED','UNVERIFIED','NOT_APPLICABLE'].includes(value[k])))throw Error('Invalid fixed observation receipt');return value;}
 return Object.freeze({targets:entries,get,isLegacy,dimensions,receipt,uuid,route,observations,validateObservations,create,DESIGN,TREE});
}
module.exports=create();
