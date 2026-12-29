/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const registry = require('./scenarios.cjs');
const fault = require('./read-fault.cjs');
const mark = require('./phase.cjs');
const origin = 'http://127.0.0.1:3000';
module.exports = async function captureRegistered(browser) {
 const target = process.env.TARGET;
 const recipe = registry.get(target);
 if (!['personal-notifications','membership-resource','read-page'].includes(recipe.recipe)) throw Error('UNVERIFIED_UNSUPPORTED_READ_RECIPE');
 const notification=recipe.recipe==='personal-notifications';
 const fixture = JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id); registry.uuid(fixture.tenantA?.id);
 registry.uuid(fixture.adminUserManagement?.resourceProfileMembershipId);
 registry.uuid(fixture.adminUserManagement?.deactivatedResourceProfileMembershipId);
 if (![fixture.adminA?.email,fixture.adminA?.password,fixture.tenantA?.name].every(x=>typeof x==='string'&&x.length>0)) throw Error('Registered fixture unavailable');
 const images = {};const observations=registry.observations();
 for (const [view, viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]) {
  let context; let release; let blocked=false; let signedIn=false;
  for(const id of notification?['unsentControls']:['filteredReset','emptyBellFreshness','emptyFocus','bellFreshness','bellFocus'])observations[view+id]='NOT_APPLICABLE';
  try {
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async route=>{
    let okay=false;
    try {const r=route.request(),u=new URL(r.url());okay=['http://127.0.0.1:3000','http://127.0.0.1:54321','http://localhost:54321'].includes(u.origin)&&!u.username&&!u.password&&(!signedIn||['GET','HEAD'].includes(r.method()));}catch{/* Refuse. */}
    if(!okay){blocked=true;await route.abort('blockedbyclient');}else await route.continue();
   });
   await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
   const page=await context.newPage();
   mark('registered-login');
   await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
   await page.getByLabel('E-post',{exact:true}).fill(fixture.adminA.email);
   await page.getByLabel('Lösenord',{exact:true}).fill(fixture.adminA.password);
   await page.getByRole('button',{name:'Logga in',exact:true}).click();
   await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
   const {expect}=require('@playwright/test');
   const route=registry.route(target,fixture);
   const failureRoute=notification?route:registry.route(target,fixture,true);
   async function load(url){await page.goto(origin+url,{waitUntil:'domcontentloaded'});const tenant=page.getByTestId('tenant-context');await expect(tenant).toHaveText(fixture.tenantA.name);observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';}
   async function capture(state){
    await page.evaluate(async()=>{await document.fonts.ready;});
    if(blocked)throw Error('Registered read boundary refused');
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   const observed=(id,okay)=>{observations[view+id]=okay?'PASSED':'OBSERVED';};
   async function fit(){observed('mobileFit',await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));}
   if(recipe.recipe==='read-page'){
    mark('registered-ordinary');await load(route);await expect(page.getByRole('heading',{name:recipe.heading,exact:true})).toBeVisible();
    observed('ordinaryState',true);await fit();await capture('Ordinary');continue;
   }
   async function ordinary(){
    if(notification){
     await expect(page.getByRole('heading',{name:'Notiser',exact:true,level:1})).toBeVisible();
     const center=page.getByRole('heading',{name:'Notiser',exact:true,level:1}).locator('xpath=..');
     await expect(center.getByLabel('Lässtatus',{exact:true})).toBeVisible();
     await expect(center.getByText('Uppföljning behöver hanteras 1',{exact:true})).toBeVisible();
    }else{
     const heading=page.getByRole('heading',{name:'Arbetstid och kapacitet',exact:true});
     await expect(heading).toBeVisible();await heading.scrollIntoViewIfNeeded();
     await expect(page.getByTestId('resource-profile-status')).toHaveText('Inaktiverad');
     await expect(page.locator('input[name="employmentPercentage"]')).toHaveValue('80');
     await expect(page.getByTestId('resource-weekday-1-start')).toHaveValue('07:00');
    }
   }
   mark('registered-ordinary');await load(route);await ordinary();observed('ordinaryState',true);await capture('Ordinary');
   mark('registered-empty');
   if(notification){
    await page.getByLabel('Lässtatus',{exact:true}).selectOption('read');
    await expect(page.getByText('Inga notiser matchar filtren.',{exact:true})).toBeVisible();
    await capture('FilteredEmpty');await page.getByRole('button',{name:'Rensa filter',exact:true}).click();
    observed('filteredReset',await page.getByLabel('Modul eller kategori',{exact:true}).evaluate(el=>el===document.activeElement));
   }else{
    await load(registry.route(target,fixture,true));
    const heading=page.getByRole('heading',{name:'Arbetstid och kapacitet',exact:true});await expect(heading).toBeVisible();await heading.scrollIntoViewIfNeeded();
    await expect(page.locator('input[name="employmentPercentage"]')).toHaveValue('');
    await expect(page.locator('input[name="existingSchedule"]')).toHaveValue('[]');
    observed('emptyState',true);observations[view+'emptyRetry']='NOT_APPLICABLE';await capture('Empty');
   }
   mark('registered-error');
   const membership=fixture.adminUserManagement.resourceProfileMembershipId;
   release=fault.arm(notification?'notifications':'work-hours',fixture,membership);
   await load(failureRoute);
   const error=notification?'Notiser kunde inte hämtas. Försök igen.':'Resursuppgifterna kunde inte läsas. Försök igen om en stund.';
   const retry=page.getByRole('button',{name:notification?'Försök hämta notiser igen':'Försök läsa arbetstid igen',exact:true});
   await expect(page.getByRole('alert').filter({hasText:error})).toBeVisible();observed('errorState',true);
   const hasRetry=await retry.isVisible();
   if(hasRetry)await retry.scrollIntoViewIfNeeded();
   await capture('Error');
   const reason=!notification?page.getByLabel('Orsak',{exact:true}):null;
   if(reason)await reason.fill('COMPARE_UNSENT_DRAFT');
   // The server emitted fixed evidence for a genuine scoped read denial. Clear
   // only that owned fault; recovery then uses the actual server/RLS read.
   release();release=null;
   mark('registered-retry');
   if(hasRetry){
    await retry.focus();await retry.press('Enter');
    let recovered=true;try{
     if(notification)await ordinary();
     else {
      await expect(page.getByRole('heading',{name:'Arbetstid och kapacitet',exact:true})).toBeVisible();
      await page.getByRole('heading',{name:'Arbetstid och kapacitet',exact:true}).scrollIntoViewIfNeeded();
      await expect(page.getByTestId('resource-profile-status')).toHaveText('Aktiv');
      await expect(page.locator('input[name="employmentPercentage"]')).toHaveValue('');
      await expect(page.locator('input[name="existingSchedule"]')).toHaveValue('[]');
     }
    }catch{recovered=false;}
    observed('recoveredState',recovered);
    if(!notification)observed('emptyRetry',recovered);
    observed('focus',await page.evaluate(()=>document.activeElement!==document.body&&document.activeElement!==null));
    if(reason)observed('unsentControls',await reason.inputValue()==='COMPARE_UNSENT_DRAFT');
    if(notification&&recovered){
     const bell=page.getByRole('button',{name:/^Notiser(?:,|$)/}).filter({visible:true}).first();
     const named=(await bell.getAttribute('aria-label'))==='Notiser, 9+ olästa notiser';
     await bell.click();const drawer=page.getByRole('dialog',{name:'Notiser',exact:true});
     const item=await drawer.getByText('Uppföljning behöver hanteras 1',{exact:true}).isVisible();
     observed('bellFreshness',named&&item&&await drawer.getByRole('alert').count()===0);
     await page.keyboard.press('Escape');observed('bellFocus',await bell.evaluate(el=>el===document.activeElement));
     observations[view+'unsentControls']='NOT_APPLICABLE';
    }else if(!notification)observations[view+'bellFreshness']='NOT_APPLICABLE';
   }else observed('recoveredState',false);
   await fit();await capture('Recovered');
   if(blocked||new URL(page.url()).pathname!==failureRoute)throw Error('Registered capture boundary refused');
   // Hold an ACTUAL same-origin authenticated GET response in memory. No body
   // is read/exported, no external redirects, no synthetic successful payload.
   release=fault.arm(notification?'notifications':'work-hours',fixture,membership);
   await load(failureRoute);await expect(page.getByRole('alert').filter({hasText:error})).toBeVisible();
   release();release=null;
   if(await retry.isVisible()){
    let releaseResponse;const ready=new Promise(resolve=>{releaseResponse=resolve;});
    let seen;const held=new Promise(resolve=>{seen=resolve;});let holdActive=true;
    let settle;const settled=new Promise(resolve=>{settle=resolve;});
    const handler=async routeObject=>{
     const request=routeObject.request();const url=new URL(request.url());
     const selected=notification?url.pathname==='/api/notifications':url.pathname===failureRoute&&request.headers().rsc==='1';
     if(!holdActive||request.method()!=='GET'||url.origin!==origin||!selected)return routeObject.fallback();
     holdActive=false;
     try{
      const response=await routeObject.fetch({maxRedirects:0});const reply=new URL(response.url());
      if(response.status()!==200||reply.origin!==origin||reply.pathname!==url.pathname){seen(false);await routeObject.fulfill({response});settle('unknown');return;}
      seen(true);await ready;
      try{await routeObject.fulfill({response});settle('fulfilled');}
      catch{settle(request.failure()?.errorText==='net::ERR_ABORTED'?'cancelled':'unknown');}
     }catch{seen(false);settle('unknown');}
    };
    await page.route('**/*',handler);
    try{
     await retry.click();
     let timer;const witnessed=await Promise.race([held,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),5000);})]);clearTimeout(timer);
     if(witnessed){
      let left=true;
      try{
       if(notification)await page.goto(origin+'/customers',{waitUntil:'domcontentloaded'});
       else await page.getByRole('link',{name:'Tillbaka till användare',exact:true}).click();
       await page.waitForURL(origin+(notification?'/customers':'/admin/users'),{timeout:5000});
       await expect(page.getByRole('heading',{name:notification?'Kunder':'Användare',exact:true,level:1})).toBeVisible({timeout:5000});
       await expect(page.getByTestId('tenant-context')).toHaveText(fixture.tenantA.name);
      }catch{left=false;}
      observed('leaveHeldRead',left);releaseResponse();
      let endTimer;const end=await Promise.race([settled,new Promise(resolve=>{endTimer=setTimeout(()=>resolve('unknown'),5000);})]);clearTimeout(endTimer);
      if(end==='fulfilled')observed('lateReplies',left&&new URL(page.url()).pathname===(notification?'/customers':'/admin/users'));
      if(end==='cancelled')observed('lateCancellation',left);
     }
    }finally{releaseResponse();await page.unroute('**/*',handler);}
   }
   if(blocked)throw Error('Registered read boundary refused');
   await capture('Leave');
  }catch{throw Error('Registered comparison capture failed');}
  finally{try{if(release)release();}finally{if(context)await context.close();}}
  if(notification)await require('./empty-notifications.cjs')(browser,fixture,view,viewport,images,observations);
 }
 return {images,observations};
};
