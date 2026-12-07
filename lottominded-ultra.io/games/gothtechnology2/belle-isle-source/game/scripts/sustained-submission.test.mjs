import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {EventEmitter} from 'node:events';
import {execFileSync} from 'node:child_process';
import {installRenderSubmissionProbe} from '../src/belle/renderSubmissionDiagnostics.ts';
import {NatureRenderProbe} from '../src/belle/renderDiagnostics.ts';
import {RideProfileStats} from '../src/belle/rideProfileStats.ts';
import {gitBlob,sha256,failExit} from './sustained-trace-contract.mjs';
import {CURRENT_HARNESS_BLOB,SUBMISSION_COLLECTOR_FILES,SUBMISSION_RECEIPT,writeSubmissionInputs,writeSubmissionReceipt,verifySubmissionReceipt} from './sustained-submission-build.mjs';
import {submissionLane,submissionNavigation,submissionVerdict} from './sustained-submission-contract.mjs';
import {wrapSubmissionNavigation,installSustainedSubmission,submissionResponseBody} from './sustained-submission-observer.mjs';

function fixture(){
 let clock=0;const methods=new Map();
 const gl=new Proxy({}, {
  get(target,name){if(Reflect.has(target,name))return Reflect.get(target,name);if(!methods.has(name))methods.set(name,()=>{clock+=1;});return methods.get(name);},
  getOwnPropertyDescriptor(target,name){return Reflect.getOwnPropertyDescriptor(target,name)??{configurable:true,enumerable:false,writable:true,value:this.get(target,name)};},
 });
 const scene={updateMatrixWorld(){clock+=.25;}};
 const renderer={getContext:()=>gl,renderBufferDirect(){gl.useProgram({});gl.drawElements(4,3,5123,0);}};
 const probe=installRenderSubmissionProbe(renderer,scene,()=>clock),nature=new NatureRenderProbe(()=>clock),stats=new RideProfileStats();
 const before=probe.coverage();
 for(let i=0;i<10;i++){
  probe.beginFrame(true);nature.beginFrame(true);nature.pass();scene.updateMatrixWorld();gl.bufferData(34962,new Float32Array(3),35044);
  renderer.renderBufferDirect({},scene,{id:3},{id:4,name:'Actual bridge surface',type:'MeshStandardMaterial'},{id:2,name:'MacArthur structure',parent:{id:1,name:'World'}});
  stats.sample({dt:9.01,times:[1,1,1,4,1],draws:1,triangles:1,textures:1,geometries:1,x:390+i*.5,z:712,speed:2,place:'MacArthur Bridge',eligible:true,hidden:false,nature:nature.finishFrame(),submission:probe.finishFrame()});
 }
 const after=probe.coverage();probe.dispose();
 const lane=submissionLane({BELLE_PROFILE_DEVICE:'desktop',BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'90'});
 const settings={quality:'high',effectiveQuality:'high',pixelRatio:1,adaptiveScale:1,cap:60,vehicle:'onewheel',diagnosticReduction:false,world:{performanceDiagnostic:false}};
 const ready={phase:'ready',generation:0,losses:0,recoveries:0,events:[]};
 const profile={...stats.report(),stopReason:'trusted-W-keyup',viewport:lane.viewport,settingsAtStart:settings,settings,visibilityInterruptions:0,
  graphicsRecovery:{atStart:ready,atFinish:ready},submissionInstrumentation:{atStart:before,atFinish:after}};
 const bodies={'index.html':Buffer.from('<script type="module" src="/assets/main-example.js"></script>'),'assets/main-example.js':Buffer.from('export const fixture=true;')};
 const source={head:'1'.repeat(40),tree:'2'.repeat(40),harness:{gitBlob:CURRENT_HARNESS_BLOB},files:Object.entries(bodies).map(([file,bytes])=>({file,bytes:bytes.length,sha256:sha256(bytes)}))};
 const originalUrl='http://127.0.0.1:8388/?profile=1&locationPerf=1';
 const pageEvidence={originalUrl,url:submissionNavigation(originalUrl,'full'),viewport:lane.viewport,droppedMarkers:0,errors:[],markers:[
  {label:'profile-start-click',atMs:10,trusted:true},{label:'first-w-keydown',atMs:100,trusted:true},{label:'w-keyup',atMs:90100,trusted:true}]};
 const report={sourceHead:source.head,device:'desktop',mode:'full',requestedSeconds:90,renderBackend:'angle-metal',actualGpu:{renderer:'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device)'},
  passed:false,baselinePassed:false,frameQualityAccepted:false,errors:[],failedRequests:[],input:{keydowns:201,keyups:1,heartbeatError:null},profile};
 const receipts=source.files.map(row=>({...row,receivedBy:'browser-response-body'}));
 return {source,lane,report,pageEvidence,profileAtKeyup:structuredClone(profile),receipts,bodies};
}

test('diagnostic navigation changes only the explicit observer opt-in; the original driver stays pinned',async()=>{
 const original=await readFile(new URL('./sustained-ride-profile.mjs',import.meta.url));
 assert.equal(gitBlob(original),CURRENT_HARNESS_BLOB);
 for(const mode of ['full','diagnostic']){
  const input='http://127.0.0.1:8388/?profile=1&'+(mode==='full'?'locationPerf':'perfProbe')+'=1';
  assert.equal(submissionNavigation(input,mode),input+'&renderTrace=1');
 }
 for(const url of ['https://127.0.0.1/?profile=1&locationPerf=1','http://example.com/?profile=1&locationPerf=1','http://127.0.0.1/?profile=manual&locationPerf=1','http://127.0.0.1/?profile=1&locationPerf=1&quality=smooth','http://127.0.0.1/?profile=1&profile=1&locationPerf=1'])assert.throws(()=>submissionNavigation(url,'full'));
 assert.throws(()=>submissionLane({BELLE_PROFILE_DEVICE:'desktop',BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'30'}));
});

test('navigation wrapper preserves native receiver, options, return identity and native exception',()=>{
 const result={},options={waitUntil:'domcontentloaded'},seen=[];
 const page={goto(url,opts){assert.equal(this,page);assert.equal(opts,options);seen.push(url);return result;}};
 const original=page.goto,restore=wrapSubmissionNavigation(page,'full',row=>seen.push(row.originalUrl));
 const url='http://127.0.0.1:8388/?profile=1&locationPerf=1';
 assert.equal(page.goto(url,options),result);assert.deepEqual(seen,[url,url+'&renderTrace=1']);restore();assert.equal(page.goto,original);
 const failure=Error('native navigation');page.goto=()=>{throw failure;};wrapSubmissionNavigation(page,'full',()=>{});
 assert.throws(()=>page.goto(url),error=>error===failure);
});

test('actual submission observer and frame stats retain named native calls without clearing a failed gate',()=>{
 const f=fixture(),before=structuredClone(f.report),verdict=submissionVerdict(f);
 assert.deepEqual(verdict.errors,[]);assert.equal(verdict.collectionComplete,true);assert.equal(verdict.releaseAcceptance,false);
 assert.equal(verdict.originalHarnessPassed,false);assert.equal(verdict.originalIntervalsOver250ms,10);
 assert.equal(verdict.originalP95Ms,9010);assert.equal(verdict.trustedInputDurationMs,90000);
 const work=f.report.profile.renderDiagnostics.topRenderWork[0];
 assert.equal(work.submission.topDirectDraws[0].object,'MacArthur structure');
 assert.equal(work.submission.topDirectDraws[0].material,'Actual bridge surface');
 assert.equal(f.report.profile.slowFrames[1].previousEligibleCallback.submission.operations.draw.calls,1);
 assert.deepEqual(f.report,before,'Raw original measurements are read only');
 assert.equal(failExit(1),1);assert.equal(failExit(23),23);assert.equal(failExit(0),1);
});

test('missing hooks, named calls, source receipts, boundaries or graphics continuity fail collection closed',()=>{
 const mutations=[
  f=>f.report.sourceHead='3'.repeat(40),f=>f.source.harness.gitBlob='changed',f=>f.receipts[1].sha256='0'.repeat(64),
  f=>f.report.profile.submissionInstrumentation.atFinish.status='partial',
  f=>f.report.profile.submissionInstrumentation.atFinish.hooks.find(h=>h.name==='gl.useProgram').status='failed',
  f=>f.report.profile.submissionDiagnostics.profiledCallbacks--,
  f=>f.report.profile.submissionDiagnostics.invalidDiagnosticSamples++,
  f=>f.report.profile.renderDiagnostics.topRenderWork.forEach(row=>row.submission.topDirectDraws=[]),
  f=>f.report.profile.graphicsRecovery.atFinish.losses++,f=>f.report.profile.graphicsRecovery.atFinish.phase='rebuilding',
  f=>f.report.profile.settings.cap=30,f=>f.report.profile.stopReason='manual',
  f=>f.pageEvidence.markers.at(-1).atMs--,f=>f.pageEvidence.markers.at(-1).trusted=false,
  f=>f.pageEvidence.url=f.pageEvidence.url.replace('profile=1','profile=manual'),
  f=>f.profileAtKeyup.activeSeconds++,f=>f.report.errors.push('original app failure'),
 ];
 for(const mutate of mutations){const f=fixture();mutate(f);const v=submissionVerdict(f);assert.equal(v.collectionComplete,false);assert.equal(v.releaseAcceptance,false);assert.ok(v.errors.length);}
});

test('original active time and exclusions are retained independently from native held duration',()=>{
 const f=fixture();f.report.profile.activeSeconds=89.9994;f.report.profile.invalidSamples=1;f.report.profile.excludedSeconds=.0676;
 f.profileAtKeyup=structuredClone(f.report.profile);
 const v=submissionVerdict(f);assert.equal(v.collectionComplete,true);assert.equal(v.originalActiveSeconds,89.9994);assert.equal(v.originalInvalidSamples,1);assert.equal(v.originalExcludedSeconds,.0676);
 assert.equal(v.releaseAcceptance,false);assert.equal(v.originalHarnessPassed,false);
});

test('observer preserves launch/page options and copies the exact original failure after genuine keyup',async()=>{
 const f=fixture(),root=await mkdtemp(resolve(tmpdir(),'belle-submission-')),game=resolve(root,'game'),output=resolve(root,'evidence');
 try{
  for(const file of SUBMISSION_COLLECTOR_FILES){await mkdir(resolve(game,file,'..'),{recursive:true});await copyFile(new URL('../'+file,import.meta.url),resolve(game,file));}
  const originalFile=resolve(game,'output/sustained-profile/full/desktop/report.json');await mkdir(resolve(originalFile,'..'),{recursive:true});
  const raw=JSON.stringify(f.report,null,2)+'\n';await writeFile(originalFile,raw);
  const page=new EventEmitter(),navigationResult={},keyupResult={},closeResult={};let closed=false,exitCode=23;
  page.addInitScript=async fn=>assert.equal(typeof fn,'function');
  page.goto=async function(url,options){assert.equal(this,page);assert.equal(url,f.pageEvidence.url);assert.deepEqual(options,{waitUntil:'domcontentloaded'});return navigationResult;};
  page.keyboard={up:async function(key){assert.equal(this,page.keyboard);assert.equal(key,'w');return keyupResult;}};
  page.evaluate=async()=>({page:f.pageEvidence,raw:JSON.stringify(f.report.profile)});
  const pageOptions={viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'};
  const launchOptions={channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']};
  const browser={newPage:async options=>{assert.equal(options,pageOptions);return page;},close:async()=>{closed=true;return closeResult;}};
  const chromium={launch:async options=>{assert.equal(options,launchOptions);return browser;}};
  const observer=await installSustainedSubmission(chromium,{game,output,source:f.source,lane:f.lane,onFailure:()=>{exitCode=failExit(exitCode);}});
  assert.equal(await chromium.launch(launchOptions),browser);assert.equal(await browser.newPage(pageOptions),page);
  assert.equal(await page.goto(f.pageEvidence.originalUrl,{waitUntil:'domcontentloaded'}),navigationResult);
  for(const [file,bytes]of Object.entries(f.bodies))page.emit('response',{url:()=>file==='index.html'?f.pageEvidence.url:'http://127.0.0.1:8388/'+file,status:()=>200,body:async()=>bytes});
  assert.equal(await page.keyboard.up('w'),keyupResult);
  assert.equal(await browser.close(),closeResult);assert.equal(closed,true);
  assert.equal(observer.evidence.verdict.collectionComplete,true);assert.equal(observer.evidence.verdict.originalHarnessPassed,false);assert.equal(exitCode,23);
  assert.equal(await readFile(resolve(output,'original-report.json'),'utf8'),raw);assert.equal(observer.evidence.originalReportSha256,sha256(Buffer.from(raw)));
  assert.equal(observer.evidence.collectorFiles.length,SUBMISSION_COLLECTOR_FILES.length);assert.equal(observer.evidence.receipts.length,2);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('current-driver receipt binds real checkout, all build bytes and collector code without altering the historical pin',async()=>{
 const root=await mkdtemp(resolve(tmpdir(),'belle-submission-build-')),game=resolve(root,'game'),oldSha=process.env.GITHUB_SHA;
 try{
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  for(const file of [...SUBMISSION_COLLECTOR_FILES,'scripts/sustained-ride-profile.mjs']){
   await mkdir(resolve(game,file,'..'),{recursive:true});await copyFile(new URL('../'+file,import.meta.url),resolve(game,file));
  }
  const timingPath=resolve(root,'research/street-detail-stats.json'),before='{"buildMs":1,"unchanged":"authored source"}\n';
  await mkdir(resolve(timingPath,'..'),{recursive:true});await writeFile(timingPath,before);
  git(['init','-q']);git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Fixture']);
  const pin=await writeSubmissionInputs(game);process.env.GITHUB_SHA=pin.head;
  await mkdir(resolve(game,'dist/assets'),{recursive:true});
  await writeFile(resolve(game,'dist/index.html'),'<script src="/assets/main.js"></script>');
  await writeFile(resolve(game,'dist/asset-manifest.json'),'{}');await writeFile(resolve(game,'dist/assets/main.js'),'original application');
  await writeFile(timingPath,'{"buildMs":2,"unchanged":"authored source"}\n');
  const receipt=await writeSubmissionReceipt(game);
  assert.equal(receipt.harness.gitBlob,CURRENT_HARNESS_BLOB);assert.equal(receipt.head,pin.head);assert.equal(receipt.tree,pin.tree);
  assert.equal(receipt.collectors.length,SUBMISSION_COLLECTOR_FILES.length);assert.equal(receipt.files.length,3);
  assert.ok(!receipt.files.some(row=>row.file===SUBMISSION_RECEIPT));
  await writeFile(timingPath,before);assert.equal((await verifySubmissionReceipt(game,receipt)).head,pin.head);
  await writeFile(resolve(game,'dist/assets/main.js'),'changed application');await assert.rejects(verifySubmissionReceipt(game,receipt),/files/);
  await writeFile(resolve(game,'dist/assets/main.js'),'original application');
  const collector=resolve(game,SUBMISSION_COLLECTOR_FILES[0]),original=await readFile(collector);
  await writeFile(collector,Buffer.concat([original,Buffer.from('\n// changed collector\n')]));await assert.rejects(verifySubmissionReceipt(game,receipt),/checkout must be clean/);
  await writeFile(collector,original);
  const altered=structuredClone(receipt);altered.generatedTiming.afterText='{"buildMs":2,"unchanged":"changed"}';await assert.rejects(verifySubmissionReceipt(game,altered),/beyond buildMs/);
  await writeFile(resolve(game,'dist/belle-trace-build-receipt.json'),'{}');await assert.rejects(verifySubmissionReceipt(game,receipt),/historical trace receipt/);
  const legacy=await readFile(new URL('./sustained-trace-contract.mjs',import.meta.url),'utf8');assert.ok(legacy.includes("ORIGINAL_HARNESS_BLOB='c722b5810a7693e5ece72ed00b4401e7cde7267a'"));
 }finally{if(oldSha===undefined)delete process.env.GITHUB_SHA;else process.env.GITHUB_SHA=oldSha;await rm(root,{recursive:true,force:true});}
});

test('accepted delayed body failures are persisted before close; late response intake is frozen',async()=>{
 const f=fixture(),root=await mkdtemp(resolve(tmpdir(),'belle-submission-drain-')),game=resolve(root,'game'),output=resolve(root,'evidence');
 try{
  for(const file of SUBMISSION_COLLECTOR_FILES){await mkdir(resolve(game,file,'..'),{recursive:true});await copyFile(new URL('../'+file,import.meta.url),resolve(game,file));}
  const originalFile=resolve(game,'output/sustained-profile/full/desktop/report.json');await mkdir(resolve(originalFile,'..'),{recursive:true});await writeFile(originalFile,JSON.stringify(f.report));
  let rejectBody,lateBodyCalls=0,closed=false,failed=false;
  const delayed=new Promise((_,reject)=>{rejectBody=reject;}),page=new EventEmitter();
  page.addInitScript=async()=>{};page.goto=async()=>{};page.keyboard={up:async()=>{}};page.evaluate=async()=>({page:f.pageEvidence,raw:JSON.stringify(f.report.profile)});
  const browser={newPage:async()=>page,close:async()=>{closed=true;}},chromium={launch:async()=>browser};
  const observer=await installSustainedSubmission(chromium,{game,output,source:f.source,lane:f.lane,onFailure:()=>{failed=true;}});
  await chromium.launch({channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']});
  await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'});
  await page.goto(f.pageEvidence.originalUrl);
  page.emit('response',{url:()=>f.pageEvidence.url,status:()=>200,body:()=>delayed});
  await page.keyboard.up('w');
  const closing=browser.close();await Promise.resolve();assert.equal(closed,false);
  page.emit('response',{url:()=>f.pageEvidence.url,status:()=>200,body:async()=>{lateBodyCalls++;throw Error('Must not start after keyup');}});
  rejectBody(Error('Accepted browser body failed'));await closing;
  const persisted=JSON.parse(await readFile(resolve(output,'submission-evidence.json'),'utf8'));
  assert.equal(lateBodyCalls,0);assert.equal(closed,true);assert.equal(failed,true);
  assert.equal(observer.evidence.verdict.collectionComplete,false);assert.equal(persisted.verdict.collectionComplete,false);
  assert.ok(persisted.errors.some(error=>error.includes('Accepted browser body failed')));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('unresponsive body observation has a bounded failure without changing native results',async()=>{
 await assert.rejects(submissionResponseBody({body:()=>new Promise(()=>{})},5),/observation timed out/);
 const bytes=Buffer.from('native bytes');assert.equal(await submissionResponseBody({body:async()=>bytes}),bytes);
 const failure=Error('native body error');await assert.rejects(submissionResponseBody({body:async()=>{throw failure;}}),error=>error===failure);
});
