/** Tests the public Pages URL after deployment. Not native/iPad performance evidence. */
import assert from 'node:assert/strict';
import {assertIslandFleet,waitForFleet,visitFleetLandmark} from './belle-fleet-guide.mjs';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const product=resolve(root,'lottominded-ultra.io/games/gothtechnology2');
const {chromium,expect}=createRequire(resolve(product,'package.json'))('@playwright/test');
const base='https://robjasper2084.github.io/Jungle-Lotto/';
const game=new URL('lottominded-ultra.io/games/gothtechnology2/arcade/belle-isle-explorer/index.html?check=1',base).href;
const output=resolve(process.env.BELLE_LIVE_OUTPUT??resolve(process.env.RUNNER_TEMP??'/tmp','belle-live-public'));
const report={kind:'public-live-browser',url:game,head:process.env.BELLE_LIVE_SOURCE_SHA??null,
  started:new Date().toISOString(),passed:false,modes:[],screenshots:[],errors:[],
  limitation:'SwiftShader Chrome cannot certify Metal GPU, physical iPad, thermal or 90-second native p95'};
await mkdir(output,{recursive:true});
let browser;
async function testMode(device){
 const mobile=device==='mobile';
 const context=await browser.newContext({viewport:mobile?{width:393,height:852}:{width:1440,height:900},
  deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 const page=await context.newPage();page.setDefaultTimeout(120000);
 const errors=[],mode={device,passed:false,checks:[]};
 page.on('pageerror',e=>errors.push('JS: '+e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text());});
 page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(base)&&!r.url().includes('favicon.ico'))errors.push('HTTP '+r.status()+' '+r.url());});
 const click=async l=>mobile?l.tap({timeout:90000}):l.click({timeout:90000});
 const screenshot=async name=>{
  const file=name+'.png';
  await page.screenshot({path:resolve(output,file),timeout:90000,animations:'disabled'});
  report.screenshots.push(file);
 };
 const state=()=>page.evaluate(()=>{
  const g=document.querySelector('#game'),gl=g?.getContext('webgl2');
  return {quality:document.querySelector('#quality')?.value,cap:document.querySelector('#fps')?.value,
   fleet:window.carTrafficStatus?.()??null,jetson:window.autonomousJetsonStatus?.()??null,
   gameActive:document.querySelector('#ridehud')?.hidden===false,contextLost:gl?.isContextLost?.()??null,
   webgl:!!gl,canvas:[g?.width??0,g?.height??0]};
 });
 try{
  const response=await page.goto(game,{waitUntil:'domcontentloaded',timeout:60000});
  assert.equal(response?.status(),200);
  await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready',{timeout:200000});
  mode.checks.push('Published game startup ready, HTTP 200');
  await click(page.locator('#welcome-settings'));
  await page.locator('#quality').selectOption('high');
  await page.locator('#fps').selectOption(mobile?'30':'60');
  await page.locator('#car-traffic').selectOption('on');
  if(mobile)await page.locator('#touch').check();
  await click(page.locator('#settings [data-close="settings"]'));
  const picker=page.locator('.cinema-ride-picker');
  if(!(await picker.evaluate(el=>el.open)))await click(picker.locator('summary'));
  const vehicle=mobile?'cadillac':'onewheel';
  const label=page.locator('.ride-options label').filter({has:page.locator('input[value="'+vehicle+'"]')});
  await label.scrollIntoViewIfNeeded();
  await click(label);
  await click(page.getByRole('button',{name:'Use this ride',exact:true}));
  await expect(page.locator('#start')).toBeEnabled({timeout:180000});
  await click(page.locator('#start'));
  await page.waitForFunction(()=>document.querySelector('#ridehud')?.hidden===false||
   document.querySelector('#start-label')?.textContent==='Try starting again',null,{timeout:180000});
  if(await page.locator('#ridehud').evaluate(el=>el.hidden)){
   throw Error('Ride failed before traffic initialization: '+await page.locator('#welcome').innerText());
  }
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.isVisible())await click(skip);
  await waitForFleet(page);
  const initial=await state();
  assert.equal(initial.gameActive,true);
  assert.equal(initial.quality,'high');
  assert.equal(initial.cap,mobile?'30':'60');
  assertIslandFleet(initial.fleet);
  mode.vehicles=initial.fleet.cars.map(({id,kind,patrol})=>({id,kind,patrol}));
  assert.ok(initial.fleet.parkingBays>=2);
  assert.ok(initial.fleet.parkingDraws<=2);
  assert.equal(initial.jetson?.enabled,true);
  assert.ok(initial.webgl&&initial.canvas.every(x=>x>0));
  assert.equal(initial.contextLost,false);
  mode.checks.push('Published High ride has the Cadillac, black Chrysler, Mach-E, Interceptor, parking and Jetson route');
  await screenshot('live-'+device+'-high');
  if(mobile){
   await click(page.locator('#tools-toggle'));
   const trunk=page.locator('#cadillac-controls [data-cadillac-action="trunk"]');
   await expect(trunk).toBeVisible();
   await trunk.scrollIntoViewIfNeeded();
   await click(trunk);
   await expect(trunk).toHaveAttribute('aria-pressed','true');
   await screenshot('live-mobile-trunk-open');
   await click(page.locator('#tools-toggle'));
   await trunk.scrollIntoViewIfNeeded();
   await click(trunk);
   await expect(trunk).toHaveAttribute('aria-pressed','false');
   mode.checks.push('Trusted mobile UI opens and closes playable Cadillac trunk');
  }else{
   const mapRoot=resolve(product,'belle-isle-source/game/public');
   mode.chryslerLandmark=await visitFleetLandmark(page,mapRoot,expect,'chrysler');
   await page.waitForFunction(()=>window.carTrafficStatus?.()?.cars?.some(c=>
    c.kind.startsWith('chrysler')&&c.modelReady&&c.distance!==null&&c.distance<300&&c.lod!==null),
    null,{timeout:150000});
   await screenshot('live-desktop-island-chrysler');
   const near=await state();
   mode.nearChryslers=near.fleet.cars.filter(c=>c.kind.startsWith('chrysler')&&
    c.modelReady&&c.distance!==null&&c.distance<300&&c.lod!==null).map(c=>({id:c.id,distance:c.distance,lod:c.lod}));
   assert.equal(near.contextLost,false);
   assertIslandFleet(near.fleet);
   assert.ok(mode.nearChryslers.length>0);
   mode.jetsonLandmark=await visitFleetLandmark(page,mapRoot,expect,'jetson');
   await page.waitForFunction(()=>window.autonomousJetsonStatus?.()?.oneAircraft===true,
    null,{timeout:120000});
   mode.checks.push('Public Chrysler loads near its current route and Jetson loads at Scott Fountain');
   await screenshot('live-desktop-island-jetson');
  }
  const final=await state();
  assertIslandFleet(final.fleet);
  assert.equal(final.contextLost,false);
  if(errors.length)throw Error(errors.join(' | '));
  mode.passed=true;
 }catch(e){
  mode.error=String(e?.stack??e);report.errors.push(device+': '+mode.error);
  try{await screenshot('live-'+device+'-failure')}catch{}
 }finally{
  mode.browserErrors=errors;report.modes.push(mode);
  await context.close().catch(()=>{});
 }
}
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60'
 ]});
 await testMode('desktop');await testMode('mobile');
 report.passed=report.modes.length===2&&report.modes.every(m=>m.passed);
}catch(e){report.errors.push(String(e?.stack??e));}
finally{
 report.finished=new Date().toISOString();
 await writeFile(resolve(output,'live-report.json'),JSON.stringify(report,null,2)+'\n');
 await browser?.close().catch(()=>{});
 console.log(JSON.stringify({passed:report.passed,head:report.head,modes:report.modes,
  screenshots:report.screenshots,errors:report.errors},null,2));
}
if(!report.passed)process.exitCode=1;
