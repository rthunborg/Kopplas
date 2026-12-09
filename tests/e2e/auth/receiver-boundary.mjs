import https from "node:https";
import tls from "node:tls";
import { X509Certificate, createHash, randomBytes } from "node:crypto";

export const ORIGIN = "https://localhost:58343";
export const COOKIE = "kopplas-admin-recovery-handoff";
export const BODY_CAP = 131072;
const need = value => { if (!value) throw new Error("RECEIVER_BOUNDARY_REFUSED"); };
const sha = value => createHash("sha256").update(value).digest("hex");
export function statusBucket(value) {
  return value === 200 ? "200" : value === 303 ? "303" : value === 400 ? "400"
    : Number.isInteger(value) && value >= 200 && value < 300 ? "OTHER_2XX"
    : Number.isInteger(value) && value >= 300 && value < 400 ? "OTHER_3XX"
    : Number.isInteger(value) && value >= 400 && value < 500 ? "4XX"
    : Number.isInteger(value) && value >= 500 && value < 600 ? "5XX" : "UNAVAILABLE";
}
export function redirectBucket(value, expected) {
  if (value === undefined) return "ABSENT";
  if (typeof value !== "string" || value.length > 512 || /[\r\n\0]/.test(value)) return "INVALID";
  try { const url = new URL(value); return url.href === expected ? "EXACT_EXPECTED"
    : url.origin === ORIGIN && !url.username && !url.password ? "SAME_ORIGIN_OTHER" : "OUTSIDE_ORIGIN"; }
  catch { return "INVALID"; }
}
export function ownedCookie(lines, handoff, now) {
  if (!Array.isArray(lines) || lines.length !== 1 || typeof lines[0] !== "string" || lines[0].length > 1024) return null;
  const [pair, ...fields] = lines[0].split(";").map(v => v.trim());
  if (pair !== COOKIE + "=" + handoff) return null;
  const attributes = new Map();
  for (const field of fields) {
    const index = field.indexOf("="), key = (index < 0 ? field : field.slice(0,index)).toLowerCase();
    if (!key || attributes.has(key)) return null;
    attributes.set(key,index < 0 ? true : field.slice(index+1));
  }
  if (attributes.size < 5 || attributes.size > 6 || [...attributes.keys()].some(k => !["path","max-age","expires","secure","httponly","samesite"].includes(k))
    || attributes.get("path") !== "/auth/admin-recovery" || attributes.get("max-age") !== "3600"
    || attributes.get("secure") !== true || attributes.get("httponly") !== true
    || String(attributes.get("samesite")).toLowerCase() !== "lax") return null;
  if (attributes.has("expires")) { const expiry = Date.parse(attributes.get("expires")); if (!Number.isFinite(expiry) || Math.abs(expiry-now-3600000)>10000) return null; }
  return pair;
}

/** Fixed HTTPS destination, no automatic redirect and no response-body retention. */
export function requestOwned(url, cookie, identity) {
  need(new URL(url).origin === ORIGIN && !new URL(url).username && !new URL(url).password && !new URL(url).hash);
  return new Promise((resolve,reject) => {
    let response, socket, ended=false, requestClosed=false, socketClosed=false, count=0, failed=false, result;
    const fail=()=>{failed=true; response?.destroy(); req.destroy(); socket?.destroy();};
    const settle=()=>{
      if (!requestClosed || socket && !socketClosed) return;
      clearTimeout(timer);
      if (failed || !ended || !result) reject(new Error("RECEIVER_HTTPS_UNAVAILABLE"));
      else resolve({...result,settled:true});
    };
    const req=https.request(url,{method:"GET",ca:identity.certificate,rejectUnauthorized:true,agent:false,maxHeaderSize:8192,
      family:4,lookup(host,_options,done){
        if(host!=="localhost")return done(new Error("RECEIVER_LOCALHOST_REQUIRED"));
        done(null,"127.0.0.1",4);
      },
      headers:{Accept:"text/html","Accept-Encoding":"identity",Connection:"close",...(cookie?{Cookie:cookie}:{})},
      checkServerIdentity(host,peer){
        const invalid=tls.checkServerIdentity(host,peer);if(invalid)return invalid;
        try { const certificate=new X509Certificate(peer.raw); if(sha(certificate.raw)!==identity.certSHA256
          || createHash("sha256").update(certificate.publicKey.export({type:"spki",format:"der"})).digest("base64")!==identity.spki) return new Error("RECEIVER_TLS_IDENTITY"); }
        catch {return new Error("RECEIVER_TLS_IDENTITY");}
      }},incoming=>{
        response=incoming;
        if(!Array.isArray(incoming.rawHeaders)||incoming.rawHeaders.length>128
          ||incoming.rawHeaders.filter((v,n)=>n%2===0&&typeof v==="string"&&v.toLowerCase()==="location").length>1){fail();return;}
        incoming.on("data",part=>{count+=part.length;if(count>BODY_CAP)fail();});
        incoming.on("aborted",fail);incoming.on("error",fail);
        incoming.on("end",()=>{ended=true;result={status:incoming.statusCode,location:incoming.headers.location,cookies:incoming.headers["set-cookie"],bodyDiscarded:true};settle();});
      });
    req.on("socket",owned=>{socket=owned;owned.once("close",()=>{socketClosed=true;settle();});});
    req.once("close",()=>{requestClosed=true;settle();});req.once("error",fail);
    const timer=setTimeout(()=>{fail();setTimeout(()=>{reject(new Error("RECEIVER_HTTPS_UNSETTLED"));},100).unref();},3000);
    req.end();
  });
}

/** Source-bound caller supplies only the fixed local read-only absence/catalogue check. */
export async function executeBoundary({certificate,manifest,readAbsent}, transport=requestOwned) {
  const leaf=new X509Certificate(certificate), now=Date.now();
  need(!leaf.ca && leaf.checkHost("localhost",{subject:"never",wildcards:false})==="localhost" && leaf.subjectAltName==="DNS:localhost" && Date.parse(leaf.validFrom)<=now && Date.parse(leaf.validTo)>now
    && /^[a-f0-9]{64}$/.test(manifest.certSHA256) && sha(leaf.raw)===manifest.certSHA256
    && /^[A-Za-z0-9+/]{43}=$/.test(manifest.spki)
    && createHash("sha256").update(leaf.publicKey.export({type:"spki",format:"der"})).digest("base64")===manifest.spki);
  const intent=randomBytes(32).toString("hex"), native=randomBytes(28).toString("hex");
  return await walkBoundary({intent,native,now,readAbsent,identity:{certificate:leaf.toString(),certSHA256:manifest.certSHA256,spki:manifest.spki}},transport);
}

export async function walkBoundary({intent,native,now,readAbsent,identity},transport) {
  need(/^[a-f0-9]{64}$/.test(intent) && /^[a-f0-9]{56}$/.test(native));
  const digest=sha(intent),handoff=intent+"."+native,expected=ORIGIN+"/auth/admin-recovery/confirm?handoff="+sha(handoff).slice(0,32);
  need(await readAbsent(digest)===true);
  let first,final,followed=false,cookieBound=false,after=false;
  try {
    first=await transport(ORIGIN+"/auth/admin-recovery?intent="+intent+"&token_hash="+native,null,identity);
    need(first.settled===true && first.bodyDiscarded===true&&Number.isInteger(first.status)&&first.status>=200&&first.status<=599);
    const cookie=ownedCookie(first.cookies,handoff,now);cookieBound=cookie!==null;
    if(first.status===303 && redirectBucket(first.location,expected)==="EXACT_EXPECTED" && cookieBound){
      followed=true;final=await transport(expected,cookie,identity);need(final.settled===true&&final.bodyDiscarded===true&&Number.isInteger(final.status)&&final.status>=200&&final.status<=599);
    }
  } finally {after=await readAbsent(digest)===true;need(after);}
  const finalCookieFree=final!==undefined&&final.cookies===undefined;
  return {kind:"RECEIVER_ONLY_HTTP_BOUNDARY",absenceBefore:true,absenceAfter:after,initialTarget:"EXPECTED_PUBLIC_GET",initialStatus:statusBucket(first?.status),
    redirect:redirectBucket(first?.location,expected),cookieBound,followedOnce:followed,finalStatus:statusBucket(final?.status),
    finalTarget:followed?"EXPECTED_CONFIRM_GET":"NOT_REQUESTED",
    finalHasNoRedirect:final!==undefined&&final.location===undefined,finalCookieFree,
    httpsBoundaryMatched:first?.status===303&&redirectBucket(first?.location,expected)==="EXACT_EXPECTED"&&cookieBound&&followed&&final?.status===200&&final.location===undefined&&finalCookieFree,
    ownedTransportsSettled:true,bodyRetention:false,renderBranch:"UNVERIFIED",apiStatus:"UNVERIFIED",acceptance:0};
}
