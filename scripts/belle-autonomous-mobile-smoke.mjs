/** PR #365 mobile-emulated WebGL smoke.
 * Genuine compiled game in headless Chrome, 393x852 CSS pixels, touch,
 * CPU and network emulation. This is NOT physical iPhone/iPad validation,
 * actual battery/thermal testing, or native GPU-performance certification.
 */
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {stat,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {resolve,sep,extname} from 'node:path';

const repo=resolve(import.meta.dirname,'..');
const project=resolve(repo,'lottominded-ultra.io/games/gothtechnology2');
const root=resolve(project,'belle-isle-source/game/dist');
const out=resolve(process.env.BELLE_AUTONOMOUS_MOBILE_OUTPUT??resolve(process.env.RUNNER_TEMP??'/tmp','belle-autonomous-mobile'));
const {chromium,expect}=createRequire(resolve(project,'package.json'))('@playwright/test');
const viewport={width:393,height:852},dpr=2;
const report={
 kind:'mobile-emulation',scope:'Actual compiled Belle Isle game, touch-enabled headless desktop Chrome with SwiftShader',
 limitation:'Not physical iPhone 15 Pro or native iPad. JS heap and event-loop samples are proxies, not battery, thermal, GPU-memory or sustainable hardware FPS measurements.',
 head:process.env.BELLE_AUTONOMOUS_SOURCE_SHA??process.env.GITHUB_SHA??null,
 workflowSha:process.env.GITHUB_SHA??null,started:new Date().toISOString(),
 viewport,deviceScaleFactor:dpr,
 hardware:{mobileViewport:true,hasTouch:true,softwareWebGL:true,cpuThrottleRate:3,
  network:{latencyMs:75,downlinkMbps:16,uplinkMbps:3},startupUnthrottled:true},
 qualityRequested:'high',fpsTarget:30,
 // Functional emulation is independent from native Metal/iPad acceptance.
 performanceVerified:false,physicalDeviceVerified:false,
 passed:false,checks:[],samples:[],screenshots:[],errors:[],warnings:[],touchEvents:[]
};
await mkdir(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml',
 '.glb':'model/gltf-binary','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  let file=resolve(root,'.'+pathname);
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if((await stat(file)).isDirectory())file=resolve(file,'index.html');
  const size=(await stat(file)).size;
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
   'Content-Length':size,'Cache-Control':'no-store'});
  if(req.method==='HEAD')res.end();
  else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404).end('Not found');}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port;
let browser,context,page,cdp;
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
const pass=(name,data)=>report.checks.push({name,passed:true,data});
const shot=async name=>{
 const file=resolve(out,name+'.png');
 await page.screenshot({path:file,timeout:90000,animations:'disabled'});
 report.screenshots.push(name+'.png');
};

const readTrunkFrame=()=>page.evaluate(()=>window.__belleCadillacFrame?.()??null);
const captureTrunkFrame=async(name,open,previous,deadline)=>{
 const remaining=deadline-Date.now();
 assert.ok(remaining>0,'Trunk render evidence exceeded the existing 120-second transition deadline');
 const handle=await page.waitForFunction(({previous,open})=>{
  const frame=window.__belleCadillacFrame?.();
  return frame&&Number.isSafeInteger(frame.frame)&&frame.frame>previous&&frame.open===open&&frame.progress===Number(open)?frame:false;
 },{previous,open},{timeout:remaining});
 const verified=await handle.jsonValue();
 await handle.dispose();
 assert.ok(Date.now()<=deadline,'Trunk render evidence exceeded the existing 120-second transition deadline');
 await shot(name);
 const after=await readTrunkFrame();
 assert.ok(after&&after.frame>=verified.frame&&after.open===open&&after.progress===Number(open),
  'The rendered trunk endpoint must remain valid through screenshot capture');
 return {verified,after};
};
const getBudget=async()=>{
 const metrics=await cdp.send('Performance.getMetrics');
 const items=Object.fromEntries(metrics.metrics.map(x=>[x.name,x.value]));
 // Do not accidentally turn an absent CDP heap counter into a 0 MiB pass.
 if(!Number.isFinite(items.JSHeapUsedSize)||items.JSHeapUsedSize<=0||
    !Number.isFinite(items.JSHeapTotalSize)||items.JSHeapTotalSize<items.JSHeapUsedSize)
  throw new Error('V8 heap measurement unavailable; mobile memory gate cannot pass');
 return {jsHeapUsedMiB:Math.round((items.JSHeapUsedSize??0)/1048576*100)/100,
  jsHeapTotalMiB:Math.round((items.JSHeapTotalSize??0)/1048576*100)/100,
  nodes:items.Nodes??null,layoutCount:items.LayoutCount??null,taskDurationSec:items.TaskDuration??null};
};
const snapshot=async()=>page.evaluate(()=>{
 const fleet=window.carTrafficStatus?.()??null;
 const jetson=window.autonomousJetsonStatus?.()??null;
 const canvas=document.querySelector('#game'),gl=canvas?.getContext('webgl2');
 const p=window.__autonomousMobileProbe;
 return {
  fleet,jetson,graphics:{quality:document.querySelector('#quality')?.value,
   fpsTarget:document.querySelector('#fps')?.value,profile:{...document.querySelector('#profile')?.dataset}},
  render:{canvasWidth:canvas?.width??0,canvasHeight:canvas?.height??0,webgl:!!gl,
   contextLost:gl?.isContextLost?.()??null},
  ui:{inGame:document.querySelector('#ridehud')?.hidden===false,
   menuOpen:document.querySelector('#ride-menu')?.open,
   viewVisible:!!document.querySelector('#view')?.getClientRects().length,
   touchZoneVisible:document.querySelector('#touch-zone')?.hidden===false},
  frame: p?{total:p.frameCount,over50:p.over50,over250:p.over250,
   worstMs:p.worstMs,p95Ms:p.ms.length?([...p.ms].sort((a,b)=>a-b)[Math.floor((p.ms.length-1)*.95)]??null):null,
   samples:p.ms.length}:null,
  trustedEvents:p?.events??[]
 };
});
const accessible=async locator=>locator.evaluate(el=>{
 const b=el.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2,hit=document.elementFromPoint(cx,cy);
 return {x:cx,y:cy,width:b.width,height:b.height,
  inside:cx>=0&&cy>=0&&cx<innerWidth&&cy<innerHeight,
  hit:hit===el||el.contains(hit),tag:hit?.tagName??null};
});
const validateFleet=state=>{
 assert.equal(state.fleet?.total,10,'Game must retain exactly ten ambient road cars');
 assert.equal(state.fleet?.chryslers,8);
 assert.equal(state.fleet?.cadillacs,2);
 assert.equal(state.fleet?.islandOnly,true,'All ten road cars must remain on Belle Isle');
 assert.ok(state.fleet?.parkingBays>=2,'At least two terrain-validated parking bays are required');
 assert.ok(state.fleet?.parkingDraws<=2,'All parking asphalt and lines must use <=2 static draw meshes');
 assert.ok(state.fleet?.parkingGeometryBytes<=1.5*1024*1024,
  'Parking meshes must remain below 1.5 MiB of geometry buffers');
 assert.ok(state.fleet?.cars?.length===10);
 assert.equal(state.render.contextLost,false,'No WebGL context loss');
 assert.ok(state.render.webgl&&state.render.canvasWidth>0&&state.render.canvasHeight>0);
 assert.equal(state.graphics.quality,'high','Do not silently downgrade the requested High graphics setting');
 assert.equal(state.graphics.fpsTarget,'30');
 assert.ok(state.jetson?.enabled&&state.jetson.routeLength>8000&&state.jetson.routeLength<15000,
  'Patrol must use the actual island perimeter');
 // The visible Chrysler LOD tier must be consistent with the unchanged
 // renderer thresholds; absent near cars do not count as visual popping proof.
 for(const car of state.fleet.cars){
  if(!car.kind.startsWith('chrysler')||car.lod===null||car.distance===null)continue;
  assert.equal(car.lod,car.distance<35?0:car.distance<105?1:2,
   'Actual Chrysler LOD must match distance-based source thresholds');
 }
};
const dismissFirstRideOverlay=async()=>{
 // Screenshot proof must show rendered vehicles rather than an onboarding
 // card. Dismiss this through the visible player touch UI, not game internals.
 const skip=page.getByRole('button',{name:'Skip',exact:true});
 if(await skip.isVisible()){
  await skip.tap({timeout:30000});
  await expect(skip).toBeHidden({timeout:30000});
 }
};
const startRide=async vehicle=>{
 const picker=page.locator('.cinema-ride-picker');
 if(!(await picker.evaluate(el=>el.open)))
  await picker.locator('summary').tap();
 const ride=page.locator('.ride-options label').filter({has:page.locator('input[value="'+vehicle+'"]')});
 await ride.scrollIntoViewIfNeeded({timeout:60000});
 await ride.tap({timeout:60000});
 await expect(page.locator('input[name="startup-vehicle"][value="'+vehicle+'"]')).toBeChecked();
 await page.getByRole('button',{name:'Use this ride',exact:true}).tap({timeout:60000});
 await expect(page.locator('#start')).toBeEnabled({timeout:180000});
 await page.locator('#start').tap();
 await page.waitForFunction(()=>document.querySelector('#ridehud')?.hidden===false||
  document.querySelector('#start-label')?.textContent==='Try starting again',
  null,{timeout:240000});
 assert.equal(await page.locator('#ridehud').evaluate(el=>el.hidden),false,
  'Real game must enter riding state with native touch.');
};
try{
 // A PR workflow SHA can identify a synthetic merge commit. Fail closed if
 // this actual checkout differs from the source claimed in our evidence.
 if(process.env.BELLE_AUTONOMOUS_SOURCE_SHA){
  report.checkoutHead=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
  assert.equal(report.checkoutHead,report.head,'Compiled browser evidence must match the exact PR head');
 }
 browser=await chromium.launch({channel:'chrome',headless:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader',
   '--enable-precise-memory-info','--gpu-watchdog-timeout-seconds=60']});
 report.browserVersion=browser.version();
 context=await browser.newContext({viewport,deviceScaleFactor:dpr,
  isMobile:true,hasTouch:true,reducedMotion:'no-preference',
  serviceWorkers:'block'});
 page=await context.newPage();
 page.setDefaultTimeout(120000);
 cdp=await context.newCDPSession(page);
 await cdp.send('Performance.enable');
 await page.addInitScript(()=>{
  const probe={events:[],ms:[],frameCount:0,over50:0,over250:0,worstMs:0,previous:0};
  window.__autonomousMobileProbe=probe;
  document.addEventListener('pointerdown',e=>{
   const el=e.target.closest?.('#view,[data-cadillac-action="trunk"],#main-menu-return,#tools-toggle');
   if(el)probe.events.push({target:el.id||el.getAttribute('data-cadillac-action'),trusted:e.isTrusted,
    pointerType:e.pointerType,at:performance.now()});
  },true);
  function tick(t){
   if(probe.previous){
    const ms=t-probe.previous;probe.frameCount++;
    if(ms>50)probe.over50++;
    if(ms>250)probe.over250++;
    probe.worstMs=Math.max(probe.worstMs,ms);
    if(probe.ms.length>=3000)probe.ms.shift();
    probe.ms.push(ms);
   }
   probe.previous=t;requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
 });
 page.on('pageerror',e=>report.errors.push('page: '+e.message));
 page.on('console',m=>{
  if(m.type()==='error'||/graphics interrupted|context lost/i.test(m.text()))
   report.errors.push('console: '+m.text());
 });
 page.on('requestfailed',r=>{
  const reason=r.failure()?.errorText;
  if(reason&&reason!=='net::ERR_ABORTED')
   report.errors.push('request: '+reason+' '+r.url());
 });
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 await page.goto(origin+'/?check=1&gds-capture=1',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),
  null,{timeout:200000});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 pass('Touch-compatible mobile start screen loaded',{viewport,deviceScaleFactor:dpr});

 await page.locator('#welcome-settings').tap();
 await expect(page.locator('#quality')).toBeVisible();
 await page.locator('#quality').selectOption('high');
 await page.locator('#fps').selectOption('30');
 await page.locator('#car-traffic').selectOption('on');
 await page.locator('#touch').check();
 await page.locator('#settings [data-close="settings"]').tap();

 // Test the real gray Cadillac's user-access trunk control with trusted taps.
 await startRide('cadillac');
 await dismissFirstRideOverlay();
 await page.waitForFunction(()=>window.carTrafficStatus?.()?.total===10,
  null,{timeout:180000});
 const initial=await snapshot();
 validateFleet(initial);
 pass('Actual mobile game initializes 8 Chrysler 300s, 2 Cadillacs, and one island Jetson patrol',
  {fleet:initial.fleet.total,parkingBays:initial.fleet.parkingBays,
   parkingGeometryBytes:initial.fleet.parkingGeometryBytes,jetsonCircuitM:initial.jetson.routeLength});
 await shot('mobile-cadillac-high');

 // Activate mid-range mobile constraints only after the first real startup.
 // Otherwise static first-install downloads on software WebGL can mask all
 // interactive frame data and hit CI timeouts.
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:3});
 await cdp.send('Network.enable');
 await cdp.send('Network.emulateNetworkConditions',
  {offline:false,latency:75,downloadThroughput:16*1024*1024/8,
   uploadThroughput:3*1024*1024/8,connectionType:'cellular4g'});
 const beforeBudget=await getBudget();
 await page.locator('#tools-toggle').tap();
 const trunk=page.locator('#cadillac-controls [data-cadillac-action="trunk"]');
 await expect(trunk).toBeVisible();
 await trunk.scrollIntoViewIfNeeded();
 const rect=await accessible(trunk);
 assert.ok(rect.inside&&rect.hit,'The parked Cadillac trunk touch target must be unobstructed.');
 assert.ok(rect.width>=36&&rect.height>=36,'Trunk control touch target is too small.');
 if(rect.width<44||rect.height<44)
  report.warnings.push('Trunk target is smaller than 44x44 CSS pixels; touch comfort needs review.');
 const beforeOpen=await readTrunkFrame();
 assert.ok(beforeOpen&&Number.isSafeInteger(beforeOpen.frame)&&beforeOpen.open===false&&beforeOpen.progress===0,
  'A rendered closed playable Cadillac trunk must precede the open command');
 await trunk.tap();
 const openDeadline=Date.now()+120000;
 await expect(trunk).toHaveAttribute('aria-pressed','true',{timeout:120000});
 await expect(page.locator('#cadillac-access-feedback')).toContainText('Trunk opening');
 const openCapture=await captureTrunkFrame('mobile-cadillac-trunk-open',true,beforeOpen.frame,openDeadline);
 pass('Trusted mobile tap opens playable gray Cadillac trunk',{touchTarget:rect,renderedTrunk:openCapture});
 await page.locator('#tools-toggle').tap();
 await trunk.scrollIntoViewIfNeeded();
 const beforeClose=await readTrunkFrame();
 assert.ok(beforeClose&&Number.isSafeInteger(beforeClose.frame)&&beforeClose.open===true&&beforeClose.progress===1,
  'A rendered open playable Cadillac trunk must precede the close command');
 await trunk.tap();
 const closeDeadline=Date.now()+120000;
 await expect(trunk).toHaveAttribute('aria-pressed','false',{timeout:120000});
 const closeCapture=await captureTrunkFrame('mobile-cadillac-trunk-closed',false,beforeClose.frame,closeDeadline);
 pass('Mobile trunk closes before switching rides',{renderedTrunk:closeCapture});

 // Exclude startup, ride selection and touch-driven trunk animation from
 // the traffic-only animation cadence. This measures RAF completions under
 // the actual sustained 3x CPU throttle, not real GPU FPS on a mobile chip.
 const trafficFrameStart=(await snapshot()).frame;
 const started=Date.now();
 for(let i=0;i<7;i++){
  await delay(4000);
  const state=await snapshot(),budget=await getBudget();
  validateFleet(state);
  report.samples.push({phase:'cadillac-mobile-throttled',wallTimeMs:Date.now()-started,
   fleet:state.fleet,jetson:state.jetson,graphics:state.graphics,
   render:state.render,frame:state.frame,budget});
 }
 const afterBudget=await getBudget();
 const lastTrafficFrame=report.samples.at(-1)?.frame;
 const trafficElapsedSeconds=(Date.now()-started)/1000;
 const trafficRafFrames=(lastTrafficFrame?.total??0)-(trafficFrameStart?.total??0);
 const trafficLongIntervals=(lastTrafficFrame?.over250??0)-(trafficFrameStart?.over250??0);
 report.trafficFrameWindow={
  phase:'active-cadillac-traffic-under-3x-cpu-throttle',
  elapsedSeconds:Math.round(trafficElapsedSeconds*100)/100,
  rafFrames:trafficRafFrames,
  observedRafHz:Math.round(trafficRafFrames/Math.max(.001,trafficElapsedSeconds)*100)/100,
  intervalsOver250Ms:trafficLongIntervals,
  rendering:'SwiftShader software WebGL',qualifiedNativePerformance:false,
 };
 assert.ok(trafficRafFrames>0&&Number.isFinite(report.trafficFrameWindow.observedRafHz),
  'Throttled traffic must produce actual animation frames before functional success');
 if(report.trafficFrameWindow.observedRafHz<25||trafficLongIntervals>0)
  report.warnings.push('Throttled software-rendered traffic ran at '+
   report.trafficFrameWindow.observedRafHz+' RAF/s with '+trafficLongIntervals+
   ' intervals >250ms; mobile rendering smoothness is not approved.');
 const maxHeap=Math.max(beforeBudget.jsHeapUsedMiB,afterBudget.jsHeapUsedMiB,
  ...report.samples.map(s=>s.budget.jsHeapUsedMiB));
 report.jsHeapPeakMiB=maxHeap;
 report.heapGrowthMiB=Math.round((afterBudget.jsHeapUsedMiB-beforeBudget.jsHeapUsedMiB)*100)/100;
 assert.ok(maxHeap<768,'Emulated mobile WebGL JS heap exceeded conservative 768 MiB diagnostic cap');
 pass('Throttled 28-second mobile observation retained ten vehicles and a live WebGL context',
  {peakJsHeapMiB:maxHeap,heapGrowthMiB:report.heapGrowthMiB,
   observations:report.samples.length,frames:report.samples.at(-1)?.frame,
   activeTrafficWindow:report.trafficFrameWindow});
 await shot('mobile-traffic-after-throttle');

 // Switch using the actual touch menu. Restore full startup speed while
 // preparing the large Jetson GLB, then reapply the mobile CPU throttle for
 // actual camera/touch interactions. The prior 28s traffic sample stayed
 // throttled throughout.
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 report.hardware.unthrottledJetsonAssetPreparation=true;
 await page.locator('#tools-toggle').tap();
 const menu=page.locator('#main-menu-return');
 await menu.scrollIntoViewIfNeeded();
 await menu.tap();
 await expect(page.locator('#welcome')).toBeVisible({timeout:120000});
 await startRide('jetson');
 await dismissFirstRideOverlay();
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:3});
 await page.waitForFunction(()=>document.querySelector('#ridehud')?.hidden===false,
  null,{timeout:180000});
 const view=page.locator('#view');
 await view.scrollIntoViewIfNeeded();
 const viewRect=await accessible(view);
 assert.ok(viewRect.inside&&viewRect.hit,'Jetson camera view toggle must be reachable by touch.');
 const beforeView=await view.getAttribute('aria-label');
 await view.tap();
 const afterView=await view.getAttribute('aria-label');
 assert.notEqual(beforeView,afterView,'Jetson camera mode must respond to real touch input.');
 pass('Jetson first/third-person camera toggle works with trusted mobile touch',
  {touchTarget:viewRect,before:beforeView,after:afterView});
 await shot('mobile-jetson-camera');

 // Real CDP touch gesture in the open right-hand viewing region.
 const x=viewport.width*.77,y=viewport.height*.57;
 await cdp.send('Input.dispatchTouchEvent',
  {type:'touchStart',touchPoints:[{x,y,id:17}]});
 await cdp.send('Input.dispatchTouchEvent',
  {type:'touchMove',touchPoints:[{x:x-36,y:y-20,id:17}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await delay(1500);
 const jetson=await snapshot();
 validateFleet(jetson);
 pass('Jetson camera touch gesture retains a valid rendering context',
  {viewToggle:afterView,liveWebGL:!jetson.render.contextLost,
   jetsonPatrol:jetson.jetson});
 await shot('mobile-jetson-touch-look');

 // Move through the player's actual touch Guide to a known island-side
 // landmark. Bridge-start checks alone cannot prove NPC models or active
 // Chrysler LOD choices because the ten island cars are far out of range.
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 await page.locator('#tools-toggle').tap();
 await expect(page.locator('#ride-menu')).toHaveAttribute('open','',{timeout:30000});
 const guideControl=page.locator('#map-open');
 await guideControl.scrollIntoViewIfNeeded({timeout:60000});
 await guideControl.tap({timeout:60000});
 await expect(page.locator('#guide')).toHaveAttribute('open','',{timeout:30000});
 const islandCard=page.locator('#landmarks .landmark').filter({
  has:page.locator('h3',{hasText:'James Scott statue'})
 });
 await islandCard.scrollIntoViewIfNeeded({timeout:60000});
 await islandCard.getByRole('button',{name:'Travel to path'}).tap({timeout:60000});
 await expect(page.locator('#guide')).not.toHaveAttribute('open','',{timeout:60000});
 // Travel closes the Guide, but the parent Ride menu is still modal in the
 // current game. Close it with the real UI to resume physics/render updates.
 if(await page.locator('#ride-menu').evaluate(menu=>menu.open)){
  await page.locator('#ride-menu [data-close="ride-menu"]').tap({timeout:30000});
 }
 await expect(page.locator('#ride-menu')).not.toHaveAttribute('open','',{timeout:30000});
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:3});
 await page.waitForFunction(()=>{
  const cars=window.carTrafficStatus?.()?.cars??[];
  return cars.some(c=>c.kind.startsWith('chrysler')&&c.modelReady&&
   c.distance!==null&&c.distance<90&&c.lod!==null);
 },null,{timeout:180000});
 const islandView=await snapshot();
 validateFleet(islandView);
 const visibleChryslers=islandView.fleet.cars.filter(c=>
  c.kind.startsWith('chrysler')&&c.modelReady&&c.distance!==null&&
  c.distance<90&&c.lod!==null);
 assert.ok(visibleChryslers.length>0,'Real Chrysler geometry must be visible at the island destination');
 report.samples.push({phase:'island-touch-guide',fleet:islandView.fleet,
  jetson:islandView.jetson,render:islandView.render,frame:islandView.frame,
  budget:await getBudget()});
 pass('Touch Guide reaches island and reveals real Chrysler 300 models and LOD choices',
  {landmark:'James Scott statue',
   chryslers:visibleChryslers.map(c=>({id:c.id,distanceM:c.distance,lod:c.lod})),
   parkingGeometryBytes:islandView.fleet.parkingGeometryBytes});
 await shot('mobile-island-chrysler-high');
 // A Jetson hundreds of metres away can be loaded but invisible in a screenshot.
 // Visit an existing shore-side Guide stop using ordinary trusted touch input.
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
 await page.locator('#tools-toggle').tap({timeout:60000});
 await expect(page.locator('#ride-menu')).toHaveAttribute('open','',{timeout:30000});
 await page.locator('#map-open').tap({timeout:60000});
 await expect(page.locator('#guide')).toHaveAttribute('open','',{timeout:30000});
 const harbor=page.locator('#landmarks .landmark').filter({
  has:page.locator('h3',{hasText:'Harbor Master'})
 });
 assert.equal(await harbor.count(),1,'Harbor Master must be available through the real Guide');
 await harbor.getByRole('button',{name:'Travel to path'}).tap({timeout:60000});
 await expect(page.locator('#guide')).not.toHaveAttribute('open','',{timeout:60000});
 if(await page.locator('#ride-menu').evaluate(menu=>menu.open))
  await page.locator('#ride-menu [data-close="ride-menu"]').tap({timeout:30000});
 await expect(page.locator('#ride-menu')).not.toHaveAttribute('open','',{timeout:30000});
 await page.waitForFunction(()=>{
  const jetson=window.autonomousJetsonStatus?.();
  return jetson?.oneAircraft===true&&jetson.visible===true;
 },null,{timeout:150000});
 const patrol=await snapshot();
 validateFleet(patrol);
 const jetsonDistanceM=await page.evaluate(()=>{
  const camera=window.__gdsCamera?.();
  const jetson=window.autonomousJetsonStatus?.()?.pose;
  if(!camera?.position||camera.scene!=='exterior'||!jetson)return null;
  return Math.hypot(jetson.x-camera.position[0],jetson.y-camera.position[1],jetson.z-camera.position[2]);
 });
 assert.ok(Number.isFinite(jetsonDistanceM)&&jetsonDistanceM<175,
  'Jetson must be close enough for a useful real-game screenshot, not merely loaded: '+jetsonDistanceM);
 report.manualVisualReviewRequired=true;
 pass('Touch Guide approaches loaded authored Jetson from Harbor Master',
  {loaded:patrol.jetson.oneAircraft,visible:patrol.jetson.visible,
   landmark:'Harbor Master',cameraDistanceM:jetsonDistanceM});
 await shot('mobile-island-jetson-patrol');
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:3});
 report.warnings.push('Near-range mobile screenshots need independent visual review; loaded/near actors do not prove visible silhouettes or exact pixels.');

 const allEvents=(await snapshot()).trustedEvents??[];
 report.touchEvents=allEvents;
 assert.ok(allEvents.some(e=>e.target==='trunk'&&e.trusted&&e.pointerType==='touch'),
  'At least one Cadillac trunk command must come from trusted touch input.');
 assert.ok(allEvents.some(e=>e.target==='view'&&e.trusted&&e.pointerType==='touch'),
  'Jetson camera toggle must come from trusted touch input.');
 const lodSamples=report.samples.flatMap(s=>s.fleet?.cars??[]).filter(c=>
  c.kind.startsWith('chrysler')&&c.lod!==null&&c.distance!==null);
 report.lodSamples=lodSamples.length;
 if(!lodSamples.length)
  report.warnings.push('No Chrysler observed inside the active LOD rendering range; image-to-image LOD popping remains unverified.');
 report.warnings.push('Physical thermal throttling, battery drain and sustained native GPU FPS require actual device measurements.');
 if(report.errors.length)throw new Error(report.errors.length+' uncaught browser/network errors were recorded.');
 report.passed=true;
}catch(error){
 report.errors.push('assertion: '+(error?.stack??String(error)));
 if(page)try{await shot('mobile-failure');}catch{}
}finally{
 report.finished=new Date().toISOString();
 await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,checks:report.checks,
  screenshots:report.screenshots,heapPeakMiB:report.jsHeapPeakMiB,
  activeTrafficWindow:report.trafficFrameWindow,performanceVerified:report.performanceVerified,
  errors:report.errors,warnings:report.warnings},null,2));
 await cdp?.detach().catch(()=>{});
 await context?.close().catch(()=>{});
 await browser?.close().catch(()=>{});
 await new Promise(ok=>server.close(ok));
}
if(!report.passed)process.exitCode=1;
