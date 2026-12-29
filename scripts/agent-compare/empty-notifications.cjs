/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const registry=require('./scenarios.cjs');const fault=require('./read-fault.cjs');
const origin='http://127.0.0.1:3000';
module.exports=async function emptyNotifications(browser,fixture,view,viewport,images,observations){
 // This exact existing actor has one active Tenant-A membership and is not in
 // globalSetup's seeded notification-recipient cohort. No new identity or row.
 const actor=fixture.adminUserManagement?.sharedAccount;
 registry.uuid(actor?.id);
 if(![actor?.email,actor?.password].every(x=>typeof x==='string'&&x))throw Error('Empty fixture unavailable');
 let context,release;let blocked=false,signedIn=false;
 const observe=(id,value)=>{observations[view+id]=value?'PASSED':'OBSERVED';};
 try{
  context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
  context.setDefaultTimeout(20000);
  await context.route('**/*',async route=>{
   let allowed=false;
   try{const r=route.request(),u=new URL(r.url());allowed=['http://127.0.0.1:3000','http://127.0.0.1:54321','http://localhost:54321'].includes(u.origin)&&!u.username&&!u.password&&(!signedIn||['GET','HEAD'].includes(r.method()));}catch{/* Refuse. */}
   if(!allowed){blocked=true;await route.abort('blockedbyclient');}else await route.continue();
  });
  await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
  const page=await context.newPage();const {expect}=require('@playwright/test');
  await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
  await page.getByLabel('E-post',{exact:true}).fill(actor.email);await page.getByLabel('Lösenord',{exact:true}).fill(actor.password);
  await page.getByRole('button',{name:'Logga in',exact:true}).click();await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
  const center=page.getByRole('heading',{name:'Notiser',exact:true,level:1}).locator('xpath=..');
  const load=async()=>{await page.goto(origin+'/notifications',{waitUntil:'domcontentloaded'});await expect(page.getByTestId('tenant-context')).toHaveText(fixture.tenantA.name);};
  const empty=async()=>{await expect(center.getByText('Du har inga notiser ännu',{exact:true})).toBeVisible();await expect(center.locator('ul li')).toHaveCount(0);await expect(center.getByRole('alert')).toHaveCount(0);};
  const shot=async state=>{await page.evaluate(async()=>{await document.fonts.ready;});if(blocked)throw Error('Empty read boundary refused');images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});};
  await load();await empty();observe('emptyState',true);await shot('Empty');
  release=fault.arm('notifications',{adminA:actor,tenantA:fixture.tenantA},null);
  await load();await expect(center.getByRole('alert')).toHaveText('Notiser kunde inte hämtas. Försök igen.');
  const retry=center.getByRole('button',{name:'Försök hämta notiser igen',exact:true});
  const canRetry=await retry.isVisible();if(canRetry)await retry.scrollIntoViewIfNeeded();
  await shot('EmptyError');release();release=null;
  if(canRetry){
   await retry.focus();await retry.press('Enter');
   let recovered=true;try{await empty();}catch{recovered=false;}observe('emptyRetry',recovered);
   observe('emptyFocus',await page.evaluate(()=>document.activeElement!==document.body&&document.activeElement!==null));
   if(recovered){
    const bell=page.getByRole('button',{name:/^Notiser(?:,|$)/}).filter({visible:true}).first();const named=await bell.getAttribute('aria-label')==='Notiser';
    await bell.click();const drawer=page.getByRole('dialog',{name:'Notiser',exact:true});
    const zero=await drawer.getByText('Inga olästa notiser',{exact:true}).isVisible();
    observe('emptyBellFreshness',named&&zero&&await drawer.getByRole('alert').count()===0);await page.keyboard.press('Escape');
   }
  }else observe('emptyRetry',false);
  await shot('EmptyRecovered');
 }catch{throw Error('Empty notification comparison failed');}
 finally{try{if(release)release();}finally{if(context)await context.close();}}
};
