'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const CODES=['WRITER_ABORT_ENTER','WRITER_DESTROY_CALL','INCOMPLETE_CLOSE','ADAPTER_ABORT_CALL','FINISH','COMPLETE_CLOSE'];
const own=(o,k)=>{const d=o&&typeof o==='object'?Object.getOwnPropertyDescriptor(o,k):null;return d&&Object.hasOwn(d,'value')?d.value:undefined;};
function createRecorder({actionHash,calculationId,isResponse}) {
 const records=new WeakMap(),selected={TITLE:null,TAX:null};let invalid=false;
 const mark=(res,kind)=>{try{const r=records.get(res);if(!r)return;if(!CODES.includes(kind)||r.events.length>=12){invalid=true;return;}if(r.events.some(e=>e.kind===kind))return;r.events.push({kind,order:r.events.length+1});}catch{invalid=true;}};
 return {
  begin(req,wrapper){try{
   const res=wrapper.originalResponse;
   if(req.method!=='POST'||req.url!=='/calculations/'+calculationId||!isResponse(res))return;
   if(records.has(res)){invalid=true;return;}
   const r={events:[],role:null};records.set(res,r);
   const finish=()=>mark(res,'FINISH');
   r.cleanup=()=>{res.off('finish',finish);};
   try{res.once('finish',finish);}catch{r.cleanup();invalid=true;}
  }catch{invalid=true;}},
  select(wrapper,action,args){try{
   const res=wrapper.originalResponse,r=records.get(res);if(!r)return;
   if(typeof action!=='string'||action.length!==42||sha(Buffer.from(action))!==actionHash||!Array.isArray(args)||args.length!==2)return;
   const check=own(args,'1');if(!check||Object.getPrototypeOf(check)!==Object.prototype||Object.keys(check).sort().join(',')!=='formKey,requests')return;
   const key=own(check,'formKey'),requests=own(check,'requests');
   if(!Array.isArray(requests)||requests.length!==0)return;
   const role=key===calculationId+'/title'?'TITLE':key===calculationId+'/tax'?'TAX':null;
   if(!role)return;if(r.role||selected[role]){invalid=true;return;}r.role=role;selected[role]=r;
  }catch{invalid=true;}},
  event:mark,
  snapshot(){try{return {valid:!invalid&&!!selected.TITLE&&!!selected.TAX,rows:['TITLE','TAX'].map(role=>({role,selected:!!selected[role],events:(selected[role]?.events??[]).map(e=>({...e}))}))};}catch{return{valid:false,rows:[]};}},
  close(){for(const r of Object.values(selected)){try{r?.cleanup();}catch{invalid=true;}}},
 };
}
function readBytes(file,cap){const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>cap)throw Error('READ');const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let b;try{const a=fs.fstatSync(fd);if(a.dev!==s.dev||a.ino!==s.ino||a.size!==s.size)throw Error('READ');b=Buffer.alloc(s.size+1);let at=0,n;while(at<b.length&&(n=fs.readSync(fd,b,at,b.length-at,null)))at+=n;const z=fs.fstatSync(fd);if(at!==s.size||z.dev!==s.dev||z.ino!==s.ino||z.size!==s.size)throw Error('READ');return Buffer.from(b.subarray(0,at));}finally{b?.fill(0);fs.closeSync(fd);}}
function readJSON(file,cap){const b=readBytes(file,cap);try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}finally{b.fill(0);}}
function owned(env=process.env){
 const dir=env.P6_ORDER_DIRECTORY,workspace=env.GITHUB_WORKSPACE;
 if(process.platform!=='linux'||env.P6_RESPONSE_ORDER_ENABLED!=='1'||env.CI!=='true'||env.GITHUB_ACTIONS!=='true'||env.GITHUB_REPOSITORY!=='rthunborg/Kopplas'||env.GITHUB_REF!=='refs/heads/codex/diagnostic-35-8-p6-request-local-order-20261208'||env.GITHUB_RUN_ATTEMPT!=='1'||env.GITHUB_JOB!=='p6-auth-readiness'||!/^\d+$/.test(env.GITHUB_RUN_ID||'')||!(/^[a-f0-9]{40}$/).test(env.GITHUB_SHA||'')||!path.isAbsolute(dir||'')||!path.isAbsolute(workspace||'')||!path.isAbsolute(env.RUNNER_TEMP||''))throw Error('CONTEXT');
 const rel=path.relative(fs.realpathSync(env.RUNNER_TEMP),fs.realpathSync(dir));if(rel.startsWith('..')||path.isAbsolute(rel)||!/^p6-auth-private-[A-Za-z0-9]+$/.test(path.basename(dir)))throw Error('CONTEXT');
 const s=fs.lstatSync(dir);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)!==0||fs.realpathSync(workspace)!==process.cwd())throw Error('CONTEXT');return{dir,workspace,run:env.GITHUB_RUN_ID,head:env.GITHUB_SHA};
}
function arm(target){const c=owned();const u=new URL(target);if(!/^\/calculations\/[0-9a-f-]{36}$/.test(u.pathname)||u.search||u.hash||!['http://127.0.0.1:3100','http://localhost:3100'].includes(u.origin))throw Error('ARM');const v={head:c.head,run:c.run,calculationId:u.pathname.split('/').at(-1)};fs.writeFileSync(path.join(c.dir,'p6-order-arm.json'),JSON.stringify(v),{flag:'wx',mode:0o600});}
function seal(){const c=owned();fs.writeFileSync(path.join(c.dir,'p6-order-baseline-sealed'),'',{flag:'wx',mode:0o600});}
let singleton=null;
const noop={begin(){},select(){},event(){}};
function loaded(filename,kind){try{
 const c=owned(),m=readJSON(path.join(c.dir,'p6-order-overlay.json'),32768);
 if(m.head!==c.head||m.run!==c.run||m.workspace!==c.workspace||!m.files?.[kind]||fs.realpathSync(filename)!==m.files[kind].path||sha(readBytes(filename,2097152))!==m.files[kind].after)throw Error('LOAD');
 if(!singleton){
  singleton={c,m,kinds:new Set(),invalid:false,recorder:null};
  process.once('exit',()=>{try{
   const v=singleton,rows=v.recorder?.snapshot()??{valid:false,rows:[]};
   const sameBuild=sha(readBytes(path.join(c.workspace,'.next/BUILD_ID'),256))===m.build;
   const names=Object.keys(m.files).sort(),runtimeMask=names.reduce((mask,name,i)=>mask|(v.kinds.has(name)?1<<i:0),0);
   const sameModule=[...v.kinds].every(name=>sha(readBytes(m.files[name].path,2097152))===m.files[name].after);
   const boot=readJSON(path.join(c.workspace,'test-results/private/job-events-fetch-fault.json.startup.json'),2048);
   const sameBoot=boot.schemaVersion===1&&boot.serverPid===process.pid&&Number.isSafeInteger(boot.ownerPid)&&boot.ownerPid>0&&boot.ownerPid!==process.pid&&boot.ownerPid===Number(process.env.E2E_JOB_EVENTS_FETCH_FAULT_OWNER_PID)&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(boot.runId||'');
   const out={schema:1,kind:'P6_REQUEST_LOCAL_SERVER_ORDER',head:c.head,run:c.run,loaded:v.kinds.size===1&&!v.invalid,sameBuild,sameModule,sameBoot,runtimeMask,valid:rows.valid&&sameBuild&&sameModule&&sameBoot&&v.kinds.size===1&&!v.invalid,rows:rows.rows,acceptance:0};
   const b=Buffer.from(JSON.stringify(out));if(b.length>4096)return;fs.writeFileSync(path.join(c.dir,'p6-response-order-closed.json'),b,{flag:'wx',mode:0o600});v.recorder?.close();
  }catch{}});
 }
 singleton.kinds.add(kind);if(singleton.kinds.size!==1)singleton.invalid=true;
 const get=()=>{if(singleton.recorder)return singleton.recorder;const a=readJSON(path.join(c.dir,'p6-order-arm.json'),512);if(a.head!==c.head||a.run!==c.run||! /^[0-9a-f-]{36}$/.test(a.calculationId))throw Error('ARM');singleton.recorder=createRecorder({actionHash:m.actionHash,calculationId:a.calculationId,isResponse:r=>r instanceof http.ServerResponse});return singleton.recorder;};
 const open=()=>!fs.existsSync(path.join(c.dir,'p6-order-baseline-sealed'));
 return{begin(...a){try{if(open())get().begin(...a);}catch{}},select(...a){try{if(open())get().select(...a);}catch{}},event(...a){try{if(open())get().event(...a);}catch{}}};
}catch{return noop;}}
module.exports={createRecorder,owned,readBytes,readJSON,arm,seal,loaded};
