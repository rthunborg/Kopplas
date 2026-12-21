import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {reserveFixturePort,parseReservations,serializeReservations,commandFailureCategory,fixtureCommandOptions} from '../../scripts/ci/reserve-fixture-db-port.mjs';
import {projectFixturePortReservations} from './fixture-port-ci-contract.mjs';

const env={GITHUB_ACTIONS:'true',CI:'true',RUNNER_OS:'Linux',RUNNER_ENVIRONMENT:'github-hosted',
  GITHUB_REPOSITORY:'rthunborg/Kopplas',GITHUB_JOB:'db',GITHUB_RUN_ID:'123',
  GITHUB_RUN_ATTEMPT:'1',FIXTURE_PORT_SOURCE:'a'.repeat(40)};
const state=(original='22,100-102,54320-54321,60000')=>{
  let value=original, reads=0;
  const calls=[];
  const ports={
    read:async file=>{assert.equal(file,'/proc/sys/net/ipv4/ip_local_reserved_ports');reads++;return value;},
    command:async(file,args)=>{
      calls.push({file,args});
      if(file==='/usr/bin/sudo') value=args.at(-1).slice('net.ipv4.ip_local_reserved_ports='.length);
      return {code:0,stdout:'',stderr:''};
    }
  };
  return {ports,calls,get value(){return value;},get reads(){return reads;},set value(v){value=v;}};
};
const run=(s,e=env,platform='linux')=>reserveFixturePort(e,platform,s.ports);
const privileged=s=>s.calls.filter(c=>c.file==='/usr/bin/sudo');

test('preserves existing ranges and adds only the fixed DB and Mailpit ports',async()=>{
  for(const input of ['', '54322', '54324', '54322,54324', '0,1-7,22,40000-55000', '2,2-8,5-9,65535', '60000,22,100-102,54320-54321']) {
    const s=state(input),before=parseReservations(input),result=await run(s);
    const expected=new Set(before);expected.add(54322);expected.add(54324);
    assert.deepEqual(parseReservations(s.value),expected);
    assert.equal(result.existingReservationsPreserved,true);
    assert.equal(result.ownership,'UNVERIFIED');
    const changed=expected.size!==before.size;
    assert.equal(privileged(s).length,changed?1:0);
    if(changed) assert.deepEqual(privileged(s)[0],{file:'/usr/bin/sudo',args:
      ['-n','--','/usr/sbin/sysctl','-q','-w','net.ipv4.ip_local_reserved_ports='+serializeReservations(expected)]});
  }
});

test('already reserved port is verified without elevation',async()=>{
  const s=state('22,54320-54329');const r=await run(s);
  assert.equal(r.status,'ALREADY_RESERVED');assert.equal(privileged(s).length,0);
  assert.equal(s.calls.filter(c=>c.file==='/usr/bin/ss').length,4);
});

test('only jobs starting Mailpit reserve and observe its configured TCP port',async()=>{
  const config=(await readFile(new URL('../../supabase/config.toml',import.meta.url),'utf8')).replaceAll('\r\n','\n');
  const smtp=config.split('[local_smtp]\n')[1].split(/^\[/m)[0];
  assert.match(smtp,/^enabled = true$/m);
  assert.match(smtp,/^port = 54324$/m);
  for(const job of ['db','recovery-storage-loader','e2e','dashboard-e2e']) {
    const s=state(''),r=await run(s,{...env,GITHUB_JOB:job});
    const expected=job==='recovery-storage-loader'?[54322]:[54322,54324];
    assert.equal(r.status,'RESERVED');
    assert.equal(r.port,54322);
    assert.deepEqual(r.ports,expected);
    assert.equal(s.value,expected.join(','));
    const checks=expected.flatMap(port=>[
      {file:'/usr/bin/ss',args:['-H','-tan','( sport = :'+port+' )']},
      {file:'/usr/bin/docker',args:['container','ls','--all','--filter','publish='+port,'--format','{{.ID}}']},
    ]);
    assert.deepEqual(s.calls,[...checks,...privileged(s),...checks]);
    assert.equal(privileged(s).length,1);
  }
});

test('self-hosted, unsupported or unbound caller refuses before any OS adapter call',async()=>{
  for(const key of Object.keys(env)) {
    const s=state();const r=await run(s,{...env,[key]:key==='RUNNER_ENVIRONMENT'?'self-hosted':'invalid'});
    assert.equal(r.status,'REFUSED',key);assert.equal(r.reason,'RUNNER_REFUSED');
    assert.equal(s.reads,0);assert.deepEqual(s.calls,[]);
  }
  const s=state();assert.equal((await run(s,env,'win32')).reason,'RUNNER_REFUSED');
  assert.equal(s.reads,0);assert.deepEqual(s.calls,[]);
});

test('malformed, inverted, out-of-range, oversize or injected settings refuse without commands',async()=>{
  for(const input of ['1,,2','-1','1-0','65536','01','22;echo PRIVATE','1 2','1-2-3','1\n2','1,'.repeat(2049),null]) {
    const s=state(input),r=await run(s);assert.equal(r.status,'REFUSED');
    assert.equal(r.reason,'RESERVATIONS_INVALID');assert.deepEqual(s.calls,[]);
    assert.ok(!JSON.stringify(r).includes('PRIVATE'));
  }
});

test('TCP state including TIME_WAIT or existing Docker publication refuses without elevation',async()=>{
  for(const file of ['/usr/bin/ss','/usr/bin/docker']) {
    const s=state(),original=s.ports.command;
    s.ports.command=async(f,args)=>f===file?{code:0,stdout:'PRIVATE_OCCUPANT',stderr:''}:original(f,args);
    const r=await run(s);assert.equal(r.reason,'PORT_OCCUPIED');assert.equal(privileged(s).length,0);
    assert.ok(!JSON.stringify(r).includes('PRIVATE_OCCUPANT'));
  }
});

test('nonzero, unavailable, stderr or oversized observation fails closed without elevation',async()=>{
  for(const failure of [{code:1,stdout:'',stderr:''},{code:0,stdout:'',stderr:'PRIVATE'},
    {code:0,stdout:'x'.repeat(4097),stderr:''},null]) {
    const s=state();s.ports.command=async()=>failure;
    assert.equal((await run(s)).status,'REFUSED');assert.equal(privileged(s).length,0);
  }
  const s=state();s.ports.command=async()=>{throw Error('PRIVATE');};
  const result=await run(s);assert.equal(result.reason,'OPERATION_UNAVAILABLE');
  assert.ok(!JSON.stringify(result).includes('PRIVATE'));
});

test('command refusals expose only fixed command, phase and bounded failure category',async()=>{
  const cases=[
    [null,'RESULT_MISSING'],
    [{code:1,stdout:'PRIVATE',stderr:'PRIVATE'},'NONZERO_EXIT'],
    [{code:0,stdout:null,stderr:''},'OUTPUT_INVALID'],
    [{code:0,stdout:'',stderr:'PRIVATE'},'STDERR_PRESENT'],
    [{code:0,stdout:'PRIVATE'.repeat(700),stderr:''},'STDOUT_OVERSIZE'],
    ...['UNAVAILABLE','ACCESS_DENIED','OUTPUT_LIMIT','TERMINATED','NONZERO_EXIT','UNCLASSIFIED_FAILURE'].map(failureCategory=>
      [{code:1,stdout:'PRIVATE',stderr:'PRIVATE',failureCategory},failureCategory]),
    [{code:1,stdout:'PRIVATE',stderr:'',failureCategory:'PRIVATE_TIMEOUT'},'NONZERO_EXIT'],
  ];
  for(const [failure,category] of cases) {
    for(const [file,command,phase] of [
      ['/usr/bin/ss','SS','BEFORE_RESERVATION'],
      ['/usr/bin/docker','DOCKER','BEFORE_RESERVATION'],
      ['/usr/bin/sudo','SYSCTL','RESERVATION_WRITE'],
      ['/usr/bin/ss','SS','AFTER_RESERVATION'],
      ['/usr/bin/docker','DOCKER','AFTER_RESERVATION'],
    ]) {
      const s=state(),original=s.ports.command;
      s.ports.command=async(f,args)=>{
        if(f===file && (phase!=='AFTER_RESERVATION' || privileged(s).length===1)) {
          s.calls.push({file:f,args});return failure;
        }
        return original(f,args);
      };
      const r=await run(s);
      assert.equal(r.reason,'COMMAND_REFUSED');
      assert.deepEqual(r.commandFailure,{command,phase,category});
      assert.equal(r.mutation,phase==='AFTER_RESERVATION'?'APPLIED_UNQUALIFIED':'NOT_CONFIRMED');
      assert.equal(s.calls.filter(c=>c.file===file).length,phase==='AFTER_RESERVATION'?3:1);
      assert.ok(!JSON.stringify(r).includes('PRIVATE'));
    }
  }
});

test('native error classification uses fixed facts without claiming a timeout from termination',()=>{
  for(const [error,expected] of [
    [{code:'ENOENT'},'UNAVAILABLE'],[{code:'EACCES'},'ACCESS_DENIED'],[{code:'EPERM'},'ACCESS_DENIED'],
    [{code:'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',killed:true,signal:'SIGKILL'},'OUTPUT_LIMIT'],
    [{code:null,killed:true,signal:'SIGKILL'},'TERMINATED'],[{code:7},'NONZERO_EXIT'],
    [{code:'PRIVATE',message:'PRIVATE',killed:true},'UNCLASSIFIED_FAILURE'],
    [{code:'ETIMEDOUT',message:'PRIVATE'},'UNCLASSIFIED_FAILURE'],
  ]) assert.equal(commandFailureCategory(error),expected);
});

test('success, occupancy and unavailable adapter exceptions gain no command failure metadata',async()=>{
  assert.equal(Object.hasOwn(await run(state()),'commandFailure'),false);
  for(const throws of [false,true]) {
    const s=state();s.ports.command=async()=>{
      if(throws) throw Error('PRIVATE');
      return {code:0,stdout:'PRIVATE',stderr:''};
    };
    const r=await run(s);
    assert.equal(r.reason,throws?'OPERATION_UNAVAILABLE':'PORT_OCCUPIED');
    assert.equal(Object.hasOwn(r,'commandFailure'),false);
  }
});

test('changed reservation snapshot refuses without a write',async()=>{
  const s=state();let reads=0;
  s.ports.read=async()=>++reads===1?'22':'22,77';
  assert.equal((await run(s)).reason,'RESERVATIONS_CHANGED');assert.equal(privileged(s).length,0);
});

test('write failure or uncertain completion refuses with no retry or rollback',async()=>{
  for(const afterWrite of [false,true]) {
    const s=state(),original=s.ports.command;let writes=0;
    s.ports.command=async(file,args)=>{
      if(file==='/usr/bin/sudo') {writes++;if(afterWrite) await original(file,args);throw Error('PRIVATE');}
      return original(file,args);
    };
    const r=await run(s);assert.equal(r.status,'REFUSED');assert.equal(writes,1);
    assert.equal(r.mutation,'NOT_CONFIRMED');assert.ok(!JSON.stringify(r).includes('PRIVATE'));
  }
});

test('missing prior reservation or unexpected extra readback refuses qualification',async()=>{
  for(const readback of ['54322,54324','22,100-102,54320-54322,60000','22,100-102,54320-54322,54324,60000,60001']) {
    const s=state(),original=s.ports.command;
    s.ports.command=async(file,args)=>{const r=await original(file,args);if(file==='/usr/bin/sudo')s.value=readback;return r;};
    const r=await run(s);assert.equal(r.reason,'READBACK_MISMATCH');assert.equal(r.mutation,'APPLIED_UNQUALIFIED');
    assert.equal(privileged(s).length,1);
  }
});

for(const port of [54322,54324]) {
  for(const phase of ['before','after']) {
    test('occupied '+port+' '+phase+' reservation refuses without retry or disclosure',async()=>{
      for(const check of ['/usr/bin/ss','/usr/bin/docker']) {
        const s=state(),original=s.ports.command;
        s.ports.command=async(file,args)=>{
          if(file===check && args.some(a=>a.includes(String(port))) && (privileged(s).length>0)===(phase==='after'))
            return {code:0,stdout:'PRIVATE_RACE',stderr:''};
          return original(file,args);
        };
        const r=await run(s);
        assert.equal(r.reason,'PORT_OCCUPIED');
        assert.equal(r.occupiedPort,port);
        assert.equal(r.mutation,phase==='after'?'APPLIED_UNQUALIFIED':'NOT_CONFIRMED');
        assert.equal(privileged(s).length,phase==='after'?1:0);
        assert.ok(!JSON.stringify(r).includes('PRIVATE_RACE'));
      }
    });
  }
}

for (const newline of ['LF','CRLF']) {
test('candidate workflow scoping handles '+newline+' checkout bytes without changing startup wrappers',async()=>{
  const raw=await readFile(new URL('../../.github/workflows/ci.yml',import.meta.url),'utf8');
  const checkout=newline==='CRLF'?raw.replaceAll('\r\n','\n').replaceAll('\n','\r\n'):raw;
  const workflow=checkout.replaceAll('\r\n','\n');
  const marker='      - name: Reserve fixed fixture DB port on disposable hosted Linux\n';
  assert.equal(workflow.split(marker).length-1,4);
  for(const job of ['db','recovery-storage-loader','e2e','dashboard-e2e']) {
    const segment=workflow.split(`  ${job}:\n`)[1].split(/^  [A-Za-z0-9_-]+:\n/m)[0];
    assert.ok(segment.indexOf(marker)<segment.indexOf('      - name: Install dependencies\n'));
    assert.ok(segment.includes('run: node scripts/ci/reserve-fixture-db-port.mjs'));
    assert.equal(segment.includes('supabase start --exclude mailpit'),job==='recovery-storage-loader');
  }
  assert.ok(workflow.includes('spawn("supabase", ["start"], { stdio: "inherit" })'));
  assert.equal(workflow.split('run: supabase start\n').length-1,2);
  assert.ok(workflow.includes('run: supabase start --exclude mailpit\n'));
});

test('exact inverse on '+newline+' checkout restores original bytes and rejects scope, placement or command drift',async()=>{
  const raw=await readFile(new URL('../../.github/workflows/ci.yml',import.meta.url),'utf8');
  const checkout=newline==='CRLF'?raw.replaceAll('\r\n','\n').replaceAll('\n','\r\n'):raw;
  const workflow=checkout.replaceAll('\r\n','\n');
  const projected=projectFixturePortReservations(workflow);
  assert.equal(createHash('sha256').update(projected).digest('hex'),'856bc85c8965d97604329d70079f692f9b44d8a0af71590374197ba687d6e6e3');
  assert.equal(projectFixturePortReservations(workflow.replaceAll('\n','\r\n')),projected);
  assert.equal(projectFixturePortReservations('# unrelated\n'+workflow),'# unrelated\n'+projected);
  const begin=workflow.indexOf('      - name: Reserve fixed fixture DB port on disposable hosted Linux\n');
  const end=workflow.indexOf('      - name: Install dependencies\n',begin);
  const block=workflow.slice(begin,end);
  for(const changed of [workflow.replace(block,''),workflow.replace(block,block+block),
    workflow.replace('timeout-minutes: 1\n        env:\n          FIXTURE_PORT_SOURCE','timeout-minutes: 2\n        env:\n          FIXTURE_PORT_SOURCE'),
    workflow.replace(block,block.replace('reserve-fixture-db-port.mjs','other.mjs')),
    workflow.replace(block,'').replace('  e2e:\n','  e2e:\n'+block),
    workflow.replace('  db:\n','  db:\n  db:\n')]) assert.throws(()=>projectFixturePortReservations(changed));
});
}

test('runtime adapter grants only fixed sysctl command with scrubbed environment and bounded execution',async()=>{
  const source=await readFile(new URL('../../scripts/ci/reserve-fixture-db-port.mjs',import.meta.url),'utf8');
  assert.ok(source.includes("command('/usr/bin/sudo',['-n','--','/usr/sbin/sysctl','-q','-w',`${KEY}=${expected}`],'SYSCTL','RESERVATION_WRITE')"));
  assert.ok(source.includes("execFile(file,args,fixtureCommandOptions(file,args),"));
  assert.ok(source.includes("env:{PATH:'/usr/sbin:/usr/bin:/sbin:/bin',LANG:'C',LC_ALL:'C'}"));
  assert.ok(!source.includes('ip_local_port_range'));
});


test('adapter gives only exact fixed read-only Docker inventory 5s and keeps all other commands at 2s',()=>{
  const expected=timeout=>({cwd:'/',shell:false,timeout,maxBuffer:4096,killSignal:'SIGKILL',
    env:{PATH:'/usr/sbin:/usr/bin:/sbin:/bin',LANG:'C',LC_ALL:'C'}});
  for(const port of [54322,54324]) {
    const args=['container','ls','--all','--filter','publish='+port,'--format','{{.ID}}'];
    assert.deepEqual(fixtureCommandOptions('/usr/bin/docker',args),expected(5000));
    assert.deepEqual(args,['container','ls','--all','--filter','publish='+port,'--format','{{.ID}}']);
    for(const [file,changed] of [
      ['/usr/bin/ss',args],['docker',args],['/usr/bin/sudo',args],
      ['/usr/bin/docker',[...args,'--extra']],['/usr/bin/docker',args.slice(1)],
      ...args.map((value,index)=>['/usr/bin/docker',args.map((v,i)=>i===index?'PRIVATE':v)]),
      ['/usr/bin/docker',undefined],['/usr/bin/docker',null],['/usr/bin/docker',Array(7)],
    ]) assert.deepEqual(fixtureCommandOptions(file,changed),expected(2000));
  }
  assert.deepEqual(fixtureCommandOptions('/usr/bin/ss',['-H','-tan','( sport = :54322 )']),expected(2000));
  assert.deepEqual(fixtureCommandOptions('/usr/bin/sudo',['-n','--','/usr/sbin/sysctl','-q','-w',
    'net.ipv4.ip_local_reserved_ports=54322,54324']),expected(2000));
});

test('serial maximum command budget stays below unchanged 60s workflow step for every eligible job',async()=>{
  const raw=(await readFile(new URL('../../.github/workflows/ci.yml',import.meta.url),'utf8')).replaceAll('\r\n','\n');
  for(const job of ['db','recovery-storage-loader','e2e','dashboard-e2e']) {
    const s=state(''),r=await run(s,{...env,GITHUB_JOB:job});
    assert.equal(r.status,'RESERVED');
    const docker=s.calls.filter(c=>c.file==='/usr/bin/docker');
    const other=s.calls.filter(c=>c.file!=='/usr/bin/docker');
    assert.equal(docker.length,job==='recovery-storage-loader'?2:4);
    assert.equal(other.length,job==='recovery-storage-loader'?3:5);
    const commandBudget=s.calls.reduce((sum,c)=>sum+fixtureCommandOptions(c.file,c.args).timeout,0);
    assert.equal(commandBudget,job==='recovery-storage-loader'?16000:30000);
    assert.ok(commandBudget<60000);
    const segment=raw.split(`  ${job}:\n`)[1].split(/^  [A-Za-z0-9_-]+:\n/m)[0];
    assert.ok(segment.includes('      - name: Reserve fixed fixture DB port on disposable hosted Linux\n        timeout-minutes: 1\n'));
  }
});
