/* eslint-disable @typescript-eslint/no-require-imports -- fixed read-only source regression. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '../../src/components/admin-users/UsersPage.tsx'), 'utf8');
const recipe = fs.readFileSync(path.join(__dirname, 'registered-app.cjs'), 'utf8');
test('held work-hours leave expects the actual directory heading without weakening route or tenant gates', () => {
  assert.match(app, /<h1 id="users-heading"[^>]*>Användare &amp; roller<\/h1>/);
  const start = recipe.indexOf('// Hold an ACTUAL same-origin authenticated GET response');
  const end = recipe.indexOf("await capture('Leave')", start);
  assert.ok(start >= 0 && end > start);
  const held = recipe.slice(start, end);
  assert.ok(held.includes("name:notification?'Kunder':'Användare & roller',exact:true,level:1"));
  assert.ok(!held.includes("name:notification?'Kunder':'Användare',exact:true,level:1"));
  assert.ok(held.includes("page.getByRole('link',{name:'Tillbaka till användare',exact:true}).click()"));
  assert.ok(held.includes("page.waitForURL(origin+(notification?'/customers':'/admin/users'),{timeout:5000})"));
  assert.ok(held.includes("page.getByTestId('tenant-context')).toHaveText(fixture.tenantA.name)"));
  assert.ok(held.includes("left&&new URL(page.url()).pathname===(notification?'/customers':'/admin/users')"));
  assert.ok(held.includes("if(end==='cancelled')observed('lateCancellation',left)"));
});
