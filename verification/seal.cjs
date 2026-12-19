const crypto = require('node:crypto');
const fs = require('node:fs');
const publicKey = crypto.createPublicKey({
  key: Buffer.from('MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAxxH+2OThUfC/HScMIKcVqnQtbglDMO1UuRN/VMFjSWfspfIiPq99rsW8UXARgUNjSdP3HMIEzJ5HpFpohk9x77suOhr3APircznIGUHNtTpbB7wkrbRm/fK0p5XMHvXEL02BEy7T/TfpAj+2a5PHRkrc9QIwST1SM2FVADXV1h5k8BHO5HCJrnQwUmTsfe3Rhj7t8YsM3apWsKWD+SBXRVJZugLV9JxHJEocnceAyec4C9Rn/FJw8rax0dVSQwuChYi4aFJiRZL7zGoGkt2CddQAD0E3cDYF72nh1CyTsADJu6RA2FaiTps6G74kB36raJVj8nOjzu+bd6df24QZF5Fhdzp6r6NK14tyJ+InWe5nQszdjUbAh3aR58RFF4TZqWn5q9Dbs1UIbRbbyx2OvU/+RDr6bKd/RhCFIJsHeEhmCXqHyUj3xW94881T6WKAZGPidVcR9iOPN41Sybfz9/LPQmMIKLKtSG/iF53FVyaRwOePhdKfQRv9A3N0tEbnAgMBAAE=', 'base64'), format: 'der', type: 'spki'
});

module.exports = function seal(app, design, output) {
  const keys = [app.summary, design.summary, app.detail, design.inlineCard, app.appFiles].map(png => {
    if (!Buffer.isBuffer(png) || png.length > 8000000 ||
        png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        png.readUInt32BE(16) !== 1440 || png.readUInt32BE(20) !== 960) throw Error('image');
    return png.toString('base64');
  });
  const key = crypto.randomBytes(32);
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const encrypted = cipher.update(JSON.stringify({
    candidate: process.env.CANDIDATE, packet: process.env.GITHUB_SHA,
    run: process.env.GITHUB_RUN_ID, designBlob: '0ae91050880d2adefa921f09eced6d0fc0e23733',
    appSummary: keys[0], designSummary: keys[1], appDetail: keys[2], designInlineCard: keys[3], appFiles: keys[4]
  }));
  const wrapped = crypto.publicEncrypt({key: publicKey, oaepHash: 'sha256'}, key);
  const packet = Buffer.concat([wrapped, nonce, encrypted, cipher.final(), cipher.getAuthTag()]);
  if (packet.length >= 22000000) throw Error('packet size');
  fs.writeFileSync(output, packet,
    {flag:'wx', mode:0o600});
};
