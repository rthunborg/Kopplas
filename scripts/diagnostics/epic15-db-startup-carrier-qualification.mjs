// SYNTHETIC-only Linux qualification; no DB/release acceptance.
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

export const EXACT_SOURCE_SHA256 = 'd4d9e03961ed826d901a7670c94e365ebbcbd517053563842bf6a2a5ac40172a';
// One literal line per original source line; join preserves every original LF byte.
const SOURCE_LINES = [
  "import { spawn } from \"node:child_process\";",
  "import { constants } from \"node:os\";",
  "import * as fs from \"node:fs\";",
  "import { posix } from \"node:path\";",
  "import { randomBytes, createHash } from \"node:crypto\";",
  "// DB-STARTUP-FACTS-CODE-BEGIN",
  "function startupBinding(env) {",
  "  const source = env.DB_STARTUP_FACTS_SOURCE, run = env.GITHUB_RUN_ID, attempt = env.GITHUB_RUN_ATTEMPT;",
  "  if (![source, run, attempt].every(value => typeof value === \"string\") || !/^[0-9a-f]{40}$/.test(source ?? \"\") || !/^[1-9][0-9]{0,19}$/.test(run ?? \"\") || !/^[1-9][0-9]{0,9}$/.test(attempt ?? \"\") || env.GITHUB_JOB !== \"db\") return null;",
  "  return { source, run, attempt, job: \"db\" };",
  "}",
  "function unavailableStartupFacts(binding, phase, status = \"UNAVAILABLE\") {",
  "  return { schemaVersion: 1, ...binding, phase, port: 54322, socketStatus: \"UNAVAILABLE\", bindCategory: \"UNKNOWN\",",
  "    matchingPublicationCount: 0, candidates: [], ownership: \"UNVERIFIED\", collectionStatus: status };",
  "}",
  "async function collectDbStartupFacts(ports, binding, phase, startedAt) {",
  "  const record = { schemaVersion: 1, ...binding, phase, port: 54322, socketStatus: \"UNAVAILABLE\", bindCategory: \"UNKNOWN\",",
  "    matchingPublicationCount: 0, candidates: [], ownership: \"UNVERIFIED\", collectionStatus: \"UNAVAILABLE\" };",
  "  const byteLimit = 1_048_576 - 16_384, began = ports.clock(); let bytes = 0, attempts = 0;",
  "  const check = () => { if (bytes > byteLimit) throw \"TRUNCATED\"; if (ports.clock() - began >= 4500) throw \"TIMED_OUT\"; };",
  "  const keys = (x, expected) => x !== null && typeof x === \"object\" && !Array.isArray(x) && JSON.stringify(Object.keys(x).sort()) === JSON.stringify([...expected].sort());",
  "  const category = ip => ip === \"\" || ip === \"*\" || ip === \"0.0.0.0\" || ip === \"::\" ? \"WILDCARD\"",
  "    : ip === \"::1\" || (ports.isIP(ip) === 4 && ip.startsWith(\"127.\")) ? \"LOOPBACK\" : ports.isIP(ip) ? \"OTHER\" : null;",
  "  const merge = values => values.length && values.every(x => x === values[0]) ? values[0] : \"UNKNOWN\";",
  "  const run = (command, args) => new Promise(resolve => {",
  "    let child, active = true, chunks = [], stderr = false, failed = false;",
  "    const finish = () => { if (!active) return; active = false; const out = !failed && !stderr ? Buffer.concat(chunks).toString(\"utf8\") : null; chunks = []; resolve(out); };",
  "    const data = (chunk, isError) => {",
  "      if (!active || failed) return;",
  "      try {",
  "        check(); const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); bytes += value.length;",
  "        if (bytes > byteLimit) { record.collectionStatus = \"TRUNCATED\"; failed = true; chunks = []; try { child.kill(\"SIGKILL\"); } catch {} return; }",
  "        if (isError) stderr = stderr || value.length > 0; else chunks.push(value);",
  "      } catch (status) { record.collectionStatus = status === \"TIMED_OUT\" ? \"TIMED_OUT\" : \"UNAVAILABLE\"; failed = true; chunks = []; try { child.kill(\"SIGKILL\"); } catch {} }",
  "    };",
  "    try {",
  "      check(); child = ports.spawn(command, args, { stdio: [\"ignore\", \"pipe\", \"pipe\"] });",
  "      child.stdout.on(\"data\", chunk => data(chunk, false)); child.stderr.on(\"data\", chunk => data(chunk, true));",
  "      child.stdout.on(\"error\", () => { failed = true; }); child.stderr.on(\"error\", () => { failed = true; });",
  "      child.on(\"error\", () => { failed = true; finish(); });",
  "      child.on(\"close\", code => { if (code !== 0) failed = true; finish(); });",
  "    } catch { failed = true; finish(); }",
  "  });",
  "  try {",
  "    const socket = await run(\"ss\", [\"-H\", \"-ltn\", \"( sport = :54322 )\"]); check();",
  "    if (socket !== null) {",
  "      const categories = [];",
  "      for (const line of socket.trim().split(\"\\n\").filter(Boolean)) {",
  "        check(); const parts = line.trim().split(/\\s+/);",
  "        if (parts.length !== 5 || parts[0] !== \"LISTEN\" || !/^\\d+$/.test(parts[1]) || !/^\\d+$/.test(parts[2])) throw \"UNAVAILABLE\";",
  "        const match = /^(?:\\[([^\\]]+)\\]|([^\\[\\]]+)):54322$/.exec(parts[3]);",
  "        const peer = /^(?:\\[([^\\]]+)\\]|([^\\[\\]]+)):(\\*|[0-9]{1,5})$/.exec(parts[4]);",
  "        const kind = match && category(match[1] ?? match[2]);",
  "        if (!kind || !peer || category(peer[1] ?? peer[2]) === null || peer[3] !== \"*\" && Number(peer[3]) > 65535) throw \"UNAVAILABLE\"; categories.push(kind);",
  "      }",
  "      record.socketStatus = categories.length ? \"LISTENING\" : \"NOT_OBSERVED\"; record.bindCategory = merge(categories);",
  "    }",
  "    const list = await run(\"docker\", [\"container\", \"ls\", \"--all\", \"--filter\", \"publish=54322\", \"--format\", \"{{.ID}}\"]); check();",
  "    let ids = [];",
  "    if (list !== null) {",
  "      ids = list.trim().split(\"\\n\").filter(Boolean);",
  "      if (ids.some(id => !/^(?:[0-9a-f]{12}|[0-9a-f]{64})$/.test(id)) || new Set(ids).size !== ids.length) throw \"UNAVAILABLE\";",
  "      if (ids.length > 8) record.collectionStatus = \"TRUNCATED\"; ids = ids.slice(0, 8);",
  "    }",
  "    const inspect = async id => {",
  "      check(); if (attempts >= 8) return; attempts++;",
  "      const raw = await run(\"docker\", [\"container\", \"inspect\", \"--format\", '{\"Created\":{{json .Created}},\"Status\":{{json .State.Status}},\"PortBindings\":{{json .HostConfig.PortBindings}}}', id]); check();",
  "      if (raw === null) return;",
  "      let item; try { item = JSON.parse(raw); if (JSON.stringify(item) !== raw.trim()) throw \"UNAVAILABLE\"; } catch { throw \"UNAVAILABLE\"; }",
  "      if (!keys(item, [\"Created\", \"Status\", \"PortBindings\"]) || ![\"created\", \"restarting\", \"running\", \"removing\", \"paused\", \"exited\", \"dead\"].includes(item.Status)",
  "        || typeof item.Created !== \"string\" || !/^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(?:\\.\\d{1,9})?Z$/.test(item.Created) || !Number.isFinite(Date.parse(item.Created))) throw \"UNAVAILABLE\";",
  "      if (item.PortBindings !== null && (typeof item.PortBindings !== \"object\" || Array.isArray(item.PortBindings))) throw \"UNAVAILABLE\";",
  "      let matched = false;",
  "      for (const [port, bindings] of Object.entries(item.PortBindings ?? {})) {",
  "        check(); if (!/^[1-9][0-9]{0,4}\\/(?:tcp|udp)$/.test(port) || Number(port.split(\"/\")[0]) > 65535 || !Array.isArray(bindings)) throw \"UNAVAILABLE\";",
  "        for (const value of bindings) {",
  "          check(); if (!keys(value, [\"HostIp\", \"HostPort\"]) || typeof value.HostIp !== \"string\" || typeof value.HostPort !== \"string\" || category(value.HostIp) === null",
  "            || !/^(?:|[1-9][0-9]{0,4})$/.test(value.HostPort) || Number(value.HostPort) > 65535) throw \"UNAVAILABLE\";",
  "          if (port.endsWith(\"/tcp\") && value.HostPort === \"54322\") matched = true;",
  "        }",
  "      }",
  "      if (matched) {",
  "        const created = Date.parse(item.Created), now = ports.wall();",
  "        const creationRelation = Number.isFinite(startedAt) && created < startedAt ? \"PREEXISTING\"",
  "          : phase === \"POST_FAILURE\" && Number.isFinite(startedAt) && created > startedAt && created < now ? \"DURING_START\"",
  "          : phase === \"PRE_START\" && created < now ? \"PREEXISTING\" : \"UNKNOWN\";",
  "        record.candidates.push({ ordinal: attempts, state: item.Status.toUpperCase(), creationRelation, ownership: \"UNVERIFIED\" }); record.matchingPublicationCount++;",
  "      }",
  "    };",
  "    for (const id of ids) { await inspect(id); check(); }",
  "    if (phase === \"POST_FAILURE\" && record.matchingPublicationCount === 0 && attempts < 8) await inspect(\"supabase_db_kopplas\");",
  "    check();",
  "  } catch (status) { if (record.collectionStatus !== \"TRUNCATED\") record.collectionStatus = status === \"TIMED_OUT\" ? \"TIMED_OUT\" : \"UNAVAILABLE\"; }",
  "  return record;",
  "}",
  "function validatedStartupFacts(raw, binding, phase) {",
  "  const fallback = unavailableStartupFacts(binding, phase);",
  "  try {",
  "    if (Buffer.byteLength(raw) > 8192) return fallback;",
  "    const x = JSON.parse(raw); if (JSON.stringify(x) !== raw.trim()) return fallback;",
  "    const keys = (value, expected) => value !== null && typeof value === \"object\" && !Array.isArray(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...expected].sort());",
  "    if (!keys(x, Object.keys(fallback)) || x.schemaVersion !== 1 || x.source !== binding.source || x.run !== binding.run || x.attempt !== binding.attempt || x.job !== \"db\" || x.phase !== phase || x.port !== 54322",
  "      || ![\"LISTENING\", \"NOT_OBSERVED\", \"UNAVAILABLE\"].includes(x.socketStatus) || ![\"LOOPBACK\", \"WILDCARD\", \"OTHER\", \"UNKNOWN\"].includes(x.bindCategory)",
  "      || ![\"UNAVAILABLE\", \"TRUNCATED\", \"TIMED_OUT\"].includes(x.collectionStatus) || x.ownership !== \"UNVERIFIED\" || !Array.isArray(x.candidates) || x.candidates.length > 8",
  "      || !Number.isInteger(x.matchingPublicationCount) || x.matchingPublicationCount !== x.candidates.length) return fallback;",
  "    let previous = 0;",
  "    for (const row of x.candidates) {",
  "      if (!keys(row, [\"ordinal\", \"state\", \"creationRelation\", \"ownership\"]) || !Number.isInteger(row.ordinal) || row.ordinal <= previous || row.ordinal > 8 || row.ownership !== \"UNVERIFIED\"",
  "        || ![\"CREATED\", \"RESTARTING\", \"RUNNING\", \"REMOVING\", \"PAUSED\", \"EXITED\", \"DEAD\"].includes(row.state) || ![\"PREEXISTING\", \"DURING_START\", \"UNKNOWN\"].includes(row.creationRelation)) return fallback;",
  "      previous = row.ordinal;",
  "    }",
  "    return x;",
  "  } catch { return fallback; }",
  "}",
  "function encodeDbStartupPair(binding, pre, post, validate) {",
  "  const exact = (x, names) => x !== null && typeof x === 'object' && !Array.isArray(x)",
  "    && JSON.stringify(Object.keys(x)) === JSON.stringify(names);",
  "  if (!exact(binding, ['source', 'run', 'attempt', 'job']) || ![binding.source,binding.run,binding.attempt].every(value => typeof value === 'string') || !/^[0-9a-f]{40}$/.test(binding.source)",
  "      || !/^[1-9][0-9]{0,19}$/.test(binding.run) || !/^[1-9][0-9]{0,9}$/.test(binding.attempt)",
  "      || binding.job !== 'db') throw Error('CLOSED_PAIR_UNAVAILABLE');",
  "  const records = [pre, post].map((record, index) => {",
  "    const raw = JSON.stringify(record), phase = index === 0 ? 'PRE_START' : 'POST_FAILURE';",
  "    if (Buffer.byteLength(raw) > 8192 || JSON.stringify(validate(raw, binding, phase)) !== raw) throw Error('CLOSED_PAIR_UNAVAILABLE');",
  "    return record;",
  "  });",
  "  const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, records }) + '\\n');",
  "  if (bytes.length > 16384) throw Error('CLOSED_PAIR_UNAVAILABLE');",
  "  return bytes;",
  "}",
  "function persistDbStartupPair(io, binding, pre, post, root, validate) {",
  "  let rootFd, dirFd, fileFd, complete = false;",
  "  try {",
  "    const bytes = encodeDbStartupPair(binding, pre, post, validate);",
  "    const { fs, path } = io, c = fs.constants;",
  "    if (io.platform !== 'linux' || !Number.isSafeInteger(io.uid) || io.uid < 0 || typeof root !== 'string'",
  "        || root === '/' || !path.isAbsolute(root) || path.resolve(root) !== root || root.includes('\\0')",
  "        || ![c.O_RDONLY,c.O_WRONLY,c.O_CREAT,c.O_EXCL,c.O_DIRECTORY,c.O_NOFOLLOW].every(Number.isSafeInteger)",
  "        || !c.O_DIRECTORY || !c.O_NOFOLLOW) return false;",
  "    const rootStat = fs.lstatSync(root);",
  "    if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || fs.realpathSync(root) !== root) return false;",
  "    rootFd = fs.openSync(root, c.O_RDONLY | c.O_DIRECTORY | c.O_NOFOLLOW);",
  "    const actualRoot = fs.fstatSync(rootFd);",
  "    if (!actualRoot.isDirectory() || actualRoot.dev !== rootStat.dev || actualRoot.ino !== rootStat.ino || actualRoot.uid !== io.uid) return false;",
  "    const directory = 'e15-db-startup-facts-' + binding.run + '-' + binding.attempt;",
  "    const anchoredDirectory = '/proc/self/fd/' + rootFd + '/' + directory;",
  "    fs.mkdirSync(anchoredDirectory, { mode: 0o700 }); // no recursive/EEXIST reuse",
  "    dirFd = fs.openSync(anchoredDirectory, c.O_RDONLY | c.O_DIRECTORY | c.O_NOFOLLOW);",
  "    const dirStat = fs.fstatSync(dirFd);",
  "    if (!dirStat.isDirectory() || dirStat.uid !== io.uid || (dirStat.mode & 0o777) !== 0o700) return false;",
  "    fileFd = fs.openSync('/proc/self/fd/' + dirFd + '/startup-facts.json', c.O_WRONLY | c.O_CREAT | c.O_EXCL | c.O_NOFOLLOW, 0o600);",
  "    const fileStat = fs.fstatSync(fileFd);",
  "    if (!fileStat.isFile() || fileStat.uid !== io.uid || fileStat.nlink !== 1 || (fileStat.mode & 0o777) !== 0o600) return false;",
  "    for (let offset = 0; offset < bytes.length;) {",
  "      const count = fs.writeSync(fileFd, bytes, offset, bytes.length - offset);",
  "      if (!Number.isSafeInteger(count) || count < 1 || count > bytes.length - offset) return false;",
  "      offset += count;",
  "    }",
  "    fs.fsyncSync(fileFd); fs.fsyncSync(dirFd); fs.fsyncSync(rootFd);",
  "    complete = true;",
  "  } catch { return false; }",
  "  finally {",
  "    for (const fd of [fileFd, dirFd, rootFd]) if (fd !== undefined) try { io.fs.closeSync(fd); } catch { complete = false; }",
  "  }",
  "  return complete;",
  "}",
  "function decodeDbStartupWriteSignal(raw, binding, pre, nonce, validate, digest) {",
  "  const value = JSON.parse(raw);",
  "  if (!value || Array.isArray(value) || JSON.stringify(Object.keys(value)) !== JSON.stringify(['facts','nonce','digest'])) throw Error('WRITE_SIGNAL_UNAVAILABLE');",
  "  const facts = validate(JSON.stringify(value.facts), binding, 'POST_FAILURE');",
  "  if (value.nonce === null && value.digest === null) return { facts, retained: false };",
  "  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce) || value.nonce !== nonce",
  "      || typeof value.digest !== 'string' || !/^[a-f0-9]{64}$/.test(value.digest)",
  "      || value.digest !== digest(encodeDbStartupPair(binding, pre, value.facts, validate))) throw Error('WRITE_SIGNAL_UNAVAILABLE');",
  "  return { facts, retained: true };",
  "}",
  "function publishDbStartupEligibility(io, output, eligible) {",
  "  if (eligible !== true) return false;",
  "  let fd;",
  "  try {",
  "    const {fs,path} = io, c = fs.constants;",
  "    if (io.platform !== 'linux' || !Number.isSafeInteger(io.uid) || io.uid < 0 || typeof output !== 'string'",
  "        || !path.isAbsolute(output) || path.resolve(output) !== output",
  "        || path.basename(path.dirname(output)) !== '_runner_file_commands'",
  "        || !/^set_output_[a-f0-9-]{36}$/.test(path.basename(output))",
  "        || fs.realpathSync(path.dirname(output)) !== path.dirname(output)",
  "        || ![c.O_WRONLY,c.O_APPEND,c.O_NOFOLLOW,c.O_NONBLOCK].every(Number.isSafeInteger) || !c.O_NOFOLLOW || !c.O_NONBLOCK) return false;",
  "    const before = fs.lstatSync(output);",
  "    if (!before.isFile() || before.isSymbolicLink() || before.uid !== io.uid || before.nlink !== 1 || before.size !== 0) return false;",
  "    fd = fs.openSync(output, c.O_WRONLY | c.O_APPEND | c.O_NOFOLLOW | c.O_NONBLOCK);",
  "    const actual = fs.fstatSync(fd);",
  "    if (!actual.isFile() || actual.dev !== before.dev || actual.ino !== before.ino || actual.uid !== io.uid || actual.nlink !== 1 || actual.size !== 0) return false;",
  "    const signal = Buffer.from('startup_facts_written=true');",
  "    return fs.writeSync(fd, signal, 0, signal.length) === signal.length;",
  "  } catch { return false; }",
  "  finally { if (fd !== undefined) try { io.fs.closeSync(fd); } catch {} }",
  "}",
  "async function observeDbStartupPhase(ports, binding, phase, startedAt, preStartFacts) {",
  "  const began = ports.clock();",
  "  const invocationNonce = phase === \"POST_FAILURE\" ? ports.nonce() : null;",
  "  const fallback = status => unavailableStartupFacts(binding, phase, status);",
  "  const definitions = [unavailableStartupFacts, validatedStartupFacts, encodeDbStartupPair, persistDbStartupPair]",
  "    .map(fn => fn.toString()).join(\";\\n\");",
  "  const values = JSON.stringify([binding, phase, startedAt, preStartFacts ?? null, invocationNonce]);",
  "  const program = `",
  "    const {spawn}=require(\"node:child_process\"), {isIP}=require(\"node:net\");",
  "    const [binding,phase,startedAt,pre,nonce]=${values};",
  "    ${definitions};",
  "    (${collectDbStartupFacts.toString()})({spawn,isIP,clock:()=>performance.now(),wall:()=>Date.now()}, binding,phase,startedAt)",
  "    .then(value=>{",
  "      if(phase!==\"POST_FAILURE\"){process.stdout.write(JSON.stringify(value));return;}",
  "      const stored=persistDbStartupPair({fs:require(\"node:fs\"),path:require(\"node:path\").posix,platform:process.platform,uid:process.getuid?.()},",
  "        binding,pre,value,process.env.RUNNER_TEMP,validatedStartupFacts);",
  "      const digest=stored?require(\"node:crypto\").createHash(\"sha256\").update(encodeDbStartupPair(binding,pre,value,validatedStartupFacts)).digest(\"hex\"):null;",
  "      process.stdout.write(JSON.stringify({facts:value,nonce:stored?nonce:null,digest}));",
  "    },()=>process.stdout.write(JSON.stringify(unavailableStartupFacts(binding,phase,\"UNAVAILABLE\"))));",
  "  `;",
  "  return await new Promise(resolve => {",
  "    let child, soft, hard, active = true, chunks = [], bytes = 0, status = null;",
  "    const kill = () => { try { if (Number.isSafeInteger(child?.pid) && child.pid > 1) ports.killGroup(child.pid); else child?.kill(\"SIGKILL\"); } catch { status = status ?? \"UNAVAILABLE\"; } };",
  "    const finish = value => {",
  "      if (!active) return; active = false; try { ports.clear(soft); } catch {} try { ports.clear(hard); } catch {}",
  "      chunks = []; try { child?.stdout.destroy(); } catch {} try { child?.stderr.destroy(); } catch {} try { child?.unref(); } catch {} resolve(value);",
  "    };",
  "    try {",
  "      child = ports.spawn(ports.execPath, [\"-e\", program], { detached: true, stdio: [\"ignore\", \"pipe\", \"pipe\"] });",
  "      const data = (chunk, stderr) => {",
  "        if (!active || status) return;",
  "        try {",
  "          const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); bytes += value.length;",
  "          if (bytes > 16_384 || stderr && value.length) { status = bytes > 16_384 ? \"TRUNCATED\" : \"UNAVAILABLE\"; chunks = []; kill(); }",
  "          else chunks.push(value);",
  "        } catch { status = \"UNAVAILABLE\"; chunks = []; kill(); }",
  "      };",
  "      child.stdout.on(\"data\", chunk => data(chunk, false)); child.stderr.on(\"data\", chunk => data(chunk, true));",
  "      child.stdout.on(\"error\", () => { if (active) { status = status ?? \"UNAVAILABLE\"; kill(); } }); child.stderr.on(\"error\", () => { if (active) { status = status ?? \"UNAVAILABLE\"; kill(); } });",
  "      child.on(\"error\", () => { if (active) { kill(); finish(fallback(status ?? \"UNAVAILABLE\")); } });",
  "      child.on(\"close\", code => {",
  "        if (!active) return;",
  "        try {",
  "          if (code !== 0 || status || ports.clock() - began >= 5000) finish(fallback(status ?? (ports.clock() - began >= 5000 ? \"TIMED_OUT\" : \"UNAVAILABLE\")));",
  "          else {",
  "            const raw = Buffer.concat(chunks).toString(\"utf8\");",
  "            const signal = phase === \"POST_FAILURE\" ? decodeDbStartupWriteSignal(raw, binding, preStartFacts, invocationNonce, validatedStartupFacts,",
  "              bytes => createHash(\"sha256\").update(bytes).digest(\"hex\")) : null;",
  "            const value = signal ? signal.facts : validatedStartupFacts(raw, binding, phase);",
  "            if (ports.clock() - began >= 5000) finish(fallback(\"TIMED_OUT\"));",
  "            else { if (signal?.retained === true) ports.persisted(); finish(value); }",
  "          }",
  "        } catch { finish(fallback(\"UNAVAILABLE\")); }",
  "      });",
  "      soft = ports.timer(() => { if (active) { status = status ?? \"TIMED_OUT\"; chunks = []; kill(); } }, Math.max(0, 4800 - (ports.clock() - began)));",
  "      hard = ports.timer(() => { if (active) { status = status ?? \"TIMED_OUT\"; kill(); finish(fallback(status)); } }, Math.max(0, 5000 - (ports.clock() - began)));",
  "    } catch { kill(); finish(fallback(\"UNAVAILABLE\")); }",
  "  });",
  "}",
  "async function runDbStartupBoundary(ports, binding) {",
  "  const observe = async (phase, startedAt) => {",
  "    if (!binding) return;",
  "    try { const value = await ports.collect(binding, phase, startedAt); try { ports.record(value); } catch {} } catch {}",
  "  };",
  "  await observe(\"PRE_START\", null);",
  "  let startedAt = null; try { startedAt = ports.wall(); } catch {}",
  "  const nativeExit = await ports.start();",
  "  if (nativeExit !== 0) await observe(\"POST_FAILURE\", startedAt);",
  "  return nativeExit;",
  "}",
  "// DB-STARTUP-FACTS-CODE-END",
  "const binding = startupBinding(process.env);",
  "let preStartFacts = null, retentionEligible = false;",
  "const nativeExit = await runDbStartupBoundary({",
  "  wall: () => Date.now(), record: value => { if (value.phase === \"PRE_START\") preStartFacts = value; console.log(JSON.stringify(value)); },",
  "  collect: (bound, phase, startedAt) => observeDbStartupPhase({ spawn, execPath: process.execPath, clock: () => performance.now(), timer: setTimeout, clear: clearTimeout,",
  "    killGroup: pid => process.kill(-pid, \"SIGKILL\"), nonce: () => randomBytes(32).toString(\"hex\"),",
  "    persisted: () => { retentionEligible = true; } }, bound, phase, startedAt, preStartFacts),",
  "  start: () => new Promise(resolve => {",
  "    let child;",
  "    try {",
  "      child = spawn(\"supabase\", [\"start\"], { stdio: \"inherit\" });",
  "      child.on(\"error\", error => resolve(error.code === \"ENOENT\" ? 127 : error.code === \"EACCES\" ? 126 : 1));",
  "      child.on(\"close\", (code, signal) => resolve(code ?? (constants.signals[signal] ? 128 + constants.signals[signal] : 1)));",
  "    } catch { resolve(1); }",
  "  }),",
  "}, binding);",
  "process.exitCode = nativeExit;",
  "publishDbStartupEligibility({fs,path:posix,platform:process.platform,uid:process.getuid?.()},",
  "  process.env.GITHUB_OUTPUT, nativeExit !== 0 && retentionEligible);",
  "",
];
export const EXACT_SOURCE = SOURCE_LINES.join("\n");

function unavailableStartupFacts(binding, phase, status = "UNAVAILABLE") {
  return { schemaVersion: 1, ...binding, phase, port: 54322, socketStatus: "UNAVAILABLE", bindCategory: "UNKNOWN",
    matchingPublicationCount: 0, candidates: [], ownership: "UNVERIFIED", collectionStatus: status };
}

function validatedStartupFacts(raw, binding, phase) {
  const fallback = unavailableStartupFacts(binding, phase);
  try {
    if (Buffer.byteLength(raw) > 8192) return fallback;
    const x = JSON.parse(raw); if (JSON.stringify(x) !== raw.trim()) return fallback;
    const keys = (value, expected) => value !== null && typeof value === "object" && !Array.isArray(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...expected].sort());
    if (!keys(x, Object.keys(fallback)) || x.schemaVersion !== 1 || x.source !== binding.source || x.run !== binding.run || x.attempt !== binding.attempt || x.job !== "db" || x.phase !== phase || x.port !== 54322
      || !["LISTENING", "NOT_OBSERVED", "UNAVAILABLE"].includes(x.socketStatus) || !["LOOPBACK", "WILDCARD", "OTHER", "UNKNOWN"].includes(x.bindCategory)
      || !["UNAVAILABLE", "TRUNCATED", "TIMED_OUT"].includes(x.collectionStatus) || x.ownership !== "UNVERIFIED" || !Array.isArray(x.candidates) || x.candidates.length > 8
      || !Number.isInteger(x.matchingPublicationCount) || x.matchingPublicationCount !== x.candidates.length) return fallback;
    let previous = 0;
    for (const row of x.candidates) {
      if (!keys(row, ["ordinal", "state", "creationRelation", "ownership"]) || !Number.isInteger(row.ordinal) || row.ordinal <= previous || row.ordinal > 8 || row.ownership !== "UNVERIFIED"
        || !["CREATED", "RESTARTING", "RUNNING", "REMOVING", "PAUSED", "EXITED", "DEAD"].includes(row.state) || !["PREEXISTING", "DURING_START", "UNKNOWN"].includes(row.creationRelation)) return fallback;
      previous = row.ordinal;
    }
    return x;
  } catch { return fallback; }
}

function encodeDbStartupPair(binding, pre, post, validate) {
  const exact = (x, names) => x !== null && typeof x === 'object' && !Array.isArray(x)
    && JSON.stringify(Object.keys(x)) === JSON.stringify(names);
  if (!exact(binding, ['source', 'run', 'attempt', 'job']) || ![binding.source,binding.run,binding.attempt].every(value => typeof value === 'string') || !/^[0-9a-f]{40}$/.test(binding.source)
      || !/^[1-9][0-9]{0,19}$/.test(binding.run) || !/^[1-9][0-9]{0,9}$/.test(binding.attempt)
      || binding.job !== 'db') throw Error('CLOSED_PAIR_UNAVAILABLE');
  const records = [pre, post].map((record, index) => {
    const raw = JSON.stringify(record), phase = index === 0 ? 'PRE_START' : 'POST_FAILURE';
    if (Buffer.byteLength(raw) > 8192 || JSON.stringify(validate(raw, binding, phase)) !== raw) throw Error('CLOSED_PAIR_UNAVAILABLE');
    return record;
  });
  const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, records }) + '\n');
  if (bytes.length > 16384) throw Error('CLOSED_PAIR_UNAVAILABLE');
  return bytes;
}

// Private prospective helper body. The frozen-source constructor prepends imports,
// the byte-exact fix45 ESM literal, and its unchanged pure record validators.
export const BRANCH = 'codex/diagnostic-e15-db-startup-carrier-linux-20261203';
export const BASE = '2faa312ce82ab4a62a9c8a95e2f963fae9a4c51d';
export const WORKFLOW = '.github/workflows/epic-15-db-startup-carrier-qualification.yml';
export const HELPER = 'scripts/diagnostics/epic15-db-startup-carrier-qualification.mjs';
export const CASES = Object.freeze([0, 1, 7, 127].flatMap(native =>
  ['fresh', 'stale-directory', 'stale-regular', 'stale-symlink', 'stale-partial']
    .map(fault => Object.freeze({ native, fault, id: `exit-${native}-${fault}` }))));
const SIGNAL = 'startup_facts_written=true';
const MODES = ['--matrix', '--runner-failure', '--verify'];
const HASH = /^[a-f0-9]{64}$/;
const SHA = /^[a-f0-9]{40}$/;
const KEYS = (x, names) => x !== null && typeof x === 'object' && !Array.isArray(x)
  && JSON.stringify(Object.keys(x).sort()) === JSON.stringify([...names].sort());
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const requireFact = (ok) => { if (!ok) throw Error('SYNTHETIC_QUALIFICATION_REFUSED'); };

export function admittedContext(env, event, observed) {
  requireFact(env.GITHUB_REPOSITORY === 'rthunborg/Kopplas'
    && env.GITHUB_ACTOR === 'rthunborg' && env.GITHUB_TRIGGERING_ACTOR === 'rthunborg'
    && env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === `refs/heads/${BRANCH}`
    && env.GITHUB_RUN_ATTEMPT === '1' && /^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? '')
    && SHA.test(env.GITHUB_SHA ?? '') && env.GITHUB_JOB === 'db'
    && env.GITHUB_WORKFLOW === 'Epic 15 Linux startup carrier SYNTHETIC qualification'
    && env.GITHUB_WORKFLOW_REF === `rthunborg/Kopplas/${WORKFLOW}@refs/heads/${BRANCH}`
    && env.GITHUB_WORKFLOW_SHA === env.GITHUB_SHA
    && env.RUNNER_ENVIRONMENT === 'github-hosted' && observed.platform === 'linux'
    && observed.node === '22.23.2' && HASH.test(env.QUALIFICATION_HELPER_SHA256 ?? '')
    && observed.helperSha256 === env.QUALIFICATION_HELPER_SHA256
    && observed.sourceSha256 === EXACT_SOURCE_SHA256 && observed.exactOwner === true
    && event?.repository?.full_name === 'rthunborg/Kopplas'
    && event.ref === env.GITHUB_REF && event.after === env.GITHUB_SHA
    && event.before === '0'.repeat(40) && event.created === true
    && event.deleted === false && event.forced === false);
  return { source: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, attempt: '1', job: 'db' };
}

export function uploaderEligible(stepOutcome, cancelled, output) {
  return stepOutcome === 'failure' && cancelled === false && output === SIGNAL;
}

export function assessCase(plan, binding, observed) {
  requireFact(KEYS(plan, ['native', 'fault', 'id']) && Number.isInteger(plan.native)
    && [0, 1, 7, 127].includes(plan.native)
    && ['fresh', 'stale-directory', 'stale-regular', 'stale-symlink', 'stale-partial'].includes(plan.fault)
    && plan.id === `exit-${plan.native}-${plan.fault}`);
  requireFact(observed.native === plan.native && observed.signal === null
    && observed.timedOut === false && observed.outputOverflow === false
    && observed.stderrBytes === 0 && typeof observed.stdout === 'string'
    && Buffer.byteLength(observed.stdout) <= 32768);
  const lines = observed.stdout.split('\n');
  requireFact(lines.pop() === '' && lines.length === (plan.native === 0 ? 1 : 2));
  const records = lines.map((raw, index) => {
    const record = JSON.parse(raw);
    requireFact(JSON.stringify(record) === raw);
    requireFact(JSON.stringify(validatedStartupFacts(raw, binding,
      index === 0 ? 'PRE_START' : 'POST_FAILURE')) === raw);
    // Closed shims report no sockets/candidates. This is SYNTH evidence only.
    requireFact(record.socketStatus === 'NOT_OBSERVED' && record.bindCategory === 'UNKNOWN'
      && record.collectionStatus === 'UNAVAILABLE' && record.candidates.length === 0);
    return record;
  });
  const retained = plan.native !== 0 && plan.fault === 'fresh';
  requireFact(observed.commandOutput === (retained ? SIGNAL : ''));
  if (retained) {
    const expected = encodeDbStartupPair(binding, records[0], records[1], validatedStartupFacts);
    requireFact(Buffer.isBuffer(observed.artifact) && expected.equals(observed.artifact));
  } else {
    requireFact(observed.artifact === null);
  }
  const commandCount = plan.native === 0 ? 1 : 2;
  requireFact(KEYS(observed.shimCounts, ['supabase', 'ss', 'docker'])
    && observed.shimCounts.supabase === 1 && observed.shimCounts.ss === commandCount
    && observed.shimCounts.docker === (plan.native === 0 ? 1 : 3));
  return { case: plan.id, expectedNative: plan.native, actualNative: observed.native,
    sourceRecords: records.length, artifactRetained: retained, outputPublished: retained,
    qualified: true };
}

export function validateMatrix(value, binding) {
  requireFact(KEYS(value, ['schema', 'kind', 'binding', 'embeddedSourceSha256', 'cases'])
    && value.schema === 1 && value.kind === 'LINUX_SYNTH_MATRIX'
    && JSON.stringify(value.binding) === JSON.stringify(binding)
    && value.embeddedSourceSha256 === EXACT_SOURCE_SHA256 && Array.isArray(value.cases)
    && value.cases.length === CASES.length);
  value.cases.forEach((row, i) => {
    const plan = CASES[i], retained = plan.native !== 0 && plan.fault === 'fresh';
    requireFact(KEYS(row, ['case', 'expectedNative', 'actualNative', 'sourceRecords',
      'artifactRetained', 'outputPublished', 'qualified']) && row.case === plan.id
      && row.expectedNative === plan.native && row.actualNative === plan.native
      && row.sourceRecords === (plan.native === 0 ? 1 : 2)
      && row.artifactRetained === retained && row.outputPublished === retained
      && row.qualified === true);
  });
  return value;
}

function regular(file, max) {
  const st = fs.lstatSync(file);
  requireFact(st.isFile() && !st.isSymbolicLink() && st.uid === process.getuid()
    && st.nlink === 1 && st.size <= max && fs.realpathSync(file) === file);
  return st;
}

function ownedDirectory(dir) {
  const st = fs.lstatSync(dir);
  requireFact(st.isDirectory() && !st.isSymbolicLink() && st.uid === process.getuid()
    && fs.realpathSync(dir) === dir);
}

function readClosed(file, max) {
  regular(file, max);
  const bytes = fs.readFileSync(file);
  requireFact(bytes.length <= max);
  const value = JSON.parse(bytes.toString('utf8'));
  requireFact(JSON.stringify(value) + '\n' === bytes.toString('utf8'));
  return value;
}

function writeExclusive(file, value) {
  const bytes = Buffer.from(JSON.stringify(value) + '\n');
  requireFact(bytes.length <= 16384);
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT
      | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    for (let offset = 0; offset < bytes.length;) {
      const count = fs.writeSync(fd, bytes, offset, bytes.length - offset);
      requireFact(Number.isSafeInteger(count) && count > 0);
      offset += count;
    }
    fs.fsyncSync(fd);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
  const parent = fs.openSync(path.dirname(file), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
  try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
}

export function shimSource(execPath) {
  requireFact(/^\/[A-Za-z0-9_./-]+$/.test(execPath));
  return `#!${execPath}\n` + [
    "'use strict';",
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    "const name = path.basename(process.argv[1]), args = process.argv.slice(2);",
    "const inspect = ['container','inspect','--format','{\"Created\":{{json .Created}},\"Status\":{{json .State.Status}},\"PortBindings\":{{json .HostConfig.PortBindings}}}','supabase_db_kopplas'];",
    "const inspecting = name === 'docker' && JSON.stringify(args) === JSON.stringify(inspect);",
    "const allowed = name === 'supabase' ? ['start'] : name === 'ss' ? ['-H','-ltn','( sport = :54322 )'] : name === 'docker' ? (inspecting ? inspect : ['container','ls','--all','--filter','publish=54322','--format','{{.ID}}']) : null;",
    "if (!allowed || JSON.stringify(args) !== JSON.stringify(allowed) || !/^(0|1|7|127)$/.test(process.env.SYNTH_NATIVE_EXIT || '')) process.exit(125);",
    "const root = process.env.SYNTH_MARKER_ROOT;",
    "if (!root || !path.isAbsolute(root) || fs.realpathSync(root) !== root) process.exit(125);",
    "fs.appendFileSync(path.join(root, name), '1\\n', {encoding:'utf8', mode:0o600});",
    "process.exit(name === 'supabase' ? Number(process.env.SYNTH_NATIVE_EXIT) : inspecting ? 1 : 0);",
  ].join('\n') + '\n';
}

async function boundedChild(env) {
  return await new Promise(resolve => {
    let child, timer, hard, bytes = 0, stdout = [], stderrBytes = 0, timedOut = false;
    let outputOverflow = false, settled = false;
    const killOwned = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    const finish = (native, signal) => {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(hard);
      const text = Buffer.concat(stdout).toString('utf8'); stdout = [];
      try { child?.stdout.destroy(); } catch {}
      try { child?.stderr.destroy(); } catch {}
      try { child?.unref(); } catch {}
      resolve({ native, signal, stdout: text, stderrBytes, timedOut, outputOverflow });
    };
    try {
      child = spawn(process.execPath, ['--input-type=module', '--eval', EXACT_SOURCE],
        { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      timer = setTimeout(() => { timedOut = true; stdout = []; killOwned(); }, 15000);
      hard = setTimeout(() => {
        timedOut = true; stdout = []; killOwned(); finish(null, null);
      }, 17000);
      const data = (chunk, error) => {
        bytes += chunk.length;
        if (error) stderrBytes += chunk.length;
        if (bytes > 32768) { outputOverflow = true; stdout = []; killOwned(); }
        else if (!error && !timedOut && !outputOverflow) stdout.push(chunk);
      };
      child.stdout.on('data', chunk => data(chunk, false));
      child.stderr.on('data', chunk => data(chunk, true));
      child.stdout.on('error', () => { outputOverflow = true; killOwned(); });
      child.stderr.on('error', () => { outputOverflow = true; killOwned(); });
      child.on('error', () => finish(null, null));
      child.on('close', (native, signal) => finish(native, signal));
    } catch { finish(null, null); }
  });
}

async function executeCase(root, plan, binding, realOutput = null) {
  const caseRoot = path.join(root, plan.id);
  fs.mkdirSync(caseRoot, { mode: 0o700 });
  const bin = path.join(caseRoot, 'bin'), marks = path.join(caseRoot, 'marks');
  const temp = path.join(caseRoot, 'temp');
  for (const dir of [bin, marks, temp]) fs.mkdirSync(dir, { mode: 0o700 });
  const shim = shimSource(process.execPath);
  for (const name of ['supabase', 'ss', 'docker']) {
    fs.writeFileSync(path.join(bin, name), shim, { flag: 'wx', mode: 0o700 });
  }
  const storedDir = path.join(temp, `e15-db-startup-facts-${binding.run}-${binding.attempt}`);
  const artifact = path.join(storedDir, 'startup-facts.json');
  let staleBytes = null;
  if (plan.fault === 'stale-directory') fs.mkdirSync(storedDir, { mode: 0o700 });
  if (plan.fault === 'stale-regular') fs.writeFileSync(storedDir, 'SYNTH_STALE', { flag: 'wx' });
  if (plan.fault === 'stale-symlink') fs.symlinkSync(marks, storedDir, 'dir');
  if (plan.fault === 'stale-partial') {
    fs.mkdirSync(storedDir, { mode: 0o700 });
    staleBytes = Buffer.from('{"schemaVersion":');
    fs.writeFileSync(artifact, staleBytes, { flag: 'wx', mode: 0o600 });
  }
  let output = realOutput;
  if (output === null) {
    const folder = path.join(caseRoot, '_runner_file_commands');
    fs.mkdirSync(folder, { mode: 0o700 });
    output = path.join(folder, 'set_output_11111111-1111-4111-8111-111111111111');
    fs.writeFileSync(output, '', { flag: 'wx', mode: 0o600 });
  } else { requireFact(regular(output, 0).size === 0); }
  const env = { PATH: bin, NODE_DISABLE_COMPILE_CACHE: '1', DB_STARTUP_FACTS_SOURCE: binding.source,
    GITHUB_RUN_ID: binding.run, GITHUB_RUN_ATTEMPT: binding.attempt, GITHUB_JOB: 'db',
    RUNNER_TEMP: temp, GITHUB_OUTPUT: output, SYNTH_NATIVE_EXIT: String(plan.native),
    SYNTH_MARKER_ROOT: marks };
  const observed = await boundedChild(env);
  observed.commandOutput = fs.readFileSync(output, 'utf8');
  requireFact(Buffer.byteLength(observed.commandOutput) <= 26);
  observed.shimCounts = {};
  for (const name of ['supabase', 'ss', 'docker']) {
    const file = path.join(marks, name); regular(file, 8);
    const text = fs.readFileSync(file, 'utf8'); requireFact(/^(?:1\n){1,3}$/.test(text));
    observed.shimCounts[name] = text.length / 2;
  }
  observed.artifact = null;
  if (plan.native !== 0 && plan.fault === 'fresh') {
    regular(artifact, 16384); observed.artifact = fs.readFileSync(artifact);
  } else if (plan.fault === 'stale-partial') {
    requireFact(fs.readFileSync(artifact).equals(staleBytes));
  } else if (plan.fault === 'stale-symlink') {
    requireFact(fs.lstatSync(storedDir).isSymbolicLink() && fs.readdirSync(marks).length === 3);
  } else { requireFact(!fs.existsSync(artifact)); }
  const row = assessCase(plan, binding, observed);
  writeExclusive(path.join(caseRoot, 'case-result.json'), row);
  return row;
}

function context() {
  const env = process.env, cwd = fs.realpathSync(process.cwd());
  const own = fileURLToPath(import.meta.url), expected = path.join(cwd, HELPER);
  regular(own, 100000);
  const eventStat = fs.lstatSync(env.GITHUB_EVENT_PATH);
  requireFact(eventStat.isFile() && !eventStat.isSymbolicLink() && eventStat.size <= 2_000_000);
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const binding = admittedContext(env, event, { platform: process.platform,
    node: process.versions.node, helperSha256: sha(fs.readFileSync(own)),
    sourceSha256: sha(EXACT_SOURCE), exactOwner: own === expected && fs.realpathSync(own) === expected
      && fs.realpathSync(env.GITHUB_WORKSPACE) === cwd });
  const temp = env.RUNNER_TEMP;
  requireFact(typeof temp === 'string' && path.isAbsolute(temp) && path.resolve(temp) === temp
    && temp !== '/' && !temp.includes('\0'));
  ownedDirectory(temp);
  return { env, binding, root: path.join(temp, `e15-db-carrier-qualification-${binding.run}-${binding.attempt}`) };
}

export async function main(mode) {
  requireFact(MODES.includes(mode));
  const { env, binding, root } = context();
  if (mode === '--matrix') {
    fs.mkdirSync(root, { mode: 0o700 });
    writeExclusive(path.join(root, 'matrix-intent.json'), { schema: 1, binding,
      helperSha256: env.QUALIFICATION_HELPER_SHA256, embeddedSourceSha256: EXACT_SOURCE_SHA256 });
    const cases = [];
    for (const plan of CASES) cases.push(await executeCase(root, plan, binding));
    const value = validateMatrix({ schema: 1, kind: 'LINUX_SYNTH_MATRIX', binding,
      embeddedSourceSha256: EXACT_SOURCE_SHA256, cases }, binding);
    writeExclusive(path.join(root, 'matrix.json'), value);
    return 0;
  }
  ownedDirectory(root);
  const intent = readClosed(path.join(root, 'matrix-intent.json'), 2048);
  requireFact(KEYS(intent, ['schema', 'binding', 'helperSha256', 'embeddedSourceSha256'])
    && intent.schema === 1 && JSON.stringify(intent.binding) === JSON.stringify(binding)
    && intent.helperSha256 === env.QUALIFICATION_HELPER_SHA256
    && intent.embeddedSourceSha256 === EXACT_SOURCE_SHA256);
  const matrix = validateMatrix(readClosed(path.join(root, 'matrix.json'), 16384), binding);
  if (mode === '--runner-failure') {
    writeExclusive(path.join(root, 'runner-failure-intent.json'), { schema: 1, binding });
    // This deliberate native7 remains a failed step/job, without continue-on-error.
    // Its output publication uses the actual runner-created command file.
    const plan = { native: 7, fault: 'fresh', id: 'exit-7-fresh-runner' };
    const actualPlan = { ...plan, id: 'exit-7-fresh' };
    const sub = path.join(root, 'runner'); fs.mkdirSync(sub, { mode: 0o700 });
    const row = await executeCase(sub, actualPlan, binding, env.GITHUB_OUTPUT);
    writeExclusive(path.join(root, 'runner-failure.json'), { schema: 1, binding, row });
    return row.actualNative;
  }
  const actual = readClosed(path.join(root, 'runner-failure.json'), 2048);
  requireFact(KEYS(actual, ['schema', 'binding', 'row']) && actual.schema === 1
    && JSON.stringify(actual.binding) === JSON.stringify(binding)
    && JSON.stringify(actual.row) === JSON.stringify(matrix.cases.find(row => row.case === 'exit-7-fresh'))
    && env.SYNTH_RUNNER_STEP_OUTCOME === 'failure'
    && env.SYNTH_RUNNER_PUBLISHED === 'true');
  const report = { schema: 1, kind: 'SYNTHETIC_LINUX_STARTUP_CARRIER_ONLY', binding,
    helperSha256: env.QUALIFICATION_HELPER_SHA256, embeddedSourceSha256: EXACT_SOURCE_SHA256,
    matrix, runnerFailure: actual.row, runnerOutputConsumedNextStep: true,
    nativeFilesystemAndProcesses: true, actualDockerDBBrowserOperations: 0,
    physicalDescendantAbsence: 'NOT_VERIFIED', hardDiskLatencyBound: 'NOT_PROVEN',
    acceptance: 0 };
  writeExclusive(path.join(root, 'qualification.json'), report);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    requireFact(process.argv.length === 3);
    process.exitCode = await main(process.argv[2]);
  } catch {
    // No raw exception/message/path/stack, even for duplicate intent or missing context.
    process.stderr.write('SYNTHETIC_QUALIFICATION_REFUSED\n');
    process.exitCode = 1;
  }
}
