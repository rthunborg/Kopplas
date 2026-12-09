// Diagnostic-only native INT001 serial prefix.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import * as listIO from 'node:fs';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
export const BASE="61c34d51655e078622175963c5bf782c4dfeb82a", REF="refs/heads/codex/diagnostic-e15-int001-serial-prefix-20261209";
export const SELECTORS=Object.freeze(["/[/]tests[/]e2e[/]scheduling-views[.]atdd[.]e2e[.]spec[.]ts$/:281","/[/]tests[/]e2e[/]scheduling-views[.]atdd[.]e2e[.]spec[.]ts$/:364","/[/]tests[/]e2e[/]scheduling-views[.]atdd[.]e2e[.]spec[.]ts$/:378","/[/]tests[/]e2e[/]scheduling-views[.]atdd[.]e2e[.]spec[.]ts$/:990"]);
export const EXPECTED=Object.freeze([{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":281,"column":7,"titleSHA256":"da7ecd54d60a66a48fb860b1e8488a1c4001a40c428eb3a28bed8beeaba2f4e0","nativeSpecIDSHA256":"6e34db53a74f45e03c2edd7d573c08f0af1f32bd33c51973a5ae1d55f667d8ef","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":281,"column":7,"titleSHA256":"e93773b27062066976b6e7341415d4a5370692651645a68c82ff22682fa5dd92","nativeSpecIDSHA256":"8b633a119e0cc00d823165e3bfcebe56db31367286d448dd7a29693370014e84","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":281,"column":7,"titleSHA256":"12dfbebab05b85ccd60a06ea5b46083a5234bc6751cd59a520be5f63e2e18f01","nativeSpecIDSHA256":"81ddf26f8ec9d5e58ef0b0df9a813d6b1cfdc9eb5d8a26a4e2c7e392a8163300","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":281,"column":7,"titleSHA256":"894a6b6db99e70b6425577062bba2aa0a879da94e360b8a04aff21bebf6e47a3","nativeSpecIDSHA256":"ef5318cc9ca7522389512bcadddcc908a1a0c6afeadd0f99f4778ceca4cec0eb","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":364,"column":7,"titleSHA256":"b3ee7a0d0d91dfa991eca63bcda44c15d2303628ea7823d994b1c4c983bb569f","nativeSpecIDSHA256":"f9125b6de57127eae92e01f4afbd255a757e98251a2e9009e6ad24e7a1b8b023","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":364,"column":7,"titleSHA256":"107cd0fea5188eda6d4e9522c4f0c15d0e8029054a07de64f5df5970a5244533","nativeSpecIDSHA256":"2aa016980d55e9274df3ca65edc451b2fbf8832dd992d5abc14581d32ac9a48e","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":378,"column":5,"titleSHA256":"78e9d8981e3cbf02cc0099428f0c645c35ff84c327b0f5853a493991331e59dc","nativeSpecIDSHA256":"b8f8d566ef8c5760ec03a5d97c585767ea6e635d2a771597ccc3bb384d01d09a","project":"chromium","testIndex":0},{"file":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","line":990,"column":1,"titleSHA256":"f674649b4f561f7df1890c5eb71288dee0dcb92b99a55bde64d86b3847ac2660","nativeSpecIDSHA256":"21896d9c3933dc50ea896a4c53021c3a46316170a780313b7a79fbcf6db732a6","project":"chromium","testIndex":0}]);
export const PINS=Object.freeze({"package.json":{"sha256":"a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264","gitBlob":"5a303b5b21e8f5b8184fd95ce5a58a32043d9a94","bytes":2981},"playwright.config.ts":{"sha256":"82d974a9810ab79fc0b841fe2d83c7d341eed129198fa06181d864b989f0ee4d","gitBlob":"84e4938d445adde1cc7fbd4b5f422ad6096122bd","bytes":5271},"pnpm-lock.yaml":{"sha256":"d067d7f5c8fd23449ddbf5b8be5e608711d9ba50c8cd56d5a5a357adf9b1cea3","gitBlob":"751a3a7eff3b011da0abbb446573392209f1f8d3","bytes":162204},"scripts/ci/browser-runtime.mjs":{"sha256":"6e458a649d018c0dfff6ca7f536c94e58e6b936eba804e7df032e024b6156d28","gitBlob":"5e072009310055a6c8c2d204f1adabc3767be7ff","bytes":7169},"scripts/ci/with-calendar-feed-runtime.mjs":{"sha256":"55868371f550f561af9dabecf226b54abe0fbbf1d6c8b90debcac5de60680aa5","gitBlob":"b378bf67e3bf7210cf906239467f109d99743d79","bytes":66039},"scripts/verify/check-local-supabase-reset.mjs":{"sha256":"f543832ca08b09d675d76411ce66800d7ca7814213bd3155d8b5f950cd67a98d","gitBlob":"e09e5d0f89c1feeb5d4b3f7e7915208f723321b2","bytes":5183},"supabase/config.toml":{"sha256":"2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed","gitBlob":"83df3179be2226e8ceddeb7ba3429bfa2d4943a9","bytes":17832},"supabase/seed.sql":{"sha256":"a2d6f0ab9a1eb1e507971a0c936fd8f3b318550892ef8120fc41eb0a99c4f389","gitBlob":"3764665adcbcabd21e6857b311eb466d79c3244f","bytes":12710},"tests/e2e/auth/auth-mail-callback.e2e.spec.ts":{"sha256":"f30e20e9a3c6c9d37985308dd89f668832793ff040f6f5699d9051af38d01550","gitBlob":"28e1d725f87008ebca41a6ab4bc88186e16db20e","bytes":13759},"tests/e2e/auth/login-and-tenant-context.e2e.spec.ts":{"sha256":"58f55da82b9ad4701edf10c632e0a00c08aa4434953a10c30d54b2949246c332","gitBlob":"d6ad6538d56e273419d8845e0db43e7b5eb5fafd","bytes":24407},"tests/e2e/auth/role-aware-phase-a-surface.atdd.e2e.spec.ts":{"sha256":"2b23fbd4bd6f7c4d11fa0e7c14ad914b209e2e8c6ca99e4086da3286f89e67da","gitBlob":"16b2d4f1c2f59d4090bcb8adb99872eded9bb03a","bytes":62256},"tests/e2e/calendar-feed.e2e.spec.ts":{"sha256":"ea3e477d12e2f76fea44c9ecba91f4d304b5b88160021548e0995f7e798e6d0f","gitBlob":"fd0a06c7e63fc414122799aba1dea845d8ab6b2a","bytes":28818},"tests/e2e/dashboard/dashboard-design.e2e.spec.ts":{"sha256":"8857ac9b434c4244da5ce4da49a64fc346f1370730f7cc738cc8818a4887b207","gitBlob":"3c766b7c654bf9c25b4ce9bec340a462bb8cc7a2","bytes":6226},"tests/e2e/global-setup.ts":{"sha256":"a970b722c29d37d87f83e29f33f9a78db0097201920916e5b5c32aa5bcd9705b","gitBlob":"c2d8568caa99445343dfcf56ae247b64466f3cab","bytes":58140},"tests/e2e/global-teardown.ts":{"sha256":"874c3f829358bd8df3e4ddc08119cb327a07bb17e215a6523a28a73561226428","gitBlob":"3bff9253ef2cccf31d5ecb448e949163cf935c39","bytes":3651},"tests/e2e/my-day.e2e.spec.ts":{"sha256":"9e2146e19ec35f0a2d22a85b7247cf79216172690e8e08155071c224cbe55bec","gitBlob":"5422f10379896818f4b13126adbd7012ddce3af8","bytes":140907},"tests/e2e/scheduling-views.atdd.e2e.spec.ts":{"sha256":"937d486d2d545f4e53b2299bca521eef9cc017dc17aaf2d74982e4b3739bc5bc","gitBlob":"126951166f75629aab1223fad6e57750980a897e","bytes":168708},"tests/e2e/shared-field-surfaces.e2e.spec.ts":{"sha256":"f93b537a9e9dad5fb9c7651ee290c64377cc3ce5121d240e792527d975bd0f71","gitBlob":"6f073ae9f83786c0d7d7285964936f04382c0078","bytes":22426},"tests/e2e/time-reports.e2e.spec.ts":{"sha256":"160fff5e126f712d66c8bcccc4c46efb1f0f0318dbc14851dcd67dfd4089fe69","gitBlob":"8845790da1abb103cface16d41ed2e1e1e6cbab4","bytes":21951},"tests/support/job-events-fetch-fault.cjs":{"sha256":"5c791f38626929e59e09128ed7b824d8abf807d076795f2f16257c04994d4a1e","gitBlob":"deca28460391b6f66ed1240623fc5c1e6176c25b","bytes":10586},"tests/support/test-env.ts":{"sha256":"03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0","gitBlob":"f30ddbeae604e9a383712edcea04fd2d8f4302cc","bytes":12006},"tests/e2e/support/scheduling-views-atdd.ts":{"sha256":"d649d32dbb65ec60b560864142a265926e1a3278752c363ef8f01217d047454e","gitBlob":"5f82013a9b0bce4eeedfbb94cd5f6e97054bc545","bytes":58265},"tests/e2e/support/booking-editor-atdd.ts":{"sha256":"75b3ff3636ff483e7faf77a98476e7f2ecc625e00137e59bda1aceb25387875a","gitBlob":"180b48b5c4a43585ea7fc8225109bc7557e8243b","bytes":41815},"tests/e2e/support/resource-cdp-attachment.ts":{"sha256":"c904322c0897223b02663da0d1c820750f68cfc9d74737894dc0b1b1d0c9c804","gitBlob":"4473538bc594f9b75ec1e7be718c151da6100bdf","bytes":2795}});
const SELF='scripts/diagnostics/e15-int001-serial-prefix.mjs', FLOW='.github/workflows/epic-15-int001-serial-prefix.yml';
export const ARGS=Object.freeze(['exec','playwright','test',...SELECTORS,'--project=chromium','--workers=1','--retries=1','--reporter=json']);
const CAP=24*1024*1024;
const need=(ok)=>{if(!ok)throw Error('INT001_PREFIX_REFUSED');};
const digest=x=>createHash('sha256').update(x).digest('hex');
const key=c=>JSON.stringify([c.file,c.line,c.column,c.titleSHA256,c.nativeSpecIDSHA256,c.project,c.testIndex]);
// Same structured native errorLocation method: no message/stack/stdout fallback.
export const LOCATION_MAP=Object.freeze({"schema":1,"kind":"INT001_RETRY0_STRUCTURED_ERROR_LOCATION_MAP","input":"result.errorLocation_ONLY","sources":[{"alias":"INT001_SPEC","relative":"tests/e2e/scheduling-views.atdd.e2e.spec.ts","gitBlob":"126951166f75629aab1223fad6e57750980a897e","sha256":"937d486d2d545f4e53b2299bca521eef9cc017dc17aaf2d74982e4b3739bc5bc","bytes":168708,"lineCount":2150,"ranges":[[13,14,"MODULE_CONFIGURATION_SITE"],[233,248,"FILE_AFTER_EACH_SITE"],[957,988,"RESPONSE_RECORDING_BOUNDARY_SITE"],[990,990,"INT001_REGISTRATION_SITE"],[991,993,"INITIAL_SEED_SIGNIN_OPEN_SHARED_SITE"],[994,994,"MANAGER_TAB_COUNT_ASSERTION_SITE"],[995,995,"MANAGER_REASSIGNMENT_ASSERTION_SITE"],[996,998,"OWN_ROLE_TARGET_AND_ORIGIN_SITE"],[999,1638,"CAPTURE_AND_ROLE_HELPER_SITE"],[1639,1648,"MONTOR_LOGIN_NEUTRAL_NAVIGATION_SITE"],[1649,1649,"NEUTRAL_DOCUMENT_ASSERTION_SITE"],[1650,1660,"RESPONSE_SESSION_SETUP_SITE"],[1661,1661,"RESPONSE_BROWSER_VERSION_GUARD_SITE"],[1662,1663,"RESPONSE_FRAME_GUARD_SITE"],[1664,1670,"INITIAL_RESPONSE_DELIVERY_SETUP_SITE"],[1671,1684,"INITIAL_CONTROLLED_NAVIGATION_DRAIN_SITE"],[1685,1685,"INITIAL_RESPONSE_PRESENT_ASSERTION_SITE"],[1686,1686,"INITIAL_RESPONSE_HTTP_OK_ASSERTION_SITE"],[1687,1688,"INITIAL_RESPONSE_COMPLETION_ASSERTION_SITE"],[1689,1691,"INITIAL_NATIVE_CLIENT_QUALIFICATION_SITE"],[1692,1701,"DATE_CHANGE_AND_QUALIFICATION_SITE"],[1702,1702,"OWN_ROLE_TAB_ASSERTIONS_SHARED_SITE"],[1703,1703,"OWN_VISIBLE_BOOKING_IDS_ASSERTION_SITE"],[1704,1704,"OWN_ROLE_HIDDEN_CONTROLS_ASSERTIONS_SHARED_SITE"],[1705,1705,"OWN_ROLE_REASSIGNMENT_ABSENCE_ASSERTION_SITE"],[1706,1706,"PEER_ASSIGNEE_ABSENCE_ASSERTION_SITE"],[1707,1726,"ROLE_FAILURE_LATCH_AND_RELEASE_SITE"],[1727,1729,"CAPTURE_PAYLOAD_PRESENT_ASSERTION_REGION"],[1730,1730,"CAPTURE_PAYLOAD_PRIVACY_ASSERTIONS_SHARED_SITE"],[1731,1731,"CLIENT_RELEASE_GUARD_SITE"],[1732,1732,"DENIED_ROLE_ENTRY_SITE"],[1733,1733,"DENIED_ROLE_ASSERTIONS_SHARED_SITE"],[1734,1743,"FINAL_FAILURE_AND_CLEANUP_SITE"]]},{"alias":"SCHEDULING_SHARED_FIXTURE","relative":"tests/e2e/support/scheduling-views-atdd.ts","gitBlob":"5f82013a9b0bce4eeedfbb94cd5f6e97054bc545","sha256":"d649d32dbb65ec60b560864142a265926e1a3278752c363ef8f01217d047454e","bytes":58265,"lineCount":752,"ranges":[[1,18,"SHARED_HELPER_MODULE_SITE"],[19,22,"HELPER_DECLARATION_001"],[23,25,"SHARED_HELPER_MODULE_SITE"],[26,43,"HELPER_DECLARATION_002"],[44,44,"HELPER_DECLARATION_003"],[45,46,"HELPER_DECLARATION_002"],[47,47,"HELPER_DECLARATION_004"],[48,55,"HELPER_DECLARATION_005"],[56,56,"HELPER_DECLARATION_006"],[57,57,"HELPER_DECLARATION_007"],[58,58,"HELPER_DECLARATION_008"],[59,62,"HELPER_DECLARATION_002"],[63,76,"SHARED_HELPER_MODULE_SITE"],[77,205,"HELPER_DECLARATION_009"],[206,219,"SHARED_HELPER_MODULE_SITE"],[220,237,"HELPER_DECLARATION_010"],[238,288,"SHARED_HELPER_MODULE_SITE"],[289,289,"HELPER_DECLARATION_011"],[290,303,"HELPER_DECLARATION_012"],[304,327,"HELPER_DECLARATION_013"],[328,352,"HELPER_DECLARATION_014"],[353,389,"HELPER_DECLARATION_015"],[390,390,"HELPER_DECLARATION_016"],[391,391,"HELPER_DECLARATION_017"],[392,392,"HELPER_DECLARATION_018"],[393,466,"HELPER_DECLARATION_019"],[467,471,"HELPER_DECLARATION_020"],[472,479,"HELPER_DECLARATION_021"],[480,483,"HELPER_DECLARATION_022"],[484,506,"HELPER_DECLARATION_023"],[507,507,"HELPER_DECLARATION_024"],[508,511,"HELPER_DECLARATION_025"],[512,514,"HELPER_DECLARATION_026"],[515,518,"HELPER_DECLARATION_027"],[519,519,"HELPER_DECLARATION_028"],[520,520,"SHARED_HELPER_MODULE_SITE"],[521,563,"HELPER_DECLARATION_029"],[564,569,"HELPER_DECLARATION_030"],[570,575,"HELPER_DECLARATION_031"],[576,580,"HELPER_DECLARATION_032"],[581,581,"HELPER_DECLARATION_033"],[582,582,"HELPER_DECLARATION_034"],[583,589,"HELPER_DECLARATION_035"],[590,596,"HELPER_DECLARATION_036"],[597,599,"HELPER_DECLARATION_037"],[600,604,"HELPER_DECLARATION_038"],[605,609,"HELPER_DECLARATION_039"],[610,612,"HELPER_DECLARATION_040"],[613,629,"HELPER_DECLARATION_041"],[630,654,"HELPER_DECLARATION_042"],[655,658,"SHARED_HELPER_MODULE_SITE"],[659,662,"HELPER_DECLARATION_043"],[663,663,"HELPER_DECLARATION_044"],[664,664,"HELPER_DECLARATION_045"],[665,665,"SHARED_HELPER_MODULE_SITE"],[666,733,"HELPER_DECLARATION_046"],[734,734,"SHARED_HELPER_MODULE_SITE"],[735,744,"HELPER_DECLARATION_047"],[745,752,"SHARED_HELPER_MODULE_SITE"]]},{"alias":"BOOKING_SHARED_FIXTURE","relative":"tests/e2e/support/booking-editor-atdd.ts","gitBlob":"180b48b5c4a43585ea7fc8225109bc7557e8243b","sha256":"75b3ff3636ff483e7faf77a98476e7f2ecc625e00137e59bda1aceb25387875a","bytes":41815,"lineCount":555,"ranges":[[1,105,"SHARED_HELPER_MODULE_SITE"],[106,123,"HELPER_DECLARATION_001"],[124,124,"HELPER_DECLARATION_002"],[125,126,"HELPER_DECLARATION_001"],[127,127,"HELPER_DECLARATION_003"],[128,135,"HELPER_DECLARATION_004"],[136,136,"HELPER_DECLARATION_005"],[137,137,"HELPER_DECLARATION_006"],[138,138,"HELPER_DECLARATION_007"],[139,142,"HELPER_DECLARATION_001"],[143,152,"SHARED_HELPER_MODULE_SITE"],[153,182,"HELPER_DECLARATION_008"],[183,184,"SHARED_HELPER_MODULE_SITE"],[185,377,"HELPER_DECLARATION_009"],[378,496,"HELPER_DECLARATION_010"],[497,497,"HELPER_DECLARATION_011"],[498,498,"HELPER_DECLARATION_012"],[499,499,"HELPER_DECLARATION_013"],[500,500,"HELPER_DECLARATION_014"],[501,501,"HELPER_DECLARATION_015"],[502,502,"HELPER_DECLARATION_016"],[503,504,"HELPER_DECLARATION_017"],[505,511,"HELPER_DECLARATION_018"],[512,512,"HELPER_DECLARATION_009"],[513,513,"HELPER_DECLARATION_019"],[514,544,"HELPER_DECLARATION_020"],[545,546,"HELPER_DECLARATION_009"],[547,555,"SHARED_HELPER_MODULE_SITE"]]},{"alias":"RESOURCE_SHARED_FIXTURE","relative":"tests/e2e/support/resource-cdp-attachment.ts","gitBlob":"4473538bc594f9b75ec1e7be718c151da6100bdf","sha256":"c904322c0897223b02663da0d1c820750f68cfc9d74737894dc0b1b1d0c9c804","bytes":2795,"lineCount":67,"ranges":[[1,6,"SHARED_HELPER_MODULE_SITE"],[7,19,"HELPER_DECLARATION_001"],[20,20,"SHARED_HELPER_MODULE_SITE"],[21,30,"HELPER_DECLARATION_002"],[31,67,"SHARED_HELPER_MODULE_SITE"]]}],"unavailableReasons":["NO_ERROR_LOCATION","NO_SELECTED_FAILURE","NOT_SELECTED_RETRY","ERROR_CORRESPONDENCE_UNAVAILABLE","LOCATION_SHAPE_UNSUPPORTED","LINE_OR_COLUMN_UNSUPPORTED","REPORTED_PATH_UNSUPPORTED","AMBIGUOUS_OR_DUPLICATE","LEXICAL_RANGE_UNMAPPED"],"association":"EXACT_REPORTED_PATH_TO_VERIFIED_CHECKOUT_AND_FROZEN_SOURCE","assertionSiteAuthority":"UNKNOWN_NOT_INFERRED","cause":"UNKNOWN","acceptance":false});
export function unavailableLocation(reason){return{locationStatus:'UNAVAILABLE',reason,sourceAlias:null,lexicalRegion:null};}
export function classifyLocation(value,cwd,map=LOCATION_MAP){
  if(value===undefined||value===null)return unavailableLocation('NO_ERROR_LOCATION');
  if(typeof value!=='object'||Array.isArray(value)||JSON.stringify(Object.keys(value).sort())!=='["column","file","line"]')return unavailableLocation('LOCATION_SHAPE_UNSUPPORTED');
  const {file,line,column}=value;
  if(typeof file!=='string'||file.length>1024)return unavailableLocation('LOCATION_SHAPE_UNSUPPORTED');
  if(!Number.isSafeInteger(line)||!Number.isSafeInteger(column)||line<1||column<1||column>65536)return unavailableLocation('LINE_OR_COLUMN_UNSUPPORTED');
  const matches=map.sources.filter(s=>file===cwd+'/'+s.relative);
  if(matches.length===0)return unavailableLocation('REPORTED_PATH_UNSUPPORTED');
  if(matches.length!==1)return unavailableLocation('AMBIGUOUS_OR_DUPLICATE');
  const source=matches[0];if(line>source.lineCount)return unavailableLocation('LINE_OR_COLUMN_UNSUPPORTED');
  const regions=source.ranges.filter(([low,high])=>low<=line&&line<=high);
  if(regions.length===0)return unavailableLocation('LEXICAL_RANGE_UNMAPPED');
  if(regions.length!==1)return unavailableLocation('AMBIGUOUS_OR_DUPLICATE');
  return{locationStatus:'AVAILABLE_REPORTED_SOURCE_SITE',reason:'NONE',sourceAlias:source.alias,lexicalRegion:regions[0][2]};
}

function nativeOutcome(attempts) {
  const passed=attempts.some(a=>a.status==='passed');
  const failed=attempts.some(a=>a.status==='failed'||a.status==='timedOut');
  return failed ? (passed?'flaky':'unexpected') : (passed?'expected':'skipped');
}

export function exactRows(report,cwd,listing){
  need(report && typeof report==='object' && Array.isArray(report.errors) && report.errors.length===0);
  const c=report.config, projects=c?.projects;
  need(c?.rootDir===join(cwd,'tests/e2e') && c.workers===1 && c.forbidOnly===true && Array.isArray(projects) && projects.length===1);
  need(projects[0].name==='chromium' && projects[0].retries===1 && projects[0].repeatEach===1 && projects[0].testDir===join(cwd,'tests/e2e'));
  need(Array.isArray(report.suites) && report.suites.length===1);
  const suite=report.suites[0];
  need(suite.file==='scheduling-views.atdd.e2e.spec.ts' && (suite.suites===undefined || (Array.isArray(suite.suites) && suite.suites.length===0)));
  need(Array.isArray(suite.specs) && suite.specs.length===EXPECTED.length);
  const workersByRetry=[new Map(),new Map()];
  return suite.specs.map((spec,index)=>{
    const selected=index===EXPECTED.length-1;
    need(spec?.file===suite.file && typeof spec.title==='string' && spec.title.length<=1000);
    need(typeof spec.id==='string' && /^[a-f0-9]{20}-[a-f0-9]{20}$/.test(spec.id) && Array.isArray(spec.tests) && spec.tests.length===1);
    const t=spec.tests[0];
    need(t?.projectName==='chromium' && t.expectedStatus==='passed' && Array.isArray(t.results) && t.results.length<=2);
    need(Number.isSafeInteger(spec.line) && Number.isSafeInteger(spec.column));
    const r={file:'tests/e2e/'+spec.file,line:spec.line,column:spec.column,titleSHA256:digest(spec.title),nativeSpecIDSHA256:digest(spec.id),project:'chromium',testIndex:0};
    need(key(r)===key(EXPECTED[index]));
    if(listing){need(t.results.length===0);return r;}
    need(typeof spec.ok==='boolean');
    r.outcome=t.status;r.ok=spec.ok;
    r.attempts=t.results.map((a,i)=>{
      need(a?.retry===i && ['passed','failed','timedOut','skipped','interrupted'].includes(a.status));
      need(Number.isSafeInteger(a.workerIndex) && a.workerIndex>=-1 && Number.isFinite(a.duration) && a.duration>=0 && a.duration<=1800000);
      need(Array.isArray(a.errors) && a.errors.length<=10000);
      const runner=a.workerIndex===-1;
      if(runner)need(a.duration===0 && ((a.status==='skipped' && a.errors.length===0)||(a.status==='failed' && a.errors.length>0)));
      const workers=workersByRetry[i];
      if(!runner && !workers.has(a.workerIndex))workers.set(a.workerIndex,workers.size);
      const workerGroup=runner?null:workers.get(a.workerIndex);
      const failureLocation=!selected?unavailableLocation('OUTSIDE_INT001')
        : i!==0?unavailableLocation('NOT_SELECTED_RETRY')
        : !['failed','timedOut'].includes(a.status)?unavailableLocation('NO_SELECTED_FAILURE')
        : a.errors.length!==1?unavailableLocation('ERROR_CORRESPONDENCE_UNAVAILABLE')
        : classifyLocation(a.errorLocation,cwd);
      return {retry:a.retry,status:a.status,durationMs:a.duration,errorCount:a.errors.length,
        resultOrigin:runner?'RUNNER_RESULT':'WORKER_RESULT',workerGroup,failureLocation};
    });
    need(r.outcome===nativeOutcome(r.attempts) && r.ok===(r.outcome!=='unexpected'));
    return r;
  });
}
export function validCreation(env,event,head,parents,changes){
  need(env.GITHUB_REPOSITORY==='rthunborg/Kopplas' && env.GITHUB_EVENT_NAME==='push' && env.GITHUB_REF===REF && env.GITHUB_JOB==='general-int001-prefix');
  need(env.RUNNER_ENVIRONMENT==='github-hosted' && env.GITHUB_RUN_ATTEMPT==='1' && env.GITHUB_WORKFLOW_REF==='rthunborg/Kopplas/'+FLOW+'@'+REF && /^\d+$/.test(env.GITHUB_RUN_ID||''));
  need(env.GITHUB_ACTOR==='rthunborg' && env.GITHUB_ACTOR_ID==='53317458' && env.GITHUB_TRIGGERING_ACTOR==='rthunborg');
  need(/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||'') && head===env.GITHUB_SHA && parents===head+' '+BASE);
  need(event.created===true && event.deleted===false && event.forced===false && event.before==='0'.repeat(40) && event.after===head && event.ref===REF);
  need(event.repository?.full_name==='rthunborg/Kopplas' && event.sender?.login==='rthunborg' && event.sender?.id===53317458);
  need(changes==='A\t'+FLOW+'\nA\t'+SELF+'\n');
  need(env.CALENDAR_FEED_CI_BROWSER_SUITE===undefined && env.CALENDAR_FEED_CI_DISPOSABLE_STACK===env.GITHUB_RUN_ID+':1:general-int001-prefix');
}
async function sourceGate(){
  const cwd=process.cwd(),env=process.env;
  need(cwd===env.GITHUB_WORKSPACE && process.platform==='linux');
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',timeout:15000,maxBuffer:2e6});
  validCreation(env,JSON.parse(await readFile(env.GITHUB_EVENT_PATH,'utf8')),git('rev-parse','HEAD').trim(),git('rev-list','--parents','-n','1','HEAD').trim(),git('diff-tree','--no-commit-id','--name-status','-r','HEAD'));
  need(git('status','--porcelain','--untracked-files=no')==='');
  for(const [f,p] of Object.entries(PINS)){
    const b=await readFile(join(cwd,f));need(b.length===p.bytes && digest(b)===p.sha256);
    need(git('rev-parse','HEAD:'+f).trim()===p.gitBlob && git('ls-tree','HEAD','--',f).startsWith('100644 blob '+p.gitBlob+'\t'));
  }
  return cwd;
}
// A credential-free, bounded LIST cwd only. No application-checkout write/delete.
export function isolatedListFixture(cwd,env,observe=()=>{},io=listIO,uid=process.getuid?.(),pid=process.pid,resolveModule=spec=>createRequire(io.realpathSync(join(cwd,'node_modules/@playwright/test/package.json'))).resolve(spec)){
  const payload=Buffer.from('{}\n'),fds=[],directories=[];let root,rootFd,fileFd,fileIdentity,cli,prepared=false;
  const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino;
  const owned=(s,kind,mode)=>s&&!s.isSymbolicLink()&&(kind==='dir'?s.isDirectory():s.isFile())&&s.uid===uid&&Number.isSafeInteger(s.dev)&&Number.isSafeInteger(s.ino)&&s.ino>0&&(mode===undefined?(s.mode&0o022)===0:(s.mode&0o777)===mode);
  const absent=p=>{try{io.lstatSync(p);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}};
  const appAbsent=()=>need(absent(join(cwd,'tests/e2e/.auth'))&&absent(join(cwd,'tests/e2e/.auth/fixture.json')));
  const ref=fd=>'/proc/'+pid+'/fd/'+fd;
  function bindCLI(){
    observe('RUNTIME_BINDING_REFUSED');
    const rootModules=io.realpathSync(join(cwd,'node_modules'));
    const test=JSON.parse(io.readFileSync(join(cwd,'node_modules/@playwright/test/package.json'),'utf8'));
    const pkg=io.realpathSync(resolveModule('playwright/package.json'));
    need(test.version==='1.61.1'&&JSON.parse(io.readFileSync(pkg,'utf8')).version==='1.61.1'&&pkg.startsWith(rootModules+'/'));
    cli=io.realpathSync(join(dirname(pkg),'cli.js'));
    need(cli.startsWith(rootModules+'/')&&io.statSync(cli).isFile()&&digest(io.readFileSync(cli))==='5e79302a6aad7d835d92d5ae6b4244c91cf61b28e94d7917279090e6c231f7a1');
    observe('FIXTURE_REFUSED');
  }
  function openDirectory(path,logical){
    const fd=io.openSync(path,io.constants.O_RDONLY|io.constants.O_DIRECTORY|io.constants.O_NOFOLLOW);fds.push(fd);
    const s=io.fstatSync(fd);need(owned(s,'dir',0o700)&&same(s,io.lstatSync(logical))&&io.realpathSync(ref(fd))===logical);
    directories.push({fd,logical,identity:s});return fd;
  }
  function validate(){
    need(prepared);appAbsent();
    for(const d of directories)need(same(io.fstatSync(d.fd),d.identity)&&same(io.lstatSync(d.logical),d.identity)&&owned(io.fstatSync(d.fd),'dir',0o700)&&io.realpathSync(ref(d.fd))===d.logical);
    for(const [index,names]of [['tests'],['e2e'],['.auth'],['fixture.json']].entries())need(JSON.stringify(io.readdirSync(ref(directories[index].fd)).sort())===JSON.stringify(names));
    const s=io.fstatSync(fileFd),named=io.lstatSync(ref(directories[3].fd)+'/fixture.json');
    need(owned(s,'file',0o600)&&owned(named,'file',0o600)&&same(s,fileIdentity)&&same(named,fileIdentity)&&s.nlink===1&&named.nlink===1&&s.size===3);
    const b=Buffer.alloc(3);need(io.readSync(fileFd,b,0,3,0)===3&&b.equals(payload));
  }
  return{
    prepare(){
      need(Number.isSafeInteger(uid)&&uid>=0&&Number.isSafeInteger(pid)&&pid>0&&Number.isSafeInteger(io.constants.O_NOFOLLOW)&&io.constants.O_NOFOLLOW>0&&Number.isSafeInteger(io.constants.O_DIRECTORY)&&io.constants.O_DIRECTORY>0);
      bindCLI();appAbsent();const temp=env.RUNNER_TEMP;
      need(typeof temp==='string'&&isAbsolute(temp)&&io.realpathSync(temp)===temp&&owned(io.lstatSync(temp),'dir')&&temp!==cwd&&!temp.startsWith(cwd+'/'));
      root=io.mkdtempSync(join(temp,'e15-fixed77-list-'));
      need(root.startsWith(temp+'/e15-fixed77-list-')&&io.realpathSync(root)===root&&owned(io.lstatSync(root),'dir',0o700));
      rootFd=openDirectory(root,root);need(io.readdirSync(ref(rootFd)).length===0);
      let fd=rootFd,logical=root;
      for(const name of ['tests','e2e','.auth']){io.mkdirSync(ref(fd)+'/'+name,{mode:0o700});logical+='/'+name;fd=openDirectory(ref(fd)+'/'+name,logical);need(io.readdirSync(ref(fd)).length===0);}
      fileFd=io.openSync(ref(fd)+'/fixture.json',io.constants.O_RDWR|io.constants.O_CREAT|io.constants.O_EXCL|io.constants.O_NOFOLLOW,0o600);fds.push(fileFd);fileIdentity=io.fstatSync(fileFd);need(owned(fileIdentity,'file',0o600)&&fileIdentity.nlink===1);
      need(io.writeSync(fileFd,payload,0,3,0)===3);io.fsyncSync(fileFd);prepared=true;validate();
    },
    launch(args){validate();return{command:process.execPath,args:[cli,'test',...args.slice(3),'--config='+join(cwd,'playwright.config.ts')],cwd:ref(rootFd)};},
    finish(){try{validate();return true;}finally{let failed=false;for(const fd of [...fds].reverse()){try{io.closeSync(fd);}catch{failed=true;}}need(!failed);}},
  };
}

// Node leader and pnpm/Playwright descendants share the wrapper-owned group.
// Signals never start a second child; only the unchanged wrapper may terminate it.
export async function ownedDriver({cwd,env,spawnProcess=spawn,signalSource=process,forward=chunk=>process.stdout.write(chunk),parseRows=exactRows,fixtureFactory=isolatedListFixture,save=async data=>{
  await mkdir(join(cwd,'test-results'),{recursive:true,mode:0o700});
  const folder=join(cwd,'test-results/int001-serial-prefix');await mkdir(folder,{recursive:false,mode:0o700});
  await writeFile(join(folder,'cases.json'),JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});
}}){
  let cancelled=false,current,stage='LIST',outcome='NOT_RUN',rows=null;
  let listObservation='NOT_ATTEMPTED',listFixture='NOT_ATTEMPTED';
  const mark=()=>{cancelled=true;};signalSource.on('SIGINT',mark);signalSource.on('SIGTERM',mark);
  const childEnv={...env};delete childEnv.PLAYWRIGHT_JSON_OUTPUT_NAME;delete childEnv.PLAYWRIGHT_JSON_OUTPUT_FILE;delete childEnv.PLAYWRIGHT_JSON_OUTPUT_DIR;
  async function child(args,isList,listing){
    need(!cancelled);let bytes=0,chunks=[],overflow=false;
    let c;try{const selected=isList?listing.launch(args):{command:'pnpm',args,cwd};c=spawnProcess(selected.command,selected.args,{cwd:selected.cwd,env:childEnv,detached:false,shell:false,stdio:['ignore','pipe','pipe']});}catch(e){if(isList)listObservation='CHILD_LAUNCH_REFUSED';throw e;}current=c;
    const result=await new Promise((ok,bad)=>{
      c.stdout.on('data',chunk=>{bytes+=chunk.length;forward(chunk);if(bytes>CAP){overflow=true;chunks=[];}else if(!overflow)chunks.push(Buffer.from(chunk));});
      c.stderr.on('data',chunk=>forward(chunk));
      let spawnError=false;c.once('error',()=>{spawnError=true;});
      c.once('close',(code,signal)=>ok({code,signal,spawnError}));
    }).finally(()=>{current=undefined;});
    if(isList){
      listObservation=cancelled?'CHILD_CANCELLED':overflow?'OUTPUT_LIMIT':result.spawnError?'CHILD_LAUNCH_REFUSED':result.signal!==null?'CHILD_SIGNAL':result.code!==0?'CHILD_NONZERO':'NATIVE_JSON_REFUSED';
      need(result.code===0);
    }
    need(!cancelled && !overflow && !result.spawnError && result.signal===null);
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));chunks=[];
    if(isList)listObservation='NATIVE_IDENTITY_REFUSED';
    const projected=parseRows(parsed,cwd,isList);if(isList)listObservation='EXACT_INT001_SERIAL_PREFIX_MATCHED';
    return {code:result.code,rows:projected};
  }
  try{
    const fixture=fixtureFactory(cwd,childEnv,value=>{listObservation=value;});
    try{
      listObservation='FIXTURE_REFUSED';fixture.prepare();listFixture='PRIVATE_CWD_READY';
      const list=await child([...ARGS,'--list'],true,fixture);need(list.code===0);
    }finally{
      try{listFixture=fixture.finish()?'PRIVATE_CWD_RETAINED_DISPOSABLE':'PRIVATE_CWD_UNVERIFIED';}
      catch(e){listFixture='PRIVATE_CWD_UNVERIFIED';throw e;}
    }
    need(listObservation==='EXACT_INT001_SERIAL_PREFIX_MATCHED'&&listFixture==='PRIVATE_CWD_RETAINED_DISPOSABLE');
    stage='APPLICATION';const result=await child(ARGS,false);rows=result.rows;
    outcome=result.code===0 && rows.every(r=>r.ok && r.outcome==='expected' && r.attempts.length===1 && r.attempts[0].status==='passed'&&r.attempts[0].errorCount===0&&r.attempts[0].resultOrigin==='WORKER_RESULT'&&r.attempts[0].workerGroup===0)?'PASS':'FAIL';
    stage='COMPLETE';
  }catch{outcome=cancelled?'INTERRUPTED':'REFUSED';}
  finally{
    // Keep signal handlers until every child has emitted close; no leader exit
    // while an owned descendant could still be active.
    need(current===undefined);
    signalSource.removeListener('SIGINT',mark);signalSource.removeListener('SIGTERM',mark);
  }
  await save({schema:1,kind:'GENERAL_INT001_SERIAL_PREFIX_DIAGNOSTIC',sourceBase:BASE,diagnosticHead:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,job:'general-int001-prefix',stage,outcome,rows,listObservation,listFixture,referenceGeneralGate:'PASSED_FINAL_WITH_OPEN_INT001_FLAKE',acceptanceCredit:false});
  return outcome==='PASS'?0:1;
}
async function main(){
  need(process.argv.length===3 && ['--run','--owned-browser-driver'].includes(process.argv[2]));
  const cwd=await sourceGate();
  if(process.argv[2]==='--owned-browser-driver')return ownedDriver({cwd,env:process.env});
  const {runCalendarFeedRuntime,launchOwned,BROWSER_ARGS}=await import('../ci/with-calendar-feed-runtime.mjs');
  let launches=0;
  const result=await runCalendarFeedRuntime({mode:'browser',cwd},{launch(command,args,env,observe){
    need(++launches===1 && command==='pnpm' && JSON.stringify(args)===JSON.stringify(BROWSER_ARGS));
    return launchOwned(process.execPath,[join(cwd,SELF),'--owned-browser-driver'],env,cwd,observe);
  }});
  const r=result.receipt;
  await mkdir(join(cwd,'test-results/int001-serial-prefix'),{recursive:true,mode:0o700});
  await writeFile(join(cwd,'test-results/int001-serial-prefix/lifecycle.json'),JSON.stringify({schema:1,kind:'GENERAL_INT001_SERIAL_PREFIX_CUSTODY',head:process.env.GITHUB_SHA,sourceBase:BASE,runId:process.env.GITHUB_RUN_ID,job:'general-int001-prefix',wrapperExitCode:result.exitCode,keyDeleted:r.keyDeleted,dbClosed:r.dbClosed,keyOutcome:r.keyOutcome,failures:r.failures,childExitCodes:r.childExitCodes,referenceGeneralGate:'PASSED_FINAL_WITH_OPEN_INT001_FLAKE',acceptanceCredit:false})+'\n',{flag:'wx',mode:0o600});
  return result.exitCode;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{process.exitCode=await main();}catch{process.stderr.write('INT001_PREFIX_REFUSED\n');process.exitCode=1;}
}
