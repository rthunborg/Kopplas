/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';

// Used only for the two fixed Offerter read recipes. No post-login POST branch,
// action interception exception, fake response or server write is registered.
function offerRequestAllowed(url,method,signedIn){
 try{
  const u=new URL(url);
  return ['http://127.0.0.1:3000','http://127.0.0.1:54321','http://localhost:54321'].includes(u.origin)
   && !u.username && !u.password && (!signedIn||['GET','HEAD'].includes(method));
 }catch{return false;}
}
const fs = require('node:fs');
const path = require('node:path');
const registry = require('./scenarios.cjs');
const fault = require('./read-fault.cjs');
const mark = require('./phase.cjs');
const origin = 'http://127.0.0.1:3000';
function jobsRefreshRequestAllowed(url,method,headers,jobId){
 try{
  registry.uuid(jobId);
  const u=new URL(url),keys=[...u.searchParams.keys()].sort().join();
  return method==='GET' && u.origin===origin && !u.username && !u.password && !u.hash &&
   u.pathname==='/jobs/'+jobId && headers?.rsc==='1' && headers['next-router-prefetch']===undefined &&
   ['tab','_rsc,tab'].includes(keys) && u.searchParams.get('tab')==='overview' &&
   (!u.searchParams.has('_rsc') || /^[A-Za-z0-9_-]{1,128}$/.test(u.searchParams.get('_rsc')));
 }catch{return false;}
}
async function jobsBound(promise,ms){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Jobs read evidence unavailable')),ms);})]);}
 finally{clearTimeout(timer);}
}
async function captureJobsWorkspace(browser){
 const fixture=JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id);registry.uuid(fixture.tenantA?.id);
 for(const key of ['jobId','quoteId','sentVersionId'])registry.uuid(fixture.acceptedJob?.[key]);
 if(![fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name].every(x=>typeof x==='string'&&x.length>0))throw Error('Jobs fixture unavailable');
 const {expect}=require('@playwright/test');
 const jobId=fixture.acceptedJob.jobId,route=registry.route('jobs-workspace-read',fixture);
 const quoteHref='/quotes/'+fixture.acceptedJob.quoteId+'/versions/'+fixture.acceptedJob.sentVersionId;
 const images={},observations=registry.observations();
 for(const [view,viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]){
  let context,release;let blocked=false,signedIn=false;
  for(const key of ['emptyState','filteredReset','emptyRetry','emptyBellFreshness','emptyFocus','bellFreshness','bellFocus','unsentControls','leaveHeldRead'])observations[view+key]='NOT_APPLICABLE';
  try{
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async r=>{
    const request=r.request();
    if(!offerRequestAllowed(request.url(),request.method(),signedIn)){blocked=true;await r.abort('blockedbyclient');}
    else await r.continue();
   });
   await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
   const page=await context.newPage();
   mark('registered-login');await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
   await page.getByLabel('E-post',{exact:true}).fill(fixture.adminA.email);
   await page.getByLabel('Lösenord',{exact:true}).fill(fixture.adminA.password);
   await page.getByRole('button',{name:'Logga in',exact:true}).click();
   await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
   const tenant=page.getByTestId('tenant-context'),source=page.getByTestId('job-stage-quote');
   const error=page.getByRole('alert').filter({hasText:'Alla kopplingar kunde inte läsas.'});
   const retry=error.getByRole('button',{name:'Försök igen',exact:true});
   const tab=page.getByRole('tab',{name:'Arbetsorder',exact:true});
   async function boundary(expectedTab){
    const u=new URL(page.url());
    if(blocked||u.origin!==origin||u.pathname!=='/jobs/'+jobId||u.searchParams.get('tab')!==expectedTab)throw Error('Jobs read boundary refused');
    await expect(page.getByTestId('job-workspace')).toHaveCount(1);
    await expect(page.getByTestId('job-workspace-header').getByRole('heading',{level:1})).toBeVisible();
    await expect(tenant).toHaveText(fixture.tenantA.name);
   }
   async function recovered(expectedTab){
    await expect(error).toHaveCount(0);await expect(source).toHaveAttribute('href',quoteHref);
    await boundary(expectedTab);
   }
   async function capture(state,expectedTab){
    await page.evaluate(async()=>{await document.fonts.ready;});
    await page.getByTestId('job-workspace').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await boundary(expectedTab);await expect(page.getByTestId('job-workspace-header')).toBeInViewport();
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   async function failedRead(){
    release=fault.armJobs(fixture);
    await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    await expect(error).toHaveCount(1);await expect(retry).toBeVisible();
    await expect(source).toHaveAttribute('aria-disabled','true');await boundary('overview');
    // Must authenticate an actual exact hit before disarming, never an inferred error.
    const disarm=release;release=null;disarm();
   }
   mark('jobs-ordinary');await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   await recovered('overview');observations[view+'ordinaryState']='PASSED';
   observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';await capture('Ordinary','overview');
   mark('jobs-source-error');await failedRead();observations[view+'errorState']='PASSED';await capture('Error','overview');
   mark('jobs-native-retry');
   const responsePromise=page.waitForResponse(r=>jobsRefreshRequestAllowed(r.request().url(),r.request().method(),r.request().headers(),jobId),{timeout:10000});
   // Attach a rejection handler before the keyboard action; retain the same promise.
   responsePromise.catch(()=>{});
   await retry.focus();await expect(retry).toBeFocused();observations[view+'focus']='PASSED';
   await page.keyboard.press('Enter');
   const response=await responsePromise;
   if(response.status()!==200||await response.finished()!==null)throw Error('Jobs native retry unavailable');
   await recovered('overview');observations[view+'recoveredState']='PASSED';await capture('Recovered','overview');
   await failedRead();
   let allowResponse,witness,terminal;
   const ready=new Promise(resolve=>{allowResponse=resolve;});
   const held=new Promise(resolve=>{witness=resolve;});
   const settled=new Promise(resolve=>{terminal=resolve;});
   let holdOpen=true,started=false;
   const handler=async r=>{
    const request=r.request();
    if(!holdOpen||!jobsRefreshRequestAllowed(request.url(),request.method(),request.headers(),jobId))return r.fallback();
    holdOpen=false;started=true;let actual;
    try{
     actual=await r.fetch({maxRedirects:0,timeout:10000});
     const reply=new URL(actual.url()),sent=new URL(request.url());
     if(actual.status()!==200||reply.href!==sent.href)throw Error('Jobs held response unavailable');
     witness(true);await ready;
     await r.fulfill({response:actual});await actual.dispose();actual=null;terminal('fulfilled');
    }catch{
     witness(false);try{await r.abort('blockedbyclient');}catch{/* Unknown delivery is never passed. */}
     try{if(actual)await actual.dispose();}catch{/* No closure credit on a failed disposal. */}finally{terminal('unknown');}
    }
   };
   await page.route('**/*',handler);
   try{
    mark('jobs-held-get');await retry.focus();await expect(retry).toBeFocused();await page.keyboard.press('Enter');
    if(await jobsBound(held,10000)!==true)throw Error('Jobs held read not observed');
    await expect(retry).toHaveAttribute('aria-disabled','true');
    mark('jobs-pending-tab');await tab.click();await expect(tab).toHaveAttribute('aria-selected','true');
    await boundary('work-orders');await capture('PendingTab','work-orders');
    allowResponse();
    if(await jobsBound(settled,12000)!=='fulfilled')throw Error('Jobs held read not settled');
    await recovered('work-orders');await expect(tab).toHaveAttribute('aria-selected','true');
    observations[view+'lateReplies']='PASSED';
    mark('jobs-settled-tab');await capture('SettledTab','work-orders');
   }finally{
    holdOpen=false;allowResponse();
    // Do not unroute or close the context while our selected handler is pending.
    try{if(started&&await jobsBound(settled,12000)!=='fulfilled')throw Error('Jobs held read closure unknown');}
    finally{await page.unroute('**/*',handler);}
   }
   observations[view+'mobileFit']=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)?'PASSED':'OBSERVED';
   if(blocked)throw Error('Jobs read boundary refused');
  }catch{throw Error('Jobs comparison capture failed');}
  finally{try{if(release)release();}finally{if(context)await context.close();}}
 }
 return {images,observations};
}

function jobOptionsRefreshAllowed(url,method,headers){
 try{
  const u=new URL(url),keys=[...u.searchParams.keys()].sort().join();
  return method==='GET' && u.origin===origin && !u.username && !u.password && !u.hash && u.pathname==='/jobs' &&
   headers?.rsc==='1' && headers['next-router-prefetch']===undefined && ['create','_rsc,create'].includes(keys) &&
   u.searchParams.get('create')==='1' && (!u.searchParams.has('_rsc') || /^[A-Za-z0-9_-]{1,128}$/.test(u.searchParams.get('_rsc')));
 }catch{return false;}
}
async function captureJobOptions(browser){
 const fixture=JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id);registry.uuid(fixture.tenantA?.id);
 registry.uuid(fixture.crm?.company?.id);registry.uuid(fixture.acceptedJob?.jobId);
 if(![fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name].every(x=>typeof x==='string'&&x.length>0))throw Error('Jobs options fixture unavailable');
 const {expect}=require('@playwright/test');
 const images={},observations=registry.observations(),readRoute=registry.route('jobs-options-read',fixture);
 for(const [view,viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]){
  let context,release;let blocked=false,signedIn=false;
  for(const key of ['emptyState','filteredReset','emptyRetry','emptyBellFreshness','emptyFocus','bellFreshness','bellFocus','lateReplies','lateCancellation','leaveHeldRead'])observations[view+key]='NOT_APPLICABLE';
  try{
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async r=>{
    const request=r.request();
    if(!offerRequestAllowed(request.url(),request.method(),signedIn)){blocked=true;await r.abort('blockedbyclient');}
    else await r.continue();
   });
   await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
   const page=await context.newPage();
   mark('registered-login');await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
   await page.getByLabel('E-post',{exact:true}).fill(fixture.adminA.email);
   await page.getByLabel('Lösenord',{exact:true}).fill(fixture.adminA.password);
   await page.getByRole('button',{name:'Logga in',exact:true}).click();
   await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
   const form=page.getByTestId('new-job-form'),tenant=page.getByTestId('tenant-context');
   const error=form.getByTestId('new-job-options-error');
   const title=form.getByLabel('Titel',{exact:true}),customer=form.locator('select[name="customer_id"]');
   const save=form.getByRole('button',{name:'Skapa jobb',exact:true});
   const retry=form.getByRole('button',{name:'Försök läsa jobbval igen',exact:true});
   async function boundary(){
    const u=new URL(page.url());
    if(blocked||u.origin!==origin||u.pathname!=='/jobs'||u.searchParams.toString()!=='create=1')throw Error('Jobs options read boundary refused');
    await expect(tenant).toHaveText(fixture.tenantA.name);
    await expect(page.getByTestId('job-list-error')).toHaveCount(0);
    await expect(page.getByTestId('job-list').locator('a[data-testid="job-row"][href="/jobs/'+fixture.acceptedJob.jobId+'"]')).toBeVisible();
    await expect(form).toHaveCount(1);
   }
   async function capture(state){
    await page.evaluate(async()=>{await document.fonts.ready;});await boundary();
    await form.scrollIntoViewIfNeeded();
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   mark('job-options-ordinary');await page.goto(origin+readRoute,{waitUntil:'domcontentloaded'});
   await boundary();await expect(error).toHaveCount(0);
   await expect(customer.locator('option[value="'+fixture.crm.company.id+'"]')).toHaveCount(1);
   observations[view+'ordinaryState']='PASSED';observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';await capture('Ordinary');
   mark('job-options-error');release=fault.armJobOptions(fixture);
   await page.goto(origin+readRoute,{waitUntil:'domcontentloaded'});await boundary();
   await expect(error).toHaveText('Kunderna kunde inte läsas.');await expect(customer).toHaveCount(0);
   await expect(save).toBeDisabled();await expect(retry).toBeVisible();
   observations[view+'errorState']='PASSED';await capture('Error');
   // This is the simple create form: its title remains editable while options
   // are unknown. No card fieldset, save action or browser POST is exercised.
   await title.fill('COMPARE UNSENT JOB TITLE');await expect(title).toHaveValue('COMPARE UNSENT JOB TITLE');
   await expect(save).toBeDisabled();await capture('UnsentDraft');
   const disarm=release;release=null;disarm();
   mark('job-options-native-retry');
   const responsePromise=page.waitForResponse(r=>jobOptionsRefreshAllowed(r.request().url(),r.request().method(),r.request().headers()),{timeout:10000});
   responsePromise.catch(()=>{});
   await retry.focus();await expect(retry).toBeFocused();observations[view+'focus']='PASSED';
   await page.keyboard.press('Enter');
   const response=await responsePromise;
   if(response.status()!==200||await response.finished()!==null)throw Error('Jobs options native retry unavailable');
   await expect(error).toHaveCount(0);await expect(retry).toHaveCount(0);
   await expect(customer.locator('option[value="'+fixture.crm.company.id+'"]')).toHaveCount(1);
   await expect(customer).toBeEnabled();await customer.selectOption(fixture.crm.company.id);
   await expect(customer).toHaveValue(fixture.crm.company.id);await expect(title).toHaveValue('COMPARE UNSENT JOB TITLE');
   await boundary();observations[view+'recoveredState']='PASSED';observations[view+'unsentControls']='PASSED';
   mark('job-options-recovered');await capture('Recovered');
   observations[view+'mobileFit']=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)?'PASSED':'OBSERVED';
   if(blocked)throw Error('Jobs options read boundary refused');
  }catch{throw Error('Jobs options comparison capture failed');}
  finally{try{if(release)release();}finally{if(context)await context.close();}}
 }
 return {images,observations};
}

async function captureOffers(browser,target){
 if(!['offers','offer-follow-up'].includes(target))throw Error('UNVERIFIED_OFFER_RECIPE');
 const fixture=JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id);registry.uuid(fixture.tenantA?.id);
 registry.uuid(fixture.followUpQuote?.id);registry.uuid(fixture.followUpQuote?.sentVersionId);
 if(![fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name].every(x=>typeof x==='string'&&x.length>0))throw Error('Offer fixture unavailable');
 const {expect}=require('@playwright/test');
 const observations=registry.observations(),images={};
 for(const [view,viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]){
  let context;let blocked=false,signedIn=false;
  for(const key of ['emptyBellFreshness','emptyFocus','bellFreshness','bellFocus','lateReplies','lateCancellation','leaveHeldRead'])observations[view+key]='NOT_APPLICABLE';
  if(target==='offers')observations[view+'unsentControls']='NOT_APPLICABLE';
  try{
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(!offerRequestAllowed(request.url(),request.method(),signedIn)){blocked=true;await route.abort('blockedbyclient');}
    else await route.continue();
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
   await page.goto(origin+registry.route(target,fixture),{waitUntil:'domcontentloaded'});
   const tenant=page.getByTestId('tenant-context');await expect(tenant).toHaveText(fixture.tenantA.name);
   observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';
   async function capture(state){
    await page.evaluate(async()=>{await document.fonts.ready;});
    if(blocked)throw Error('Offer read boundary refused');
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   mark('registered-ordinary');
   if(target==='offers'){
    await expect(page.getByRole('heading',{name:'Offerter',exact:true,level:1})).toBeVisible();
    const rows=page.getByTestId('quote-list-row');
    await expect(rows.first()).toBeVisible();
    await expect(page.locator('a[href="/quotes/'+fixture.followUpQuote.id+'"]')).toBeVisible();
    observations[view+'ordinaryState']='PASSED';await capture('Ordinary');
    await page.getByTestId('quote-status-filter').selectOption('draft');
    await page.getByTestId('quote-filter-overdue-follow-up').click();
    await expect(page.getByTestId('quote-list-empty')).toHaveText('Inga offerter matchar de valda filtren.');
    await expect(rows).toHaveCount(0);await capture('FilteredEmpty');
    mark('offers-filter-reset');
    await page.getByRole('button',{name:'Rensa filter',exact:true}).focus();
    await page.keyboard.press('Enter');
    const status=page.getByTestId('quote-status-filter');
    await expect(status).toHaveValue('');
    await expect(page.getByTestId('quote-filter-overdue-follow-up')).toHaveAttribute('aria-pressed','false');
    await expect(rows.first()).toBeVisible();await expect(page.getByTestId('quote-list-empty')).toHaveCount(0);
    observations[view+'filteredReset']=await status.evaluate(el=>el===document.activeElement)?'PASSED':'OBSERVED';
    await capture('FilterReset');
   }else{
    mark('offers-unsent-dialog');
    const open=page.getByTestId('plan-follow-up-open');await expect(open).toBeVisible();await open.click();
    const dialog=page.getByRole('dialog',{name:'Planera uppföljning',exact:true});await expect(dialog).toBeVisible();
    const form=dialog.getByTestId('plan-follow-up-form');
    await expect(form.locator('input[name="quote_id"]')).toHaveValue(fixture.followUpQuote.id);
    await expect(form.locator('input[name="quote_version_id"]')).toHaveValue(fixture.followUpQuote.sentVersionId);
    const note=dialog.getByTestId('plan-follow-up-note'),date=dialog.getByTestId('plan-follow-up-due-date');
    await expect(note).toHaveValue('');await expect(date).toHaveValue('');
    await expect(dialog.getByTestId('plan-follow-up-confirm')).toBeDisabled();
    observations[view+'ordinaryState']='PASSED';await capture('Dialog');
    const today=await date.getAttribute('min');if(!/^\d{4}-\d{2}-\d{2}$/.test(today||''))throw Error('Offer date boundary unavailable');
    await date.fill(today);await note.fill('COMPARE UNSENT FOLLOW-UP NOTE');
    await expect(dialog.getByTestId('plan-follow-up-confirm')).toBeEnabled();
    await expect(note).toHaveValue('COMPARE UNSENT FOLLOW-UP NOTE');
    observations[view+'unsentControls']='PASSED';await capture('UnsentDraft');
    // Deliberately never submit. Pending/error/success/persistence remain
    // UNVERIFIED; even an accidental POST would be aborted by the global guard.
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
    observations[view+'focus']=await open.evaluate(el=>el===document.activeElement)?'PASSED':'OBSERVED';
   }
   observations[view+'mobileFit']=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)?'PASSED':'OBSERVED';
   if(blocked)throw Error('Offer read boundary refused');
  }finally{if(context)await context.close();}
 }
 return {images,observations};
}
async function captureDocumentHours(browser,target){
 if(!['document-owner-read','person-schedule-draft'].includes(target))throw Error('UNVERIFIED_DOCUMENT_HOURS_RECIPE');
 const documentRead=target==='document-owner-read';
 const fixture=JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id);registry.uuid(fixture.tenantA?.id);
 if(documentRead)registry.uuid(fixture.crm?.company?.id);
 else{registry.uuid(fixture.adminUserManagement?.resourceProfileMembershipId);registry.uuid(fixture.workRole?.id);}
 if(![fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name].every(x=>typeof x==='string'&&x.length>0))throw Error('Document hours fixture unavailable');
 const {expect}=require('@playwright/test');
 const images={},observations=registry.observations();
 for(const [view,viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]){
  let context;let blocked=false,signedIn=false;
  const documentStep=step=>mark('document-'+(view==='Desktop'?'desktop':'mobile')+'-'+step);
  for(const key of ['emptyBellFreshness','emptyFocus','bellFreshness','bellFocus','lateReplies','lateCancellation','leaveHeldRead','filteredReset','emptyRetry'])observations[view+key]='NOT_APPLICABLE';
  if(documentRead)observations[view+'unsentControls']='NOT_APPLICABLE';
  try{
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(!offerRequestAllowed(request.url(),request.method(),signedIn)){blocked=true;await route.abort('blockedbyclient');}
    else await route.continue();
   });
   await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
   const page=await context.newPage();
   mark('registered-login');await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
   await page.getByLabel('E-post',{exact:true}).fill(fixture.adminA.email);
   await page.getByLabel('Lösenord',{exact:true}).fill(fixture.adminA.password);
   await page.getByRole('button',{name:'Logga in',exact:true}).click();
   await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
   await page.goto(origin+registry.route(target,fixture),{waitUntil:'domcontentloaded'});
   const tenant=page.getByTestId('tenant-context');await expect(tenant).toHaveText(fixture.tenantA.name);
   observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';
   async function capture(state){
    const documentCapture={OwnerOptions:'owner-options',ReadError:'read-error',RepeatedFailure:'repeated-failure'}[state];
    if(documentRead)documentStep(documentCapture+'-fonts');
    await page.evaluate(async()=>{await document.fonts.ready;});
    if(documentRead)documentStep(documentCapture+'-boundary');
    if(blocked)throw Error('Document hours read boundary refused');
    if(documentRead)documentStep(documentCapture+'-image');
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   if(documentRead){
    mark('document-owner-read');
    documentStep('heading');
    await expect(page.getByRole('heading',{name:'Dokument',exact:true,level:1})).toBeVisible();
    documentStep('ordinary-hydration');
    await page.waitForFunction(()=>{const el=document.querySelector('[data-testid="upload-file-button"]');return el&&Object.keys(el).some(key=>key.startsWith('__react'));});
    documentStep('ordinary-open');
    await page.getByTestId('upload-file-button').click();
    const owner=page.getByTestId('file-index-upload-owner');
    documentStep('owner-option');
    await expect(owner.locator('option[value="'+fixture.crm.company.id+'"]')).toHaveCount(1);
    // Loaded owners enable submit; no file is selected or submitted in this read recipe.
    documentStep('submit-enabled');
    await expect(page.getByTestId('file-index-upload-submit')).toBeEnabled();
    documentStep('input-empty');
    await expect(page.getByTestId('file-index-upload-input')).toHaveValue('');
    documentStep('owner-scroll');
    observations[view+'ordinaryState']='PASSED';await owner.scrollIntoViewIfNeeded();await capture('OwnerOptions');
    // Natural validation failure from the exact already-covered malformed cursor.
    // No fabricated backend reply or fault category; no file is picked or opened.
    documentStep('malformed-navigation');
    await page.goto(origin+'/files?cursor=malformed',{waitUntil:'domcontentloaded'});
    documentStep('malformed-error');
    await expect(page.getByTestId('file-index-error')).toBeVisible();
    documentStep('malformed-hydration');
    await page.waitForFunction(()=>{const el=document.querySelector('[data-testid="upload-file-button"]');return el&&Object.keys(el).some(key=>key.startsWith('__react'));});
    documentStep('malformed-open');
    await page.getByTestId('upload-file-button').click();
    const retry=page.getByTestId('file-index-upload-options-retry');
    documentStep('retry-label');
    await expect(retry).toHaveText('Läs in ägarlistorna igen');
    documentStep('page-retry-unique');
    await expect(page.getByRole('button',{name:'Försök igen',exact:true})).toHaveCount(1);
    documentStep('options-error');
    await expect(page.getByTestId('file-index-upload-options-error')).toBeVisible();
    documentStep('submit-disabled');
    await expect(page.getByTestId('file-index-upload-submit')).toBeDisabled();
    documentStep('empty-hint-absent');
    await expect(page.getByTestId('file-index-upload-empty-hint')).toHaveCount(0);
    documentStep('retry-scroll');
    observations[view+'errorState']='PASSED';await retry.scrollIntoViewIfNeeded();await capture('ReadError');
    const exactRead=request=>{
     const u=new URL(request.url()),headers=request.headers();
     return request.method()==='GET'&&u.origin===origin&&u.pathname==='/files'&&u.searchParams.get('cursor')==='malformed'&&headers.rsc==='1'&&!headers['next-router-prefetch'];
    };
    documentStep('retry-observer');
    const completed=page.waitForResponse(response=>exactRead(response.request()));
    // Keep an action/focus failure from leaving an unobserved rejection on close;
    // the actual awaited promise still refuses if the GET does not settle.
    void completed.catch(()=>{});
    documentStep('retry-action');
    await retry.focus();await page.keyboard.press('Enter');
    documentStep('retry-get');
    const response=await completed;if(!response.ok()||await response.finished())throw Error('Document owner read response unsettled');
    documentStep('retry-ui-enabled');
    await expect(retry).toHaveAttribute('aria-disabled','false');
    documentStep('retry-ui-error');
    await expect(page.getByTestId('file-index-upload-options-error')).toBeVisible();
    documentStep('retry-ui-disabled');
    await expect(page.getByTestId('file-index-upload-submit')).toBeDisabled();
    documentStep('retry-focus');
    observations[view+'focus']=await retry.evaluate(el=>el===document.activeElement)?'PASSED':'OBSERVED';
    await capture('RepeatedFailure');
    // Deliberately do not clear cursor: that changes the authority key/remounts.
    // No recovery, pending, selected-File retention or owner success is claimed.
   }else{
    mark('schedule-local-draft');
    const panel=page.locator('section[aria-labelledby="resource-schedule-heading"]');
    await expect(panel.getByRole('heading',{name:'Arbetstid och kapacitet',exact:true})).toBeVisible();
    await expect(panel.getByTestId('resource-profile-status')).toHaveText('Aktiv');
    await expect(panel.locator('input[name="membershipId"]')).toHaveValue(fixture.adminUserManagement.resourceProfileMembershipId);
    await expect(panel.locator('input[name="employmentPercentage"]')).toHaveValue('');
    await expect(panel.getByTestId('resource-save-status')).toHaveCount(0);
    await panel.scrollIntoViewIfNeeded();observations[view+'ordinaryState']='PASSED';await capture('Schedule');
    const role=panel.getByTestId('resource-default-work-role');
    await expect(role.locator('option[value="'+fixture.workRole.id+'"]')).toHaveCount(1);
    await panel.locator('input[name="employmentPercentage"]').fill('90');
    await role.selectOption(fixture.workRole.id);
    await expect(panel.getByTestId('resource-unsaved-status')).toHaveText('Du har osparade ändringar.');
    await expect(panel.getByTestId('resource-save-status')).toHaveCount(0);
    await expect(panel.getByTestId('resource-save-error')).toHaveCount(0);
    await expect(role).toHaveValue(fixture.workRole.id);
    await expect(panel.locator('input[name="employmentPercentage"]')).toHaveValue('90');
    observations[view+'unsentControls']='PASSED';await role.scrollIntoViewIfNeeded();await capture('UnsentDraft');
    // No #240 retry selector and no submit, simulated pending, save or action.
   }
   observations[view+'mobileFit']=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)?'PASSED':'OBSERVED';
   if(blocked)throw Error('Document hours read boundary refused');
  }finally{if(context)await context.close();}
 }
 return {images,observations};
}

async function captureUsersDirectory(browser) {
 const fixture=JSON.parse(fs.readFileSync(path.join(process.cwd(),'tests/e2e/.auth/fixture.json'),'utf8'));
 registry.uuid(fixture.adminA?.id);registry.uuid(fixture.tenantA?.id);
 const membership=registry.uuid(fixture.adminUserManagement?.resourceProfileMembershipId);
 if(![fixture.adminA.email,fixture.adminA.password,fixture.tenantA.name].every(x=>typeof x==='string'&&x.length>0))throw Error('Users fixture unavailable');
 const {expect}=require('@playwright/test');
 const images={},observations=registry.observations();
 for(const [view,viewport] of [['Desktop',registry.dimensions('Desktop')],['Mobile',registry.dimensions('Mobile')]]) {
  let context,release;let blocked=false,signedIn=false;
  for(const key of ['filteredReset','emptyBellFreshness','emptyFocus','bellFreshness','bellFocus'])observations[view+key]='NOT_APPLICABLE';
  try {
   context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'sv-SE',timezoneId:'Europe/Stockholm',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
   context.setDefaultTimeout(20000);
   await context.route('**/*',async route=>{
    const request=route.request();
    if(!offerRequestAllowed(request.url(),request.method(),signedIn)){blocked=true;await route.abort('blockedbyclient');}
    else await route.continue();
   });
   await context.routeWebSocket('**/*',socket=>{blocked=true;socket.close();});
   const page=await context.newPage();
   mark('registered-login');await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='Logga in'&&Object.keys(el).some(key=>key.startsWith('__react'))));
   await page.getByLabel('E-post',{exact:true}).fill(fixture.adminA.email);
   await page.getByLabel('L\u00f6senord',{exact:true}).fill(fixture.adminA.password);
   await page.getByRole('button',{name:'Logga in',exact:true}).click();
   await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');signedIn=true;
   const route=registry.route('users-directory',fixture);
   async function load(){
    await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    const tenant=page.getByTestId('tenant-context');await expect(tenant).toHaveText(fixture.tenantA.name);
    await expect(section).toHaveCount(1);await expect(section).toBeVisible();
    await expect(section.getByRole('heading',{name:'Anv\u00e4ndare & roller',exact:true,level:1})).toBeVisible();
    observations[view+'tenantCue']=await tenant.isVisible()?'PASSED':'OBSERVED';
   }
   const section=page.locator('section[aria-labelledby="users-heading"]');
   const row=section.locator('li').filter({has:page.locator('a[href="/admin/users/'+membership+'"]')});
   const roles=section.getByRole('tab',{name:'Roller',exact:true});
   const users=section.getByRole('tab',{name:'Anv\u00e4ndare',exact:true});
   const error=section.getByRole('alert');
   async function ordinary(){
    await expect(users).toHaveAttribute('aria-selected','true');await expect(row).toHaveCount(1);
    await expect(row.locator(':scope > span')).toHaveText(/^active \u00b7 [a-z_]+(?:, [a-z_]+)*$/);
    await expect(error).toHaveCount(0);await row.scrollIntoViewIfNeeded();
   }
   async function capture(state){
    await page.evaluate(async()=>{await document.fonts.ready;});
    if(blocked||new URL(page.url()).origin!==origin||new URL(page.url()).pathname!==route)throw Error('Users read boundary refused');
    observations[view+'mobileFit']=await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)?'PASSED':'OBSERVED';
    images['app'+view+state]=await page.screenshot({type:'png',animations:'disabled',fullPage:false});
   }
   mark('registered-ordinary');await load();await ordinary();observations[view+'ordinaryState']='PASSED';await capture('Ordinary');
   await roles.click();await expect(roles).toHaveAttribute('aria-selected','true');
   const admin=section.getByRole('heading',{name:'F\u00f6retagsadmin',exact:true}).locator('..');
   await expect(admin.getByText(/^Aktiva medlemmar: [0-9]+$/)).toBeVisible();await admin.scrollIntoViewIfNeeded();await capture('Roles');
   await users.click();await ordinary();
   release=fault.arm('users-directory',fixture,null);
   mark('registered-error');await load();
   await expect(error).toHaveText('Anv\u00e4ndarna kunde inte l\u00e4sas. F\u00f6rs\u00f6k igen om en stund.');
   const retry=section.getByRole('button',{name:'F\u00f6rs\u00f6k igen',exact:true});
   await expect(retry).toBeEnabled();await retry.scrollIntoViewIfNeeded();observations[view+'errorState']='PASSED';await capture('Error');
   release();release=null; // Requires exact owned hit before any real recovery.
   await retry.focus();
   const response=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===route&&r.ok());
   mark('registered-retry');await retry.press('Enter');if(await (await response).finished())throw Error('Users recovery unsettled');
   await ordinary();await expect(page.getByTestId('tenant-context')).toHaveText(fixture.tenantA.name);
   observations[view+'recoveredState']='PASSED';
   observations[view+'focus']=await page.evaluate(()=>document.activeElement!==document.body)?'PASSED':'OBSERVED';
   await capture('Recovered');
  } finally {try{if(release)release();}finally{if(context)await context.close();}}
 }
 return {images,observations};
}

module.exports = async function captureRegistered(browser) {
 const target = process.env.TARGET;
 const recipe = registry.get(target);
 if (!['personal-notifications','membership-resource','offerter-read','document-owner-read','person-schedule-draft','users-directory','jobs-options-read','jobs-workspace-read','read-page'].includes(recipe.recipe)) throw Error('UNVERIFIED_UNSUPPORTED_READ_RECIPE');
 if(recipe.recipe==='jobs-options-read')return captureJobOptions(browser);
 if(recipe.recipe==='jobs-workspace-read')return captureJobsWorkspace(browser);
 if(recipe.recipe==='users-directory')return captureUsersDirectory(browser);
 if(recipe.recipe==='offerter-read')return captureOffers(browser,target);
 if(['document-owner-read','person-schedule-draft'].includes(recipe.recipe))return captureDocumentHours(browser,target);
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
       await expect(page.getByRole('heading',{name:notification?'Kunder':'Användare & roller',exact:true,level:1})).toBeVisible({timeout:5000});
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
module.exports.offerRequestAllowed=offerRequestAllowed;

module.exports.jobOptionsRefreshAllowed=jobOptionsRefreshAllowed;

module.exports.jobsRefreshRequestAllowed=jobsRefreshRequestAllowed;
