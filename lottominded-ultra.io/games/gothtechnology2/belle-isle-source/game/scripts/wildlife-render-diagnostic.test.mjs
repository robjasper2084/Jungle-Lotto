import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WILDLIFE_TRACE_PREFIX,WILDLIFE_TRACE_LIMITS,createWildlifeTraceAccumulator,summarizeWildlifeTrace,wildlifeDiagnosticCollection,validateWildlifeManualMarker,wildlifeManualProfileBuildMatches} from './wildlife-render-diagnostic-support.mjs';
import {createRideProfileBuildReader,parseRideProfileBuildMarker} from '../src/belle/rideProfileBuild.ts';
import {createCoopStaticServer} from './coop-static-server.mjs';
import {gzipSync} from 'node:zlib';
import {collectWildlifeTraceStream} from './wildlife-trace-transfer.mjs';
import {SharedGeometryValidationProbe} from '../src/belle/sharedGeometryValidationDiagnostics.ts';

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

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
function traceBytes(unicodeBoundary=false){
 const f=fixture(),prefix='{"traceEvents":[\n'+f.events.map(x=>JSON.stringify(x)).join(',\n');
 if(!unicodeBoundary)return Buffer.from(prefix+'\n]}\n');
 const eventPrefix=prefix+',\n{"ph":"X","cat":"gpu","pid":3,"tid":30,"ts":1500000,"dur":1,"name":"';
 // A three-byte character crosses both the decode write and scanner read
 // boundary. The exact bytes, not a reserialized JSON equivalent, must survive.
 return Buffer.from(eventPrefix+'x'.repeat(1024*1024-1-Buffer.byteLength(eventPrefix))+'雪🦌'+'y'.repeat(1024*1024)+'"}\n]}\n');
}
async function transfer(dir,bytes,{step=17,limits={},readFault,now}={}){
 let offset=0,closed=0,reads=0;
 const result=collectWildlifeTraceStream({output:dir,limits:{...WILDLIFE_TRACE_LIMITS,...limits},now,
  read:async({size,timeoutMs})=>{assert.equal(size,1024*1024);assert(timeoutMs>0&&timeoutMs<=15000);reads++;
   if(readFault&&reads>1)throw Error(readFault);
   const chunk=bytes.subarray(offset,Math.min(bytes.length,offset+step));offset+=chunk.length;
   return {data:chunk.toString('base64'),base64Encoded:true,eof:offset===bytes.length};},
  close:async()=>{closed++;}});
 try{return await result;}finally{assert.equal(closed,1,'Every CDP stream is closed exactly once');}
}
test('gzip trace transport retains exact compressed and UTF-8 JSON bytes across bounded chunks',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wildlife-gzip-test-'));
 try{
  const bytes=traceBytes(true),gzip=gzipSync(bytes),r=await transfer(dir,gzip),f=fixture();
  assert.equal(r.complete,true);assert.equal(r.eof,true);assert.equal(r.partialFile,null);
  assert.equal(r.bytes,gzip.length);assert.equal(r.sha256,sha256(gzip));
  assert.deepEqual(await readFile(join(dir,r.file)),gzip);
  assert.equal(r.decoded.complete,true);assert.equal(r.decoded.bytes,bytes.length);assert.equal(r.decoded.sha256,sha256(bytes));
  assert.deepEqual(await readFile(join(dir,r.decoded.file)),bytes);
  const summary=await summarizeWildlifeTrace(join(dir,r.decoded.file),f.page,f.cpu);
  assert.equal(summary.receipt.sha256,r.decoded.sha256);assert.equal(summary.receipt.bytes,bytes.length);
  assert.equal(summary.receipt.events,f.events.length+1);assert.deepEqual(summary.summary.errors,[]);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('truncated and corrupt gzip streams preserve raw and decoded partial evidence without becoming complete',async()=>{
 const gzip=gzipSync(traceBytes());
 for(const kind of ['truncated','corrupt']){
  const dir=await mkdtemp(join(tmpdir(),'wildlife-gzip-invalid-'));
  try{
   const invalid=kind==='truncated'?gzip.subarray(0,-7):Buffer.from(gzip);if(kind==='corrupt')invalid[invalid.length-5]^=0xff;
   await assert.rejects(transfer(dir,invalid),error=>{
    assert.equal(error.traceTransfer.complete,false);assert.equal(error.traceTransfer.eof,true);
    assert.equal(error.traceTransfer.decoded.complete,false);assert.equal(error.traceTransfer.sha256,sha256(invalid));return true;
   });
   assert.deepEqual(await readFile(join(dir,'browser-trace.json.gz')),invalid);
   await assert.rejects(readFile(join(dir,'browser-trace.json')),/ENOENT/);
   await readFile(join(dir,'browser-trace.partial.json'));
  }finally{await rm(dir,{recursive:true,force:true});}
 }
});
test('compressed and decoded byte bounds fail closed and hash only the retained exact prefix',async()=>{
 const bytes=traceBytes(true),gzip=gzipSync(bytes);
 for(const kind of ['compressed','decoded']){
  const dir=await mkdtemp(join(tmpdir(),'wildlife-gzip-bound-'));let receipt;
  try{
   const limits=kind==='compressed'?{maxBytes:34}:{maxDecodedBytes:1024*1024+1};
   await assert.rejects(transfer(dir,gzip,{limits}),error=>{receipt=error.traceTransfer;assert.equal(receipt.complete,false);return /bounded artifact size/.test(error.message);});
   if(kind==='compressed'){
    const stored=await readFile(join(dir,receipt.partialFile));assert.deepEqual(stored,gzip.subarray(0,34));
    assert.equal(receipt.bytes,34);assert.equal(receipt.sha256,sha256(stored));assert.equal(receipt.eof,false);
   }else{
    const stored=await readFile(join(dir,receipt.decoded.partialFile));assert(stored.length>0&&stored.length<=limits.maxDecodedBytes);
    assert.deepEqual(stored,bytes.subarray(0,stored.length));assert.equal(receipt.decoded.sha256,sha256(stored));
    assert.equal(receipt.sha256,sha256(gzip));assert.equal(receipt.decoded.complete,false);
   }
   await assert.rejects(readFile(join(dir,'browser-trace.json')),/ENOENT/);
  }finally{await rm(dir,{recursive:true,force:true});}
 }
});
test('a failed CDP read retains its compressed prefix and closes the stream without decoding',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wildlife-gzip-read-')),gzip=gzipSync(traceBytes());
 try{
  await assert.rejects(transfer(dir,gzip,{readFault:'Native read deadline exceeded'}),error=>{
   assert.match(error.message,/deadline/);assert.equal(error.traceTransfer.bytes,17);assert.equal(error.traceTransfer.eof,false);
   assert.equal(error.traceTransfer.sha256,sha256(gzip.subarray(0,17)));assert.equal(error.traceTransfer.complete,false);return true;
  });
  assert.deepEqual(await readFile(join(dir,'browser-trace.partial.json.gz')),gzip.subarray(0,17));
  await assert.rejects(readFile(join(dir,'browser-trace.json')),/ENOENT/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('decode deadline rejects both a stalled stream and a late final operation',async t=>{
 const bytes=traceBytes(),gzip=gzipSync(bytes),originalTimer=globalThis.setTimeout;
 for(const kind of ['waiting','final']){
  const dir=await mkdtemp(join(tmpdir(),'wildlife-gzip-deadline-'));let calls=0;
  try{
   if(kind==='waiting')t.mock.method(globalThis,'setTimeout',(callback,ms)=>{
    assert.equal(ms,WILDLIFE_TRACE_LIMITS.readMs);
    // Expire the real helper's timer before the first read yields. The fake
    // clock remains at zero, so a per-chunk clock check alone cannot pass.
    queueMicrotask(callback);return originalTimer(()=>{},ms);
   });
   const now=kind==='waiting'?()=>0:()=>++calls<5?0:WILDLIFE_TRACE_LIMITS.readMs+1;
   await assert.rejects(transfer(dir,gzip,{step:gzip.length,now}),error=>{
    assert.match(error.message,/decode exceeded its bounded deadline/);assert.equal(error.traceTransfer.complete,false);
    assert.equal(error.traceTransfer.decoded.complete,false);assert.equal(error.traceTransfer.sha256,sha256(gzip));return true;
   });
   assert.deepEqual(await readFile(join(dir,'browser-trace.json.gz')),gzip);
   await assert.rejects(readFile(join(dir,'browser-trace.json')),/ENOENT/);
   if(kind==='final')assert.deepEqual(await readFile(join(dir,'browser-trace.partial.json')),bytes);
  }finally{t.mock.restoreAll();await rm(dir,{recursive:true,force:true});}
 }
});

function collected(){
 const settings={quality:'high',effectiveQuality:'high',cap:60,pixelRatio:1,adaptiveScale:1,diagnosticReduction:false,world:{performanceDiagnostic:false}};
 const source={commit:'a'.repeat(40),indexSha256:'b'.repeat(64)};
 source.manualBuild={version:1,repository:'robjasper2084/Jungle-Lotto',...source,buildId:'wildlife-native-'+source.commit,builtAt:'2026-12-04T12:00:00.000Z',profileQuery:'manual'};
 const build={status:'available',source:'same-origin build marker',marker:source.manualBuild};
 return {source,sourceVerified:true,browserSourceVerified:true,primary:{passed:false,unchanged:true},renderer:{renderer:'ANGLE Metal Renderer: Apple',width:2560,height:1440},errors:[],
  profile:{buildAtStart:structuredClone(build),build:structuredClone(build),viewport:[2560,1440,1],settingsAtStart:settings,settings,stopReason:'manual',activeSeconds:90,frames:900,sampledFrames:900,invalidSamples:0,invalidMetricSamples:0,
   renderDiagnostics:{profiledCallbacks:900},submissionDiagnostics:{profiledCallbacks:900},loopDiagnostics:{status:'available'},metrics:{frameMs:{p95:150}},over250ms:4},
  pageEvidence:{input:{wDown:201,wUp:1,untrustedMovement:0,windowBlurs:0,hiddenTransitions:0}},
  traceComplete:{dataLossOccurred:false,streamCompression:'gzip'},traceTransfer:{complete:true,decoded:{complete:true,bytes:100,sha256:'c'.repeat(64)}},
  trace:{receipt:{bytes:100,sha256:'c'.repeat(64),completeDocument:true,unchangedBetweenPasses:true},summary:summary(fixture())}};
}
test('a fully collected diagnostic never approves performance or changes the primary failure',()=>{
 const r=collected(),v=wildlifeDiagnosticCollection(r);assert.equal(v.collectionComplete,true);
 assert.equal(v.releaseAcceptance,false);assert.equal(v.diagnosticOnly,true);assert.equal(r.primary.passed,false);
 assert.equal(r.profile.metrics.frameMs.p95,150);assert.equal(r.profile.over250ms,4);
 r.profile.metrics.frameMs.p95=1;r.profile.over250ms=0;
 assert.equal(wildlifeDiagnosticCollection(r).releaseAcceptance,false);
});
test('requested validation attribution requires complete bounded observations without rewriting older reports',()=>{
 const older=collected();assert.equal(wildlifeDiagnosticCollection(older).collectionComplete,true);
 assert.equal('sharedGeometryValidation' in wildlifeDiagnosticCollection(older).checks,false);
 const report=collected();report.requestedObservers=['shared-geometry-validation-v1'];
 assert.equal(wildlifeDiagnosticCollection(report).checks.sharedGeometryValidation,false);
 let time=0;const probe=new SharedGeometryValidationProbe({active:true},()=>++time,1);probe.startCapture();
 for(let i=0;i<2;i++){
  const token=probe.beginAttempt({},i?'shadow':'color');
  probe.validate(token,()=>{probe.range(token,'first',()=>({start:0,count:6}));return null;});
  probe.range(token,'second',()=>({start:i,count:6}));probe.finishAttempt(token,false);
 }
 const valid=probe.stopCapture();assert.equal(valid.truncatedEntries,1);assert.equal(valid.shadow.differentRanges,1);
 report.profile.sharedGeometryValidation=valid;assert.equal(wildlifeDiagnosticCollection(report).collectionComplete,true);
 for(const change of [x=>{x.running=true;},x=>{x.complete=false;},x=>{x.captureStarted=false;},x=>{x.observerErrors++;},
  x=>{x.droppedAttempts++;},x=>{x.invalidObservations++;},x=>{x.lateCompletions++;},x=>{x.color.validation.wallMs=NaN;},
  x=>{x.color.validation.calls++;},x=>{x.color.validationPasses++;},x=>{x.shadow.equalRanges++;},x=>{x.color.validation.invalidDurations++;},
  x=>{x.truncatedEntries++;},x=>{x.entries.push(x.entries[0]);},x=>{x.entries[0].entryId=0;}]){
  report.profile.sharedGeometryValidation=structuredClone(valid);change(report.profile.sharedGeometryValidation);
  const result=wildlifeDiagnosticCollection(report);assert.equal(result.collectionComplete,false);assert(result.missing.includes('sharedGeometryValidation'));
  assert.equal(result.releaseAcceptance,false);assert.equal(report.primary.passed,false);
 }
});
test('quality, raw-data loss, missing process activity and primary-report integrity fail closed',()=>{
 for(const [field,mutate] of [
  ['fullHigh',r=>{r.profile.settings={...r.profile.settings,quality:'smooth'};}],
  ['rawTrace',r=>{r.traceComplete.dataLossOccurred=true;}],
  ['rawTrace',r=>{r.traceTransfer.complete=false;}],
  ['rawTrace',r=>{r.traceTransfer.decoded.sha256='d'.repeat(64);}],
  ['gpuProcessActivity',r=>{r.trace.summary.activity.gpu.events=0;}],
  ['primaryFailurePreserved',r=>{r.primary.unchanged=false;}],
  ['instrumentedReport',r=>{r.profile.loopDiagnostics.status='unavailable';}],
  ['manualBuildAtStart',r=>{r.profile.buildAtStart.status='unavailable';}],
  ['manualBuildAtFinish',r=>{r.profile.build.marker.indexSha256='c'.repeat(64);}],
 ]){const r=collected();mutate(r);const v=wildlifeDiagnosticCollection(r);assert.equal(v.collectionComplete,false);assert(v.missing.includes(field));assert.equal(v.releaseAcceptance,false);}
});
test('workflow manual marker is served unchanged and accepted by the actual game provenance reader',async()=>{
 const workflow=await readFile(new URL('../../../../../../.github/workflows/belle-wildlife-evidence.yml',import.meta.url),'utf8');
 const statement=workflow.match(/writeFileSync\('dist\/__belle_test_build\.json',[\s\S]*?;/)?.[0];
 assert(statement,'The real workflow must create the manual reader endpoint');
 const dir=await mkdtemp(join(tmpdir(),'wildlife-manual-build-'));let server;
 try{
  await mkdir(join(dir,'dist'));const index=Buffer.from('<!doctype html><title>Provenance fixture</title>');
  await writeFile(join(dir,'dist/index.html'),index);
  const source={commit:'a'.repeat(40),indexSha256:createHash('sha256').update(index).digest('hex')};
  // Execute the actual workflow write, substituting only the temporary output
  // directory and fixture checkout/index identity. No marker reimplementation.
  new Function('writeFileSync','commit','indexSha256',statement)((name,bytes)=>writeFileSync(join(dir,name),bytes),source.commit,source.indexSha256);
  const markerBytes=await readFile(join(dir,'dist/__belle_test_build.json'));
  const marker=JSON.parse(markerBytes);assert.deepEqual(parseRideProfileBuildMarker(marker),marker);
  assert.deepEqual(validateWildlifeManualMarker(marker,source),marker);source.manualBuild=marker;
  server=createCoopStaticServer(join(dir,'dist'));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+server.address().port,requests=[];
  const fetcher=(url,options)=>{requests.push(url);return fetch(base+url,options);};
  const read=createRideProfileBuildReader('manual',fetcher);
  for(let i=0;i<100&&read().status==='pending';i++)await delay(10);
  assert.deepEqual(requests,['/__belle_test_build.json']);assert.equal(read().status,'available');
  assert.deepEqual(read().marker,marker);assert.equal(wildlifeManualProfileBuildMatches(read(),source),true);
  const received=await fetch(base+'/__belle_test_build.json');assert.equal(received.status,200);
  assert.deepEqual(Buffer.from(await received.arrayBuffer()),markerBytes);
  for(const field of ['version','repository','commit','buildId','builtAt','indexSha256','profileQuery']){
   const missing={...marker};delete missing[field];assert.equal(validateWildlifeManualMarker(missing,source),null,field);
  }
  for(const changed of [{commit:'c'.repeat(40)},{indexSha256:'d'.repeat(64)},{builtAt:'2026-12-03T12:00:00.000Z'}])
   assert.equal(wildlifeManualProfileBuildMatches({...read(),marker:{...marker,...changed}},source),false);
  await rm(join(dir,'dist/__belle_test_build.json'));
  const absent=createRideProfileBuildReader('manual',fetcher);
  for(let i=0;i<100&&absent().status==='pending';i++)await delay(10);
  assert.equal(absent().status,'unavailable');assert.equal(wildlifeManualProfileBuildMatches(absent(),source),false);
  assert.equal((await fetch(base+'/__belle_test_build.json')).status,404,'Missing markers retain real404s');
 }finally{if(server)await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
});
test('supplemental runner and CI preserve native High, original failure and bounded capture contracts',async()=>{
 const runner=await readFile(new URL('./wildlife-render-diagnostic.mjs',import.meta.url),'utf8');
 const transfer=await readFile(new URL('./wildlife-trace-transfer.mjs',import.meta.url),'utf8');
 const workflow=await readFile(new URL('../../../../../../.github/workflows/belle-wildlife-evidence.yml',import.meta.url),'utf8');
 assert.match(runner,/profile=manual&wildlife-evidence=1/);assert.match(runner,/headless:false/);assert.match(runner,/--use-angle=metal/);
 assert.match(runner,/assert\.equal\(primary\.passed,false/);assert.match(transfer,/browser-trace\.partial\.json/);
 assert.match(transfer,/maxBytes/);assert.match(transfer,/maxDecodedBytes/);assert.match(transfer,/readMs/);assert.match(runner,/flushMs/);
 assert.match(runner,/streamCompression:'gzip'/);assert.match(runner,/collectWildlifeTraceStream/);
 assert.match(runner,/wildlifeManualProfileBuildMatches\(report\.profile\.buildAtStart,report\.source\)/);
 assert.match(runner,/wildlifeManualProfileBuildMatches\(report\.profile\.build,report\.source\)/);
 assert.match(runner,/requestedObservers:\['shared-geometry-validation-v1'\]/);
 assert.match(runner,/response\.status\(\)>=400/);assert.doesNotMatch(runner,/page\.route|route\.fulfill/);
 assert.doesNotMatch(runner,/requestAnimationFrame|setAnimationLoop|perfProbe=1|selectOption\(['"]smooth/);
 assert.match(workflow,/failure\(\) && steps\.wildlife\.outcome == 'failure'/);
 assert.match(workflow,/id: wildlife\s+timeout-minutes: 35/);assert.doesNotMatch(workflow,/continue-on-error/);
 assert.equal(WILDLIFE_TRACE_LIMITS.durationMs,90000);assert(WILDLIFE_TRACE_LIMITS.maxBytes<=384*1024*1024);
 assert.equal(WILDLIFE_TRACE_LIMITS.maxDecodedBytes,1024*1024*1024);
 assert(WILDLIFE_TRACE_LIMITS.flushMs<=60000);assert(WILDLIFE_TRACE_LIMITS.readMs<=60000);
});
