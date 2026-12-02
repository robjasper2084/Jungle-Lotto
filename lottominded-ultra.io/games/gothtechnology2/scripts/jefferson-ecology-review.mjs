/** Supplemental actual-game ecology review. The original 90-second performance
 * gates are separate and unchanged. Public Guide travel, native canvas drags,
 * the existing RideProfile UI and an opt-in read-only ecology observer only.
 * ENV_GALLERY_DEVICE=desktop|phone; ENV_GALLERY_REQUIRE_METAL=1 in native CI.
 * ENV_GALLERY_EXECUTABLE supports an explicitly labelled local software check.
 * JEFFERSON_ECOLOGY_SITES may select a subset; missing coverage stays explicit.
 * --canal-profile captures each canal through at least 90 eligible seconds of
 * native camera sweeps, with a fixed 120-second wall deadline per window.
 * --verify-build only checks the sealed artifact and exact checkout identity.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {access,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {isAbsolute,resolve} from 'node:path';
import {createCoopStaticServer} from '../belle-isle-source/game/scripts/coop-static-server.mjs';
import {launchGalleryBrowser,galleryRenderer,galleryNeedsMetal} from '../belle-isle-source/game/scripts/gallery-renderer.mjs';

const root=resolve(import.meta.dirname,'..'),game=resolve(root,'belle-isle-source/game');
const require=createRequire(resolve(root,'package.json'));
const canalProfile=process.argv.includes('--canal-profile');
const device=process.env.ENV_GALLERY_DEVICE||'desktop';
assert(['desktop','phone'].includes(device),'Unknown ENV_GALLERY_DEVICE');
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const quality=device==='phone'?'smooth':'high',fps=device==='phone'?'30':'60';
const build=resolve(process.env.ENV_GALLERY_BUILD_DIR||resolve(game,'dist'));
const runId=new Date().toISOString().replaceAll(/[-:.]/g,'');
const output=resolve(process.env.JEFFERSON_ECOLOGY_OUTPUT||resolve(game,'output',canalProfile?'jefferson-canal-profile':'jefferson-ecology',device,runId));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const corridorSites=[
 {id:'stearns',guide:'Frederick Stearns Building · East Jefferson'},
 {id:'garden-court',guide:'Garden Court Apartments · East Jefferson'},
 {id:'bagley',guide:'John N. Bagley House · East Jefferson'},
 {id:'wells',guide:'William H. Wells House · East Jefferson'},
 {id:'pasadena',guide:'Pasadena Apartments · East Jefferson'},
 {id:'palms',guide:'The Palms Apartments · East Jefferson'},
 {id:'riverbank',guide:'Jefferson riverbank · native habitat',travelButton:'Travel to path',shore:true,expectedPosition:[178.245,144.579]},
 {id:'sheltered-shoal',guide:'Jefferson riverbank · sheltered shoal',travelButton:'Travel to path',shore:true,expectedPosition:[308.217,46.182]},
 {id:'jefferson-grove',guide:'Jefferson native grove · trees and understory',travelButton:'Travel to path',expectedPosition:[182.884,-70.294]},
 {id:'island-flatwoods',guide:'Belle Isle flatwoods · native canopy',travelButton:'Travel to path',islandGrove:true,expectedPosition:[2862.149,637.473]},
 {id:'island-tacoma',guide:'Lake Tacoma · native tree grove',travelButton:'Travel to path',islandGrove:true,expectedPosition:[1156.677,1315.574]},
];
const canalSites=[
 {id:'loop-canal',guide:'Loop Canal · native aquatic plants',travelButton:'Travel to path',canal:true,expectedPosition:[366.499,952.504]},
 {id:'nashua-canal',guide:'Nashua Canal · native aquatic plants',travelButton:'Travel to path',canal:true,expectedPosition:[2004.118,718.319]},
 {id:'sylvan-canal',guide:'Sylvan Canal · native aquatic plants',travelButton:'Travel to path',canal:true,expectedPosition:[2174.374,246.658]},
];
const sites=canalProfile?canalSites:corridorSites;
const selection=process.env.JEFFERSON_ECOLOGY_SITES?.split(',').map(x=>x.trim()).filter(Boolean);
if(selection){
 assert(selection.length&&new Set(selection).size===selection.length,'Empty or duplicate ecology site selection');
 for(const id of selection)assert(sites.some(site=>site.id===id),'Unknown ecology site '+id);
}
const selected=new Set(selection||sites.map(site=>site.id));
const reducedMotionRequested=!canalProfile&&sites.some(site=>selected.has(site.id)&&site.shore);
const limits={totalMs:canalProfile?1200000:480000,actionMs:150000,screenshotMs:180000,gpuFenceMs:60000,stillMs:6000,sweepMs:12000,reducedMotionMs:2000,canalActiveSeconds:90,canalWallMs:120000};
const began=performance.now(),deadline=began+limits.totalMs;
const elapsed=()=>Math.round(performance.now()-began);
function remaining(max=limits.actionMs){const ms=Math.floor(deadline-performance.now());assert(ms>0,'Ecology review exceeded its fixed '+limits.totalMs+' ms budget');return Math.min(max,ms);}
async function fixedWait(ms){assert(remaining(limits.totalMs)>=Math.ceil(ms),'Insufficient time for the complete requested observation window');await page.waitForTimeout(ms);}
if(process.argv.includes('--verify-build')){
 try{console.log(JSON.stringify({schema:1,status:'verified',sourceIdentity:await verifyIdentity()},null,2));}
 catch(error){console.log(JSON.stringify({schema:1,status:'failed',error:error?.stack||String(error)},null,2));process.exit(1);}
 process.exit(0);
}
await mkdir(output,{recursive:true});
try{await access(resolve(output,'report.json'));throw Error('Preserve existing report.json and choose another output directory');}
catch(error){if(error.code!=='ENOENT')throw error;}
const report={schema:1,runId,startedAt:new Date().toISOString(),mode:canalProfile?'canal-camera-sweep':'corridor-gallery',device,viewport,quality,fps:Number(fps),dpr:1,limits,
 source:'Actual built game; public Guide travel, trusted native canvas look and existing RideProfile UI',
 sourceIdentity:null,renderer:null,browserMode:null,requestedSites:[...selected],partialSelection:selected.size!==sites.length,
 passed:false,capturePassed:false,coverageComplete:false,visualReviewAccepted:false,nativePerformanceAccepted:false,releaseAccepted:false,physicalDeviceResult:false,
 performanceStatus:'pending-original-90-second-workflow',drawSpikeAcceptance:'unestablished',
 limitations:[canalProfile?'Canal camera sweeps measure complete scene rendering at safe Guide bank arrivals; they do not establish locomotion performance. The original sustained locomotion lanes remain separate.':'Supplemental 6-second still and 12-second camera sweeps do not replace the original 90-second gates.',
  canalProfile?'Each canal window requires at least 90 eligible seconds within a fixed 120-second wall deadline; actual active and wall durations are retained separately.':'Still-to-sweep differences compare camera workloads on one candidate, not an old/new asset performance comparison.',
  'Phone viewport emulation is not physical-device evidence. Software capture cannot establish native performance.',
  'Species likeness, vegetation density and unobstructed visual coverage require inspection of the actual images.',
  'Reported draw calls and triangles are actual CPU-side renderer counts, not GPU execution time.'],
 visits:sites.map(site=>({...site,selected:selected.has(site.id),status:selected.has(site.id)?'scheduled':'not-selected',passed:false,captures:[]})),
 reducedMotion:{requested:reducedMotionRequested,status:reducedMotionRequested?'pending':'not-requested',passed:false},reducedMotionAttempts:[],
 canalGate:{requested:canalProfile,minimumEligibleSeconds:90,wallDeadlineMs:120000,p95LimitMs:50,maximumIntervalsOver250ms:0,passed:false,nativePassed:false,physicalDeviceResult:false},
 canalFloraCoverage:{maximumObserved:{'fragrant-water-lily':0,'yellow-pond-lily':0,pickerelweed:0,'broadleaf-arrowhead':0},observations:0,complete:false,unobserved:[],seasonalCheck:{status:'pending',passed:false},seasonalChecks:[],
  note:'Active instance pool observations; individual species pixel visibility requires review of the retained images.'},
 faunaPoolCoverage:{maximumObserved:{heron:0,blackbird:0,bass:0,perch:0},observations:0,complete:false,unobserved:[],
  note:'Counts describe active instance pools at observation boundaries, not proof of visible species pixels; inspect the retained images.'},
 ecologyBudgetObservations:{flora:null,fauna:null,canal:null,note:'Runtime pool bounds and observations at capture boundaries. Full-scene per-frame p95 and maxima are in each unmodified RideProfile report; these pool observations are not a draw-spike acceptance rule.'},
 errors:[],failedRequests:[],cleanupErrors:[],coverageGaps:[]};
let page,browser,server,watchdog,expect,currentPhase='identity';
const recordError=message=>report.errors.push({phase:currentPhase,elapsedMs:elapsed(),message:String(message)});
const persist=()=>writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');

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
 const script=await readFile(new URL(import.meta.url));
 return{gitHead,githubSha:process.env.GITHUB_SHA||null,dirtyPaths,buildDirectory:build,servedLocalBuild:true,
  receiptSha256:hash(receiptBytes),receiptVerified:true,sourceFiles:receipt.sources.length,buildFiles:actualBuild.length,
  reviewScriptSha256:hash(script),indexSha256:actualBuild.find(file=>file.path==='index.html')?.sha256};
}
async function frames(){const value=await page.locator('#profile').getAttribute('data-active-frames',{timeout:remaining()});assert(value!==null&&/^\d+$/.test(value),'Missing actual frame count');return Number(value);}
async function camera(){
 const result=await page.evaluate(()=>window.__gdsCamera?.()??null);
 assert(result&&!result.unavailable&&result.position?.every(Number.isFinite)&&result.direction?.every(Number.isFinite),'Camera observer unavailable or invalid');return result;
}
async function ecology(){
 const result=await page.evaluate(()=>window.__jeffersonEcology?.()??null);
 assert(result?.enabled===true,'Ecology preview is absent or disabled in the actual build');
 assert(result.flora&&result.fauna&&result.animation,'Incomplete ecology observation');
 assert(Number.isFinite(result.animation.time),'Ecology animation time is not finite');
 for(const key of ['flora','fauna',...(canalProfile?['canal']:[])]){
  const stats=result[key];assert(stats&&Number.isInteger(stats.draws)&&stats.draws>=0&&Number.isInteger(stats.maxDraws)&&stats.draws<=stats.maxDraws,'Ecology instance-pool draw bound is missing or exceeded: '+key);
  const previous=report.ecologyBudgetObservations[key];
  if(previous)assert.equal(stats.maxDraws,previous.configuredMaxDraws,'Ecology draw bound changed during the capture: '+key);
  report.ecologyBudgetObservations[key]={configuredMaxDraws:stats.maxDraws,maximumObservedDraws:Math.max(previous?.maximumObservedDraws??0,stats.draws),
   maximumObservedTriangles:Number.isFinite(stats.triangles)?Math.max(previous?.maximumObservedTriangles??0,stats.triangles):null,observations:(previous?.observations??0)+1};
 }
 for(const species of Object.keys(report.faunaPoolCoverage.maximumObserved)){
  const count=result.fauna.visible?.[species];assert(Number.isInteger(count)&&count>=0,'Invalid active fauna count for '+species);
  report.faunaPoolCoverage.maximumObserved[species]=Math.max(report.faunaPoolCoverage.maximumObserved[species],count);
 }
 report.faunaPoolCoverage.observations++;
 if(canalProfile){
  assert(result.canal&&Number.isInteger(result.canal.month)&&result.canal.month>=1&&result.canal.month<=12,'Canal flora and seasonal observation is absent');
  for(const species of Object.keys(report.canalFloraCoverage.maximumObserved)){
   const count=result.canal.visible?.[species];assert(Number.isInteger(count)&&count>=0,'Invalid active canal flora count for '+species);
   report.canalFloraCoverage.maximumObserved[species]=Math.max(report.canalFloraCoverage.maximumObserved[species],count);
  }
  assert(result.canal.season&&Number.isFinite(result.canal.season.leaves)&&result.canal.season.flowers,'Missing canal seasonal state');
  for(const species of Object.keys(report.canalFloraCoverage.maximumObserved))assert([0,1].includes(result.canal.season.flowers[species]),'Missing canal seasonal flower state for '+species);
  report.canalFloraCoverage.observations++;
 }
 return result;
}
async function painted(){
 const before=await frames();await expect.poll(frames,{timeout:remaining()}).toBeGreaterThan(before+2);
 const fence=await page.locator('#game').evaluate((canvas,timeout)=>new Promise((done,fail)=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())return fail(Error('Game WebGL2 is unavailable'));
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),start=performance.now();if(!sync)return fail(Error('GPU fence allocation failed'));gl.flush();
  const poll=()=>{const status=gl.clientWaitSync(sync,0,0);
   if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){gl.deleteSync(sync);return requestAnimationFrame(()=>requestAnimationFrame(()=>done({complete:true,elapsedMs:performance.now()-start})));}
   if(status===gl.WAIT_FAILED||performance.now()-start>timeout){gl.deleteSync(sync);return fail(Error('GPU fence failed or exceeded its 60-second ceiling'));}
   requestAnimationFrame(poll);
  };poll();
 }),remaining(limits.gpuFenceMs));return{before,after:await frames(),gpuFence:fence};
}
async function openMenu(){if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click({timeout:remaining()});}
async function settings(){if(await page.locator('#settings').isVisible())return;await openMenu();await page.locator('#settings-open').click({timeout:remaining()});await expect(page.locator('#settings')).toBeVisible({timeout:remaining()});}
async function closeSettings(){await page.locator('[data-close="settings"]').click({timeout:remaining()});await page.bringToFront();await page.locator('#game').focus({timeout:remaining()});}
async function configure(){
 await settings();await page.locator('#quality').selectOption(quality,{timeout:remaining()});await page.locator('#fps').selectOption(fps,{timeout:remaining()});
 await page.locator('#sky-preset').selectOption('12',{timeout:remaining()});
 if(await page.locator('#sky-cycle').isChecked())await page.locator('#sky-cycle').uncheck({timeout:remaining()});
 if(await page.locator('#motion').isChecked())await page.locator('#motion').uncheck({timeout:remaining()});
 if(canalProfile)await page.locator('#season-month').selectOption('7',{timeout:remaining()});
 await closeSettings();
}
async function travel(site){
 await openMenu();await page.locator('#map-open').click({timeout:remaining()});
 const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:site.guide,exact:true})});
 await expect(card).toHaveCount(1,{timeout:remaining()});await card.getByRole('button',{name:site.travelButton||'Travel to street view',exact:true}).click({timeout:remaining()});
 await expect(page.locator('#guide')).not.toBeVisible({timeout:remaining()});await page.bringToFront();await page.locator('#game').focus({timeout:remaining()});
 return painted();
}
async function screenshot(entry,label){
 const filename=entry.id+'-'+device+'-'+label+'.png';
 const observed=await camera(),frame=await painted();
 const bytes=await page.screenshot({path:resolve(output,filename),timeout:remaining(limits.screenshotMs)});
 assert.equal(bytes.readUInt32BE(16),viewport.width,'Screenshot width mismatch');assert.equal(bytes.readUInt32BE(20),viewport.height,'Screenshot height mismatch');
 const capture={file:filename,sha256:hash(bytes),bytes:bytes.length,camera:observed,frame,ecology:await ecology()};entry.captures.push(capture);return capture;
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
 const summary={file:filename,sha256:hash(bytes),requestedSeconds:label==='canalSweep'?limits.canalActiveSeconds:(label==='still'?limits.stillMs:limits.sweepMs)/1000,startedAtMs:startMs,completedAtMs:elapsed(),frames:value.frames,activeSeconds:value.activeSeconds,
  frameMs:value.metrics.frameMs,drawCalls:value.metrics.drawCalls,triangles:value.metrics.triangles,
  stallsOver250ms:value.over250ms,droppedFrameSamples:value.droppedFrameSamples,visibilityInterruptions:value.visibilityInterruptions,
  hiddenSeconds:value.hiddenSeconds,inactiveSeconds:value.inactiveSeconds,invalidMetricSamples:value.invalidMetricSamples,sampledFrames:value.sampledFrames,stopReason:value.stopReason,
  performanceAccepted:false};entry[label]=summary;if(actionError)throw actionError;return summary;
}
/** Native pointer path is selected by read-only DOM hit testing. It never
 * crosses controls or changes actor/camera state through script evaluation. */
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
async function canalCameraSweep(entry){
 const beganWindow=performance.now(),wallDeadline=beganWindow+limits.canalWallMs;
 const motion=entry.canalMotion={minimumEligibleSeconds:limits.canalActiveSeconds,wallDeadlineMs:limits.canalWallMs,cycles:[],liveActiveReadings:[],completed:false,
  path:'Repeat native look offsets +0.4, -0.8, +0.4 radians around the public Guide bank arrival. No forward movement or injected pose.'};
 const guard=()=>assert(performance.now()<wallDeadline,'Canal camera sweep exceeded the fixed 120-second wall deadline');
 await page.evaluate(()=>{
  const key=Symbol.for('jefferson-canal-cadence-observer');if(window[key])throw Error('Previous canal cadence observer remains installed');
  const began=performance.now(),intervals=[],transitions=[],limit=36000;let previous=null,raf=null,dropped=0;
  const mark=event=>transitions.push({event,atMs:performance.now()-began,visible:document.visibilityState,focused:document.hasFocus()});
  const hidden=()=>mark('visibilitychange'),blur=()=>mark('blur'),focus=()=>mark('focus');
  document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',blur);window.addEventListener('focus',focus);mark('observer-start');
  const tick=timestamp=>{if(previous!==null){if(intervals.length<limit)intervals.push({atMs:timestamp-began,gapMs:timestamp-previous});else dropped++;}previous=timestamp;raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);
  window[key]={stop:()=>{cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',blur);window.removeEventListener('focus',focus);mark('observer-stop');
   return{durationMs:performance.now()-began,limit,dropped,intervals,transitions,note:'Unfiltered independent browser animation-frame callbacks over the camera-input window. These are not the game eligible-frame samples and never replace RideProfile metrics.'};}};
 });
 try{
  while(true){
   guard();const summary=await page.locator('#ride-profile > summary').textContent({timeout:Math.min(remaining(),Math.max(1,wallDeadline-performance.now()))});
   const found=/·\s*(\d+)\s+s active\s*$/.exec(summary||'');
   // Before the first half-second update, the existing summary can still say ready.
   const active=found?Number(found[1]):null;motion.liveActiveReadings.push({wallMs:performance.now()-beganWindow,activeSeconds:active,summary});
   if(active!==null&&active>=limits.canalActiveSeconds)break;
   assert(motion.cycles.length<20,'Canal sweep exceeded the bounded native camera cycle count');
   const cycle={index:motion.cycles.length,startedAtWallMs:performance.now()-beganWindow};
   try{await sweep(cycle,{minimumMs:0,guard});}finally{cycle.completedAtWallMs=performance.now()-beganWindow;motion.cycles.push(cycle);}
  }
  motion.completed=true;
 }finally{
  motion.wallDurationMs=performance.now()-beganWindow;
  const cadence=await page.evaluate(()=>{const key=Symbol.for('jefferson-canal-cadence-observer'),observer=window[key];if(!observer)throw Error('Canal cadence observer is missing');const result=observer.stop();delete window[key];return result;});
  const bytes=Buffer.from(JSON.stringify(cadence,null,2)+'\n'),file=entry.id+'-browser-cadence.json';await writeFile(resolve(output,file),bytes);
  motion.browserCadence={file,sha256:hash(bytes),callbacks:cadence.intervals.length+1,dropped:cadence.dropped,transitions:cadence.transitions,durationMs:cadence.durationMs,
   maxGapMs:cadence.intervals.reduce((max,row)=>Math.max(max,row.gapMs),0),over250ms:cadence.intervals.filter(row=>row.gapMs>250).length,
   note:cadence.note};
 }
 assert(motion.wallDurationMs<=limits.canalWallMs,'Canal input window exceeded its wall deadline');
 assert.equal(motion.browserCadence.dropped,0,'Browser cadence interval log overflowed');
 assert(motion.browserCadence.transitions.every(event=>event.visible==='visible'&&event.focused),'Canal camera sweep lost foreground visibility or focus');
}
function canalWindowGate(entry){
 const value=entry.canalSweep,failures=[];
 if(!entry.canalMotion?.completed)failures.push('Camera input window incomplete');
 if(!(value?.activeSeconds>=limits.canalActiveSeconds))failures.push('Fewer than 90 eligible seconds');
 if(!(entry.canalMotion?.wallDurationMs<=limits.canalWallMs))failures.push('120-second wall deadline exceeded');
 if(!(Number.isFinite(value?.frameMs?.p95)&&value.frameMs.p95<=50))failures.push('p95 exceeds 50 ms or is missing');
 if(value?.stallsOver250ms!==0)failures.push('At least one eligible interval exceeds 250 ms or stall count is missing');
 if(!(value?.frames>=8&&value.sampledFrames===value.frames&&value.droppedFrameSamples===0))failures.push('Eligible frame sample coverage is incomplete');
 if(value?.invalidMetricSamples!==0)failures.push('Invalid metric samples');
 if(value?.visibilityInterruptions!==0||value?.hiddenSeconds!==0)failures.push('Hidden or interrupted eligible capture');
 if(entry.ecologyBefore?.canal?.month!==7||entry.ecologyAfter?.canal?.month!==7)failures.push('Summer month was not held throughout the window');
 const moved=entry.canalMotion?.cycles.some(cycle=>cycle.nativeInput?.maxObservedDirectionChangeRadians>.05);
 if(!moved)failures.push('No observed native camera movement');
 return{passed:failures.length===0,failures,p95LimitMs:50,maximumIntervalsOver250ms:0,minimumEligibleSeconds:90,
  activeSeconds:value?.activeSeconds,wallDurationMs:entry.canalMotion?.wallDurationMs,p95Ms:value?.frameMs?.p95,maxFrameMs:value?.frameMs?.max,stallsOver250ms:value?.stallsOver250ms,
  scope:'Full scene canal camera workload; original sustained locomotion tests and physical devices remain separate.'};
}
async function canalSeasonCheck(entry){
 const check=report.canalFloraCoverage.seasonalCheck={site:entry.id,status:'attempting',passed:false};
 report.canalFloraCoverage.seasonalChecks.push(check);
 check.summerBefore=(await ecology()).canal;assert.equal(check.summerBefore.month,7,'Season check must start in July');
 assert.equal(check.summerBefore.season.leaves,1,'July foliage envelope is incomplete');
 for(const species of Object.keys(report.canalFloraCoverage.maximumObserved))assert.equal(check.summerBefore.season.flowers[species],1,'July bloom envelope missing for '+species);
 let failure;
 try{
  await settings();await page.locator('#season-month').selectOption('1',{timeout:remaining()});await closeSettings();await painted();
  check.winter=(await ecology()).canal;assert.equal(check.winter.month,1,'Native seasonal UI did not reach January');
  await screenshot(entry,'january-season');
  for(const species of Object.keys(report.canalFloraCoverage.maximumObserved))assert.equal(check.winter.season.flowers[species],0,'Canal flowers remain active in January: '+species);
  assert.equal(check.winter.season.leaves,0,'Canal foliage envelope remains active in January');
  assert.equal(check.winter.draws,0,'January aquatic plant draws did not stop');
  assert(Object.values(check.winter.visible).every(count=>count===0),'January canal plants remain in the active visible pools');
 }catch(error){failure=error;check.failure=String(error);}
 try{
  await settings();await page.locator('#season-month').selectOption('7',{timeout:remaining()});await closeSettings();await painted();
  check.summerRestored=(await ecology()).canal;assert.equal(check.summerRestored.month,7,'July did not restore through the native seasonal UI');
  assert.deepEqual(check.summerRestored.season,check.summerBefore.season,'Summer seasonal layer did not restore');
  await screenshot(entry,'july-restored');
 }catch(error){check.restoreFailure=String(error);failure??=error;}
 if(failure){check.status='failed';throw failure;}check.status='passed';check.passed=true;
}
async function reducedMotionCheck(entry){
 const result={site:entry.id,requested:true,status:'attempting',passed:false};report.reducedMotion=result;report.reducedMotionAttempts.push(result);await persist();
 const moving=await ecology();assert(moving.animation.active>0,'No active fauna available to inspect reduced motion');result.before=moving;
 let failure;
 try{
  await settings();await page.locator('#motion').check({timeout:remaining()});await closeSettings();
  await expect.poll(async()=>(await ecology()).animation.reducedMotion,{timeout:remaining()}).toBe(true);await painted();
  result.frozenBefore=await ecology();result.framesBefore=await frames();await fixedWait(limits.reducedMotionMs);await painted();
  result.frozenAfter=await ecology();result.framesAfter=await frames();
  await screenshot(entry,'reduced-motion');
  assert(result.framesAfter>result.framesBefore,'Reduced-motion observation had no new rendered frames');
  assert.equal(result.frozenAfter.animation.time,result.frozenBefore.animation.time,'Ecology animation time advanced under reduced motion');
  if(result.frozenBefore.animation.poseHash!==undefined)assert.equal(result.frozenAfter.animation.poseHash,result.frozenBefore.animation.poseHash,'Ecology poses changed under reduced motion at a stationary view');
 }catch(error){failure=error;result.failure=String(error);}
 try{
  await settings();await page.locator('#motion').uncheck({timeout:remaining()});await closeSettings();
  await expect.poll(async()=>(await ecology()).animation.time,{timeout:remaining(10000)}).toBeGreaterThan(result.frozenAfter?.animation.time??moving.animation.time);
  result.resumed=await ecology();assert.equal(result.resumed.animation.reducedMotion,false,'Ecology remained in reduced motion after the normal UI was restored');
 }catch(error){result.restoreFailure=String(error);failure??=error;}
 if(failure){result.status='failed';throw failure;}result.passed=true;result.status='passed';
}
function workloadDelta(still,sweep){
 const result={comparison:'Same candidate: camera sweep minus stationary view. Not asset-added cost or release approval.'};
 for(const key of ['drawCalls','triangles'])result[key]={p95:sweep[key].p95-still[key].p95,max:sweep[key].max-still[key].max};
 return result;
}
try{
 report.sourceIdentity=await verifyIdentity();
 const playwright=require('@playwright/test');expect=playwright.expect.configure({timeout:limits.actionMs});
 server=createCoopStaticServer(build);await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('profile','1');url.searchParams.set('gds-capture','1');report.url=url.href;
 const executable=process.env.ENV_GALLERY_EXECUTABLE;
 if(executable){
  assert(isAbsolute(executable),'Explicit executable must be an absolute path');assert(!galleryNeedsMetal,'Software executable cannot satisfy the native Metal lane');await access(executable);
  report.browserMode='explicit executable; headless software capture';browser=await playwright.chromium.launch({executablePath:executable,headless:true,timeout:remaining(),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 }else{report.browserMode=galleryNeedsMetal?'native Chrome Metal':'software gallery launcher';browser=await launchGalleryBrowser(playwright.chromium,process.env.ENV_GALLERY_BROWSER==='chromium'?undefined:'chrome');}
 report.browserVersion=browser.version();watchdog=setTimeout(()=>{recordError('Fixed ecology review budget exhausted: '+limits.totalMs+' ms');void browser?.close().catch(error=>report.cleanupErrors.push(String(error)));},remaining(limits.totalMs));
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'no-preference'});
 page.setDefaultTimeout(limits.actionMs);page.setDefaultNavigationTimeout(limits.actionMs);
 page.on('pageerror',error=>recordError(error.message));page.on('console',message=>{if(message.type()==='error')recordError(message.text());});
 page.on('response',response=>{if(response.status()>=400)recordError('HTTP '+response.status()+' '+response.url());});
 page.on('requestfailed',request=>report.failedRequests.push({phase:currentPhase,elapsedMs:elapsed(),url:request.url(),error:request.failure()?.errorText||'network failure'}));
 currentPhase='startup';await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:remaining()});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready',{timeout:remaining()});report.renderer=await galleryRenderer(page);
 const flyover=page.locator('#startup-motion');if(await flyover.getAttribute('aria-pressed')!=='true')await flyover.click({timeout:remaining()});
 await page.locator('.cinema-ride-picker > summary').click({timeout:remaining()});await page.locator('.ride-options label').filter({hasText:'One wheel'}).click({timeout:remaining()});
 await page.getByRole('button',{name:'Use this ride',exact:true}).click({timeout:remaining()});await page.locator('#start').click({timeout:remaining()});
 await expect(page.locator('body')).not.toHaveClass(/at-start/,{timeout:remaining()});await configure();report.initialEcology=await ecology();
 for(const entry of report.visits){
  if(!entry.selected)continue;currentPhase=entry.id;entry.status='attempting';entry.startedAtMs=elapsed();await persist();
  try{
   entry.arrivalFrame=await travel(entry);entry.cameraBefore=await camera();entry.ecologyBefore=await ecology();
   if(entry.expectedPosition){entry.arrivalDistanceM=Math.hypot(entry.cameraBefore.position[0]-entry.expectedPosition[0],entry.cameraBefore.position[2]-entry.expectedPosition[1]);assert(entry.arrivalDistanceM<5,'Guide arrival did not reach the verified ecology view');}
   await screenshot(entry,'arrival');
   if(canalProfile){
    assert.equal(entry.ecologyBefore.canal.month,7,'Canal camera gate must observe the summer planting layer');
    await captureProfile(entry,'canalSweep',()=>canalCameraSweep(entry));entry.ecologyAfter=await ecology();entry.canalGate=canalWindowGate(entry);
    await screenshot(entry,'after-90s-sweep');
    if(!report.canalFloraCoverage.seasonalCheck.passed)await canalSeasonCheck(entry);
    assert(entry.canalGate.passed,entry.canalGate.failures.join('; '));
   }else{
    await captureProfile(entry,'still',()=>fixedWait(limits.stillMs));
    await captureProfile(entry,'sweep',()=>sweep(entry));entry.workloadDelta=workloadDelta(entry.still,entry.sweep);
    await screenshot(entry,'after-sweep');entry.ecologyAfter=await ecology();
    if(entry.shore&&!report.reducedMotion.passed&&entry.ecologyAfter.animation.active>0)await reducedMotionCheck(entry);
   }
   entry.passed=true;entry.status='captured';
  }catch(error){entry.status='failed';entry.failure=error?.stack||String(error);if(canalProfile)entry.canalGate??=canalWindowGate(entry);if(page&&!page.isClosed()&&performance.now()<deadline)await page.keyboard.press('Escape').catch(()=>{});}
  entry.completedAtMs=elapsed();await persist();
 }
}catch(error){recordError(error?.stack||String(error));}
finally{
 clearTimeout(watchdog);currentPhase='cleanup';
 // Preserve every collected error, then stop observing intentional teardown.
 if(page)for(const event of ['pageerror','console','response','requestfailed'])page.removeAllListeners(event);
 if(browser)await browser.close().catch(error=>report.cleanupErrors.push(String(error)));if(server)await new Promise(done=>server.close(done));
 for(const entry of report.visits)if(entry.status==='attempting'||entry.status==='scheduled'){entry.status='not-attempted';entry.failure='Run ended before this capture completed';}
 if(reducedMotionRequested&&!report.reducedMotion.passed){report.reducedMotion.status='incomplete';report.reducedMotion.reason??='No complete stationary active-fauna freeze/resume observation';}
 report.coverageGaps=report.visits.filter(entry=>!entry.passed).map(entry=>({id:entry.id,status:entry.status,reason:entry.failure||'Not selected'}));
 report.coverageComplete=report.visits.every(entry=>entry.passed);
 report.faunaPoolCoverage.unobserved=Object.entries(report.faunaPoolCoverage.maximumObserved).filter(([,count])=>count===0).map(([species])=>species);
 report.faunaPoolCoverage.complete=report.faunaPoolCoverage.unobserved.length===0;
 report.canalFloraCoverage.unobserved=Object.entries(report.canalFloraCoverage.maximumObserved).filter(([,count])=>count===0).map(([species])=>species);
 report.canalFloraCoverage.complete=report.canalFloraCoverage.unobserved.length===0;
 const additionalCheck=canalProfile?report.canalFloraCoverage.seasonalCheck.passed:(!reducedMotionRequested||report.reducedMotion.passed);
 report.capturePassed=report.visits.filter(entry=>entry.selected).every(entry=>entry.passed)&&additionalCheck&&!report.errors.length&&!report.failedRequests.length&&!report.cleanupErrors.length;
 const speciesCovered=canalProfile?report.canalFloraCoverage.complete:report.faunaPoolCoverage.complete;
 report.passed=report.capturePassed&&report.coverageComplete&&speciesCovered;
 report.canalGate.passed=canalProfile&&report.passed&&report.visits.every(entry=>entry.canalGate?.passed);
 report.canalGate.nativePassed=report.canalGate.passed&&galleryNeedsMetal&&/Metal/i.test(report.renderer||'')&&!/SwiftShader|llvmpipe|software rasterizer/i.test(report.renderer||'');
 report.status=report.passed?'complete':report.visits.some(entry=>entry.captures.length)?'partial':'failed';
 report.finishedAt=new Date().toISOString();report.elapsedMs=elapsed();await persist();
}
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cards=report.visits.map(entry=>'<article><h2>'+escape(entry.guide)+'</h2><p>'+escape(entry.status)+'</p>'+entry.captures.map(capture=>'<figure><a href="'+escape(capture.file)+'"><img src="'+escape(capture.file)+'" alt="Actual ecology preview at '+escape(entry.guide)+'"></a><figcaption>'+escape(capture.file)+'</figcaption></figure>').join('')+(entry.failure?'<pre>'+escape(entry.failure)+'</pre>':'')+'<details><summary>Measured camera workload</summary><pre>'+escape(JSON.stringify({still:entry.still,sweep:entry.sweep,delta:entry.workloadDelta,canalSweep:entry.canalSweep,canalGate:entry.canalGate},null,2))+'</pre></details></article>').join('');
await writeFile(resolve(output,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jefferson ecology actual-game review</title><style>body{background:#101d1b;color:#e9f1e8;font:16px/1.5 system-ui;margin:0;padding:24px}header{max-width:900px}h1{font-size:30px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:24px}article{background:#192b26;border:1px solid #496457;padding:18px;border-radius:10px}img{width:100%;height:auto;display:block}figure{margin:14px 0}figcaption{font-size:12px;overflow-wrap:anywhere}a{color:#9de1c3}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}h2{font-size:20px}</style><header><h1>Jefferson native ecology — actual game review</h1><p>'+escape(device)+' · '+escape(quality)+' · '+escape(report.status)+'. '+report.visits.filter(entry=>entry.passed).length+' of '+report.visits.length+' visits completed.</p><p>Guide travel and native camera input. Supplemental draw-call and triangle observations are separate from the unchanged 90-second performance tests. Visual acceptance and release approval remain pending.</p><p><a href="report.json">Complete evidence report</a></p></header><main>'+cards+'</main></html>');
console.log(JSON.stringify({output,mode:report.mode,passed:report.passed,capturePassed:report.capturePassed,coverageComplete:report.coverageComplete,status:report.status,renderer:report.renderer,reducedMotion:report.reducedMotion.status,faunaPoolCoverage:report.faunaPoolCoverage,canalFloraCoverage:report.canalFloraCoverage,canalGate:report.canalGate,coverageGaps:report.coverageGaps,errors:report.errors.slice(0,4)}));
if(!report.capturePassed||(!report.partialSelection&&!(canalProfile?report.canalFloraCoverage.complete:report.faunaPoolCoverage.complete)))process.exitCode=1;
