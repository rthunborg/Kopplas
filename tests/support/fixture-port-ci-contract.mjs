import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const entry = "      - name: Reserve fixed fixture DB port on disposable hosted Linux\n        timeout-minutes: 1\n        env:\n          FIXTURE_PORT_SOURCE: ${{ github.event.pull_request.head.sha || github.sha }}\n        run: node scripts/ci/reserve-fixture-db-port.mjs\n\n";
const jobs = ['db','recovery-storage-loader','e2e','dashboard-e2e'];
const helperSha256 = '81c43b976a0620ca7ca7772303a6adea0f2337ada64f84303970332bed2c8e98';

// Only the four exact reviewed additions are inverted. Unrelated bytes survive.
export function projectFixturePortReservations(raw) {
  const workflow=raw.replaceAll('\r\n','\n');
  const helper=readFileSync(new URL('../../scripts/ci/reserve-fixture-db-port.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n');
  assert.equal(createHash('sha256').update(helper).digest('hex'),helperSha256,'fixture port reviewed helper bytes');
  assert.equal(workflow.split(entry).length-1,4,'fixture port exact four entries');
  for(const job of jobs) {
    const anchor=`  ${job}:\n`;
    assert.equal(workflow.split(anchor).length-1,1,'fixture port exact job');
    const segment=workflow.split(anchor)[1].split(/^  [A-Za-z0-9_-]+:\n/m)[0];
    assert.equal(segment.split(entry).length-1,1,'fixture port exact per-job entry');
    assert.ok(segment.includes(entry+'      - name: Install dependencies\n'),'fixture port exact early location');
  }
  return workflow.replaceAll(entry,'');
}
