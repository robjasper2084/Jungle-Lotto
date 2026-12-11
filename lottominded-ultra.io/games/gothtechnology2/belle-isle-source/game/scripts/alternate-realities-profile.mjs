/** Supplemental Alternate Realities diagnostic, full scene, genuine browser input. Not the protected original acceptance runner. */
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
const game=resolve(import.meta.dirname,'..'),require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test');
const expect=rawExpect.configure({timeout:180000});
const device=process.env.BELLE_PROFILE_DEVICE==='phone'?'phone':'desktop';
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const seconds=Math.max(30,Math.min(600,Number(process.env.BELLE_PROFILE_SECONDS)||90));
const mode='full';
const artStyle=process.env.BELLE_ART_STYLE||'original';
const artDetail=process.env.BELLE_ART_DETAIL||'standard';
if(!['original','noir','anime','painting'].includes(artStyle)||!['standard','extra-high'].includes(artDetail)||((artStyle==='original'||artStyle==='noir')&&artDetail!=='standard'))throw Error('Invalid art lane');
if(seconds!==90)throw Error('Art profiles require 90 seconds');
const hoverV3='';
if(hoverV3&&!['hoverbike','jetson'].includes(hoverV3))throw Error('Unknown V3 profile');
if(hoverV3&&(mode!=='full'||seconds!==90))throw Error('V3 verification requires a full-scene 90-second lane');
const output=resolve(game,'output/alternate-realities-profile',device,artStyle,artDetail);
await mkdir(output,{recursive:true});
const report={sourceHead:process.env.GITHUB_SHA||null,device,viewport,requestedSeconds:seconds,mode,artStyle,artDetail,
 renderBackend:null,rendererFallback:null,actualGpu:null,input:null,classification:null,
 hardware:'Chrome '+process.platform+' '+process.arch+'; phone viewport is emulated',
 acceptanceScope:mode==='diagnostic'?'REDUCED SCENE DIAGNOSTIC ONLY; not release quality':'FULL CURRENT GAME; still not device certification',
 passed:false,baselinePassed:false,gpsRegression:null,frameQualityAccepted:false,releasePerformanceVerified:false,welcomeReadyMs:null,rideStartedMs:null,firstPlayableMs:null,profileWindowCaveat:'Local browser capture ends at genuine trusted W-keyup before Settings/report extraction; NOT physical-device certification',profile:null,memory:null,browserSchedulerProbe:null,cdpCpuProbe:null,probeErrors:[],errors:[],failedRequests:[],elapsedWallMs:null};
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const begin=Date.now();let browser,page;
try{
 if(hoverV3){
  report.hoverV3={requestedProfile:hoverV3,expectedSource:process.env.BELLE_PROFILE_SOURCE_SHA||null,source:null,before:null,after:null,holdWallMs:null,checks:null};
  const marker=JSON.parse(await readFile(resolve(game,'dist/belle-v3-native-source.json'),'utf8'));
  const digest=createHash('sha256').update(await readFile(resolve(game,'dist/index.html'))).digest('hex');
  if(!/^[0-9a-f]{40}$/.test(report.hoverV3.expectedSource||'')||marker.commit!==report.hoverV3.expectedSource||marker.indexSha256!==digest)throw Error('V3 build provenance mismatch');
  report.hoverV3.source=marker;report.sourceHead=marker.commit;
  report.acceptanceScope='FULL CURRENT GAME; supplemental V3 flight, not the original one-wheel/GPS gate or physical device certification';
  if(process.platform!=='darwin')throw Error('V3 native lanes require macOS Metal Chrome');
 }
 const native=process.platform==='darwin'?'metal':process.platform==='win32'?'d3d11':'gl';
 const hardware={name:'angle-'+native,args:['--enable-gpu','--use-gl=angle','--use-angle='+native]};
 const candidates=process.platform==='darwin'?[hardware]:[hardware,
  {name:'swiftshader-fallback',args:['--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}];
 let lastBackendError;
 for(const candidate of candidates){
  try{
   // macOS provides a WindowServer. Its onscreen compositor sustains normal
   // refresh even when the headless virtual display throttles a clear canvas.
   browser=await chromium.launch({channel:'chrome',headless:process.platform!=='darwin',args:candidate.args});
   const probe=await browser.newPage();
   const available=await probe.evaluate(()=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)return null;
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
   });
   await probe.close();
   if(!available)throw Error('WebGL2 unavailable on '+candidate.name);
   report.probeRenderer=available;
   console.log('WebGL2 probe:',available);
   if(candidate.name==='angle-metal'&&(!/Metal/i.test(available)||/SwiftShader|llvmpipe|software rasterizer/i.test(available)))
    throw Error('Metal renderer unavailable: '+available);
   report.renderBackend=candidate.name;
   page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
   await page.bringToFront();
   break;
  }catch(error){
   lastBackendError=String(error);await browser?.close().catch(()=>{});browser=undefined;
   if(candidate===candidates[0])report.rendererFallback=lastBackendError;
  }
 }
 if(!page)throw Error('No real WebGL2 backend available: '+lastBackendError);
 page.setDefaultTimeout(180000);
 await page.bringToFront();
 // Boot with this lane's actual settings so startup prepares the same shaders
 // that the 90-second ride will exercise. Settings also verifies the selection.
 const quality='high';
 await page.addInitScript(quality=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality,cap:60,antiAliasing:'automatic'}));
 },quality);
 // Distinguish a blocked driver link from slow submission when a hosted GPU
 // times out before the first ride. Restore the native methods before capture.
 await page.addInitScript(()=>{
  const proto=WebGL2RenderingContext.prototype;
  const link=proto.linkProgram,query=proto.getProgramParameter;
  const pending=new Map();let linked=0,checks=0;
  proto.linkProgram=function(program){
   linked++;pending.set(program,performance.now());return link.call(this,program);
  };
  proto.getProgramParameter=function(program,pname){
   const value=query.call(this,program,pname);
   if(pname===0x91b1){checks++;if(value)pending.delete(program);}
   return value;
  };
  window.__belleStartupLinks=()=>({linked,completionChecks:checks,pending:pending.size,
   oldestUnconfirmedMs:Math.max(0,...[...pending.values()].map(start=>performance.now()-start))});
  window.__belleEndLinkProbe=()=>{proto.linkProgram=link;proto.getProgramParameter=query;pending.clear();};
 });
 await page.addInitScript(()=>{const receipts={keydowns:0,keyups:0,repeats:0,blurs:0};
  // Read native UI/input events without replacing game, sensor, or renderer APIs.
  // Retain the early prelude even if later events reach this bounded limit.
  const transitions=[],transitionLimit=32;let observing=false,observerStarted=0,droppedTransitions=0,firstW=false;
  const mark=event=>{
   if(!observing)return;
   if(transitions.length>=transitionLimit){droppedTransitions++;return;}
   transitions.push({event,atMs:Math.max(0,Math.round(performance.now()-observerStarted))});
  };
  window.__belleObserverWindow={
   reset(){transitions.length=0;droppedTransitions=0;firstW=false;observerStarted=performance.now();observing=true;mark('observer-start');},
   finish(){mark('observer-snapshot');observing=false;return {
    scope:'Observers begin with Settings open, before the ride profile starts, and end after genuine W-keyup. Includes the profile-start, menu-close and focus prelude; distinct from the unchanged requested riding window.',
    durationMs:Math.max(0,Math.round(performance.now()-observerStarted)),transitionLimit,droppedTransitions,transitions:[...transitions],
    caveat:'Relative native-event observation times only; no coordinates, GPU execution timings, or previous-render attribution.',
   };},
  };
  document.addEventListener('click',event=>{
   if(!event.isTrusted||!(event.target instanceof Element))return;
   const target=event.target;
   if(target.closest('#ride-profile > button')?.textContent?.startsWith('Start'))mark('profile-start-click');
   if(target.closest('[data-close="settings"]'))mark('settings-close-click');
  },true);
  document.addEventListener('close',event=>{if(event.target?.id==='settings')mark('settings-close-event');},true);
  document.addEventListener('focus',event=>{if(event.target?.id==='game')mark('game-focus');},true);
  document.addEventListener('visibilitychange',()=>mark(document.hidden?'document-hidden':'document-visible'));
  window.addEventListener('focus',()=>mark('window-focus'));
  window.addEventListener('blur',()=>mark('window-blur'));
  window.__belleInputReceipts=receipts;
  window.addEventListener('keydown',event=>{if(event.code==='KeyW'&&event.isTrusted){receipts.keydowns++;if(event.repeat)receipts.repeats++;if(observing&&!firstW){firstW=true;mark('first-w-keydown');}}},true);
  window.addEventListener('blur',()=>receipts.blurs++,true);
  window.addEventListener('keyup',event=>{if(event.code==='KeyW'&&event.isTrusted){receipts.keyups++;mark('w-keyup');}},true);
  // Browser-only compositor callback observations: no extra game or GPU draws.
  const browserClock={rafCallbacks:0,gaps:[],over250ms:0,maxGapMs:0};let lastRaf=null;
  browserClock.reset=()=>{browserClock.rafCallbacks=0;browserClock.gaps=[];browserClock.over250ms=0;browserClock.maxGapMs=0;lastRaf=null;};
  browserClock.snapshot=()=>({rafCallbacks:browserClock.rafCallbacks,over250ms:browserClock.over250ms,
   maxGapMs:browserClock.maxGapMs,lastGapsMs:browserClock.gaps.slice(),
   caveat:'Independent browser requestAnimationFrame callbacks, NOT game draws or actual GPU-present timings'});
  window.__belleBrowserClock=browserClock;
  function browserTick(now){
   if(lastRaf!==null){const gap=Math.max(0,now-lastRaf);browserClock.maxGapMs=Math.max(browserClock.maxGapMs,gap);
    if(gap>250)browserClock.over250ms++;
    if(browserClock.gaps.length>=128)browserClock.gaps.shift();browserClock.gaps.push(gap);
   }
   lastRaf=now;browserClock.rafCallbacks++;requestAnimationFrame(browserTick);
  }
  requestAnimationFrame(browserTick);
  const longTasks={count:0,over250ms:0,maxMs:0,totalMs:0};
  longTasks.reset=()=>{longTasks.count=longTasks.over250ms=longTasks.maxMs=longTasks.totalMs=0;};
  longTasks.snapshot=()=>({count:longTasks.count,over250ms:longTasks.over250ms,maxMs:longTasks.maxMs,totalMs:longTasks.totalMs,
   caveat:'Browser long tasks are main-thread, NOT GPU queue execution'});
  window.__belleLongTasks=longTasks;
  try{new PerformanceObserver(list=>{for(const task of list.getEntries()){
   longTasks.count++;longTasks.totalMs+=task.duration;longTasks.maxMs=Math.max(longTasks.maxMs,task.duration);
   if(task.duration>250)longTasks.over250ms++;
  }}).observe({type:'longtask'});}catch{/* availability is not invented */}
 });
 const sourcePageError=err=>report.errors.push(err.message);
 const sourceConsoleError=msg=>{if(msg.type()==='error')report.errors.push(msg.text());};
 const sourceResponseError=r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());};
 const sourceRequestError=r=>report.failedRequests.push((r.failure()?.errorText||'failed')+' '+r.url());
 page.on('pageerror',sourcePageError);page.on('console',sourceConsoleError);
 page.on('response',sourceResponseError);page.on('requestfailed',sourceRequestError);
 const navigationStarted=Date.now();
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1'+(mode==='diagnostic'?'&perfProbe=1':'&locationPerf=1')+(hoverV3?'&hoverPhysics=v3':''),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state));
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready',{timeout:1000});
 report.welcomeReadyMs=Date.now()-navigationStarted;
 report.startupLinks=await page.evaluate(()=>{const links=window.__belleStartupLinks();window.__belleEndLinkProbe();return links;});
 report.actualGpu=await page.locator('#game').evaluate(canvas=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())throw Error('Game WebGL2 unavailable');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');return {
   vendor:String(gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL??gl.VENDOR)),
   renderer:String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)),
   version:String(gl.getParameter(gl.VERSION))};
 });
 if(report.renderBackend==='angle-metal'&&(!/Metal/i.test(report.actualGpu.renderer)||/SwiftShader|llvmpipe|software rasterizer/i.test(report.actualGpu.renderer)))
  throw Error('The sustained profile requires a Metal renderer on macOS. Chrome reported '+report.actualGpu.renderer);
 await page.locator('.cinema-ride-picker > summary').click();
 if(hoverV3){
  await page.locator('.ride-options label').filter({has:page.locator('input[name="startup-vehicle"][value="'+hoverV3+'"]')}).click();
  await expect(page.locator('input[name="startup-vehicle"][value="'+hoverV3+'"]')).toBeChecked();
 }else await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 await expect(page.locator('body')).not.toHaveClass(/at-start/);
 report.rideStartedMs=Date.now()-navigationStarted;
 if(hoverV3){
  await expect(page.locator('#hover-hud')).toBeVisible();
  await expect(page.locator('#hover-hud')).toHaveAttribute('data-vehicle',hoverV3);
  await expect(page.locator('#hover-hud')).toHaveAttribute('data-flight-physics',hoverV3);
  await page.locator('#hover-hud [data-hover="takeoff"]').click();
  await expect(page.locator('#hover-mode')).toHaveText('IN FLIGHT');
  await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent())).toBeGreaterThan(.8);
  // Use the actual lift control and observe clearance; never teleport or alter collision data.
  await page.locator('#game').focus();await page.keyboard.down('e');
  try{await expect.poll(async()=>Number(await page.locator('#hover-altitude').textContent()),{timeout:30000}).toBeGreaterThan(18);}
  finally{await page.keyboard.up('e');}
  await expect(page.locator('#hover-hud')).toHaveAttribute('data-flight-physics',hoverV3);
  report.hoverV3.before=await page.locator('#hover-hud').evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent)}));
  if(!Number.isFinite(report.hoverV3.before.altitude)||report.hoverV3.before.altitude>36.5)throw Error('V3 flight altitude invalid');
 }
 // The QA observer is hidden during ride selection. Once play starts, keep
 // its idle disclosure collapsed until the separate GPS capture windows.
 if(mode==='full'&&!hoverV3)await page.locator('#location-perf > summary').click();
 // Welcome/ride start are not proof of the first input-responsive rendered frame.
 // firstPlayableMs remains null pending genuine frame-coupled input evidence.
 async function settings(){
  if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
  await page.locator('#settings-open').click();
  await expect(page.locator('#settings')).toBeVisible();
 }
 await settings();
 // Keep the actual quality tier identical between FULL and DIAGNOSTIC on each viewport.
 // Only localhost perfProbe reductions may differ; never attribute a High→Smooth change to scene reduction.
 await expect(page.locator('#quality')).toHaveValue(quality);
 await page.locator('#alternate-style').selectOption(artStyle);
 if(artDetail==='extra-high')await page.locator('#alternate-detail').selectOption(artDetail);
 await expect(page.locator('#alternate-style')).toHaveValue(artStyle);
 const readArt=()=>page.locator('#game').evaluate(e=>({filter:getComputedStyle(e).filter,style:document.querySelector('#alternate-style')?.value,detail:document.querySelector('#alternate-detail')?.value,status:document.querySelector('#alternate-style-status')?.textContent}));
 const expectedArt=r=>r.style===artStyle&&(artDetail==='extra-high'?r.detail===artDetail&&r.status?.startsWith('Extra High')&&r.filter==='none':artStyle==='original'?r.filter==='none':r.filter.includes('belle-alternate-'+artStyle+'-v1'));
 report.artBefore=await readArt();if(!expectedArt(report.artBefore))throw Error('Art mode not applied');
 if(mode==='diagnostic')await expect(page.locator('#performance-probe-warning')).toBeVisible();
 else await expect(page.locator('#performance-probe-warning')).toHaveCount(0);
 const panel=page.locator('#ride-profile');
 await expect(panel).toBeAttached();
 await panel.locator('summary').click();
 // Start independent observers before the profiler/menu transition. Resetting
 // after closing Settings would miss the preceding render of an early stall.
 let cdp=null,initialCounters=null,cpuProbeStart=Date.now();
 try{
  cdp=await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  initialCounters=(await cdp.send('Performance.getMetrics')).metrics;
  cpuProbeStart=Date.now();
 }catch(error){report.probeErrors.push('CDP initial counters: '+String(error));}
 try{await page.evaluate(()=>{window.__belleBrowserClock?.reset?.();window.__belleLongTasks?.reset?.();window.__belleObserverWindow?.reset?.();});}
 catch(error){report.probeErrors.push('Browser probe reset: '+String(error));}
 await panel.getByRole('button',{name:'Start 10-minute capture'}).click();
 await page.locator('[data-close="settings"]').click();
 await page.locator('#game').focus();
 let reassertions=0,inFlight=false,heartbeatError=null,pendingHeartbeat=Promise.resolve();
 const holdStarted=performance.now();
 await page.keyboard.down('w');
 // This timer is outside the game event loop: reassert real input, never pose.
 const heartbeat=setInterval(()=>{
  if(inFlight)return;inFlight=true;
  pendingHeartbeat=page.keyboard.down('w').then(()=>reassertions++,error=>{heartbeatError=String(error);}).finally(()=>{inFlight=false;});
 },450);
 try{await page.waitForTimeout(seconds*1000);}finally{clearInterval(heartbeat);await pendingHeartbeat;await page.keyboard.up('w');}
 if(hoverV3){
  report.hoverV3.holdWallMs=performance.now()-holdStarted;
  report.hoverV3.after=await page.locator('#hover-hud').evaluate(e=>({...e.dataset,altitude:Number(document.querySelector('#hover-altitude')?.textContent)}));
 }
 report.input={...(await page.evaluate(()=>window.__belleInputReceipts||{keydowns:0,repeats:0,blurs:0})),reassertions,heartbeatError};
 try{report.browserSchedulerProbe=await page.evaluate(()=>({
  observationWindow:window.__belleObserverWindow?.finish?.()??null,
  clock:window.__belleBrowserClock?.snapshot?.()??null,
  longTasks:window.__belleLongTasks?.snapshot?.()??null
 }));}catch(error){report.probeErrors.push('Browser scheduler snapshot: '+String(error));}
 try{
  if(cdp&&initialCounters){
   const subsequent=(await cdp.send('Performance.getMetrics')).metrics;
   const before=Object.fromEntries(initialCounters.map(x=>[x.name,x.value]));
   const after=Object.fromEntries(subsequent.map(x=>[x.name,x.value]));
   const durations=['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','V8CompileDuration'];
   report.cdpCpuProbe={wallSeconds:(Date.now()-cpuProbeStart)/1000,
    windowScope:'CDP counters begin before the ride profile starts with Settings open and end after genuine W-keyup; includes the menu/focus prelude, not only the requested riding window.',
    durationsSeconds:Object.fromEntries(durations.filter(k=>Number.isFinite(before[k])&&Number.isFinite(after[k]))
     .map(k=>[k,Math.max(0,after[k]-before[k])])),
    endJsHeapUsedBytes:after.JSHeapUsedSize??null,
    caveat:'Chrome DevTools main-thread counters over the stated observer window, NOT GPU time or VRAM'};
  }
 }catch(error){report.probeErrors.push('CDP ending counters: '+String(error));}
 try{await cdp?.detach();}catch{/* observer cleanup cannot waive test results */}
 report.holdWallMs=performance.now()-holdStarted;
 await settings();
 report.artAfter=await readArt();if(!expectedArt(report.artAfter))throw Error('Art mode changed during ride');
 // Local RideProfile finishes on real W-keyup; keyboard input and GPU frames are unmodified.
 if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click();
 await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();
 report.profile=JSON.parse(await panel.locator('textarea').inputValue());
 if(report.profile.stopReason!=='trusted-W-keyup')throw Error('Capture did not end on real trusted keyboard release');
 report.memory=await page.evaluate(()=>({
  jsHeap:performance.memory?{usedBytes:performance.memory.usedJSHeapSize,limitBytes:performance.memory.jsHeapSizeLimit}:null,
  userAgent:navigator.userAgent,deviceMemoryGB:navigator.deviceMemory??null,
  caveat:'JS heap is not total device RAM or GPU VRAM; physical device profiling still required'
 }));
 await page.locator('[data-close="settings"]').click();
 await page.screenshot({path:resolve(output,'riding-end.png'),timeout:180000});
 const stats=report.profile;
 report.frameQualityAccepted=stats.metrics?.frameMs?.p95<=50&&stats.over250ms===0;
 const keyReceived=report.input.keydowns>=1&&report.input.keyups>=1&&!report.input.heartbeatError;
 report.passed=keyReceived&&stats.frames>=8&&stats.metrics?.frameMs?.p95!==null&&
  stats.movingSeconds>=5&&stats.distanceMetres>=3&&report.frameQualityAccepted&&!report.errors.length&&!report.failedRequests.length;
 report.classification=stats.frames<8?'insufficient-rendered-frames':!keyReceived?'input-not-delivered':
  stats.distanceMetres<3?'render-starved-or-blocked-motion':report.frameQualityAccepted?'frame-budget-met':'stalls-detected';
 // A reduced-scene or software-browser success is never release approval.
 report.releasePerformanceVerified=false;
 report.baselinePassed=report.passed;
 report.artChecks={nativeMetal:report.renderBackend==='angle-metal'&&/Metal/i.test(report.actualGpu?.renderer||'')&&!/SwiftShader|llvmpipe|software rasterizer/i.test(report.actualGpu?.renderer||''),fullScene:stats.settingsAtStart?.diagnosticReduction===false&&stats.settings?.diagnosticReduction===false,requestedQuality:stats.settingsAtStart?.quality===quality&&stats.settings?.quality===quality,ninetySeconds:report.holdWallMs>=90000&&stats.activeSeconds>=89,completeSamples:stats.frames===stats.sampledFrames&&stats.droppedFrameSamples===0&&stats.invalidSamples===0&&stats.invalidMetricSamples===0,uninterrupted:stats.visibilityInterruptions===0&&stats.hiddenSeconds===0,originalFrameBudget:report.frameQualityAccepted,preferred40ms:Number.isFinite(stats.metrics?.frameMs?.p95)&&stats.metrics.frameMs.p95<=40,callbackStalls:report.browserSchedulerProbe?.clock?.over250ms===0};
 // Preferred 40 ms is reported separately; no physical iPad or GPU-present timing claim.
 report.passed=report.baselinePassed&&Object.entries(report.artChecks).every(([k,v])=>k==='preferred40ms'||v);
 if(!report.passed)report.errors.push('Art diagnostic gates: '+Object.entries(report.artChecks).filter(([k,v])=>k!=='preferred40ms'&&!v).map(([k])=>k).join(', '));
 if(hoverV3){
  const v=report.hoverV3;
  v.checks={selectedProfile:v.before.flightPhysics===hoverV3&&v.after.flightPhysics===hoverV3&&stats.settingsAtStart?.vehicle===hoverV3&&stats.settings?.vehicle===hoverV3,
   nativeMetal:report.renderBackend==='angle-metal'&&/Metal/i.test(report.actualGpu?.renderer||'')&&!/SwiftShader|llvmpipe|software rasterizer/i.test(report.actualGpu?.renderer||''),
   fullScene:stats.settingsAtStart?.diagnosticReduction===false&&stats.settings?.diagnosticReduction===false,
   requestedQuality:stats.settingsAtStart?.quality===quality&&stats.settings?.quality===quality,
   ninetySecondWindow:v.holdWallMs>=seconds*1000&&stats.activeSeconds>=seconds-1,
   completeSamples:stats.frames===stats.sampledFrames&&stats.droppedFrameSamples===0&&stats.invalidSamples===0&&stats.invalidMetricSamples===0,
   uninterrupted:stats.visibilityInterruptions===0&&stats.hiddenSeconds===0,
   boundedFlight:Number.isFinite(v.after.altitude)&&v.after.altitude>=0&&v.after.altitude<=36.5,
   originalFrameBudget:Number.isFinite(stats.metrics?.frameMs?.p95)&&stats.metrics.frameMs.p95<=50&&stats.over250ms===0,
   originalInputAndMotion:report.baselinePassed};
  report.passed=report.baselinePassed&&Object.values(v.checks).every(Boolean);
  if(!report.passed)report.errors.push('V3 gate failures: '+Object.entries(v.checks).filter(([,ok])=>!ok).map(([name])=>name).join(', '));
 }
 // The separate protected GPS/release gate remains mandatory.
}catch(error){
 report.errors.push(String(error?.stack||error));
 if(page)report.startupAtFailure=await page.evaluate(()=>({
  visible:document.visibilityState,focused:document.hasFocus(),loading:document.querySelector('#loading')?.textContent,
  telemetry:window.__belleStartupProfile?.(),callbacks:window.__belleBrowserClock?.snapshot?.(),links:window.__belleStartupLinks?.()
 })).catch(()=>null);
 if(hoverV3&&page)await page.screenshot({path:resolve(output,'failure.png'),timeout:15000}).catch(()=>{});
}
finally{
 report.elapsedWallMs=Date.now()-begin;
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 if(browser)await browser.close().catch(()=>{});
 await new Promise(ok=>server.close(ok));
}
console.log(JSON.stringify({passed:report.passed,mode,device,renderBackend:report.renderBackend,renderer:report.actualGpu?.renderer,classification:report.classification,frames:report.profile?.frames,
 movingSeconds:report.profile?.movingSeconds,distanceMetres:report.profile?.distanceMetres,
 p50:report.profile?.metrics?.frameMs?.p50,p95:report.profile?.metrics?.frameMs?.p95,
 p99:report.profile?.metrics?.frameMs?.p99,baselinePassed:report.baselinePassed,
 gps:report.gpsRegression?{passed:report.gpsRegression.passed,syntheticSensors:true,states:Object.fromEntries(Object.entries(report.gpsRegression.states).map(([name,value])=>[name,{frames:value.renderedFrames,p95Ms:value.frameIntervalsMs?.p95Ms,stallsOver250ms:value.stalls.over250Ms}])),errors:report.gpsRegression.errors.slice(0,2)}:null,
 errors:report.errors.slice(0,3)}));
if(!report.passed)process.exitCode=1;
