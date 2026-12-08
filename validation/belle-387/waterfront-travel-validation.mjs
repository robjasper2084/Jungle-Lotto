/** Supplemental real-world-view gameplay observations on the exact candidate.
 * No forced camera/pose, no quality reduction, no shortened original ride claim. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createCoopStaticServer} from './coop-static-server.mjs';
const game=resolve(import.meta.dirname,'..');
const device=process.env.VALIDATION_DEVICE==='phone'?'phone':'desktop';
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900};
const out=resolve(game,'output/waterfront-travel-validation',device);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJson=async path=>JSON.parse(await readFile(resolve(game,path),'utf8'));
await mkdir(out,{recursive:true});
const report={passed:false,source:process.env.VALIDATION_SOURCE_SHA,device,viewport,quality:'high',samples:[],errors:[],failedRequests:[],contextEvents:[],releaseAcceptance:false,
 limitations:'Representative mapped waterfront Guide arrivals and genuine held W travel, not exhaustive waterfront or collision/visual-equivalence acceptance; phone viewport with keyboard input is emulated.'};
let server,browser,page;
try{
 const receipt=await readJson('dist/validation-source.json');
 assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim(),report.source);
 assert.equal(receipt.commit,report.source);assert.equal(receipt.tree,execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:game,encoding:'utf8'}).trim());
 assert.equal(receipt.flavor,'classic');assert.equal(receipt.indexSha256,sha(await readFile(resolve(game,'dist/index.html'))));
 const mapBytes=await readFile(resolve(game,'dist/belle/map.json'));
 assert.equal(receipt.mapSha256,sha(mapBytes));report.build=receipt;
 const map=JSON.parse(mapBytes),layout=await readJson('src/belle/waterfrontLayout.json'),coast=await readJson('src/belle/coastGuardLayout.json');
 const points=[...map.landmarks,...map.pois];
 const mapped=id=>{const p=points.find(p=>String(p.id)===id);if(!p||![p.x,p.z].every(Number.isFinite))throw Error('Missing mapped landmark '+id);return {name:p.name,anchor:[p.x,p.z]};};
 const north=layout.piers.find(p=>p.id==='264325541'),south=layout.piers.find(p=>p.id==='1127402263');assert(north&&south);
 const destinations=[
  {name:'U.S. Coast Guard Station Belle Isle',anchor:coast.view,radius:25},
  {name:south.name,anchor:south.points[0],radius:30},
  {name:north.name,anchor:north.points[0],radius:180},
  {...mapped('264321737'),radius:180},
  {...mapped('368854132'),radius:180},
  {...mapped('107208288'),radius:180},
  {...mapped('32613819'),radius:180}];
 const cases=[...destinations.map(site=>({...site,hour:'12'})),...destinations.slice(0,3).map(site=>({...site,hour:'22'}))];
 report.planned=cases;
 const require=createRequire(resolve(game,'../../package.json')),{chromium,expect:baseExpect}=require('@playwright/test'),expect=baseExpect.configure({timeout:120000});
 server=createCoopStaticServer(resolve(game,'dist'));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 if(process.platform!=='darwin')throw Error('Native macOS Metal required');
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'no-preference'});
 page.setDefaultTimeout(120000);await page.bringToFront();
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)report.errors.push('HTTP '+r.status()+' '+r.url());});
 page.on('requestfailed',r=>report.failedRequests.push((r.failure()?.errorText??'failed')+' '+r.url()));
 await page.addInitScript(cap=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap,antiAliasing:'automatic'}));
  window.__waterfrontContextEvents=[];
  for(const name of ['webglcontextlost','webglcontextrestored'])document.addEventListener(name,e=>{if(e.target?.id==='game')window.__waterfrontContextEvents.push({type:e.type,t:performance.now()});},true);
 },device==='phone'?30:60);
 const url=new URL('http://127.0.0.1:'+server.address().port+'/');url.searchParams.set('profile','1');url.searchParams.set('jefferson-gallery','1');
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 const renderer=await page.locator('#game').evaluate(canvas=>{const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())throw Error('WebGL2 unavailable');const debug=gl.getExtension('WEBGL_debug_renderer_info');return String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));});
 report.renderer=renderer;assert.match(renderer,/Metal/i);assert.doesNotMatch(renderer,/SwiftShader|llvmpipe|software/i);
 await page.locator('.cinema-ride-picker > summary').click();await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await expect(page.locator('body')).not.toHaveClass(/at-start/);
 const profile=page.locator('#profile'),frames=async()=>Number(await profile.getAttribute('data-active-frames'));
 async function readState(){
  return page.evaluate(()=>{
   const state=window.__jeffersonGalleryState?.(),profile=document.querySelector('#profile');
   return {state,frames:Number(profile?.dataset.activeFrames??NaN),quality:profile?.dataset.quality,effectiveQuality:profile?.dataset.effectiveQuality,
    hour:Number(document.querySelector('#sky-hour')?.value??NaN),destination:document.querySelector('#destination')?.textContent??null,visible:!document.hidden&&document.hasFocus(),t:performance.now()};
  });
 }
 const valid=s=>s?.visible&&s.state?.active&&!s.state?.paused&&s.state.poseSource==='core.current'&&
  [s.frames,s.t,s.hour,s.state.pose?.x,s.state.pose?.y,s.state.pose?.z,s.state.pose?.speed,...(s.state.camera?.position??[])].every(Number.isFinite)&&
  s.state.camera?.position?.length===3&&s.quality==='high'&&s.effectiveQuality==='high';
 async function menu(){if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();}
 async function configure(hour){
  await menu();await page.locator('#settings-open').click();await expect(page.locator('#settings')).toBeVisible();
  await expect(page.locator('#quality')).toHaveValue('high');await expect(page.locator('#fps')).toHaveValue(device==='phone'?'30':'60');
  const cycle=page.locator('#sky-cycle');if(await cycle.isChecked())await cycle.uncheck();
  await page.locator('#sky-preset').selectOption(hour);
  await expect.poll(async()=>Number(await page.locator('#sky-hour').inputValue())).toBe(Number(hour));
  await page.locator('[data-close="settings"]').click();
 }
 async function travel(site){
  await menu();await page.locator('#map-open').click();await expect(page.locator('#guide')).toBeVisible();
  await page.locator('#guide-search').fill(site.name);
  const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:site.name,exact:true})});
  await expect(card).toHaveCount(1);await expect(card).toBeVisible();
  await card.getByRole('button',{name:/^Travel/}).click();
  await expect(page.locator('#guide')).not.toBeVisible();
  await page.locator('#game').focus();
  const last=await frames();await expect.poll(frames).toBeGreaterThan(last+2);
  const s=await readState();assert(valid(s),'Arrival did not render full-quality active gameplay');assert.equal(s.hour,Number(site.hour));
  assert(s.destination?.includes(site.name),'Unexpected navigation destination');
  const distance=Math.hypot(s.state.pose.x-site.anchor[0],s.state.pose.z-site.anchor[1]);
  assert(distance<=site.radius,'Arrival outside mapped review neighbourhood: '+distance);
  return {...s,distanceFromAnchor:distance};
 }
 async function capture(file){
  const fence=await page.locator('#game').evaluate(canvas=>new Promise((resolve,reject)=>{
   const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())return reject(Error('WebGL lost'));
   const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!sync)return reject(Error('GPU fence unavailable'));
   gl.flush();const start=performance.now();function poll(){if(gl.isContextLost())return reject(Error('Context lost during capture'));
    const result=gl.clientWaitSync(sync,0,0);if(result===gl.ALREADY_SIGNALED||result===gl.CONDITION_SATISFIED){gl.deleteSync(sync);return resolve({complete:true,ms:performance.now()-start});}
    if(result===gl.WAIT_FAILED||performance.now()-start>=60000){gl.deleteSync(sync);return reject(Error('GPU fence failed or timed out'));}
    requestAnimationFrame(poll);
   }poll();
  }));
  const path=resolve(out,file);await page.screenshot({path,timeout:120000});return {file,fence,sha256:sha(await readFile(path)),state:await readState()};
 }
 let currentHour=null;
 for(const [i,site] of cases.entries()){
  const entry={site,index:i,passed:false,observations:[],captures:[]};report.samples.push(entry);
  try{
   if(currentHour!==site.hour){await configure(site.hour);currentHour=site.hour;}
   entry.arrival=await travel(site);entry.captures.push(await capture(String(i).padStart(2,'0')+'-arrival.png'));
   await page.locator('#game').focus();const start=await readState();entry.observations.push(start);
   await page.keyboard.down('w');const began=performance.now();
   try{for(let k=0;k<8;k++){await page.waitForTimeout(1000);entry.observations.push(await readState());}}
   finally{await page.keyboard.up('w');}
   entry.heldWallMs=performance.now()-began;
   const end=await readState();entry.observations.push(end);
   const moved=Math.hypot(end.state.pose.x-start.state.pose.x,end.state.pose.z-start.state.pose.z);
   entry.displacementMetres=moved;
   assert(entry.heldWallMs>=8000&&moved>=3&&end.frames>start.frames+2,'Insufficient actual moving waterfront coverage');
   assert(entry.observations.every(valid),'Foreground, camera, or High quality continuity failed');
   entry.captures.push(await capture(String(i).padStart(2,'0')+'-after-moving.png'));entry.passed=true;
  }catch(error){
   entry.error=String(error?.stack??error);
   try{await page.screenshot({path:resolve(out,String(i).padStart(2,'0')+'-failure.png'),timeout:30000});}catch(e){entry.failureCaptureError=String(e);}
   // Use the actual close buttons only. Do not relocate or retry failed visits.
   for(const id of ['guide','settings','ride-menu']){try{const dialog=page.locator('#'+id);if(await dialog.isVisible()){const close=dialog.locator('[data-close="'+id+'"]');if(await close.count()===1)await close.click({timeout:10000});}}catch(e){entry.cleanupError=String(e);}}
  }
 }
 report.contextEvents=await page.evaluate(()=>window.__waterfrontContextEvents);
 report.passed=report.samples.length===cases.length&&report.samples.every(s=>s.passed)&&report.contextEvents.length===0&&report.errors.length===0&&report.failedRequests.length===0;
}catch(error){report.errors.push(String(error?.stack??error));if(page)try{await page.screenshot({path:resolve(out,'failure.png'),timeout:30000});}catch{}}
finally{
 if(page)try{report.contextEvents=await page.evaluate(()=>window.__waterfrontContextEvents??null);}catch(error){report.errors.push('Context receipt: '+String(error));}
 if(browser)await browser.close().catch(error=>report.errors.push(String(error)));
 if(server)await new Promise(ok=>server.close(ok));
 report.passed=report.passed&&report.errors.length===0&&report.failedRequests.length===0&&Array.isArray(report.contextEvents)&&report.contextEvents.length===0;
 await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,source:report.source,device,visits:report.samples.map(s=>({site:s.site.name,hour:s.site.hour,passed:s.passed,displacementMetres:s.displacementMetres,error:s.error})),errors:report.errors,failedRequests:report.failedRequests}));
 if(!report.passed)process.exitCode=1;
}
