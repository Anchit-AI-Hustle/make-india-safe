// Walks through the running app in a real browser, then opens every page at phone, tablet and desktop size.
// Start the server on an empty database with MIS_SETUP_CODE=local-setup-code-123, then: node tests/browser.js [address] [picture folder]
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const B=process.argv[2]||'http://127.0.0.1:8000', OUT=process.argv[3]||'browser-pictures', STREET=path.join(__dirname,'fixtures/street.jpg'); fs.mkdirSync(OUT,{recursive:true});
let failed=0;const fail=(...a)=>{failed=1;console.log('FAILED',...a)};
const errs=[], log=(...a)=>console.log(...a);
(async()=>{
 const br=await chromium.launch(); 
 const mk=async(w,h,opt={})=>{const c=await br.newContext({viewport:{width:w,height:h},geolocation:{latitude:28.6129,longitude:77.2295},permissions:['geolocation'],serviceWorkers:'block',...opt});const p=await c.newPage();
  await c.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')}));
  p.on('console',m=>{if(m.type()==='error')errs.push([p.url(),m.text()])});p.on('pageerror',e=>errs.push([p.url(),'PAGEERROR '+e.message]));p.setDefaultTimeout(9000);return p;};
 const go=async(p,r)=>{await p.goto(B+'/#/'+r);await p.waitForFunction(()=>document.querySelector('h1')&&!document.querySelector('main[aria-busy]'));};
 const F=(p,n)=>p.locator(`form[data-form="${n}"]`);
 const send=async(p,n)=>{await F(p,n).locator('button[type=submit]').click();};
 const fill=async(p,n,v)=>{for(const[k,x]of Object.entries(v)){const e=F(p,n).locator(`[name="${k}"]`);const t=await e.evaluate(e=>e.tagName+':'+e.type);if(t.startsWith('SELECT'))await e.selectOption(x);else if(t.endsWith('checkbox'))await e.setChecked(x);else if(t.endsWith(':file'))await e.setInputFiles(x);else await e.fill(String(x));}};
 const done=async(p,n)=>{await F(p,n).waitFor({state:'detached'});};
 let step='';const S=s=>{step=s;log('ok up to:',s)};
 try{
 const p=await mk(1440,900);
 await go(p,'account');await fill(p,'setup',{code:'local-setup-code-123',full_name:'Test Commander',email:'chief@example.org',password:'a long test password'});await send(p,'setup');
 await p.waitForURL(/overview/);S('setup');
 // citizen report on phone
 const c=await mk(390,844,{hasTouch:true,isMobile:true});await go(c,'report');
 await fill(c,'report',{report_type:'road_hazard',description:'A deep pothole near the crossing',city:'Delhi'});await c.click('[data-do=add-position]');await c.waitForFunction(()=>document.querySelector('#position').textContent.includes('added'));await send(c,'report');
 const code=await c.locator('#report-done code').textContent();await fill(c,'track',{code});await send(c,'track');await c.locator('#track-result .notice').waitFor();S('report '+(await c.locator('#track-result').textContent()));
 // raise
 await go(p,'inbox');await p.click('[data-do=report-raise]');await F(p,'report-raise').waitFor();await send(p,'report-raise');await p.waitForURL(/incident\//);await p.waitForSelector('[data-do=verify]');S('raised');
 const inc=p.url().split('/').pop();
 await p.click('[data-do=verify]');await fill(p,'verify',{note:'Checked by phone'});await send(p,'verify');await p.waitForSelector('[data-do=assign]');
 await p.click('[data-do=assign]');await fill(p,'assign',{unit_type:'traffic',unit_callsign:'TRF-7'});await send(p,'assign');await p.waitForSelector('[data-do=step]');
 for(let i=0;i<3;i++){const t=await p.locator('[data-do=step]').textContent();await p.click('[data-do=step]');await p.waitForFunction(t=>document.querySelector('[data-do=step]')?.textContent!==t,t);}S('dispatch steps');
 await p.click('[data-do=publish]');await fill(p,'publish',{note:'Slow down here'});await send(p,'publish');await p.waitForSelector('[data-do=unpublish]');
 await p.click('[data-do=record-fine]');await fill(p,'record-notice',{official_ref:'DL/2026/123',title:'Obstruction',legal_sections:'MV Act 201',office:'Delhi Traffic',amount_inr:500});await send(p,'record-notice');const claim=await p.locator('#dialog code.key').textContent();await p.click('#dialog .btn.primary');S('fine');
 await go(c,'account');await fill(c,'phone-signup',{full_name:'Test Citizen',phone:'9876543210',pin:'482915',consent:true});await send(c,'phone-signup');await F(c,'claim').waitFor();await fill(c,'claim',{code:claim});await send(c,'claim');await c.waitForSelector('[data-do=contest]');
 await c.click('[data-do=contest]');await fill(c,'contest',{note:'It was not my car'});await send(c,'contest');await c.getByText('You wrote').waitFor();S('citizen notice');
 // publishing
 await go(p,'publishing');const n=await p.locator('[data-do=layer]').count();for(let i=0;i<n;i++){const s=p.locator('[data-do=layer]').nth(i);await s.click();await p.waitForFunction(i=>document.querySelectorAll('[data-do=layer]')[i]?.getAttribute('aria-checked')==='true',i);}
 await p.click('[data-do=add-advisory]');await fill(p,'add-advisory',{title:'Water on Ring Road',body:'Use another route until noon.',city:'Delhi'});await send(p,'add-advisory');await p.getByText('Water on Ring Road').waitFor();S('publishing layers '+n);
 await go(p,'places');await p.click('[data-do=add-place]');await fill(p,'add-place',{name:'City Hospital',source_note:'Test entry',city:'Delhi',lat:28.57,lon:77.2});await send(p,'add-place');await p.getByText('City Hospital').waitFor();
 await go(p,'roads');await p.click('[data-do=add-fix]');await fill(p,'add-fix',{corridor_name:'Ring Road',issue:'Pothole',intervention:'Resurface',city:'Delhi',lat:28.6,lon:77.25});await send(p,'add-fix');await p.locator('[data-change=fix]').waitFor();await p.locator('[data-change=fix]').selectOption('approved');
 await go(p,'devices');await p.click('[data-do=add-device]');await fill(p,'add-device',{kind:'camera',name:'Gate 1',legal_auth_ref:'TEST-1',city:'Delhi',lat:28.61,lon:77.23});await send(p,'add-device');const key=await p.locator('#dialog code.key').textContent();await p.click('#dialog .btn.primary');await p.getByText('Gate 1').waitFor();
 const jpg=fs.readFileSync(STREET);const r=await fetch(B+'/api/devices/snapshot',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'image/jpeg'},body:jpg});if(r.status!==204)throw Error('snapshot '+r.status);
 await go(p,'overview');await go(p,'devices');await p.click('[data-do=snapshot]');await p.locator('.shot img').waitFor();S('device');
 await go(p,'analyse');await fill(p,'analyse',{file:STREET,material:'real',permission:'Open dataset',city:'Delhi'});await send(p,'analyse');await p.locator('#analysis h2').waitFor({timeout:120000});log((await p.locator('#analysis').innerText()).slice(0,300));await p.screenshot({path:OUT+'/analyse-result.png'});
 if(await p.locator('#analysis a').count()){await p.locator('#analysis a').first().click();await p.waitForSelector('[data-do=view-evidence]');await p.click('[data-do=view-evidence]');await p.locator('.shot img').waitFor();await p.screenshot({path:OUT+'/evidence.png'});}S('analyse');
 await go(p,'categories');await p.locator('[data-do=edit-category]').first().click();await send(p,'edit-category');await done(p,'edit-category');
 await go(p,'team');await p.click('[data-do=add-staff]');await fill(p,'add-staff',{full_name:'Traffic Officer',email:'t@example.org',role:'traffic_ops',areas:'Delhi'});await send(p,'add-staff');const tmp=await p.locator('#dialog code.key').textContent();await p.click('#dialog .btn.primary');S('staff');
 const t=await mk(820,1180);await go(t,'account');await fill(t,'staff-login',{email:'t@example.org',password:tmp});await send(t,'staff-login');await F(t,'password').waitFor();await t.goto(B+'/#/overview');await t.waitForTimeout(400);log('forced change:',await t.locator('h1').textContent());await fill(t,'password',{current:tmp,new:'another long password'});await send(t,'password');await t.waitForFunction(()=>!document.querySelector('.notice'));
 await t.locator('#bottom-nav button').click();const menu=await t.locator('.menu a').allTextContents();log('officer menu:',menu.join(', '));await t.keyboard.press('Escape');S('officer');
 // sweep
 const S1=['overview','incidents','incident/'+inc,'inbox','staff-map','analyse','devices','responders','publishing','roads','places','notices','evidence','figures','categories','team','audit','account','home'],P1=['home','map','report','guides','account'];
 const sweep=async(pg,routes,tag)=>{for(const[w,h]of[[390,844],[820,1180],[1440,900]]){await pg.setViewportSize({width:w,height:h});for(const r of routes){await go(pg,r);await pg.waitForTimeout(r.includes('map')?500:60);const o=await pg.evaluate(()=>({over:document.documentElement.scrollWidth-innerWidth,h:document.querySelector('h1').textContent,small:[...document.querySelectorAll('main button,main a.btn,#bottom-nav *')].filter(e=>e.offsetParent&&(e.getBoundingClientRect().height<30)).length}));if(o.over>0||/Not available|did not/.test(o.h)||o.small)fail('layout',tag,w,r,JSON.stringify(o));await pg.screenshot({path:`${OUT}/${tag}-${w}-${r.split('/')[0]}.png`,fullPage:w!==1440});}}};
 await sweep(p,S1,'staff');await sweep(c,P1,'public');S('sweep');
 log('search:',await (async()=>{await go(p,'staff-map');await p.fill('#map-q','GK-2');await p.click('.map-search button');await p.waitForTimeout(300);return p.locator('#map-note').textContent()})());
 // two-step
 await go(p,'account');await fill(p,'two-step-start',{password:'a long test password'});await send(p,'two-step-start');await F(p,'two-step-confirm').waitFor();S('two-step start');
 await p.click('[data-do=sign-out]');await p.waitForURL(/home/);
 // wrong password is the one expected 401
 await c.setViewportSize({width:390,height:844});await go(c,'account');await c.click('[data-do=delete-account]');await c.click('[data-do=delete-account-now]');await c.waitForURL(/home/);S('delete account');
 // offline API
 const off=await mk(390,844);await off.route('**/api/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<html></html>'}));await go(off,'home');log('no backend:',(await off.locator('main').innerText()).replace(/\n/g,' | ').slice(0,260));await off.screenshot({path:OUT+'/no-backend.png',fullPage:true});S('ALL');
 }catch(e){fail('after',step,e.message.slice(0,900));for(const c of br.contexts())for(const p of c.pages())log(p.url(),(await p.locator('.form-error,#toast').allTextContents()).join('|'));}
 if(errs.length)fail('console errors',JSON.stringify(errs.slice(0,8)));await br.close();process.exit(failed);
})();
