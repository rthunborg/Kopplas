/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');

// Fixed recipient from the reviewed pilot. There is no runtime key override.
const publicKey = crypto.createPublicKey({
  key: Buffer.from('MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAxxH+2OThUfC/HScMIKcVqnQtbglDMO1UuRN/VMFjSWfspfIiPq99rsW8UXARgUNjSdP3HMIEzJ5HpFpohk9x77suOhr3APircznIGUHNtTpbB7wkrbRm/fK0p5XMHvXEL02BEy7T/TfpAj+2a5PHRkrc9QIwST1SM2FVADXV1h5k8BHO5HCJrnQwUmTsfe3Rhj7t8YsM3apWsKWD+SBXRVJZugLV9JxHJEocnceAyec4C9Rn/FJw8rax0dVSQwuChYi4aFJiRZL7zGoGkt2CddQAD0E3cDYF72nh1CyTsADJu6RA2FaiTps6G74kB36raJVj8nOjzu+bd6df24QZF5Fhdzp6r6NK14tyJ+InWe5nQszdjUbAh3aR58RFF4TZqWn5q9Dbs1UIbRbbyx2OvU/+RDr6bKd/RhCFIJsHeEhmCXqHyUj3xW94881T6WKAZGPidVcR9iOPN41Sybfz9/LPQmMIKLKtSG/iF53FVyaRwOePhdKfQRv9A3N0tEbnAgMBAAE=', 'base64'),
  format: 'der', type: 'spki',
});
const DESIGN = '0ae91050880d2adefa921f09eced6d0fc0e23733';
const MAX_PACKET = 22000000;
const registry = require('./scenarios.cjs');
const fields = Object.freeze(Object.fromEntries(Object.entries(registry.targets).map(([name,value])=>[name,value.fields])));
const refuse = () => { throw Error('Invalid comparison envelope'); };

function identity(env) {
  if (typeof env.TARGET !== 'string' || typeof env.CANDIDATE !== 'string' ||
      typeof env.GITHUB_SHA !== 'string' || typeof env.GITHUB_RUN_ID !== 'string' ||
      !Object.hasOwn(fields, env.TARGET) ||
      !/^[a-f0-9]{40}$/.test(env.CANDIDATE ?? '') ||
      !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '') ||
      !/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? '')) refuse();
  return { target: env.TARGET, candidate: env.CANDIDATE, packet: env.GITHUB_SHA,
    run: env.GITHUB_RUN_ID, designBlob: DESIGN, ...(registry.isLegacy(env.TARGET)?{}:registry.receipt(env.TARGET)) };
}

function exactKeys(value, expected) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Buffer.isBuffer(value) ||
      Object.keys(value).length !== expected.length ||
      expected.some(key => !Object.hasOwn(value, key))) refuse();
}

function image(png, dimensions = {width:1440,height:960}) {
  if (!Buffer.isBuffer(png) || png.length < 45 || png.length > 8000000 ||
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR' ||
      png.readUInt32BE(16) !== dimensions.width || png.readUInt32BE(20) !== dimensions.height) refuse();
  // Validate bounded chunk framing and forbid trailing bytes, not PNG pixels.
  let offset = 8, data = false;
  while (offset + 12 <= png.length) {
    const size = png.readUInt32BE(offset);
    const end = offset + size + 12;
    if (end > png.length) refuse();
    const kind = png.toString('ascii', offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(kind) || (kind === 'IHDR' && offset !== 8)) refuse();
    if (kind === 'IDAT' && size) data = true;
    if (kind === 'IEND') {
      if (size !== 0 || end !== png.length || !data) refuse();
      return png;
    }
    offset = end;
  }
  refuse();
}

function seal(app, design, output) {
  const bound = identity(process.env);
  let images;
  if (bound.target === 'crm') {
    exactKeys(app, ['summary', 'detail']); exactKeys(design, ['summary', 'inlineCard']);
    images = [app.summary, design.summary, app.detail, design.inlineCard];
  } else if (bound.target === 'kalkyl') images = [app, design];
  else {
    const names=fields[bound.target];
    exactKeys(app,['images','observations']);
    exactKeys(app.images,names.filter(x=>x.startsWith('app')));exactKeys(design,names.filter(x=>x.startsWith('design')));
    registry.validateObservations(app.observations);
    images=names.map(name=>name.startsWith('app')?app.images[name]:design[name]);
  }
  const payload = { ...bound };
  if(!registry.isLegacy(bound.target)) payload.observations=app.observations;
  images.forEach((png, index) => { payload[fields[bound.target][index]] = image(png, registry.dimensions(fields[bound.target][index])).toString('base64'); });
  const key = crypto.randomBytes(32), nonce = crypto.randomBytes(12);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    const wrapped = crypto.publicEncrypt({ key: publicKey, oaepHash: 'sha256' }, key);
    const packet = Buffer.concat([wrapped, nonce, cipher.update(JSON.stringify(payload)),
      cipher.final(), cipher.getAuthTag()]);
    if (packet.length >= MAX_PACKET) refuse();
    fs.writeFileSync(output, packet, { flag: 'wx', mode: 0o600 });
  } finally { key.fill(0); }
}

module.exports = seal;
module.exports.identity = identity;
module.exports.exactKeys = exactKeys;
module.exports.image = image;
module.exports.fields = fields;
module.exports.MAX_PACKET = MAX_PACKET;
