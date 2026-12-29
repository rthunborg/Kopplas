/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const envelope = require('./seal.cjs');
const refuse = () => { throw Error('Comparison envelope refused'); };

function decode(packet, encodedKey, expected) {
  const bound = envelope.identity({ TARGET: expected.target, CANDIDATE: expected.candidate,
    GITHUB_SHA: expected.packet, GITHUB_RUN_ID: expected.run });
  if (!Buffer.isBuffer(packet) || packet.length <= 412 || packet.length >= envelope.MAX_PACKET ||
      typeof encodedKey !== 'string' || encodedKey.length > 20000) refuse();
  const text = encodedKey.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) refuse();
  const der = Buffer.from(text, 'base64');
  if (der.toString('base64') !== text) refuse();
  let key;
  try {
    const privateKey = crypto.createPrivateKey({ key: der, type: 'pkcs8', format: 'der' });
    if (privateKey.asymmetricKeyType !== 'rsa' || privateKey.asymmetricKeyDetails.modulusLength !== 3072) refuse();
    key = crypto.privateDecrypt({ key: privateKey, oaepHash: 'sha256' }, packet.subarray(0, 384));
    if (key.length !== 32) refuse();
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, packet.subarray(384, 396));
    cipher.setAuthTag(packet.subarray(-16));
    const plain = Buffer.concat([cipher.update(packet.subarray(396, -16)), cipher.final()]);
    const json = new TextDecoder('utf-8', { fatal: true }).decode(plain);
    const data = JSON.parse(json);
    const registry=require('./scenarios.cjs');
    envelope.exactKeys(data, [...Object.keys(bound), ...envelope.fields[bound.target],...(registry.isLegacy(bound.target)?[]:['observations'])]);
    if (JSON.stringify(data) !== json || Object.entries(bound).some(([name, value]) => data[name] !== value)) refuse();
    const images = {};
    for (const name of envelope.fields[bound.target]) {
      if (typeof data[name] !== 'string' || data[name].length > 10666668) refuse();
      const png = Buffer.from(data[name], 'base64');
      if (png.toString('base64') !== data[name]) refuse();
      images[name] = envelope.image(png, require('./scenarios.cjs').dimensions(name));
    }
    if(!registry.isLegacy(bound.target)) Object.defineProperty(images,'comparison',{value:{...bound,observations:registry.validateObservations(data.observations),runtimeAuthorizationProof:false,canonicalStateParity:false}});
    return images;
  } finally { der.fill(0); key?.fill(0); }
}

function open(input, encodedKey, expected, output) {
  // Bound allocation before reading; reject nonregular inputs without opening them.
  const stat = fs.lstatSync(input);
  if (!stat.isFile() || stat.size <= 412 || stat.size >= envelope.MAX_PACKET) refuse();
  const images = decode(fs.readFileSync(input), encodedKey, expected);
  // Never reuse a directory or overwrite a plaintext file. Validate everything first.
  fs.mkdirSync(output, { mode: 0o700 });
  for (const [name, png] of Object.entries(images)) {
    fs.writeFileSync(path.join(output, name + '.png'), png, { flag: 'wx', mode: 0o600 });
  }
  if(images.comparison) fs.writeFileSync(path.join(output,'comparison.json'),JSON.stringify(images.comparison,null,2)+'\n',{flag:'wx',mode:0o600});
  return Object.keys(images);
}

function argumentsFor(argv) {
  const names = ['file', 'target', 'candidate', 'packet', 'run', 'out'];
  if (argv.length !== names.length * 2) refuse();
  const args = {};
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index].slice(2);
    if (argv[index] !== '--' + name || !names.includes(name) || Object.hasOwn(args, name) || !argv[index + 1]) refuse();
    args[name] = argv[index + 1];
  }
  return args;
}

function readPrivateInput() {
  const buffer = Buffer.alloc(20001);
  let length = 0;
  try {
    while (length < buffer.length) {
      const read = fs.readSync(0, buffer, length, buffer.length - length, null);
      if (!read) return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
      length += read;
    }
    refuse();
  } finally { buffer.fill(0); }
}

if (require.main === module) {
  try {
    const args = argumentsFor(process.argv.slice(2));
    const key = readPrivateInput();
    const names = open(args.file, key, args, args.out);
    console.log('Opened comparison images: ' + names.join(', '));
  } catch { console.error('Comparison envelope refused'); process.exitCode = 1; }
}
module.exports = { decode, open, argumentsFor };
