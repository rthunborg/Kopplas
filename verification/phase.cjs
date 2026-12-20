'use strict';
const fs = require('node:fs');
const path = require('node:path');
const phases = [
  'build', 'server-start', 'fixture-setup', 'browser', 'design-integrity',
  'design-load', 'design-nav', 'design-job', 'design-overview', 'job-overview', 'standalone-create', 'standalone-guide', 'design-selected', 'design-fonts',
  'design-grid', 'design-capture', 'fixture-read', 'login', 'login-submit', 'kalkyl-navigation',
  'kalkyl-tenant', 'kalkyl-select', 'kalkyl-render', 'kalkyl-linkage', 'kalkyl-rows',
  'kalkyl-section', 'kalkyl-totals', 'kalkyl-viewport', 'kalkyl-picker', 'kalkyl-capture', 'kalkyl-hover', 'kalkyl-focus', 'pre-encryption', 'sealed'
];
const file = path.join(process.env.RUNNER_TEMP, 'kalkyl-phase');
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
