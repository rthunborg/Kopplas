/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { deflateSync } = require('node:zlib');
const { spawnSync } = require('node:child_process');
const seal = require('./seal.cjs');
const { decode, open, argumentsFor } = require('./open.cjs');
const registry = require('./scenarios.cjs');

// Test-only loader substitution. Production seal has no injectable recipient.
const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
const privateInput = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
function testSealer(env) {
  const context = { module: { exports: {} }, Buffer, process: { env },
    require(name) {
      if (name === 'node:crypto') return { ...crypto, createPublicKey: () => pair.publicKey };
      return require(name);
    } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'seal.cjs'), 'utf8'), context);
  return context.module.exports;
}
function chunk(kind, data) {
  const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(kind), data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const check = Buffer.alloc(4); check.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, body, check]);
}
const header = Buffer.alloc(13);
header.writeUInt32BE(1440); header.writeUInt32BE(960, 4); header[8] = 8; header[9] = 6;
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
  chunk('IDAT', deflateSync(Buffer.alloc(960 * (1 + 1440 * 4)))), chunk('IEND', Buffer.alloc(0))]);
const phoneHeader=Buffer.from(header);phoneHeader.writeUInt32BE(360);phoneHeader.writeUInt32BE(640,4);
const phonePng=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',phoneHeader),chunk('IDAT',deflateSync(Buffer.alloc(640*(1+360*4)))),chunk('IEND',Buffer.alloc(0))]);
function fixture(target) {
  const env = { TARGET: target, CANDIDATE: 'a'.repeat(40), GITHUB_SHA: 'b'.repeat(40), GITHUB_RUN_ID: '12345' };
  const expected = { target, candidate: env.CANDIDATE, packet: env.GITHUB_SHA, run: env.GITHUB_RUN_ID };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-envelope-'));
  const file = path.join(dir, 'pair.bin');
  const picture=name=>name.includes('Mobile')?phonePng:png;
  const app = target === 'crm' ? { summary: png, detail: png } : target==='kalkyl'?png:{images:Object.fromEntries(seal.fields[target].filter(x=>x.startsWith('app')).map(x=>[x,picture(x)])),observations:registry.observations()};
  const design = target === 'crm' ? { summary: png, inlineCard: png } : target==='kalkyl'?png:Object.fromEntries(seal.fields[target].filter(x=>x.startsWith('design')).map(x=>[x,picture(x)]));
  return { env, expected, dir, file, app, design, seal: testSealer(env) };
}
function withFixture(target, callback) {
  const f = fixture(target);
  try { return callback(f); }
  finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
}
function rawPacket(data, key = pair.publicKey) {
  const secret = crypto.randomBytes(32), nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secret, nonce);
  return Buffer.concat([crypto.publicEncrypt({ key, oaepHash: 'sha256' }, secret), nonce,
    cipher.update(typeof data === 'string' ? data : JSON.stringify(data)), cipher.final(), cipher.getAuthTag()]);
}

for (const target of Object.keys(registry.targets)) {
  test(target + ' ephemeral-key round trip writes only new bound images', () => withFixture(target, f => {
    f.seal(f.app, f.design, f.file);
    const bytes = fs.readFileSync(f.file);
    const images = decode(bytes, privateInput, f.expected);
    assert.deepEqual(Object.keys(images), [...seal.fields[target]]);
    for (const [name,value] of Object.entries(images)) assert.deepEqual(value, name.includes('Mobile')?phonePng:png);
    const output = path.join(f.dir, 'new-private');
    assert.deepEqual(open(f.file, privateInput + '\n', f.expected, output), [...seal.fields[target]]);
    for (const name of seal.fields[target]) assert.deepEqual(fs.readFileSync(path.join(output, name + '.png')), name.includes('Mobile')?phonePng:png);
    if(!registry.isLegacy(target)){
      const report=JSON.parse(fs.readFileSync(path.join(output,'comparison.json'),'utf8'));
      assert.equal(report.exactReference,'absent');assert.equal(report.canonicalStateParity,false);
      assert.deepEqual(report.observations,registry.observations());
    }
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(output).mode & 0o777, 0o700);
      assert.equal(fs.statSync(path.join(output, seal.fields[target][0] + '.png')).mode & 0o777, 0o600);
    }
    assert.throws(() => f.seal(f.app, f.design, f.file), /EEXIST/);
    assert.throws(() => open(f.file, privateInput, f.expected, output), /EEXIST/);
  }));
}
test('all identity mismatches refuse before plaintext output', () => withFixture('crm', f => {
  f.seal(f.app, f.design, f.file);
  for (const [name, value] of Object.entries({ target: 'kalkyl', candidate: 'c'.repeat(40), packet: 'd'.repeat(40), run: '999' })) {
    const output = path.join(f.dir, name);
    assert.throws(() => open(f.file, privateInput, { ...f.expected, [name]: value }, output));
    assert.equal(fs.existsSync(output), false);
  }
}));
test('malformed runtime identity, image dimensions and object shape refuse sealing', () => withFixture('crm', f => {
  for (const [name, value] of Object.entries({ TARGET: 'other', CANDIDATE: 'bad', GITHUB_SHA: 'c'.repeat(39), GITHUB_RUN_ID: '0' })) {
    assert.throws(() => testSealer({ ...f.env, [name]: value })(f.app, f.design, f.file));
  }
  const small = Buffer.from(png); small.writeUInt32BE(360, 16);
  for (const app of [{ summary: png }, { ...f.app, extra: png }, { summary: small, detail: png },
    { summary: Buffer.concat([png, Buffer.from('extra')]), detail: png }, { summary: Buffer.alloc(8000001), detail: png }]) {
    assert.throws(() => f.seal(app, f.design, f.file));
  }
  assert.equal(fs.existsSync(f.file), false);
}));
test('truncated, oversized, tampered, wrong key and malformed private input refuse', () => withFixture('kalkyl', f => {
  f.seal(f.app, f.design, f.file);
  const bytes = fs.readFileSync(f.file), tampered = Buffer.from(bytes); tampered[400] ^= 1;
  for (const input of [Buffer.alloc(412), bytes.subarray(0, -1), Buffer.alloc(seal.MAX_PACKET), tampered]) {
    assert.throws(() => decode(input, privateInput, f.expected));
  }
  for (const key of ['', 'not a private key', 'A'.repeat(20001), 'eA==', privateInput.slice(0, -4)]) {
    assert.throws(() => decode(bytes, key, f.expected));
  }
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    .export({ type: 'pkcs8', format: 'der' }).toString('base64');
  assert.throws(() => decode(bytes, other, f.expected));
}));
test('authenticated but malformed payloads, duplicate keys and invalid image encoding refuse', () => withFixture('kalkyl', f => {
  const payload = { ...seal.identity(f.env), app: png.toString('base64'), design: png.toString('base64') };
  for (const invalid of [{ ...payload, designBlob: 'c'.repeat(40) }, { ...payload, extra: 'unexpected' },
    { ...payload, app: 'not-base64' }, { ...payload, design: Buffer.alloc(45).toString('base64') },
    JSON.stringify(payload).replace('{', '{"target":"wrong",'), JSON.stringify(payload) + '\n']) {
    assert.throws(() => decode(rawPacket(invalid), privateInput, f.expected));
  }
}));
test('reader CLI accepts exact arguments and refuses duplicates', () => {
  const argv = ['--file','pair.bin','--target','crm','--candidate','a'.repeat(40),'--packet','b'.repeat(40),'--run','123','--out','private'];
  assert.equal(argumentsFor(argv).target, 'crm');
  assert.throws(() => argumentsFor([...argv, '--out','other']));
  assert.throws(() => argumentsFor(argv.map(value => value === '--run' ? '--target' : value)));
});
test('reader CLI round trip uses stdin only and prints no private input', () => withFixture('kalkyl', f => {
  f.seal(f.app, f.design, f.file);
  const argv = [path.join(__dirname, 'open.cjs'), '--file', f.file, '--target','kalkyl',
    '--candidate', f.expected.candidate, '--packet', f.expected.packet, '--run', f.expected.run, '--out', path.join(f.dir,'cli')];
  const result = spawnSync(process.execPath, argv, { input: privateInput, encoding: 'utf8' });
  assert.equal(result.status, 0); assert.equal(result.stderr, '');
  assert.equal(result.stdout, 'Opened comparison images: app, design\n');
  const bad = spawnSync(process.execPath, argv, { input: 'invalid-private-input', encoding: 'utf8' });
  assert.equal(bad.status, 1); assert.equal(bad.stdout, '');
  assert.equal(bad.stderr, 'Comparison envelope refused\n');
}));
test('third read recipe with no reference seals and reads using only the shared registry',()=>withFixture('kalkyl',f=>{
 const added=registry.create({...registry.targets,'third-feature':{version:1,recipe:'read-page',route:'/work-orders',heading:'Arbetsorder',fields:['appDesktopOrdinary','appMobileOrdinary'],reference:'none',referenceReason:'UNVERIFIED: no matching canonical state.',coverage:'Ordinary read only.'}});
 const env={...f.env,TARGET:'third-feature'};
 let customSeal;
 const requireFor=name=>name==='./scenarios.cjs'?added:name==='./seal.cjs'?customSeal:name==='node:crypto'?{...crypto,createPublicKey:()=>pair.publicKey}:require(name);
 const sc={module:{exports:{}},Buffer,TextDecoder,process:{env},require:requireFor};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'seal.cjs'),'utf8'),sc);customSeal=sc.module.exports;
 const rc={module:{exports:{}},Buffer,TextDecoder,process:{env},require:requireFor};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'open.cjs'),'utf8'),rc);
 const file=path.join(f.dir,'third.bin');
 customSeal({images:{appDesktopOrdinary:png,appMobileOrdinary:phonePng},observations:added.observations()},{},file);
 const images=rc.module.exports.decode(fs.readFileSync(file),privateInput,{...f.expected,target:'third-feature'});
 assert.deepEqual(Object.keys(images),['appDesktopOrdinary','appMobileOrdinary']);
 assert.equal(images.comparison.referenceCoverage,'none');assert.equal(images.comparison.exactReference,'absent');
 assert.equal(images.comparison.observations.MobilelateReplies,'UNVERIFIED');
}));
