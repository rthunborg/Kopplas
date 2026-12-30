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
  'document-desktop-owner-options-fonts',
  'document-desktop-owner-options-boundary',
  'document-desktop-owner-options-image',
  'document-desktop-read-error-fonts',
  'document-desktop-read-error-boundary',
  'document-desktop-read-error-image',
  'document-desktop-repeated-failure-fonts',
  'document-desktop-repeated-failure-boundary',
  'document-desktop-repeated-failure-image',
  'document-desktop-heading',
  'document-desktop-ordinary-hydration',
  'document-desktop-ordinary-open',
  'document-desktop-owner-option',
  'document-desktop-submit-enabled',
  'document-desktop-input-empty',
  'document-desktop-owner-scroll',
  'document-desktop-malformed-navigation',
  'document-desktop-malformed-error',
  'document-desktop-malformed-hydration',
  'document-desktop-malformed-open',
  'document-desktop-retry-label',
  'document-desktop-page-retry-unique',
  'document-desktop-options-error',
  'document-desktop-submit-disabled',
  'document-desktop-empty-hint-absent',
  'document-desktop-retry-scroll',
  'document-desktop-retry-observer',
  'document-desktop-retry-action',
  'document-desktop-retry-get',
  'document-desktop-retry-ui-enabled',
  'document-desktop-retry-focus',
  'document-desktop-retry-ui-error',
  'document-desktop-retry-ui-disabled',
  'document-mobile-owner-options-fonts',
  'document-mobile-owner-options-boundary',
  'document-mobile-owner-options-image',
  'document-mobile-read-error-fonts',
  'document-mobile-read-error-boundary',
  'document-mobile-read-error-image',
  'document-mobile-repeated-failure-fonts',
  'document-mobile-repeated-failure-boundary',
  'document-mobile-repeated-failure-image',
  'document-mobile-heading',
  'document-mobile-ordinary-hydration',
  'document-mobile-ordinary-open',
  'document-mobile-owner-option',
  'document-mobile-submit-enabled',
  'document-mobile-input-empty',
  'document-mobile-owner-scroll',
  'document-mobile-malformed-navigation',
  'document-mobile-malformed-error',
  'document-mobile-malformed-hydration',
  'document-mobile-malformed-open',
  'document-mobile-retry-label',
  'document-mobile-page-retry-unique',
  'document-mobile-options-error',
  'document-mobile-submit-disabled',
  'document-mobile-empty-hint-absent',
  'document-mobile-retry-scroll',
  'document-mobile-retry-observer',
  'document-mobile-retry-action',
  'document-mobile-retry-get',
  'document-mobile-retry-ui-enabled',
  'document-mobile-retry-focus',
  'document-mobile-retry-ui-error',
  'document-mobile-retry-ui-disabled',
  'job-options-ordinary', 'job-options-error', 'job-options-native-retry', 'job-options-recovered',
  'jobs-ordinary', 'jobs-source-error', 'jobs-native-retry', 'jobs-held-get', 'jobs-pending-tab', 'jobs-settled-tab',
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
