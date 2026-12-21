'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// Render the original export, not a reconstruction. All resources are fulfilled
// from the pinned repository or integrity-checked local runtime dependencies.
module.exports = async function captureDesign(browser) {
  const root = process.cwd();
  const revision = '023f56e1300634e5fc7fd771f55bda6c22751c4e';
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'sv-SE', reducedMotion: 'reduce', serviceWorkers: 'block' });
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
    const { expect } = require('@playwright/test');
    await page.getByRole('button',{name:'Planering',exact:true}).click();
    await page.getByRole('tab',{name:'Personer',exact:true}).click();
    require('./phase.cjs')('design-person');
    const cols = page.locator('[data-kanban] [data-kb-col]:not([data-kb-col="vakant"])');
    await cols.first().waitFor({state:'visible'});
    // Source 8056 and 8124: 06:00 origin, 44 px per hour, 15-minute snap.
    // Accept only an unobstructed person cell. Never click a booking or a hidden column.
    let point;
    for (const col of await cols.all()) {
      await col.evaluate(el => el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
      const hit = await col.evaluate(el => {
        if (!el.getAttribute('data-kb-col')) return null;
        const r = el.getBoundingClientRect();
        if (Math.abs(r.height-792)>2) return null;
        const x = r.x + r.width / 2, y = r.y + 8.5 * 44 + 4;
        for (let dy=0;dy<=39;dy+=3) {
          const at = document.elementFromPoint(x,y+dy);
          if (!at || at.closest('[data-kb-col]')!==el || at.closest('[data-kb-kort]')) return null;
        }
        return { x, y };
      });
      if (hit) { point=hit; break; }
    }
    if (!point) throw Error('no free column');
    await page.mouse.click(point.x,point.y);
    require('./phase.cjs')('design-dialog');
    const job=page.locator('select').filter({has:page.locator('option').filter({hasText:'Välj jobb'})});
    const card=page.locator('div').filter({has:job}).filter({has:page.getByText(/· 14:30–15:30$/)})
      .and(page.locator('div[style*="position: fixed"]'));
    await expect(card).toHaveCount(1);
    const selects=card.locator('select');
    await expect(selects).toHaveCount(2);
    const add=card.getByRole('button',{name:'Lägg in passet',exact:true});
    const shot=async () => {
      await expect(card).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      if (!await page.evaluate(() => document.fonts.check('14px Inter'))) throw Error('font');
      const png=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
      if(errors.length || refused.length) throw Error('resource');
      return png;
    };
    await expect(add).toHaveCount(0);
    const initial=await shot();
    await page.setViewportSize({width:360,height:640});
    const smallInitial=await shot();
    await page.setViewportSize({width:1440,height:1000});
    require('./phase.cjs')('design-ready');
    // Job changes reset Moment. Use a real option with a matching moment.
    const options=await selects.first().locator('option').count();
    for(let i=1;i<options;i++){
      await selects.first().selectOption({index:i});
      if (await selects.nth(1).locator('option').count()>1) break;
    }
    await selects.nth(1).selectOption({index:1});
    await expect(add).toBeEnabled();
    await expect(add).toBeInViewport({ratio:0.98});
    const ready=await shot();
    await page.setViewportSize({width:360,height:640});
    await expect(add).toBeVisible();
    const smallReady=await shot();
    return {initial,ready,smallInitial,smallReady};
  } finally {
    await context.close();
  }
};
