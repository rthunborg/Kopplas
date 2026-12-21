'use strict';
const fs = require('node:fs');
const path = require('node:path');
const phases = [
  'desktop-snapshot-fonts',
  'desktop-snapshot-scope',
  'desktop-snapshot-tenant',
  'desktop-screenshot',
  'desktop-fixture-labels',
  'desktop-visible',
  'desktop-start',
  'desktop-end',
  'desktop-assignee',
  'desktop-count',
  'desktop-unsent',
  'desktop-time',
  'desktop-name',
  'desktop-close-viewport',
  'desktop-close-trial',
  'desktop-fonts',
  'desktop-geometry',
  'desktop-scroll',
  'desktop-start-viewport',
  'build', 'server-start', 'fixture-setup', 'browser', 'design-integrity',
  'design-load', 'design-nav', 'design-person', 'design-dialog', 'design-ready',
  'booking-fixture','login','login-submit','desktop-schedule','mobile-schedule','desktop-slot',
  'mobile-interval',
  'mobile-agenda-shape','mobile-agenda-empty','mobile-trigger','mobile-dialog','mobile-start','mobile-end','mobile-person','mobile-focus','mobile-snapshot','mobile-open',
  'desktop-editor','mobile-editor','desktop-ready','mobile-ready',
  'desktop-short','mobile-short','desktop-close','mobile-close', 'pre-encryption', 'sealed'
];
const file = path.join(process.env.RUNNER_TEMP, 'booking-phase');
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
