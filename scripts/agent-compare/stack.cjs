/* eslint-disable @typescript-eslint/no-require-imports -- trusted hosted orchestration only. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const net = require('node:net');
const crypto = require('node:crypto');
const policy = require('./stack-policy.cjs');
const evidence = require('./stack-cli-evidence.cjs');
const relayEvidence = require('./stack-relay-evidence.cjs');
const need = x => {
  if (!x)
    throw Error('FIXED_STACK_REFUSAL');
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex');
const sourcePin = () => hash(Buffer.concat([fs.readFileSync(__filename), fs.readFileSync(path.join(__dirname, 'stack-policy.cjs')), fs.readFileSync(path.join(__dirname, 'stack-cli-evidence.cjs')), fs.readFileSync(path.join(__dirname, 'stack-relay-evidence.cjs'))]));
const containerFormat = '{"Id":{{json .Id}},"Name":{{json .Name}},"Created":{{json .Created}},"ConfigImage":{{json .Config.Image}},"Image":{{json .Image}},"Labels":{{json .Config.Labels}},"Networks":{{json .NetworkSettings.Networks}},"Ports":{{json .NetworkSettings.Ports}},"Mounts":{{json .Mounts}},"Running":{{json .State.Running}},"Privileged":{{json .HostConfig.Privileged}},"PidMode":{{json .HostConfig.PidMode}},"IpcMode":{{json .HostConfig.IpcMode}}}';
function hosted(env = process.env) {
  need(process.platform === 'linux' && env.CI === 'true' && env.GITHUB_ACTIONS === 'true' && env.RUNNER_ENVIRONMENT === 'github-hosted' && /^\d+$/.test(env.GITHUB_RUN_ID || '') && env.GITHUB_RUN_ATTEMPT === '1');
  need(!env.DOCKER_HOST || env.DOCKER_HOST === 'unix:///var/run/docker.sock');
  need(!env.DOCKER_CONTEXT || env.DOCKER_CONTEXT === 'default');
  need(!env.SUPABASE_SERVICES_HOSTNAME || env.SUPABASE_SERVICES_HOSTNAME === '127.0.0.1');
  need(env.RUNNER_TEMP && path.isAbsolute(env.RUNNER_TEMP));
  return env.GITHUB_RUN_ID;
}
function privateRoot(root) {
  const s = fs.lstatSync(root);
  need(s.isDirectory() && !s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o077) === 0);
}
function read(root, name) {
  privateRoot(root);
  const file = path.join(root, name), s = fs.lstatSync(file);
  need(s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && s.uid === process.getuid() && s.size > 0 && s.size < 32768 && (s.mode & 0o077) === 0);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function writeOnce(root, name, value) {
  fs.writeFileSync(path.join(root, name), JSON.stringify(value) + '\n', { flag: 'wx', mode: 0o600 });
}
function clean(root) {
  return {
    PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', HOME: path.join(root, 'home'), DOCKER_HOST: 'unix:///var/run/docker.sock', SUPABASE_NO_UPDATE_NOTIFIER: '1', SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', SUPABASE_SERVICES_HOSTNAME: '127.0.0.1', SUPABASE_INTERNAL_IMAGE_REGISTRY: 'public.ecr.aws'
  };
}
function regularTool(file, temp) {
  need(path.isAbsolute(file) && fs.realpathSync(file) === file);
  let cursor = file;
  while (cursor !== temp) {
    need(cursor.startsWith(temp + path.sep));
    const s = fs.lstatSync(cursor);
    need(!s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o022) === 0);
    if (cursor === file)
      need(s.isFile() && s.nlink === 1 && (s.mode & 0o111) !== 0 && s.size > 0 && s.size < 200000000);
    else
      need(s.isDirectory());
    cursor = path.dirname(cursor);
  }
  const root = fs.lstatSync(temp);
  need(root.isDirectory() && !root.isSymbolicLink() && root.uid === process.getuid() && (root.mode & 0o022) === 0);
  return hash(fs.readFileSync(file));
}
function verifyTools(value, temp) {
  policy.tools(value, temp);
  need(regularTool(value.cli, temp) === value.cliHash && regularTool(value.sidecar, temp) === value.sidecarHash);
  return value;
}
function findTools(temp) {
  const matches = (process.env.PATH || '').split(path.delimiter).filter(x => path.isAbsolute(x)).map(x => path.join(x, 'supabase')).filter(x => fs.existsSync(x));
  need(matches.length > 0);
  const cli = matches[0], sidecar = path.join(path.dirname(cli), 'supabase-go');
  return verifyTools({
    cli, sidecar, cliHash: policy.CLI_HASH, sidecarHash: policy.SIDECAR_HASH
  }, temp);
}
function command(owner, program, args, timeout = 5000) {
  return new Promise((resolve, reject) => {
    cp.execFile(program, args, {
      cwd: owner.cwd, env: clean(owner.root), timeout, maxBuffer: 1048576, encoding: 'utf8', shell: false
    }, (error, stdout) => {
      if (error) {
        const e = Error('FIXED_COMMAND_FAILED');
        e.category = error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'FAILED' : error.killed ? 'DEADLINE' : 'FAILED';
        e.fixedDiagnostic = error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'COMMAND_OUTPUT_CAP' : error.killed ? 'COMMAND_DEADLINE' : Number.isInteger(error.code) ? 'COMMAND_NONZERO' : 'UNOBSERVED';
        reject(e);
      }
      else
        resolve(stdout.trim());
    });
  });
}
function groupExists(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  }
  catch (error) {
    if (error.code === 'ESRCH')
      return false;
    throw Error('FIXED_GROUP_UNKNOWN');
  }
}
async function closeGroup(pid, exists = groupExists, signal = (id, value) => process.kill(-id, value), wait = pause) {
  if (!exists(pid))
    return true;
  for (const value of ['SIGTERM', 'SIGKILL']) {
    try {
      signal(pid, value);
    }
    catch (error) {
      if (error.code === 'ESRCH')
        return true;
      throw Error('FIXED_GROUP_UNKNOWN');
    }
    for (let n = 0; n < 20; n++) {
      if (!exists(pid))
        return true;
      await wait(50);
    }
  }
  return !exists(pid);
}
function cli(owner, args, timeout, operation) {
  const observed = evidence.begin(operation);
  const emit = reason => {
    const line = observed.finish(reason);
    if (line !== null) console.log(line);
  };
  try {
    verifyTools(owner.tools, owner.temp);
  }
  catch (error) {
    emit('TOOL_PIN_REFUSED');
    throw error;
  }
  return new Promise((resolve, reject) => {
    let failed = false, closed = false, termination, timerFired = false, childError = false;
    let child;
    try {
      child = cp.spawn(owner.tools.cli, args, {
        cwd: owner.cwd, env: clean(owner.root), detached: true, stdio: ['ignore', 'pipe', 'pipe'], shell: false
      });
    }
    catch (error) {
      observed.error(error?.code);
      emit('SPAWN_THROW');
      reject(error);
      return;
    }
    child.once('spawn', () => observed.spawned());
    const terminate = async () => {
      try {
        const result = await closeGroup(child.pid);
        observed.group(result);
        return result;
      }
      catch (error) {
        observed.group(null);
        throw error;
      }
    };
    const refuse = () => {
      failed = true;
      timerFired = true;
      observed.timer();
      if (!termination && Number.isSafeInteger(child.pid) && child.pid > 1)
        termination = terminate().catch(() => false);
    };
    const timer = setTimeout(refuse, timeout);
    // Cold image pulls can be verbose. Drain without accumulating or publishing raw output.
    for (const [name, stream] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
      stream.on('data', () => observed.data(name));
      stream.once('close', () => observed.pipeClosed(name));
    }
    child.once('error', error => {
      failed = true;
      childError = true;
      observed.error(error?.code);
      clearTimeout(timer);
      if (!child.pid) {
        emit('SPAWN_ERROR');
        reject(Error('FIXED_CLI_SPAWN_REFUSED'));
      }
    });
    child.once('close', async (code, signal) => {
      if (closed)
        return;
      closed = true;
      observed.closed(code, signal);
      clearTimeout(timer);
      let reason = 'GROUP_UNKNOWN';
      try {
        const groupClosed = Number.isSafeInteger(child.pid) && child.pid > 1 && (termination ? await termination : await terminate());
        reason = 'GROUP_NOT_CLOSED';
        need(groupClosed);
        if (failed || code !== 0) {
          reason = timerFired ? 'DEADLINE' : childError ? 'CHILD_ERROR' : code === null ? 'NO_EXIT_CODE' : 'NONZERO_EXIT';
          const error = Error('FIXED_CLI_FAILED');
          error.category = failed ? 'DEADLINE' : 'FAILED';
          throw error;
        }
        emit('PASSED');
        resolve('');
      }
      catch (error) {
        emit(reason);
        reject(error);
      }
    });
  });
}
const docker = (owner, args, timeout) => command(owner, 'docker', args, timeout);
async function inspected(owner, name, observation) {
  try {
    return JSON.parse(await docker(owner, ['inspect', '--format', containerFormat, name]));
  } catch (error) {
    observation?.failure('CONTAINER_METADATA', error);
    throw error;
  } finally { observation?.settled(); }
}
async function network(owner, observation) {
  try {
    const rows = JSON.parse(await docker(owner, ['network', 'inspect', owner.network]));
    need(Array.isArray(rows) && rows.length === 1);
    policy.network(rows[0], owner);
    return rows[0];
  } catch (error) {
    observation?.failure('NETWORK_METADATA', error);
    throw error;
  } finally { observation?.settled(); }
}
async function image(owner, role, observation) {
  try {
    return JSON.parse(await docker(owner, ['image', 'inspect', '--format', '{"Id":{{json .Id}},"RepoDigests":{{json .RepoDigests}}}', policy.ROUTES[role].image]));
  } catch (error) {
    observation?.failure('IMAGE_METADATA', error);
    throw error;
  } finally { observation?.settled(); }
}
async function endpoint(owner, role, observation) {
  const [value, img, nw] = await Promise.all([inspected(owner, policy.ROUTES[role].name.slice(1), observation), image(owner, role, observation), network(owner, observation)]);
  try { return policy.target(value, img, nw, owner, role); }
  catch (error) {
    observation?.failure('TARGET_VALIDATION', error);
    throw error;
  }
}
async function allMembers(owner, stopping = false) {
  const ids = (await docker(owner, ['ps', '-aq', '--filter', 'name=supabase_'])).split(/\s+/).filter(Boolean);
  need((stopping || ids.length > 0) && ids.length < 40 && ids.every(x => /^[0-9a-f]{12,64}$/.test(x)));
  const nw = await network(owner), seen = new Set();
  for (const id of ids) {
    const v = await inspected(owner, id);
    need(v.Labels?.['com.supabase.cli.project'] === 'kopplas' && v.Labels?.['com.supabase.cli.workdir'] === owner.cwd && Date.parse(v.Created) >= owner.started - 1000);
    seen.add(v.Id);
    if (!stopping) {
      need(Object.keys(v.Networks || {}).length === 1 && v.Networks[owner.name]?.NetworkID === owner.network && v.Privileged === false && v.PidMode !== 'host' && v.IpcMode !== 'host');
      policy.publishing(v.Ports);
      need(Array.isArray(v.Mounts) && v.Mounts.every(m => !String(m.Source).includes('docker.sock') && !String(m.Destination).includes('docker.sock')));
      need(nw.Containers?.[v.Id]);
    }
  }
  if (!stopping)
    policy.members(await network(owner), seen);
  return ids.length;
}
function birth(pid) {
  try {
    const raw = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
    const rest = raw.slice(raw.lastIndexOf(')') + 2).trim().split(/\s+/);
    need(/^\d+$/.test(rest[19]));
    return rest[19];
  }
  catch (error) {
    if (error.code === 'ENOENT')
      return null;
    throw Error('FIXED_PROCESS_IDENTITY_UNKNOWN');
  }
}
async function serve(owner) {
  privateRoot(owner.root);
  need(owner.source === sourcePin() && /^[a-f0-9]{64}$/.test(owner.network) && /^[a-f0-9]{32}$/.test(owner.token));
  const servers = [], sockets = new Set(), pins = {};
  const progress = relayEvidence.emitter(value => {
    if (process.connected) process.send?.(value, () => {});
  });
  let control;
  let stopping = false;
  let persistent = false;
  let stopPromise;
  const end = Date.now() + 35 * 60 * 1000, monoEnd = performance.now() + 35 * 60 * 1000;
  const stop = category => {
    if (stopPromise)
      return stopPromise;
    stopping = true;
    stopPromise = (async () => {
      await Promise.all([...sockets].map(socket => new Promise(resolve => {
        if (socket.closed) {
          sockets.delete(socket);
          resolve();
        }
        else {
          socket.once('close', resolve);
          socket.destroy();
        }
      })));
      await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
      if (control)
        await new Promise(resolve => control.close(resolve));
      writeOnce(owner.root, 'relay-closed.json', {
        kind: 'OWNED_RELAY_CLOSED', source: owner.source, token: owner.token, servers: 0, sockets: sockets.size, category
      });
      process.exitCode = sockets.size === 0 ? 0 : 1;
    })();
    return stopPromise;
  };
  process.on('disconnect', () => {
    if (!persistent)
      void stop('FAILED');
  });
  process.on('message', message => {
    if (message?.token !== owner.token)
      return;
    if (message.kind === 'PERSIST')
      persistent = true;
    if (message.kind === 'STOP')
      void stop('PASSED');
  });
  const track = socket => {
    sockets.add(socket);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => sockets.delete(socket));
  };
  for (const [role, route] of Object.entries(policy.ROUTES)) {
    const server = net.createServer(async (incoming) => {
      track(incoming);
      incoming.pause();
      incoming.setTimeout(15000, () => incoming.destroy());
      if (stopping || sockets.size > 64 || incoming.localAddress !== '127.0.0.1' || incoming.remoteAddress !== '127.0.0.1') {
        incoming.destroy();
        return;
      }
      const firstDbOutcome = role === 'db' ? progress.beginDb() : progress.beginGateway();
      let lookupLimit = null, fatalPreconnect = null;
      progress.seen(role, 'CONNECTION_SEEN');
      try {
        let target;
        const limit = Math.min(Date.now() + 10000, end);
        lookupLimit = limit;
        while (!stopping && !incoming.destroyed && Date.now() < limit) {
          try {
            target = await endpoint(owner, role, firstDbOutcome.endpointRound?.());
            break;
          }
          catch (error) {
            if (['FIXED_STACK_IDENTITY_REFUSED', 'FIXED_UNEXPECTED_PUBLISHING'].includes(error.message)) {
            fatalPreconnect = error.message === 'FIXED_UNEXPECTED_PUBLISHING' ? 'UNEXPECTED_PUBLISHING' : 'IDENTITY_REFUSED';
              void stop(error.message === 'FIXED_UNEXPECTED_PUBLISHING' ? 'UNEXPECTED_PUBLISHING' : 'IDENTITY_REFUSED');
              throw error;
            }
            await pause(100);
          }
        }
        need(target && !stopping && !incoming.destroyed && Date.now() < end && performance.now() < monoEnd);
        if (pins[role] && !policy.sameTarget(pins[role], target)) {
          void stop('IDENTITY_REFUSED');
          throw Error('FIXED_TARGET_DRIFT');
        }
        else if (!pins[role])
          pins[role] = target;
        progress.seen(role, 'TARGET_VALIDATED');
        firstDbOutcome('TARGET_VALIDATED');
        const outgoing = net.createConnection({ host: target.address, port: target.port, family: 4 });
        track(outgoing);
        outgoing.setTimeout(15000, () => outgoing.destroy());
        outgoing.once('connect', () => {
          progress.seen(role, 'SOCKET_CONNECTED');
          incoming.setTimeout(0);
          outgoing.setTimeout(0);
          incoming.pipe(outgoing);
          outgoing.pipe(incoming);
          incoming.resume();
        });
        outgoing.on('close', () => incoming.destroy());
        incoming.on('close', () => outgoing.destroy());
      }
      catch {
        firstDbOutcome(fatalPreconnect ?? (stopping ? 'STOPPING' :
          incoming.destroyed ? 'CLIENT_CLOSED' :
          (Date.now() >= end || performance.now() >= monoEnd) ? 'OWNER_WINDOW_ENDED' :
          (lookupLimit !== null && Date.now() >= lookupLimit) ? 'LOOKUP_WINDOW_ENDED' : 'UNCLASSIFIED'));
        incoming.destroy();
      }
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ host: '127.0.0.1', port: route.port, exclusive: true }, resolve);
    });
    need(policy.loopback(server.address().address, server.address().port, role));
    servers.push(server);
  }
  const controlPath = path.join(owner.root, 'stop.sock');
  need(!fs.existsSync(controlPath));
  control = net.createServer(socket => {
    let raw = '';
    socket.setTimeout(1500, () => socket.destroy());
    socket.on('data', chunk => {
      raw += chunk.toString('ascii');
      if (raw.length > 256) {
        socket.destroy();
        return;
      }
      if (raw === 'STOP ' + owner.token + '\n') {
        socket.end('STOPPING\n');
        void stop('PASSED');
      }
    });
    socket.on('error', () => socket.destroy());
  });
  await new Promise((resolve, reject) => {
    control.once('error', reject);
    control.listen(controlPath, resolve);
  });
  fs.chmodSync(controlPath, 0o600);
  writeOnce(owner.root, 'relay-ready.json', {
    kind: 'LOOPBACK_RELAY_LISTENERS_BOUND', source: owner.source, token: owner.token, db: 54322, api: 54321, loopback: true, pid: process.pid, birth: birth(process.pid)
  });
  const timer = setInterval(() => {
    if (Date.now() >= end || performance.now() >= monoEnd) {
      clearInterval(timer);
      void stop('DEADLINE');
    }
  }, 1000);
  timer.unref();
  process.send?.({ kind: 'LISTENERS_BOUND', token: owner.token });
}
async function stopRelay(owner) {
  const done = path.join(owner.root, 'relay-closed.json');
  if (!fs.existsSync(done)) {
    const socketPath = path.join(owner.root, 'stop.sock'), s = fs.lstatSync(socketPath);
    need(s.isSocket() && !s.isSymbolicLink() && s.uid === process.getuid() && (s.mode & 0o077) === 0);
    await new Promise((resolve, reject) => {
      const socket = net.createConnection(socketPath);
      socket.setTimeout(3000, () => {
        socket.destroy();
        reject(Error('FIXED_STOP_TIMEOUT'));
      });
      socket.on('error', reject);
      socket.once('connect', () => socket.end('STOP ' + owner.token + '\n'));
      socket.on('data', () => {
      });
      socket.once('close', resolve);
    });
  }
  const limit = Date.now() + 10000;
  while (!fs.existsSync(done) && Date.now() < limit)
    await pause(50);
  policy.closed(read(owner.root, 'relay-closed.json'), owner);
  if (fs.existsSync(path.join(owner.root, 'relay-ready.json'))) {
    const ready = read(owner.root, 'relay-ready.json');
    need(Number.isSafeInteger(ready.pid) && ready.pid > 1 && typeof ready.birth === 'string');
    const until = Date.now() + 10000;
    while (birth(ready.pid) === ready.birth && Date.now() < until)
      await pause(50);
    need(birth(ready.pid) !== ready.birth);
  }
}
async function main(mode) {
  const run = hosted(), root = path.join(process.env.RUNNER_TEMP, 'agent-compare-stack-' + run);
  let stage = 'CONTEXT';
  let owner;
  let child;
  const progress = relayEvidence.collector();
  const relaySnapshot = () => {
    const line = progress.finish();
    if (line !== null) console.log(line);
  };
  const mark = (next, category = 'STARTED') => {
    stage = next;
    console.log(policy.signal(stage, category));
  };
  try {
    if (mode === 'stop') {
      owner = read(root, fs.existsSync(path.join(root, 'owner.json')) ? 'owner.json' : 'intent.json');
      need(owner.run === run && owner.root === root && owner.cwd === fs.realpathSync(process.cwd()) && owner.source === sourcePin() && owner.temp === process.env.RUNNER_TEMP);
      let cleanOK = true;
      if (fs.existsSync(path.join(root, 'relay-intent.json'))) {
        mark('RELAY_STOP');
        try {
          await stopRelay(owner);
          mark('RELAY_STOP', 'PASSED');
        }
        catch {
          cleanOK = false;
          mark('RELAY_STOP', 'RELAY_NOT_CLOSED');
        }
      }
      if (!owner.network) {
        const list = await docker(owner, ['network', 'ls', '--format', '{{.Name}}']);
        if (list.split('\n').includes(owner.name)) {
          const values = JSON.parse(await docker(owner, ['network', 'inspect', owner.name]));
          need(values.length === 1);
          owner.network = values[0].Id;
          policy.network(values[0], owner);
        }
      }
      if (owner.network) {
        mark('STACK_STOP');
        try {
          if (fs.existsSync(path.join(root, 'cli-intent.json'))) {
            await allMembers(owner, true);
            await cli(owner, ['stop', '--no-backup', '--network-id', owner.network], 90000, 'STOP');
          }
          const nw = await network(owner);
          need(Object.keys(nw.Containers || {}).length === 0);
          await docker(owner, ['network', 'rm', owner.network]);
        }
        catch {
          cleanOK = false;
          mark('STACK_STOP', 'STACK_NOT_CLOSED');
        }
      }
      mark('CLEANUP');
      need((await docker(owner, ['ps', '-aq', '--filter', 'name=supabase_'])) === '' && (await docker(owner, ['volume', 'ls', '-q', '--filter', 'name=supabase_'])) === '' && cleanOK);
      mark('CLEANUP', 'PASSED');
      return;
    }
    need(mode === 'start' && !fs.existsSync(root) && !fs.existsSync('supabase/.temp/project-ref'));
    fs.mkdirSync(root, { mode: 0o700 });
    fs.mkdirSync(path.join(root, 'home'), { mode: 0o700 });
    privateRoot(root);
    owner = {
      root, run, temp: process.env.RUNNER_TEMP, cwd: fs.realpathSync(process.cwd()), token: crypto.randomBytes(16).toString('hex'), name: 'agent-compare-' + run, source: sourcePin(), started: Date.now(), tools: findTools(process.env.RUNNER_TEMP)
    };
    writeOnce(root, 'intent.json', owner);
    need(process.env.GITHUB_OUTPUT && path.isAbsolute(process.env.GITHUB_OUTPUT));
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'owner=created\n');
    mark('ENGINE');
    need(JSON.parse(await docker(owner, ['context', 'inspect', 'default', '--format', '{{json .Endpoints.docker.Host}}'])) === 'unix:///var/run/docker.sock');
    await docker(owner, ['info'], 10000);
    mark('EMPTY_SCOPE');
    need((await docker(owner, ['ps', '-aq', '--filter', 'name=supabase_'])) === '' && (await docker(owner, ['volume', 'ls', '-q', '--filter', 'name=supabase_'])) === '');
    mark('NETWORK');
    const networks = await docker(owner, ['network', 'ls', '--format', '{{.Name}}']);
    need(!networks.split('\n').includes(owner.name));
    owner.network = await docker(owner, ['network', 'create', '--internal', '--opt', 'com.docker.network.bridge.host_binding_ipv4=127.0.0.1', '--label', 'kopplas.agent-compare.owner=' + run, '--label', 'kopplas.agent-compare.token=' + owner.token, owner.name]);
    need(/^[a-f0-9]{64}$/.test(owner.network));
    await network(owner);
    writeOnce(root, 'owner.json', owner);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'network=' + owner.network + '\n');
    mark('RELAY');
    writeOnce(root, 'relay-intent.json', { source: owner.source, token: owner.token });
    child = cp.fork(__filename, ['relay'], { cwd: owner.cwd, env: clean(root), stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    child.on('message', value => {
      if (value?.kind === relayEvidence.GATEWAY_KIND) progress.observe(value);
      else if (value?.kind === relayEvidence.ENDPOINT_KIND) progress.observe(value);
      else if (value?.kind === relayEvidence.KIND || value?.kind === relayEvidence.DB_KIND) progress.observe(value);
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('FIXED_RELAY_START_TIMEOUT')), 10000);
      child.once('error', () => {
        clearTimeout(timer);
        reject(Error('FIXED_RELAY_EXIT'));
      });
      child.once('exit', () => {
        clearTimeout(timer);
        reject(Error('FIXED_RELAY_EXIT'));
      });
      child.on('message', value => {
        if (value?.kind === 'LISTENERS_BOUND' && value.token === owner.token) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.send({ kind: 'OWNER', owner });
    });
    const ready = read(root, 'relay-ready.json');
    need(ready.token === owner.token && ready.source === owner.source && ready.loopback === true && ready.db === 54322 && ready.api === 54321);
    mark('RELAY', 'PASSED');
    mark('CLI_START');
    writeOnce(root, 'cli-intent.json', { source: owner.source, token: owner.token });
    await cli(owner, ['start', '--network-id', owner.network, '--exclude', 'logflare,vector'], 600000, 'START');
    relaySnapshot();
    mark('CLI_START', 'PASSED');
    mark('NETWORK_PREFLIGHT');
    await allMembers(owner);
    await endpoint(owner, 'db');
    await endpoint(owner, 'api');
    mark('NETWORK_PREFLIGHT', 'PASSED');
    mark('LOCAL_LEDGER');
    await command(owner, process.execPath, ['scripts/verify/check-local-supabase-reset.mjs'], 90000);
    mark('LOCAL_LEDGER', 'PASSED');
    child.send({ kind: 'PERSIST', token: owner.token });
    child.disconnect();
    child.unref();
  }
  catch (error) {
    if (stage === 'CLI_START') relaySnapshot();
    let category = error?.category === 'DEADLINE' ? 'DEADLINE' : 'FAILED';
    if (owner && fs.existsSync(path.join(root, 'relay-closed.json'))) {
      try {
        const closed = read(root, 'relay-closed.json');
        if (['IDENTITY_REFUSED', 'UNEXPECTED_PUBLISHING'].includes(closed.category))
          category = closed.category;
      }
      catch {
      }
    }
    console.log(policy.signal(stage, category));
    if (child?.connected) {
      child.send({ kind: 'STOP', token: owner.token });
      child.disconnect();
    }
    throw Error('FIXED_AGENT_COMPARE_STACK_REFUSED');
  }
}
module.exports = {
  hosted, sourcePin, command, containerFormat, verifyTools, findTools, closeGroup
};
if (require.main === module) {
  if (process.argv.length === 3 && process.argv[2] === 'relay' && process.send) {
    process.once('message', value => {
      if (value?.kind !== 'OWNER')
        process.exit(1);
      serve(value.owner).catch(() => {
        process.exitCode = 1;
        process.disconnect?.();
      });
    });
  }
  else
    main(process.argv.length === 3 ? process.argv[2] : 'invalid').catch(() => {
      process.exitCode = 1;
    });
}
