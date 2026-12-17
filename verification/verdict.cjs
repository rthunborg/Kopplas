const fs = require('node:fs');
const log = fs.readFileSync(process.env.RUNNER_TEMP + '/kalkyl.log', 'utf8');
if (/e2e teardown:|factory cleanup:/.test(log) || fs.existsSync('tests/e2e/.auth/fixture.json'))
  throw Error('Fixture teardown incomplete');
if (!fs.existsSync('test-results/linked.json')) {
  console.log('Missing report', {build:/Failed to compile/.test(log), timeout:/timed out/i.test(log), setup:/global-setup/.test(log)});
  process.exit(1);
}
const {stats,suites,errors} = JSON.parse(fs.readFileSync('test-results/linked.json'));
const specs = s => [...s.specs,...(s.suites || []).flatMap(specs)];
const tests = suites.flatMap(specs).flatMap(s => s.tests);
const results = tests.flatMap(t => t.results);
console.log('Single linked-job check', stats.expected, 'passed,', stats.unexpected,'failed,', stats.skipped,'skipped,',stats.flaky,'flaky');
for (const r of results) {
  console.log('status', r.status,'duration',r.duration);
  for (const e of r.errors || []) {
    const phase = /Kalkyl verification failed at (local fixture|initial job and editor|pointer drag|saved permutation|reload|independent sign-in|fresh job readback)/.exec(e.message || '')?.[1];
    console.log('phase', phase || 'unspecified', 'line', e.location?.line, 'column',e.location?.column);
  }
}
if (errors.length || tests.length !== 1 || results.length !== 1 || results[0].status !== 'passed' ||
    stats.expected !== 1 || stats.unexpected || stats.skipped || stats.flaky) process.exit(1);
console.log('Linked draft reorder, reload, fresh session, totals and frozen quote verified');
