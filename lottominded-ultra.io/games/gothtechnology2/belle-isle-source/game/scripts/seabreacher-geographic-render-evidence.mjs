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
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('seabreacher-review','1');url.searchParams.set('z-geo-evidence','1');url.searchParams.set('profile','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 await tap('.cinema-ride-picker > summary');await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await tap('#start');
 report.gpu=await page.evaluate(()=>{const gl=document.querySelector('#game').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'';});
 assert.match(report.gpu,/metal/i);assert.doesNotMatch(report.gpu,/swiftshader|software/i);
 await tap('#tools-toggle');await tap('#settings-open');await expect(page.locator('#settings')).toBeVisible();await page.locator('#quality').selectOption('high');await page.locator('#fps').selectOption(device==='phone'?'30':'60');await tap('[data-close="settings"]');
 if(!await page.locator('#ride-menu').isVisible())await tap('#tools-toggle');await tap('#seabreacher-geographic-enter');
 const geo=page.locator('#seabreacher-geographic-review');await expect(geo).toBeVisible();await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 await page.locator('#z-geo-pack').setInputFiles(resolve(folder,'depth-pack.json'));await page.locator('#z-geo-receipt').setInputFiles(resolve(folder,'report.json'));await tap('#z-geo-load');
 await expect(geo).toHaveAttribute('data-pack-sha256',report.survey.packSha256);await expect(geo).toHaveAttribute('data-map-sha256',report.survey.mapSha256);
 for(const [name,value] of [['covered',report.survey.surveyed],['excluded',report.survey.excluded],['candidates',report.survey.wetCandidates],['triangles',report.survey.triangles]])await expect(geo).toHaveAttribute('data-'+name,String(value));
 await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 const sequence=async()=>Number(await geo.getAttribute('data-render-sequence'));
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
 await tap('#z-geo-inspection');await capture('04-overview-restored','overview');await expect(page.locator('#z-geo-pilot')).toBeDisabled();
 await tap('#z-geo-exit');await expect(geo).toHaveCount(0);const initial=Number(await page.locator('#profile').getAttribute('data-active-frames'));await expect.poll(async()=>Number(await page.locator('#profile').getAttribute('data-active-frames'))).toBeGreaterThan(initial);
 report.checks.push('source-matched survey and map','actual normal UI file load','rendered geographic overview','rendered submerged inspection','geographic pilot remains locked','return to normal island scene');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);report.passed=true;
}catch(e){report.errors.push(e.stack||String(e));if(page)try{await page.screenshot({path:resolve(out,'failure.png'),timeout:30000});}catch{}}
finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;}
