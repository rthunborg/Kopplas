'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// Render the original export, not a reconstruction. All resources are fulfilled
// from the pinned repository or integrity-checked local runtime dependencies.
module.exports = async function captureDesign(browser) {
  const root = process.cwd();
  const revision = '14f29a04e4b9ec92861b08acaf588f6a1efd2927';
  const prefix = 'docs/design/claude-design/v1/handoff/';
  const origin = 'http://canonical-design.invalid';
  const vendor = new Map([
    ['https://unpkg.com/react@18.3.1/umd/react.production.min.js', ['react.production.min.js', 'DGyLxAyjq0f9SPpVevD6IgztCFlnMF6oW/XQGmfe+IsZ8TqEiDrcHkMLKI6fiB/Z']],
    ['https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js', ['react-dom.production.min.js', 'gTGxhz21lVGYNMcdJOyq01Edg0jhn/c22nsx0kyqP0TxaV5WVdsSH1fSDUf5YJj1']],
    ['https://unpkg.com/@babel/standalone@7.29.0/babel.min.js', ['babel.min.js', 'm08KidiNqLdpJqLq95G/LEi8Qvjl/xUYll3QILypMoQ65QorJ9Lvtp2RXYGBFj1y']],
  ]);
  for (const [url, [name, digest]] of vendor) {
    const body = fs.readFileSync(path.join(root, 'verification/vendor', name));
    if (crypto.createHash('sha384').update(body).digest('base64') !== digest) {
      throw new Error(`Canonical runtime integrity mismatch: ${name}`);
    }
    vendor.set(url, body);
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'sv-SE', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  const refused = [];
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET') {
        refused.push('non-GET');
        return route.abort();
      }
      if (vendor.has(url.href)) return route.fulfill({ headers: { 'Access-Control-Allow-Origin': origin }, contentType: 'application/javascript', body: vendor.get(url.href) });
      const relative = decodeURIComponent(url.pathname).replace(/^\//, '');
      if (url.origin !== origin || url.search || relative.split('/').includes('..') || !relative || relative.includes('\\')) {
        refused.push('noncanonical-resource');
        return route.abort();
      }
      try {
        const body = execFileSync('git', ['show', `${revision}:${prefix}${relative}`], { cwd: root, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
        const ext = path.extname(relative).toLowerCase();
        const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
        return route.fulfill({ contentType: types[ext] || 'application/octet-stream', body });
      } catch {
        errors.push('missing-canonical-resource');
        return route.abort();
      }
    });
    const page = await context.newPage();
    page.on('pageerror', () => errors.push('canonical-script-error'));
    require('./phase.cjs')('design-load');
    await page.goto(`${origin}/Verksamhetssystem.dc.html`, { waitUntil: 'networkidle', timeout: 60000 });
    require('./phase.cjs')('design-nav');
    // The static export starts on its demo role picker, before navigation exists.
    await page.getByRole('button', { name: 'Johan Ek · Ägare', exact: true }).click({ timeout: 15000 });
    await page.getByRole('button', { name: 'Jobb', exact: true }).click({ timeout: 45000 });
    require('./phase.cjs')('design-job');
    await page.getByPlaceholder('Sök jobb, kund eller anläggning', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    // The table shows title and customer. Only the selected record shows the project ID.
    const jobRow = page.getByRole('row', { name: /Byte av alla armaturer Skanska Sverige AB/ });
    await jobRow.click();
    await page.getByText('PRJ-2026-0184', { exact: true }).waitFor({ state: 'visible' });
    require('./phase.cjs')('design-reference');
    await page.getByRole('button',{name:'Projektering',exact:true}).click();
    await page.getByText('Steg 4 av 8 · Projektering',{exact:true}).waitFor({state:'visible'});
    const { expect } = require('@playwright/test');
    const add = page.getByRole('button',{name:'Nytt arbetspaket',exact:true});
    const frame = async () => {
      await expect(page.getByRole('heading',{name:'Arbetspaket',exact:true})).toBeVisible();
      await expect(add).toBeEnabled();
      await page.evaluate(async () => { await document.fonts.ready; });
      if (!await page.evaluate(() => document.fonts.check('14px Inter'))) throw Error('font');
      await add.evaluate(el => el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
      await expect(add).toBeInViewport();
      const png = await page.screenshot({type:'png',animations:'disabled',fullPage:false});
      if (errors.length || refused.length) throw Error('resource');
      return png;
    };
    const list = await frame();
    await page.setViewportSize({width:360,height:640});
    const smallList = await frame();
    return {list,smallList};

  } finally {
    await context.close();
  }
};
