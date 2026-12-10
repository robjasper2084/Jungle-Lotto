/** Actual candidate Belle Isle WebGL game in desktop Chrome.
 * Read-only evidence from the running simulator; no mock scene or fake vehicle
 * poses. SwiftShader GPU numbers are not native desktop/iPad acceptance.
 */
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile,stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {resolve,sep,extname} from 'node:path';

const repo=resolve(import.meta.dirname,'..');
const project=resolve(repo,'lottominded-ultra.io/games/gothtechnology2');
const root=resolve(project,'belle-isle-source/game/dist');
const out=resolve(process.env.BELLE_AUTONOMOUS_DESKTOP_OUTPUT??resolve(process.env.RUNNER_TEMP??'/tmp','belle-autonomous-desktop'));
const require=createRequire(resolve(project,'package.json'));
const {chromium,expect}=require('@playwright/test');
const viewport={width:1440,height:900};
const report={
 scope:'Actual compiled Belle Isle game in native desktop Chrome. Software SwiftShader, not native GPU speed certification.',
 head:process.env.BELLE_AUTONOMOUS_SOURCE_SHA??process.env.GITHUB_SHA??null,
 workflowSha:process.env.GITHUB_SHA??null,
 started:new Date().toISOString(),viewport,deviceScaleFactor:1,requestedQuality:'high',
 passed:false,assertions:[],samples:[],screenshots:[],errors:[],warnings:[]
};
await mkdir(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml',
 '.glb':'model/gltf-binary','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=createServer(async(req,res)=>{
 try{
  let name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(name==='/favicon.ico'){res.writeHead(204).end();return;}
  let file=resolve(root,'.'+name);
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if((await stat(file)).isDirectory())file=resolve(file,'index.html');
  const size=(await stat(file)).size;
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream',
   'Content-Length':size,'Cache-Control':'no-store'});
  if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404).end('Not found');}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port;
let browser,context,page;
const record=(name,evidence)=>report.assertions.push({name,passed:true,evidence});
const shot=async name=>{
 const file=resolve(out,name+'.png');
 await page.screenshot({path:file,timeout:90000});
 report.screenshots.push(file.split('/').at(-1));
};
const evidence=async()=>page.evaluate(()=>({
 fleet:typeof window.carTrafficStatus==='function'?window.carTrafficStatus():null,
 jetson:typeof window.autonomousJetsonStatus==='function'?window.autonomousJetsonStatus():null,
 quality:document.querySelector('#quality')?.value,
 profile:{...document.querySelector('#profile')?.dataset},
 rendering:(()=>{
  const canvas=document.querySelector('#game');
  const gl=canvas?.getContext('webgl2');
  return {width:canvas?.width,height:canvas?.height,
   hasWebGL:!!gl,contextLost:gl?.isContextLost?.()??null};
 })(),
 body:document.body.className
}));
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
// Aim using the game's EXISTING canvas pointer controls and the opt-in,
// read-only GDS camera. Never teleport NPCs or set internal camera transforms.
const frameGameEntity=async (getTarget,label,maxDistanceM)=>{
 const viewButton=page.locator('#view');
 if((await viewButton.getAttribute('aria-pressed'))!=='true')
  await viewButton.click({timeout:30000}); // First-person view can look up.
 const history=[];
 for(let attempt=0;attempt<7;attempt++){
  const target=await getTarget();
  assert.ok(target&&Number.isFinite(target.x)&&Number.isFinite(target.y)&&Number.isFinite(target.z),
   label+' must retain an authored world position');
  const sample=await page.evaluate(({x,y,z})=>{
   const camera=window.__gdsCamera?.();
   if(!camera?.position||!camera?.direction||camera.scene!=='exterior')
    return {unavailable:'Read-only gameplay camera not available'};
   const px=x-camera.position[0],py=y-camera.position[1],pz=z-camera.position[2];
   const hd=Math.hypot(px,pz),d=camera.direction;
   const wantedYaw=Math.atan2(px,pz),actualYaw=Math.atan2(d[0],d[2]);
   const yaw=Math.atan2(Math.sin(wantedYaw-actualYaw),Math.cos(wantedYaw-actualYaw));
   const elevation=Math.atan2(py,hd)-Math.atan2(d[1],Math.hypot(d[0],d[2]));
   return {yaw,elevation,distanceM:Math.hypot(px,py,pz),
    cameraPosition:camera.position,cameraDirection:camera.direction};
  },target);
  if(sample.unavailable)throw Error(label+': '+sample.unavailable);
  history.push({attempt,...sample,target});
  if(Math.abs(sample.yaw)<.12&&Math.abs(sample.elevation)<.12){
   assert.ok(sample.distanceM<=maxDistanceM,
    label+' is camera-aligned but too distant to qualify as meaningful visual evidence: '+Math.round(sample.distanceM)+' m > '+maxDistanceM+' m');
   return {label,framed:true,attempts:attempt+1,final:sample,target,history};
  }
  const dx=Math.max(-520,Math.min(520,-sample.yaw/.003));
  const dy=Math.max(-210,Math.min(210,-sample.elevation/.002));
  const startX=viewport.width/2,startY=viewport.height*.63;
  await page.mouse.move(startX,startY);
  await page.mouse.down();
  await page.mouse.move(startX+dx,startY+dy,{steps:16});
  await page.mouse.up();
  await delay(700);
 }
 const final=history.at(-1);
 throw new Error(label+' was loaded but not camera-framed through native mouse look: '+
  JSON.stringify({yaw:final?.yaw,elevation:final?.elevation,distanceM:final?.distanceM}));
};
// Travel through genuine Ride Menu, Guide and normal scene navigation.
// No NPC teleports, camera state writes or bypassing closed dialogs.
const travelGuide=async name=>{
 await page.locator('#tools-toggle').click({timeout:60000});
 await expect(page.locator('#ride-menu')).toHaveAttribute('open','',{timeout:30000});
 const button=page.locator('#map-open');
 await button.click({trial:true,timeout:60000});
 const rect=await button.boundingBox();
 assert.ok(rect&&rect.width>0&&rect.height>0,'Detroit Guide must have genuine pointer bounds');
 await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
 await expect(page.locator('#guide')).toHaveAttribute('open','',{timeout:30000});
 const card=page.locator('#landmarks .landmark').filter({
  has:page.locator('h3',{hasText:name})
 });
 assert.equal(await card.count(),1,'Guide must contain exactly one '+name+' destination');
 await card.getByRole('button',{name:'Travel to path'}).click({timeout:60000});
 await expect(page.locator('#guide')).not.toHaveAttribute('open','',{timeout:60000});
 if(await page.locator('#ride-menu').evaluate(menu=>menu.open))
  await page.locator('#ride-menu [data-close="ride-menu"]').click({timeout:30000});
 await expect(page.locator('#ride-menu')).not.toHaveAttribute('open','',{timeout:30000});
};
try{
 // A PR workflow SHA can identify a synthetic merge commit. Fail closed if
 // this actual checkout differs from the source claimed in our evidence.
 if(process.env.BELLE_AUTONOMOUS_SOURCE_SHA){
  report.checkoutHead=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
  assert.equal(report.checkoutHead,report.head,'Compiled browser evidence must match the exact PR head');
 }
 browser=await chromium.launch({channel:'chrome',
  headless:process.env.BELLE_AUTONOMOUS_DESKTOP_HEADED!=='1',
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']});
 report.browserVersion=browser.version();
 context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:false,hasTouch:false,
  reducedMotion:'no-preference',serviceWorkers:'block'});
 page=await context.newPage();page.setDefaultTimeout(120000);
 page.on('pageerror',e=>report.errors.push('page: '+e.message));
 page.on('console',m=>{
  if(m.type()==='error'||/graphics interrupted|context lost/i.test(m.text()))
   report.errors.push('console: '+m.text());
 });
 page.on('requestfailed',r=>{
  if(r.failure()?.errorText!=='net::ERR_ABORTED')
   report.errors.push('request: '+r.failure()?.errorText+' '+r.url());
 });
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 await page.goto(origin+'/?check=1&gds-capture=1',{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),
  null,{timeout:180000});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 record('Genuine game loaded to its normal desktop start screen',await page.title());

 // Interact through real UI, not by writing localStorage or invoking simulation.
 await page.locator('#welcome-settings').click();
 await expect(page.locator('#quality')).toBeVisible();
 await page.locator('#quality').selectOption('high');
 await page.locator('#fps').selectOption('60');
 await page.locator('#car-traffic').selectOption('on');
 await page.locator('#settings [data-close="settings"]').click();
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({has:page.locator('input[value="hoverbike"]')}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();
 await page.waitForFunction(()=>document.body.classList.contains('on-hoverbike')||
  document.querySelector('#start-label')?.textContent==='Try starting again',null,{timeout:150000});
 assert.ok(await page.locator('body').evaluate(el=>el.classList.contains('on-hoverbike')),
  'The real desktop game must begin normally.');
 record('Native desktop Start succeeded');

 // Only the actual compiled simulator can set these read-only check fields.
 await page.waitForFunction(()=>window.carTrafficStatus?.()?.total===10,
  null,{timeout:180000});
 const first=await evidence();
 assert.equal(first.quality,'high');
 assert.equal(first.fleet?.total,10);
 assert.equal(first.fleet?.cadillacs,2);
 assert.equal(first.fleet?.chryslers,8);
 assert.equal(first.fleet?.islandOnly,true);
 assert.equal(first.fleet?.cars?.length,10);
 assert.ok(first.fleet.parkingBays>=2,'Two genuine mapped parking bays required.');
 assert.ok(first.fleet.parkingDraws<=2,'Parking pads must share at most two static render submissions.');
 assert.equal(first.jetson?.enabled,true,'Actual coastline patrol must be valid.');
 assert.ok(first.jetson?.routeLength>800,'Patrol route must traverse the coastline.');
 assert.ok(first.rendering?.width>0&&first.rendering?.height>0&&first.rendering?.hasWebGL);
 assert.equal(first.rendering?.contextLost,false);
 record('Actual game uses exactly 2 Cadillacs, 8 Chryslers, valid island routes and parking pads',
  {total:first.fleet.total,cadillacs:first.fleet.cadillacs,chryslers:first.fleet.chryslers,
   islandOnly:first.fleet.islandOnly,parkingBays:first.fleet.parkingBays,
   parkingDraws:first.fleet.parkingDraws});
 record('Coastline Jetson patrol initialized in the real game',
  {routeLength:first.jetson.routeLength,loaded:first.jetson.oneAircraft,visible:first.jetson.visible});
 await shot('desktop-start-high');

 const started=Date.now();
 for(let i=0;i<12;i++){
  await delay(3000);
  const snapshot=await evidence();
  report.samples.push({wallSeconds:Math.round((Date.now()-started)/1000),
   fleet:snapshot.fleet,jetson:snapshot.jetson,quality:snapshot.quality,
   profile:snapshot.profile,rendering:snapshot.rendering});
  assert.equal(snapshot.fleet?.total,10,'Ambient fleet count must never increase or drop.');
  assert.equal(snapshot.fleet?.islandOnly,true,'All ambient cars stay on Belle Isle.');
  assert.equal(snapshot.rendering?.contextLost,false,'GPU context must not become lost.');
 }
 await shot('desktop-after-36s-high');
 // Multiple Chryslers share the same kind. Compare immutable fleet indices
 // instead of kinds so one stationary car cannot borrow another car's motion.
 report.vehicleMotion=first.fleet.cars.map(before=>{
  const distances=report.samples.flatMap(s=>s.fleet?.cars??[])
   .filter(after=>after.id===before.id)
   .map(after=>Math.hypot(before.x-after.x,before.z-after.z));
  return {id:before.id,kind:before.kind,maxObservedTravelM:Math.max(0,...distances)};
 });
 report.motionObserved=report.vehicleMotion.some(car=>car.maxObservedTravelM>.5);
 if(!report.motionObserved)
  report.warnings.push('No individually identified ambient car advanced >0.5m in sampled wall time; software-renderer motion proof remains open.');
 if(report.errors.length)throw new Error('Game emitted '+report.errors.length+' uncaught browser/asset errors.');
 record('36-second desktop observation retained all ten cars without WebGL context loss',
  {sampleCount:report.samples.length,motionObserved:report.motionObserved,vehicleMotion:report.vehicleMotion});

 // The bridge-start camera is >1 km from the island fleet: initialization
 // alone cannot prove any NPC car is instantiated or visibly rendered. Use
 // the normal Guide's Travel to path control to visit a genuine island road.
 // This retains the player's normal camera, terrain and High-quality graphics.
 const skipFirstRide=page.getByRole('button',{name:'Skip',exact:true});
 if(await skipFirstRide.isVisible())await skipFirstRide.click({timeout:30000});
 // Use mapped statue path near the Chrysler road rather than the far fountain.
 await travelGuide('James Scott statue');
 await page.waitForFunction(()=>{
  const fleet=window.carTrafficStatus?.();
  return fleet?.visible>0&&fleet.cars.some(c=>
   c.kind.startsWith('chrysler')&&c.modelReady&&c.distance!==null&&c.distance<115&&c.lod!==null);
 },null,{timeout:150000});
 const island=await evidence();
 assert.equal(island.quality,'high');
 assert.equal(island.fleet.total,10);
 assert.equal(island.fleet.islandOnly,true);
 assert.equal(island.rendering.contextLost,false);
 const near=island.fleet.cars.filter(c=>c.kind.startsWith('chrysler')&&
  c.modelReady&&c.distance!==null&&c.distance<115&&c.lod!==null);
 record('Real Chrysler NPC geometry is loaded near the player on Belle Isle',
  {landmark:'James Scott statue',nearChryslers:near.map(c=>({
   id:c.id,kind:c.kind,distanceM:Math.round(c.distance),lod:c.lod,
   state:c.mode
  })),visibleFleetCount:island.fleet.visible});
 // Model-loaded and a draw call are NOT screenshot proof. Frame a nearby
 // live Chrysler with real player mouse-look before retaining pixel evidence.
 const chrysler=near.sort((a,b)=>a.distance-b.distance)[0];
 const framedChrysler=await frameGameEntity(async()=>{
  const current=(await evidence()).fleet.cars.find(c=>c.id===chrysler.id);
  return current?{x:current.x,y:3.4,z:current.z}:null;
 },'Chrysler 300',90);
 report.visualFraming={chrysler:framedChrysler};
 record('A genuine Chrysler NPC is centered by ordinary gameplay camera controls',
  {id:chrysler.id,lod:chrysler.lod,distance:framedChrysler.final.distanceM,
   yawErrorRad:framedChrysler.final.yaw,pitchErrorRad:framedChrysler.final.elevation});
 await delay(700);
 await shot('desktop-island-chrysler-high');

 // Fountain screenshot was 565m from the Jetson: visit a real mapped shore stop.
 await travelGuide('Harbor Master');
 // A valid route is not proof of a rendered aircraft. Wait for the single
 // high-detail authored Jetson GLB to be loaded and visible on Belle Isle.
 await page.waitForFunction(()=>{
  const state=window.autonomousJetsonStatus?.();
  return state?.enabled&&state.oneAircraft&&state.visible;
 },null,{timeout:150000});
 const patrol=await evidence();
 assert.equal(patrol.jetson.oneAircraft,true);
 assert.equal(patrol.jetson.visible,true);
 assert.equal(patrol.rendering.contextLost,false);
 assert.equal(patrol.quality,'high');
 record('Actual authored Jetson ONE is loaded and visible on the coastline patrol',
  {landmark:'Harbor Master',routeLengthM:patrol.jetson.routeLength,
   loaded:patrol.jetson.oneAircraft,visible:patrol.jetson.visible});
 // The authored aerial model must also enter the actual gameplay camera,
 // not merely set sceneObject.visible=true out of the screen.
 const framedJetson=await frameGameEntity(async()=>{
  const status=(await evidence()).jetson;
  return status?.pose??null;
 },'Autonomous Jetson ONE',175);
 report.visualFraming.jetson=framedJetson;
 record('Actual Jetson ONE patrol is camera-framed using native mouse look',
  {distance:framedJetson.final.distanceM,
   yawErrorRad:framedJetson.final.yaw,pitchErrorRad:framedJetson.final.elevation});
 await delay(700);
 await shot('desktop-island-jetson-patrol-high');
 report.manualVisualReviewRequired=true;
 report.warnings.push('Near-range player-camera screenshots require independent visual review for actual Chrysler and Jetson silhouettes, occlusion and detail. Loaded and aligned alone are not pixel proof.');
 if(report.errors.length)throw new Error('Game emitted '+report.errors.length+' browser or asset errors after Guide travel.');
 report.passed=true;
}catch(err){
 report.errors.push('assertion: '+(err?.stack??String(err)));
 if(page)try{await shot('desktop-failure');}catch{}
}finally{
 report.finished=new Date().toISOString();
 await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,assertions:report.assertions,
  motionObserved:report.motionObserved,screenshots:report.screenshots,
  errors:report.errors,warnings:report.warnings},null,2));
 await context?.close().catch(()=>{});await browser?.close().catch(()=>{});
 await new Promise(ok=>server.close(ok));
}
if(!report.passed)process.exitCode=1;
