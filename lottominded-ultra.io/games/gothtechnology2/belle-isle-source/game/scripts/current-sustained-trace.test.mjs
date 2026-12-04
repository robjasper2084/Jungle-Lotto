import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {ORIGINAL_HARNESS_BLOB,MARKER_PREFIX,sha256,gitBlob,traceSummary,failExit} from './sustained-trace-contract.mjs';
import {SUBMISSION_COLLECTOR_FILES} from './sustained-submission-build.mjs';
import {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256,CURRENT_TRACE_COLLECTORS,currentTraceLane,assertCurrentTraceHead,
 currentTraceCollectorInventory,writeCurrentTraceInputs,writeCurrentTraceReceipt,verifyCurrentTraceReceipt,
 isCurrentTraceUrl,currentTraceSummary,summarizeCurrentTraceFile,currentTraceVerdict} from './current-sustained-trace-contract.mjs';
import {installCurrentSustainedTrace,CURRENT_TRACE_CATEGORIES,drainCurrentTraceResponses,CURRENT_TRACE_RESPONSE_DRAIN_TIMEOUT_MS} from './current-sustained-trace-observer.mjs';

const traceBytes=trace=>Buffer.from('{"traceEvents":[\n'+trace.traceEvents.map(event=>JSON.stringify(event)).join(',\n')+'\n]}\n');
const microtasks=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
async function waitForObservation(predicate){
 const deadline=performance.now()+2000;
 while(!predicate()){assert.ok(performance.now()<deadline,'Observer did not reach the expected stage');await new Promise(setImmediate);}
}
function fixture(){
 const bodies={'index.html':Buffer.from('<script type="module" src="/assets/main-fixture.js"></script>'),'assets/main-fixture.js':Buffer.from('export const nativeFixture=true;')};
 const source={head:'1'.repeat(40),tree:'2'.repeat(40),harness:{gitBlob:CURRENT_HARNESS_BLOB,sha256:CURRENT_HARNESS_SHA256},
  files:Object.entries(bodies).map(([file,bytes])=>({file,bytes:bytes.length,sha256:sha256(bytes)}))};
 const markers=[{label:'profile-start-click',atMs:1000},{label:'first-w-keydown',atMs:1100},{label:'w-keyup',atMs:91108}];
 const page={url:'http://127.0.0.1:1234/?profile=1&locationPerf=1',markers,errors:[],droppedMarkers:0,viewport:{width:1440,height:900,dpr:1}};
 const trace={traceEvents:[
  ...['Browser','Renderer','GPU Process'].map((name,i)=>({ph:'M',name:'process_name',pid:i+1,args:{name}})),
  {ph:'M',name:'thread_name',pid:2,tid:9,args:{name:'CrRendererMain'}},
  ...markers.map(m=>({name:MARKER_PREFIX+m.label,cat:'blink.user_timing',pid:2,tid:9,ts:1_000_000+m.atMs*1000,ph:'R'})),
  {ph:'X',cat:'devtools.timeline',name:'EventDispatch',pid:2,tid:9,ts:2_099_950,dur:100},
  {ph:'X',cat:'devtools.timeline',name:'FunctionCall',pid:2,tid:9,ts:90_000_000,dur:466700},
  {ph:'X',cat:'devtools.timeline',name:'EventDispatch',pid:2,tid:9,ts:92_107_950,dur:100},
  {ph:'X',cat:'gpu',name:'GpuTask',pid:3,tid:11,ts:3_000_000,dur:5000},
 ]};
 const cpu={nodes:[{id:1,callFrame:{functionName:'nativeWork',url:'http://127.0.0.1:1234/assets/main-fixture.js',lineNumber:0,columnNumber:0}}],
  samples:[1,1,1,1],timeDeltas:[100_000,600_000,89_900_000,200_000],startTime:1_500_000,endTime:92_500_000};
 const settings={quality:'high',effectiveQuality:'high',cap:60,pixelRatio:1,adaptiveScale:1,vehicle:'onewheel',diagnosticReduction:false,world:{performanceDiagnostic:false}};
 const report={sourceHead:source.head,mode:'full',device:'desktop',requestedSeconds:90,renderBackend:'angle-metal',
  actualGpu:{renderer:'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device)'},passed:false,baselinePassed:false,frameQualityAccepted:false,
  errors:[],failedRequests:[],input:{keydowns:201,keyups:1,heartbeatError:null},profile:{
   viewport:[1440,900,1],settingsAtStart:settings,settings,stopReason:'trusted-W-keyup',activeSeconds:90.1,excludedSeconds:.3163,
   frames:3000,sampledFrames:3000,droppedFrameSamples:0,invalidMetricSamples:0,invalidSamples:1,movingSeconds:80,distanceMetres:400,
   visibilityInterruptions:0,hiddenSeconds:0,over250ms:2,metrics:{frameMs:{p95:58,max:466.7}},
  }};
 const raw=traceBytes(trace),traceValidation={completeFile:true,completeDocument:true,passes:2,unchangedBetweenPasses:true,bytes:raw.length,events:trace.traceEvents.length,sha256:sha256(raw)};
 return {source,bodies,page,trace,cpu,report,traceValidation,traceComplete:{dataLossOccurred:false,stream:'raw-stream'},
  receipts:source.files.map(row=>({...row,receivedBy:'browser-response-body'}))};
}
const verdict=f=>currentTraceVerdict({...f,summary:currentTraceSummary(f.trace,f.cpu,f.page),pageEvidence:f.page,profileAtKeyup:structuredClone(f.report.profile)});

test('current original driver stays byte-pinned and historical pin stays separate',async()=>{
 const bytes=await readFile(new URL('./sustained-ride-profile.mjs',import.meta.url));
 assert.equal(gitBlob(bytes),CURRENT_HARNESS_BLOB);assert.equal(sha256(bytes),CURRENT_HARNESS_SHA256);
 assert.equal(ORIGINAL_HARNESS_BLOB,'c722b5810a7693e5ece72ed00b4401e7cde7267a');assert.notEqual(CURRENT_HARNESS_BLOB,ORIGINAL_HARNESS_BLOB);
 assert.equal(failExit(23),23);assert.equal(failExit(0),1);
});

test('only the original desktop full scene and an actual identical GitHub head are accepted',()=>{
 const env={BELLE_PROFILE_DEVICE:'desktop',BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'90'};
 assert.deepEqual(currentTraceLane(env),{device:'desktop',mode:'full',quality:'high',viewport:[1440,900,1],seconds:90});
 for(const patch of [{BELLE_PROFILE_DEVICE:'phone'},{BELLE_PROFILE_MODE:'diagnostic'},{BELLE_PROFILE_SECONDS:'89'},{BELLE_PROFILE_HOVER_V3:'jetson'}])assert.throws(()=>currentTraceLane({...env,...patch}));
 const head='1'.repeat(40),identity={GITHUB_SHA:head,BELLE_CURRENT_TRACE_EXPECTED_HEAD:head};assertCurrentTraceHead({head},identity);
 assert.throws(()=>assertCurrentTraceHead({head}, {...identity,GITHUB_SHA:'2'.repeat(40)}));
 assert.throws(()=>assertCurrentTraceHead({head}, {...identity,BELLE_CURRENT_TRACE_EXPECTED_HEAD:'2'.repeat(40)}));
 assert.throws(()=>assertCurrentTraceHead({head}, {...identity,GITHUB_SHA:''}));
 assert.equal(isCurrentTraceUrl(fixture().page.url),true);
 for(const url of ['http://127.0.0.1/?profile=1&perfProbe=1','http://127.0.0.1/?profile=1&locationPerf=1&renderTrace=1',
  'http://127.0.0.1/?profile=manual&locationPerf=1','http://127.0.0.1/?profile=1&profile=1&locationPerf=1',
  'https://127.0.0.1/?profile=1&locationPerf=1','http://example.com/?profile=1&locationPerf=1',
  'http://user@127.0.0.1/?profile=1&locationPerf=1','http://127.0.0.1/?profile=1&locationPerf=1#changed'])assert.equal(isCurrentTraceUrl(url),false,url);
});

test('current trace preserves every historical clock/sample check for its actual full-scene URL',()=>{
 const f=fixture(),original=structuredClone(f),summary=currentTraceSummary(f.trace,f.cpu,f.page);
 const legacyPage={...f.page,url:'http://127.0.0.1:1234/?profile=1&perfProbe=1'};
 assert.deepEqual(summary,traceSummary(f.trace,f.cpu,legacyPage));assert.deepEqual(summary.errors,[]);
 assert.equal(summary.nativeRide.durationMs,90008);assert.equal(summary.nativeActivity.gpu.durationEvents,1);
 f.cpu.samples=[1,1,1,1,1];f.cpu.timeDeltas=[100_000,600_000,-4,89_900_004,200_000];
 const signed=currentTraceSummary(f.trace,f.cpu,f.page);assert.deepEqual(signed.errors,[]);
 assert.equal(signed.cpuCoverage.negativeDeltas,1);assert.equal(signed.cpuCoverage.minimumRawDeltaUs,-4);
 assert.equal(signed.cpuCoverage.maximumRawDeltaEndingDuringRideUs,89_900_004);
 assert.deepEqual(original.trace,f.trace);assert.deepEqual(original.page,f.page);
});

test('missing markers, actual renderer work, or actual CPU samples fail coverage closed',()=>{
 const mutations=[
  f=>f.page.url=f.page.url.replace('locationPerf','perfProbe'),f=>f.page.droppedMarkers++,
  f=>f.page.markers.push({...f.page.markers[0]}),f=>f.page.markers[1].atMs+=20,
  f=>f.trace.traceEvents.find(e=>e.name===MARKER_PREFIX+'w-keyup').pid=3,
  f=>f.trace.traceEvents.find(e=>e.name===MARKER_PREFIX+'first-w-keydown').cat='not-user-timing',
  f=>f.trace.traceEvents.find(e=>e.name===MARKER_PREFIX+'first-w-keydown').tid=99,
  f=>f.trace.traceEvents=f.trace.traceEvents.filter(e=>e.ph!=='X'),
  f=>f.trace.traceEvents.filter(e=>e.ph==='X').forEach(e=>e.dur=0),
  f=>f.trace.traceEvents.filter(e=>e.ph==='X').forEach(e=>e.tid=99),
  f=>f.trace.traceEvents.find(e=>e.name==='process_name'&&e.pid===2).args.name='GPU Process',
  f=>f.cpu.startTime=3_000_000,f=>f.cpu.endTime=90_000_000,
  f=>{f.cpu.samples=[1];f.cpu.timeDeltas=[2000];},
  f=>{f.cpu.samples=[1,1];f.cpu.timeDeltas=[100_000,90_700_000];},
  f=>f.cpu.nodes.push({...f.cpu.nodes[0]}),f=>f.cpu.samples[1]=999,f=>f.cpu.timeDeltas[1]=NaN,
  f=>f.cpu.timeDeltas[1]=200_000_000,f=>f.cpu.timeDeltas.pop(),
 ];
 for(const mutate of mutations){
  const f=fixture();mutate(f);const summary=currentTraceSummary(f.trace,f.cpu,f.page);
  assert.ok(summary.errors.length,mutate.toString());assert.equal(verdict(f).collectionComplete,false);
 }
 const f=fixture();f.trace.traceEvents=f.trace.traceEvents.filter(e=>e.cat!=='gpu');
 const summary=currentTraceSummary(f.trace,f.cpu,f.page);assert.equal(summary.nativeActivity.gpu.events,0);
 assert.match(summary.nativeActivity.gpu.limitation,/metadata alone is not coverage/);
});

test('collection success retains original failed thresholds and cannot approve release performance',()=>{
 const f=fixture(),before=structuredClone(f),v=verdict(f);
 assert.deepEqual(v.errors,[]);assert.equal(v.collectionComplete,true);assert.equal(v.releaseAcceptance,false);
 assert.equal(v.originalHarnessPassed,false);assert.equal(v.originalBaselinePassed,false);assert.equal(v.originalFrameQualityAccepted,false);
 assert.equal(v.originalP95Ms,58);assert.equal(v.originalIntervalsOver250ms,2);assert.equal(v.originalInvalidSamples,1);
 assert.deepEqual(structuredClone(f),before);
});

test('identity, scene, samples, trace loss and browser receipts cannot be waived',()=>{
 const mutations=[
  f=>f.source.harness.gitBlob=ORIGINAL_HARNESS_BLOB,f=>f.source.harness.sha256='0'.repeat(64),
  f=>f.report.sourceHead='3'.repeat(40),f=>f.report.device='phone',f=>f.report.mode='diagnostic',f=>f.report.requestedSeconds=30,
  f=>f.report.actualGpu.renderer='SwiftShader',f=>f.report.profile.viewport[2]=2,
  f=>f.report.profile.settings.quality='smooth',f=>f.report.profile.settings.cap=30,
  f=>f.report.profile.settings.adaptiveScale=.5,f=>f.report.profile.settings.world.performanceDiagnostic=true,
  f=>f.report.profile.settings.vehicle='jetson',f=>f.report.profile.stopReason='manual',
  f=>f.report.profile.sampledFrames--,f=>f.report.profile.visibilityInterruptions++,
  f=>f.report.errors.push('original native error'),f=>f.report.failedRequests.push('failed asset'),
  f=>f.traceComplete.dataLossOccurred=true,f=>delete f.traceComplete.stream,
  f=>f.traceValidation.completeDocument=false,f=>f.traceValidation.unchangedBetweenPasses=false,
  f=>f.receipts.pop(),f=>f.receipts[0].sha256='0'.repeat(64),
 ];
 for(const mutate of mutations){const f=fixture();mutate(f);const v=verdict(f);assert.equal(v.collectionComplete,false,mutate.toString());assert.equal(v.releaseAcceptance,false);}
 const f=fixture(),summary=currentTraceSummary(f.trace,f.cpu,f.page);
 assert.equal(currentTraceVerdict({...f,summary,pageEvidence:f.page,profileAtKeyup:{...f.report.profile,activeSeconds:900}}).collectionComplete,false);
});

test('ninety seconds of active frames and ninety seconds of native input remain separate requirements',()=>{
 const f=fixture();f.report.profile.activeSeconds=89.9994;
 const incomplete=verdict(f);assert.equal(incomplete.collectionComplete,false);assert.equal(incomplete.originalActiveSeconds,89.9994);
 assert.equal(incomplete.nativeCapture.durationMs,90008);assert.equal(incomplete.originalExcludedSeconds,.3163);
 f.report.profile.activeSeconds=95;f.page.markers.at(-1).atMs=91099;
 f.trace.traceEvents.find(e=>e.name===MARKER_PREFIX+'w-keyup').ts=92_099_000;
 assert.equal(verdict(f).collectionComplete,false);
});

test('two-pass streaming preserves raw hashes and rejects malformed complete-file evidence',async t=>{
 const root=await mkdtemp(resolve(tmpdir(),'belle-current-trace-stream-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const f=fixture(),path=resolve(root,'trace.json'),bytes=traceBytes(f.trace);await writeFile(path,bytes);
 const result=await summarizeCurrentTraceFile(path,f.cpu,f.page);
 assert.deepEqual(result.summary,currentTraceSummary(f.trace,f.cpu,f.page));assert.equal(result.receipt.sha256,sha256(bytes));assert.equal(result.receipt.passes,2);
 for(const broken of [bytes.subarray(0,bytes.length-3),Buffer.from('{"traceEvents":[\n{"ts":NaN}]}')]){
  await writeFile(path,broken);await assert.rejects(summarizeCurrentTraceFile(path,f.cpu,f.page),error=>{
   assert.equal(error.traceReceipt.sha256,sha256(broken));assert.equal(error.traceReceipt.completeFile,true);assert.equal(error.traceReceipt.completeDocument,false);return true;
  });assert.deepEqual(await readFile(path),broken);
 }
});

test('current build provenance binds added collectors and rejects changed head, source and browser build',async t=>{
 const root=await mkdtemp(resolve(tmpdir(),'belle-current-trace-source-')),game=resolve(root,'app/game');
 const oldSha=process.env.GITHUB_SHA,oldExpected=process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD;
 t.after(async()=>{if(oldSha===undefined)delete process.env.GITHUB_SHA;else process.env.GITHUB_SHA=oldSha;
  if(oldExpected===undefined)delete process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD;else process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD=oldExpected;
  await rm(root,{recursive:true,force:true});});
 const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 for(const file of new Set([...SUBMISSION_COLLECTOR_FILES,...CURRENT_TRACE_COLLECTORS,'scripts/sustained-ride-profile.mjs'])){
  await mkdir(resolve(game,file,'..'),{recursive:true});await copyFile(new URL('../'+file,import.meta.url),resolve(game,file));
 }
 const timingPath=resolve(root,'app/research/street-detail-stats.json'),timing='{"buildMs":1,"authored":"same"}\n';
 await mkdir(resolve(timingPath,'..'),{recursive:true});await writeFile(timingPath,timing);
 git(['init','-q']);git(['add','.']);git(['-c','user.name=Current trace fixture','-c','user.email=trace@example.invalid','commit','-qm','Fixture','--no-gpg-sign']);
 const head=git(['rev-parse','HEAD']);process.env.GITHUB_SHA=head;process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD=head;
 await writeCurrentTraceInputs(game);await mkdir(resolve(game,'dist/assets'),{recursive:true});
 await writeFile(resolve(game,'dist/index.html'),'original');await writeFile(resolve(game,'dist/asset-manifest.json'),'{}');await writeFile(resolve(game,'dist/assets/main-fixture.js'),'unchanged application');
 await writeFile(timingPath,'{"buildMs":2,"authored":"same"}\n');
 const receipt=await writeCurrentTraceReceipt(game);assert.equal(receipt.head,head);assert.equal(receipt.currentTrace.collectors.length,CURRENT_TRACE_COLLECTORS.length);
 await assert.rejects(verifyCurrentTraceReceipt(game,receipt),/checkout must be clean/);await writeFile(timingPath,timing);
 assert.equal((await verifyCurrentTraceReceipt(game,receipt)).head,head);
 process.env.GITHUB_SHA='2'.repeat(40);await assert.rejects(verifyCurrentTraceReceipt(game,receipt),/GITHUB_SHA/);process.env.GITHUB_SHA=head;
 process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD='2'.repeat(40);await assert.rejects(verifyCurrentTraceReceipt(game,receipt),/requested source/);process.env.BELLE_CURRENT_TRACE_EXPECTED_HEAD=head;
 const altered=structuredClone(receipt);altered.currentTrace.collectors[0].sha256='0'.repeat(64);await assert.rejects(verifyCurrentTraceReceipt(game,altered),/collector receipt/);
 const missing=structuredClone(receipt);delete missing.currentTrace;await assert.rejects(verifyCurrentTraceReceipt(game,missing),/trace receipt missing/);
 const wrongBuild=structuredClone(receipt);wrongBuild.buildWorkflowSha='2'.repeat(40);await assert.rejects(verifyCurrentTraceReceipt(game,wrongBuild),/Build workflow SHA/);
 await writeFile(resolve(game,'dist/index.html'),'different browser bytes');await assert.rejects(verifyCurrentTraceReceipt(game,receipt),/files/);
 await writeFile(resolve(game,'dist/index.html'),'original');
 const collector=resolve(game,CURRENT_TRACE_COLLECTORS[0]),original=await readFile(collector);await writeFile(collector,Buffer.concat([original,Buffer.from('\n// changed collector\n')]));
 await assert.rejects(currentTraceCollectorInventory(game),/actual source commit/);
 await assert.rejects(verifyCurrentTraceReceipt(game,receipt),/checkout must be clean/);
});

async function observerFixture(t,{deferExport=false,startupFailure=false,cpuStartFailure=false,missingTimeline=false,dataLoss=false}={}){
 const f=fixture(),root=await mkdtemp(resolve(tmpdir(),'belle-current-trace-observer-')),output=resolve(root,'trace'),events=[],calls=[];
 t.after(()=>rm(root,{recursive:true,force:true}));
 if(startupFailure){
  f.page.markers=[];f.trace.traceEvents=f.trace.traceEvents.filter(event=>!event.name.startsWith(MARKER_PREFIX));
  f.report.profile=null;f.report.errors=['Original startup failure'];
 }
 if(missingTimeline)f.trace.traceEvents=f.trace.traceEvents.filter(event=>event.ph!=='X');
 f.traceComplete.dataLossOccurred=dataLoss;
 let sourceClosed=false,browserClosed=false,exitCode=23,failures=0,traceEnd=false;
 const token={launch:{},navigation:{},keyup:{},contextClose:{},browserClose:{}},pageOptions={viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'};
 const launchOptions={channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']};
 class BrowserSession extends EventEmitter{
  async send(method,params){
   calls.push({method,params});events.push(method);
   if(method==='Tracing.getCategories')return {categories:[]};
   if(method==='Tracing.end'){traceEnd=true;if(!deferExport)queueMicrotask(()=>this.emit('Tracing.tracingComplete',f.traceComplete));return {};}
   if(method==='IO.read')return {data:traceBytes(f.trace).toString(),eof:true};
   return {};
  }
 }
 const browserSession=new BrowserSession(),pageSession={async send(method,params){
  calls.push({method,params});events.push(method);
  if(method==='Target.getTargetInfo')return {targetInfo:{type:'page',url:f.page.url,targetId:'actual-source-page'}};
  if(method==='Profiler.start'&&cpuStartFailure)throw Error('Original target profiler unavailable');
  if(method==='Profiler.stop'){assert.equal(sourceClosed,false,'CPU stop must precede native source close');return {profile:f.cpu};}
  return {};
 }};
 const context={newCDPSession:async value=>{assert.equal(value,page);return pageSession;},async close(){events.push('native-source-close');sourceClosed=true;return token.contextClose;}};
 class Page extends EventEmitter{
  constructor(){super();this.keyboard={async up(key){assert.equal(key,'w');events.push('native-keyup');return token.keyup;}};}
  isClosed(){return sourceClosed;} context(){return context;} async addInitScript(callback,args){assert.equal(typeof callback,'function');assert.equal(args.prefix,MARKER_PREFIX);}
  async evaluate(callback){
   assert.equal(sourceClosed,false);const text=callback.toString();
   if(text.includes('__belleNativeTraceEvidence'))return {page:f.page,raw:f.report.profile?JSON.stringify(f.report.profile):''};
   return {url:f.page.url,nowMs:100,timeOriginMs:0,wallTimeMs:100};
  }
  async goto(url,options){
   assert.equal(url,f.page.url,'Observer must not change route/query');assert.equal(options.waitUntil,'domcontentloaded');events.push('native-navigation');
   for(const [file,bytes]of Object.entries(f.bodies))this.emit('response',{url:()=>file==='index.html'?f.page.url:'http://127.0.0.1:1234/'+file,status:()=>200,body:async()=>bytes});
   return token.navigation;
  }
 }
 const page=new Page(),browser={newBrowserCDPSession:async()=>browserSession,async newPage(options){
  if(options===undefined)return {close:async()=>{}};assert.equal(options,pageOptions);return page;
 },async close(){events.push('native-browser-close');browserClosed=true;return token.browserClose;}};
 const chromium={async launch(options){assert.equal(this,chromium);assert.equal(options,launchOptions);return browser;}};
 const observer=await installCurrentSustainedTrace(chromium,{game:root,output,source:f.source,onFailure:()=>{failures++;exitCode=failExit(exitCode);}});
 const launched=await chromium.launch(launchOptions);assert.equal(launched,browser);await launched.newPage();
 const actual=await launched.newPage(pageOptions);assert.equal(actual,page);
 assert.equal(await page.goto(f.page.url,{waitUntil:'domcontentloaded'}),token.navigation);
 async function writeOriginal(){
  const file=resolve(root,'output/sustained-profile/full/desktop/report.json');await mkdir(resolve(file,'..'),{recursive:true});
  const bytes=Buffer.from(JSON.stringify(f.report,null,2)+'\n');await writeFile(file,bytes);return bytes;
 }
 return {f,root,output,events,calls,page,browser,context,observer,token,writeOriginal,
  releaseTrace(){assert.equal(traceEnd,true);browserSession.emit('Tracing.tracingComplete',f.traceComplete);},
  get traceEnd(){return traceEnd;},get sourceClosed(){return sourceClosed;},get browserClosed(){return browserClosed;},get exitCode(){return exitCode;},get failures(){return failures;}};
}

test('observer preserves native actions and completes counters/profile before background export or source close',async t=>{
 const h=await observerFixture(t,{deferExport:true});
 assert.equal(await h.page.keyboard.up('w'),h.token.keyup);
 assert.equal(h.calls.some(row=>row.method==='Profiler.stop'||row.method==='Tracing.end'),false,'No heavy stop/export in the immediate keyup path');
 h.events.push('original-browser-counters','original-CDP-counters','original-profile-copied');
 assert.equal(await h.context.close(),h.token.contextClose);assert.equal(h.sourceClosed,true);assert.equal(h.traceEnd,true);
 assert.ok(h.events.indexOf('original-profile-copied')<h.events.indexOf('Profiler.stop'));
 assert.ok(h.events.indexOf('Profiler.stop')<h.events.indexOf('native-source-close'));
 h.events.push('original-isolated-GPS-continues');const original=await h.writeOriginal();let finished=false;
 const closing=h.browser.close().then(value=>{assert.equal(value,h.token.browserClose);finished=true;});
 await microtasks();assert.equal(finished,false,'Browser close must retain the pending raw stream');assert.equal(h.browserClosed,false);
 h.releaseTrace();await closing;
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.deepEqual(evidence.verdict.errors,[]);assert.equal(evidence.verdict.collectionComplete,true);assert.equal(evidence.verdict.originalHarnessPassed,false);
 assert.equal(evidence.verdict.releaseAcceptance,false);assert.equal(h.exitCode,23);assert.equal(h.failures,0);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
 assert.deepEqual(JSON.parse(await readFile(resolve(h.output,'renderer.cpuprofile'),'utf8')),h.f.cpu);
 assert.deepEqual(await readFile(resolve(h.output,'browser-trace.json')),traceBytes(h.f.trace));
 assert.equal(evidence.traceSha256,sha256(traceBytes(h.f.trace)));
 assert.equal(h.calls.filter(row=>row.method==='Profiler.stop').length,1);assert.equal(h.calls.filter(row=>row.method==='Tracing.end').length,1);
 const start=h.calls.find(row=>row.method==='Tracing.start');
 assert.deepEqual(start.params,{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',
  traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:262144,includedCategories:[...CURRENT_TRACE_CATEGORIES]}});
 assert.deepEqual(evidence.categories.available,[]);assert.deepEqual(evidence.categories.selected,[...CURRENT_TRACE_CATEGORIES]);
});

for(const cpuStartFailure of [false,true])test('startup failure retains raw native trace without inventing ride coverage; CPU start failure='+cpuStartFailure,async t=>{
 const h=await observerFixture(t,{startupFailure:true,cpuStartFailure});const original=await h.writeOriginal();
 await h.browser.close();const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(evidence.verdict.collectionComplete,false);assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(evidence.verdict.nativeCapture,null);
 assert.equal(evidence.verdict.releaseAcceptance,false);assert.equal(h.exitCode,23);assert.ok(h.failures>0);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
 assert.deepEqual(await readFile(resolve(h.output,'browser-trace.json')),traceBytes(h.f.trace));
 assert.equal(evidence.traceValidation.completeFile,true);assert.equal(evidence.traceSha256,sha256(traceBytes(h.f.trace)));
 assert.equal(evidence.boundaries.recordingStop,'browser-close fallback after original report');
});

for(const fault of ['missingTimeline','dataLoss'])test('actual observer retains incomplete native evidence and the original failed result: '+fault,async t=>{
 const h=await observerFixture(t,{[fault]:true});await h.page.keyboard.up('w');await h.context.close();await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(evidence.verdict.collectionComplete,false);assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(evidence.verdict.releaseAcceptance,false);
 assert.equal(h.exitCode,23);assert.ok(h.failures>0);assert.equal(evidence.traceValidation.completeDocument,true);
 assert.deepEqual(await readFile(resolve(h.output,'browser-trace.json')),traceBytes(h.f.trace));
});

test('current observer drains accepted response failures and ignores intake after the trusted boundary',async t=>{
 const h=await observerFixture(t);let rejectBody,lateBodyCalls=0;
 const body=new Promise((_,reject)=>{rejectBody=reject;});
 h.page.emit('response',{url:()=>h.f.page.url,status:()=>200,body:()=>body});
 await h.page.keyboard.up('w');
 h.page.emit('response',{url:()=>h.f.page.url,status:()=>200,body:()=>{lateBodyCalls++;return Buffer.from('late');}});
 const closingSource=h.context.close();await waitForObservation(()=>h.observer.evidence.responseDrain!==null);
 assert.equal(h.sourceClosed,false);rejectBody(Error('accepted response body failed'));await closingSource;
 assert.ok(h.observer.evidence.errors.some(error=>error.includes('accepted response body failed')));
 const original=await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(lateBodyCalls,0);assert.ok(evidence.errors.some(error=>error.includes('accepted response body failed')));
 assert.equal(evidence.verdict.collectionComplete,false);assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(h.exitCode,23);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
});

test('accepted response bytes and their receipt complete before the original source context closes',async t=>{
 const h=await observerFixture(t);let completeBody;
 const body=new Promise(resolveBody=>{completeBody=()=>{assert.equal(h.sourceClosed,false);h.events.push('accepted-body-complete');resolveBody(h.f.bodies['index.html']);};});
 h.page.emit('response',{url:()=>h.f.page.url,status:()=>200,body:()=>body});
 await h.page.keyboard.up('w');h.events.push('original-counters-and-profile-copied');
 const closingSource=h.context.close();await waitForObservation(()=>h.observer.evidence.responseDrain!==null);
 assert.equal(h.sourceClosed,false);completeBody();await closingSource;
 assert.ok(h.events.indexOf('accepted-body-complete')<h.events.indexOf('native-source-close'));
 assert.equal(h.observer.evidence.receipts.filter(row=>row.file==='index.html').length,2);
 assert.equal(h.observer.evidence.responseDrain.completed,true);assert.equal(h.observer.evidence.responseDrain.pendingAtClose,0);
 const original=await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(evidence.verdict.collectionComplete,true);assert.equal(evidence.verdict.originalHarnessPassed,false);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
});

test('an unresponsive accepted body fails diagnostically before source close without changing the driver result',async t=>{
 const h=await observerFixture(t);t.mock.timers.enable({apis:['setTimeout']});
 h.page.emit('response',{url:()=>h.f.page.url,status:()=>200,body:()=>new Promise(()=>{})});
 await h.page.keyboard.up('w');const closingSource=h.context.close();
 await waitForObservation(()=>h.observer.evidence.responseDrain!==null);assert.equal(h.sourceClosed,false);
 t.mock.timers.tick(30_000);await closingSource;
 assert.ok(h.observer.evidence.errors.some(error=>error.includes('Browser response body observation timed out')));
 assert.equal(h.observer.evidence.responseDrain.completed,true);assert.equal(h.observer.evidence.responseDrain.pendingAtClose,0);
 const original=await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(evidence.verdict.collectionComplete,false);assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(h.exitCode,23);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
});

test('the accepted-read drain has its own deadline even when an underlying helper never settles',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let resolveRead;
 const read=new Promise(resolve=>{resolveRead=resolve;}),rejected=assert.rejects(drainCurrentTraceResponses([read]),/source-context close deadline/);
 t.mock.timers.tick(CURRENT_TRACE_RESPONSE_DRAIN_TIMEOUT_MS);await rejected;
 resolveRead();await read;
});

test('accepted-read completion after the deadline cannot outrun its pending timer callback',async t=>{
 let now=0,resolveRead;t.mock.method(performance,'now',()=>now);
 const read=new Promise(resolve=>{resolveRead=resolve;}),rejected=assert.rejects(drainCurrentTraceResponses([read]),/source-context close deadline/);
 now=CURRENT_TRACE_RESPONSE_DRAIN_TIMEOUT_MS;resolveRead();await rejected;
});
