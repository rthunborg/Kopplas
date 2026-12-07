// Shared exact closed JSON contract. Pure and inert on import.
export const MEMBER = "p6-driver-runtime-closed.json";
export const ARTIFACT = "story-35-8-p6-tool-runtime-closed";
export const ROLE_CLASS = Object.freeze({node:"TOOL_CACHE_NODE", python:"SYSTEM_PYTHON312", pnpm:"PINNED_ISOLATED_PNPM_CJS"});
export const ACTIONS = Object.freeze({node:"49933ea5288caeca8642d1e84afbd3f7d6820020",pnpm:"b906affcce14559ad1aafd4ab0e942779e9f58b1"});
const CONTEXT = ["head","tree","parent","ref","run","attempt","job","actorId","workflow","producer","codec"];
const PHASE_ROLE = Object.freeze({RUNNER:null,NODE:"node",PYTHON:"python",PYTHON_PACKAGE:"python",PNPM:"pnpm",
  NODE_UNDER_PNPM:"node",PATH_TRANSITION:"node"});
const CONDITIONS = Object.freeze({
  RUNNER:["CONTEXT","UNCLASSIFIED"], NODE:["PATH_CLASS","FILE","OWNER_MODE","IDENTITY","VERSION","UNCLASSIFIED"],
  PYTHON:["PATH_CLASS","FILE","OWNER_MODE","IDENTITY","VERSION","PROCESS","UNCLASSIFIED"],
  PYTHON_PACKAGE:["PACKAGE","PROCESS","UNCLASSIFIED"],
  PNPM:["PATH_CLASS","FILE","OWNER_MODE","IDENTITY","PACKAGE","UNCLASSIFIED"],
  NODE_UNDER_PNPM:["IDENTITY","PROCESS","UNCLASSIFIED"],
  PATH_TRANSITION:["PATH_CLASS","IDENTITY","UNCLASSIFIED"],
});
export const need = (condition) => { if (!condition) throw Error("P6_TOOL_RECORD_REFUSED"); };
export const exact = (value, keys) => value !== null && Object.getPrototypeOf(value) === Object.prototype
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
export const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export const hex = (value, count) => typeof value === "string" && value.length === count && !/[^0-9a-f]/.test(value);
export const imageVersion = value => typeof value === "string" && /^\d{8}\.\d{1,4}\.\d{1,4}$/.test(value);
export const nodeVersion = value => typeof value === "string" && /^22\.\d{1,3}\.\d{1,3}$/.test(value);
export const branch = value => typeof value === "string" && /^refs\/heads\/codex\/[a-z0-9][a-z0-9-]{0,80}$/.test(value);
const decimal = value => typeof value === "string" && /^[1-9]\d{0,19}$/.test(value);
const ROLE_KEYS = ["pathClass","version","sha256","mode","ownerUid","fdSha256","continuity"];

function validateTool(tool, role, uid) {
  need(exact(tool,ROLE_KEYS) && tool.pathClass === ROLE_CLASS[role] && hex(tool.sha256,64) && hex(tool.fdSha256,64)
    && tool.continuity === true && integer(tool.mode,1,0o777) && Boolean(tool.mode & 0o111)
    && integer(tool.ownerUid,0,0xffffffff));
  if (role === "node") need([0,uid].includes(tool.ownerUid) && nodeVersion(tool.version));
  if (role === "python") need(tool.ownerUid === 0 && typeof tool.version === "string" && /^3\.12\.\d{1,3}$/.test(tool.version));
  if (role === "pnpm") need(tool.ownerUid === uid && tool.version === "10.24.0");
}
function validate(record) {
  need(exact(record,["schema","kind","acceptance","context","runner","tools","pythonPackage","path","failure","outcome"])
    && record.schema === 1 && record.kind === "P6_TOOL_RUNTIME_OBSERVATION" && record.acceptance === 0
    && ["OBSERVED","REFUSED"].includes(record.outcome));
  const {context,runner,tools,pythonPackage,path,failure,outcome} = record;
  need(exact(context,CONTEXT) && ["head","tree","parent"].every(key => hex(context[key],40)) && context.head !== context.parent
    && branch(context.ref) && decimal(context.run) && context.attempt === 1 && context.job === "p6-tool-runtime"
    && context.actorId === "53317458" && ["workflow","producer","codec"].every(key => hex(context[key],64)));
  need(runner === null || exact(runner,["imageVersion","uid"]) && imageVersion(runner.imageVersion) && integer(runner.uid,1,0xffffffff));
  need(exact(tools,Object.keys(ROLE_CLASS)));
  for (const role of Object.keys(ROLE_CLASS)) if (tools[role] !== null) {
    need(runner !== null);
    validateTool(tools[role],role,runner.uid);
  }
  need(pythonPackage === null || tools.python !== null && typeof pythonPackage === "string"
    && /^3\.12\.\d{1,3}-[A-Za-z0-9.+~:]{1,80}$/.test(pythonPackage)
    && pythonPackage.startsWith(tools.python.version+"-"));
  need(path === null || exact(path,["baseSha256","effectiveSha256"]) && hex(path.baseSha256,64) && hex(path.effectiveSha256,64));
  if (outcome === "OBSERVED") {
    need(runner !== null && Object.values(tools).every(Boolean) && pythonPackage !== null && path !== null && failure === null);
    return;
  }
  const packageProcess = failure?.phase === "PYTHON_PACKAGE" && failure.condition === "PROCESS";
  const failureKeys = ["phase","condition","role","pathClass"];
  if (packageProcess) failureKeys.push("process");
  need(exact(failure,failureKeys) && Object.hasOwn(PHASE_ROLE,failure.phase)
    && failure.role === PHASE_ROLE[failure.phase] && CONDITIONS[failure.phase].includes(failure.condition));
  if (packageProcess) need(exact(failure.process,["site","reason"])
    && ["DPKG_OWNER","DPKG_VERSION"].includes(failure.process.site)
    && ["PROCESS_ERROR","NATIVE_STATUS","SIGNAL_PRESENT","STDOUT_INVALID","STDERR_PRESENT"].includes(failure.process.reason));
  const index = Object.keys(PHASE_ROLE).indexOf(failure.phase);
  const completed = (stage) => index > Object.keys(PHASE_ROLE).indexOf(stage);
  need(Boolean(runner) === completed("RUNNER") && Boolean(tools.node) === completed("NODE")
    && Boolean(tools.python) === completed("PYTHON") && Boolean(pythonPackage) === completed("PYTHON_PACKAGE")
    && Boolean(tools.pnpm) === completed("PNPM") && path === null);
  const known = failure.role === null ? null : tools[failure.role]?.pathClass ?? null;
  need([known, failure.role === null ? null : "UNQUALIFIED"].includes(failure.pathClass));
  if (known !== null && failure.phase !== "PATH_TRANSITION") need(failure.pathClass === known);
  if (failure.pathClass === "UNQUALIFIED" && failure.phase !== "PATH_TRANSITION") need(failure.condition === "PATH_CLASS");
}

export function encode(record) {
  validate(record);
  const raw = Buffer.from(JSON.stringify(record)+"\n");
  need(raw.length <= 4096);
  return raw;
}
export function decode(raw) {
  need(Buffer.isBuffer(raw) && integer(raw.length,1,4096));
  const record = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
  need(encode(record).equals(raw));
  return record;
}
