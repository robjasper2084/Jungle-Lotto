/** Supplemental full-game recovery evidence. The original sustained driver,
 * performance limits, collision gates and physical iPad acceptance are untouched. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,relative} from 'node:path';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {assertGeneratedTimingChange} from './staged-landmark-comparison-contract.mjs';
import {assertGraphicsPreparationTrace,assertNativeRecoveryGpu,assertRecoveryCycle,recoveryEvidenceScope,retainRecoveryObservation} from './graphics-recovery-evidence-contract.mjs';

const game=resolve(import.meta.dirname,'..'),repo=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
const device=process.env.BELLE_RECOVERY_DEVICE??'desktop';
assert(['desktop','phone'].includes(device),'BELLE_RECOVERY_DEVICE must be desktop or phone');
const viewport=device==='phone'?{width:390,height:844}:{width:1440,height:900},cap=device==='phone'?30:60;
const output=resolve(game,'output/graphics-recovery',device),started=Date.now(),limitMs=32*60_000;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=args=>execFileSync('git',args,{cwd:game,encoding:'utf8'}).trim();
const errorText=error=>error?.stack??String(error);
const report={version:1,...recoveryEvidenceScope,passed:false,status:'starting',device,viewport,cap,
 host:{platform:process.platform,architecture:process.arch},source:null,build:null,gpu:null,
 limitations:['Phone is a native desktop browser with a phone viewport, not a physical iPad.',
  'Submitted-frame counters describe successful game render submissions, not GPU presentation or FPS.',
  'Preparation traces record CPU owner boundaries only; they do not establish GPU completion, memory use, or successful recovery.',
  'The forced loss is separate from the unresolved cause of spontaneous MacArthur Bridge/Jefferson interruptions.',
  'Before/after screenshots are retained for review; dynamic sky and water are not asserted pixel-identical by this script.'],
 errors:[],console:[],failedRequests:[],navigations:[],consumedCompiled:[],contextEvents:[],cycles:[],screenshots:[],elapsedWallMs:null};
await mkdir(output,{recursive:true});
const save=()=>writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
let browser,page,server,timer,activeCycle,stopped=false;
const pendingResponses=new Set();
const check=()=>{if(stopped||Date.now()-started>=limitMs)throw Error('Graphics recovery evidence exceeded its 32-minute deadline');};
async function compiledFiles(directory,base=directory,files=[]){
 for(const entry of await readdir(directory,{withFileTypes:true})){
  const path=resolve(directory,entry.name);assert(!entry.isSymbolicLink(),'Build symlinks cannot establish provenance');
  if(entry.isDirectory())await compiledFiles(path,base,files);
  else if(/\.(html|js|css)$/.test(entry.name)){const bytes=await readFile(path);files.push({file:relative(base,path).split('\\').join('/'),bytes:bytes.length,sha256:sha256(bytes)});}
 }
 return files.sort((a,b)=>a.file.localeCompare(b.file));
}
function assertSource(){
 assert.equal(git(['rev-parse','HEAD']),report.source.head,'Checkout changed during recovery evidence');
 assert.equal(git(['rev-parse','HEAD^{tree}']),report.source.tree,'Source tree changed during recovery evidence');
 assert.equal(git(['status','--porcelain','--untracked-files=no']),'','Tracked changes invalidate exact-source evidence');
}
async function build(){
 check();const expected=process.env.BELLE_RECOVERY_EXPECTED_HEAD;
 assert(/^[0-9a-f]{40}$/.test(expected??''),'Supply BELLE_RECOVERY_EXPECTED_HEAD as the reviewed full commit SHA');
 report.source={head:git(['rev-parse','HEAD']),tree:git(['rev-parse','HEAD^{tree}']),expectedHead:expected};
 assert.equal(report.source.head,expected);assertSource();
 // pull_request's event GITHUB_SHA may be a merge commit. Immutable media URLs
 // must use the exact source this runner checked out and verified above.
 const buildEnv={...process.env,GITHUB_SHA:report.source.head};
 const timing=resolve(game,'../research/street-detail-stats.json'),before=await readFile(timing);
 report.status='building';await save();
 try{
  execFileSync(process.platform==='win32'?'npm.cmd':'npm',['run','build'],{cwd:game,stdio:'inherit',timeout:20*60_000,env:buildEnv});
 }finally{
  const after=await readFile(timing),verified=assertGeneratedTimingChange(before,after);
  report.generatedTiming={file:relative(repo,timing).split('\\').join('/'),...verified};
  if(!before.equals(after))await writeFile(timing,before);
 }
 assertSource();check();
 const dist=resolve(game,'dist'),compiled=await compiledFiles(dist),index=await readFile(resolve(dist,'index.html'));
 report.build={githubSha:buildEnv.GITHUB_SHA,compiled,indexSha256:sha256(index),assetManifestSha256:sha256(await readFile(resolve(dist,'asset-manifest.json'))),
  flags:Object.fromEntries(Object.entries(buildEnv).filter(([key])=>/^VITE_|^BELLE_PAGES_/.test(key)).sort(([a],[b])=>a.localeCompare(b)))};
 const marker={version:1,repository:'robjasper2084/Jungle-Lotto',commit:report.source.head,
  buildId:'graphics-recovery-'+(process.env.GITHUB_RUN_ID??Date.now()),builtAt:new Date().toISOString(),
  indexSha256:report.build.indexSha256,profileQuery:'manual'};
 await writeFile(resolve(dist,'__belle_test_build.json'),JSON.stringify(marker,null,2)+'\n');
 report.build.marker=marker;await save();return dist;
}
async function snapshot(){check();return page.evaluate(()=>window.__belleGraphicsRecovery());}
async function retainProgress(){
 const observation=await page.evaluate(startedAtMs=>{
  const evidence=window.__graphicsEvidence;
  return{state:window.__belleGraphicsRecovery?.()??null,document:window.__graphicsEvidenceDocument??null,
   canvasSame:evidence?document.querySelector('#game')===evidence.canvas:null,events:evidence?.events??[],
   elapsedMs:startedAtMs===null?null:performance.now()-startedAtMs};
 },activeCycle?.startedAtMs??null);
 retainRecoveryObservation(report,activeCycle,observation);await save();
}
async function stablePausedSnapshot(){
 const deadline=Date.now()+60_000;let previous,count=0,lastFrame=-1;
 while(Date.now()<deadline){
  check();await page.waitForFunction(frame=>window.__belleGraphicsRecovery?.().submittedFrames>frame,lastFrame,{timeout:15_000,polling:100});
  const current=await snapshot();lastFrame=current.submittedFrames;
  const signature=JSON.stringify({identity:current.identity,pose:current.pose,camera:current.camera});
  count=signature===previous?count+1:1;previous=signature;
  if(count>=6&&current.state.phase==='ready'&&current.active&&current.paused)return current;
 }
 throw Error('The paused ride did not settle for six distinct submitted frames');
}
async function screenshot(name){
 const bytes=await page.screenshot({path:resolve(output,name+'.png'),timeout:60_000});
 assert(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'Screenshot is not PNG');
 assert.equal(bytes.readUInt32BE(16),viewport.width);assert.equal(bytes.readUInt32BE(20),viewport.height);
 report.screenshots.push({file:name+'.png',bytes:bytes.length,sha256:sha256(bytes),width:viewport.width,height:viewport.height});
}

try{
 assert(['darwin','win32'].includes(process.platform),'This supplemental acceptance requires native macOS Metal or Windows D3D11; Linux cannot certify it');
 const dist=await build(),require=createRequire(resolve(game,'../../package.json'));
 const {chromium,expect:rawExpect}=require('@playwright/test'),expect=rawExpect.configure({timeout:90_000});
 const backend=process.platform==='darwin'?'metal':'d3d11';
 browser=await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle='+backend]});
 page=await browser.newPage({viewport,deviceScaleFactor:1,isMobile:device==='phone',hasTouch:device==='phone',reducedMotion:'reduce'});
 page.setDefaultTimeout(90_000);
 timer=setTimeout(()=>{stopped=true;void browser.close().catch(()=>{});},Math.max(1,limitMs-(Date.now()-started)));
 const token=randomUUID();
 await page.addInitScript(({cap,token})=>{
  localStorage.setItem('belle-graphics-v1',JSON.stringify({quality:'high',cap,antiAliasing:'automatic'}));
  // A fresh document gets a fresh token even if a reload replays this prelude.
  Object.defineProperty(window,'__graphicsEvidenceDocument',{value:token+':'+performance.timeOrigin+':'+Math.random()});
 },{cap,token});
 const observedTiming=()=>({atHostMs:Date.now()-started,status:report.status,cycle:activeCycle?.index??null,stage:activeCycle?.stage??null});
 page.on('pageerror',error=>{report.errors.push(errorText(error));report.console.push({type:'pageerror',text:errorText(error),...observedTiming()});});
 page.on('console',message=>{
  if(['error','warning'].includes(message.type()))report.console.push({type:message.type(),text:message.text(),...observedTiming()});
  if(message.type()==='error')report.errors.push(message.text());
 });
 page.on('requestfailed',request=>report.failedRequests.push({url:request.url(),error:request.failure()?.errorText??'unknown'}));
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())report.navigations.push({url:frame.url(),at:new Date().toISOString()});});
 server=createCoopStaticServer(dist);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const expectedCompiled=new Map(report.build.compiled.map(file=>[file.file,file]));
 page.on('response',response=>{
  if(response.status()>=400)report.errors.push('HTTP '+response.status()+' '+response.url());
  const url=new URL(response.url());if(url.origin!==origin)return;
  const file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
  if(!expectedCompiled.has(file))return;
  const task=response.body().then(bytes=>{
   const actual={file,bytes:bytes.length,sha256:sha256(bytes)};report.consumedCompiled.push(actual);
   assert.deepEqual(actual,expectedCompiled.get(file),'Browser-consumed code differs from the recorded build');
  }).catch(error=>report.errors.push(errorText(error))).finally(()=>pendingResponses.delete(task));
  pendingResponses.add(task);
 });
 report.status='booting';await save();
 await page.goto(origin+'/?profile=manual&graphicsRecoveryQa=1',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#welcome')?.dataset.state==='ready'||document.querySelector('#welcome')?.dataset.state==='error',undefined,{timeout:180_000});
 await expect(page.locator('#welcome')).toHaveAttribute('data-state','ready');
 await page.waitForFunction(()=>typeof window.__belleGraphicsRecovery==='function');
 const clockRequestAtHostMs=Date.now()-started;
 report.browserClock={...await page.evaluate(()=>({timeOrigin:performance.timeOrigin,now:performance.now()})),
  hostTimeOrigin:started,requestAtHostMs:clockRequestAtHostMs,responseAtHostMs:Date.now()-started,
  note:'Console timestamps are host receipt times, not exact browser emission times. This bounded clock sample supports approximate correlation with browser context-event times.'};
 report.gpu=await page.locator('#game').evaluate(canvas=>{
  const gl=canvas.getContext('webgl2');if(!gl||gl.isContextLost())throw Error('Game WebGL2 unavailable');
  const extension=gl.getExtension('WEBGL_debug_renderer_info');
  return{renderer:String(gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)),vendor:String(gl.getParameter(extension?.UNMASKED_VENDOR_WEBGL??gl.VENDOR)),version:String(gl.getParameter(gl.VERSION))};
 });
 assertNativeRecoveryGpu(process.platform,report.gpu);
 await page.locator('.cinema-ride-picker > summary').click();
 await page.locator('.ride-options label').filter({hasText:'One wheel'}).click();
 await page.getByRole('button',{name:'Use this ride',exact:true}).click();
 await page.locator('#start').click();await expect(page.locator('body')).not.toHaveClass(/at-start/);
 await page.locator('#pause').click();
 await page.waitForFunction(()=>window.__belleGraphicsRecovery().active&&window.__belleGraphicsRecovery().paused);
 await page.evaluate(()=>{
  const canvas=document.querySelector('#game'),gl=canvas.getContext('webgl2'),extension=gl.getExtension('WEBGL_lose_context');
  if(!extension)throw Error('WEBGL_lose_context is unavailable; no recovery proof can be generated');
  const evidence=window.__graphicsEvidence={canvas,extension,events:[]};
  for(const type of ['webglcontextlost','webglcontextrestored'])canvas.addEventListener(type,event=>evidence.events.push({type:event.type,trusted:event.isTrusted,atMs:performance.now(),statusMessage:typeof event.statusMessage==='string'?event.statusMessage.slice(0,500):null}));
 });
 for(let index=0;index<2;index++){
  check();report.status='cycle-'+(index+1);
  const cycle=activeCycle={index:index+1,stage:'waiting-for-baseline',eventStartIndex:report.contextEvents.length};
  report.cycles.push(cycle);await save();
  const before=await stablePausedSnapshot();
  cycle.before=before;cycle.stage='baseline';await retainProgress();
  assert.equal(before.quality,'high');assert.equal(before.effectiveQuality,'high');assert.equal(before.cap,cap);
  await screenshot('cycle-'+(index+1)+'-before');
  const navigationsBefore=report.navigations.length;
  const start=await page.evaluate(()=>{
   const proof=window.__graphicsEvidence;return{document:window.__graphicsEvidenceDocument,eventCount:proof.events.length,atMs:performance.now()};
  });
  Object.assign(cycle,{documentBefore:start.document,navigationsBefore,eventStartIndex:start.eventCount,startedAtMs:start.atMs,stage:'loss-requested'});
  await save();
  await page.evaluate(()=>window.__graphicsEvidence.extension.loseContext());
  await page.waitForFunction(()=>window.__belleGraphicsRecovery().state.phase==='lost',undefined,{timeout:5000});
  cycle.lost=await snapshot();cycle.stage='lost';await retainProgress();
  await page.waitForTimeout(200);cycle.held=await snapshot();cycle.stage='held-lost';await retainProgress();
  await screenshot('cycle-'+(index+1)+'-lost');
  cycle.stage='restore-requested';await save();
  await page.evaluate(()=>window.__graphicsEvidence.extension.restoreContext());
  await page.waitForFunction(recoveries=>{
   const s=window.__belleGraphicsRecovery();return s.state.phase==='ready'&&s.state.recoveries===recoveries+1;
  },before.state.recoveries,{timeout:90_000,polling:100});
  cycle.stage='ready';await retainProgress();
  cycle.after=await stablePausedSnapshot();await retainProgress();await screenshot('cycle-'+(index+1)+'-after');
  cycle.result=assertRecoveryCycle(cycle);cycle.stage='verified';await save();activeCycle=undefined;
 }
 await page.locator('#pause').click();
 const prior=await snapshot();
 await page.waitForFunction(frame=>{const s=window.__belleGraphicsRecovery();return s.active&&!s.paused&&s.submittedFrames>frame+2;},prior.submittedFrames,{timeout:15_000});
 report.finalState=await snapshot();
 assertGraphicsPreparationTrace(report.finalState.preparationTrace);
 assert(report.finalState.preparationTrace.totalEvents>0,'Missing resource-owner preparation receipts');
 await Promise.all([...pendingResponses]);assertSource();
 assert.deepEqual(report.errors,[],'Browser/application errors were retained');assert.deepEqual(report.failedRequests,[],'Failed requests were retained');
 assert(report.consumedCompiled.some(file=>file.file==='index.html'),'Browser index identity was not recorded');
 assert(report.consumedCompiled.some(file=>file.file.endsWith('.js')),'Browser module identity was not recorded');
 assert.equal(report.cycles.length,2);assert.equal(report.cycles.every(cycle=>cycle.result?.passed===true),true);
 report.passed=true;report.status='supplemental-recovery-passed';
}catch(error){
 report.errors.push(errorText(error));report.status='failed';process.exitCode=1;
 if(activeCycle){activeCycle.failureStage=activeCycle.stage;activeCycle.stage='failed';activeCycle.failure=errorText(error);}
 await save();
}
finally{
 clearTimeout(timer);
 if(page)try{await retainProgress();}catch(error){report.errors.push('Final diagnostic capture: '+errorText(error));}
 await browser?.close().catch(error=>{report.errors.push(errorText(error));});
 await Promise.all([...pendingResponses]);
 if(server)await new Promise(resolve=>server.close(resolve));
 if(report.errors.length||report.failedRequests.length){report.passed=false;report.status='failed';process.exitCode=1;}
 report.elapsedWallMs=Date.now()-started;await save();
 console.log(JSON.stringify({passed:report.passed,status:report.status,report:resolve(output,'report.json'),scope:report.description}));
}
