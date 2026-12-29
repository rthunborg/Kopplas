/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const phases = [
  'build', 'server-start', 'fixture-setup', 'browser', 'design-integrity',
  'design-load', 'design-nav', 'design-search', 'design-selected', 'design-fonts',
  'design-capture', 'design-inline-card', 'fixture-read', 'login', 'login-submit',
  'crm-navigation', 'crm-tenant', 'crm-select', 'crm-render', 'crm-capture',
  'crm-link', 'crm-record', 'crm-record-capture', 'pre-encryption', 'sealed',
  'design-job', 'design-grid', 'kalkyl-navigation', 'kalkyl-tenant', 'kalkyl-select',
  'kalkyl-render', 'kalkyl-linkage', 'kalkyl-rows', 'kalkyl-section', 'kalkyl-totals',
  'kalkyl-viewport', 'kalkyl-picker', 'kalkyl-capture',
  'registered-login', 'registered-ordinary', 'registered-empty', 'registered-error', 'registered-retry',
  'design-nearest', 'design-none', 'offers-filter-reset', 'offers-unsent-dialog', 'document-owner-read', 'schedule-local-draft',
];
const file = path.join(process.env.RUNNER_TEMP, 'compare-phase');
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
