/** Actual production-configuration maritime/weather evidence. Native Guide and
 * held input only. The existing ride/canal workloads and gates remain separate.
 * --pictures-only is explicitly incomplete and can never accept performance.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {access,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {createCoopStaticServer} from '../belle-isle-source/game/scripts/coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer,galleryNeedsMetal} from '../belle-isle-source/game/scripts/gallery-renderer.mjs';
import {loadMaritimeArrivalTargets,MARITIME_REVIEW_SCRIPTS,maritimeArrivalGate,maritimeCandidateGate,maritimeWindowGate} from './maritime-weather-evidence.mjs';
const root=resolve(import.meta.dirname,'..'),game=resolve(root,'belle-isle-source/game'),require=createRequire(resolve(root,'package.json'));
const device=process.env.ENV_GALLERY_DEVICE||'desktop';assert(['desktop','phone'].includes(device));
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900},quality=device==='phone'?'smooth':'high',fps=device==='phone'?'30':'60';
const build=resolve(process.env.ENV_GALLERY_BUILD_DIR||resolve(game,'dist')),runId=new Date().toISOString().replaceAll(/[-:.]/g,'');
const output=resolve(process.env.MARITIME_WEATHER_OUTPUT||resolve(game,'output/maritime-weather',device,runId));
const picturesOnly=process.argv.includes('--pictures-only'),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const limits={totalMs:1200000,actionMs:150000,screenshotMs:180000,gpuFenceMs:60000,stillMs:6000,sweepMs:12000,activeSeconds:90,wallMs:120000};
const began=performance.now(),deadline=began+limits.totalMs,elapsed=()=>Math.round(performance.now()-began);
function remaining(max=limits.actionMs){const ms=Math.floor(deadline-performance.now());assert(ms>0,'Maritime/weather review exceeded its fixed 20-minute budget');return Math.min(max,ms);}
async function fixedWait(ms){assert(remaining(limits.totalMs)>=Math.ceil(ms),'Insufficient time for complete observation');await page.waitForTimeout(ms);}
const sites=[
 {id:'harbor-fog',guide:'Detroit Yacht Club',button:'Visit marina',mode:'fog',hour:'12',marina:true},
 {id:'jefferson-storm',guide:'Frederick Stearns Building · East Jefferson',button:'Travel to street view',mode:'storm',hour:'12'},
 {id:'nashua-storm',guide:'Nashua Canal · native aquatic plants',button:'Travel to path',mode:'storm',hour:'22',canal:true},
 {id:'offshore-rain',boat:'offshore',mode:'rain',hour:'12'},
 {id:'hydroplane-storm',boat:'hydroplane',mode:'storm',hour:'22'},
];
const report={schema:1,runId,startedAt:new Date().toISOString(),device,viewport,quality,fps:Number(fps),dpr:1,picturesOnly,limits,
 passed:false,performanceAccepted:false,physicalDeviceMeasured:false,sourceIdentity:null,renderer:null,
 visits:sites.map(s=>({...s,status:'pending',passed:false,captures:[]})),pause:{passed:false},reducedMotion:{passed:false},restoration:{passed:false},errors:[],failedRequests:[],cleanupErrors:[],
 scope:'Actual full scene through ordinary Guide, weather controls and boat controls. Phone means native Chrome with an emulated viewport; no physical-device certification.'};
let page,browser,server,watchdog,expect,arrivalTargets,currentPhase='identity';
const recordError=message=>report.errors.push({phase:currentPhase,elapsedMs:elapsed(),message:String(message)});
const persist=()=>writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
await mkdir(output,{recursive:true});try{await access(resolve(output,'report.json'));throw Error('Preserve existing evidence; choose another output directory');}catch(error){if(error.code!=='ENOENT')throw error;}
async function filesWithin(directory,prefix=''){
 const files=[];
 for(const entry of (await readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  const name=prefix+entry.name;
  if(entry.isDirectory())files.push(...await filesWithin(resolve(directory,entry.name),name+'/'));
  else if(entry.isFile())files.push(name);
 }
 return files;
}
async function verifyIdentity(){
 const gitHead=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim();
 const dirtyPaths=execFileSync('git',['status','--porcelain'],{cwd:game,encoding:'utf8'}).trim().split('\n').filter(Boolean);
 const prefix=execFileSync('git',['rev-parse','--show-prefix'],{cwd:root,encoding:'utf8'}).trim(),scripts=[];
 for(const path of MARITIME_REVIEW_SCRIPTS){
  const bytes=await readFile(resolve(root,path));let committed=null;
  try{committed=execFileSync('git',['show',gitHead+':'+prefix+path],{cwd:root,stdio:['ignore','pipe','ignore']});}catch(error){if(!picturesOnly)throw Error('Reviewer is absent from the exact candidate: '+path,{cause:error});}
  scripts.push({path,repositoryPath:prefix+path,sha256:hash(bytes),committedSha256:committed?hash(committed):null});
 }
 const candidate=maritimeCandidateGate({picturesOnly,gitHead,dirtyPaths,scripts});
 assert(candidate.passed,candidate.failures.join('; '));
 const receiptBytes=await readFile(resolve(build,'jefferson-build-receipt.json'));
 const receipt=JSON.parse(receiptBytes);assert.equal(receipt.schema,1,'Unsupported sealed-build receipt');
 assert.equal(receipt.gitHead,gitHead,'Build/source commits differ');
 if(process.env.GITHUB_SHA)assert.equal(gitHead,process.env.GITHUB_SHA,'Workflow/source commits differ');
 assert(receipt.sources.length>0&&receipt.buildFiles.length>0,'Empty sealed-build inventory');
 const expectedSourcePaths=[...(await filesWithin(resolve(game,'src'))).map(name=>'src/'+name),
  'index.html','package.json','package-lock.json','vite.config.ts','tsconfig.json','public/belle/map.json',
  'scripts/jefferson-gallery.mjs','scripts/gallery-renderer.mjs','scripts/coop-static-server.mjs','../../package.json','../../package-lock.json'].sort();
 assert.deepEqual(receipt.sources.map(entry=>entry.path),expectedSourcePaths,'Current source inventory differs from the sealed candidate');
 for(const entry of receipt.sources){const bytes=await readFile(resolve(game,entry.path));assert.equal(bytes.length,entry.bytes,'Source length '+entry.path);assert.equal(hash(bytes),entry.sha256,'Source hash '+entry.path);}
 const actualBuild=[];
 for(const name of await filesWithin(build))if(name!=='jefferson-build-receipt.json'){
  const bytes=await readFile(resolve(build,name));actualBuild.push({path:name,bytes:bytes.length,sha256:hash(bytes)});
 }
 assert.deepEqual(actualBuild,receipt.buildFiles,'Served build differs from the sealed artifact');
 return{gitHead,githubSha:process.env.GITHUB_SHA||null,dirtyPaths,buildDirectory:build,servedLocalBuild:true,
  receiptSha256:hash(receiptBytes),receiptVerified:true,sourceFiles:receipt.sources.length,buildFiles:actualBuild.length,
  reviewerScripts:scripts,nativeCandidateVerified:candidate.nativeCandidateVerified,
  reviewScriptSha256:scripts[0].sha256,evidenceScriptSha256:scripts[1].sha256,indexSha256:actualBuild.find(file=>file.path==='index.html')?.sha256};
}
async function frames(){const value=await page.locator('#profile').getAttribute('data-active-frames',{timeout:remaining()});assert(value!==null&&/^\d+$/.test(value),'Missing actual frame count');return Number(value);}
async function camera(){
 const result=await page.evaluate(()=>window.__gdsCamera?.()??null);
 assert(result&&!result.unavailable&&result.position?.every(Number.isFinite)&&result.direction?.every(Number.isFinite),'Camera observer unavailable or invalid');return result;
}
async function gpuFence(){
 return page.locator('#game').evaluate((canvas,timeout)=>new Promise((done,fail)=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())return fail(Error('Game WebGL2 is unavailable'));
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),start=performance.now();if(!sync)return fail(Error('GPU fence allocation failed'));gl.flush();
  const poll=()=>{const status=gl.clientWaitSync(sync,0,0);
   if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){gl.deleteSync(sync);return requestAnimationFrame(()=>requestAnimationFrame(()=>done({complete:true,elapsedMs:performance.now()-start})));}
   if(status===gl.WAIT_FAILED||performance.now()-start>timeout){gl.deleteSync(sync);return fail(Error('GPU fence failed or exceeded its 60-second ceiling'));}
   requestAnimationFrame(poll);
  };poll();
 }),remaining(limits.gpuFenceMs));
}
async function painted(){
 const before=await frames();await expect.poll(frames,{timeout:remaining()}).toBeGreaterThan(before+2);
 return{before,after:await frames(),gpuFence:await gpuFence()};
}
async function captureProfile(entry,label,action){
 await settings();const panel=page.locator('#ride-profile');if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click({timeout:remaining()});
 await panel.getByRole('button',{name:'Start 10-minute capture',exact:true}).click({timeout:remaining()});await closeSettings();
 const startMs=elapsed();let actionError;
 try{await action();}catch(error){actionError=error;}
 await settings();if(!await panel.evaluate(node=>node.open))await panel.locator('summary').click({timeout:remaining()});
 await panel.getByRole('button',{name:'Stop and show report',exact:true}).click({timeout:remaining()});
 const value=JSON.parse(await panel.locator('textarea').inputValue({timeout:remaining()}));await closeSettings();
 const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n'),filename=entry.id+'-'+label+'-profile.json';await writeFile(resolve(output,filename),bytes);
 assert(value.frames>0&&value.metrics?.drawCalls&&value.metrics?.triangles,'No actual rendered workload samples');
 const summary={file:filename,sha256:hash(bytes),requestedSeconds:label==='sustained'?limits.activeSeconds:(label==='still'?limits.stillMs:limits.sweepMs)/1000,startedAtMs:startMs,completedAtMs:elapsed(),frames:value.frames,activeSeconds:value.activeSeconds,
  frameMs:value.metrics.frameMs,drawCalls:value.metrics.drawCalls,triangles:value.metrics.triangles,
  movingSeconds:value.movingSeconds,distanceMetres:value.distanceMetres,settingsAtStart:value.settingsAtStart,settings:value.settings,viewport:value.viewport,
  stallsOver250ms:value.over250ms,droppedFrameSamples:value.droppedFrameSamples,visibilityInterruptions:value.visibilityInterruptions,
  hiddenSeconds:value.hiddenSeconds,inactiveSeconds:value.inactiveSeconds,invalidMetricSamples:value.invalidMetricSamples,sampledFrames:value.sampledFrames,stopReason:value.stopReason,
  performanceAccepted:false};entry[label]=summary;if(actionError)throw actionError;return summary;
}
async function dragPath(requested){
 const path=await page.locator('#game').evaluate((canvas,wanted)=>{
  const r=canvas.getBoundingClientRect(),sign=Math.sign(wanted),limit=Math.min(Math.abs(wanted),r.width*.32,160);
  for(let pixels=limit;pixels>=12;pixels*=.75)for(const fy of [.38,.42,.46,.50,.54,.32,.58])for(const fx of [.64,.58,.70,.52,.76]){
   const y=r.top+r.height*fy,cx=r.left+r.width*fx,fromX=cx-sign*pixels/2,toX=cx+sign*pixels/2;
   if(Math.min(fromX,toX)<r.left+20||Math.max(fromX,toX)>r.right-20)continue;
   const steps=Math.ceil(pixels);if(Array.from({length:steps+1},(_,i)=>i).every(i=>document.elementFromPoint(fromX+(toX-fromX)*i/steps,y)===canvas))return{from:{x:fromX,y},to:{x:toX,y},pixels:sign*pixels,hitTestSamples:steps+1};
  }return null;
 },requested);assert(path,'No unobstructed native canvas look path');return path;
}
async function sweep(entry,{minimumMs=limits.sweepMs,guard=()=>{}}={}){
 const started=performance.now(),sensitivity=Number(await page.locator('#look-sensitivity').inputValue({timeout:remaining()}));
 assert(Number.isFinite(sensitivity)&&sensitivity>0,'Invalid normal look sensitivity');
 const cameraStart=await camera(),pixels=.4/(.002*sensitivity);
 entry.nativeInput={method:'Trusted native left-button canvas drags; actor position is never injected',sensitivity,requestedYawOffsetsRadians:[.4,-.8,.4],drags:[],cameraStart,cameras:[]};
 for(const requested of [pixels,-2*pixels,pixels]){
  let pending=requested;
  while(Math.abs(pending)>.5){
   remaining();guard();assert(entry.nativeInput.drags.length<24,'Exceeded bounded native drag count');
   const path=await dragPath(pending);await page.mouse.move(path.from.x,path.from.y);
   await page.locator('#game').evaluate(canvas=>{
    const key=Symbol.for('jefferson-ecology-pointer-observer');assertNoObserver();
    function assertNoObserver(){if(canvas[key])throw Error('Previous pointer observer was not released');}
    const events=[],types=['pointerdown','pointermove','pointerup','pointercancel'];
    const observe=e=>events.push({type:e.type,x:e.clientX,y:e.clientY,trusted:e.isTrusted,pointerType:e.pointerType});
    for(const type of types)canvas.addEventListener(type,observe,true);
    canvas[key]={events,stop:()=>{for(const type of types)canvas.removeEventListener(type,observe,true);}};
   });
   try{
    await page.mouse.down({button:'left'});
    const steps=Math.max(2,Math.ceil(Math.abs(path.pixels)/10));
    for(let i=1;i<=steps;i++){
     guard();
     await page.mouse.move(path.from.x+(path.to.x-path.from.x)*i/steps,path.from.y);
     await fixedWait(100);
    }
   }finally{
    await page.mouse.up({button:'left'});
    path.events=await page.locator('#game').evaluate(canvas=>{const key=Symbol.for('jefferson-ecology-pointer-observer'),value=canvas[key];if(!value)throw Error('Pointer observer missing');value.stop();delete canvas[key];return value.events;});
   }
   assert(path.events.some(event=>event.type==='pointerdown')&&path.events.some(event=>event.type==='pointerup')&&path.events.every(event=>event.trusted&&event.pointerType==='mouse')&&!path.events.some(event=>event.type==='pointercancel'),'Native canvas drag was not delivered completely');
   entry.nativeInput.drags.push(path);pending-=path.pixels;
  }
  entry.nativeInput.cameras.push(await camera());
 }
 const tail=minimumMs-(performance.now()-started);if(tail>0)await fixedWait(tail);
 const differences=entry.nativeInput.cameras.map(view=>Math.acos(Math.max(-1,Math.min(1,view.direction.reduce((sum,v,i)=>sum+v*cameraStart.direction[i],0)))));
 entry.nativeInput.maxObservedDirectionChangeRadians=Math.max(...differences);
 assert(entry.nativeInput.maxObservedDirectionChangeRadians>.05,'Native sweep did not move the actual camera');
}
async function timedSweep(entry){
 const beganWindow=performance.now(),wallDeadline=beganWindow+limits.wallMs;
 const motion=entry.motion={minimumEligibleSeconds:limits.activeSeconds,wallDeadlineMs:limits.wallMs,cycles:[],liveActiveReadings:[],completed:false,
  path:entry.boat?'Repeat native look offsets +0.4, -0.8, +0.4 radians in exterior chase while the documented keyboard throttle/turn/brake sequence drives the boat. No injected pose.':'Repeat native look offsets +0.4, -0.8, +0.4 radians around the public Guide arrival. No forward movement or injected pose.'};
 const guard=()=>assert(performance.now()<wallDeadline,'Maritime/weather camera sweep exceeded the fixed 120-second wall deadline');
 await page.evaluate(()=>{
  const key=Symbol.for('maritime-weather-cadence-observer');if(window[key])throw Error('Previous maritime/weather cadence observer remains installed');
  const began=performance.now(),intervals=[],transitions=[],limit=36000;let previous=null,raf=null,dropped=0;
  const mark=event=>transitions.push({event,atMs:performance.now()-began,visible:document.visibilityState,focused:document.hasFocus()});
  const hidden=()=>mark('visibilitychange'),blur=()=>mark('blur'),focus=()=>mark('focus');
  document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',blur);window.addEventListener('focus',focus);mark('observer-start');
  const tick=timestamp=>{if(previous!==null){if(intervals.length<limit)intervals.push({atMs:timestamp-began,gapMs:timestamp-previous});else dropped++;}previous=timestamp;raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);
  window[key]={stop:()=>{cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',blur);window.removeEventListener('focus',focus);mark('observer-stop');
   return{durationMs:performance.now()-began,limit,dropped,intervals,transitions,note:'Unfiltered independent browser animation-frame callbacks over the camera-input window. These are not the game eligible-frame samples and never replace RideProfile metrics.'};}};
 });
 const driveStop={stopped:false};let driveFailure;
 const driving=entry.boat?driveBoat(entry,driveStop).catch(error=>{driveFailure=error;}):Promise.resolve();
 try{
  while(true){
   if(driveFailure)throw driveFailure;
   guard();const summary=await page.locator('#ride-profile > summary').textContent({timeout:Math.min(remaining(),Math.max(1,wallDeadline-performance.now()))});
   const found=/·\s*(\d+)\s+s active\s*$/.exec(summary||'');
   // Before the first half-second update, the existing summary can still say ready.
   const active=found?Number(found[1]):null;motion.liveActiveReadings.push({wallMs:performance.now()-beganWindow,activeSeconds:active,summary});
   if(active!==null&&active>=limits.activeSeconds)break;
   assert(motion.cycles.length<20,'Maritime/weather sweep exceeded the bounded native camera cycle count');
   const cycle={index:motion.cycles.length,startedAtWallMs:performance.now()-beganWindow};
   try{await sweep(cycle,{minimumMs:0,guard});}finally{cycle.completedAtWallMs=performance.now()-beganWindow;motion.cycles.push(cycle);}
  }
  motion.completed=true;
 }finally{
  driveStop.stopped=true;await driving;
  motion.wallDurationMs=performance.now()-beganWindow;
  const cadence=await page.evaluate(()=>{const key=Symbol.for('maritime-weather-cadence-observer'),observer=window[key];if(!observer)throw Error('Maritime/weather cadence observer is missing');const result=observer.stop();delete window[key];return result;});
  const bytes=Buffer.from(JSON.stringify(cadence,null,2)+'\n'),file=entry.id+'-browser-cadence.json';await writeFile(resolve(output,file),bytes);
  motion.browserCadence={file,sha256:hash(bytes),callbacks:cadence.intervals.length+1,dropped:cadence.dropped,transitions:cadence.transitions,durationMs:cadence.durationMs,
   maxGapMs:cadence.intervals.reduce((max,row)=>Math.max(max,row.gapMs),0),over250ms:cadence.intervals.filter(row=>row.gapMs>250).length,
   note:cadence.note};
 }
 if(driveFailure)throw driveFailure;
 assert(motion.wallDurationMs<=limits.wallMs,'Maritime/weather input window exceeded its wall deadline');
 assert.equal(motion.browserCadence.dropped,0,'Browser cadence interval log overflowed');
 assert(motion.browserCadence.transitions.every(event=>event.visible==='visible'&&event.focused),'Maritime/weather camera sweep lost foreground visibility or focus');
}

async function openMenu(){if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click({timeout:remaining()});}
async function settings(){if(await page.locator('#settings').isVisible())return;await openMenu();await page.locator('#settings-open').click({timeout:remaining()});await expect(page.locator('#settings')).toBeVisible({timeout:remaining()});}
async function closeSettings(){await page.locator('#settings [data-close="settings"]').click({timeout:remaining()});await page.bringToFront();await page.locator('#game').focus({timeout:remaining()});}
async function configure(mode,hour='12'){
 await settings();await page.locator('#quality').selectOption(quality);await page.locator('#fps').selectOption(fps);
 await page.locator('#sky-preset').selectOption(hour);await page.locator('#sky-cycle').uncheck();await page.locator('#season-month').selectOption('7');
 await page.locator('#motion').uncheck();await page.locator('#weather-mode').selectOption(mode);await page.locator('#weather-thunder').uncheck();await closeSettings();await painted();
}
async function observe(){
 const value=await page.evaluate(()=>({weather:window.__belleWeather?.()??null,maritime:window.__belleMaritime?.()??null,ecology:window.__jeffersonEcology?.()??null}));
 assert(value.weather?.state&&value.weather.render&&value.maritime?.vessels&&value.ecology?.enabled,'Missing actual weather/maritime/ecology implementation');
 const {state,render}=value.weather;assert(Number.isFinite(state.visualTime)&&Number.isFinite(state.wetness),'Invalid weather state');
 for(const name of ['rain','air','lightning']){const p=render[name];assert(p&&Number.isInteger(p.active)&&p.active>=0&&p.active<=p.capacity&&p.draws<=p.maxDraws,'Invalid weather render pool '+name);}
 assert.equal(render.reflectionTargets,0,'Weather added an unbudgeted reflection target');
 assert.equal(value.maritime.vessels.counts.river,12,'River fleet changed');assert.equal(value.maritime.vessels.counts.player,2,'Player boats missing');assert.equal(value.maritime.vessels.counts.response,2,'Response boats missing');
 return value;
}
async function shot(entry,label){
 const frame=await painted(),observed=await observe(),view=await camera(),file=entry.id+'-'+device+'-'+label+'.png';
 const bytes=await page.screenshot({path:resolve(output,file),timeout:remaining(limits.screenshotMs)});
 assert.equal(bytes.readUInt32BE(16),viewport.width);assert.equal(bytes.readUInt32BE(20),viewport.height);
 entry.captures.push({file,sha256:hash(bytes),bytes:bytes.length,frame,camera:view,...observed});
}
async function arrive(entry){
 if(entry.boat){await openMenu();await page.locator(entry.boat==='offshore'?'#speedboat-enter':'#boat-enter').click({timeout:remaining()});await expect(page.locator('body')).toHaveAttribute('data-boat-kind',entry.boat);}
 else{await openMenu();await page.locator('#map-open').click({timeout:remaining()});const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:entry.guide,exact:true})});await expect(card).toHaveCount(1);await card.getByRole('button',{name:entry.button,exact:true}).click({timeout:remaining()});await expect(page.locator('#guide')).not.toBeVisible();}
 await page.bringToFront();await page.locator('#game').focus();await painted();
 if(entry.boat){
  const view=await page.locator('#boat-hud').getAttribute('data-view');
  assert(['cockpit','chase'].includes(view),'Boat camera mode is unavailable');
  if(view==='cockpit'){await page.keyboard.press('v');await expect(page.locator('#boat-hud')).toHaveAttribute('data-view','chase');await painted();}
 }
 const arrival={...arrivalTargets[entry.id],camera:await camera(),
  ...(entry.boat?{boat:await page.evaluate(()=>window.__belleMaritime?.().boat??null),boatView:await page.locator('#boat-hud').getAttribute('data-view')}:{})};
 arrival.check=maritimeArrivalGate(arrival,entry.boat);(entry.arrivals??=[]).push(arrival);entry.arrival??=arrival;
 assert(arrival.check.passed,entry.id+': '+arrival.check.failures.join('; '));
}
async function driveBoat(entry,stop){
 const events=entry.driverEvents=[];entry.driveObservations=[];entry.driverPath='Real keyboard: W3s, then hold A with W1.5s / brake3s cycles. Observations include throttle before release, braking and final key release. No injected pose or simulation time.';
 const wait=async ms=>{const deadline=performance.now()+ms;while(!stop.stopped&&performance.now()<deadline){remaining();await page.waitForTimeout(Math.min(100,Math.max(1,deadline-performance.now())));}};
 const key=async(code,down)=>{await page.keyboard[down?'down':'up'](code);events.push({code,down,atMs:elapsed()});};
 const sample=async phase=>entry.driveObservations.push({phase,atMs:elapsed(),...await page.evaluate(()=>({observedAtMs:performance.now(),activeFrames:Number(document.querySelector('#profile')?.dataset.activeFrames),boatView:document.querySelector('#boat-hud')?.dataset.view??null,observation:window.__belleMaritime?.().boat??null}))});
 try{
  await sample('start');await key('KeyW',true);await wait(3000);await sample('throttle');await key('KeyW',false);if(stop.stopped)return;await key('KeyA',true);
  while(!stop.stopped){
   await key('KeyW',true);await wait(1500);await sample('throttle');await key('KeyW',false);if(stop.stopped)break;
   await key('Space',true);await wait(3000);await sample('brake');await key('Space',false);
  }
 }finally{for(const code of ['KeyW','KeyA','Space'])await key(code,false);await sample('released');}
}
async function releaseBoatInput(){for(const key of ['KeyW','KeyA','Space'])await page.keyboard.up(key);}
async function pauseAndResume(){
 await page.locator('#pause').click();await expect(page.locator('#pause')).toHaveText('Resume');
 await expect.poll(async()=>(await observe()).weather.state.running,{timeout:remaining(10000)}).toBe(false);
 const before=await observe(),marinaBefore=before.maritime.vessels.models.find(model=>model.kind==='marina');
 assert(marinaBefore?.visible&&marinaBefore.submissions>0,'Pause verification needs the visible submitted marina');
 // Active-frame counters deliberately stop during pause. Use actual marina
 // onAfterRender submissions plus the GPU fence to prove continued rendering.
 await fixedWait(2000);
 await expect.poll(async()=>(await observe()).maritime.vessels.models.find(model=>model.kind==='marina')?.submissions??0,{timeout:remaining(15000)}).toBeGreaterThan(marinaBefore.submissions);
 const fence=await gpuFence(),after=await observe(),marinaAfter=after.maritime.vessels.models.find(model=>model.kind==='marina');
 assert.equal(after.weather.state.running,false);assert.equal(after.weather.state.visualTime,before.weather.state.visualTime);assert.equal(after.weather.state.simulationTime,before.weather.state.simulationTime);
 assert.equal(after.maritime.water.time,before.maritime.water.time);assert.equal(marinaAfter.visualTime,marinaBefore.visualTime);
 assert.deepEqual(marinaAfter.heaves,marinaBefore.heaves);assert.deepEqual(marinaAfter.rotations,marinaBefore.rotations);
 report.pause={passed:true,before,after,gpuFence:fence,renderedMarinaSubmissions:marinaAfter.submissions-marinaBefore.submissions};
 await page.locator('#pause').click();await expect(page.locator('#pause')).toHaveText('Pause');await page.locator('#game').focus();
 await expect.poll(async()=>(await observe()).weather.state.visualTime,{timeout:remaining(10000)}).toBeGreaterThan(after.weather.state.visualTime);
 await painted();
}
async function motionAndRestore(entry){
 await settings();await page.locator('#motion').check();await closeSettings();await painted();
 const before=await observe(),frame=await frames();await fixedWait(2000);await painted();const after=await observe();
 assert((await frames())>frame,'Reduced-motion check requires actual rendered frames');assert.equal(after.weather.state.reducedMotion,true);assert.equal(after.weather.state.visualTime,before.weather.state.visualTime);assert.equal(after.weather.state.lightning,0);
 for(const kind of ['rain','air','lightning'])assert.equal(after.weather.render[kind].active,0,'Decorative weather persists under reduced motion: '+kind);
 report.reducedMotion={passed:true,before,after};await shot(entry,'reduced-motion');
 await settings();await page.locator('#motion').uncheck();await closeSettings();await expect.poll(async()=>(await observe()).weather.state.visualTime,{timeout:remaining(10000)}).toBeGreaterThan(after.weather.state.visualTime);
 const wetBefore=(await observe()).weather.state.wetness;await configure('clear','12');await fixedWait(3000);await painted();const restored=await observe();
 assert.equal(restored.weather.state.mode,'clear');assert.equal(restored.weather.state.rain,0);assert.equal(restored.weather.state.lightning,0);assert(restored.weather.state.wetness<wetBefore,'Wet surfaces did not begin drying');
 report.restoration={passed:true,wetBefore,after:restored};await shot(entry,'clear-restored');
}

try{
 report.sourceIdentity=await verifyIdentity();arrivalTargets=await loadMaritimeArrivalTargets(game,{aspect:viewport.width/viewport.height});report.arrivalTargets=arrivalTargets;
 const pw=require('@playwright/test');expect=pw.expect.configure({timeout:limits.actionMs});
 server=createCoopStaticServer(build);await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const executable=process.env.ENV_GALLERY_EXECUTABLE;
 if(executable){assert(picturesOnly,'Software preview must be explicitly pictures-only');assert(isAbsolute(executable)&&!galleryNeedsMetal);await access(executable);browser=await pw.chromium.launch({executablePath:executable,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});}
 else browser=await launchGalleryBrowser(pw.chromium,process.env.ENV_GALLERY_BROWSER==='chromium'?undefined:'chrome');
 watchdog=setTimeout(()=>{recordError('Fixed maritime/weather review budget exhausted');void browser?.close().catch(error=>report.cleanupErrors.push(String(error)));},remaining(limits.totalMs));
 const context=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:device==='phone',isMobile:device==='phone',reducedMotion:'no-preference'});page=await context.newPage();page.setDefaultTimeout(limits.actionMs);
 page.on('pageerror',error=>recordError(error.message));page.on('console',message=>{if(message.type()==='error'||/context\s*(?:was\s*)?lost/i.test(message.text()))recordError(message.text());});page.on('response',response=>{if(response.status()>=400)recordError('HTTP '+response.status()+' '+response.url());});page.on('requestfailed',request=>report.failedRequests.push({phase:currentPhase,url:request.url(),error:request.failure()?.errorText}));
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('profile','1');url.searchParams.set('gds-capture','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:remaining()});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready',{timeout:remaining()});
 await page.locator('.cinema-ride-picker > summary').click();await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();await expect(page.locator('body')).not.toHaveClass(/at-start/);
 await configure('clear');const rendererName=await galleryRenderer(page);report.renderer={name:rendererName,nativeMetal:/Metal/i.test(rendererName)&&!/SwiftShader|llvmpipe|software rasterizer/i.test(rendererName)};if(!picturesOnly)assert(report.renderer.nativeMetal,'Native Metal is required for maritime performance acceptance');
 for(const entry of report.visits){
  currentPhase=entry.id;entry.status='running';await persist();await arrive(entry);await configure('clear',entry.hour);await shot(entry,'dry');
  await configure(entry.mode,entry.hour);await fixedWait(6500);await painted();entry.before=await observe();if(entry.boat)entry.boatViewBefore=await page.locator('#boat-hud').getAttribute('data-view');
  assert.equal(entry.before.weather.state.mode,entry.mode);assert.equal(entry.before.weather.state.reducedMotion,false);
  if(entry.mode==='rain'||entry.mode==='storm'){assert(entry.before.weather.render.rain.active>0&&entry.before.weather.render.rain.submitted,'No actual rain submitted at the requested view');assert(entry.before.weather.state.wetness>0,'Weather did not wet surfaces');}
  if(entry.marina)assert.equal(entry.before.maritime.vessels.counts.marina,32,'All marina craft must retain ownership');
  if(entry.canal)assert(entry.before.ecology.canal.visibleInstances>0,'Canal plants missing from weather workload');
  await shot(entry,entry.mode);
  if(!picturesOnly){
   let failure;try{await captureProfile(entry,'sustained',()=>timedSweep(entry));}catch(error){failure=error;}finally{await releaseBoatInput();}
   await painted();entry.after=await observe();if(entry.boat)entry.boatViewAfter=await page.locator('#boat-hud').getAttribute('data-view');
   entry.gate=maritimeWindowGate({profile:entry.sustained,motion:entry.motion,weatherBefore:entry.before.weather,weatherAfter:entry.after.weather,expectedMode:entry.mode,
    device,arrival:entry.arrival,maritimeBefore:entry.before.maritime,maritimeAfter:entry.after.maritime,marina:entry.marina,
    boat:entry.boat?{kind:entry.boat,events:entry.driverEvents,observations:entry.driveObservations,viewBefore:entry.boatViewBefore,viewAfter:entry.boatViewAfter}:undefined});
   if(failure)throw failure;assert(entry.gate.passed,entry.id+': '+entry.gate.failures.join('; '));entry.sustained.performanceAccepted=true;
  }
  await shot(entry,'after-window');entry.status='complete';entry.passed=true;await persist();
  if(entry.marina&&!picturesOnly)await pauseAndResume();
  if(entry.boat){await page.keyboard.down('Space');await expect.poll(async()=>Number(await page.locator('#boat-hud').getAttribute('data-speed')),{timeout:remaining(30000)}).toBeLessThan(.2);await page.keyboard.up('Space');await page.locator('#boat-exit').click();}
 }
 if(!picturesOnly){await arrive(report.visits[2]);await configure('storm','22');await fixedWait(6500);await motionAndRestore(report.visits[2]);}
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.failedRequests,[]);report.capturePassed=report.visits.every(v=>v.passed);report.passed=report.capturePassed&&(picturesOnly||report.pause.passed&&report.reducedMotion.passed&&report.restoration.passed);
 report.performanceAccepted=report.passed&&!picturesOnly&&report.sourceIdentity.nativeCandidateVerified&&report.visits.every(v=>v.gate?.passed)&&!!report.renderer.nativeMetal;
}catch(error){recordError(error?.stack||String(error));}
finally{
 clearTimeout(watchdog);if(page){try{await releaseBoatInput();}catch(error){report.cleanupErrors.push(String(error));}if(report.errors.length)try{await page.screenshot({path:resolve(output,'failure.png'),timeout:30000});}catch(error){report.cleanupErrors.push(String(error));}}
 try{await browser?.close();}catch(error){report.cleanupErrors.push(String(error));}if(server)await new Promise(done=>server.close(done));
 if(report.cleanupErrors.length){report.passed=false;report.performanceAccepted=false;}
 report.finishedAt=new Date().toISOString();report.elapsedMs=elapsed();await persist();console.log(JSON.stringify({output,passed:report.passed,performanceAccepted:report.performanceAccepted,errors:report.errors,cleanupErrors:report.cleanupErrors},null,2));
 if(!report.passed||(!picturesOnly&&!report.performanceAccepted))process.exitCode=1;
}
