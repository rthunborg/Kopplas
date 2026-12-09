/** Inactive exact-launcher adapter. Root must bind and independently qualify its own fresh carrier. */
import type { TestInfo } from "@playwright/test";
import { createHash } from "node:crypto";
import { constants, lstatSync, fstatSync, openSync, readSync, closeSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { adminSession, closeAdminPool } from "../../../../app/tests/factories/admin-sql";
import { assertLocalStack } from "../../../../app/tests/support/test-env";
import { exactAppBinding, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { loadOnboardingBuildPolicy } from "./onboarding-build-policy.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { executeBoundary } from "./receiver-boundary.mjs";

const ADMITTED_REF: string | null = "refs/heads/codex/diagnostic-era-renewal-old-password-audit-last-safe-cut-20261209";
const CASE = "RECEIVER_ONLY_ABSENT_HANDOFF_HTTP_BOUNDARY";
function bounded(path: string, cap: number) {
  if(!Number.isSafeInteger(cap)||cap<1||cap>8192||typeof process.getuid!=="function")throw Error("RECEIVER_FILE_REFUSED");
  const uid=BigInt(process.getuid());
  type Snapshot = import("node:fs").BigIntStats;
  const regular=(value: Snapshot)=>value.isFile()&&!value.isSymbolicLink()&&value.uid===uid&&value.size>=BigInt(1)&&value.size<=BigInt(cap);
  const same=(left: Snapshot,right: Snapshot)=>
    ["dev","ino","uid","gid","mode","size","mtimeNs","ctimeNs"].every(key=>left[key as keyof typeof left]===right[key as keyof typeof right]);
  const initial=lstatSync(path,{bigint:true});if(!regular(initial))throw Error("RECEIVER_FILE_REFUSED");
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try {
    const opened=fstatSync(fd,{bigint:true});if(!regular(opened)||!same(initial,opened))throw Error("RECEIVER_FILE_REFUSED");
    const bytes=Buffer.alloc(cap+1);let count=0;
    while(count<bytes.length){
      const read=readSync(fd,bytes,count,bytes.length-count,count);
      if(!Number.isInteger(read)||read<0||read>bytes.length-count)throw Error("RECEIVER_FILE_REFUSED");
      if(read===0)break;count+=read;
    }
    const finished=fstatSync(fd,{bigint:true}),current=lstatSync(path,{bigint:true});
    if(!regular(finished)||!regular(current)||!same(opened,finished)||!same(finished,current)
      ||count!==Number(opened.size)||count>cap)throw Error("RECEIVER_FILE_REFUSED");
    return bytes.subarray(0,count);
  }finally{closeSync(fd);}
}
export async function requireReceiverPreflight(info: TestInfo) {
  // No transport, SQL or credential operation is reachable before a fresh exact admission.
  if(ADMITTED_REF===null||process.env.GITHUB_REF!==ADMITTED_REF||info.retry!==0||info.project.retries!==0||info.title!=="ADMIN_EXPIRED_LINK_RENEWAL_OLD_PASSWORD_SAME_FIXTURE_AUDIT")throw Error("RECEIVER_PROBE_UNBOUND");
  requireOnboardingGuardAdmission();assertLocalStack();requireSingleDependencyGraph();
  const source=exactAppBinding();loadOnboardingBuildPolicy();const root=runtimeRoot();
  const ready=JSON.parse(bounded(join(root,"local-ready.json"),8192).toString());
  const intent=JSON.parse(bounded(join(root,"run-intent.json"),8192).toString());
  if(ready.owner!==`${source.runId}:1:recipient`||ready.head!==source.carrierHead||ready.authProfile!==true
    ||intent.owner!==ready.owner||JSON.stringify(intent.source)!==JSON.stringify(source))throw Error("RECEIVER_OWNER_REFUSED");
  const certificate=bounded(join(root,"loopback.cer"),8192),manifest=JSON.parse(bounded(join(root,"certificate.json"),4096).toString());
  if(manifest.certSHA256!==createHash("sha256").update(certificate).digest("hex"))throw Error("RECEIVER_CERTIFICATE_REFUSED");
  const statusSQL=bounded(join(process.env.GITHUB_WORKSPACE!,"tooling/tests/e2e/auth/renewal-isolated-status.sql"),8192);
  if(createHash("sha256").update(statusSQL).digest("hex")!=="46ee1ce2eac8a62266c4a447f091941e739d29bc2c2451c09fd4f2713fd26fbe")throw Error("RECEIVER_STATUS_SOURCE_REFUSED");
  const statusBody=statusSQL.toString().match(/language sql stable security definer set search_path = '' as \$\$([\s\S]*?)\$\$;/)?.[1];
  if(!statusBody)throw Error("RECEIVER_STATUS_SOURCE_REFUSED");
  const readAbsent=async(digest: string)=>{
    if(!/^[a-f0-9]{64}$/.test(digest))throw Error("RECEIVER_ABSENCE_REFUSED");
    return await adminSession(async db=>{
      await db.query("begin read only");
      try {
        await db.query("set local statement_timeout='2000ms'");
        const rows=await db.query<{absent:boolean;ready:boolean}>(`select
          not exists(select 1 from admin_recovery_private.intents where token_digest=$1) as absent,
          p.prosecdef and p.proconfig=array['search_path=""']::text[] and p.prosrc=$2
            and p.provolatile='s' and p.prolang=(select oid from pg_language where lanname='sql')
            and not has_function_privilege('anon',p.oid,'execute')
            and not has_function_privilege('authenticated',p.oid,'execute')
            and has_function_privilege('service_role',p.oid,'execute') as ready
          from pg_proc p where p.oid=to_regprocedure('public.admin_password_recovery_link_status(text)')`,[digest,statusBody]);
        return rows.length===1&&rows[0].absent===true&&rows[0].ready===true;
      }finally{await db.query("rollback");}
    });
  };
  let result,refused=false,poolClosed=false;
  try{result=await executeBoundary({certificate,manifest,readAbsent});}catch{refused=true;}
  finally{
    let timer: ReturnType<typeof setTimeout>|undefined;
    try {await Promise.race([closeAdminPool(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("RECEIVER_POOL_UNSETTLED")),3000);})]);poolClosed=true;}
    catch{refused=true;}finally{if(timer)clearTimeout(timer);}
  }
  const closed=JSON.stringify({schema:1,kind:"RECEIVER_HTTP_ONLY_DIAGNOSTIC",source,
    caseId:CASE,state:refused?"REFUSED":"OBSERVED",result:result??null,poolClosed,bodyRetention:false,renderBranch:"UNVERIFIED",apiStatus:"UNVERIFIED",acceptance:0});
  if(Buffer.byteLength(closed)>8192)throw Error("RECEIVER_CLOSED_CAP");
  writeFileSync(join(root,"receiver-http-boundary.json"),closed,{flag:"wx",mode:0o600});
  if(refused||result?.httpsBoundaryMatched!==true)throw Error("RECEIVER_PREFLIGHT_NOT_QUALIFIED");
}
