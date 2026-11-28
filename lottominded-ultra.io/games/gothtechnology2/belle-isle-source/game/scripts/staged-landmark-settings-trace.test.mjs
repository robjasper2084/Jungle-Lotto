import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {EventEmitter} from 'node:events';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {installSettingsPageEvidence} from './staged-landmark-settings-trace-page.mjs';
import {installSettingsTrace,assertSettingsPageBinding,retainCpuStopPromise,summarizeSettingsTraceFile} from './staged-landmark-settings-trace.mjs';
import {createSettingsTraceAccumulator,SETTINGS_MARKER_PREFIX,SETTINGS_TRACE_CATEGORIES,SETTINGS_TRACE_LIMITS,settingsSha256,settingsCausalPassed} from './staged-landmark-settings-trace-contract.mjs';
import {projectSettingsDriver,projectIndependentStopDriver,verifySettingsSourceRows,verifySettingsBuildMode,settingsTreeHash,settingsCommitParents,reverseSettingsTree,SETTINGS_SOURCE_PARENT,SETTINGS_PARENT_MANIFEST_BLOB} from './staged-landmark-settings-trace-source.mjs';
import {summarizeTraceSource} from './settings-trace-vendor/pr294/sustained-trace-json.mjs';
import './settings-trace-vendor/pr294/identity.test.mjs';
import './settings-trace-vendor/pr294/supervisor.test.mjs';

const clone=x=>structuredClone(x),tick=()=>new Promise(resolve=>setImmediate(resolve));
const until=async predicate=>{for(let i=0;i<1000;i++){if(predicate())return;await tick();}throw Error('Synthetic operation did not settle');};
const readEventually=async file=>{for(let i=0;i<1000;i++){try{return await readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}await tick();}throw Error('Synthetic raw archive was not written: '+file);};
const collectedReceipt=async out=>{
 for(let i=0;i<1000;i++){
  try{const r=JSON.parse(await readFile(join(out,'settings-causal/receipt.json'),'utf8'));
   if(r.status==='collected-awaiting-original-verdict'&&Number.isFinite(r.collectedBeforeOriginalEndHostMs))return r;
   if(r.status==='unavailable'||r.status==='failed')throw Error('Synthetic collection failed before the expected positive boundary: '+JSON.stringify(r.errors));
  }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  await tick();
 }
 throw Error('Synthetic collection did not finish within the local harness bound');
};
function traceFixture(){
 const markers=[{label:'window-start',atMs:1000,detail:null},{label:'quality-change',atMs:1005,detail:{trusted:true,value:'smooth'}},{label:'context-lost',atMs:1015,detail:{trusted:true}},{label:'window-end',atMs:1020,detail:null}];
 const page={url:'http://127.0.0.1:9000/?profile=1',ended:true,markers,errors:[],dropped:0};
 const trace=[{ph:'M',name:'process_name',pid:11,args:{name:'Renderer'}},{ph:'M',name:'process_name',pid:12,args:{name:'GPU Process'}},
  ...markers.map(m=>({ph:'I',cat:'blink.user_timing',name:SETTINGS_MARKER_PREFIX+m.label,ts:m.atMs*1000,pid:11,tid:10})),
  {ph:'X',cat:'devtools.timeline',name:'FunctionCall',pid:11,tid:10,ts:999900,dur:20200,tdur:1200},
  {ph:'X',cat:'toplevel',name:'GpuTask',pid:12,tid:20,ts:1000100,dur:19000,tdur:300}];
 const cpu={startTime:999000,endTime:1024000,nodes:[{id:1,callFrame:{functionName:'main',url:'http://127.0.0.1:9000/assets/main.js',lineNumber:0,columnNumber:0}}],samples:[1,1,1,1,1,1,1],timeDeltas:[1000,4000,-2,4002,5000,6000,3000]};
 return {page,trace,cpu};
}
function summarize(f){const a=createSettingsTraceAccumulator(f.cpu,f.page,{ownedGpuPid:12});for(const e of f.trace)a.index(e);a.beginCoverage();for(const e of f.trace)a.observe(e);return a.finish();}

test('settings page observes trusted quality/loss markers, never invokes graphics and removes only its listeners',()=>{
 let at=1000;const listeners=new Map(),marks=[];const document={addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:(n,f)=>{if(listeners.get(n)===f)listeners.delete(n);}};
 const realm=vm.createContext({location:{hostname:'127.0.0.1',pathname:'/',search:'?profile=1',href:'http://127.0.0.1:9000/?profile=1'},URLSearchParams,document,innerWidth:390,innerHeight:844,devicePixelRatio:1,Date,
  performance:{timeOrigin:100000,now:()=>at,mark:name=>marks.push({name,startTime:at}),getEntriesByName:name=>marks.filter(x=>x.name===name)}});
 vm.runInContext('('+installSettingsPageEvidence.toString()+')({enabled:true})',realm);const api=realm.__belleSettingsCausalEvidence;
 assert.equal(api.start().markers.length,1);at=1005;listeners.get('change')({isTrusted:false,target:{id:'quality',value:'smooth'}});assert.equal(api.read().markers.length,1);
 listeners.get('change')({isTrusted:true,target:{id:'quality',value:'smooth'}});at=1015;listeners.get('webglcontextlost')({isTrusted:true,target:{id:'other'}});assert.equal(api.read().markers.length,2);
 listeners.get('webglcontextlost')({isTrusted:true,target:{id:'game'}});at=1020;const ended=api.stop();assert.equal(ended.markers.length,4);assert.equal(listeners.size,0);assert.equal(ended.ended,true);assert.deepEqual([...ended.errors],[]);
});

test('unarmed page cancellation removes listeners without a fake end marker or recovery',()=>{
 const listeners=new Map(),realm=vm.createContext({location:{hostname:'127.0.0.1',pathname:'/',search:'?profile=1',href:'http://127.0.0.1:9000/?profile=1'},URLSearchParams,
  document:{addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:(n,f)=>{if(listeners.get(n)===f)listeners.delete(n);}},performance:{timeOrigin:0,now:()=>1,mark(){throw Error('Unexpected marker');}},innerWidth:390,innerHeight:844,devicePixelRatio:1,Date});
 vm.runInContext('('+installSettingsPageEvidence.toString()+')({enabled:true})',realm);const r=realm.__belleSettingsCausalEvidence.cancel();assert.equal(listeners.size,0);assert.equal(r.markers.length,0);assert.equal(r.active,false);
});

test('actual settings clock mapping preserves every signed CPU delta and separates wall/thread durations',async()=>{
 const f=traceFixture(),s=summarize(f);assert.deepEqual(s.errors,[]);assert.equal(s.cpu.samples,7);assert.equal(s.cpu.negativeDeltas,1);assert.equal(s.cpu.minimumRawDeltaUs,-2);assert.equal(s.cpu.settingsSamples,6);assert.equal(s.renderer.maximumWallUs,20200);assert.equal(s.renderer.maximumThreadUs,1200);assert.equal(s.gpu.maximumWallUs,19000);assert.equal(s.gpu.maximumThreadUs,300);
 const bytes=Buffer.from(JSON.stringify({traceEvents:f.trace}));const stream=async function*(){for(let i=0;i<bytes.length;i+=7)yield bytes.subarray(i,i+7);};
 const replay=await summarizeTraceSource(stream,f.cpu,f.page,{createAccumulator:createSettingsTraceAccumulator,ownedGpuPid:12});assert.deepEqual(replay.summary,s);assert.equal(replay.receipt.passes,2);assert.equal(replay.sha256,settingsSha256(bytes));
});

test('settings clock rejects metadata lookalikes, malformed loss times and mismatched loss offsets',()=>{
 for(const mutate of [f=>f.trace.find(x=>x.name===SETTINGS_MARKER_PREFIX+'window-start').ph='M',f=>delete f.trace.find(x=>x.name===SETTINGS_MARKER_PREFIX+'quality-change').ph,
  f=>f.page.markers.find(x=>x.label==='context-lost').atMs=NaN,f=>f.page.markers.find(x=>x.label==='context-lost').atMs=1010,
  f=>f.page.markers.find(x=>x.label==='context-lost').atMs=900,f=>f.trace.find(x=>x.name===SETTINGS_MARKER_PREFIX+'context-lost').pid=99]){
  const f=traceFixture();mutate(f);assert(summarize(f).errors.length>0,'Mutated marker was accepted');
 }
});

test('settings coverage rejects pre-window CPU samples, zero-duration renderer metadata and unrelated GPU activity',()=>{
 for(const mutate of [f=>f.cpu.timeDeltas=f.cpu.timeDeltas.map(()=>1),f=>f.cpu.samples[3]=99,f=>f.cpu.timeDeltas[2]=NaN,
  f=>f.trace.find(x=>x.name==='FunctionCall').dur=0,f=>f.trace.find(x=>x.name==='FunctionCall').ts=980000,
  f=>f.trace.find(x=>x.name==='GpuTask').pid=99]){const f=traceFixture();mutate(f);assert(summarize(f).errors.length>0);}
});

test('raw CPU archival remains attached to a later original response without changing the earlier timeout verdict',async()=>{
 let resolve,archived;const native=new Promise(yes=>{resolve=yes;}),profile={nodes:[],samples:[1],timeDeltas:[-3]};
 const retained=retainCpuStopPromise(native,async value=>{archived=clone(value);});
 const verdict=await Promise.race([retained.then(()=>true),Promise.resolve(false)]);assert.equal(verdict,false);
 resolve({profile});await retained;assert.deepEqual(archived,profile);assert.equal(verdict,false);
 const reason=Error('Original rejection');await assert.rejects(retainCpuStopPromise(Promise.reject(reason),()=>{throw Error('Unexpected archive');}),e=>e===reason);
});

function pageObjects(){
 const browser=new EventEmitter(),context={},page=new EventEmitter();browser.contexts=()=>[context];context.browser=()=>browser;context.pages=()=>[page];page.context=()=>context;page.isClosed=()=>false;page.viewportSize=()=>({width:390,height:844});page.url=()=> 'http://127.0.0.1:9000/?profile=1';
 const target={targetInfo:{type:'page',targetId:'owned-target',browserContextId:'owned-context',url:page.url()}};return {browser,context,page,target};
}
test('actual comparison page binding rejects foreign pages, contexts, targets and desktop/options changes',()=>{
 const f=pageObjects();assert.equal(assertSettingsPageBinding(f).onePage,true);
 for(const mutate of [f=>f.context.browser=()=>({}),f=>f.browser.contexts=()=>[f.context,{}],f=>f.context.pages=()=>[f.page,{}],f=>f.page.viewportSize=()=>({width:1280,height:800}),f=>f.target.targetInfo.url='http://127.0.0.1:9001/?profile=1',f=>f.target.targetInfo.type='worker']){const f=pageObjects();mutate(f);assert.throws(()=>assertSettingsPageBinding(f));}
});

async function lifecycleFixture({mode='default',browserSessionGate,traceStartGate,verifySourceGate,cpuStopGate,ioRead,withholdTraceCompletion=false,scriptBodyGate,readTraceStream,pageEndError,pageEndGate}={}){
 const out=await mkdtemp('/tmp/settings-causal-synthetic-'),f=pageObjects(),fixture=traceFixture(),calls=[],signals=[],timers=new Map();let time=0,next=0,child;
 const inventory={processInfo:[{type:'browser',id:301},{type:'GPU',id:304}]};
 const identity={ids:{browser:301,gpu:304},uid:501,browser:{executable:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'},gpu:{executable:'/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Versions/158/Helpers/Google Chrome Helper (GPU).app/Contents/MacOS/Google Chrome Helper (GPU)'}};
 // This synthetic fixture maps the trace GPU PID to the same explicit identity.
 fixture.trace.find(x=>x.args?.name==='GPU Process').pid=304;fixture.trace.find(x=>x.name==='GpuTask').pid=304;
 const session=new EventEmitter();session.send=async(method,args)=>{
  calls.push({method,args,hostMs:time});
  if(method==='Browser.getVersion')return {product:'Chrome/158.0.8127.89'};
  if(method==='SystemInfo.getProcessInfo')return clone(inventory);
  if(method==='Tracing.start'&&traceStartGate)return traceStartGate;
  if(method==='Tracing.end'){if(!withholdTraceCompletion)queueMicrotask(()=>session.emit('Tracing.tracingComplete',{stream:'trace-one',dataLossOccurred:false}));return {};}
  if(method==='IO.read')return ioRead?ioRead(args):{data:JSON.stringify({traceEvents:fixture.trace}),eof:true};
  return {};
 };
 const client={send:async(method,args)=>{calls.push({method,args,hostMs:time});if(method==='Target.getTargetInfo')return clone(f.target);if(method==='Profiler.stop')return cpuStopGate??{profile:clone(fixture.cpu)};return {};}};
 f.browser.newBrowserCDPSession=()=>browserSessionGate??Promise.resolve(session);
 f.page.evaluate=async fn=>{const text=String(fn);if(text.includes('.start()'))return {...clone(fixture.page),active:true,ended:false,markers:[clone(fixture.page.markers[0])]};if(text.includes('.stop()')){calls.push({method:'page-end-marker',hostMs:time});if(pageEndError)throw pageEndError;return pageEndGate??clone(fixture.page);}if(text.includes('.cancel()'))return {ended:true};throw Error('Unexpected page evaluation');};
 const source={head:'a'.repeat(40),tree:'b'.repeat(40)},script=Buffer.from('export const example=1;'),build={sourceSha:source.head,sourceTree:source.tree,compiled:[{file:'assets/main.js',bytes:script.length,sha256:settingsSha256(script)}]};
 const controller=installSettingsTrace({...f,client,out,mode,game:'/synthetic',source,build},{platform:'darwin',now:()=>time,wall:()=>1795895000000+time,
  setTimer:(fn,ms)=>{const id=++next;timers.set(id,{fn,at:time+ms});return id;},clearTimer:id=>timers.delete(id),verifySource:()=>verifySourceGate??Promise.resolve({synthetic:true}),inspect:async()=>clone(identity),readTraceStream,
  launch:()=>{child=new EventEmitter();child.connected=true;child.pid=990;child.send=(message,cb)=>{signals.push(message);if(message.type==='start')queueMicrotask(()=>child.emit('message',{kind:'sample-start',sample:{command:'/usr/bin/sample',args:['304','50','10','-f',join(out,'settings-causal/owned-gpu/sample.txt')],startMs:0,startUnixMs:1795895000000},samplerPid:991}));cb?.();};child.unref=()=>{};child.channel={unref(){}};return child;}});
 f.page.emit('response',{url:()=>f.page.url().replace('/?profile=1','/assets/main.js'),status:()=>200,body:async()=>scriptBodyGate??script});
 const advance=ms=>{time+=ms;for(const [id,row]of [...timers])if(row.at<=time){timers.delete(id);row.fn();}};
 const original=()=>({layout:'phone',mode,passed:false,errors:['Original90second fresh-frame timeout'],phase:'aquarium-travel-to-entrance',endStateDiagnostic:{browser:{liveness:{lifecycle:[{type:'webglcontextlost',atMs:1015}]}}}});
 const completeSample=async(advanceMs=50000)=>{advance(advanceMs);await mkdir(join(out,'settings-causal/owned-gpu'),{recursive:true});await writeFile(join(out,'settings-causal/owned-gpu/sample.txt'),'Process: Google Chrome Helper (GPU) [304]\nParent Process: Google Chrome [301]\nCall graph:\nBinary Images:\n');child.emit('message',{kind:'sample-close',exit:{code:0,signal:null}});child.emit('message',{kind:'finished',receipt:{status:'completed',errors:[],exit:{code:0,signal:null}}});};
 return {...f,controller,session,client,calls,signals,advance,completeSample,out,original,fixture,script,child:()=>child};
}

test('synthetic settings capture completes before original boundary and preserves the failed original verdict',async()=>{
 const f=await lifecycleFixture();assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();
 await collectedReceipt(f.out);
 const original=f.original(),before=clone(original),r=f.controller.snapshotAndStop(original);assert.equal(r.passed,true,JSON.stringify(r.errors));assert.equal(r.status,'complete');assert.deepEqual(original,before);assert.equal(r.originalVerdict.passed,false);assert.equal(r.summary.cpu.negativeDeltas,1);assert.equal(r.nativeSample.identity.pid,304);
 assert.equal(f.calls.filter(x=>x.method==='Tracing.start').length,1);assert.equal(f.calls.filter(x=>x.method==='Profiler.start').length,1);assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,1);
 assert.deepEqual(f.calls.find(x=>x.method==='Tracing.start').args.traceConfig.includedCategories,SETTINGS_TRACE_CATEGORIES);
 assert.equal(f.page.listenerCount('response'),0);assert.equal(f.browser.listenerCount('disconnected'),0);assert.equal(f.session.listenerCount('Tracing.tracingComplete'),0);
 const report={...original,settingsCausalDiagnostic:r};assert.equal(settingsCausalPassed(report),true);assert.equal(report.passed,false);
 assert.equal(r.originalLossWindowComparison.rows[0].signedOriginalMinusCausalMs,0);assert.match(r.originalLossWindowComparison.qualification,/not exact event timestamp identity/);
 assert.match(r.stop.completionBoundScope,/both local analysis passes/);
 assert.equal(r.stop.trigger,'fixed-observation-window');assert.equal(r.observationWindow.requestedMs,50000);assert.equal(r.observationWindow.timerFiredHostMs-r.observationWindow.startedHostMs,50000);
});

test('independent50second timer archives raw CPU and trace while native sampler is still processing symbols, without accepting incomplete GPU data',async()=>{
 const f=await lifecycleFixture();assert.equal(await f.controller.armBeforeConfigure(),true);f.advance(50000);await until(()=>f.calls.some(x=>x.method==='Profiler.stop'));await readEventually(join(f.out,'settings-causal/renderer.cpuprofile.receipt.json'));await until(()=>f.calls.some(x=>x.method==='IO.close'));for(let i=0;i<50;i++)await tick();
 // Reproduce the retained #298 timing relationship: a little under2seconds of
 // original-mode life remain after50seconds, and no GPU sample-close yet.
 f.advance(1951.840958);const original=f.original(),before=clone(original),r=f.controller.snapshotAndStop(original);assert.equal(r.passed,false);assert.equal(r.stop.trigger,'fixed-observation-window');assert.equal(r.sampleClosedObservedHostMs,undefined);assert.equal(r.cpu.bytes,(await readFile(join(f.out,'settings-causal/renderer.cpuprofile'))).length);assert.equal(r.traceStreams[0].complete,true);assert.deepEqual(original,before);
 assert.equal(f.calls.find(x=>x.method==='Profiler.stop').hostMs,50000);assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,1);assert.equal(f.calls.filter(x=>x.method==='Tracing.end').length,1);assert(f.signals.some(x=>x.type==='stop'&&x.reason==='original-end-before-teardown'));
 const frozen=JSON.stringify(r);await f.completeSample(0);for(let i=0;i<25;i++)await tick();assert.equal(JSON.stringify(f.controller.snapshotAndStop(original)),frozen);
});

test('early native sampler failure does not stop or extend the independent settings window and cannot qualify a pass',async()=>{
 const f=await lifecycleFixture();assert.equal(await f.controller.armBeforeConfigure(),true);f.advance(1000);f.child().emit('message',{kind:'sample-close',exit:{code:2,signal:null}});f.child().emit('message',{kind:'finished',receipt:{status:'unavailable',errors:['Original native sample failure'],exit:{code:2,signal:null}}});for(let i=0;i<10;i++)await tick();assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,0);
 f.advance(49000);await until(()=>f.calls.some(x=>x.method==='Profiler.stop'));await readEventually(join(f.out,'settings-causal/renderer.cpuprofile.receipt.json'));for(let i=0;i<50;i++)await tick();const r=f.controller.snapshotAndStop(f.original());assert.equal(r.passed,false);assert.equal(r.stop.trigger,'fixed-observation-window');assert.equal(r.observationWindow.timerFiredHostMs,50000);assert(r.errors.some(x=>x.where==='native sample'));assert.equal(f.calls.filter(x=>x.method==='Tracing.end').length,1);
});

test('end-marker rejection still stops and archives the owned raw domains while retaining a failed clock contract',async()=>{
 const markerError=Error('Renderer did not return the end marker'),f=await lifecycleFixture({pageEndError:markerError});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await readEventually(join(f.out,'settings-causal/renderer.cpuprofile.receipt.json'));await until(()=>f.calls.some(x=>x.method==='IO.close'));for(let i=0;i<50;i++)await tick();const r=f.controller.snapshotAndStop(f.original());assert.equal(r.passed,false);assert(r.errors.some(x=>x.where==='settings end marker'));assert.equal(r.pageEnd,undefined);assert.equal(r.traceStreams[0].complete,true);assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,1);assert.equal(f.calls.filter(x=>x.method==='Tracing.end').length,1);assert.deepEqual(JSON.parse(await readFile(join(f.out,'settings-causal/renderer.cpuprofile'))),f.fixture.cpu);
});

test('end-marker timeout retains the15second operation bound and still attempts raw stop within the existing60second completion bound',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({pageEndGate:gate});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await until(()=>f.calls.some(x=>x.method==='page-end-marker'));assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,0);f.advance(15000);await until(()=>f.calls.some(x=>x.method==='Profiler.stop'));await readEventually(join(f.out,'settings-causal/renderer.cpuprofile.receipt.json'));for(let i=0;i<50;i++)await tick();const r=f.controller.snapshotAndStop(f.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.stop.completionDeadlineHostMs-r.stop.requestedHostMs,60000);assert.equal(f.calls.find(x=>x.method==='Profiler.stop').hostMs,65000);assert(r.errors.some(x=>x.where==='settings end marker'&&x.message.includes('15000ms')));release(f.fixture.page);for(let i=0;i<20;i++)await tick();assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);
});

test('the staged phone uses the same bounded collector and must independently pass its own diagnostic',async()=>{
 const f=await lifecycleFixture({mode:'staged'});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await collectedReceipt(f.out);const r=f.controller.snapshotAndStop(f.original());assert.equal(r.mode,'staged');assert.equal(r.passed,true,JSON.stringify(r.errors));assert.equal(settingsCausalPassed({...f.original(),settingsCausalDiagnostic:r}),true);
 assert.equal(settingsCausalPassed({...f.original(),settingsCausalDiagnostic:{status:'not-requested-for-this-mode'}}),false);assert.equal(settingsCausalPassed({...f.original(),settingsCausalDiagnostic:{...r,mode:'default'}}),false);assert.equal(SETTINGS_TRACE_LIMITS.observationMs,50000);
 assert.equal(settingsCausalPassed({...f.original(),mode:'unknown',settingsCausalDiagnostic:{...r,mode:'unknown'}}),false);
});

test('early original end synchronously freezes failure, cancels setup and never starts a late sample',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({browserSessionGate:gate});const arm=f.controller.armBeforeConfigure();
 const r=f.controller.snapshotAndStop(f.original());assert.equal(r.passed,false);assert.equal(r.status,'failed');assert.equal(await arm,false);const frozen=JSON.stringify(r);
 release(f.session);for(let i=0;i<25;i++)await tick();assert.equal(f.child(),undefined);assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);assert.equal(f.session.listenerCount('Tracing.tracingComplete'),0);
});

test('five-second additive setup failure stops a late-started trace on the same owned session and leaves original actions free',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({traceStartGate:gate});const arm=f.controller.armBeforeConfigure();await until(()=>f.calls.some(x=>x.method==='Tracing.start'));f.advance(5000);assert.equal(await arm,false);assert.equal(f.child(),undefined);
 release({});for(let i=0;i<50;i++)await tick();assert.equal(f.calls.filter(x=>x.method==='Tracing.end').length,1);assert.equal(f.calls.filter(x=>x.method==='Profiler.start').length,0);
 const r=f.controller.snapshotAndStop(f.original());assert.equal(r.passed,false);assert(r.errors.some(x=>x.where==='settings setup barrier'));
});

test('original end during sampling requests owned supervisor stop before teardown without extra waits or false completion',async()=>{
 const f=await lifecycleFixture();assert.equal(await f.controller.armBeforeConfigure(),true);const r=f.controller.snapshotAndStop(f.original());assert.equal(r.passed,false);assert(f.signals.some(x=>x.type==='stop'&&x.reason==='original-end-before-teardown'));assert.equal(r.pageListenerCancellation.completion,'not-awaited-at-original-boundary');
 const before=JSON.stringify(r);await f.completeSample();for(let i=0;i<25;i++)await tick();assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),before);
 const profile=JSON.parse(await readEventually(join(f.out,'settings-causal/renderer-late-1.cpuprofile')));assert.deepEqual(profile,f.fixture.cpu);assert.equal(f.calls.filter(x=>x.method==='Profiler.stop').length,1);assert.equal(f.calls.filter(x=>x.method==='IO.read').length,0);
});

test('a Profiler.stop response after both operation timeout and original end is archived in full without revising the failure',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({cpuStopGate:gate});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await until(()=>f.calls.some(x=>x.method==='Profiler.stop'));f.advance(15000);for(let i=0;i<25;i++)await tick();
 const r=f.controller.snapshotAndStop(f.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.pendingAtOriginalBoundary.cpuStopArchives,1);release({profile:f.fixture.cpu});
 const receipt=JSON.parse(await readEventually(join(f.out,'settings-causal/renderer-late-1.cpuprofile.receipt.json'))),raw=await readFile(join(f.out,'settings-causal/renderer-late-1.cpuprofile'));
 assert.deepEqual(JSON.parse(raw),f.fixture.cpu);assert.equal(receipt.sha256,settingsSha256(raw));assert.equal(receipt.receivedAfterOriginalBoundary,true);assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);
});

test('a pending IO.read archives its entire late returned chunk after original end, with no further reads or late pass',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({ioRead:()=>gate});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await until(()=>f.calls.some(x=>x.method==='IO.read'));
 const r=f.controller.snapshotAndStop(f.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.pendingAtOriginalBoundary.traceReadArchives,1);
 const bytes=Buffer.from(JSON.stringify({traceEvents:f.fixture.trace}));release({data:bytes.toString('base64'),base64Encoded:true,eof:true});for(let i=0;i<50;i++)await tick();
 const receipt=JSON.parse(await readEventually(join(f.out,'settings-causal/browser-trace.json.late-chunk-1.receipt.json'))),raw=await readFile(join(f.out,'settings-causal/browser-trace.json'));
 assert.deepEqual(raw,bytes);assert.equal(receipt.sha256,settingsSha256(bytes));assert.equal(receipt.receivedAfterOriginalBoundary,true);assert.equal(receipt.acceptedForCompletion,false);assert.equal(f.calls.filter(x=>x.method==='IO.read').length,1);assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);
});

test('the unchanged60second bound covers raw drain after a timely tracingComplete, not only arrival of that event',async()=>{
 const releases=[],f=await lifecycleFixture({ioRead:()=>new Promise(yes=>releases.push(yes))});assert.equal(await f.controller.armBeforeConfigure(),true);await f.completeSample();await until(()=>releases.length===1);
 const bytes=Buffer.from(JSON.stringify({traceEvents:f.fixture.trace})),parts=Array.from({length:5},(_,i)=>bytes.subarray(Math.floor(i*bytes.length/5),Math.floor((i+1)*bytes.length/5)));
 for(let i=0;i<4;i++){f.advance(14000);releases[i]({data:parts[i].toString('base64'),base64Encoded:true,eof:false});await until(()=>releases.length===i+2);}
 f.advance(4000);for(let i=0;i<25;i++)await tick();const r=f.controller.snapshotAndStop(f.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.traceCompletions[0].withinDeadline,true);assert(r.errors.some(x=>x.where==='trace completion deadline'));assert.equal(r.stop.deadlineExpiredHostMs-r.stop.requestedHostMs,60000);
 releases[4]({data:parts[4].toString('base64'),base64Encoded:true,eof:true});await readEventually(join(f.out,'settings-causal/browser-trace.json.late-chunk-5.receipt.json'));assert.deepEqual(await readFile(join(f.out,'settings-causal/browser-trace.json')),bytes);assert.equal(f.calls.filter(x=>x.method==='IO.read').length,5);assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);
});

test('duplicate and late trace completions remain failures, with no new stream read after the diagnostic deadline',async()=>{
 const duplicate=await lifecycleFixture();assert.equal(await duplicate.controller.armBeforeConfigure(),true);await duplicate.completeSample();await until(()=>duplicate.calls.some(x=>x.method==='IO.read'));
 duplicate.session.emit('Tracing.tracingComplete',{stream:'trace-extra',dataLossOccurred:false});for(let i=0;i<100;i++)await tick();const d=duplicate.controller.snapshotAndStop(duplicate.original());assert.equal(d.passed,false);assert.equal(d.traceCompletions.length,2);assert(d.errors.some(x=>x.where==='trace completion'));
 const late=await lifecycleFixture({withholdTraceCompletion:true});assert.equal(await late.controller.armBeforeConfigure(),true);await late.completeSample();await until(()=>late.calls.some(x=>x.method==='Tracing.end'));late.advance(60001);for(let i=0;i<25;i++)await tick();
 late.session.emit('Tracing.tracingComplete',{stream:'late-stream',dataLossOccurred:false});const r=late.controller.snapshotAndStop(late.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.traceCompletions[0].withinDeadline,false);assert.equal(late.calls.filter(x=>x.method==='IO.read').length,0);
 late.session.emit('Tracing.tracingComplete',{stream:'outside-original-window',dataLossOccurred:false});assert.equal(JSON.stringify(late.controller.snapshotAndStop(late.original())),frozen);assert.equal(late.session.listenerCount('Tracing.tracingComplete'),0);
});

test('a source body returned after original end cannot become qualified browser coverage or revise the frozen diagnostic',async()=>{
 let release;const gate=new Promise(yes=>{release=yes;}),f=await lifecycleFixture({scriptBodyGate:gate});assert.equal(await f.controller.armBeforeConfigure(),true);const r=f.controller.snapshotAndStop(f.original()),frozen=JSON.stringify(r);assert.equal(r.passed,false);assert.equal(r.pendingAtOriginalBoundary.scriptResponses,1);
 release(f.script);for(let i=0;i<25;i++)await tick();assert.deepEqual(r.scriptReceipts,[]);assert.equal(JSON.stringify(f.controller.snapshotAndStop(f.original())),frozen);assert.equal(f.page.listenerCount('response'),0);
});

test('first and second local analysis passes abort their file readers at the original boundary without rewriting raw bytes',async()=>{
 const fixture=traceFixture(),bytes=Buffer.from(JSON.stringify({traceEvents:[...fixture.trace,...Array.from({length:40000},(_,i)=>({ph:'I',cat:'toplevel',name:'retained-extra-event',pid:22,tid:33,ts:2000000+i}))]})),out=await mkdtemp('/tmp/settings-causal-analysis-'),file=join(out,'raw.json');await writeFile(file,bytes);const digest=settingsSha256(bytes);
 for(const abortPhase of ['index','observe']){
  const abort=new AbortController(),streams=[];let boundary=false;
  const readStream=(path,options)=>{const stream=createReadStream(path,options),row={stream,bytes:0};stream.on('data',bytes=>{row.bytes+=bytes.length;});streams.push(row);return stream;};
  await assert.rejects(summarizeSettingsTraceFile(file,fixture.cpu,fixture.page,{signal:abort.signal,ownedGpuPid:12,assertActive:phase=>{if(phase===abortPhase&&!boundary){boundary=true;abort.abort(Error('Original boundary'));}}},readStream),/Original boundary|aborted|Trace stream validation failed/);
  for(let i=0;i<10;i++)await tick();assert.equal(boundary,true);assert.equal(streams.length,abortPhase==='index'?1:2);assert(streams.at(-1).bytes<bytes.length,'Reader drained the entire raw file after cancellation');assert(streams.every(x=>x.stream.destroyed));assert.equal(settingsSha256(await readFile(file)),digest);
 }
});

test('settings driver projection preserves every original #295 action, timeout, second mode and verdict byte',async()=>{
 const source=await readFile(new URL('./staged-landmark-native-comparison.mjs',import.meta.url),'utf8');projectIndependentStopDriver(source);projectSettingsDriver(source);
 for(const [a,b]of [['timeout:90_000','timeout:90_001'],['await configure();','await configure();await configure();'],['MODE_BUDGET=32*60_000','MODE_BUDGET=33*60_000'],['||!result.settingsCausalCollectionPassed','']]){
  assert(source.includes(a),'Mutation anchor missing');assert.throws(()=>projectSettingsDriver(source.replace(a,b)));
 }
});

test('depth-one Git keeps the raw sole-parent header while history traversal is unavailable, and exact tree hashing agrees with Git',async()=>{
 const cwd=await mkdtemp('/tmp/settings-causal-shallow-'),git=(args,input)=>execFileSync('git',args,{cwd,input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();git(['init','-q']);
 const nested=[{mode:'100644',type:'blob',sha:'1'.repeat(40),path:'inner/a.js'},{mode:'100755',type:'blob',sha:'2'.repeat(40),path:'inner/z.sh'}];
 const inner=git(['mktree','--missing'],'100644 blob '+'1'.repeat(40)+'\ta.js\n100755 blob '+'2'.repeat(40)+'\tz.sh\n');
 const tree=git(['mktree','--missing'],'040000 tree '+inner+'\tinner\n120000 blob '+'3'.repeat(40)+'\tinner-link\n160000 commit '+'4'.repeat(40)+'\tmodule\n');
 const leaves=[...nested,{mode:'120000',type:'blob',sha:'3'.repeat(40),path:'inner-link'},{mode:'160000',type:'commit',sha:'4'.repeat(40),path:'module'}];assert.equal(settingsTreeHash(leaves),tree);
 const raw='tree '+tree+'\nparent '+SETTINGS_SOURCE_PARENT.head+'\nauthor Diagnostic Fixture <fixture@example.invalid> 1 +0000\ncommitter Diagnostic Fixture <fixture@example.invalid> 1 +0000\n\nOnly a local synthetic commit\n';
 const head=git(['hash-object','-w','-t','commit','--stdin'],raw);git(['update-ref','HEAD',head]);await writeFile(join(cwd,'.git/shallow'),head+'\n');
 assert.throws(()=>git(['rev-parse','--verify','HEAD^']));assert.equal(git(['rev-list','--parents','-n','1','HEAD']),head);assert.deepEqual(settingsCommitParents(git(['cat-file','-p','HEAD']),tree),[SETTINGS_SOURCE_PARENT.head]);
 assert.throws(()=>settingsCommitParents(raw.replace(SETTINGS_SOURCE_PARENT.head,'a'.repeat(40)),tree));assert.throws(()=>settingsCommitParents(raw.replace('\nauthor','\nparent '+'b'.repeat(40)+'\nauthor'),tree));
});

test('reverse projection detects unknown changed, added, removed or mode-altered leaves without a parent checkout',()=>{
 const before=[{path:'app/scene.ts',mode:'100644',type:'blob',sha:'1'.repeat(40)},{path:'scripts/driver.mjs',mode:'100644',type:'blob',sha:'2'.repeat(40)},{path:'scripts/review.json',mode:'100644',type:'blob',sha:SETTINGS_PARENT_MANIFEST_BLOB}],parentTree=settingsTreeHash(before);
 const manifest={selfPath:'scripts/review.json',files:[{path:'scripts/driver.mjs',status:'M',beforeGitBlob:'2'.repeat(40)},{path:'scripts/collector.mjs',status:'A'}]};
 const current=[before[0],{...before[1],sha:'3'.repeat(40)},{path:'scripts/collector.mjs',mode:'100644',type:'blob',sha:'4'.repeat(40)},{path:manifest.selfPath,mode:'100644',type:'blob',sha:'5'.repeat(40)}];
 assert.equal(reverseSettingsTree(current,manifest).parentTree,parentTree);
 for(const mutate of [x=>x[0].sha='9'.repeat(40),x=>x.push({path:'unknown.js',mode:'100644',type:'blob',sha:'8'.repeat(40)}),x=>x.splice(0,1),x=>x[0].mode='100755']){
  const changed=clone(current);mutate(changed);assert.notEqual(reverseSettingsTree(changed,manifest).parentTree,parentTree);
 }
 assert.throws(()=>settingsTreeHash([...current,current[0]]));assert.throws(()=>settingsTreeHash([{...current[0],path:'../app.ts'}]));
});

test('precise source manifest rejects changed parent, app file, mode, helper bytes and relaxed source pins',async()=>{
 const manifest=JSON.parse(await readFile(new URL('./staged-landmark-settings-trace-manifest.json',import.meta.url),'utf8'));
 const scripts=new URL('.',import.meta.url),files=new Map();for(const row of [...manifest.files,...manifest.reusedHelpers]){const relative=row.path.split('/game/scripts/')[1];files.set(row.path,await readFile(new URL(relative,scripts)));}
 const changes=manifest.files.map(x=>({path:x.path,status:x.status,beforeMode:x.status==='A'?'000000':'100644',afterMode:'100644',beforeBlob:x.beforeGitBlob??'0'.repeat(40),afterBlob:x.afterGitBlob}));changes.push({path:manifest.selfPath,status:'M',beforeMode:'100644',afterMode:'100644',beforeBlob:SETTINGS_PARENT_MANIFEST_BLOB,afterBlob:'c'.repeat(40)});
 const input={head:'a'.repeat(40),tree:'b'.repeat(40),parent:SETTINGS_SOURCE_PARENT.head,parentTree:SETTINGS_SOURCE_PARENT.tree,parents:[SETTINGS_SOURCE_PARENT.head],manifest,changes,files};
 assert.equal(verifySettingsSourceRows(input).wholeParentOutsideReviewedPathsPreserved,true);
 for(const mutate of [x=>x.parent='f'.repeat(40),x=>x.parents.push('f'.repeat(40)),x=>x.parentTree='f'.repeat(40),
  x=>x.changes.push({path:'app/runtime.ts',status:'M',beforeMode:'100644',afterMode:'100644',beforeBlob:'1'.repeat(40),afterBlob:'2'.repeat(40)}),
  x=>x.changes[0].afterMode='100755',x=>x.manifest.files[0].afterGitBlob='1'.repeat(40),
  x=>x.files.set(x.manifest.reusedHelpers.find(r=>r.path.endsWith('/identity.mjs')).path,Buffer.from('changed helper'))]){
  const candidate={...input,manifest:clone(manifest),changes:clone(changes),parents:[...input.parents],files:new Map(files)};mutate(candidate);assert.throws(()=>verifySettingsSourceRows(candidate));
 }
});

test('actual mode binding retains the exact source asset set and rejects mismatched default/staged flags, assets and manifest claims',()=>{
 const assets=['107227742','107310050','fixture-third','fixture-fourth'].flatMap((site,n)=>Array.from({length:3},(_,lod)=>({site,lod,file:'model-'+n+'-'+lod+'.glb',bytes:100+n+lod,sha256:String(n+1).repeat(64)})));
 for(const mode of ['default','staged']){
  const build={mode,flag:mode==='staged'?'1':'0',sourceAssets:clone(assets),builtStagedAssets:mode==='staged'?clone(assets):[],stagedManifestPresent:mode==='staged'};assert.equal(verifySettingsBuildMode(mode,build,assets).mode,mode);
  for(const mutate of [x=>x.mode=mode==='staged'?'default':'staged',x=>x.flag=mode==='staged'?'0':'1',x=>x.sourceAssets[0].sha256='0'.repeat(64),x=>x.stagedManifestPresent=!x.stagedManifestPresent,x=>x.builtStagedAssets=mode==='staged'?[]:clone(assets)]){const changed=clone(build);mutate(changed);assert.throws(()=>verifySettingsBuildMode(mode,changed,assets));}
 }
 assert.throws(()=>verifySettingsBuildMode(undefined,{},assets));assert.throws(()=>verifySettingsBuildMode('desktop',{},assets));
});
