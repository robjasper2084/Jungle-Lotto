import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {ORIGINAL_HARNESS_BLOB,MARKER_PREFIX,sha256,gitBlob,traceSummary,failExit} from './sustained-trace-contract.mjs';
import {SUBMISSION_COLLECTOR_FILES} from './sustained-submission-build.mjs';
import {CURRENT_HARNESS_BLOB,CURRENT_HARNESS_SHA256,OFFSCREEN_TRACE_COLLECTORS,offscreenTraceLane,assertOffscreenTraceHead,
 offscreenTraceCollectorInventory,writeOffscreenTraceInputs,writeOffscreenTraceReceipt,verifyOffscreenTraceReceipt,
 isOriginalFullTraceUrl,offscreenTraceUrl,isOffscreenTraceUrl,OFFSCREEN_PASS_MARKER_PREFIX,validateOffscreenPassEvidence,
 offscreenTraceSummary,summarizeOffscreenTraceFile,offscreenTraceVerdict} from './offscreen-trace-contract.mjs';
import {installOffscreenTrace,installOffscreenNavigation,OFFSCREEN_TRACE_CATEGORIES,drainOffscreenTraceResponses,
 OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS,OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS,OFFSCREEN_TRACE_MAX_BYTES} from './offscreen-trace-observer.mjs';

const traceBytes=trace=>Buffer.from('{"traceEvents":[\n'+trace.traceEvents.map(event=>JSON.stringify(event)).join(',\n')+'\n]}\n');
const microtasks=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
async function waitForObservation(predicate){
 const deadline=performance.now()+2000;
 while(!predicate()){assert.ok(performance.now()<deadline,'Observer did not reach the expected stage');await new Promise(setImmediate);}
}
function fixture(){
 const bodies={'index.html':Buffer.from('<link rel="stylesheet" href="/assets/main-fixture.css"><script type="module" src="/assets/main-fixture.js"></script>'),
  'assets/main-fixture.css':Buffer.from('canvas { display: block; }'),'assets/main-fixture.js':Buffer.from('export const nativeFixture=true;')};
 const source={head:'1'.repeat(40),tree:'2'.repeat(40),harness:{gitBlob:CURRENT_HARNESS_BLOB,sha256:CURRENT_HARNESS_SHA256},
  files:Object.entries(bodies).map(([file,bytes])=>({file,bytes:bytes.length,sha256:sha256(bytes)}))};
 const markers=[{label:'profile-start-click',atMs:1000},{label:'first-w-keydown',atMs:1100},{label:'w-keyup',atMs:91108}];
 const requestedUrl='http://127.0.0.1:1234/?profile=1&locationPerf=1';
 const page={url:offscreenTraceUrl(requestedUrl),markers,errors:[],droppedMarkers:0,viewport:{width:1440,height:900,dpr:1}};
 const pass=(id,label,startMs,endMs,offscreen=true)=>({id,callbackId:id,rafTimestampMs:startMs-1,parentPassId:null,
  contextGeneration:0,startMs,endMs,completed:true,interrupted:null,offscreen,
  owner:{label,classified:true,evidence:offscreen?'fixture authored identity':'default-framebuffer'},
  scene:{id:100+id},camera:{id:200},target:offscreen?{id:300+id,width:129,height:129,textureId:400+id}:null,
  draws:offscreen?[{index:1,startMs:startMs+.1,endMs:endMs-.1,completed:true,interrupted:null,programRef:1,materialVersion:0}]:[],
  directCalls:offscreen?1:0,startMark:offscreen?OFFSCREEN_PASS_MARKER_PREFIX+id+':start:'+label:null,
  endMark:offscreen?OFFSCREEN_PASS_MARKER_PREFIX+id+':end:'+label:null,
  drawMetadataExcluded:offscreen?null:'per-draw history belongs to existing-main-render-observer',
  mainAssociationWindow:offscreen?null:{start:0,limit:64,checks:2,totalDirectCalls:100}});
 const passes=[pass(1,'bridge-mirror',1200,1204),pass(2,'river-height',2200,2202),pass(3,'main',2204,2210,false)];
 const offscreen={url:page.url,evidence:{version:1,diagnosticOnly:true,releaseAcceptance:false,url:page.url,viewport:[1440,900,1],
  started:true,stopped:true,recording:false,stopReason:'trusted-W-keyup',startedAtMs:1000,stopAtMs:91108.1,
  captureEpoch:1,contextGeneration:0,startedGeneration:0,handoff:{received:true,count:1,valid:true,atMs:900,sceneId:100,canvasId:'game'},
  coverage:Object.fromEntries(['handoffReady','wrappersInstalled','animationRegistered','bindingStable','callbackAssociationComplete',
   'metadataComplete','recordsComplete','ownerClassificationComplete','marksComplete','complete'].map(field=>[field,true])),
  counters:{callbacksObserved:3,callbacksDropped:0,mainPasses:1,offscreenPasses:2,passesDropped:0,
   offscreenDirectDraws:2,drawsDropped:0,mainDirectDrawsExcluded:100,programsDropped:0,keysTruncated:0,
   missingProgramStates:0,unclassifiedOffscreenPasses:0,unassociatedPasses:0,metadataFailures:0,observerErrors:0,
   contextLosses:0,contextRestores:0,markersDropped:0,errorsDropped:0,marksFailed:0,marksEmitted:4,
   rejectedUntrustedMarkers:0,contextEventsDropped:0,bindingChanges:0},
  markers:markers.map(marker=>({...marker,trusted:true})),contextEvents:[],errors:[],passes,
  callbacks:passes.map(row=>({id:row.callbackId,rafTimestampMs:row.rafTimestampMs,startMs:row.startMs-.5,endMs:row.endMs+.5,
   completed:true,contextGeneration:0,endContextGeneration:0,interrupted:null})),
  programs:[{ref:1,contextGeneration:0,programId:7,programToken:7,cacheKey:'fixture-cached-key',cacheKeyLength:18,truncated:false}],
  limits:{passes:24000,callbacks:12000,drawsPerPass:512,draws:131072,programs:2048,keyCodeUnits:8192,
   mainAssociationRows:2048,mainChecksPerPass:64,errors:32,markers:16,contextEvents:64,nesting:64},
  marks:{enabled:true,prefix:OFFSCREEN_PASS_MARKER_PREFIX},
  mainAssociations:{enabled:true,limits:{rows:2048,checksPerPass:64},checks:2,skippedCalls:98,droppedRows:0,missingProgramStates:0,
   metadataFailures:0,layoutTruncations:0,programsDropped:0,keysTruncated:0,rows:[],programs:[]}}};
 const trace={traceEvents:[
  ...['Browser','Renderer','GPU Process'].map((name,i)=>({ph:'M',name:'process_name',pid:i+1,args:{name}})),
  {ph:'M',name:'thread_name',pid:2,tid:9,args:{name:'CrRendererMain'}},
  ...markers.map(m=>({name:MARKER_PREFIX+m.label,cat:'blink.user_timing',pid:2,tid:9,ts:1_000_000+m.atMs*1000,ph:'R'})),
  ...passes.filter(row=>row.offscreen).flatMap(row=>[
   {name:row.startMark,cat:'blink.user_timing',pid:2,tid:9,ts:1_000_000+row.startMs*1000,ph:'R'},
   {name:row.endMark,cat:'blink.user_timing',pid:2,tid:9,ts:1_000_000+row.endMs*1000,ph:'R'},
  ]),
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
 return {source,bodies,requestedUrl,navigations:[{requestedUrl,url:page.url}],page,offscreen,trace,cpu,report,traceValidation,traceComplete:{dataLossOccurred:false,stream:'raw-stream'},
  receipts:source.files.map(row=>({...row,url:row.file==='index.html'?page.url:'http://127.0.0.1:1234/'+row.file,receivedBy:'browser-response-body'}))};
}
const verdict=f=>offscreenTraceVerdict({...f,summary:offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen),pageEvidence:f.page,profileAtKeyup:structuredClone(f.report.profile)});

test('current original driver stays byte-pinned and historical pin stays separate',async()=>{
 const bytes=await readFile(new URL('./sustained-ride-profile.mjs',import.meta.url));
 assert.equal(gitBlob(bytes),CURRENT_HARNESS_BLOB);assert.equal(sha256(bytes),CURRENT_HARNESS_SHA256);
 assert.equal(ORIGINAL_HARNESS_BLOB,'c722b5810a7693e5ece72ed00b4401e7cde7267a');assert.notEqual(CURRENT_HARNESS_BLOB,ORIGINAL_HARNESS_BLOB);
 assert.equal(failExit(23),23);assert.equal(failExit(0),1);
});

test('only the original desktop full scene and an actual identical GitHub head are accepted',()=>{
 const env={BELLE_PROFILE_DEVICE:'desktop',BELLE_PROFILE_MODE:'full',BELLE_PROFILE_SECONDS:'90'};
 assert.deepEqual(offscreenTraceLane(env),{device:'desktop',mode:'full',quality:'high',viewport:[1440,900,1],seconds:90});
 for(const patch of [{BELLE_PROFILE_DEVICE:'phone'},{BELLE_PROFILE_MODE:'diagnostic'},{BELLE_PROFILE_SECONDS:'89'},{BELLE_PROFILE_HOVER_V3:'jetson'}])assert.throws(()=>offscreenTraceLane({...env,...patch}));
 const head='1'.repeat(40),identity={GITHUB_SHA:head,BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD:head};assertOffscreenTraceHead({head},identity);
 assert.throws(()=>assertOffscreenTraceHead({head}, {...identity,GITHUB_SHA:'2'.repeat(40)}));
 assert.throws(()=>assertOffscreenTraceHead({head}, {...identity,BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD:'2'.repeat(40)}));
 assert.throws(()=>assertOffscreenTraceHead({head}, {...identity,GITHUB_SHA:''}));
 assert.equal(isOffscreenTraceUrl(fixture().page.url),true);
 for(const url of ['http://127.0.0.1/?profile=1&perfProbe=1','http://127.0.0.1/?profile=1&locationPerf=1&renderTrace=1',
  'http://127.0.0.1/?profile=manual&locationPerf=1','http://127.0.0.1/?profile=1&profile=1&locationPerf=1',
  'https://127.0.0.1/?profile=1&locationPerf=1','http://example.com/?profile=1&locationPerf=1',
  'http://user@127.0.0.1/?profile=1&locationPerf=1','http://127.0.0.1/?profile=1&locationPerf=1#changed'])assert.equal(isOffscreenTraceUrl(url),false,url);
});

test('the navigation adapter adds only the declared flags and preserves receiver, options, result and native error',async()=>{
 const f=fixture(),options={waitUntil:'domcontentloaded',timeout:60000},token={},calls=[],rows=[],errors=[];
 const page={url:()=>f.page.url,goto(...args){assert.equal(this,page);calls.push(args);return token;}};
 installOffscreenNavigation(page,rows,error=>errors.push(error));
 assert.equal(page.goto(f.requestedUrl,options),token);assert.deepEqual(calls,[[f.page.url,options]]);
 assert.equal(calls[0][1],options);assert.deepEqual(rows,f.navigations);assert.deepEqual(errors,[]);
 assert.equal(page.url(),f.page.url,'Actual URL must not be masked to the driver URL');
 const native=Error('original navigation failure'),failing={goto(){throw native;}};
 installOffscreenNavigation(failing,[],error=>errors.push(error));
 assert.throws(()=>failing.goto(f.requestedUrl),error=>error===native);assert.deepEqual(errors,[]);
});

test('reduced, duplicated, preinstrumented and otherwise changed queries cannot be silently normalized',()=>{
 const f=fixture();assert.equal(isOriginalFullTraceUrl(f.requestedUrl),true);assert.equal(offscreenTraceUrl(f.requestedUrl),f.page.url);
 const inputs=[f.page.url,f.requestedUrl+'&shore=1',f.requestedUrl+'&perfProbe=1',f.requestedUrl+'&profile=1',
  f.requestedUrl+'&renderTrace=1',f.requestedUrl+'&water-check=1',f.requestedUrl+'#changed',
  f.requestedUrl.replace('profile=1&locationPerf=1','locationPerf=1&profile=1')];
 for(const url of inputs){
  assert.throws(()=>offscreenTraceUrl(url),/unchanged original/);
  const calls=[],rows=[],errors=[],page={goto(...args){calls.push(args);return 7;}};
  installOffscreenNavigation(page,rows,error=>errors.push(error));
  assert.equal(page.goto(url),7);assert.deepEqual(calls,[[url]],'Invalid driver navigation must be delegated unchanged with a diagnostic failure');
  assert.deepEqual(rows,[]);assert.equal(errors.length,1);
 }
 for(const url of [f.page.url+'&shore=1',f.page.url+'&renderTrace=1',f.page.url.replace('water-check=1','water-check=0'),f.requestedUrl])
  assert.equal(isOffscreenTraceUrl(url),false,url);
 for(const mutate of [f=>f.navigations=[],f=>f.navigations[0].url=f.requestedUrl,f=>f.navigations[0].requestedUrl=f.page.url,
  f=>f.navigations.push({...f.navigations[0]}),f=>f.page.url=f.requestedUrl]){
  const changed=fixture();mutate(changed);assert.equal(verdict(changed).collectionComplete,false,mutate.toString());
 }
});

test('current trace preserves every historical clock/sample check for its actual full-scene URL',()=>{
 const f=fixture(),original=structuredClone(f),summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);
 // Compare independent synthetic fixtures, never substitute a runtime URL.
 const legacyPage={...f.page,url:'http://127.0.0.1:1234/?profile=1&perfProbe=1'};
 const {offscreenTimeline,...unchangedCoverage}=summary;
 assert.deepEqual(unchangedCoverage,traceSummary(f.trace,f.cpu,legacyPage));assert.deepEqual(summary.errors,[]);
 assert.equal(offscreenTimeline.matchedPasses,2);assert.equal(offscreenTimeline.maximumClockErrorUs,0);
 assert.equal(summary.nativeRide.durationMs,90008);assert.equal(summary.nativeActivity.gpu.durationEvents,1);
 f.cpu.samples=[1,1,1,1,1];f.cpu.timeDeltas=[100_000,600_000,-4,89_900_004,200_000];
 const signed=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);assert.deepEqual(signed.errors,[]);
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
  const f=fixture();mutate(f);const summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);
  assert.ok(summary.errors.length,mutate.toString());assert.equal(verdict(f).collectionComplete,false);
 }
 const f=fixture();f.trace.traceEvents=f.trace.traceEvents.filter(e=>e.cat!=='gpu');
 const summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);assert.equal(summary.nativeActivity.gpu.events,0);
 assert.match(summary.nativeActivity.gpu.limitation,/metadata alone is not coverage/);
});

test('every offscreen pass has exact same-renderer native marks; missing, ambiguous and clock-shifted marks fail closed',()=>{
 const mutations=[
  f=>f.trace.traceEvents=f.trace.traceEvents.filter(event=>event.name!==f.offscreen.evidence.passes[0].startMark),
  f=>f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[0].startMark).pid=3,
  f=>f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[0].endMark).tid=55,
  f=>f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[1].endMark).ts+=1001,
  f=>f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[1].endMark).cat='not-user-timing',
  f=>f.trace.traceEvents.push({...f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[1].startMark),ts:9999}),
  f=>f.trace.traceEvents.push({name:OFFSCREEN_PASS_MARKER_PREFIX+'999:start:unknown',cat:'blink.user_timing',pid:2,tid:9,ts:1234,ph:'R'}),
 ];
 for(const mutate of mutations){
  const f=fixture();mutate(f);const summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);
  assert.ok(summary.errors.some(error=>error.includes('Offscreen pass/native')),mutate.toString());assert.equal(verdict(f).collectionComplete,false);
 }
 const f=fixture(),first=f.trace.traceEvents.find(event=>event.name===f.offscreen.evidence.passes[0].startMark);
 f.trace.traceEvents.push({...first}); // Duplicate representations of the same exact native mark are harmless.
 const summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);
 assert.deepEqual(summary.errors,[]);assert.equal(summary.offscreenTimeline.matchedPasses,2);
 assert.deepEqual(summary.offscreenTimeline.slowestPasses.map(row=>[row.owner,row.cpuSubmissionMs]),[['bridge-mirror',4],['river-height',2]]);
 assert.match(summary.offscreenTimeline.limitation,/does not establish GPU causation/);
});

test('offscreen collection cannot hide missing, dropped, interrupted, unclassified or expanded records',()=>{
 const mutations=[
  f=>f.offscreen.evidence=null,f=>f.offscreen.url=f.requestedUrl,f=>f.offscreen.evidence.url=f.requestedUrl,
  f=>f.offscreen.evidence.stopped=false,f=>f.offscreen.evidence.stopReason='external-stop',
  f=>f.offscreen.evidence.handoff.count=2,f=>f.offscreen.evidence.coverage.bindingStable=false,
  f=>f.offscreen.evidence.counters.drawsDropped=1,f=>f.offscreen.evidence.counters.contextLosses=1,
  f=>f.offscreen.evidence.counters.contextEventsDropped=1,f=>f.offscreen.evidence.counters.bindingChanges=1,
  f=>f.offscreen.evidence.markers[1].trusted=false,f=>f.offscreen.evidence.markers.push({...f.offscreen.evidence.markers[0]}),
  f=>f.offscreen.evidence.passes[0].interrupted='context-changed',f=>f.offscreen.evidence.passes[0].completed=false,
  f=>f.offscreen.evidence.callbacks[0].completed=false,f=>f.offscreen.evidence.callbacks[0].endContextGeneration=1,
  f=>f.offscreen.evidence.passes[0].callbackId=999,f=>f.offscreen.evidence.passes[0].endMs=100000,
  f=>f.offscreen.evidence.passes[0].parentPassId=999,f=>f.offscreen.evidence.passes[0].draws[0].programRef=999,
  f=>f.offscreen.evidence.passes[0].draws[0].completed=false,f=>f.offscreen.evidence.passes[0].draws[0].endMs=1205,
  f=>f.offscreen.evidence.programs[0].truncated=true,f=>f.offscreen.evidence.programs[0].cacheKeyLength++,
  f=>f.offscreen.evidence.programs[0].contextGeneration=1,
  f=>f.offscreen.evidence.passes[0].owner.classified=false,f=>f.offscreen.evidence.passes[0].target=null,
  f=>f.offscreen.evidence.passes[0].draws=[],f=>f.offscreen.evidence.counters.marksEmitted--,
  f=>f.offscreen.evidence.limits.draws=131073,f=>f.offscreen.evidence.limits.passes=24001,
  f=>f.offscreen.evidence.limits.programs=0,f=>f.offscreen.evidence.marks.enabled=false,
  f=>f.offscreen.evidence.mainAssociations.limits.rows=2049,f=>f.offscreen.evidence.mainAssociations.limits.checksPerPass=65,
 ];
 for(const mutate of mutations){
  const f=fixture();mutate(f);assert.ok(validateOffscreenPassEvidence(f.offscreen,f.page).errors.length,mutate.toString());
  assert.equal(verdict(f).collectionComplete,false,mutate.toString());
 }
});

test('optional sampled main associations expose skips and limits without claiming complete main or native-first-use coverage',()=>{
 const f=fixture(),sample=f.offscreen.evidence.mainAssociations;
 sample.skippedCalls=998;sample.droppedRows=4;sample.missingProgramStates=2;
 sample.programsDropped=1;sample.keysTruncated=1;
 const summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen),main=summary.offscreenTimeline.mainAssociations;
 assert.deepEqual(summary.errors,[]);assert.equal(main.skippedCalls,998);assert.equal(main.droppedRows,4);assert.equal(main.missingProgramStates,2);
 assert.equal(main.limits.checksPerPass,64);assert.equal(main.limits.rows,2048);
 assert.equal(main.programsDropped,1);assert.equal(main.keysTruncated,1);
 assert.match(main.limitation,/do not certify complete main coverage or native first use/);
 assert.equal(verdict(f).releaseAcceptance,false);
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
  f=>f.receipts[0].url=f.requestedUrl,f=>f.receipts[1].url=f.receipts[1].url.replace('1234','4321'),
 ];
 for(const mutate of mutations){const f=fixture();mutate(f);const v=verdict(f);assert.equal(v.collectionComplete,false,mutate.toString());assert.equal(v.releaseAcceptance,false);}
 const f=fixture(),summary=offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen);
 assert.equal(offscreenTraceVerdict({...f,summary,pageEvidence:f.page,profileAtKeyup:{...f.report.profile,activeSeconds:900}}).collectionComplete,false);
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
 const root=await mkdtemp(resolve(tmpdir(),'belle-offscreen-trace-stream-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const f=fixture(),path=resolve(root,'trace.json'),bytes=traceBytes(f.trace);await writeFile(path,bytes);
 const result=await summarizeOffscreenTraceFile(path,f.cpu,f.page,f.offscreen);
 assert.deepEqual(result.summary,offscreenTraceSummary(f.trace,f.cpu,f.page,f.offscreen));assert.equal(result.receipt.sha256,sha256(bytes));assert.equal(result.receipt.passes,2);
 for(const broken of [bytes.subarray(0,bytes.length-3),Buffer.from('{"traceEvents":[\n{"ts":NaN}]}')]){
  await writeFile(path,broken);await assert.rejects(summarizeOffscreenTraceFile(path,f.cpu,f.page,f.offscreen),error=>{
   assert.equal(error.traceReceipt.sha256,sha256(broken));assert.equal(error.traceReceipt.completeFile,true);assert.equal(error.traceReceipt.completeDocument,false);return true;
  });assert.deepEqual(await readFile(path),broken);
 }
});

test('current build provenance binds added collectors and rejects changed head, source and browser build',async t=>{
 const root=await mkdtemp(resolve(tmpdir(),'belle-offscreen-trace-source-')),game=resolve(root,'app/game');
 const oldSha=process.env.GITHUB_SHA,oldExpected=process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD;
 t.after(async()=>{if(oldSha===undefined)delete process.env.GITHUB_SHA;else process.env.GITHUB_SHA=oldSha;
  if(oldExpected===undefined)delete process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD;else process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD=oldExpected;
  await rm(root,{recursive:true,force:true});});
 const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 for(const file of new Set([...SUBMISSION_COLLECTOR_FILES,...OFFSCREEN_TRACE_COLLECTORS,'scripts/sustained-ride-profile.mjs'])){
  await mkdir(resolve(game,file,'..'),{recursive:true});await copyFile(new URL('../'+file,import.meta.url),resolve(game,file));
 }
 const timingPath=resolve(root,'app/research/street-detail-stats.json'),timing='{"buildMs":1,"authored":"same"}\n';
 await mkdir(resolve(timingPath,'..'),{recursive:true});await writeFile(timingPath,timing);
 git(['init','-q']);git(['add','.']);git(['-c','user.name=Current trace fixture','-c','user.email=trace@example.invalid','commit','-qm','Fixture','--no-gpg-sign']);
 const head=git(['rev-parse','HEAD']);process.env.GITHUB_SHA=head;process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD=head;
 await writeOffscreenTraceInputs(game);await mkdir(resolve(game,'dist/assets'),{recursive:true});
 await writeFile(resolve(game,'dist/index.html'),'original');await writeFile(resolve(game,'dist/asset-manifest.json'),'{}');await writeFile(resolve(game,'dist/assets/main-fixture.js'),'unchanged application');
 await writeFile(timingPath,'{"buildMs":2,"authored":"same"}\n');
 const receipt=await writeOffscreenTraceReceipt(game);assert.equal(receipt.head,head);assert.equal(receipt.offscreenTrace.collectors.length,OFFSCREEN_TRACE_COLLECTORS.length);
 await assert.rejects(verifyOffscreenTraceReceipt(game,receipt),/checkout must be clean/);await writeFile(timingPath,timing);
 assert.equal((await verifyOffscreenTraceReceipt(game,receipt)).head,head);
 process.env.GITHUB_SHA='2'.repeat(40);await assert.rejects(verifyOffscreenTraceReceipt(game,receipt),/GITHUB_SHA/);process.env.GITHUB_SHA=head;
 process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD='2'.repeat(40);await assert.rejects(verifyOffscreenTraceReceipt(game,receipt),/requested source/);process.env.BELLE_OFFSCREEN_TRACE_EXPECTED_HEAD=head;
 const altered=structuredClone(receipt);altered.offscreenTrace.collectors[0].sha256='0'.repeat(64);await assert.rejects(verifyOffscreenTraceReceipt(game,altered),/collector receipt/);
 const missing=structuredClone(receipt);delete missing.offscreenTrace;await assert.rejects(verifyOffscreenTraceReceipt(game,missing),/trace receipt missing/);
 const wrongBuild=structuredClone(receipt);wrongBuild.buildWorkflowSha='2'.repeat(40);await assert.rejects(verifyOffscreenTraceReceipt(game,wrongBuild),/Build workflow SHA/);
 await writeFile(resolve(game,'dist/index.html'),'different browser bytes');await assert.rejects(verifyOffscreenTraceReceipt(game,receipt),/files/);
 await writeFile(resolve(game,'dist/index.html'),'original');
 const collector=resolve(game,OFFSCREEN_TRACE_COLLECTORS[0]),original=await readFile(collector);await writeFile(collector,Buffer.concat([original,Buffer.from('\n// changed collector\n')]));
 await assert.rejects(offscreenTraceCollectorInventory(game),/actual source commit/);
 await assert.rejects(verifyOffscreenTraceReceipt(game,receipt),/checkout must be clean/);
});

async function observerFixture(t,{deferExport=false,startupFailure=false,cpuStartFailure=false,missingTimeline=false,dataLoss=false,readStream}={}){
 const f=fixture(),root=await mkdtemp(resolve(tmpdir(),'belle-offscreen-trace-observer-')),output=resolve(root,'trace'),events=[],calls=[];
 t.after(()=>rm(root,{recursive:true,force:true}));
 if(startupFailure){
  f.page.markers=[];f.trace.traceEvents=f.trace.traceEvents.filter(event=>!event.name.startsWith(MARKER_PREFIX));
  f.offscreen={url:f.page.url,evidence:null};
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
   if(method==='IO.read')return readStream?readStream({fixture:f,params}):{data:traceBytes(f.trace).toString(),eof:true};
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
  isClosed(){return sourceClosed;} context(){return context;} async addInitScript(callback,args){
   assert.equal(typeof callback,'function');
   if(callback.name==='installPageMarkers')assert.deepEqual(args,{prefix:MARKER_PREFIX});
   else{assert.equal(callback.name,'installOffscreenPassObserver');assert.deepEqual(args,{timelineMarks:true,mainAssociations:true,gpuTimer:true,gpuTimerStride:8});}
  }
  async evaluate(callback){
   assert.equal(sourceClosed,false);const text=callback.toString();
   if(text.includes('__belleNativeTraceEvidence'))return {page:f.page,raw:f.report.profile?JSON.stringify(f.report.profile):''};
   if(text.includes('__belleOffscreenPassEvidence')){events.push('offscreen-pass-snapshot');return f.offscreen;}
   return {url:f.page.url,nowMs:100,timeOriginMs:0,wallTimeMs:100};
  }
  async goto(url,options){
   assert.equal(url,f.page.url,'Only the two declared flags may be added to the actual navigation');assert.equal(options.waitUntil,'domcontentloaded');events.push('native-navigation');
   for(const [file,bytes]of Object.entries(f.bodies))this.emit('response',{url:()=>file==='index.html'?f.page.url:'http://127.0.0.1:1234/'+file,status:()=>200,body:async()=>bytes});
   return token.navigation;
  }
 }
 const page=new Page(),browser={newBrowserCDPSession:async()=>browserSession,async newPage(options){
  if(options===undefined)return {close:async()=>{}};assert.equal(options,pageOptions);return page;
 },async close(){events.push('native-browser-close');browserClosed=true;return token.browserClose;}};
 const chromium={async launch(options){assert.equal(this,chromium);assert.equal(options,launchOptions);return browser;}};
 const observer=await installOffscreenTrace(chromium,{game:root,output,source:f.source,onFailure:()=>{failures++;exitCode=failExit(exitCode);}});
 const launched=await chromium.launch(launchOptions);assert.equal(launched,browser);await launched.newPage();
 const actual=await launched.newPage(pageOptions);assert.equal(actual,page);
 assert.equal(await page.goto(f.requestedUrl,{waitUntil:'domcontentloaded'}),token.navigation);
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
 assert.ok(h.events.indexOf('Profiler.stop')<h.events.indexOf('offscreen-pass-snapshot'));
 assert.ok(h.events.indexOf('offscreen-pass-snapshot')<h.events.indexOf('native-source-close'));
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
 assert.deepEqual(evidence.navigations,h.f.navigations);assert.equal(evidence.pageEvidence.url,h.f.page.url);
 const passBytes=await readFile(resolve(h.output,'offscreen-passes.json'));
 assert.deepEqual(JSON.parse(passBytes),h.f.offscreen);assert.equal(evidence.offscreenReceipt.sha256,sha256(passBytes));
 assert.equal(evidence.offscreenReceipt.bytes,passBytes.length);
 assert.ok(evidence.receipts.some(row=>row.file==='assets/main-fixture.css'&&row.retained.endsWith('.css')));
 assert.equal(h.calls.filter(row=>row.method==='Profiler.stop').length,1);assert.equal(h.calls.filter(row=>row.method==='Tracing.end').length,1);
 const start=h.calls.find(row=>row.method==='Tracing.start');
 assert.deepEqual(start.params,{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',
  traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:262144,includedCategories:[...OFFSCREEN_TRACE_CATEGORIES]}});
 assert.deepEqual(evidence.categories.available,[]);assert.deepEqual(evidence.categories.selected,[...OFFSCREEN_TRACE_CATEGORIES]);
});

test('a stream that overruns its total export deadline retains its raw prefix and original failure',async t=>{
 let now=100;t.mock.method(performance,'now',()=>now);
 const prefix='{"traceEvents":[\n';
 const h=await observerFixture(t,{readStream(){now+=OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS+1;return {data:prefix,eof:false};}});
 await h.page.keyboard.up('w');await h.context.close();const original=await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.ok(evidence.errors.some(error=>error.includes('Timeline export exceeded its total deadline')));
 assert.equal(await readFile(resolve(h.output,'browser-trace.json'),'utf8'),prefix);
 assert.equal(evidence.traceValidation.completeDocument,false);assert.equal(evidence.traceValidation.completeFile,true);
 assert.equal(evidence.traceSha256,sha256(Buffer.from(prefix)));
 assert.deepEqual(evidence.exportLimits,{deadlineMs:180000,maximumBytes:1024*1024*1024});
 assert.equal(OFFSCREEN_TRACE_MAX_BYTES,1024*1024*1024);
 assert.equal(evidence.verdict.collectionComplete,false);assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(h.exitCode,23);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
 assert.ok(h.events.indexOf('native-source-close')<h.events.indexOf('native-browser-close'));
});

test('stream read failure closes the retained raw file and never replaces the original failed report',async t=>{
 let reads=0;const prefix='{"traceEvents":[\n';
 const h=await observerFixture(t,{readStream(){if(reads++)throw Error('native stream read failed');return {data:prefix,eof:false};}});
 await h.page.keyboard.up('w');await h.context.close();const original=await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.ok(evidence.errors.some(error=>error.includes('native stream read failed')));
 assert.equal(await readFile(resolve(h.output,'browser-trace.json'),'utf8'),prefix);assert.equal(evidence.verdict.collectionComplete,false);
 assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(evidence.verdict.releaseAcceptance,false);assert.equal(h.exitCode,23);
 assert.deepEqual(await readFile(resolve(h.output,'original-report.json')),original);
 assert.equal(h.calls.filter(row=>row.method==='IO.close').length,1);
});

test('multiple native stream chunks, including base64 bytes, retain one exact complete trace',async t=>{
 let reads=0;
 const h=await observerFixture(t,{readStream({fixture:f}){
  const bytes=traceBytes(f.trace),split=Math.floor(bytes.length/2);
  return reads++?{data:bytes.subarray(split).toString(),eof:true}:{data:bytes.subarray(0,split).toString('base64'),base64Encoded:true,eof:false};
 }});
 await h.page.keyboard.up('w');await h.context.close();await h.writeOriginal();await h.browser.close();
 const evidence=JSON.parse(await readFile(resolve(h.output,'trace-evidence.json'),'utf8'));
 assert.equal(reads,2);assert.deepEqual(evidence.verdict.errors,[]);assert.equal(evidence.verdict.collectionComplete,true);
 assert.deepEqual(await readFile(resolve(h.output,'browser-trace.json')),traceBytes(h.f.trace));
 assert.equal(evidence.traceSha256,sha256(traceBytes(h.f.trace)));assert.equal(evidence.traceValidation.unchangedBetweenPasses,true);
 assert.equal(h.calls.filter(row=>row.method==='IO.close').length,1);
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
 const read=new Promise(resolve=>{resolveRead=resolve;}),rejected=assert.rejects(drainOffscreenTraceResponses([read]),/source-context close deadline/);
 t.mock.timers.tick(OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS);await rejected;
 resolveRead();await read;
});

test('accepted-read completion after the deadline cannot outrun its pending timer callback',async t=>{
 let now=0,resolveRead;t.mock.method(performance,'now',()=>now);
 const read=new Promise(resolve=>{resolveRead=resolve;}),rejected=assert.rejects(drainOffscreenTraceResponses([read]),/source-context close deadline/);
 now=OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS;resolveRead();await rejected;
});
