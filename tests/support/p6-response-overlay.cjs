'use strict';
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {createHash}=require('node:crypto');
const helper=require('./p6-response-order.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const PINS={
 'app-page.runtime.prod.js':'76557c74ce6f2e8a592ef8c0810c58b8563f1e8b6e86aa71ca933eafc87902a4',
 'app-page-turbo.runtime.prod.js':'604f262f270aef6db107609d2ee5cfdf3b3cd379e108f2460d23217b21b5e607',
 'app-page-experimental.runtime.prod.js':'5be53c35ce3d242dd0c29d36b9d69359d0118656c50e7b22547724a89d230d64',
 'app-page-turbo-experimental.runtime.prod.js':'3fb9a024516db8779e995c9c5ce3d940a244adeb71b92f186aa469a3859a060a',
};
function rewrite(raw,kind){
 if(sha(raw)!==PINS[kind])throw Error('PIN');let s=raw.toString('utf8');if(s.includes('__p6Order'))throw Error('DUPLICATE');
 const replace=(pattern,fn)=>{const matches=[...s.matchAll(new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g'))];if(matches.length!==1)throw Error('SEAM');s=s.replace(pattern,fn);};
 replace(/(async function [\w$]+\(\{req:e,res:t,ComponentMod:r,generateFlight:n,workStore:i,requestStore:s,serverActions:o,ctx:l,metadata:u\}\)\{)/,m=>m+'__p6Order.begin(e,t);');
 replace(/(let m=\(await r\.__next_app__\.require\(u\)\)\[k\],\{type:g\}=([\w$]+)\(k\))/,m=>'__p6Order.select(t,k,c);'+m);
 replace(/abort:t=>\{e\.writableFinished\|\|e\.destroy\(t\)\}/,()=> 'abort:t=>{__p6Order.event(e,"WRITER_ABORT_ENTER");e.writableFinished||(__p6Order.event(e,"WRITER_DESTROY_CALL"),e.destroy(t))}');
 replace(/e\.once\("close",\(\)=>\{e\.writableFinished\|\|t\.abort\(new a\)\}\)/,()=> 'e.once("close",()=>{__p6Order.event(e,e.writableFinished?"COMPLETE_CLOSE":"INCOMPLETE_CLOSE");e.writableFinished||(__p6Order.event(e,"ADAPTER_ABORT_CALL"),t.abort(new a))})');
 const prefix='const __p6Order=(()=>{try{return require(process.cwd()+"/tests/support/p6-response-order.cjs").loaded(__filename,'+JSON.stringify(kind)+');}catch{return {begin(){},select(){},event(){}};}})();\n';
 return Buffer.from(prefix+s);
}
function prepare(){
 const c=helper.owned(),requireApp=createRequire(path.join(c.workspace,'package.json'));
 const root=fs.realpathSync(path.dirname(requireApp.resolve('next/package.json'))),relative=path.relative(c.workspace,root);
 if(!relative.startsWith('node_modules'+path.sep)||relative.includes('..')||path.isAbsolute(relative))throw Error('PRIVATE_DEPENDENCY_REQUIRED');
 const pkg=helper.readBytes(path.join(root,'package.json'),32768);if(sha(pkg)!=='546222266ef4402af870e96f03964570038e8498f4a4f7cb6dcf591f08cb07ec')throw Error('NEXT_PIN');
 const original=require('./p6-emitted-load-identity.cjs'),built=original.collectBuild(c.workspace,root);
 const backup=path.join(root,'.p6-order-'+c.run);fs.mkdirSync(backup,{mode:0o700});
 const files={};
 for(const kind of Object.keys(PINS).sort()){
  const file=path.join(root,'dist/compiled/next-server',kind),s=fs.lstatSync(file);
  if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||s.size>2097152)throw Error('PRIVATE_RUNTIME_FILE');
  const raw=helper.readBytes(file,2097152),after=rewrite(raw,kind),next=path.join(backup,kind+'.next');
  fs.writeFileSync(next,after,{flag:'wx',mode:s.mode&0o777});
  files[kind]={path:file,before:PINS[kind],after:sha(after),backup:path.join(backup,kind+'.before'),next};
 }
 const m={head:c.head,run:c.run,workspace:c.workspace,build:built.buildIdSHA256,actionHash:built.actionIdSHA256,files};
 fs.writeFileSync(path.join(c.dir,'p6-order-overlay-intent.json'),JSON.stringify(m),{flag:'wx',mode:0o600});
 for(const v of Object.values(files)){
  if(fs.realpathSync(v.path)!==v.path||sha(helper.readBytes(v.path,2097152))!==v.before)throw Error('PREIMAGE_CHANGED');
  fs.renameSync(v.path,v.backup);fs.renameSync(v.next,v.path);
 }
 fs.writeFileSync(path.join(c.dir,'p6-order-overlay.json'),JSON.stringify(m),{flag:'wx',mode:0o600});
}
function restore(env=process.env){
 const c=helper.owned(env),file=path.join(c.dir,'p6-order-overlay-intent.json');if(!fs.existsSync(file))return true;
 const m=helper.readJSON(file,32768);if(m.head!==c.head||m.run!==c.run||m.workspace!==c.workspace)throw Error('RESTORE_SOURCE');
 const root=fs.realpathSync(path.dirname(createRequire(path.join(c.workspace,'package.json')).resolve('next/package.json')));
 if(!root.startsWith(c.workspace+path.sep+'node_modules'+path.sep)||Object.keys(m.files).sort().join(',')!==Object.keys(PINS).sort().join(','))throw Error('RESTORE_SET');
 for(const[k,v]of Object.entries(m.files)){
  if(!Object.hasOwn(PINS,k)||v.before!==PINS[k]||v.path!==path.join(root,'dist/compiled/next-server',k)||v.backup!==path.join(root,'.p6-order-'+c.run,k+'.before')||v.next!==path.join(root,'.p6-order-'+c.run,k+'.next'))throw Error('RESTORE_SCOPE');
  if(!fs.existsSync(v.backup)){if(!fs.existsSync(v.path)||sha(helper.readBytes(v.path,2097152))!==v.before)throw Error('RESTORE_ABSENT');continue;}
  if(sha(helper.readBytes(v.backup,2097152))!==v.before)throw Error('RESTORE_BACKUP');
  if(fs.existsSync(v.path)){if(fs.lstatSync(v.path).isSymbolicLink()||sha(helper.readBytes(v.path,2097152))!==v.after)throw Error('RESTORE_DRIFT');fs.renameSync(v.path,v.backup+'.observed-after');}
  fs.renameSync(v.backup,v.path);if(sha(helper.readBytes(v.path,2097152))!==v.before)throw Error('RESTORE_VERIFY');
 }
 return true;
}
module.exports={rewrite,prepare,restore,PINS};
if(require.main===module){try{if(process.argv[2]!=='prepare')throw Error('MODE');prepare();}catch{process.stderr.write('P6_PRIVATE_OVERLAY_REFUSED\n');process.exitCode=1;}}
