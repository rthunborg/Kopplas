/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS runner and offline Node tooling. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// Render the original export, not a reconstruction. All resources are fulfilled
// from the pinned repository or integrity-checked local runtime dependencies.
module.exports = async function captureDesign(browser) {
  const root = process.cwd();
  const revision = process.env.CANDIDATE;
  const registry = require('./scenarios.cjs');
  const recipe = registry.get(process.env.TARGET);
  if (!/^[a-f0-9]{40}$/.test(revision || '') || execFileSync('git',['rev-parse',revision+':docs/design/claude-design/v1/handoff'],{cwd:root,encoding:'utf8'}).trim() !== registry.TREE || execFileSync('git',['rev-parse',revision+':docs/design/claude-design/v1/handoff/Verksamhetssystem.dc.html'],{cwd:root,encoding:'utf8'}).trim() !== registry.DESIGN) throw Error('Canonical source pin mismatch');
  if (recipe.reference === 'none') { require('./phase.cjs')('design-none'); return {}; }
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
    if (!['legacy-crm','legacy-kalkyl'].includes(recipe.recipe)) {
      require('./phase.cjs')('design-nearest');
      const target = process.env.TARGET;
      const photoUpload = () => page.getByText('Bilder, PDF och mätfiler · läggs på anläggningen',{exact:true}).locator('..').getByText('Släpp filer här',{exact:true});
      if (recipe.reference === 'nearest-only') {
        await page.getByRole('button', {name:'\u00d6versikt',exact:true}).click();
        await page.getByText('3 kr\u00e4ver \u00e5tg\u00e4rd idag',{exact:true}).waitFor({state:'visible'});
      } else if (recipe.reference === 'nearest-controls-only') {
        await page.getByRole('button',{name:'Inst\u00e4llningar',exact:true}).click();
        await page.getByRole('button',{name:'Bjud in anv\u00e4ndare',exact:true}).click();
        await page.getByRole('dialog',{name:'Bjud in anv\u00e4ndare',exact:true}).waitFor({state:'visible'});
      } else if (recipe.reference === 'nearest-jobs-workspace') {
        await page.getByRole('button',{name:'Jobb',exact:true}).click({timeout:45000});
        await page.getByPlaceholder('Sök jobb, kund eller anläggning',{exact:true}).waitFor({state:'visible'});
        await page.getByRole('row',{name:/Byte av alla armaturer Skanska Sverige AB/}).click();
        await page.getByText('PRJ-2026-0184',{exact:true}).waitFor({state:'visible'});
      } else if (recipe.reference === 'nearest-job-conversion-controls') {
        // Existing inquiry form only. Never add, create, save or inject state.
        const nav=page.getByRole('button').filter({has:page.getByText('Förfrågningar',{exact:true})});
        if(await nav.count()!==1 || !/^Förfrågningar(?:\s*[0-9]{1,3})?$/.test((await nav.innerText()).trim()))throw Error('Nearest inquiry navigation refused');
        await nav.click();
        const form=page.locator('[data-fr-form="1"]');
        await form.waitFor({state:'visible'});
        await form.getByText('Kund',{exact:true}).waitFor({state:'visible'});
        await form.getByText('Ärende',{exact:true}).waitFor({state:'visible'});
        await form.getByText('Önskad start',{exact:true}).waitFor({state:'visible'});
        await form.getByText('Önskat slut',{exact:true}).waitFor({state:'visible'});
        await form.getByRole('button',{name:'Skapa jobb',exact:true}).waitFor({state:'visible'});
      } else if (recipe.reference === 'nearest-offer-controls') {
        await page.getByRole('button',{name:'Jobb',exact:true}).click({timeout:45000});
        await page.getByPlaceholder('Sök jobb, kund eller anläggning',{exact:true}).waitFor({state:'visible'});
        await page.getByRole('row',{name:/Byte av alla armaturer Skanska Sverige AB/}).click();
        await page.getByText('PRJ-2026-0184',{exact:true}).waitFor({state:'visible'});
        await page.getByRole('button',{name:'Offert',exact:true}).click();
        await page.getByText('Offertinställningar',{exact:true}).waitFor({state:'visible'});
      } else if (recipe.reference === 'nearest-document-upload') {
        await page.getByRole('button',{name:'Jobb',exact:true}).click({timeout:45000});
        await page.getByPlaceholder('Sök jobb, kund eller anläggning',{exact:true}).waitFor({state:'visible'});
        await page.getByRole('row',{name:/Byte av alla armaturer Skanska Sverige AB/}).click();
        await page.getByText('PRJ-2026-0184',{exact:true}).waitFor({state:'visible'});
        await page.getByRole('button',{name:'Dokumentering',exact:true}).click();
        await page.getByRole('tab',{name:'Foton och dokumentation 3',exact:true}).click();
        await photoUpload().waitFor({state:'visible'});
      } else throw Error('Unsupported canonical recipe');
      await page.evaluate(async()=>{await document.fonts.ready;});
      if (!await page.evaluate(()=>document.fonts.check('14px Inter')) || errors.length || refused.length) throw Error('Nearest reference refused');
      const result = {};
      for (const [view,size] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]) {
        await page.setViewportSize(size);
        if (target === 'notifications') await page.getByText('P\u00e5minnelser',{exact:true}).first().scrollIntoViewIfNeeded();
        else if(recipe.reference==='nearest-jobs-workspace')await page.getByText('PRJ-2026-0184',{exact:true}).scrollIntoViewIfNeeded();
        else if(recipe.reference==='nearest-job-conversion-controls'){
          const form=page.locator('[data-fr-form="1"]');
          const customer=form.getByText('Kund',{exact:true});await customer.scrollIntoViewIfNeeded();
          const {expect}=require('@playwright/test');await expect(customer).toBeInViewport();
          // Source order: Källa select first, existing-customer select second.
          await expect(form.locator('select').nth(1)).toBeInViewport();
        }
        else if(recipe.reference==='nearest-document-upload')await photoUpload().scrollIntoViewIfNeeded();
        else if(recipe.reference==='nearest-offer-controls')await page.getByText('Offertinställningar',{exact:true}).scrollIntoViewIfNeeded();
        else await page.getByRole('dialog',{name:'Bjud in anv\u00e4ndare',exact:true}).scrollIntoViewIfNeeded();
        result['design'+view+'Nearest'] = await page.screenshot({type:'png',fullPage:false,animations:'disabled'});
      }
      if (errors.length || refused.length) throw Error('Nearest reference refused');
      return result;
    } else if (process.env.TARGET === 'crm') {
      await page.getByRole('button', { name: 'Kunder', exact: true }).click({ timeout: 45000 });
      require('./phase.cjs')('design-search');
      await page.getByPlaceholder('Sök kund, anläggning eller adress', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
      require('./phase.cjs')('design-selected');
      await page.getByText('Skanska Sverige AB', { exact: true }).first().waitFor({ state: 'visible' });
      require('./phase.cjs')('design-fonts');
      await page.evaluate(async () => { await document.fonts.ready; });
      if (!await page.evaluate(() => document.fonts.check('14px Inter'))) throw new Error('Canonical Inter font unavailable');
      if (errors.length || refused.length) throw new Error(`Canonical render refused: ${errors.length} resource/script errors, ${refused.length} noncanonical requests`);
      require('./phase.cjs')('design-capture');
      const card = page.getByText(/^Kundkort\s*·\s*2 anläggningar$/i);
      const customer = page.getByText('Skanska Sverige AB', { exact: true }).last();
      const { expect } = require('@playwright/test');
      await expect(card).toBeInViewport();
      await expect(customer).toBeInViewport();
      const summary = await page.screenshot({ type: 'png', fullPage: false, animations: 'disabled' });
      // The export has no linked detail route. Compare its inline card at the same scroll anchor.
      require('./phase.cjs')('design-inline-card');
      await card.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await expect(customer).toBeInViewport();
      await expect(page.getByText('Grunduppgifter', { exact: true }).first()).toBeInViewport();
      const inlineCard = await page.screenshot({ type: 'png', fullPage: false, animations: 'disabled' });
      if (errors.length || refused.length) throw new Error('Canonical card capture refused');
      return { summary, inlineCard };
    } else if (recipe.recipe === 'legacy-kalkyl') {
      await page.getByRole('button', { name: 'Jobb', exact: true }).click({ timeout: 45000 });
      require('./phase.cjs')('design-job');
      await page.getByPlaceholder('Sök jobb, kund eller anläggning', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
      // The table shows title and customer. Only the selected record shows the project ID.
      const jobRow = page.getByRole('row', { name: /Byte av alla armaturer Skanska Sverige AB/ });
      await jobRow.click();
      await page.getByText('PRJ-2026-0184', { exact: true }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Kalkyl', exact: true }).click();
      require('./phase.cjs')('design-selected');
      await page.getByText('Steg 2 av 8 · Kalkyl', { exact: true }).waitFor({ state: 'visible' });
      await page.getByText('Byte av alla armaturer', { exact: true }).last().waitFor({ state: 'visible' });
      await page.getByText('Visa på offert', { exact: true }).first().waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Ny rad', exact: true }).first().waitFor({ state: 'visible' });
      require('./phase.cjs')('design-fonts');
      await page.evaluate(async () => { await document.fonts.ready; });
      if (!await page.evaluate(() => document.fonts.check('14px Inter'))) throw new Error('Canonical Inter font unavailable');
      if (errors.length || refused.length) throw new Error(`Canonical render refused: ${errors.length} resource/script errors, ${refused.length} noncanonical requests`);
      require('./phase.cjs')('design-grid');
      // Keep the first section and its rows in the frame, not the input documents.
      const header = page.getByText('Visa på offert', { exact: true }).first();
      await header.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const { expect } = require('@playwright/test');
      await expect(header).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Ny rad', exact: true }).first()).toBeInViewport();
      if (errors.length || refused.length) throw new Error('Canonical grid refused');
      require('./phase.cjs')('design-capture');
      return await page.screenshot({ type: 'png', fullPage: false, animations: 'disabled' });
    } else throw Error('Unsupported canonical recipe');
  } finally {
    await context.close();
  }
};
