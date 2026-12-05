import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {EventEmitter} from 'node:events';
import {resolve} from 'node:path';
import {createWildlifeAllocationSampler,qualifyWildlifeAllocationSources,validateWildlifeAllocationProfile,
 wildlifeAllocationCollection,WILDLIFE_ALLOCATION_FILE,WILDLIFE_ALLOCATION_PARAMETERS,WILDLIFE_ALLOCATION_LIMITS} from './wildlife-allocation-diagnostic.mjs';
import {WILDLIFE_TRACE_LIMITS} from './wildlife-render-diagnostic-support.mjs';

// Synthetic fixtures exercise collection contracts only. They are never
// presented as native measurements, allocation attribution or acceptance.
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const base='http://127.0.0.1:8123',pageUrl=base+'/?profile=manual&wildlife-evidence=1';
const frame=(functionName,url='')=>({functionName,scriptId:url?'9':'0',url,lineNumber:url?5:-1,columnNumber:url?10:-1});
function profile(){return {head:{id:1,selfSize:0,callFrame:frame('(root)'),children:[
 {id:2,selfSize:8,callFrame:frame('animate',base+'/assets/main.js'),children:[
  {id:3,selfSize:16,callFrame:frame('(native or anonymous)'),children:[]}]},
 {id:4,selfSize:32,callFrame:frame('observer without URL'),children:[]}]},
 samples:[{size:16,nodeId:3,ordinal:7},{size:32,nodeId:4,ordinal:3},{size:8,nodeId:2,ordinal:11}],
 nativeExtension:{retained:'This unknown field must survive unchanged'}};}
function sources(){
 const retained=new Map(),browserScripts=[];
 for(const [file,url,text] of [['index.html',pageUrl,'<!doctype html><script src="/assets/main.js"></script>'],
  ['__belle_test_build.json',base+'/__belle_test_build.json','{"profileQuery":"manual"}'],
  ['assets/main.js',base+'/assets/main.js','function animate(){ return new Float32Array(10); }']]){
  const bytes=Buffer.from(text),sha256=digest(bytes),savedAs='browser-source/'+sha256+(file.endsWith('.js')?'.js':file.endsWith('.json')?'.json':'.html');
  retained.set(savedAs,bytes);browserScripts.push({file,url,savedAs,bytes:bytes.length,sha256});
 }
 return {pageUrl,source:{commit:'a'.repeat(40),tree:'b'.repeat(40),indexSha256:browserScripts[0].sha256,manualBuildSha256:browserScripts[1].sha256},
  browserSourceVerified:true,browserScripts,readSource:async file=>retained.get(file),retained};
}
function sampler({nativeProfile=profile(),sendFault,writeFault,limits=WILDLIFE_ALLOCATION_LIMITS}={}){
 const calls=[],files=new Map();let time=0;
 const instance=createWildlifeAllocationSampler({limits,now:()=>++time,timeOriginMs:1000,
  send:async(method,params)=>{calls.push({method,params:structuredClone(params)});if(sendFault)await sendFault(method);
   return method==='HeapProfiler.stopSampling'?{profile:nativeProfile}:{};},
  writeProfile:async(file,bytes)=>{if(writeFault)throw Error(writeFault);files.set(file,Buffer.from(bytes));},
  readProfile:async file=>files.get(file)});
 return {...instance,calls,files};
}
const completeBase=()=>({diagnosticOnly:true,releaseAcceptance:false,collectionComplete:true,checks:{primaryFailurePreserved:true},missing:[]});

test('sampling retains all returned stacks, ordinals and unknown fields with an exact file hash',async()=>{
 const nativeProfile=profile(),s=sampler({nativeProfile});
 await s.start();await s.start();await s.stop();await s.stop();await s.qualifySources(sources());
 assert.deepEqual(s.calls.map(x=>x.method),['HeapProfiler.enable','HeapProfiler.startSampling','HeapProfiler.stopSampling','HeapProfiler.disable']);
 assert.deepEqual(s.calls[1].params,WILDLIFE_ALLOCATION_PARAMETERS);
 assert.equal(s.calls[1].params.includeObjectsCollectedByMajorGC,true);assert.equal(s.calls[1].params.includeObjectsCollectedByMinorGC,true);
 assert.equal(s.calls[1].params.samplingInterval,32768);
 const bytes=s.files.get(WILDLIFE_ALLOCATION_FILE);assert.deepEqual(JSON.parse(bytes),nativeProfile);
 assert.equal(bytes.toString(),JSON.stringify(nativeProfile)+'\n');assert.equal(s.receipt.raw.sha256,digest(bytes));
 assert.equal(s.receipt.raw.receivedSha256,digest(bytes));assert.equal(s.receipt.raw.bytes,bytes.length);assert.equal(s.receipt.raw.verified,true);
 assert.equal(s.receipt.validation.nodes,4);assert.equal(s.receipt.validation.samples,3);assert.equal(s.receipt.validation.sampledBytes,56);
 assert.deepEqual(JSON.parse(bytes).samples.map(x=>x.ordinal),[7,3,11],'Ordinals retain received ordering, without fabricated timestamps');
 assert.equal(s.receipt.complete,true);assert.equal(wildlifeAllocationCollection(completeBase(),s.receipt).collectionComplete,true);
 assert.equal(s.receipt.sources.frameMatches.length,1);assert.deepEqual(s.receipt.sources.unresolvedEmptyUrlNodes.sort(),[1,3,4]);
 assert.deepEqual(s.receipt.sources.sampledStacks,{withMatchedFrame:2,withoutMatchedFrame:1});
 assert.equal(s.receipt.sources.allocationOriginAttributionComplete,false,'Collection completeness never claims complete allocation ownership');
 assert.match(s.receipt.limitations,/no timestamps/);assert.match(s.receipt.limitations,/not an exact allocation census/);
 assert.match(s.receipt.sources.caveat,/not ownership/);assert.match(s.receipt.overhead,/not an acceptance run/);
 assert(s.receipt.commands.every(x=>x.status==='succeeded'&&x.finishedAtMs>x.requestedAtMs));
});

test('malformed complete responses are retained and never accepted as allocation evidence',async()=>{
 const mutations=[p=>delete p.head,p=>delete p.samples,p=>p.head.children[0].id=1,p=>p.head.children[0].selfSize=-1,
  p=>p.head.children[0].callFrame.scriptId=9,p=>p.head.children[0].callFrame.lineNumber=-2,
  p=>p.head.children[0].children=null,p=>p.samples[0].nodeId=999,p=>p.samples[0].size=-1,
  p=>p.samples[1].ordinal=p.samples[0].ordinal,p=>p.samples[0].ordinal=Number.MAX_SAFE_INTEGER+1];
 for(const mutate of mutations){
  const nativeProfile=profile();mutate(nativeProfile);const s=sampler({nativeProfile});
  await s.start();await s.qualifySources(sources());
  assert.deepEqual(JSON.parse(s.files.get(WILDLIFE_ALLOCATION_FILE)),nativeProfile);
  assert.equal(s.receipt.complete,false);assert.equal(s.receipt.raw.retained,true);
  assert.equal(wildlifeAllocationCollection(completeBase(),s.receipt).collectionComplete,false);
  assert(s.receipt.errors.length>0);assert.equal(s.calls.at(-1).method,'HeapProfiler.disable');
 }
 const cyclic=profile();cyclic.head.children.push(cyclic.head);assert.equal(validateWildlifeAllocationProfile(cyclic).complete,false);
 const invalid=profile();invalid.samples[0].size=NaN;assert.equal(validateWildlifeAllocationProfile(invalid).complete,false);
});

test('empty samples and an oversized profile remain explicit failures without silent truncation',async()=>{
 for(const kind of ['empty','oversized']){
  const nativeProfile=profile();if(kind==='empty')nativeProfile.samples=[];
  const s=sampler({nativeProfile,limits:{...WILDLIFE_ALLOCATION_LIMITS,maxProfileBytes:kind==='oversized'?10:32768}});
  await s.start();await s.qualifySources(sources());
  const bytes=s.files.get(WILDLIFE_ALLOCATION_FILE);assert.deepEqual(JSON.parse(bytes),nativeProfile);
  assert.equal(s.receipt.raw.sha256,digest(bytes));assert.equal(s.receipt.complete,false);
  assert.match(s.receipt.errors[0].error,kind==='empty'?/No allocation samples/:/entire received profile was retained without truncation/);
 }
});

test('source qualification verifies exact retained bytes, origin, URL and build identity',async()=>{
 const valid=sources(),qualified=await qualifyWildlifeAllocationSources(profile(),valid);
 assert.equal(qualified.complete,true);assert.equal(qualified.receipts.length,3);
 assert.deepEqual(qualified.source,{...valid.source});
 for(const [kind,change] of [
  ['changed source bytes',s=>s.retained.set(s.browserScripts[2].savedAs,Buffer.from('tampered'))],
  ['unverified browser',s=>s.browserSourceVerified=false],
  ['wrong index',s=>s.source.indexSha256='f'.repeat(64)],
  ['wrong manual marker',s=>s.source.manualBuildSha256='f'.repeat(64)],
  ['missing retained JS',s=>s.browserScripts.pop()],
  ['different script query',s=>s.browserScripts[2].url+='?different=1'],
  ['wrong origin',s=>s.browserScripts[2].url='https://other.invalid/assets/main.js'],
  ['source path mismatch',s=>s.browserScripts[2].file='assets/other.js'],
  ['conflicting hashes',s=>s.browserScripts.push({...s.browserScripts[2],sha256:'f'.repeat(64),savedAs:'browser-source/'+'f'.repeat(64)+'.js'})],
 ]){
  const options=sources();change(options);const result=await qualifyWildlifeAllocationSources(profile(),options);
  assert.equal(result.complete,false,kind);assert(result.errors.length>0,kind);
 }
 for(const url of ['https://other.invalid/foreign.js',base+'/missing.js','evalmachine.<anonymous>']){
  const p=profile();p.head.children[0].callFrame.url=url;
  const result=await qualifyWildlifeAllocationSources(p,sources());assert.equal(result.complete,false);assert.deepEqual(result.unmatchedNamedNodes,[2]);
 }
});

test('raw profile mutation after export fails source qualification without replacing the saved profile',async()=>{
 const s=sampler();await s.start();await s.stop();const hash=s.receipt.raw.sha256;
 s.files.set(WILDLIFE_ALLOCATION_FILE,Buffer.from('{"changed":true}\n'));await s.qualifySources(sources());
 assert.equal(s.receipt.complete,false);assert.equal(s.receipt.raw.verified,false);assert.equal(s.receipt.raw.sha256,hash);
 assert.match(s.receipt.errors[0].error,/changed before source qualification/);
 assert.equal(s.files.get(WILDLIFE_ALLOCATION_FILE).toString(),'{"changed":true}\n');
});

test('CDP start, stop, write and disable failures are bounded incomplete receipts with single cleanup',async()=>{
 for(const method of ['HeapProfiler.enable','HeapProfiler.startSampling','HeapProfiler.stopSampling','HeapProfiler.disable','write']){
  const s=sampler({sendFault:m=>{if(m===method)throw Error('Injected '+method);},writeFault:method==='write'?'Injected write':null});
  await s.start();await s.stop();await s.qualifySources(sources());await s.stop();
  assert.equal(s.receipt.complete,false,method);assert.equal(s.calls.filter(x=>x.method==='HeapProfiler.disable').length,1);
  assert.equal(s.calls.filter(x=>x.method==='HeapProfiler.stopSampling').length,method==='HeapProfiler.enable'||method==='HeapProfiler.startSampling'?0:1);
  assert(s.receipt.errors.some(x=>x.error.includes('Injected '+method)));
  assert.equal(wildlifeAllocationCollection(completeBase(),s.receipt).collectionComplete,false);
  if(method==='write'){assert.equal(s.receipt.raw.retained,false);assert(s.receipt.raw.receivedBytes>0);assert.equal(s.receipt.raw.sha256,null);}
  if(method==='HeapProfiler.disable'){assert(s.files.has(WILDLIFE_ALLOCATION_FILE));assert.equal(s.receipt.raw.verified,true);}
 }
});

test('a timed out start disables sampling and never retries or accepts a late native completion',async()=>{
 let finish;const s=sampler({limits:{...WILDLIFE_ALLOCATION_LIMITS,commandMs:5},
  sendFault:method=>method==='HeapProfiler.startSampling'?new Promise(ok=>{finish=ok;}):undefined});
 await s.start();assert.equal(s.receipt.complete,false);assert.match(s.receipt.errors[0].error,/native completion is unknown/);
 finish();await s.stop();await s.qualifySources(sources());
 assert.equal(s.receipt.complete,false);assert.equal(s.receipt.raw,null);
 assert.deepEqual(s.calls.map(x=>x.method),['HeapProfiler.enable','HeapProfiler.startSampling','HeapProfiler.disable']);
});

test('a missing native profile and a stop before start remain incomplete with no fabricated file',async()=>{
 const files=[],calls=[];
 const s=createWildlifeAllocationSampler({send:async method=>{calls.push(method);return {};},
  writeProfile:async file=>files.push(file),readProfile:async()=>Buffer.alloc(0)});
 await s.start();await s.qualifySources(sources());assert.equal(s.receipt.complete,false);assert.equal(s.receipt.raw,null);
 assert.match(s.receipt.errors[0].error,/returned no profile/);assert.deepEqual(files,[]);assert.equal(calls.at(-1),'HeapProfiler.disable');
 const early=sampler();await early.stop();await early.start();assert.equal(early.receipt.complete,false);assert.deepEqual(early.calls,[]);
 assert(early.receipt.errors.some(x=>/never started/.test(x.error)));assert(early.receipt.errors.some(x=>/already stopped/.test(x.error)));
});

test('allocation completeness can never override primary failure, earlier collection failures or missing data',async()=>{
 const s=sampler();await s.start();await s.qualifySources(sources());
 const failed={...completeBase(),collectionComplete:false,checks:{primaryFailurePreserved:false},missing:['primaryFailurePreserved']};
 const result=wildlifeAllocationCollection(failed,s.receipt);assert.equal(result.collectionComplete,false);assert.deepEqual(result.missing,['primaryFailurePreserved']);
 assert.equal(result.releaseAcceptance,false);assert.equal(result.diagnosticOnly,true);
 for(const mutate of [r=>r.complete=false,r=>r.raw.retained=false,r=>r.raw.verified=false,r=>r.raw.sha256='f'.repeat(64),
  r=>r.raw.bytes=r.raw.receivedBytes=-1,r=>r.validation.complete=false,r=>r.validation.samples=NaN,r=>r.sources.complete=false,
  r=>r.sources.errors.push('unmatched source'),r=>r.parameters.includeObjectsCollectedByMinorGC=false,
  r=>r.parameters.includeObjectsCollectedByMajorGC=false,r=>r.errors.push({error:'incomplete'})]){
  const r=structuredClone(s.receipt);mutate(r);const v=wildlifeAllocationCollection(completeBase(),r);
  assert.equal(v.collectionComplete,false);assert(v.missing.includes('allocationSampling'));assert.equal(v.releaseAcceptance,false);
 }
 assert.equal(wildlifeAllocationCollection(completeBase(),null).collectionComplete,false);
});

const runnerUrl=new URL('./wildlife-render-diagnostic.mjs',import.meta.url);
test('the real cleanup still writes CPU and native trace outputs if allocation cleanup throws',async()=>{
 const runner=await readFile(runnerUrl,'utf8'),begin=runner.indexOf('async function endObservations(){'),end=runner.indexOf('\nasync function settings(){',begin);
 assert(begin>=0&&end>begin);const source=runner.slice(begin,end),events=[],report={},files=new Map(),browserSession=new EventEmitter();
 const cpu={samples:[1,1],startTime:1,endTime:2},allocationSampler={stop:async()=>{events.push('allocation.stop');throw Error('Allocation export failed');}};
 const cdp=async(_session,method)=>{events.push(method);if(method==='Profiler.stop')return {profile:cpu};
  if(method==='Tracing.end')queueMicrotask(()=>browserSession.emit('Tracing.tracingComplete',{stream:'raw',streamCompression:'gzip',dataLossOccurred:false}));return {};};
 const args={allocationSampler,fail:error=>events.push('failure:'+error.message),cpuRecording:true,traceRecording:true,cdp,gameSession:{},
  writeFile:async(file,bytes)=>files.set(file,bytes),resolve,output:'/synthetic',report,digest,browserSession,
  WILDLIFE_TRACE_LIMITS:{...WILDLIFE_TRACE_LIMITS,flushMs:1000},assert,
  collectWildlifeTraceStream:async()=>{events.push('trace.retained');return {complete:true,decoded:{complete:true}};}};
 const run=new Function(...Object.keys(args),source+'\nreturn endObservations;')(...Object.values(args));await run();
 assert.deepEqual(events,['allocation.stop','failure:Allocation export failed','Profiler.stop','Tracing.end','trace.retained']);
 assert.deepEqual(JSON.parse(files.get('/synthetic/renderer.cpuprofile')),cpu);assert.equal(report.traceTransfer.complete,true);
 assert.equal(report.cpu.sha256,digest(files.get('/synthetic/renderer.cpuprofile')));
 await run();assert.equal(events.filter(x=>x==='Profiler.stop').length,1);assert.equal(events.filter(x=>x==='Tracing.end').length,1);
});

test('the actual input loop remains 90 seconds and allocation export is excluded from its hold receipt',async()=>{
 const runner=await readFile(runnerUrl,'utf8'),begin=runner.indexOf(' await allocationSampler.start();'),end=runner.indexOf('\n // Stop sampling before menu/report serialization',begin);
 assert(begin>=0&&end>begin);const source=runner.slice(begin,end),report={},events=[];let time=0;
 const allocationSampler={start:async()=>events.push('sample-start'),stop:async()=>{events.push('sample-stop');time+=5000;}};
 const page={keyboard:{down:async key=>events.push('down:'+key),up:async key=>events.push('up:'+key)},
  waitForTimeout:async ms=>{time+=ms;},evaluate:async()=>{events.push('page-evidence');return {synthetic:true};}};
 await new Function('allocationSampler','page','performance','WILDLIFE_TRACE_LIMITS','report','return (async()=>{'+source+'})();')(
  allocationSampler,page,{now:()=>time},WILDLIFE_TRACE_LIMITS,report);
 assert.equal(WILDLIFE_TRACE_LIMITS.durationMs,90000);assert.deepEqual(report.hold,{wallMs:90000,reassertions:200});
 assert.equal(events[0],'sample-start');assert.equal(events[1],'down:w');assert.deepEqual(events.slice(-3),['up:w','sample-stop','page-evidence']);
 assert.equal(time,95000);assert.match(runner,/allocation-export postlude latency/);
 assert.match(runner,/report\.browserScripts\.push\(\{file:name,url:response\.url\(\)/);
 assert.doesNotMatch(await readFile(new URL('./wildlife-allocation-diagnostic.mjs',import.meta.url),'utf8'),/HeapProfiler\.(?:collectGarbage|takeHeapSnapshot)/);
});

test('the runner keeps its original primary hash guard and reports mutation as a failure',async()=>{
 const runner=await readFile(runnerUrl,'utf8'),statement=runner.split('\n').find(line=>line.startsWith(' if(primaryBytes)try{'));
 assert(statement);const original=Buffer.from('{"passed":false,"p95":138.8}\n');
 for(const changed of [false,true]){
  const report={primary:{passed:false}},errors=[],bytes=changed?Buffer.from('{"passed":true}\n'):original;
  await new Function('primaryBytes','readFile','resolve','game','motion','digest','report','fail','assert','return (async()=>{'+statement+'})();')(
   original,async()=>bytes,resolve,'/synthetic','reduce',digest,report,error=>errors.push(error),assert);
  assert.equal(report.primary.passed,false);assert.deepEqual(original,Buffer.from('{"passed":false,"p95":138.8}\n'));
  if(changed){assert.equal(report.primary.unchanged,undefined);assert.match(errors[0].message,/Primary failure report was modified/);}
  else{assert.equal(report.primary.unchanged,true);assert.deepEqual(errors,[]);}
 }
});
