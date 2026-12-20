/** Exact-source genuine WebGL captures. The clock and weather input fixture are
 * controlled; all rendering, camera motion, UI and flight input remain real.
 * No synthetic images, injected poses, hidden quality reductions or native-iPad claims. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer} from './gallery-renderer.mjs';
import {waitForStartup,traceGraphicsStartup} from './live-earth-readiness.mjs';
const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test');
const expect=rawExpect.configure({timeout:180000});
const device=process.env.LIVE_EARTH_DEVICE==='phone'?'phone':'desktop';
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const cap=device==='phone'?30:60;
const output=resolve(game,'output/live-earth',device);
await mkdir(output,{recursive:true});
const report={sourceHead:process.env.LIVE_EARTH_SOURCE_SHA||null,device,viewport,quality:'high',cap,
 source:'Actual built game via real UI, fixed-date screenshots with controlled NWS-schema input; live API probe reported separately',
 physicalDevice:false,images:[],flight:null,liveApi:null,errors:[],passed:false};
assert.match(report.sourceHead||'',/^[0-9a-f]{40}$/);
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const url='http://127.0.0.1:'+server.address().port+'/?profile=1&liveEarth=1&gds-capture=1';
const phases=[
 {id:'sunrise',iso:'2026-12-05T12:50:00Z',clock:'07:50'},
 {id:'noon',iso:'2026-12-05T17:30:00Z',clock:'12:30'},
 {id:'sunset',iso:'2026-12-05T22:00:00Z',clock:'17:00'},
 {id:'night',iso:'2026-12-06T02:00:00Z',clock:'21:00'}
];
const weatherURL='https://api.weather.gov/stations/KDET/observations/latest';
const quantity=(value,unitCode)=>({value,unitCode,qualityControl:'V'});
function fixture(iso){
 return {properties:{timestamp:iso,textDescription:'Mostly Cloudy',cloudLayers:[{amount:'BKN'}],
  temperature:quantity(1,'wmoUnit:degC'),relativeHumidity:quantity(75,'wmoUnit:percent'),
  windSpeed:quantity(18,'wmoUnit:km_h'),windDirection:quantity(270,'wmoUnit:degree_(angle)'),
  visibility:quantity(10000,'wmoUnit:m'),precipitationLastHour:quantity(0,'wmoUnit:mm')}};
}
let browser,page,stamp=phases[0].iso;
async function openSettings(p){
 if(!await p.locator('#ride-menu').isVisible())await p.locator('#tools-toggle').click();
 await p.locator('#settings-open').click();await expect(p.locator('#settings')).toBeVisible();
}
// Startup-only receipt: every rAF state is represented in run-length spans.
// Stop and detach before starting the original uninstrumented profile.
async function installMountTrace(p){
 await p.addInitScript(()=>{
  let token=0,frames=0,truncated=false,stopped=false,lastKey='';
  const spans=[],events=[];
  const snapshot=()=>{const hud=document.querySelector('#hover-hud');
   return {state:hud?.dataset.mountState??'unavailable',stage:hud?.dataset.mountStage??null,code:hud?.dataset.mountErrorCode??null,message:hud?.dataset.mountErrorMessage??null,
    ready:hud?.dataset.mountState==='ready',hudVisible:!!hud&&!hud.hidden,vehicle:hud?.dataset.vehicle??null,
    atStart:document.body?.classList.contains('at-start')??true,settingsOpen:!!document.querySelector('#settings[open]'),menuOpen:!!document.querySelector('#ride-menu[open]')};};
  const frame=now=>{
   if(stopped)return;
   frames++;const last=snapshot(),key=JSON.stringify(last);
   if(key!==lastKey){lastKey=key;if(spans.length<256)spans.push({firstFrame:frames,lastFrame:frames,firstMs:now,lastMs:now,...last});else truncated=true;}
   else if(!truncated&&spans.length){const span=spans[spans.length-1];span.lastFrame=frames;span.lastMs=now;}
   token=requestAnimationFrame(frame);
  };
  const event=e=>{if(events.length<64)events.push({event:e.type,ms:performance.now(),...e.detail});else truncated=true;};
  const start=e=>{if(e.target instanceof Element&&e.target.closest('#start')&&!token&&!stopped)token=requestAnimationFrame(frame);};
  document.addEventListener('click',start,true);document.addEventListener('VehicleMountState',event);document.addEventListener('VehicleReady',event);
  window.__liveEarthMountTrace={stop(){
   stopped=true;cancelAnimationFrame(token);document.removeEventListener('click',start,true);
   document.removeEventListener('VehicleMountState',event);document.removeEventListener('VehicleReady',event);
   return {frames,spans,events,truncated,terminal:snapshot()};
  }};
 });
}
async function setup(p,vehicle,fixed,startupReceipts){
 p.setDefaultTimeout(180000);
 p.on('pageerror',e=>report.errors.push('Page error: '+e.message));
 p.on('response',r=>{if(r.status()>=400&&r.url().startsWith('http://127.0.0.1:'))report.errors.push('HTTP '+r.status()+' '+r.url());});
 await p.addInitScript(({cap})=>{localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap,antiAliasing:'automatic'}));},{cap});
 if(fixed){
  await p.clock.setFixedTime(new Date(stamp));
  await p.route(weatherURL,route=>route.fulfill({status:200,contentType:'application/geo+json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(fixture(stamp))}));
 }
 await p.goto(url,{waitUntil:'domcontentloaded'});
 await waitForStartup(p,'welcome',startupReceipts);
 const renderer=await galleryRenderer(p);
 await p.locator('.cinema-ride-picker > summary').click();
 if(vehicle==='jetson')await p.locator('.ride-options label').filter({has:p.locator('input[name="startup-vehicle"][value="jetson"]')}).click();
 else await p.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await p.getByRole('button',{name:'Use this ride',exact:true}).click();
 await p.locator('#start').click();await waitForStartup(p,'ride',startupReceipts);
 if(vehicle==='jetson'){
  // The state latch is published by the same transaction as VehicleReady.
  const hud=p.locator('#hover-hud');
  await waitForStartup(p,'mount',startupReceipts);
  await expect(hud).toBeVisible();
 }
 await openSettings(p);await expect(p.locator('#quality')).toHaveValue('high');
 await p.locator('#fps').selectOption(String(cap));
 await p.locator('[data-close="settings"]').click();await p.bringToFront();await p.locator('#game').focus();
 return renderer;
}
async function state(p){return p.evaluate(()=>({sky:window.__belleLiveEarth?.()??null,camera:window.__gdsCamera?.()??null,weather:window.__belleWeather?.()??null,
 profile:{...document.querySelector('#profile')?.dataset},focused:document.hasFocus(),visibility:document.visibilityState}));}
async function gpuFrame(p){
 const previous=Number(await p.locator('#profile').getAttribute('data-active-frames'));
 await expect.poll(async()=>Number(await p.locator('#profile').getAttribute('data-active-frames'))).toBeGreaterThan(previous+2);
 await p.locator('#game').evaluate(canvas=>new Promise((resolve,reject)=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())return reject(Error('No real WebGL2 canvas'));
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!sync)return reject(Error('GPU fence unavailable'));
  gl.flush();const begin=performance.now();
  const finish=error=>{gl.deleteSync(sync);if(error)reject(error);else requestAnimationFrame(()=>requestAnimationFrame(resolve));};
  const poll=()=>{const status=gl.clientWaitSync(sync,0,0);if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED)finish();else if(status===gl.WAIT_FAILED||performance.now()-begin>60000)finish(Error('GPU fence failed or timed out'));else requestAnimationFrame(poll);};poll();
 }));
}
function normDelta(a,b){return Math.hypot(...a.map((v,i)=>v-b[i]));}
async function stableCamera(p){
 let previous=null;
 for(let i=0;i<120;i++){
  const now=await p.evaluate(()=>window.__gdsCamera?.()??null);
  if(now?.position&&previous?.position&&normDelta(now.position,previous.position)<.015&&normDelta(now.direction,previous.direction)<.002)return now;
  previous=now;await p.waitForTimeout(250);
 }
 throw Error('Camera did not settle');
}
async function saveImage(p,id,timeout=180000){
 const path=resolve(output,id+'.png');await p.screenshot({path,timeout});
 const bytes=await readFile(path);
 return {file:id+'.png',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
}
async function captureFailure(p,id){
 // Keep failure evidence separate from the accepted matched captures.  If
 // the browser is wedged, do not hide the original failure behind this attempt.
 if(!p)return null;
 try{return {...await saveImage(p,id,5000),diagnostic:true,accepted:false};}
 catch(error){return {diagnostic:true,accepted:false,failure:String(error)};}
}
async function closeEvidenceBrowser(label){
 if(page)try{await page.context().close();}catch(error){report.errors.push(label+' context cleanup: '+String(error));}
 if(browser)try{await browser.close();}catch(error){report.errors.push(label+' browser cleanup: '+String(error));}
 page=null;browser=null;
}
try{
 // Fixed phase and real-time flight are independent acceptance lanes.
 // A phase startup failure must not suppress real Jetson/KDET evidence.
 const phaseStartup={stages:[],console:[],shoreGrassPreparation:[],warmupGpuTrace:[],launchColorPreparation:[],spotlightPreparation:[],stagedBridgePreparation:[]};report.phaseStartup=phaseStartup;
 try{
 browser=await launchGalleryBrowser(chromium,'chromium');
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
 const phaseConsole=msg=>{const value=msg.text();if(msg.type()==='info'&&value.startsWith('[Belle shore grass preparation] ')&&phaseStartup.shoreGrassPreparation.length<24)phaseStartup.shoreGrassPreparation.push(value.slice(0,2200));if(msg.type()==='info'&&value.startsWith('[Belle staged bridge shaders] '))phaseStartup.stagedBridgePreparation.push(value);if(msg.type()==='info'&&value.startsWith('[Belle warmup spotlights] '))phaseStartup.spotlightPreparation.push(value);if(msg.type()==='info'&&value.startsWith('[Belle warmup GPU trace] ')&&phaseStartup.warmupGpuTrace.length<32)phaseStartup.warmupGpuTrace.push(value.slice(0,128000));if(msg.type()==='info'&&value.startsWith('[Belle launch color preparation] ')&&phaseStartup.launchColorPreparation.length<32)phaseStartup.launchColorPreparation.push(value.length<=256000?value:'[Belle launch color preparation] oversized record');if(['error','warning'].includes(msg.type())&&phaseStartup.console.length<48)phaseStartup.console.push({type:msg.type(),text:value.slice(0,4000)});};
 page.on('console',phaseConsole);
 try{report.renderer=await traceGraphicsStartup(page,phaseStartup,()=>setup(page,'wheel',true,phaseStartup.stages));}
 finally{page.off('console',phaseConsole);}
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#map-open').click();
 const card=page.locator('#landmarks .landmark').filter({has:page.locator('h3').filter({hasText:/MacArthur Bridge overlook/i})}).first();
 await expect(card).toBeVisible();await card.getByRole('button',{name:/Travel/}).click();
 await expect(page.locator('#guide')).not.toBeVisible();await page.bringToFront();await page.locator('#game').focus();
 let reference=null;
 for(const phase of phases){
  const entry={phase:phase.id,utc:phase.iso,detroitClock:phase.clock,controlledWeather:true,passed:false};
  try{
   stamp=phase.iso;await page.clock.setFixedTime(new Date(stamp));
   await expect.poll(async()=>{const s=(await state(page)).sky;return s?.active&&s?.clock===phase.clock&&s?.fullWeather&&s?.observation?.observedAt===Date.parse(stamp);}).toBe(true);
   const camera=await stableCamera(page);await gpuFrame(page);
   const receipt=await state(page);entry.receipt=receipt;
   assert(receipt.focused&&receipt.visibility==='visible');assert.equal(receipt.sky.month,12);
   assert.equal(receipt.profile.quality,'high');assert.equal(Number(receipt.profile.frameCap),cap);
   assert(normDelta(receipt.sky.calculatedSun,receipt.sky.renderedSun)<1e-6,'Rendered sun does not follow calculated sun');
   assert(Math.abs(receipt.weather.settings.windSpeed-5)<1e-9,'Fixture wind did not reach the real controller');
   assert(receipt.sky.visibilityFog>0,'Observed visibility did not reach the fog uniform');
   if(!reference)reference=camera;
   assert(normDelta(camera.position,reference.position)<.20&&normDelta(camera.direction,reference.direction)<.01&&camera.fovDegrees===reference.fovDegrees,'Camera is not matched');
   entry.camera=camera;entry.image=await saveImage(page,phase.id);entry.passed=true;
  }catch(error){entry.failure=String(error);}
  report.images.push(entry);
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 }
 }catch(error){
  phaseStartup.failure=error.stack||String(error);
  report.errors.push('Fixed phase evidence failed: '+phaseStartup.failure);
  phaseStartup.failureCapture=await captureFailure(page,'phase-startup-failure');
 }finally{
  await closeEvidenceBrowser('Fixed phase');
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 }
 // A separate context can still share Chrome's GPU process. Start a fresh
 // browser for the one real flight attempt after closing the fixed sky run.
 report.flight={renderer:null,passed:false,receipt:null,startupStages:[]};
 try{
 browser=await launchGalleryBrowser(chromium,'chromium');
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
 // Observe only the real flight context, never the four controlled phase fixtures.
 const weatherNetwork=[];report.liveApiNetwork=weatherNetwork;
 page.on('response',response=>{if(response.url()===weatherURL&&weatherNetwork.length<24)weatherNetwork.push({event:'response',status:response.status(),at:Date.now()});});
 page.on('requestfailed',request=>{if(request.url()===weatherURL&&weatherNetwork.length<24)weatherNetwork.push({event:'requestfailed',reason:request.failure()?.errorText??null,at:Date.now()});});
  const startupConsole=[],shoreGrassPreparation=[],warmupGpuTrace=[],launchColorPreparation=[],spotlightPreparation=[],stagedBridgePreparation=[];
  const onStartupConsole=msg=>{if(msg.type()==='info'&&msg.text().startsWith('[Belle staged bridge shaders] '))stagedBridgePreparation.push(msg.text());if(msg.type()==='info'&&msg.text().startsWith('[Belle warmup spotlights] '))spotlightPreparation.push(msg.text());if(msg.type()==='info'&&msg.text().startsWith('[Belle warmup GPU trace] ')&&warmupGpuTrace.length<32)warmupGpuTrace.push(msg.text().slice(0,128000));if(msg.type()==='info'&&msg.text().startsWith('[Belle launch color preparation] ')&&launchColorPreparation.length<32)launchColorPreparation.push(msg.text().length<=256000?msg.text():'[Belle launch color preparation] oversized record');if(msg.type()==='info'&&msg.text().startsWith('[Belle shore grass preparation] ')&&shoreGrassPreparation.length<24)shoreGrassPreparation.push(msg.text().slice(0,2200));if(startupConsole.length<48&&['error','warning'].includes(msg.type())&&/Hoverbike load failed|Selected ride preparation failed|ReadinessException|ShaderCompilationException|ResourceNotReadyException|GpuDriverTimeoutException|preparation/i.test(msg.text()))startupConsole.push({type:msg.type(),text:msg.text().slice(0,1600)});};
  page.on('console',onStartupConsole);
  try{await installMountTrace(page);report.flight.renderer=await traceGraphicsStartup(page,report.flight,()=>setup(page,'jetson',false,report.flight.startupStages));}
  finally{
   page.off('console',onStartupConsole);
   const trace=await page.evaluate(()=>window.__liveEarthMountTrace?.stop()??null).catch(()=>null);
   report.flight.startupTelemetry={trace,console:startupConsole,shoreGrassPreparation,warmupGpuTrace,launchColorPreparation,spotlightPreparation,stagedBridgePreparation};
  }
  await expect(page.locator('#hover-hud')).toBeVisible();
  await expect(page.locator('#hover-hud')).toHaveAttribute('data-vehicle','jetson');
  await page.locator('#hover-hud [data-hover="takeoff"]').click();
  await expect(page.locator('#hover-mode')).toHaveText('IN FLIGHT');
  await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent())).toBeGreaterThan(.8);
  await page.locator('#game').focus();await page.keyboard.down('e');
  try{await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent()),{timeout:30000}).toBeGreaterThan(18);}
  finally{await page.keyboard.up('e');}
  await gpuFrame(page);
  const before=await state(page);report.flight.receipt=before;
  report.flight.image=await saveImage(page,'jetson-aerial');
  report.liveApi=before.sky?.observation?{fresh:true,observation:before.sky.observation}:{fresh:false,status:'No fresh real KDET report reached the browser before flight capture'};
  report.liveApi.diagnostic=before.sky?.observationDiagnostic??null;
  assert(before.sky?.active&&before.sky?.fullWeather&&normDelta(before.sky.calculatedSun,before.sky.renderedSun)<1e-6,'Aerial sky not synchronized');
  await openSettings(page);
  const panel=page.locator('#ride-profile');await expect(panel).toBeAttached();if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
  await panel.getByRole('button',{name:'Start 10-minute capture'}).click();
  await page.locator('[data-close="settings"]').click();await page.locator('#game').focus();
  const start=performance.now();let keyError=null,pending=Promise.resolve(),busy=false;
  await page.keyboard.down('w');
  const timer=setInterval(()=>{if(busy)return;busy=true;pending=page.keyboard.down('w').catch(e=>{keyError=String(e)}).finally(()=>{busy=false;});},450);
  try{await page.waitForTimeout(90000);}finally{clearInterval(timer);await pending;await page.keyboard.up('w');}
  report.flight.wallMs=performance.now()-start;
  report.flight.after=await state(page);
  await openSettings(page);if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
  await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();
  const stats=JSON.parse(await panel.locator('textarea').inputValue());report.flight.profile=stats;
  report.flight.checks={trustedInput:stats.stopReason==='trusted-W-keyup'&&!keyError,wallTime:report.flight.wallMs>=90000&&stats.activeSeconds>=89,
   nativeMetal:/Metal/i.test(report.flight.renderer)&&!/SwiftShader|llvmpipe|software/i.test(report.flight.renderer),
   originalBudget:Number.isFinite(stats.metrics?.frameMs?.p95)&&stats.metrics.frameMs.p95<=50&&stats.over250ms===0,
   fullHigh:stats.settingsAtStart?.quality==='high'&&stats.settings?.quality==='high'&&stats.settingsAtStart?.diagnosticReduction===false&&stats.settings?.diagnosticReduction===false,
   completeSamples:stats.frames===stats.sampledFrames&&stats.droppedFrameSamples===0&&stats.invalidSamples===0&&stats.invalidMetricSamples===0,
   uninterrupted:stats.visibilityInterruptions===0&&stats.hiddenSeconds===0,moving:stats.movingSeconds>=5&&stats.distanceMetres>=3,
   synchronized:report.flight.after.sky?.active===true&&normDelta(report.flight.after.sky.calculatedSun,report.flight.after.sky.renderedSun)<1e-6};
  report.flight.passed=Object.values(report.flight.checks).every(Boolean);
 }catch(error){
  report.flight.failure=error.stack||String(error);
  report.flight.failureCapture=await captureFailure(page,'flight-failure');
 }finally{await closeEvidenceBrowser('Flight');}
 report.passed=report.images.length===4&&report.images.every(x=>x.passed)&&report.flight?.passed===true&&report.liveApi?.fresh===true&&!report.errors.length;
}catch(error){report.errors.push(error.stack||String(error));}
finally{
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 await new Promise(ok=>server.close(ok));
}
console.log(JSON.stringify({sourceHead:report.sourceHead,device,images:report.images.map(x=>({phase:x.phase,passed:x.passed,failure:x.failure})),flight:report.flight?.checks,flightFailure:report.flight?.failure,phaseStartup:report.phaseStartup?{stages:report.phaseStartup.stages,failure:report.phaseStartup.failure,failureCapture:report.phaseStartup.failureCapture,console:report.phaseStartup.console,shoreGrassPreparation:report.phaseStartup.shoreGrassPreparation,warmupTraceCount:report.phaseStartup.warmupGpuTrace.length,spotlightViewCount:report.phaseStartup.spotlightPreparation.length,stagedBridgeCount:report.phaseStartup.stagedBridgePreparation.length}:null,flightStartup:report.flight?.startupTelemetry?{stages:report.flight.startupStages,failureCapture:report.flight.failureCapture,terminal:report.flight.startupTelemetry.trace?.terminal,frames:report.flight.startupTelemetry.trace?.frames,events:report.flight.startupTelemetry.trace?.events,console:report.flight.startupTelemetry.console,shoreGrassPreparation:report.flight.startupTelemetry.shoreGrassPreparation,warmupTraceCount:report.flight.startupTelemetry.warmupGpuTrace.length,spotlightViewCount:report.flight.startupTelemetry.spotlightPreparation.length,stagedBridgeCount:report.flight.startupTelemetry.stagedBridgePreparation.length}:null,flightMetrics:report.flight?.profile?{p95Ms:report.flight.profile.metrics?.frameMs?.p95,maxFrameMs:report.flight.profile.maxFrameMs,over250ms:report.flight.profile.over250ms,renderSubmitP95Ms:report.flight.profile.metrics?.renderSubmitCpuMs?.p95,renderSubmitMaxMs:report.flight.profile.metrics?.renderSubmitCpuMs?.max,slowFrames:report.flight.profile.slowFrames?.slice(0,7)}:null,liveApi:report.liveApi?.fresh,liveApiDiagnostic:report.liveApi?.diagnostic,liveApiNetwork:report.liveApiNetwork,errors:report.errors,passed:report.passed},null,2));
// Print the same file receipts already archived in report.json. Diagnostic
// failure screenshots must never count as a phase or a Jetson frame.
console.log('Live Earth startup receipts '+JSON.stringify({
 sourceHead:report.sourceHead,device,
 phases:report.images.filter(image=>image.passed).map(image=>image.image),
 jetson:report.flight?.image??null,
 canvas:[report.phaseStartup,report.flight].map(stage=>({
  gpuTimeouts:stage?.gpuTimeouts??[],timeoutTraceTruncated:!!stage?.timeoutTraceTruncated,timeoutTraceMalformed:!!stage?.timeoutTraceMalformed,
  events:stage?.canvasEvents??null,truncated:!!stage?.canvasTraceTruncated,
  malformed:!!stage?.canvasTraceMalformed,unavailable:!!stage?.canvasTraceUnavailable
 }))
}));
if(!report.passed)process.exitCode=1;
