import { test } from '@playwright/test';
import path from 'node:path';

const mark = require('./phase.cjs');
test.beforeAll(() => { mark('browser'); });

test('Capture Arbetsorder actions and nearest Claude Arbetspaket reference with synthetic data', async ({ browser }) => {
  test.setTimeout(120000);
  mark('design-integrity');
  const design = await require('./design.cjs')(browser);
  mark('fixture-read');
  const app = await require('./app.cjs')(browser);
  mark('pre-encryption');
  require('./seal.cjs')(app, design, path.join(process.env.RUNNER_TEMP!, 'pair.bin'));
  mark('sealed');
});
