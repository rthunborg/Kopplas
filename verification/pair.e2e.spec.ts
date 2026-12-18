import { test } from '@playwright/test';
import path from 'node:path';

test('Capture CRM and canonical Kunder with synthetic data', async ({ browser }) => {
  test.setTimeout(120000);
  const design = await require('./design.cjs')(browser);
  console.log('Canonical view captured');
  const app = await require('./app.cjs')(browser);
  console.log('CRM view captured');
  require('./seal.cjs')(app, design, path.join(process.env.RUNNER_TEMP!, 'pair.bin'));
});
