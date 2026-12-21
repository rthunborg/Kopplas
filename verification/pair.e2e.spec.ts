import path from 'node:path';
import { test, SchedulingViewsHarness } from './support/scheduling-views-atdd';
const mark = require('./phase.cjs');
test.beforeAll(() => { mark('browser'); });

test('Booking creation dialog and nearest Claude shift dialog without submitting', async ({ browser, bookingEditor }) => {
  test.setTimeout(180_000);
  mark('design-integrity');
  const design = await require('./design.cjs')(browser);
  mark('booking-fixture');
  const scenario = await bookingEditor.seed('conflict-free');
  const app = await require('./app.cjs')(browser, scenario, SchedulingViewsHarness, bookingEditor);
  mark('pre-encryption');
  require('./seal.cjs')(app, design, path.join(process.env.RUNNER_TEMP!, 'pair.bin'));
  mark('sealed');
});
