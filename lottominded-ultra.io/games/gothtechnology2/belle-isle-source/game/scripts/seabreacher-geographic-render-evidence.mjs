/** Native actual-survey rendering evidence, not vehicle/collision/performance acceptance. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {readSurveyArtifact} from './seabreacher-survey-evidence.mjs';
const game=resolve(import.meta.dirname,'..'),device=process.env.Z_DEVICE==='phone'?'phone':'desktop',out=resolve(game,'output/seabreacher-geographic-evidence',device);
const sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(out,{recursive:true});
const report={passed:false,commit:process.env.Z_SHA,surveyCommit:process.env.Z_SURVEY_SHA,surveyRun:process.env.Z_SURVEY_RUN,device,errors:[],requests:[],captures:[],checks:[],limitations:'Read-only historical survey terrain on native Chrome. No submarine movement, world traffic collision, sustained performance acceptance or physical iPad certification.'};
let server,browser,page;
try{
 assert.match(process.env.Z_SHA??'',/^[0-9a-f]{40}$/);assert.match(process.env.Z_SURVEY_SHA??'',/^[0-9a-f]{40}$/);assert.match(process.env.Z_SURVEY_RUN??'',/^\d+$/);assert.ok(process.env.Z_SURVEY_DIR,'Extract the identified NOAA run artifact first');
 assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim(),process.env.Z_SHA);
 const folder=resolve(process.env.Z_SURVEY_DIR),mapPath=resolve(game,'dist/belle/map.json');
 const receipt=JSON.parse(await readFile(resolve(game,'dist/seabreacher-build.json'),'utf8'));
 assert.equal(receipt.commit,process.env.Z_SHA);assert.equal(receipt.indexSha256,sha(await readFile(resolve(game,'dist/index.html'))));
 assert.equal(sha(await readFile(mapPath)),sha(await readFile(resolve(game,'public/belle/map.json'))));
 report.survey=await readSurveyArtifact(folder,mapPath,process.env.Z_SURVEY_SHA);
 const require=createRequire(resolve(game,'../../package.json')),{chromium,expect:baseExpect}=require('@playwright/test'),expect=baseExpect.configure({timeout:120000});
 server=createCoopStaticServer(resolve(game,'dist'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal']});
 const context=await browser.newContext({viewport:device==='phone'?{width:390,height:844}:{width:1280,height:800},hasTouch:device==='phone',deviceScaleFactor:1,reducedMotion:'no-preference'});
 page=await context.newPage();page.setDefaultTimeout(120000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});page.on('requestfailed',r=>report.requests.push(r.failure()?.errorText+' '+r.url()));
 const tap=s=>page.locator(s).click();
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('seabreacher-review','1');url.searchParams.set('z-geo-evidence','1');url.searchParams.set('z-cinematic-evidence','1');url.searchParams.set('profile','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 await tap('.cinema-ride-picker > summary');await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await tap('#start');
 report.gpu=await page.evaluate(()=>{const gl=document.querySelector('#game').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'';});
 assert.match(report.gpu,/metal/i);assert.doesNotMatch(report.gpu,/swiftshader|software/i);
 await tap('#tools-toggle');await tap('#settings-open');await expect(page.locator('#settings')).toBeVisible();await page.locator('#quality').selectOption('high');await page.locator('#fps').selectOption(device==='phone'?'30':'60');await tap('[data-close="settings"]');
 if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');await tap('#seabreacher-geographic-enter');
 const geo=page.locator('#seabreacher-geographic-review');await expect(geo).toBeVisible();await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 async function clearChrome(id){const c=await page.evaluate(id=>{const el=document.getElementById(id),backdrop=getComputedStyle(el,'::backdrop');return {filter:backdrop.backdropFilter,background:backdrop.backgroundColor,surfaceHud:['.ride-header','#navigation','#ridehud','#touch-zone'].map(s=>getComputedStyle(document.querySelector(s)).visibility)};},id);assert.equal(c.filter,'none');assert.equal(c.background,'rgba(0, 0, 0, 0)');assert.ok(c.surfaceHud.every(v=>v==='hidden'));return c;}
 report.geographicChrome=await clearChrome('seabreacher-geographic-review');
 await page.locator('#z-geo-pack').setInputFiles(resolve(folder,'depth-pack.json'));await page.locator('#z-geo-receipt').setInputFiles(resolve(folder,'report.json'));await tap('#z-geo-load');
 await expect(page.locator('#z-geo-files')).not.toHaveAttribute('open','');
 await expect(geo).toHaveAttribute('data-pack-sha256',report.survey.packSha256);await expect(geo).toHaveAttribute('data-map-sha256',report.survey.mapSha256);
 for(const [name,value] of [['covered',report.survey.surveyed],['excluded',report.survey.excluded],['candidates',report.survey.wetCandidates],['triangles',report.survey.triangles]])await expect(geo).toHaveAttribute('data-'+name,String(value));
 await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 const sequence=async()=>Number(await geo.getAttribute('data-render-sequence'));
 async function opticsReceipt(dialog,mode){
  await expect.poll(async()=>{const error=await dialog.getAttribute('data-cinematic-error');if(error)throw Error('Optics failure: '+error);return await dialog.getAttribute('data-cinematic-mode');}).toBe(mode);
  const r=JSON.parse(await dialog.getAttribute('data-cinematic-receipt'));assert.equal(r.mode,mode);assert.ok(r.drawCalls>0&&r.triangles>0&&r.particles>0,'Cinematic geometry/particles not submitted');assert.ok(r.anisotropy>=1&&r.anisotropy<=16);assert.equal(r.shadowSize,r.requestedShadowSize);assert.ok(r.shadowSize>0&&r.shadowSize<=2048);assert.equal(r.waterIOR,1.333);assert.equal(r.screenSpaceTransmission,true);assert.ok(r.transmittance.every(Number.isFinite));
  if(mode==='cinematic-4k')assert.deepEqual([r.width,r.height],r.displayHeight>r.displayWidth?[2160,3840]:[3840,2160]);else assert.deepEqual([r.width,r.height],[r.displayWidth,r.displayHeight]);
  return r;
 }
 async function capture(name,view){
  await expect(geo).toHaveAttribute('data-review-view',view);
  const last=await sequence();await expect.poll(sequence).toBeGreaterThan(last);
  await page.evaluate(()=>new Promise((yes,no)=>{const gl=document.querySelector('#game').getContext('webgl2');if(!gl||gl.isContextLost())return no(Error('WebGL lost'));const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!fence)return no(Error('GPU fence unavailable'));gl.flush();const start=performance.now();function poll(){const state=gl.clientWaitSync(fence,0,0);if(state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED){gl.deleteSync(fence);yes();}else if(state===gl.WAIT_FAILED||performance.now()-start>60000){gl.deleteSync(fence);no(Error('GPU frame not completed'));}else requestAnimationFrame(poll);}poll();}));
  const camera=JSON.parse(await geo.getAttribute('data-camera-receipt'));assert.ok(camera.drawCalls>0&&camera.triangles>0,'No terrain submissions');assert.ok(camera.position.every(Number.isFinite)&&camera.target.every(Number.isFinite));
  if(view==='underwater'){assert.ok(camera.position[1]<0&&camera.inspection?.reviewOnly===true&&camera.position[1]>-camera.inspection.minimumDepth,'Camera not within inspected column');}
  const file=resolve(out,name+'.png');await page.screenshot({path:file,timeout:120000});report.captures.push({name,view,camera,renderSequence:await sequence(),sha256:sha(await readFile(file))});
 }
 await capture('01-geographic-overview','overview');await tap('#z-geo-right');await tap('#z-geo-near');await capture('02-shoreline-oblique','overview');
 await expect(geo).toHaveAttribute('data-inspection-available','true');await tap('#z-geo-inspection');await capture('03-underwater-survey-floor','underwater');
 await expect(page.locator('#z-geo-cinematic')).toBeEnabled();await tap('#z-geo-cinematic');report.geographicCinematic=await opticsReceipt(geo,'cinematic-native');await capture('06-cinematic-geographic-native','underwater');
 await tap('#z-geo-4k');report.geographic4K=await opticsReceipt(geo,'cinematic-4k');await capture('07-cinematic-geographic-4k','underwater');
 await tap('#z-geo-4k');await expect(geo).toHaveAttribute('data-cinematic-mode','baseline');await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 await tap('#z-geo-inspection');await capture('04-overview-restored','overview');await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 await tap('#z-geo-exit');await expect(geo).toHaveCount(0);const initial=Number(await page.locator('#profile').getAttribute('data-active-frames'));await expect.poll(async()=>Number(await page.locator('#profile').getAttribute('data-active-frames'))).toBeGreaterThan(initial);await expect(page.locator('.ride-header')).toBeVisible();
 // Additional normal-input training view check; does not replace original native review.
 if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');await tap('#seabreacher-review-enter');
 const lab=page.locator('#seabreacher-review');await expect(lab).toBeVisible();report.trainingChrome=await clearChrome('seabreacher-review');
 const depth=async()=>Number(await lab.getAttribute('data-depth'));await expect(lab).toHaveAttribute('data-view','chase');
 if(device==='phone'){const key=lab.locator('[data-hold="KeyQ"]');await key.scrollIntoViewIfNeeded();const r=await key.boundingBox();assert.ok(r&&r.width>=44&&r.height>=44&&r.x>=0&&r.y>=0&&r.x+r.width<=390&&r.y+r.height<=844);const c=await context.newCDPSession(page);const {createNativeTouchSequence}=await import('./native-touch-sequence.mjs');const touch=createNativeTouchSequence((m,p)=>c.send(m,p));await touch.dispatch('touchStart',[{id:1,x:r.x+r.width/2,y:r.y+r.height/2,radiusX:2,radiusY:2,force:1}]);try{await expect.poll(depth).toBeGreaterThan(2.5);}finally{await touch.dispatch('touchEnd',[]);}}else{await page.keyboard.down('q');try{await expect.poll(depth).toBeGreaterThan(2.5);}finally{await page.keyboard.up('q');}}
 await expect(lab).toHaveAttribute('data-mode','hover');await tap('#z-compact');await expect(page.locator('#z-control-buttons')).toBeHidden();await expect(page.locator('#z-emergency')).toBeVisible();await expect(page.locator('#z-exit')).toBeVisible();await expect(page.locator('#z-compact')).toHaveAttribute('aria-expanded','false');
 const before=Number(await lab.getAttribute('data-frames'));await expect.poll(async()=>Number(await lab.getAttribute('data-frames'))).toBeGreaterThan(before);const preview=resolve(out,'05-training-submerged-clear.png');await page.screenshot({path:preview,timeout:120000});report.trainingCapture={name:'05-training-submerged-clear',sha256:sha(await readFile(preview)),depth:await depth(),mode:await lab.getAttribute('data-mode')};
 await tap('#z-compact');await expect(page.locator('#z-control-buttons')).toBeVisible();
 await tap('#z-observe');await tap('#z-cinematic');report.trainingCinematic=await opticsReceipt(lab,'cinematic-native');await expect.poll(async()=>JSON.parse(await lab.getAttribute('data-cinematic-receipt')).activeLampGlows).toBe(2);
 await tap('#z-compact');await expect(page.locator('#z-control-buttons')).toBeHidden();const chase=resolve(out,'08-cinematic-submerged-chase.png');await page.screenshot({path:chase,timeout:120000});report.cinematicChase={sha256:sha(await readFile(chase)),receipt:await opticsReceipt(lab,'cinematic-native')};
 await tap('#z-compact');await tap('#z-view');await expect(lab).toHaveAttribute('data-view','cockpit');await expect.poll(async()=>JSON.parse(await lab.getAttribute('data-cinematic-receipt')).cockpitGlassVisible).toBe(true);await tap('#z-compact');
 const cockpit=resolve(out,'09-cinematic-cockpit-refraction.png');await page.screenshot({path:cockpit,timeout:120000});report.cinematicCockpit={sha256:sha(await readFile(cockpit)),receipt:await opticsReceipt(lab,'cinematic-native')};
 await tap('#z-compact');await tap('#z-cinematic');await expect(lab).toHaveAttribute('data-cinematic-mode','baseline');await tap('#z-emergency');await expect(lab).toHaveAttribute('data-mode','emergency-surface');await expect.poll(depth).toBeLessThan(.009);await tap('#z-exit');await expect(lab).toHaveCount(0);await expect(page.locator('.ride-header')).toBeVisible();report.checks.push('clear review backdrops and surface HUD restoration','compact training view retains emergency and exit','normal touch or key dive and emergency recovery');
 report.checks.push('native cinematic optics and caustic shader submission','actual fixed 4K internal framebuffer dimensions','cockpit transmission and localized lamp glow','return to baseline quality without unlocking pilot');
 report.checks.push('source-matched survey and map','actual normal UI file load','rendered geographic overview','rendered submerged inspection','geographic pilot remains locked','return to normal island scene');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);report.passed=true;
}catch(e){report.errors.push(e.stack||String(e));if(page)try{await page.screenshot({path:resolve(out,'failure.png'),timeout:30000});}catch{}}
finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
