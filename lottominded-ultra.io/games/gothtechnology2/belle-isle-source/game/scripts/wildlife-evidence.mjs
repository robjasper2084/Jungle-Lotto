/** Native full-world wildlife evidence. All actions use shipped UI and trusted
 * keyboard input. The optional game hook is read-only; no pose, time, spawn,
 * navigation, visibility, renderer, or simulation mutation is permitted here.
 * Passing this lane is not artistic approval or physical iPad certification. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {installWildlifeInputObserver} from './wildlife-evidence-observer.mjs';
import {planPreserveApproach,preserveChaseAccess,wildlifeNavigationInput} from './wildlife-evidence-navigation.mjs';
import {createBirdPhaseReceipt,observeFreshBirdPhase} from './wildlife-evidence-phases.mjs';
import {captureNativePng,writeNativePng} from './wildlife-native-png.mjs';
import {runNativePngProof} from './wildlife-native-png-proof.mjs';

const game=resolve(import.meta.dirname,'..'),repository=resolve(game,'../../../../..');
const require=createRequire(resolve(game,'../../package.json'));
const {chromium,expect:rawExpect}=require('@playwright/test');
const expect=rawExpect.configure({timeout:180000});
const motion=process.env.BELLE_WILDLIFE_MOTION==='reduce'?'reduce':'no-preference';
const viewport={width:2560,height:1440};
const output=resolve(game,'output/wildlife-evidence',motion);
const requiredStages=['original-90-second-frame-budget','shoreline-fish-and-water-depth',
 'dog-swim-and-wet-coat-return','native-bird-perch-and-flight',
 'preserve-grazing-alert-flee-and-containment','dog-held-commands-and-recall','dog-worker-chase-and-recall',
 'dog-high-detail-rock-traversal','hero-swim-dive-and-validated-exit','seabreacher-breach-and-water-return','seabreacher-native-4k-optics'];
const report={schema:1,sourceHead:null,checkout:null,build:null,viewport,motion,quality:'high',cap:60,
 scope:'Full-world native Chrome Metal, 1440p High. Supplemental wildlife lane; original release and physical iPad gates remain separate.',
 physicalDeviceVerified:false,visualApproved:false,releasePerformanceVerified:false,
 sourceVerified:false,renderer:null,settings:null,performance:null,functional:[],screenshots:[],captureAttempts:[],birdPhaseObservations:[],nativePngQualification:null,
 errors:[],failedRequests:[],passed:false};
await mkdir(output,{recursive:true});
const server=createCoopStaticServer(resolve(game,'dist'));
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let browser,page;

async function menu(){
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
}
async function settings(){
 await menu();await page.locator('#settings-open').click();
 await expect(page.locator('#settings')).toBeVisible();
}
async function focused(){
 await page.bringToFront();
 const inReview=await page.locator('#seabreacher-review').isVisible();
 // A modal dialog makes the canvas inert. Keep actual keyboard focus inside
 // the dive lab while its capture-phase input handler owns the controls.
 await page.locator(inReview?'#z-compact':'#game').focus();
 const receipt=await page.evaluate(()=>({visible:document.visibilityState==='visible',focused:document.hasFocus(),
  game:document.activeElement?.id==='game',review:!!document.activeElement?.closest('#seabreacher-review')}));
 assert(receipt.visible&&receipt.focused&&(inReview?receipt.review:receipt.game),'The actual game input surface must remain visible and focused');
}
async function snapshot(){
 const state=await page.evaluate(()=>{
  if(typeof window.__belleWildlifeEvidence!=='function')throw Error('Read-only wildlife evidence hook unavailable. Build with VITE_BELLE_WILDLIFE_PREVIEW=1 and open wildlife-evidence=1.');
  return window.__belleWildlifeEvidence();
 });
 assert.equal(state?.version,1,'Unsupported wildlife evidence schema');
 assert.equal(state?.enabled,true,'Wildlife preview is not enabled in this build');
 assert.equal(state?.reducedMotion,motion==='reduce','Requested reduced-motion setting must reach the actual wildlife systems');
 assert.equal(state?.quality,'high','Wildlife evidence must retain High graphics throughout');
 assert.equal(state?.cap,60,'Wildlife evidence must retain its selected 60 FPS target');
 assert(state?.dog&&state?.deer&&state?.birds&&state?.fish,'Wildlife hook must report dog, deer, birds, and fish');
 assert.equal(state.deer.total,6,'The Nature Center preserve must contain exactly six deer');
 assert.equal(state.deer.insideCount,6,'A deer has left the authored preserve boundary');
 assert.equal(state.deer.escapes,0,'Preserve containment recorded an escape');
 return state;
}
async function waitState(label,predicate,timeout=45000){
 let observed;
 await expect.poll(async()=>{observed=await snapshot();return !!predicate(observed);},{timeout,
  intervals:[80,120,200,250],message:label}).toBe(true);
 return observed;
}
async function gpuFence(){
 const startedAtMs=performance.now(),counterSamples=[];
 const review=page.locator('#seabreacher-review'),inReview=await review.isVisible();
 const counter=inReview?review:page.locator('#profile'),attribute=inReview?'data-frames':'data-active-frames';
 const first=Number(await counter.getAttribute(attribute));
 assert(Number.isFinite(first),'Missing actual game rendered-frame counter');
 const pollStartedAtMs=performance.now();
 await expect.poll(async()=>{
  const value=Number(await counter.getAttribute(attribute));
  counterSamples.push({elapsedMs:performance.now()-pollStartedAtMs,value});return value;
 }).toBeGreaterThan(first+2);
 const counterElapsedMs=performance.now()-pollStartedAtMs;
 const fence=await page.locator('#game').evaluate(canvas=>new Promise((ok,reject)=>{
  const gl=canvas.getContext('webgl2');
  if(!gl||gl.isContextLost())return reject(Error('Game WebGL2 context unavailable'));
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),began=performance.now();
  if(!sync)return reject(Error('GPU fence unavailable'));
  gl.flush();
  const poll=()=>{
   const status=gl.clientWaitSync(sync,0,0);
   if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED){
    gl.deleteSync(sync);
    const buffer={width:gl.drawingBufferWidth,height:gl.drawingBufferHeight},fenceWaitMs=performance.now()-began;
    return requestAnimationFrame(()=>requestAnimationFrame(()=>{
     const elapsedMs=performance.now()-began;ok({completed:true,paintOpportunities:2,buffer,elapsedMs,fenceWaitMs,paintWaitMs:elapsedMs-fenceWaitMs});
    }));
   }
   if(status===gl.WAIT_FAILED||performance.now()-began>60000){gl.deleteSync(sync);return reject(Error('GPU fence failed or exceeded 60 seconds'));}
   requestAnimationFrame(poll);
  };poll();
 }));
 return {...fence,counter:{attribute,initial:first,samples:counterSamples,elapsedMs:counterElapsedMs},totalMs:performance.now()-startedAtMs};
}
async function capture(name,requiredState,expectedSize=viewport,inspection){
 // Qualification is limited to the actual 1440p browser and fixture. A 4K
 // inspection keeps the original screenshot path until separately proved.
 const mode=report.nativePngQualification?.qualified===true&&expectedSize.width===viewport.width&&expectedSize.height===viewport.height?'cdp-fast':'playwright';
 const receipt={name:name+'.png',passed:false,startedAtMs:performance.now(),finishedAtMs:null,fence:null,state:null,after:null,render:null,
  png:null,write:null,timings:{},inspection:inspection?{before:null,after:null}:null,inspectionError:null,error:null,postError:null,writeError:null};
 let buffer=null,failure=null,postAttempted=false,postInspectionAttempted=false;
 const observeAfter=async()=>{
  postAttempted=true;const began=performance.now();
  try{return receipt.after=await snapshot();}
  catch(error){receipt.postError=String(error?.stack??error);throw error;}
  finally{receipt.timings.postSnapshotMs=performance.now()-began;}
 };
 const observeInspection=async phase=>{
  if(phase==='after')postInspectionAttempted=true;const began=performance.now();
  try{const value=await inspection.read();receipt.inspection[phase]=value;inspection.assert(value);}
  catch(error){receipt.inspectionError=String(error?.stack??error);throw error;}
  finally{receipt.timings[phase+'InspectionMs']=performance.now()-began;}
 };
 // A PNG can exist even when its live pose expires during capture. Preserve
 // that attempt's exact pre/post evidence, but never count it as a valid shot.
 report.captureAttempts.push(receipt);
 try{
  let began=performance.now();
  const fence=receipt.fence=await gpuFence();
  receipt.timings.fenceAndFrameWaitMs=performance.now()-began;
  assert.equal(fence.buffer.width,expectedSize.width,'Evidence must retain the requested native drawing-buffer width');
  assert.equal(fence.buffer.height,expectedSize.height,'Evidence must retain the requested native drawing-buffer height');
  began=performance.now();
  const state=receipt.state=await snapshot();
  receipt.timings.preSnapshotMs=performance.now()-began;
  if(requiredState)assert(requiredState(state),'Requested pose changed before GPU-complete capture '+name);
  if(inspection)await observeInspection('before');
  const image=await captureNativePng(page,{...expectedSize,mode});buffer=image.buffer;receipt.png=image.receipt;
  // The screenshot bytes are already acquired. Observe the live pose before
  // file I/O; persist those same bytes even if this check subsequently fails.
  const after=await observeAfter();
  if(inspection)await observeInspection('after');
  began=performance.now();
  receipt.render=await page.locator('#profile').evaluate(e=>({...e.dataset}));
  receipt.timings.renderReceiptMs=performance.now()-began;
  if(requiredState)assert(requiredState(after),'Requested pose changed while capturing '+name);
 }catch(error){failure=error;buffer??=error?.buffer??null;receipt.png??=error?.receipt??null;}
 // A malformed PNG or failed CDP detach can still carry acquired bytes. Keep
 // its failed verdict and observe that moment once before persisting them.
 if(buffer&&!postAttempted){try{await observeAfter();}catch{/* Original acquisition failure remains primary. */}}
 if(buffer&&inspection&&!postInspectionAttempted){try{await observeInspection('after');}catch{/* Preserve the first failure and the independently retained inspection error. */}}
 if(buffer){
  try{receipt.write=await writeNativePng(resolve(output,receipt.name),buffer);}
  catch(error){receipt.writeError=String(error?.stack??error);failure??=error;}
 }
 receipt.finishedAtMs=performance.now();
 if(failure){receipt.error=String(failure?.stack??failure);throw failure;}
 receipt.passed=true;report.screenshots.push(receipt);return receipt;
}
async function qualifyNativePng(){
 const receipt={version:1,scope:'Same-browser static PNG acquisition only; not game frame time or dynamic-pose parity.',
  sourceHead:report.sourceHead,motion,viewport:{...viewport,dpr:1},status:'pending',qualified:false,selectedMode:'playwright',
  startedAtMs:performance.now(),finishedAtMs:null,browserVersion:null,input:null,proof:null,restored:null,error:null};
 report.nativePngQualification=receipt;
 let calibration=null;
 const primaryHash=()=>createHash('sha256').update(JSON.stringify(report.performance)).digest('hex');
 receipt.primaryOutcomeSha256Before=primaryHash();
 try{
  assert(report.performance?.input?.wUp>0&&report.performance?.profile?.stopReason==='trusted-W-keyup',
   'PNG qualification requires the completed original trusted-input window');
  assert(report.sourceVerified&&/Metal/i.test(report.renderer?.renderer??'')&&!/SwiftShader|llvmpipe|software/i.test(report.renderer?.renderer??''),
   'PNG qualification requires this verified native Metal game browser');
  const first=report.captureAttempts.find(attempt=>attempt.name==='01-full-world-after-90-seconds.png');
  assert(first?.passed&&first.png?.mode==='playwright'&&first.write,
   'PNG qualification requires the first completed original baseline capture; no replacement fixture is permitted');
  const input=await readFile(resolve(output,first.name));
  receipt.input={name:first.name,bytes:input.length,sha256:createHash('sha256').update(input).digest('hex')};
  assert.equal(receipt.input.sha256,first.write.sha256,'Retained calibration source differs from the captured baseline PNG');
  receipt.browserVersion=await browser.version();
  calibration=await page.context().newPage();
  assert.equal(calibration.context(),page.context(),'PNG calibration must use the current game browser context');
  await calibration.setViewportSize(viewport);await calibration.bringToFront();
  receipt.proof=await runNativePngProof(calibration,{input,...viewport,outputDirectory:resolve(output,'native-png-proof')});
  receipt.status=receipt.proof.qualify===true?'qualified':'rejected';
 }catch(error){receipt.status='unavailable';receipt.error=String(error?.stack??error);}
 finally{
  try{
   if(calibration)await calibration.close();
   await focused();
   receipt.restored=await snapshot();
   const fence=await gpuFence();
   assert.equal(fence.buffer.width,viewport.width);assert.equal(fence.buffer.height,viewport.height);
   receipt.restoredFence=fence;
   receipt.primaryOutcomeSha256After=primaryHash();
   assert.equal(receipt.primaryOutcomeSha256After,receipt.primaryOutcomeSha256Before,'PNG qualification changed the primary outcome');
   receipt.qualified=receipt.status==='qualified';receipt.selectedMode=receipt.qualified?'cdp-fast':'playwright';
  }catch(error){receipt.status='restore-failed';receipt.qualified=false;receipt.selectedMode='playwright';receipt.restoreError=String(error?.stack??error);throw error;}
  finally{receipt.finishedAtMs=performance.now();}
 }
}
function native4kLampInspection(expected){
 return {
  read:async()=>JSON.parse(await page.locator('#seabreacher-review').getAttribute('data-cinematic-receipt')),
  assert(receipt){
   assert.equal(receipt?.mode,'cinematic-4k');
   assert.equal(receipt.width,3840);assert.equal(receipt.height,2160);assert.equal(receipt.displayWidth,3840);assert.equal(receipt.displayHeight,2160);
   assert.equal(receipt.screenSpaceTransmission,true);assert.equal(receipt.cockpitGlassVisible,true);
   assert.equal(receipt.anisotropy,Math.min(16,report.renderer.maxAnisotropy));assert(receipt.shadowSize>=2048);
   assert.equal(receipt.activeLampGlows,expected,'Unexpected effective observation-glow count');
   assert.equal(receipt.activeLampLights,expected,'Unexpected effective observation-light count');
   assert.equal(receipt.lampVisibilityScope,'scene-ancestor-camera-layer (not pixel visibility)');
  },
 };
}
async function visit(id){
 await menu();await page.locator('#map-open').click();
 // These are ordinary visible Guide actions. The game validates the dry
 // destination; this script does not set coordinates or bypass collision.
 const action=page.locator('#'+id);
 await expect(action).toBeVisible();await expect(action).toBeEnabled();
 await action.click();await expect(page.locator('#guide')).not.toBeVisible();
 await focused();await gpuFence();
}
async function showDogCommands(){
 // collectTools() places the companion tray inside the ordinary Tools modal
 // at desktop widths too; it is not a floating always-visible HUD panel.
 await menu();
 const tray=page.locator('#companion-tray');
 await expect(tray).toBeVisible();
 if(!await tray.evaluate(e=>e.open))await tray.locator('summary').click();
}
async function closeDogCommands(){
 if(await page.locator('#ride-menu').isVisible())await page.locator('[data-close="ride-menu"]').click();
 await expect(page.locator('#ride-menu')).not.toBeVisible();await focused();
}
async function dogCommand(command){
 await showDogCommands();const button=page.locator('[data-dog="'+command+'"]');
 await expect(button).toBeVisible();await expect(button).toBeEnabled();
 await button.click();await closeDogCommands();
}
async function heroCommand(command){
 const button=page.locator('[data-hero-swim="'+command+'"]');
 await expect(button).toBeVisible();await expect(button).toBeEnabled();await button.click();
 // Opening the dive lab imports its renderer asynchronously. Wait for the
 // actual modal before choosing its focus owner instead of racing the import.
 if(command==='seabreacher')await expect(page.locator('#seabreacher-review')).toBeVisible();
 await focused();
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function anchored(state,lock){
 assert.equal(state.dog.locked,true,'The requested posture must retain its anchor');
 assert(distance(state.dog.position,lock)<1e-5,'An anchored dog moved horizontally');
 assert(Math.abs(state.dog.heading-lock.heading)<1e-5,'An anchored dog followed a look-at heading');
 assert.equal(state.dog.chasing,false,'A held dog cannot continue chasing');
}
async function hold(key,until,timeout=25000){
 await focused();await page.keyboard.down(key);
 const start=performance.now();let last;
 try{
  while(performance.now()-start<timeout){
   last=await snapshot();
   if(until(last))return last;
   await page.waitForTimeout(100);await page.keyboard.down(key);
  }
  throw Error('Trusted '+key+' movement did not reach the requested state in '+timeout+' ms. Last snapshot: '+JSON.stringify(last));
 }finally{await page.keyboard.up(key);}
}
async function walkPreserveWaypoint(waypoint,deadline,{faceOnly=false}={}){
 await focused();
 const before=await snapshot(),segmentStart={...before.player},began=performance.now(),samples=[];
 let key=null,last=before;
 try{
  while(performance.now()<deadline){
   last=await snapshot();
   const b=last.deer.bounds,p=last.player;
   assert(b&&!(p.x>b.minX&&p.x<b.maxX&&p.z>b.minZ&&p.z<b.maxZ),'Ordinary inspection movement must stay outside the closed preserve');
   const intent=wildlifeNavigationInput(p,segmentStart,waypoint,{faceOnly});
   samples.push({elapsedMs:performance.now()-began,player:{...p},key:intent.key});
   if(intent.done)return {waypoint,faceOnly,before:before.player,after:{...p},samples};
   if(key!==intent.key){if(key)await page.keyboard.up(key);key=intent.key;}
   if(key)await page.keyboard.down(key);
   await page.waitForTimeout(150);
  }
  throw Error('Ordinary preserve approach exceeded its deadline: '+JSON.stringify({waypoint,faceOnly,last:last.player}));
 }finally{if(key)await page.keyboard.up(key);}
}
async function preparePreserveChase(){
 // A two-metre navigation grid cannot approach every grazing position from
 // the south gate. Walk around the exterior and let the herd graze naturally
 // beyond its alert radius before asking the dog to approach a reachable side.
 const deadline=performance.now()+360000,travel=[];
 await dogCommand('come');
 const initial=planPreserveApproach(await snapshot());
 for(const point of initial.waypoints)travel.push(await walkPreserveWaypoint(point,deadline));
 for(let attempt=0;attempt<3;attempt++){
  const remaining=deadline-performance.now();assert(remaining>0,'Preserve inspection observation deadline exceeded');
  const ready=await waitState('Natural grazing brings a deer within reach of an exterior worker navigation cell',
   s=>preserveChaseAccess(s,initial.side).ready,Math.min(180000,remaining));
  const aligned=planPreserveApproach(ready,initial.side);
  for(const point of aligned.waypoints)travel.push(await walkPreserveWaypoint(point,deadline));
  const access=preserveChaseAccess(await snapshot(),initial.side);
  travel.push(await walkPreserveWaypoint(access.lookAt,deadline,{faceOnly:true}));
  const beforeChase=await snapshot();
  if(preserveChaseAccess(beforeChase,initial.side).ready)return {initial,aligned,travel,beforeChase};
 }
 throw Error('The grazing herd moved beyond the accessible side before Chase could begin');
}
async function stage(name,work){
 const receipt={name,passed:false};report.functional.push(receipt);
 try{receipt.result=await work();receipt.passed=true;}
 catch(error){
  receipt.error=String(error?.stack||error);
  try{receipt.failureState=await snapshot();}catch(stateError){receipt.failureStateError=String(stateError);}
 }
}

async function sustained(){
 // Exercise the unchanged production RideProfile contract: its local-only
 // early stop occurs on genuine W-keyup after 90 seconds of foreground input.
 // Nothing below mutates its samples or relaxes the original frame thresholds.
 await settings();
 await expect(page.locator('#quality')).toHaveValue('high');
 await expect(page.locator('#fps')).toHaveValue('60');
 await expect(page.locator('#performance-probe-warning')).toHaveCount(0);
 const panel=page.locator('#ride-profile');
 await expect(panel).toBeAttached();
 if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
 await panel.getByRole('button',{name:'Start 10-minute capture',exact:true}).click();
 await page.locator('[data-close="settings"]').click();await focused();
 const before=await snapshot(),inputBefore=await page.evaluate(()=>({...window.__belleWildlifeInput}));
 const start=performance.now();
 await page.keyboard.down('w');
 let reassertions=0;
 try{
  while(performance.now()-start<90000){await page.waitForTimeout(450);await page.keyboard.down('w');reassertions++;}
 }finally{await page.keyboard.up('w');}
 const heldMs=performance.now()-start,inputAfter=await page.evaluate(()=>({...window.__belleWildlifeInput}));
 const after=await snapshot();
 await settings();
 if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
 await expect(panel.getByRole('button',{name:'Start 10-minute capture',exact:true})).toBeVisible();
 const profile=JSON.parse(await panel.locator('textarea').inputValue());
 const input=Object.fromEntries(Object.keys(inputAfter).map(key=>[key,inputAfter[key]-inputBefore[key]]));
 const checks={
  nativeMetal:/Metal/i.test(report.renderer?.renderer||'')&&!/SwiftShader|llvmpipe|software/i.test(report.renderer?.renderer||''),
  ninetySecondWindow:heldMs>=90000&&profile.activeSeconds>=89,
  realInput:input.wDown>0&&input.wUp>0&&input.untrustedMovement===0&&profile.stopReason==='trusted-W-keyup',
  completeSamples:profile.frames===profile.sampledFrames&&profile.frames>=8&&profile.droppedFrameSamples===0&&profile.invalidSamples===0&&profile.invalidMetricSamples===0,
  uninterrupted:profile.visibilityInterruptions===0&&profile.hiddenSeconds===0&&input.blurs===0,
  fullScene:profile.settingsAtStart?.diagnosticReduction===false&&profile.settings?.diagnosticReduction===false,
  highAtStartAndEnd:profile.settingsAtStart?.quality==='high'&&profile.settings?.quality==='high',
  actualMotion:profile.movingSeconds>=5&&profile.distanceMetres>=3,
  originalP95:Number.isFinite(profile.metrics?.frameMs?.p95)&&profile.metrics.frameMs.p95<=50,
  originalStallBudget:profile.over250ms===0,
 };
 report.performance={profile,heldMs,reassertions,input,inputBefore,inputAfter,before,after,checks,passed:Object.values(checks).every(Boolean)};
 await page.locator('[data-close="settings"]').click();
 await capture('01-full-world-after-90-seconds');
 assert(report.performance.passed,'Original frame gate failed: '+Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>name).join(', '));
}

try{
 if(process.platform!=='darwin')throw Error('Native wildlife acceptance requires macOS Metal Chrome; no software fallback is permitted.');
 report.checkout=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim();
 report.sourceHead=process.env.BELLE_WILDLIFE_SHA||report.checkout;
 assert.equal(report.checkout,report.sourceHead,'Checkout does not match the requested exact source');
 report.build=JSON.parse(await readFile(resolve(game,'dist/belle-wildlife-build.json'),'utf8'));
 const digest=createHash('sha256').update(await readFile(resolve(game,'dist/index.html'))).digest('hex');
 assert.equal(report.build.commit,report.sourceHead,'Build source does not match checkout');
 assert.equal(report.build.indexSha256,digest,'Built index does not match provenance receipt');
 assert.equal(report.build.wildlifePreview,true,'Build receipt must identify the wildlife staging flag');
 report.sourceVerified=true;
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
 // An explicit context permits the later same-context calibration page.
 // browser.newPage() owns a single-page context and rejects that second page.
 const context=await browser.newContext({viewport,deviceScaleFactor:1,reducedMotion:motion});
 page=await context.newPage();
 page.setDefaultTimeout(180000);
 // Boot the same High/60 setting verified through Settings below, avoiding an
 // unrelated quality transition during the measurement window.
 await page.addInitScript(()=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap:60,antiAliasing:'automatic'}));
 });
 await page.addInitScript(installWildlifeInputObserver);
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 page.on('requestfailed',r=>report.failedRequests.push((r.failure()?.errorText||'request failure')+' '+r.url()));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?profile=1&wildlife-evidence=1&z-cinematic-evidence=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 const reduced=page.locator('#startup-motion');
 const pressed=await reduced.getAttribute('aria-pressed');
 if(pressed!==String(motion==='reduce'))await reduced.click();
 await expect(reduced).toHaveAttribute('aria-pressed',String(motion==='reduce'));
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();await expect(page.locator('body')).not.toHaveClass(/at-start/);
 await focused();
 report.renderer=await page.locator('#game').evaluate(canvas=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())throw Error('Actual game WebGL2 context unavailable');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  const filtering=gl.getExtension('EXT_texture_filter_anisotropic');
  return {renderer:String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)),
   vendor:String(gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL??gl.VENDOR)),
   version:String(gl.getParameter(gl.VERSION)),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
   maxAnisotropy:filtering?Number(gl.getParameter(filtering.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1};
 });
 assert.match(report.renderer.renderer,/Metal/i,'Native Metal renderer required');
 assert(!/SwiftShader|llvmpipe|software/i.test(report.renderer.renderer),'Software rasterization is not native evidence');
 assert(Number.isInteger(report.renderer.maxAnisotropy)&&report.renderer.maxAnisotropy>=1,'The actual WebGL anisotropy limit must be recorded');
 await settings();
 await expect(page.locator('#quality')).toHaveValue('high');await expect(page.locator('#fps')).toHaveValue('60');
 // Enable the actual companion through its shipped setting. The default is
 // off, and the evidence hook never changes companion state for this script.
 await page.locator('#boerboel-enabled').check();
 const skyCycle=page.locator('#sky-cycle');if(await skyCycle.isChecked())await skyCycle.uncheck();
 await page.locator('#sky-preset').selectOption('12');
 report.settings={quality:await page.locator('#quality').inputValue(),cap:await page.locator('#fps').inputValue(),hour:12,motion};
 await page.locator('[data-close="settings"]').click();await focused();
 await waitState('Companion is enabled and its actual asset is loaded',s=>s.dog.enabled&&s.dog.loaded,60000);
 await gpuFence();

 // A known performance failure must not suppress the functional evidence.
 await stage('original-90-second-frame-budget',sustained);
 // This encoding comparison runs only after primary sampling and its first
 // baseline screenshot. All later captures retain their original live guards.
 await qualifyNativePng();
 await stage('shoreline-fish-and-water-depth',async()=>{
  await visit('wildlife-shore-visit');
  // The beach entry faces one shiner school. Turn normally along the shelf to
  // include the neighbouring schools without changing their spawn or culling.
  const entry=await snapshot();
  await hold('d',s=>Math.atan2(Math.sin(s.player.heading-entry.player.heading),Math.cos(s.player.heading-entry.player.heading))<-.9,10000);
  const state=await waitState('Visible native fish schools at the shipped shoreline view',s=>s.fish.visible>0&&s.fish.schools>=2);
  assert(Array.isArray(state.fish.species)&&new Set(state.fish.species).size>=3,'At least three native fish species must be reported');
  return capture('02-shoreline-depth-and-fish',s=>s.fish.visible>0&&s.fish.schools>=2);
 });
 await stage('dog-swim-and-wet-coat-return',async()=>{
  await visit('wildlife-shore-visit');
  await waitState('Enabled companion asset and safe swim entry are ready',s=>s.dog.enabled&&s.dog.loaded&&s.dog.entryAllowed,60000);
  await showDogCommands();
  const swim=page.locator('[data-dog="swim"]'),shore=page.locator('[data-dog="shore"]');
  await expect(swim).toBeVisible();await expect(swim).toBeEnabled();await swim.click();await closeDogCommands();
  const swimming=await waitState('Dog reaches deep water under its own navigation and buoyancy',s=>s.dog.mode==='swimming'&&s.dog.wetness>.5,60000);
  await capture('03-dog-swimming',s=>s.dog.mode==='swimming');
  const later=await waitState('Dog simulation continues while afloat',s=>s.dog.mode==='swimming'&&
   (motion==='reduce'||Math.abs(Number(s.dog.paddlePhase)-Number(swimming.dog.paddlePhase))>.02),5000);
  await showDogCommands();await expect(shore).toBeVisible();await expect(shore).toBeEnabled();await shore.click();await closeDogCommands();
  const returned=await waitState('Dog returns to dry shore through its regular navigation',s=>s.dog.mode==='land',60000);
  assert(returned.dog.wetness>0,'Wet coat must persist after leaving the water');
  await capture('04-dog-returned-wet-coat',s=>s.dog.mode==='land'&&s.dog.wetness>0);
  return {swimming,later,returned};
 });
 await stage('native-bird-perch-and-flight',async()=>{
  await visit('wildlife-bird-visit');
  // Acquire the beginning of an observed natural phase, rather than a perch
  // already about to end during the unchanged GPU-complete capture path.
  // Each phase retains one original 45-second deadline and no capture retry.
  const perchObservation=createBirdPhaseReceipt('perch');report.birdPhaseObservations.push(perchObservation);
  const perch=await observeFreshBirdPhase(perchObservation,{waitState});
  const perchCapture=await capture('05-native-bird-perch',s=>s.birds.perched>0&&s.birds.visible>0);
  const flightObservation=createBirdPhaseReceipt('flight');report.birdPhaseObservations.push(flightObservation);
  const flight=await observeFreshBirdPhase(flightObservation,{waitState,seed:perchCapture.after});
  await capture('06-native-bird-flight',s=>s.birds.flying>0&&s.birds.visible>0);
  return {perch,flight};
 });
 await stage('preserve-grazing-alert-flee-and-containment',async()=>{
  await visit('wildlife-preserve-visit');
  const grazing=await waitState('Deer grazing within the fenced preserve',s=>s.deer.total===6&&s.deer.visible>0&&s.deer.states?.grazing>0,45000);
  await capture('07-preserve-grazing',s=>s.deer.visible>0&&s.deer.states?.grazing>0);
  const alert=await hold('w',s=>s.deer.visible>0&&s.deer.states?.alert>0,20000);
  await capture('08-preserve-alert',s=>s.deer.visible>0&&s.deer.states?.alert>0);
  // The gate stays closed. Keep the player outside the seven-metre startle
  // radius and let the commanded dog find its own reachable fence approach.
  const approach=await preparePreserveChase(),{beforeChase}=approach;
  assert(beforeChase.gateClosed,'The preserve gate must remain closed');
  assert(beforeChase.deer.animals.every(deer=>distance(deer,beforeChase.player)>beforeChase.deer.awareness.flee),'Player must remain outside the flee radius before the dog approaches');
  await dogCommand('chase');
  const fleeing=await waitState('A real dog chase startles visible deer behind the closed fence',s=>s.deer.visible>0&&s.deer.states?.fleeing>0&&
   s.dog.behavior==='chase'&&s.dog.chasing&&s.dog.targetId?.startsWith('deer:')&&s.dog.worker.completed>beforeChase.dog.worker.completed,30000);
  assert(distance(fleeing.player,beforeChase.player)<.1,'The dog must initiate the approach while the player stays put');
  assert(fleeing.deer.animals.every(deer=>distance(deer,fleeing.player)>fleeing.deer.awareness.flee),'Player proximity cannot substitute for the dog startle interaction');
  const bounds=fleeing.deer.bounds;
  assert(bounds&&!(fleeing.dog.position.x>bounds.minX&&fleeing.dog.position.x<bounds.maxX&&fleeing.dog.position.z>bounds.minZ&&fleeing.dog.position.z<bounds.maxZ),'Dog cannot pass through the closed preserve gate');
  await capture('09-preserve-fleeing',s=>s.gateClosed&&s.deer.visible>0&&s.deer.states?.fleeing>0&&s.dog.behavior==='chase');
  await dogCommand('come');
  // Keep observing actual simulation after the approach. No hidden-frame
  // teleport or counter reset can manufacture containment.
  const samples=[];const started=performance.now();
  while(performance.now()-started<10000){samples.push(await snapshot());await page.waitForTimeout(250);}
  return {grazing,alert,approach,beforeChase,fleeing,containmentSamples:samples};
 });
 await stage('dog-held-commands-and-recall',async()=>{
  await visit('wildlife-preserve-visit');await dogCommand('sit');
  const sitting=await waitState('Sit fixes the dog at its current coordinate',s=>s.dog.locked&&s.dog.behavior==='sit');
  const lock=sitting.dog.lock;assert(lock,'Hold evidence must include the fixed coordinate and heading');
  const moved=await hold('s',s=>distance(s.player,sitting.player)>3,15000);anchored(moved,lock);
  const postures=[];
  for(const [command,mode]of [['stay','stay'],['down','lay']]){
   await dogCommand(command);
   const state=await waitState(mode+' overrides navigation and look-at targets',s=>s.dog.behavior===mode&&s.dog.behaviorTicks>moved.dog.behaviorTicks);
   anchored(state,lock);postures.push(state);
  }
  await dogCommand('follow');
  const retained=await waitState('Follow does not release a priority hold',s=>s.dog.behaviorTicks>postures.at(-1).dog.behaviorTicks+2);
  anchored(retained,lock);assert.equal(retained.dog.behavior,'lay');
  await showDogCommands();
  await expect(page.locator('[data-dog="swim"]')).toBeDisabled();
  await expect(page.locator('[data-dog="shore"]')).toBeDisabled();
  await closeDogCommands();
  await capture('10-dog-lay-anchor',s=>s.dog.locked&&s.dog.behavior==='lay');
  await dogCommand('come');
  const recalled=await waitState('Come releases the hold and reaches the moving player coordinate',s=>!s.dog.locked&&s.dog.behavior==='come'&&distance(s.dog.position,s.player)<1.5,30000);
  assert(distance(recalled.dog.recallCoordinate,recalled.player)<.02,'Recall must track the current player pose');
  await capture('11-dog-recalled');
  return {sitting,moved,postures,retained,recalled};
 });
 await stage('dog-worker-chase-and-recall',async()=>{
  await visit('wildlife-preserve-visit');
  await hold('w',s=>s.player.z>=66,20000);
  await dogCommand('come');
  await waitState('Dog approaches the player outside the closed preserve gate',s=>distance(s.dog.position,s.player)<1.5,30000);
  const before=await snapshot();await dogCommand('chase');
  const chasing=await waitState('A real worker completes the nearby fauna intercept',s=>s.dog.behavior==='chase'&&s.dog.chasing&&
   s.dog.worker?.completed>(before.dog.worker?.completed??0)&&s.dog.targetId,15000);
  const replanned=await waitState('Background chase replans continue at the bounded cadence',s=>s.dog.worker?.requests>=chasing.dog.worker.requests+3,10000);
  assert(replanned.dog.navigationSamplesLastTick<=64,'Navigation preparation exceeded its per-tick cell budget');
  const workers=page.workers().filter(worker=>/dogChase\.worker-[^/]+\.js(?:\?|$)/.test(worker.url()));
  assert(workers.length>0,'The built game must create the dedicated chase worker');
  const workerContexts=await Promise.all(workers.map(worker=>worker.evaluate(()=>({url:location.href,
   dedicated:typeof DedicatedWorkerGlobalScope!=='undefined'&&self instanceof DedicatedWorkerGlobalScope,
   document:typeof document}))));
  assert(workerContexts.every(w=>w.dedicated&&w.document==='undefined'),'Chase must execute outside the document/render thread');
  await capture('12-dog-chasing-outside-preserve',s=>s.dog.behavior==='chase'&&s.dog.chasing);
  await dogCommand('come');
  const recalled=await waitState('Come cancels pursuit and recalls the dog',s=>s.dog.behavior==='come'&&!s.dog.chasing&&
   s.dog.targetId===null&&s.dog.worker.generation>replanned.dog.worker.generation&&distance(s.dog.position,s.player)<1.5,30000);
  const generation=recalled.dog.worker.generation,requests=recalled.dog.worker.requests;
  await waitState('Late worker replies cannot restart the recalled chase',s=>s.dog.behaviorTicks>recalled.dog.behaviorTicks+10,5000);
  const settled=await snapshot();assert.equal(settled.dog.worker.generation,generation);assert.equal(settled.dog.worker.requests,requests);
  assert.equal(settled.dog.targetId,null);assert.equal(settled.dog.chasing,false);
  await capture('13-dog-recall-cancelled-chase');
  return {before,chasing,replanned,workerContexts,recalled,settled};
 });
 await stage('dog-high-detail-rock-traversal',async()=>{
  await visit('wildlife-rock-visit');
  const route=JSON.parse(await page.locator('#wildlife-rock-visit').getAttribute('data-rock-inspection'));
  assert.equal(route.contactProfile,'review','High-quality evidence must use the actual imported rock triangles');
  assert.equal(route.requiredQuality,null,'The rock route cannot request a quality downgrade');
  await dogCommand('stay');
  const held=await waitState('Dog holds the near-side rock approach',s=>s.dog.locked&&s.dog.behavior==='stay');
  assert(held.dog.lock);await visit('wildlife-rock-recall-visit');
  const farSide=await snapshot();anchored(farSide,held.dog.lock);
  assert.equal(farSide.quality,'high');assert(distance(farSide.player,route.recall)<.1);
  await dogCommand('come');
  const samples=[];
  const climbing=await waitState('Normal Come navigation climbs the visible High-detail rock',s=>{
   samples.push(s);
   return !s.dog.locked&&s.dog.rockSupport===route.rockId&&s.dog.rockTraction===1.45&&
    s.dog.position.y>held.dog.position.y+.15&&s.dog.pawIK?.feet.some(foot=>foot.support===route.rockId);
  },60000);
  assert.equal(climbing.dog.pawIK.queryLimit,68,'The published contact budget must include torso and continuous-sole queries');
  assert(climbing.dog.pawIK.chains===4&&climbing.dog.pawIK.queries<=68,'Complex rock contact must retain its bounded four-chain correction budget');
  const contact=await capture('20-dog-high-detail-rock-contact',s=>s.dog.rockSupport===route.rockId&&s.dog.position.y>held.dog.position.y+.1);
  const exited=await waitState('Recall returns all four paws to validated dry ground',s=>{
   samples.push(s);
   return s.dog.mode==='land'&&!s.dog.clambering&&s.dog.rockSupport===null&&distance(s.dog.position,s.player)<1.5&&
    s.dog.pawIK?.feet.length===4&&s.dog.pawIK.feet.every(foot=>foot.support==='ground'&&foot.planted&&Math.abs(foot.error)<.003);
  },60000);
  assert.equal(exited.quality,'high');
  await capture('21-dog-ground-after-rock');
  return {route,held,farSide,climbing,contact,exited,samples};
 });
 await stage('hero-swim-dive-and-validated-exit',async()=>{
  await visit('wildlife-shore-visit');const before=await snapshot();
  assert(before.heroWater?.entryCount>0,'The player must have a validated mapped beach route');
  await heroCommand('swim');
  const afloat=await waitState('Player reaches deep water by actual on-foot movement',s=>s.heroWater?.active&&
   s.heroWater.mode==='treading'&&!s.heroWater.approaching&&s.heroWater.surface-s.heroWater.floor>2.05,90000);
  assert(!afloat.heroWater.handoffRejected,'The movement controller must accept every water handoff');
  await capture('14-player-swimming',s=>s.heroWater?.active);
  await heroCommand('dive');await page.keyboard.press('v');
  const submerged=await waitState('Actual first-person camera enters the water and enables depth refraction',s=>s.heroWater?.mode==='diving'&&s.heroOptics?.enabled&&s.heroOptics.depth>.1,30000);
  assert.equal(submerged.heroOptics.blur,false);assert.equal(submerged.heroOptics.ior,1.333);
  await capture('15-player-underwater-refraction',s=>s.heroOptics?.enabled&&s.heroWater?.mode==='diving');
  await heroCommand('surface');
  const surfaced=await waitState('Player returns to a stable surface-treading state',s=>s.heroWater?.mode==='treading'&&s.heroWater.depth<s.heroWater.eyeHeight+.1,30000);
  await heroCommand('exit');
  const exited=await waitState('Player completes a ray-validated shore exit',s=>!s.heroWater?.active&&s.heroWater?.mode==='land'&&s.heroWater.exits>before.heroWater.exits,90000);
  assert(exited.heroWater.exitRays>before.heroWater.exitRays,'The shore return must have performed terrain exit rays');
  assert(!exited.heroWater.handoffRejected);await capture('16-player-returned-to-shore',s=>!s.heroWater?.active);
  return {before,afloat,submerged,surfaced,exited};
 });
 await stage('seabreacher-breach-and-water-return',async()=>{
  await visit('wildlife-shore-visit');await heroCommand('swim');
  await waitState('Swimming interaction set is available at rest in supported water',s=>s.heroWater?.active&&s.heroWater.mode==='treading'&&!s.heroWater.approaching&&s.heroWater.speed===0,90000);
  const parkedSwimmer=await snapshot();await heroCommand('seabreacher');
  await expect(page.locator('#seabreacher-review')).toBeVisible();
  await page.locator('#z-cinematic').click();
  await waitState('Training vessel renders with shared cinematic water',s=>s.seabreacher?.cinematic==='cinematic-native',30000);
  const descended=await hold('q',s=>s.seabreacher?.snapshot.pose.depth>=8,90000);
  await waitState('Vessel settles at its commanded launch depth',s=>Math.abs(s.seabreacher?.snapshot.verticalSpeed??1)<.05,30000);
  const launched=await hold('b',s=>s.seabreacher?.snapshot.porpoising.state==='Airborne'&&s.seabreacher.snapshot.porpoising.altitude>.6,45000);
  assert(launched.seabreacher.snapshot.porpoising.exitSpeed>=8,'Breach exit must meet the water-normal velocity threshold');
  assert(launched.seabreacher.snapshot.porpoising.exitVerticalSpeed>=8,'Breach exit must meet the world-vertical upward-velocity threshold');
  assert.equal(launched.seabreacher.surface.kind,'authored-training-wave-mesh','Prediction must use the displaced rendered surface');
  const airborne=await capture('17-seabreacher-airborne',s=>s.seabreacher?.snapshot.porpoising.state==='Airborne');
  const impact=await waitState('Vessel re-enters water with a recorded damped impact',s=>s.seabreacher?.snapshot.porpoising.impacts>0,45000);
  const recovered=await waitState('Pilot authority returns after the half-second impact transition',s=>s.seabreacher?.snapshot.porpoising.impacts>0&&
   !['Breaching','Airborne','Impact'].includes(s.seabreacher.snapshot.porpoising.state),30000);
  assert(recovered.seabreacher.effects.poolCapacity<=108,'Water displacement must retain its bounded particle pool');
  assert(recovered.seabreacher.effects.eventsSeen>=2,'Exit and splash-down should both reach the visual effects');
  await capture('18-seabreacher-splashdown-recovery');
  // The separate training renderer suspends the island swimmer; it does not
  // replace the player's location or unlock surveyed geographic pilot cells.
  assert(distance(recovered.player,parkedSwimmer.player)<1e-5);
  return {parkedSwimmer,descended,launched,airborne,impact,recovered};
 });
 await stage('seabreacher-native-4k-optics',async()=>{
  await expect(page.locator('#seabreacher-review')).toBeVisible();
  await hold('q',s=>s.seabreacher?.snapshot.pose.depth>=3,60000);
  await page.locator('#z-view').click();
  const native4k={width:3840,height:2160};
  try{
   await page.setViewportSize(native4k);await page.locator('#z-4k').click();
   await expect(page.locator('#seabreacher-review')).toHaveAttribute('data-cinematic-mode','cinematic-4k');
   const receipt=JSON.parse(await page.locator('#seabreacher-review').getAttribute('data-cinematic-receipt'));
   assert.equal(receipt.width,3840);assert.equal(receipt.height,2160);assert.equal(receipt.displayWidth,3840);assert.equal(receipt.displayHeight,2160);
   assert.equal(receipt.screenSpaceTransmission,true);assert.equal(receipt.cockpitGlassVisible,true);
   assert.equal(receipt.anisotropy,Math.min(16,report.renderer.maxAnisotropy),'Underwater terrain must use the full supported anisotropy limit up to 16x');assert(receipt.shadowSize>=2048);
   const captured=await capture('19-seabreacher-native-4k-cockpit',s=>s.seabreacher?.cinematic==='cinematic-4k',native4k);
   // Retain the original lights-off inspection, then use only the shipped
   // Observe control to inspect the same live cockpit with lamps on and off.
   // Effective scene eligibility is recorded separately from visible pixels.
   const observe=page.locator('#z-observe'),lamps=[];
   await expect(observe).toHaveAttribute('aria-pressed','false');
   for(const enabled of [true,false]){
    await observe.click();await expect(observe).toHaveAttribute('aria-pressed',String(enabled));
    const requested=s=>s.seabreacher?.cinematic==='cinematic-4k'&&(enabled?['survey','dim'].includes(s.seabreacher?.snapshot.light):s.seabreacher?.snapshot.light==='off');
    await waitState('Actual observation lamp controller switches '+(enabled?'on':'off'),requested);
    const inspection=native4kLampInspection(enabled?2:0);
    await expect.poll(async()=>{
     const actual=await inspection.read();return actual?.activeLampGlows===(enabled?2:0)&&actual?.activeLampLights===(enabled?2:0);
    },{timeout:45000,intervals:[80,120,200,250],message:'Cinematic frame observes the requested effective lamp state'}).toBe(true);
    lamps.push(await capture(enabled?'22-seabreacher-native-4k-cockpit-lamps-on':'23-seabreacher-native-4k-cockpit-lamps-off',requested,native4k,inspection));
   }
   return {receipt,captured,lamps};
  }finally{
   await page.setViewportSize(viewport);
   await page.locator('#z-exit').click();await expect(page.locator('#seabreacher-review')).toHaveCount(0);
   await focused();await gpuFence();
   const resumed=await snapshot();assert(resumed.heroWater?.active,'Returning from the dive lab must preserve the swimming state');assert(!resumed.heroWater.handoffRejected);
  }
 });
}catch(error){report.errors.push(String(error?.stack||error));}
finally{
 if(page){
  try{report.finalState=await snapshot();}catch(error){report.finalStateError=String(error);}
  if(report.errors.length||report.functional.some(s=>!s.passed))await page.screenshot({path:resolve(output,'failure.png'),timeout:15000}).catch(()=>{});
 }
 report.passed=report.sourceVerified&&report.performance?.passed===true&&report.functional.length===requiredStages.length&&requiredStages.every(name=>report.functional.some(s=>s.name===name&&s.passed))&&!report.errors.length&&!report.failedRequests.length;
 await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n','utf8');
 if(browser)await browser.close().catch(()=>{});
 await new Promise(ok=>server.close(ok));
}
console.log(JSON.stringify({passed:report.passed,head:report.sourceHead,motion,native:report.renderer?.renderer,
 p95:report.performance?.profile?.metrics?.frameMs?.p95,over250ms:report.performance?.profile?.over250ms,
 functional:report.functional.map(s=>({name:s.name,passed:s.passed,error:s.error?.slice(0,400)})),
 screenshots:report.screenshots.map(s=>s.name),errors:report.errors.slice(0,3)}));
if(!report.passed)process.exitCode=1;
