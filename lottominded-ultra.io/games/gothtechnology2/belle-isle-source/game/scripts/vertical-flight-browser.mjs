/** Supplemental full-game vertical flight acceptance. Original riding and V3
 * workflows remain unchanged. No pose injection or synthetic movement. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer} from './gallery-renderer.mjs';
const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test'),expect=rawExpect.configure({timeout:180000});
const device=process.env.ENV_GALLERY_DEVICE||'desktop',vehicle=process.env.FLIGHT_V2_VEHICLE;
assert(['desktop','phone'].includes(device));assert(['hoverbike','jetson'].includes(vehicle));
assert.equal(process.platform,'darwin','Native Metal is mandatory');
assert.equal(process.env.ENV_GALLERY_REQUIRE_METAL,'1');
// Independent acceptance target: do not derive it from potentially incorrect HUD telemetry.
const EXPECTED_CEILING_AGL=399;
const NEAR_CEILING_AGL=EXPECTED_CEILING_AGL-.5,MAX_OBSERVED_AGL=EXPECTED_CEILING_AGL+1.5;
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900},quality=device==='phone'?'smooth':'high';
const out=resolve(game,'output/flight-v2-native',vehicle,device);await mkdir(out,{recursive:true});
const report={head:process.env.FLIGHT_V2_SHA||null,device,vehicle,viewport,quality,expectedCeilingAgl:EXPECTED_CEILING_AGL,renderer:null,passed:false,profile:null,input:null,checks:{},errors:[],failedRequests:[],before:null,after:null,ceiling:null,landing:null,holdWallMs:null,scope:'Full scene; genuine E/Q/G/W input; phone viewport emulation, not physical iPad verification'};
const save=()=>writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
const server=createCoopStaticServer(resolve(game,'dist'));let browser,page;
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 const marker=JSON.parse(await readFile(resolve(game,'dist/flight-v2-build.json'),'utf8'));
 assert.match(report.head??'',/^[a-f0-9]{40}$/);assert.equal(marker.commit,report.head);assert.equal(marker.indexSha256,sha(await readFile(resolve(game,'dist/index.html'))));report.build=marker;
 browser=await launchGalleryBrowser(chromium,'chromium');
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
 page.setDefaultTimeout(180000);await page.bringToFront();
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 page.on('requestfailed',r=>report.failedRequests.push((r.failure()?.errorText??'request failed')+' '+r.url()));
 await page.addInitScript(quality=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality,cap:60,antiAliasing:'automatic'}));
  const input={eDown:null,eUp:null,ePresses:0,eReleases:0,wRelease:0,blurs:0,hidden:0,armed:false};
  window.__flightV2Receipts=input;
  window.__flightV2Arm=()=>{Object.assign(input,{eDown:null,eUp:null,ePresses:0,eReleases:0,wRelease:0,blurs:0,hidden:0,armed:true});};
  document.addEventListener('keydown',e=>{if(input.armed&&e.isTrusted&&e.code==='KeyE'){input.eDown??=performance.now();input.ePresses++;}},true);
  document.addEventListener('keyup',e=>{if(!input.armed||!e.isTrusted)return;if(e.code==='KeyE'){input.eUp=performance.now();input.eReleases++;}if(e.code==='KeyW')input.wRelease++;},true);
  window.addEventListener('blur',()=>{if(input.armed)input.blurs++;});
  document.addEventListener('visibilitychange',()=>{if(input.armed&&document.hidden)input.hidden++;});
 },quality);
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&hoverPhysics=v3&flightV2=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');report.renderer=await galleryRenderer(page);
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({has:page.locator('input[name="startup-vehicle"][value="'+vehicle+'"]')}).click();
 await expect(page.locator('input[name="startup-vehicle"][value="'+vehicle+'"]')).toBeChecked();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await expect(page.locator('body')).not.toHaveClass(/at-start/);
 const hud=page.locator('#hover-hud'),read=()=>hud.evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent),mode:document.querySelector('#hover-mode')?.textContent}));
 const altitude=async()=>Number((await read()).altitude);
 await expect(hud).toBeVisible();await expect(hud).toHaveAttribute('data-vehicle',vehicle);await expect(hud).toHaveAttribute('data-flight-physics',vehicle);await expect(hud).toHaveAttribute('data-flight-ceiling',String(EXPECTED_CEILING_AGL));
 await hud.locator('[data-hover="takeoff"]').click();await expect(page.locator('#hover-mode')).toHaveText('IN FLIGHT');
 await page.locator('#game').focus();await page.keyboard.down('e');
 try{await expect.poll(altitude,{timeout:30000}).toBeGreaterThan(18);}finally{await page.keyboard.up('e');}
 async function settings(){if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();await page.locator('#settings-open').click();await expect(page.locator('#settings')).toBeVisible();}
 await settings();await expect(page.locator('#quality')).toHaveValue(quality);await expect(page.locator('#performance-probe-warning')).toHaveCount(0);
 const panel=page.locator('#ride-profile');await expect(panel).toBeAttached();await panel.locator('summary').click();
 await panel.getByRole('button',{name:'Start 10-minute capture'}).click();await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
 // Observe the existing 10 Hz HUD telemetry. It is a supplemental physical
 // motion receipt, not a replacement for the original every-frame profiler.
 await page.evaluate(()=>{
  const hud=document.getElementById('hover-hud');
  if(!hud)throw Error('Flight HUD unavailable');
  let phase='idle',overflow=false;
  const rows=[];
  const sample=()=>{
   if(phase==='idle')return;
   if(rows.length>=25000){overflow=true;return;}
   const d=hud.dataset;
   // The RAF pose belongs to the document frame time. Keep delivery time to detect delayed observers.
   rows.push({phase,at:document.timeline.currentTime,observedAt:performance.now(),x:Number(d.x),y:Number(d.y),z:Number(d.z),altitude:Number(document.getElementById('hover-altitude')?.textContent),verticalSpeed:Number(d.verticalSpeed),density:Number(d.airDensity),ceiling:Number(d.flightCeiling),mode:document.getElementById('hover-mode')?.textContent,hidden:document.hidden,focused:document.hasFocus()});
  };
  const observer=new MutationObserver(sample);
  observer.observe(hud,{attributes:true,attributeFilter:['data-y']});
  window.__flightV2TracePhase=value=>{phase=value;};
  window.__flightV2TraceRead=()=>({rows:[...rows],overflow});
  window.__flightV2TraceStop=()=>{phase='idle';observer.disconnect();};
 });
 const phase=value=>page.evaluate(v=>window.__flightV2TracePhase(v),value);
 const saveTrace=async()=>{report.motionTrace=await page.evaluate(()=>window.__flightV2TraceRead());await save();};
 const traceRows=name=>report.motionTrace.rows.filter(row=>row.phase===name);
 const validRow=row=>[row.at,row.observedAt,row.x,row.y,row.z,row.altitude,row.verticalSpeed,row.density,row.ceiling].every(Number.isFinite)&&row.ceiling===EXPECTED_CEILING_AGL&&!row.hidden&&row.focused&&row.altitude>=.1&&row.altitude<=MAX_OBSERVED_AGL&&Math.abs(row.verticalSpeed)<=11.05;
 const span=rows=>rows.length>1?rows.at(-1).at-rows[0].at:0;
 const continuous=rows=>rows.length>=2&&rows.every((row,index)=>{
  if(!validRow(row))return false;
  if(index===0)return true;
  const before=rows[index-1],dt=(row.at-before.at)/1000;
  // Retain discontinuities and gaps instead of selecting a favorable segment.
  const delivery=(row.observedAt-before.observedAt)/1000;
  return delivery>0&&delivery<=1&&dt>0&&dt<=1&&Math.abs(row.y-before.y)<=11.05*dt+.35;
 });
 report.before=await read();await phase('ascent');await page.evaluate(()=>window.__flightV2Arm());
 let heartbeatError=null,inFlight=false,pending=Promise.resolve(),repeats=0;
 const started=performance.now();await page.keyboard.down('e');
 const pulse=setInterval(()=>{if(inFlight)return;inFlight=true;pending=page.keyboard.down('e').then(()=>repeats++,e=>heartbeatError=String(e)).finally(()=>{inFlight=false;});},450);
 try{await page.waitForTimeout(90000);}finally{clearInterval(pulse);await pending;await page.keyboard.up('e');}
 report.holdWallMs=performance.now()-started;
 // Reuse the original profiler's unmodified trusted W-keyup finish boundary.
 // No fabricated DOM events or synthetic pose writes.
 await page.keyboard.down('w');await page.keyboard.up('w');
 await phase('idle');
 report.input=await page.evaluate(()=>{const x=window.__flightV2Receipts;x.armed=false;return {...x};});report.input.reassertions=repeats;report.input.heartbeatError=heartbeatError;
 report.after=await read();await saveTrace();await settings();
 if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
 await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();
 report.profile=JSON.parse(await panel.locator('textarea').inputValue());
 await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
 await page.screenshot({path:resolve(out,'high-altitude-ascent.png'),timeout:120000});await save();
 const s=report.profile,b=report.before,a=report.after,i=report.input;
 report.checks={
  nativeMetal:/Metal/i.test(report.renderer||'')&&!/SwiftShader|llvmpipe|software rasterizer/i.test(report.renderer||''),
  exactVehicle:b.vehicle===vehicle&&a.vehicle===vehicle&&s.settingsAtStart?.vehicle===vehicle&&s.settings?.vehicle===vehicle,
  extendedProfile:b.flightCeiling===String(EXPECTED_CEILING_AGL)&&a.flightCeiling===String(EXPECTED_CEILING_AGL)&&b.flightPhysics===vehicle&&a.flightPhysics===vehicle,
  fullScene:s.settingsAtStart?.diagnosticReduction===false&&s.settings?.diagnosticReduction===false,
  sameQuality:s.settingsAtStart?.quality===quality&&s.settings?.quality===quality,
  nativeInput:s.stopReason==='trusted-W-keyup'&&i.ePresses>0&&i.eReleases===1&&i.wRelease===1&&!i.heartbeatError&&Number.isFinite(i.eDown)&&Number.isFinite(i.eUp)&&i.eUp-i.eDown>=90000&&report.holdWallMs>=90000,
  uninterrupted:i.blurs===0&&i.hidden===0&&s.visibilityInterruptions===0&&s.hiddenSeconds===0,
  activeWindow:s.activeSeconds>=89,
  completeSamples:s.frames===s.sampledFrames&&s.droppedFrameSamples===0&&s.invalidSamples===0&&s.invalidMetricSamples===0,
  actualAscent:Number.isFinite(a.altitude)&&a.altitude-b.altitude>=300&&a.altitude<=MAX_OBSERVED_AGL&&Number(a.airDensity)<1,
  originalFrameBudget:Number.isFinite(s.metrics?.frameMs?.p95)&&s.metrics.frameMs.p95<=50&&s.over250ms===0,
  ascentMotionTrace:!report.motionTrace.overflow&&continuous(traceRows('ascent'))&&span(traceRows('ascent'))>=89000
 };
 // Independent functional boundary checks after the immutable benchmark.
 // Use native E until near the ceiling, then require stable actual telemetry.
 await phase('ceiling-approach');
 await page.keyboard.down('e');
 try{await expect.poll(altitude,{timeout:180000}).toBeGreaterThanOrEqual(NEAR_CEILING_AGL);}finally{await page.keyboard.up('e');}
 const peak=await read();
 await expect.poll(async()=>{const state=await read();return state.altitude>=NEAR_CEILING_AGL&&state.altitude<=MAX_OBSERVED_AGL&&Math.abs(Number(state.verticalSpeed))<.25;},{timeout:30000}).toBe(true);
 await phase('hover');await page.waitForTimeout(10500);const held=await read();await phase('idle');await saveTrace();
 const holdRows=traceRows('hover');
 const drift=holdRows.length?Math.max(...holdRows.map(row=>Math.hypot(row.x-holdRows[0].x,row.z-holdRows[0].z))):null;
 report.ceiling={peak,held,samples:holdRows.length,observedMs:span(holdRows),minAltitude:holdRows.length?Math.min(...holdRows.map(row=>row.altitude)):null,maxAltitude:holdRows.length?Math.max(...holdRows.map(row=>row.altitude)):null,maxVerticalSpeed:holdRows.length?Math.max(...holdRows.map(row=>Math.abs(row.verticalSpeed))):null,horizontalDriftMetres:drift};
 const approachRows=traceRows('ceiling-approach');
 report.checks.ceilingApproach=approachRows.length>=2?continuous(approachRows):report.after.altitude>=NEAR_CEILING_AGL&&report.checks.ascentMotionTrace&&approachRows.every(validRow);
 report.checks.ceilingHold=held.altitude>=NEAR_CEILING_AGL&&held.altitude<=MAX_OBSERVED_AGL&&Math.abs(Number(held.verticalSpeed))<.25&&continuous(holdRows)&&holdRows.length>=30&&span(holdRows)>=10000&&holdRows.every(row=>row.altitude>=NEAR_CEILING_AGL&&Math.abs(row.verticalSpeed)<.25&&row.mode==='IN FLIGHT');
 await page.screenshot({path:resolve(out,'ceiling-hold.png'),timeout:120000});await save();
 await phase('landing');await page.keyboard.press('g');await expect(page.locator('#hover-mode')).toHaveText('LANDED',{timeout:180000});
 report.landing=await read();await phase('idle');await saveTrace();
 const landingRows=traceRows('landing');
 report.checks.landing=report.landing.altitude>=.1&&report.landing.altitude<.4&&Math.abs(Number(report.landing.verticalSpeed))<.25&&continuous(landingRows)&&landingRows[0]?.altitude>=EXPECTED_CEILING_AGL-1&&landingRows.at(-1)?.altitude<.4&&landingRows.some(row=>row.altitude>=150&&row.altitude<=250)&&landingRows.some(row=>row.altitude>=10&&row.altitude<=30);
 report.checks.completeMotionTrace=!report.motionTrace.overflow;
 await page.evaluate(()=>window.__flightV2TraceStop());
 await page.screenshot({path:resolve(out,'landed.png'),timeout:120000});
 report.passed=Object.values(report.checks).every(Boolean)&&!report.errors.length&&!report.failedRequests.length;
 if(!report.passed)report.errors.push('Failed gates: '+Object.entries(report.checks).filter(([,v])=>!v).map(([k])=>k).join(', '));
}catch(e){report.errors.push(String(e?.stack||e));if(page){report.motionTrace=await page.evaluate(()=>window.__flightV2TraceRead?.()??null).catch(()=>report.motionTrace??null);await page.evaluate(()=>window.__flightV2TraceStop?.()).catch(()=>{});await page.screenshot({path:resolve(out,'failure.png'),timeout:15000}).catch(()=>{});}}
finally{await save();await browser?.close().catch(()=>{});server.closeAllConnections();server.close();}
console.log(JSON.stringify({passed:report.passed,vehicle,device,head:report.head,checks:report.checks,p95:report.profile?.metrics?.frameMs?.p95,stalls:report.profile?.over250ms,errors:report.errors.slice(0,3)}));
if(!report.passed)process.exitCode=1;
