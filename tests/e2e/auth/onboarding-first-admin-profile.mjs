import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { onboardingCases, onboardingProject, requireOnboardingCaseSources } from "./onboarding-native-cases.mjs";
export const firstAdminCases = Object.freeze([onboardingCases[0]]);
export const firstAdminNotRun = Object.freeze(onboardingCases.slice(1).map(item => Object.freeze({fixedId:item.id,status:"NOT_RUN",reason:"NOT_SELECTED_BY_FIXED_PROFILE"})));
const need = (condition, code) => { if (!condition) throw new Error(code); };
const profilePins=Object.freeze({"tests/e2e/auth/playwright.first-admin-native.config.ts":{"bytes":307,"sha256":"0337d166f6f4f57bbaffe1ba83c87b9e040f11f46080faa0d49e2cf85c5367d0"},"tests/e2e/auth/onboarding-first-admin-closed-reporter.ts":{"bytes":6688,"sha256":"c8577e66f9f904cb860ac9821f7c8cb402f523019ed2de80e568acc16c8c291a"}});
export function requireFirstAdminCaseSources(tooling) {
  requireOnboardingCaseSources(tooling);
  for (const [file, pin] of Object.entries(profilePins)) { const raw=Buffer.from(readFileSync(join(tooling,file),"utf8").replaceAll("\r\n","\n")); need(raw.length===pin.bytes&&createHash("sha256").update(raw).digest("hex")===pin.sha256,"FIRST_ADMIN_PROFILE_SOURCE_REFUSED"); }
}
export function requireFirstAdminCaseListing(report) {
  need(Array.isArray(report?.errors) && report.errors.length === 0 && Array.isArray(report.suites), "ONBOARDING_LIST_REFUSED");
  const found = new Set();
  function visit(suites) {
    for (const suite of suites) {
      for (const spec of suite.specs ?? []) {
        const row = firstAdminCases.find(item => item.id === spec.title && item.file === spec.file);
        need(row && !found.has(row.id) && spec.tests?.length === 1, "ONBOARDING_EXACT_CASE_LIST_REFUSED");
        const test = spec.tests[0];
        need(test.projectName === onboardingProject && test.expectedStatus === "passed" && Array.isArray(test.results)
          && test.results.length === 0, "ONBOARDING_LIST_PROJECT_OR_EXECUTION_REFUSED");
        found.add(row.id);
      }
      if (suite.suites) visit(suite.suites);
    }
  }
  visit(report.suites);
  need(found.size === firstAdminCases.length, "ONBOARDING_MISSING_CASE_REFUSED");
  return firstAdminCases.map(item => item.id);
}

export const firstAdminPredicateReasons=Object.freeze(["UNAVAILABLE","NO_RECOVER_CANDIDATE","ADMITTED","OTHER_REFUSAL","INVALID_AT_ENTRY","ENTRY_GATE_REFUSED","NETWORK_ID_ABSENT","NETWORK_MATCH_ABSENT","REDIRECT_BINDING_REFUSED","COUNTER_REFUSED","GUARD_REFUSED"]);
const detailType="ERA_FIRST_ADMIN_PREDICATE_DETAIL";
const unknown=()=>({method:"UNAVAILABLE",reason:"UNAVAILABLE"});
export function projectFirstAdminPredicate(value) {
 try { const keys=value&&typeof value==="object"?Object.keys(value):[]; if(keys.length!==2||!keys.includes("method")||!keys.includes("reason"))return unknown(); const method=Object.getOwnPropertyDescriptor(value,"method")?.value,reason=Object.getOwnPropertyDescriptor(value,"reason")?.value;return ["OPTIONS","POST","UNAVAILABLE"].includes(method)&&firstAdminPredicateReasons.includes(reason)?{method,reason}:unknown(); } catch {return unknown();}
}
export function recordFirstAdminPredicate(info,value) {try{info.annotations.push({type:detailType,description:JSON.stringify(projectFirstAdminPredicate(value))});}catch{}}
export function readFirstAdminPredicate(annotations) {try{if(!Array.isArray(annotations)||annotations.length>256)return unknown(); const own=(v,k)=>v&&typeof v==="object"?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;const rows=annotations.filter(v=>own(v,"type")===detailType);if(rows.length!==1)return unknown();const text=own(rows[0],"description");if(typeof text!=="string"||text.length>256)return unknown();return projectFirstAdminPredicate(JSON.parse(text));}catch{return unknown();}}
