/* eslint-disable @typescript-eslint/no-require-imports -- source-only offline contract. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../../src/components/files/FileIndexUpload.tsx'),'utf8');
const recipe=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
const scope=recipe.slice(recipe.indexOf("if(documentRead){"),recipe.indexOf("mark('schedule-local-draft')"));
const ordinary=scope.slice(0,scope.indexOf("await capture('OwnerOptions')"));
test('ordinary loaded-owner capture matches actual submit state and empty file input',()=>{
 assert.match(app,/disabled=\{pending \|\| optionsLoadError \|\| owners\.length === 0\}/);
 assert.match(app,/data-testid="file-index-upload-input"[\s\S]*?type="file"/);
 assert.ok(ordinary.includes("getByTestId('file-index-upload-submit')).toBeEnabled()"));
 assert.ok(ordinary.includes("getByTestId('file-index-upload-input')).toHaveValue('')"));
 assert.ok(!ordinary.includes("getByTestId('file-index-upload-submit')).toBeDisabled()"));
});
test('read-only later error and repeated-failure assertions remain strict',()=>{
 const later=scope.slice(scope.indexOf("await page.goto(origin+'/files?cursor=malformed'"));
 assert.equal((later.match(/getByTestId\('file-index-upload-submit'\)\)\.toBeDisabled\(\)/g)||[]).length,2);
 assert.ok(scope.includes("origin+'/files?cursor=malformed'"));
 assert.ok(scope.includes("headers.rsc==='1'&&!headers['next-router-prefetch']"));
 assert.ok(scope.includes("await retry.focus();await page.keyboard.press('Enter')"));
 assert.ok(scope.includes("response.ok()||await response.finished()"));
 assert.doesNotMatch(scope,/setInputFiles|requestSubmit|route\.fulfill|route\.fetch|file-index-upload-submit'\)\.click|\.submit\(/);
});
