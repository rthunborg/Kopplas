/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const {execFileSync}=require('node:child_process');
const path=require('node:path');
// Freeze tool, dependency, schema and fixture/runtime effects before any install
// or candidate process. Product UI and its tests may differ; these may not.
const surfaces=Object.freeze(['.nvmrc','.node-version','.npmrc','.pnpmfile.cjs','pnpmfile.cjs','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','patches','playwright.config.ts','tests/e2e/global-setup.ts','tests/e2e/global-teardown.ts','tests/e2e/seed-quote-file-fixtures.ts','tests/e2e/seed-epic-12-browser-fixtures.ts','tests/e2e/retry-fixture-clock.ts','tests/factories','tests/support','scripts/ci/browser-runtime.mjs','scripts/verify/check-local-supabase-reset.mjs','supabase','next.config.ts']);
function bind(read){
 for(const name of surfaces){
  const trusted=read('packet',name),candidate=read('candidate',name);
  if(trusted!==candidate||(!trusted&&['.nvmrc','package.json','pnpm-lock.yaml','playwright.config.ts','tests/factories','tests/support','supabase'].includes(name)))throw Error('Candidate setup/dependency surface differs');
  if(trusted&&!/^(100644 blob|040000 tree) [a-f0-9]{40}\t[^\r\n]+$/.test(trusted))throw Error('Unsupported setup surface mode');
 }
}
module.exports={bind,surfaces};
if(require.main===module){
 const root=process.cwd();
 bind((side,name)=>execFileSync('git',['ls-tree','HEAD','--',name],{cwd:side==='candidate'?root:path.resolve(root,'../packet'),encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());
}
