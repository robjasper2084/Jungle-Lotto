import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WILDLIFE_TRACE_PREFIX,WILDLIFE_TRACE_LIMITS,createWildlifeTraceAccumulator,summarizeWildlifeTrace,wildlifeDiagnosticCollection} from './wildlife-render-diagnostic-support.mjs';

// Synthetic fixtures test evidence validation only. They are never exported
// as native observations or substituted into either browser harness.
function fixture(){
 const labels=['profile-start-click','first-w-keydown','w-keyup'],times=[100,200,90200];
 const page={markers:labels.map((label,i)=>({label,atMs:times[i]})),errors:[],droppedMarkers:0};
 const events=[
  {ph:'M',name:'process_name',pid:1,args:{name:'Browser'}},
  {ph:'M',name:'process_name',pid:2,args:{name:'Renderer'}},
  {ph:'M',name:'process_name',pid:3,args:{name:'GPU Process'}},
  {ph:'M',name:'thread_name',pid:2,tid:20,args:{name:'CrRendererMain'}},
  ...labels.map((label,i)=>({ph:'I',cat:'blink.user_timing',name:WILDLIFE_TRACE_PREFIX+label,ts:times[i]*1000+1000000,pid:2,tid:20})),
  {ph:'X',cat:'devtools.timeline',name:'FunctionCall',ts:1300000,dur:70000,pid:2,tid:20},
  {ph:'X',cat:'toplevel',name:'RunTask',ts:1400000,dur:2000,pid:1,tid:10},
  {ph:'X',cat:'gpu',name:'Native GPU-process task',ts:1500000,dur:4000,pid:3,tid:30},
 ];
 const cpu={startTime:1000000,endTime:92000000,nodes:[{id:1}],samples:[1,1,1,1],timeDeltas:[100000,200000,89000000,1000000]};
 return {page,events,cpu};
}
function summary(f){const a=createWildlifeTraceAccumulator(f.page,f.cpu);f.events.forEach(a.index);a.begin();f.events.forEach(a.observe);return a.finish();}

test('native task attribution uses the actual marked renderer and retains CPU timing caveats',()=>{
 const s=summary(fixture());assert.deepEqual(s.errors,[]);assert.equal(s.nativeRide.durationMs,90000);
 assert.equal(s.gameRendererPid,2);assert.equal(s.gameRendererTid,20);assert.equal(s.rendererTimelineEvents,1);
 assert.equal(s.activity.browser.durationEvents,1);assert.equal(s.activity.gpu.durationEvents,1);
 assert.equal(s.activity.gpu.maximumTaskDurationUs,4000);assert.equal(s.cpuCoverage.rideSamples,2);
 assert.equal(s.releaseAcceptance,false);assert.match(s.caveat,/not GPU execution/);
});

test('process metadata alone never becomes GPU work or complete clock coverage',()=>{
 const f=fixture();f.events=f.events.filter(x=>x.cat!=='gpu'&&!x.name.endsWith('w-keyup'));
 const s=summary(f);assert.equal(s.activity.gpu.events,0);assert(s.errors.some(x=>/marker|clock|CPU/.test(x)));
 assert.equal(s.nativeRide,null);
});

test('CPU sample gaps and negative deltas are retained, and uncovered native windows fail collection',()=>{
 const f=fixture();f.cpu.timeDeltas=[100000,-10000,100000,50000];
 const s=summary(f);assert.equal(s.cpuCoverage.negativeDeltas,1);
 assert(s.errors.includes('CPU call-stack samples do not cover the trusted input window'));
});

test('streamed trace validates and hashes all original bytes across both passes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wildlife-trace-test-'));
 try{
  const f=fixture(),file=join(dir,'trace.json');
  const bytes=Buffer.from('{"traceEvents":[\n'+f.events.map(x=>JSON.stringify(x)).join(',\n')+'\n]}\n');
  await writeFile(file,bytes);const r=await summarizeWildlifeTrace(file,f.page,f.cpu);
  assert.equal(r.receipt.bytes,bytes.length);assert.equal(r.receipt.events,f.events.length);
  assert.equal(r.receipt.completeDocument,true);assert.equal(r.receipt.unchangedBetweenPasses,true);
  assert.equal(r.receipt.passes,2);assert.deepEqual(r.summary.errors,[]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

function collected(){
 const settings={quality:'high',effectiveQuality:'high',cap:60,pixelRatio:1,adaptiveScale:1,diagnosticReduction:false,world:{performanceDiagnostic:false}};
 return {sourceVerified:true,browserSourceVerified:true,primary:{passed:false,unchanged:true},renderer:{renderer:'ANGLE Metal Renderer: Apple',width:2560,height:1440},errors:[],
  profile:{viewport:[2560,1440,1],settingsAtStart:settings,settings,stopReason:'manual',activeSeconds:90,frames:900,sampledFrames:900,invalidSamples:0,invalidMetricSamples:0,
   renderDiagnostics:{profiledCallbacks:900},submissionDiagnostics:{profiledCallbacks:900},loopDiagnostics:{status:'available'},metrics:{frameMs:{p95:150}},over250ms:4},
  pageEvidence:{input:{wDown:201,wUp:1,untrustedMovement:0,windowBlurs:0,hiddenTransitions:0}},
  traceComplete:{dataLossOccurred:false},trace:{receipt:{completeDocument:true,unchangedBetweenPasses:true},summary:summary(fixture())}};
}
test('a fully collected diagnostic never approves performance or changes the primary failure',()=>{
 const r=collected(),v=wildlifeDiagnosticCollection(r);assert.equal(v.collectionComplete,true);
 assert.equal(v.releaseAcceptance,false);assert.equal(v.diagnosticOnly,true);assert.equal(r.primary.passed,false);
 assert.equal(r.profile.metrics.frameMs.p95,150);assert.equal(r.profile.over250ms,4);
 r.profile.metrics.frameMs.p95=1;r.profile.over250ms=0;
 assert.equal(wildlifeDiagnosticCollection(r).releaseAcceptance,false);
});
test('quality, raw-data loss, missing process activity and primary-report integrity fail closed',()=>{
 for(const [field,mutate] of [
  ['fullHigh',r=>{r.profile.settings={...r.profile.settings,quality:'smooth'};}],
  ['rawTrace',r=>{r.traceComplete.dataLossOccurred=true;}],
  ['gpuProcessActivity',r=>{r.trace.summary.activity.gpu.events=0;}],
  ['primaryFailurePreserved',r=>{r.primary.unchanged=false;}],
  ['instrumentedReport',r=>{r.profile.loopDiagnostics.status='unavailable';}],
 ]){const r=collected();mutate(r);const v=wildlifeDiagnosticCollection(r);assert.equal(v.collectionComplete,false);assert(v.missing.includes(field));assert.equal(v.releaseAcceptance,false);}
});
test('supplemental runner and CI preserve native High, original failure and bounded capture contracts',async()=>{
 const runner=await readFile(new URL('./wildlife-render-diagnostic.mjs',import.meta.url),'utf8');
 const workflow=await readFile(new URL('../../../../../../.github/workflows/belle-wildlife-evidence.yml',import.meta.url),'utf8');
 assert.match(runner,/profile=manual&wildlife-evidence=1/);assert.match(runner,/headless:false/);assert.match(runner,/--use-angle=metal/);
 assert.match(runner,/assert\.equal\(primary\.passed,false/);assert.match(runner,/browser-trace\.partial\.json/);
 assert.match(runner,/maxBytes/);assert.match(runner,/readMs/);assert.match(runner,/flushMs/);
 assert.doesNotMatch(runner,/requestAnimationFrame|setAnimationLoop|perfProbe=1|selectOption\(['"]smooth/);
 assert.match(workflow,/failure\(\) && steps\.wildlife\.outcome == 'failure'/);
 assert.match(workflow,/id: wildlife\s+timeout-minutes: 35/);assert.doesNotMatch(workflow,/continue-on-error/);
 assert.equal(WILDLIFE_TRACE_LIMITS.durationMs,90000);assert(WILDLIFE_TRACE_LIMITS.maxBytes<=384*1024*1024);
 assert(WILDLIFE_TRACE_LIMITS.flushMs<=60000);assert(WILDLIFE_TRACE_LIMITS.readMs<=60000);
});
