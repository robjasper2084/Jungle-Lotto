/** Actual shipped-game smoke. Trusted UI only; no seeded race state or patched simulation. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {recordRequestFailure} from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/scripts/visual-review-evidence.mjs';
import {recordEvidenceError,observeEvidence,cleanupCinematicCase,finalizeCinematicCase,finalizeCinematicReport,waitForCinematicFlightFrame} from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/scripts/cinematic-review-evidence.mjs';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {verifyBelleRelease,GAME_PATH} from './belle-release-pages.mjs';
import {liveVerified} from '../lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/public/release-health-model.mjs';
const repository=resolve(import.meta.dirname,'..');
const require=createRequire(resolve(repository,'lottominded-ultra.io/games/gothtechnology2/package.json'));
const {chromium,expect}=require('@playwright/test');
const base='https://robjasper2084.github.io/Jungle-Lotto/';
const target=new URL(process.env.BELLE_GAME_URL||GAME_PATH,base);
const local=target.protocol==='http:'&&target.hostname==='127.0.0.1';
assert(local||target.href===new URL(GAME_PATH,base).href,'Only the actual production game or local build is allowed');
const sha=process.env.EXPECTED_MERGE_SHA||process.env.GITHUB_SHA;
assert.match(sha||'',/^[0-9a-f]{40}$/,'Exact tested commit is required');
const checkout=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim();
assert.equal(checkout,sha,'Reported source must be the actual checkout');
const output=resolve(process.env.BELLE_CINEMATIC_OUTPUT||'artifacts/belle-cinematic');await mkdir(output,{recursive:true});
const selected=process.env.BELLE_CINEMATIC_CASE||'all';
const cases=[{name:'desktop',width:1440,height:960},{name:'compact-landscape',width:390,height:340},{name:'small-phone',width:320,height:568}].filter(c=>selected==='all'||c.name===selected);
assert(cases.length>0,'Unknown browser case');
const report={commit:sha,checkout,runId:process.env.GITHUB_RUN_ID??null,runAttempt:process.env.GITHUB_RUN_ATTEMPT??null,errors:[],game:target.href,startedAt:new Date().toISOString(),passed:false,liveVerified:false,scope:local?'Candidate build, not production publication':'Actual public build and browser',hardwarePerformanceCertified:false,manualScreenshotReviewRequired:true,cases:[]};
const speciesCounts=plants=>plants.reduce((counts,plant)=>(counts[plant.species]=(counts[plant.species]||0)+1,counts),{});
function assertEcologySnapshot(value,expected){
 assert.equal(value?.enabled,true,'Native ecology is absent from the actual game');
 for(const kind of ['flora','fauna','canal']){
  const stats=value[kind];assert(stats,'Missing live ecology layer: '+kind);
  assert.equal(stats.total,expected[kind].total,'Live placement count differs from the checked-out plan: '+kind);
  assert.deepEqual(stats.species,expected[kind].species,'Live species counts differ from the checked-out plan: '+kind);
  assert(Number.isInteger(stats.draws)&&stats.draws>=0&&Number.isInteger(stats.maxDraws)&&stats.draws<=stats.maxDraws,'Invalid ecology pool observation: '+kind);
 }
 assert.equal(value.flora.replacements,expected.replacements,'Original-tree replacement identities differ');
 assert.deepEqual(value.islandGroves,expected.islandGroves,'Island-wide native grove plan differs');
 assert.deepEqual(value.fauna.rejected,[],'A planned fauna anchor was rejected');
 assert.deepEqual(value.canal.rejected,[],'A planned canal plant was rejected');
 assert.deepEqual(value.shallows?.rejected,[],'A planned fish-viewing shoal was rejected');
 assert.deepEqual(value.shallows?.sites,expected.shallows,'River shoal locations differ from the plan');
 assert.equal(value.shallows?.windows,expected.shallows.length,'River shoal surfaces are missing');
 assert(Number.isFinite(value.animation?.time),'Missing live fauna animation clock');
 return value;
}
function assertWeatherSnapshot(value){
 assert(value?.settings&&value?.state&&value?.render&&value?.audio,'Missing actual weather controller, rendering or audio observation');
 const {settings,state,render,audio}=value;
 assert(['clear','rain','storm','fog'].includes(settings.mode));assert.equal(state.mode,settings.mode);assert.equal(typeof settings.thunder,'boolean');
 for(const field of ['sequence','simulationTime','visualTime','rain','wetness','fogDensity','lightning','windX','windZ'])assert(Number.isFinite(state[field]),'Invalid live weather '+field);
 assert(Number.isInteger(state.sequence)&&state.sequence>0,'Weather has not received an actual world update');
 assert.equal(render.prepared,true,'Weather programs did not finish preparation');assert.equal(render.disposed,false);assert.equal(render.reflectionTargets,0);
 for(const kind of ['rain','air','lightning']){
  const pool=render[kind];assert(pool&&Number.isInteger(pool.active)&&pool.active>=0&&pool.active<=pool.capacity,'Invalid live '+kind+' pool');
  assert(Number.isInteger(pool.draws)&&pool.draws>=0&&pool.draws<=pool.maxDraws,'Invalid live '+kind+' draw observation');
 }
 assert.equal(render.maxDraws,3);assert(render.draws>=0&&render.draws<=render.maxDraws);
 assert.equal(audio.contextOwned,false,'Weather must share the existing Nature audio context');assert.equal(audio.thunderOptIn,settings.thunder);assert.equal(audio.maxVoices,2);
 assert(Number.isInteger(audio.voices)&&audio.voices>=0&&audio.voices<=audio.maxVoices);
 if(!settings.thunder)assert.equal(audio.voices,0,'Thunder voice scheduled without an explicit opt-in');
 return value;
}
function assertMaritimeSnapshot(value){
 assert(value?.vessels&&value?.water&&value?.boat,'Missing actual vessel, displayed-water or player-boat observation');
 const {models,counts}=value.vessels;assert(Array.isArray(models)&&models.length>0,'No maritime models registered in the live scene');
 for(const key of ['river','player','response','marina'])assert(Number.isInteger(counts[key])&&counts[key]>=0,'Invalid live maritime count: '+key);
 assert(counts.river>0&&counts.player>0,'Ambient and drivable maritime implementations must both be present');
 for(const model of models.filter(model=>model.kind.startsWith('river-'))){assert.equal(model.weatherEnabled,true);assert(model.surface&&Number.isFinite(model.surface.wetness),'Missing installed river-vessel finish');}
 for(const field of ['sequence','time','centreX','centreZ'])assert(Number.isFinite(value.water[field]),'Invalid displayed-water '+field);
 assert(Number.isInteger(value.water.sequence)&&value.water.sequence>0,'Displayed water has not received an actual world update');
 return value;
}
// Guide travel dismounts the hoverbike, so use a separate visible-scene fence.
// The original, stricter cinematic flight-frame check remains unchanged above.
function waitForEcologyFrame(canvas){
 return new Promise((done,fail)=>{
  const gl=canvas.getContext('webgl2');let sync,frame,timer,settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);cancelAnimationFrame(frame);try{if(sync)gl.deleteSync(sync);}catch(cleanupError){error??=cleanupError;}error?fail(error):done(value);};
  const valid=()=>{if(!gl||gl.isContextLost()||!canvas.width||!canvas.height||document.visibilityState!=='visible'||document.body.classList.contains('at-start')||document.querySelector('dialog[open]'))throw Error('Ecology frame requires the visible, unobstructed live game.');};
  const submittedAt=performance.now();let completedAt,paints=0;
  const paint=()=>{try{valid();if(++paints===2)finish(null,{gpuSubmittedAt:submittedAt,gpuCompletedAt:completedAt,paintOpportunities:paints});else frame=requestAnimationFrame(paint);}catch(error){finish(error);}};
  const poll=()=>{try{valid();const state=gl.clientWaitSync(sync,0,0);if(state===gl.WAIT_FAILED)throw Error('Ecology GPU fence failed.');if(state===gl.CONDITION_SATISFIED||state===gl.ALREADY_SIGNALED){completedAt=performance.now();frame=requestAnimationFrame(paint);}else frame=requestAnimationFrame(poll);}catch(error){finish(error);}};
  timer=setTimeout(()=>finish(Error('Ecology GPU frame evidence exceeded 45 seconds.')),45000);
  try{valid();sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!sync)throw Error('Ecology GPU fence unavailable.');gl.flush();poll();}catch(error){finish(error);}
 });
}
let browser;
try{
 if(!local){report.deployment=JSON.parse(await readFile('belle-production-jobs.json','utf8'));assert.equal(report.deployment.passed,true);assert.equal(report.deployment.commit,sha);report.publicBytes=await verifyBelleRelease(base,sha);}
 const sourceRoot=resolve(repository,'lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game/src/belle');
 const [floraBytes,canalBytes]=await Promise.all(['jeffersonEcologyPlacements.json','canalEcologyPlacements.json'].map(name=>readFile(resolve(sourceRoot,name))));
 const floraPlan=JSON.parse(floraBytes),canalPlan=JSON.parse(canalBytes);
 const ecologyExpected={flora:{total:floraPlan.plants.length,species:speciesCounts(floraPlan.plants)},fauna:{total:floraPlan.fauna.length,species:speciesCounts(floraPlan.fauna)},canal:{total:canalPlan.plants.length,species:speciesCounts(canalPlan.plants)},replacements:floraPlan.replacedTrees.length,islandGroves:floraPlan.islandGroves,shallows:floraPlan.shallows};
 assert.equal(Object.keys(ecologyExpected.flora.species).length,6);assert.equal(Object.keys(ecologyExpected.fauna.species).length,4);assert.equal(Object.keys(ecologyExpected.canal.species).length,4);
 const ecologyViews=[['ecology-jefferson-grove','flora'],['ecology-island-flatwoods','flora'],['ecology-jefferson-riverbank-1','fauna'],['ecology-loop-canal','canal']].map(([id,layer])=>{const view=[...floraPlan.views,...canalPlan.views].find(view=>view.id===id);assert(view,'Missing committed ecology Guide view: '+id);return{...view,layer};});
 report.ecologyExpected={...ecologyExpected,sourcePlanHashes:{flora:createHash('sha256').update(floraBytes).digest('hex'),canal:createHash('sha256').update(canalBytes).digest('hex')},scope:'Exact authored placement counts and active render-pool presence; screenshots require visual review. This smoke does not establish native performance.'};
 browser=await chromium.launch({channel:'chrome',headless:process.env.BELLE_BROWSER_HEADED!=='1',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']});
 report.browserVersion=browser.version();
 for(const entry of cases){
  const mobile=entry.width<600,context=await browser.newContext({viewport:{width:entry.width,height:entry.height},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  // The named screenshots below capture each required view. A continuous
  // screencast also copies the software-rendered framebuffer between views.
  const page=await context.newPage();page.setDefaultTimeout(45000);await context.tracing.start({screenshots:false,snapshots:true});
  const evidence={...entry,source:checkout,passed:false,functionalPassed:false,errors:[],failedRequests:[],cleanupFailed:false,screenshots:[],screenshotEvidence:[]};report.cases.push(evidence);
  let phase='gameplay';
  const tap=locator=>mobile?locator.tap():locator.click();
  const shot=async name=>{const file=entry.name+'-'+name+'.png';await page.screenshot({path:resolve(output,file),timeout:90000});evidence.screenshots.push(file);const bytes=await readFile(resolve(output,file));evidence.screenshotEvidence.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),at:new Date().toISOString(),source:checkout,runId:report.runId});};
  const auditLayout=async preset=>{
   const result=await page.evaluate(()=>{
    const visible=selector=>[...document.querySelectorAll(selector)].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';});
    const controls=visible('.hover-touch button,.hover-actions button,.hover-cruise button,#hero-cam-record,#view,#pause,#tools-toggle,#ride-radio>details>summary'+(document.body.dataset.joystickMode==='fixed'?',#hover-move-zone':''));
    const label=el=>el.id||el.getAttribute('aria-label')||el.textContent.trim();
    const obscured=controls.filter(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width<44||r.height<44||r.x<0||r.y<0||r.right>innerWidth||r.bottom>innerHeight||!(hit===el||el.contains(hit));}).map(label);
    const overlaps=[];
    // Instrument children contain the visible readings; their transparent,
    // pointer-inert full-width layout wrapper is not an obscuring panel.
    for(const panel of visible('.hover-instruments > *,#jarvs-avionics,#ride-radio,#navigation,.location-chip'))for(const control of controls){if(panel.contains(control))continue;const a=panel.getBoundingClientRect(),b=control.getBoundingClientRect();if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)overlaps.push([label(panel),label(control)]);}
    for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=controls[i].getBoundingClientRect(),b=controls[j].getBoundingClientRect();if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)overlaps.push([label(controls[i]),label(controls[j])]);}
    return {obscured,overlaps};
   });
   (evidence.layoutAudit??={})[preset]=result;
   assert.deepEqual(result,{obscured:[],overlaps:[]},'Flight status and radio must leave 44px controls clear at '+entry.name+' '+preset);
  };
  page.on('pageerror',error=>observeEvidence(evidence,phase,()=>evidence.errors.push(error.message)));
  page.on('console',message=>observeEvidence(evidence,phase,()=>{if(message.type()==='error'||/context\s*(?:was\s*)?lost/i.test(message.text()))evidence.errors.push(message.text());}));
  page.on('response',response=>observeEvidence(evidence,phase,()=>{if(response.status()>=400)evidence.errors.push('HTTP '+response.status()+' '+response.url());}));
  page.on('requestfailed',request=>observeEvidence(evidence,phase,()=>recordRequestFailure(evidence,request,phase)));
  try{
   await page.goto(target.href+'?profile=1&gds-capture=1&verify='+sha,{waitUntil:'domcontentloaded',timeout:45000});
   await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#welcome')?.dataset.state),null,{timeout:180000});
   await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');assert.match(await page.title(),/Belle Isle/i);
   if(await page.locator('#startup-motion').getAttribute('aria-pressed')!=='true')await tap(page.locator('#startup-motion'));
   await tap(page.locator('.cinema-ride-picker > summary'));
   await tap(page.locator('.ride-options label').filter({has:page.locator('input[value="hoverbike"]')}));
   await expect(page.locator('input[name="startup-vehicle"][value="hoverbike"]')).toBeChecked();
   await tap(page.getByRole('button',{name:'Use this ride',exact:true}));await tap(page.locator('#start'));
   await expect(page.locator('body')).toHaveClass(/on-hoverbike/,{timeout:150000});await expect(page.locator('body')).not.toHaveClass(/at-start/);
   await expect(page.locator('#hover-hud')).toBeVisible();
   // Observe actual renderer submissions, not just the existence of a canvas.
   const postMount=await page.evaluate(()=>window.__belleStartupProfile?.().submittedFrames);
   assert(Number.isSafeInteger(postMount)&&postMount>=0,'Missing actual post-render submission counter');
   const submissions=()=>page.evaluate(()=>window.__belleStartupProfile?.().submittedFrames);
   await expect.poll(submissions,{timeout:90000}).toBeGreaterThan(postMount+2);
   const gpu=await page.locator('#game').evaluate(waitForCinematicFlightFrame);
   evidence.frameAudit={postMount,submissions:await submissions(),gpu};
   assert(evidence.frameAudit.submissions>postMount+2&&gpu.gpuCompletedAt>=gpu.gpuSubmittedAt&&gpu.paintOpportunities===2,'Fresh GPU-completed cinematic frame evidence required');
   evidence.rendering=await page.evaluate(()=>{const c=document.querySelector('#game'),gl=c.getContext('webgl2');return{live:!!gl&&!gl.isContextLost(),width:c.width,height:c.height,profile:window.__belleStartupProfile?.()};});
   assert(evidence.rendering.live&&evidence.rendering.width>0&&evidence.rendering.height>0);await auditLayout('exploration');await shot('exploration');
   const observeWeather=async()=>assertWeatherSnapshot(await page.evaluate(()=>window.__belleWeather?.()??null));
   const observeMaritime=async()=>assertMaritimeSnapshot(await page.evaluate(()=>window.__belleMaritime?.()??null));
   evidence.weather={passed:false,initial:await observeWeather(),modes:[],reducedMotion:{passed:false},scope:'Ordinary public controls and live rendered state. Native animated windows separately verify weather, water contact and sustained performance.'};
   assert.equal(evidence.weather.initial.settings.mode,'clear','A fresh game must start with clear weather');assert.equal(evidence.weather.initial.settings.thunder,false,'Thunder must default off');
   evidence.maritime={passed:false,initial:await observeMaritime(),scope:'Actual installed scene models and displayed-water observer; this smoke does not certify hull contact or native performance.'};
   const readOnlyObservers=await page.evaluate(()=>['__belleWeather','__belleMaritime'].map(name=>{const descriptor=Object.getOwnPropertyDescriptor(window,name);return{name,present:typeof descriptor?.value==='function',writable:descriptor?.writable};}));
   assert(readOnlyObservers.every(observer=>observer.present&&observer.writable===false),'Weather and maritime capture observers must be read-only');evidence.weather.observers=readOnlyObservers;
   await tap(page.locator('#tools-toggle'));await tap(page.locator('#settings-open'));
   await expect(page.locator('#cinematic-settings')).toBeVisible();await expect(page.locator('#compact-cockpit')).toBeChecked();
   await page.locator('#compact-cockpit').uncheck();await expect(page.locator('body')).toHaveAttribute('data-cockpit-density','full');
   await page.locator('#compact-cockpit').check();await expect(page.locator('body')).toHaveAttribute('data-cockpit-density','compact');
   for(const preset of ['racing','cinematic','exploration']){await page.locator('#hud-preset').selectOption(preset);await expect(page.locator('body')).toHaveAttribute('data-hud-preset',preset);}
   await tap(page.locator('#belle-sunset'));await expect(page.locator('#sky-clouds')).toHaveValue('wispy');await expect(page.locator('#sky-speed')).toHaveValue('60');await expect(page.locator('#sky-cycle')).toBeChecked();
   await page.locator('#motion').check();await expect(page.locator('body')).toHaveAttribute('data-presentation-motion','reduced');
   await page.locator('#hud-preset').selectOption('cinematic');
   evidence.settingsAudit=await page.locator('#settings').evaluate(dialog=>{
    const bounds=dialog.getBoundingClientRect(),left=bounds.left+dialog.clientLeft,right=left+dialog.clientWidth;
    const clipped=[...dialog.querySelectorAll('fieldset,button,select,input')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.left<left-1||r.right>right+1);}).map(el=>el.id||el.className||el.tagName);
    return {horizontalOverflow:dialog.scrollWidth>dialog.clientWidth+1,clipped};
   });
   assert.deepEqual(evidence.settingsAudit,{horizontalOverflow:false,clipped:[]},'Settings controls must fit the dialog at '+entry.name);
   await page.locator('#settings .mobile-settings').scrollIntoViewIfNeeded();await shot('mobile-settings');
   await page.locator('#settings [data-close="settings"]').scrollIntoViewIfNeeded();await shot('settings');
   await tap(page.locator('#settings [data-close="settings"]'));
   await expect(page.locator('#pause')).toBeVisible();await expect(page.locator('#tools-toggle')).toBeVisible();await expect(page.locator('#hover-hud')).toBeVisible();
   await expect(page.locator('.location-chip')).toBeHidden();await expect(page.locator('#navigation')).toBeHidden();
   for(const id of ['pause','tools-toggle','view']){
    const hit=await page.locator('#'+id).evaluate(el=>{const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{width:r.width,height:r.height,inside:r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:at===el||el.contains(at)};});
    assert(hit.width>=44&&hit.height>=44&&hit.inside&&hit.hit,'Accessible unobstructed '+id+' at '+entry.name);
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page-width overflow');await auditLayout('cinematic');await shot('cinematic-sunset');
   if(mobile){
    await tap(page.locator('#tools-toggle'));await tap(page.locator('#settings-open'));await page.locator('#joystick-mode').selectOption('fixed');await tap(page.locator('#settings [data-close="settings"]'));
    await auditLayout('cinematic-fixed-joystick');
    const fixedPoints=await page.locator('#hover-move-zone').evaluate(zone=>{const r=zone.getBoundingClientRect();return [[.5,.5],[.25,.5],[.75,.5],[.5,.25],[.5,.75]].map(([u,v])=>{const hit=document.elementFromPoint(r.x+r.width*u,r.y+r.height*v);return hit===zone||zone.contains(hit);});});
    assert(fixedPoints.every(Boolean),'Fixed joystick must receive native input across its movement area');await shot('fixed-joystick');
   }
   // Pause and resume through real UI; no timeline or input-state substitution.
   await tap(page.locator('#pause'));await expect(page.locator('#pause')).toHaveText('Resume');await tap(page.locator('#pause'));await expect(page.locator('#pause')).toHaveText('Pause');
   // Exercise the published ecology through the same Guide and settings as a
   // player. Read-only snapshots observe real pools; they never place a camera,
   // seed animation state, replace a counter or stand in for the native gates.
   evidence.ecology={passed:false,visits:[],reducedMotion:{passed:false}};
   const observeEcology=async()=>assertEcologySnapshot(await page.evaluate(()=>window.__jeffersonEcology?.()??null),ecologyExpected);
   const ecologyFrame=async()=>{const before=await submissions();await expect.poll(submissions,{timeout:90000}).toBeGreaterThan(before+2);const gpu=await page.locator('#game').evaluate(waitForEcologyFrame);return{before,after:await submissions(),gpu};};
   const openMenu=async()=>{if(!await page.locator('#ride-menu').isVisible())await tap(page.locator('#tools-toggle'));};
   const settings=async()=>{await openMenu();await tap(page.locator('#settings-open'));await expect(page.locator('#settings')).toBeVisible();};
   const closeSettings=async()=>{await tap(page.locator('#settings [data-close="settings"]'));await page.bringToFront();await page.locator('#game').focus();};
   phase='ecology:setup';evidence.ecology.initial=await observeEcology();
   await settings();await page.locator('#season-month').selectOption('7');await page.locator('#sky-preset').selectOption('12');await page.locator('#sky-cycle').uncheck();await closeSettings();
   for(const view of ecologyViews){
    phase='ecology:'+view.id;const visit={id:view.id,name:view.name,layer:view.layer,passed:false};evidence.ecology.visits.push(visit);
    await openMenu();await tap(page.locator('#map-open'));
    const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:view.name,exact:true})});
    await expect(card).toHaveCount(1);await tap(card.getByRole('button',{name:'Travel to path',exact:true}));await expect(page.locator('#guide')).not.toBeVisible();
    await page.bringToFront();await page.locator('#game').focus();visit.frame=await ecologyFrame();
    visit.camera=await page.evaluate(()=>window.__gdsCamera?.()??null);
    assert(visit.camera?.position?.every(Number.isFinite),'Missing read-only camera observation at '+view.id);
    visit.arrivalDistanceM=Math.hypot(visit.camera.position[0]-view.x,visit.camera.position[2]-view.z);assert(visit.arrivalDistanceM<5,'Normal Guide travel missed its committed habitat view: '+view.id);
    visit.snapshot=await observeEcology();const stats=visit.snapshot[view.layer];
    assert(stats.draws>0&&(view.layer==='fauna'?stats.active:stats.visibleInstances)>0,'No active ecology render pool at '+view.id);
    assert.equal(visit.snapshot.flora.month,7);assert.equal(visit.snapshot.canal.month,7);
    if(view.layer==='canal'){assert(visit.snapshot.canal.water.activeSegments>0,'The local canal water layer is inactive');assert(Object.values(visit.snapshot.canal.visible).some(count=>count>0),'No aquatic flora instance reached the camera frustum');}
    if(view.layer==='fauna'){
     for(const species of Object.keys(ecologyExpected.fauna.species))assert(visit.snapshot.fauna.visible[species]>0,'No active '+species+' pool at the sheltered shoal');
     assert(visit.snapshot.shallows.activeWindows>0,'The fish viewing surface is inactive');
     const motion=evidence.ecology.reducedMotion;motion.site=view.id;
     await settings();await page.locator('#motion').check();await closeSettings();await ecologyFrame();motion.frozenBefore=await observeEcology();
     assert.equal(motion.frozenBefore.animation.reducedMotion,true);const before=await submissions();await page.waitForTimeout(2000);await ecologyFrame();motion.frozenAfter=await observeEcology();motion.renderedFrames=(await submissions())-before;
     assert(motion.renderedFrames>2,'Reduced-motion proof requires continuing rendered frames');assert.equal(motion.frozenAfter.animation.time,motion.frozenBefore.animation.time,'Fauna clock advanced under reduced motion');assert.equal(motion.frozenAfter.animation.poseHash,motion.frozenBefore.animation.poseHash,'Fauna poses changed under reduced motion');
     // Software frames can exceed the fauna clock's 0.5 s eligible interval.
     // Require the real control and rendering to resume, retaining any actual
     // clock advancement as an observation, not a hardware-speed requirement.
     await settings();await page.locator('#motion').uncheck();await closeSettings();await expect.poll(async()=>(await observeEcology()).animation.reducedMotion,{timeout:45000}).toBe(false);motion.resumeFrame=await ecologyFrame();motion.resumed=await observeEcology();assert.equal(motion.resumed.animation.reducedMotion,false);motion.animationTimeAdvanced=motion.resumed.animation.time>motion.frozenAfter.animation.time;motion.scope='Reduced-motion freeze and native control resume with rendered frames; eligible-cadence animation resume is checked separately on native hardware.';
     await settings();await page.locator('#motion').check();await closeSettings();await ecologyFrame();assert.equal((await observeEcology()).animation.reducedMotion,true);motion.passed=true;
    }
    await shot(view.id);visit.passed=true;
   }
   assert(evidence.ecology.visits.every(visit=>visit.passed)&&evidence.ecology.reducedMotion.passed,'Incomplete live ecology proof');evidence.ecology.passed=true;
   // Keep the existing real-frame and GPU-fence requirements. Mode selection is
   // ordinary player input; observation never advances a weather clock or
   // replaces a renderer counter. Animated timing remains in the native suite.
   for(const mode of ['rain','fog','storm','clear']){
    phase='weather:'+mode;const visit={mode,passed:false};evidence.weather.modes.push(visit);
    await settings();await expect(page.locator('#weather-thunder')).not.toBeChecked();await page.locator('#motion').check();await page.locator('#weather-mode').selectOption(mode);await expect(page.locator('#weather-mode')).toHaveValue(mode);await closeSettings();
    visit.frame=await ecologyFrame();visit.snapshot=await observeWeather();assert.equal(visit.snapshot.settings.mode,mode);assert.equal(visit.snapshot.state.mode,mode);assert.equal(visit.snapshot.settings.thunder,false);
    if(mode==='rain'||mode==='storm')assert(visit.snapshot.state.rain>0,'Selected rain did not reach the real weather state');
    else assert.equal(visit.snapshot.state.rain,0);
    if(mode==='fog')assert(visit.snapshot.state.fogDensity>0,'Selected fog did not reach the real weather state');
    if(mode==='clear')assert.equal(visit.snapshot.state.fogDensity,0);
    if(mode==='storm'){
     const motion=evidence.weather.reducedMotion;motion.before=visit.snapshot;assert.equal(motion.before.state.reducedMotion,true);assert.equal(motion.before.state.lightning,0);assert.equal(motion.before.render.lightning.active,0);
     motion.frame=await ecologyFrame();motion.after=await observeWeather();assert.equal(motion.after.state.reducedMotion,true);assert.equal(motion.after.state.visualTime,motion.before.state.visualTime,'Weather visual clock advanced under reduced motion');assert.equal(motion.after.state.lightning,0,'Reduced motion allowed a lightning flash');assert.equal(motion.after.render.lightning.active,0,'Reduced motion submitted lightning geometry');motion.passed=true;
    }
    visit.passed=true;
   }
   assert(evidence.weather.modes.every(visit=>visit.passed)&&evidence.weather.reducedMotion.passed,'Incomplete live weather-control proof');evidence.weather.passed=true;
   evidence.maritime.final=await observeMaritime();evidence.maritime.passed=true;
   assert.deepEqual(evidence.errors,[],'No unexpected console, asset or context errors');assert.deepEqual(evidence.failedRequests,[],'No aborted or failed requests');evidence.functionalPassed=true;
  }catch(error){evidence.failure=error.stack||String(error);phase='failure-capture';try{await shot('failure');}catch(captureError){recordEvidenceError(evidence,'failure-screenshot',captureError);}throw error;}
  finally{phase='cleanup';await cleanupCinematicCase(evidence,()=>context.tracing.stop({path:resolve(output,entry.name+'-trace.zip')}),()=>context.close());}
  assert.equal(finalizeCinematicCase(evidence),true,'Cinematic case must remain clean through context cleanup');
 }
 if(!local){report.publicBytes=await verifyBelleRelease(base,sha);report.liveVerified=liveVerified({deployment:report.deployment,publicBytes:report.publicBytes,browser:{passed:report.cases.every(c=>c.passed),commit:sha}},sha);assert.equal(report.liveVerified,true);}
 report.passed=report.cases.every(c=>c.passed);
}catch(error){report.failure=error.stack||String(error);process.exitCode=1;}
finally{
 try{if(browser)await browser.close();}catch(error){report.errors.push('cleanup:browser '+(error.stack||String(error)));}
 if(!finalizeCinematicReport(report,cases.length))process.exitCode=1;
 report.finishedAt=new Date().toISOString();await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,liveVerified:report.liveVerified,commit:sha,cases:report.cases.map(c=>({name:c.name,passed:c.passed})),failure:report.failure},null,2));
}
