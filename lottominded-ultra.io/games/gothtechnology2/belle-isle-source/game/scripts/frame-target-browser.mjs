/** Additive native settings/lifecycle integration. Original visual and 90-second
 * performance gates remain separate. Submitted-frame observations are not GPU timings. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {galleryNeedsMetal,galleryRenderer} from './gallery-renderer.mjs';
import {launchFrameTargetNativeBrowser} from './frame-target-native-browser.mjs';
import {FRAME_TARGET_RECEIPT,verifyFrameTargetBuildReceipt} from './frame-target-build.mjs';
import {installFrameTargetObserver,assertGraphicsState,assertFreshInterior,summarizeFrames,assertFocusRoundTrip} from './frame-target-evidence.mjs';

const game=resolve(import.meta.dirname,'..');
const device=process.env.FRAME_TARGET_DEVICE||'desktop',phone=device==='phone';
assert(['desktop','phone'].includes(device),'Unknown FRAME_TARGET_DEVICE');
const viewport=phone?{width:390,height:844}:{width:1440,height:900};
const output=resolve(game,'output/frame-targets',device,new Date().toISOString().replaceAll(/[:.]/g,'-'));
const report={version:1,device:phone?'phone viewport on Mac':'desktop Mac',viewport,deviceScaleFactor:1,
 requestedQuality:'high',scheduledCaps:[90,30,60],integrationPassed:false,nativePerformanceAccepted:false,
  visualEquivalenceAccepted:false,physicalDeviceResult:false,releaseAccepted:false,errors:[],modules:[],failedRequests:[],cases:[],browserObservations:[],
 limitations:['Observed submit timestamps do not measure GPU completion or presented FPS.',
  'A 90 target on a 60 Hz runner does not establish 90 FPS.',
  'The exact first-resume simulation delta is covered by the deterministic branch test, not this native observer.',
  'Phone viewport emulation does not establish physical iPad performance.']};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let nativeBrowser,browser,context,page,server,receipt,origin,stage='preflight',navigation=0;
const pending=new Set(),requestStarts=new WeakMap();
async function bounded(promise,ms,message){
 let timeout;try{return await Promise.race([promise,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error(message)),ms);})]);}
 finally{clearTimeout(timeout);}
}
const camera=()=>page.evaluate(()=>window.__gdsCamera());
const snapshot=()=>page.evaluate(()=>({atMs:performance.now(),hidden:document.hidden,focused:document.hasFocus(),camera:window.__gdsCamera()}));
const graphics=()=>page.evaluate(()=>({ui:{quality:document.querySelector('#quality').value,cap:document.querySelector('#fps').value},
 saved:JSON.parse(localStorage.getItem('belle-graphics-v1')||'null'),runtime:{...document.querySelector('#profile').dataset},
 canvas:{width:document.querySelector('#game').width,height:document.querySelector('#game').height},
 hidden:document.hidden,focused:document.hasFocus()}));
async function applied(cap){
 await page.waitForFunction(value=>{const d=document.querySelector('#profile').dataset;
  return d.quality==='high'&&d.effectiveQuality==='high'&&Number(d.adaptiveScale)===1&&Number(d.frameCap)===value;
 },cap,{timeout:45000});
 const state=await graphics();assertGraphicsState(state,cap);assert.equal(Number(state.runtime.pixelRatio),1);
 return state;
}
async function closeSettings(){
 await page.locator('#settings [data-close="settings"]').click();
 if(await page.locator('#ride-menu').isVisible())await page.locator('#ride-menu [data-close="ride-menu"]').click();
}
async function selectTarget(cap){
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#settings-open').click();
 await page.locator('#quality').selectOption('high');await page.locator('#fps').selectOption(String(cap));
 assertGraphicsState(await graphics(),cap,{runtime:false});await closeSettings();return applied(cap);
}
async function enter(){
 const before=await camera();
 await page.locator('.wintergarden-entry').click();
 await page.waitForFunction(old=>{const c=window.__gdsCamera();return c.scene==='wintergarden'&&c.lastInteriorFrame>old;},before.lastInteriorFrame,{timeout:45000});
 const after=await camera();assertFreshInterior(before,after);assert.deepEqual(after.position,[0,1.63,15]);
 return {before,after};
}
async function exit(){
 const before=await page.locator('#profile').getAttribute('data-active-frames');
 await page.getByRole('dialog',{name:'RenCen Wintergarden'}).getByRole('button',{name:'Return to Riverwalk',exact:true}).click();
 await page.waitForFunction(old=>window.__gdsCamera().scene==='exterior'&&Number(document.querySelector('#profile').dataset.activeFrames)>old,Number(before),{timeout:45000});
 const after=await camera();
 assert(Math.hypot(after.position[0]+3085,after.position[2]-2073)<8,'Wrong Riverwalk exit location');
 await page.locator('.wintergarden-entry:enabled').waitFor({timeout:45000});
 return after;
}
async function collect(cap){
 await page.evaluate(label=>window.__belleFrameTargetEvidence.begin(label),'cap-'+cap);
 try{await page.waitForFunction(()=>window.__belleFrameTargetEvidence.read().windows.at(-1).frames.length>=181,null,{timeout:45000});}
 catch(error){report.errors.push('Frame collection: '+String(error));throw error;}
 finally{await page.evaluate(()=>window.__belleFrameTargetEvidence.end()).catch(error=>report.errors.push('Closing frame observation: '+String(error)));}
 const data=await page.evaluate(()=>window.__belleFrameTargetEvidence.read().windows.at(-1));
 return {raw:data,summary:summarizeFrames(data)};
}
async function foregroundRoundTrip(evidence){
 const fromEvent=await page.evaluate(()=>window.__belleFrameTargetEvidence.read().events.length);
 const other=await context.newPage();
 try{
  await other.goto('about:blank');await other.bringToFront();
  await page.waitForFunction(()=>document.hidden&&!document.hasFocus(),null,{polling:50,timeout:15000});
  evidence.beforeHidden=await snapshot();
  // Wait on the foreground tab's real paints; no synthetic page visibility or clocks.
  await bounded(other.evaluate(()=>new Promise((resolve,reject)=>{
   const start=performance.now(),timeout=setTimeout(()=>reject(Error('Foreground tab did not produce real paints')),3000);
   function tick(){if(performance.now()-start>=500){clearTimeout(timeout);resolve();}else requestAnimationFrame(tick);}requestAnimationFrame(tick);
  })),5000,'Foreground paint observation exceeded its host deadline');
  evidence.afterHidden=await snapshot();
  await page.bringToFront();
  await page.waitForFunction(old=>!document.hidden&&document.hasFocus()&&window.__gdsCamera().lastInteriorFrame>old,evidence.afterHidden.camera.lastInteriorFrame,{timeout:15000});
  evidence.resumed=await snapshot();evidence.events=await page.evaluate(from=>window.__belleFrameTargetEvidence.read().events.slice(from),fromEvent);
  evidence.result=assertFocusRoundTrip(evidence);
 }catch(error){evidence.failure=error.stack||String(error);throw error;}
 finally{
  evidence.events=await page.evaluate(from=>window.__belleFrameTargetEvidence.read().events.slice(from),fromEvent).catch(error=>{evidence.observerFailure=String(error);return evidence.events??[];});
  await other.close();await page.bringToFront();
 }
}
try{
 await mkdir(output,{recursive:true});
 assert.equal(process.platform,'darwin','Frame-target native integration requires macOS Metal');
 assert(galleryNeedsMetal,'ENV_GALLERY_REQUIRE_METAL=1 is required');
 const bytes=await readFile(resolve(game,FRAME_TARGET_RECEIPT));receipt=JSON.parse(bytes);
 await verifyFrameTargetBuildReceipt(game,receipt);
 await writeFile(resolve(output,'build-receipt.json'),bytes);
 report.source={head:receipt.head,tree:receipt.tree,buildWorkflowSha:receipt.buildWorkflowSha,receiptSha256:hash(bytes)};
 const files=new Map(receipt.files.map(row=>[row.file,row]));
 const {chromium}=createRequire(resolve(game,'../../package.json'))('@playwright/test');
 server=createCoopStaticServer(resolve(game,'dist'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 origin='http://127.0.0.1:'+server.address().port;
 nativeBrowser=await launchFrameTargetNativeBrowser(chromium,{viewport,phone,observations:report.browserObservations});
 ({browser,context,page}=nativeBrowser);report.browser=browser.version();report.browserEnvironment=nativeBrowser.environment;
 page.setDefaultTimeout(60000);
 await page.addInitScript(installFrameTargetObserver);
 page.on('pageerror',error=>report.errors.push(error.message));
 page.on('request',request=>requestStarts.set(request,{stage,navigation}));
 page.on('requestfailed',request=>{
  const url=new URL(request.url());if(url.origin!==origin)return;
  const start=requestStarts.get(request),error=request.failure()?.errorText;
  const row={file:url.pathname,error,started:start,observedStage:stage,navigation,
   intentionalReloadAbort:stage==='reload'&&start?.navigation===navigation-1&&error==='net::ERR_ABORTED'};
  report.failedRequests.push(row);
  if(!row.intentionalReloadAbort)report.errors.push('Game request failed: '+JSON.stringify(row));
 });
 page.on('response',response=>{
  const url=new URL(response.url());if(url.origin!==origin)return;
  if(response.status()>=400)report.errors.push('Game asset HTTP '+response.status()+': '+url.pathname+' during '+stage);
  if(!url.pathname.endsWith('.js'))return;
  const task=(async()=>{
   const file=decodeURIComponent(url.pathname).slice(1),row={file,status:response.status()};report.modules.push(row);
   assert.equal(row.status,200,'Game module HTTP failure: '+file);const data=await response.body();
   Object.assign(row,{bytes:data.length,sha256:hash(data)});const expected=files.get(file);
   assert(expected,'Unreceipted browser module: '+file);assert.equal(row.bytes,expected.bytes);assert.equal(row.sha256,expected.sha256,'Browser module differs from build: '+file);
  })().catch(error=>report.errors.push(String(error)));
  pending.add(task);void task.finally(()=>pending.delete(task));
 });
 const url=origin+'/?profile=1&gds-capture=1';
 stage='initial-load';
 const response=await page.goto(url,{waitUntil:'domcontentloaded'});assert(response);
 report.initialHTML={status:response.status(),sha256:hash(await response.body())};assert.equal(report.initialHTML.status,200);
 assert.equal(report.initialHTML.sha256,files.get('index.html').sha256,'Browser HTML differs from the recorded build');
 report.browserEnvironmentAfterNavigation=await nativeBrowser.observeEnvironment('initial-load');
 await page.bringToFront();await page.locator('#welcome[data-state="ready"]').waitFor({timeout:180000});
 report.renderer=await galleryRenderer(page);
 await page.locator('#welcome-settings').click();await page.locator('#quality').selectOption('high');
 report.settingsSelections=[];
 for(const cap of [30,60,90]){
  await page.locator('#fps').selectOption(String(cap));const state=await graphics();assertGraphicsState(state,cap,{runtime:false});report.settingsSelections.push(state);
 }
 await closeSettings();report.preReloadObserver=await page.evaluate(()=>window.__belleFrameTargetEvidence.read());
 assert.deepEqual(report.preReloadObserver.errors,[],'Initial camera observation failed');
 stage='reload';navigation++;
 const reloaded=await page.reload({waitUntil:'domcontentloaded'});assert(reloaded);
 report.reloadedHTML={status:reloaded.status(),sha256:hash(await reloaded.body())};assert.equal(report.reloadedHTML.status,200);
 assert.equal(report.reloadedHTML.sha256,files.get('index.html').sha256,'Reloaded HTML differs from the recorded build');
 report.browserEnvironmentAfterReload=await nativeBrowser.observeEnvironment('reload');
 await page.locator('#welcome[data-state="ready"]').waitFor({timeout:180000});
 stage='restored-settings';
 report.restored=await graphics();assertGraphicsState(report.restored,90,{runtime:false});
 report.rendererAfterReload=await galleryRenderer(page);assert.equal(report.rendererAfterReload,report.renderer);
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();await page.locator('#start').click();
 await page.waitForFunction(()=>!document.body.classList.contains('at-start'),null,{timeout:150000});
 report.initialApplied=await applied(90);
 if(!await page.locator('#ride-menu').isVisible())await page.locator('#tools-toggle').click();
 await page.locator('#map-open').click();
 const card=page.locator('#landmarks .landmark').filter({has:page.getByRole('heading',{name:'RenCen Wintergarden',exact:true})});
 await card.getByRole('button',{name:'Visit Riverwalk entrance'}).click();
 await page.locator('.wintergarden-entry:enabled').waitFor({timeout:60000});
 for(const cap of report.scheduledCaps){
  stage='cap-'+cap;
  const row={cap,completed:false};report.cases.push(row);
  row.settings=cap===90?await applied(cap):await selectTarget(cap);
  row.entry=await enter();row.timing=await collect(cap);
  if(cap===90){row.foreground={events:[]};await foregroundRoundTrip(row.foreground);}
  await page.screenshot({path:resolve(output,'high-cap-'+cap+'.png')});
  row.exit=await exit();row.settingsAfterExit=await applied(cap);row.completed=true;
 }
 await Promise.all([...pending]);assert.deepEqual(report.errors,[]);
 assert.deepEqual(await page.evaluate(()=>window.__belleFrameTargetEvidence.read().errors),[],'Camera observation failed');
 for(const name of ['index','main','wintergarden'])assert(report.modules.some(row=>new RegExp('/'+name+'-[^/]+\\.js$').test('/'+row.file)&&row.sha256),'Missing browser-consumed '+name+' module');
 await verifyFrameTargetBuildReceipt(game,receipt);
 report.integrationPassed=true;
}catch(error){
 report.failure=error.stack||String(error);process.exitCode=1;
 if(page)await page.screenshot({path:resolve(output,'failure.png'),timeout:10000}).catch(()=>{});
}finally{
 if(page)report.observer=await page.evaluate(()=>window.__belleFrameTargetEvidence?.read()??null).catch(error=>({unavailable:String(error)}));
 await Promise.all([...pending]);
 if(report.observer?.errors?.length)report.errors.push(...report.observer.errors.map(error=>'Camera observation: '+JSON.stringify(error)));
 if(report.integrationPassed&&(!report.observer||report.observer.unavailable)){report.errors.push('Final observer evidence unavailable');}
 try{await nativeBrowser?.close();}catch(error){report.errors.push('Native browser cleanup: '+(error.stack||String(error)));}
 try{server?.closeAllConnections();server?.close();}catch(error){report.errors.push('Static server cleanup: '+String(error));}
 if(report.errors.length){report.integrationPassed=false;process.exitCode=1;}
 await mkdir(output,{recursive:true});await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({output,source:report.source,cases:report.cases.map(row=>({cap:row.cap,completed:row.completed})),integrationPassed:report.integrationPassed,nativePerformanceAccepted:false,failure:report.failure,errors:report.errors}));
}
