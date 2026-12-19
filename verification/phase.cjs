'use strict';
const fs = require('node:fs');
const path = require('node:path');
const phases = [
  'build', 'server-start', 'fixture-setup', 'browser', 'design-integrity',
  'design-load', 'design-nav', 'design-search', 'design-selected', 'design-fonts',
  'design-capture', 'design-inline-card', 'fixture-read', 'login', 'login-submit', 'crm-navigation',
  'crm-tenant', 'crm-select', 'crm-render', 'crm-capture', 'crm-link', 'crm-record', 'crm-record-capture',
  'crm-record-network', 'crm-record-route', 'crm-files-owner', 'crm-files-panel-count',
  'crm-files-owner-count', 'crm-files-archive', 'crm-files-scroll', 'crm-files-viewport', 'crm-files-capture',
  'crm-files-network', 'crm-files-route', 'crm-record-complete', 'crm-context-close',
  'pre-encryption', 'sealed'
];
const file = path.join(process.env.RUNNER_TEMP, 'crm-phase');
function mark(phase) {
  if (!phases.includes(phase)) throw Error('Invalid phase');
  fs.writeFileSync(file, phase, {mode: 0o600});
}
module.exports = mark;
if (require.main === module) {
  const phase = process.argv[2];
  if (phase === 'report') {
    const saved = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    console.log('Last phase entered:', phases.find(x => x === saved) ?? 'unavailable');
  } else mark(phase);
}
