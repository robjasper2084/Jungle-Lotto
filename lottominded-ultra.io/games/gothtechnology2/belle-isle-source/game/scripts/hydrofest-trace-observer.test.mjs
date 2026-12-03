import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {nativeHydroLane,installHydroFrameProbe,installHydroTrace,knownEvaluationScript,withinDeadline} from './hydrofest-trace-observer.mjs';
import {freshHydroReportDirectory} from './hydrofest-stall-trace.mjs';
import {MARKER_PREFIX,alignFrameTimes} from './hydrofest-trace-contract.mjs';

test('native launch, viewport and DPR exactly match the unchanged three harness lanes',()=>{
 assert.deepEqual(nativeHydroLane('darwin','desktop'),{device:'desktop',backend:'metal',launch:{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']},
  page:{viewport:{width:1440,height:900},deviceScaleFactor:1,hasTouch:false,isMobile:false}});
 assert.deepEqual(nativeHydroLane('darwin','ipad').page,{viewport:{width:1194,height:834},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 assert.deepEqual(nativeHydroLane('win32','phone').page,{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 assert.equal(nativeHydroLane('win32','desktop').launch.args.at(-1),'--use-angle=d3d11');
 assert.equal(nativeHydroLane('linux','desktop').launch.args.at(-1),'--use-angle=gl');
 assert.throws(()=>nativeHydroLane('darwin','tablet'));assert.throws(()=>nativeHydroLane('unsupported','desktop'));
});

test('the additive RAF probe preserves the original callback and matches every interval including a stall',async()=>{
 let now=0,next=0;const callbacks=new Map(),marks=[],cancelled=[];
 const sandbox={window:{},location:{href:'http://127.0.0.1:8309/hydrofest-preview.html?hydrofestDiagnostics=1'},
  performance:{timeOrigin:1800000000000,mark(name){marks.push({name,startTime:now});},getEntriesByName(name){return marks.filter(mark=>mark.name===name);}},
  requestAnimationFrame(fn){callbacks.set(++next,fn);return next;},cancelAnimationFrame(id){cancelled.push(id);callbacks.delete(id);}};
 const originalRAF=sandbox.requestAnimationFrame,context=vm.createContext(sandbox);
 vm.runInContext('('+installHydroFrameProbe.toString()+')({prefix:'+JSON.stringify(MARKER_PREFIX)+'})',context);
 const harness=await readFile(new URL('./hydrofest-browser-review.mjs',import.meta.url),'utf8');
 const source=harness.match(/const frames=await page\.evaluate\((.*)\);\n report\.frames/)[1];
 const promise=vm.runInContext('('+source+')()',context);
 const dispatch=at=>{now=at;const batch=[...callbacks.values()];callbacks.clear();for(const callback of batch)callback(at);};
 dispatch(1000);for(let i=0;i<5608;i++)dispatch(now+(i===4?315.8:16));
 const result=structuredClone(await promise),untouched=structuredClone(result);
 const passive=structuredClone(sandbox.window.__hydrofestNativeTraceProbe.stop());
 assert.equal(sandbox.requestAnimationFrame,originalRAF);assert.equal(cancelled.length,1);assert.equal(callbacks.size,0);
 const aligned=alignFrameTimes(result,passive.timestamps);assert.equal(aligned.sampleCount,result.samples.length);
 assert.equal(aligned.outliers.length,1);assert.equal(aligned.outliers[0].durationMs,result.samples[4]);assert.deepEqual(result,untouched);
 assert.deepEqual(passive.markers.map(mark=>mark.label),['measurement-before','measurement-after']);
 assert.deepEqual(structuredClone(sandbox.window.__hydrofestNativeTraceProbe.stop()),passive);
});

test('fresh report selection rejects stale and ambiguous reports after browser close',()=>{
 const old='desktop-bundled-review-2026-12-03T10-00-00-000Z',current='desktop-bundled-review-2026-12-03T11-00-00-000Z';
 assert.equal(freshHydroReportDirectory([old],[old,current],'desktop'),current);
 assert.throws(()=>freshHydroReportDirectory([old],[old],'desktop'),/exactly one/);
 assert.throws(()=>freshHydroReportDirectory([],['desktop-bundled-review-one','desktop-bundled-review-two'],'desktop'),/exactly one/);
 assert.throws(()=>freshHydroReportDirectory([],['ipad-bundled-review-one'],'desktop'),/exactly one/);
 assert.throws(()=>freshHydroReportDirectory([],['desktop-bundled-review-../outside'],'desktop'),/Invalid/);
});

test('unexpected network and file script identities never count as internal evaluations',()=>{
 for(const name of ['','__playwright_evaluation_script__'])assert.equal(knownEvaluationScript(name),true);
 for(const name of ['https://example.test/game.js','file:///tmp/game.js','blob:http://127.0.0.1/script','chrome-extension://unknown/code.js','__playwright_evaluation_script__evil',undefined])assert.equal(knownEvaluationScript(name),false);
});

test('evidence deadlines bound a source read without replacing successful results or errors',async()=>{
 const result={exact:true};assert.equal(await withinDeadline(Promise.resolve(result),100,'fixture'),result);
 const error=Error('original failure');await assert.rejects(withinDeadline(Promise.reject(error),100,'fixture'),value=>value===error);
 await assert.rejects(withinDeadline(new Promise(()=>{}),5,'fixture stalled response'),/evidence-export deadline/);
});

function mockBrowser({targetFailure=false,endlessEmpty=false,externalScript=false,scriptUrl=null,scriptSource='const retainedExternalSource = true;'}={}){
 const calls=[],browserSession=new EventEmitter(),pageSession=new EventEmitter();
 const trace=Buffer.from('{"traceEvents":[\n]}\n');let reads=0;
 browserSession.send=async(method,args)=>{calls.push(method);
  if(method==='Tracing.getCategories')return {categories:[]};
  if(method==='Tracing.end'){queueMicrotask(()=>browserSession.emit('Tracing.tracingComplete',{stream:'fixture-stream',dataLossOccurred:false}));return {};}
  if(method==='IO.read'){reads++;return endlessEmpty?{data:'',eof:false}:{data:trace.toString(),eof:true};}
  if(method==='SystemInfo.getProcessInfo')return {processInfo:[]};return {};
 };
 pageSession.send=async(method,args)=>{calls.push(method);
  if(method==='Debugger.enable'&&(externalScript||scriptUrl))pageSession.emit('Debugger.scriptParsed',{scriptId:'7',url:scriptUrl||'https://unbound.test/game.js',executionContextId:1});
  if(method==='Target.getTargetInfo'&&targetFailure)throw Error('fixture target observation failed');
  if(method==='Profiler.stop')return {profile:{startTime:1,endTime:2,nodes:[{id:1,callFrame:{scriptId:externalScript||scriptUrl?'7':'0'}}],samples:[1],timeDeltas:[1]}};
  if(method==='Debugger.getScriptSource')return {scriptSource};return {};
 };
 const page=new EventEmitter();Object.assign(page,{context(){return {newCDPSession:async()=>pageSession};},isClosed(){return false;},
  evaluate:async()=>null,goto:async()=>null});
 const browser={newBrowserCDPSession:async()=>browserSession,newPage:async()=>page,close:async()=>calls.push('original-browser-close')};
 const chromium={launch:async()=>browser};return {chromium,browser,page,calls,trace,reads:()=>reads};
}

test('a target read error does not suppress CPU recovery and capture finishes before actual close',async()=>{
 const output=await mkdtemp(join(tmpdir(),'hydro-trace-observer-')),fixture=mockBrowser({targetFailure:true}),lane=nativeHydroLane('darwin','desktop');
 try{
  const observer=await installHydroTrace(fixture.chromium,{game:output,output,source:{head:'fixture',root:output},lane,port:8309});
  const browser=await fixture.chromium.launch(lane.launch);await browser.newPage(lane.page);await browser.close();
  assert(fixture.calls.includes('Profiler.stop'));assert(fixture.calls.indexOf('Profiler.stop')<fixture.calls.indexOf('original-browser-close'));
  assert(fixture.calls.indexOf('IO.close')<fixture.calls.indexOf('original-browser-close'));
  assert.deepEqual(await readFile(join(output,'browser-trace.json')),fixture.trace);
  assert.equal(JSON.parse(await readFile(join(output,'renderer.cpuprofile'),'utf8')).samples[0],1);
  assert(observer.evidence.errors.some(error=>error.includes('fixture target observation failed')));
  assert.equal(observer.evidence.traceExport.streamEof,true);assert.equal(observer.evidence.releaseAcceptance,false);
 }finally{await rm(output,{recursive:true,force:true});}
});

test('empty non-EOF trace streams terminate, preserve partial bytes, and retain failure evidence',async()=>{
 const output=await mkdtemp(join(tmpdir(),'hydro-trace-observer-')),fixture=mockBrowser({endlessEmpty:true}),lane=nativeHydroLane('darwin','desktop');
 try{
  const observer=await installHydroTrace(fixture.chromium,{game:output,output,source:{head:'fixture',root:output},lane,port:8309});
  const browser=await fixture.chromium.launch(lane.launch);await browser.newPage(lane.page);await browser.close();
  assert.equal(fixture.reads(),33);assert.equal(observer.evidence.traceExport.streamEof,false);
  assert(observer.evidence.errors.some(error=>error.includes('without EOF')));assert.equal((await readFile(join(output,'browser-trace.json'))).length,0);
  assert(fixture.calls.includes('original-browser-close'));
 }finally{await rm(output,{recursive:true,force:true});}
});

test('unbound external sampled source is retained and cannot acquire a source-bound verdict',async()=>{
 const output=await mkdtemp(join(tmpdir(),'hydro-trace-observer-')),fixture=mockBrowser({externalScript:true}),lane=nativeHydroLane('darwin','desktop');
 try{
  const observer=await installHydroTrace(fixture.chromium,{game:output,output,source:{head:'fixture',root:output},lane,port:8309});
  const browser=await fixture.chromium.launch(lane.launch);await browser.newPage(lane.page);await browser.close();
  assert(observer.evidence.errors.some(error=>error.includes('Sampled external script is not source-bound')));
  const record=observer.evidence.scripts[0];assert.equal(record.kind,'unbound-external-script');assert.equal(record.bound,false);
  assert.equal(await readFile(join(output,record.file),'utf8'),'const retainedExternalSource = true;');
  assert.equal((await readdir(join(output,'sampled-scripts'))).length,1);
 }finally{await rm(output,{recursive:true,force:true});}
});

test('a sampled local source binds to committed bytes and serializes receipts without Buffer arrays',async()=>{
 const game=fileURLToPath(new URL('../',import.meta.url)),root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:game,encoding:'utf8'}).trim();
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:game,encoding:'utf8'}).trim(),body=await readFile(new URL('../src/belle/hydrofestSceneReadiness.mjs',import.meta.url));
 const output=await mkdtemp(join(tmpdir(),'hydro-trace-observer-')),url='http://127.0.0.1:8309/src/belle/hydrofestSceneReadiness.mjs';
 const fixture=mockBrowser({scriptUrl:url,scriptSource:body.toString()}),lane=nativeHydroLane('darwin','desktop');
 try{
  const observer=await installHydroTrace(fixture.chromium,{game,output,source:{head,root},lane,port:8309});
  const browser=await fixture.chromium.launch(lane.launch);await browser.newPage(lane.page);
  fixture.page.emit('response',{url:()=>url,status:()=>200,allHeaders:async()=>({'content-type':'text/javascript'}),body:async()=>body});
  await browser.close();assert.deepEqual(observer.evidence.errors,[]);
  const response=observer.evidence.responses[0];assert.equal(response.bindingStatus,'git-bound');assert.equal(response.originalSources[0].bytes,body.length);
  assert.deepEqual(await readFile(join(output,response.originalSources[0].artifact)),body);assert.equal(observer.evidence.scripts[0].bound,true);
  const saved=JSON.parse(await readFile(join(output,'trace-evidence.json'),'utf8'));
  assert.equal(typeof saved.responses[0].originalSources[0].bytes,'number');assert.equal(JSON.stringify(saved).includes('"type":"Buffer"'),false);
 }finally{await rm(output,{recursive:true,force:true});}
});

test('finalization retains an original failed report byte for byte and never converts it to release acceptance',async()=>{
 const output=await mkdtemp(join(tmpdir(),'hydro-trace-observer-')),fixture=mockBrowser(),lane=nativeHydroLane('darwin','desktop'),originalLaunch=fixture.chromium.launch;
 try{
  const observer=await installHydroTrace(fixture.chromium,{game:output,output,source:{head:'fixture',root:output},lane,port:8309});
  const browser=await fixture.chromium.launch(lane.launch);await browser.newPage(lane.page);await browser.close();
  const bytes=Buffer.from(JSON.stringify({sourceHead:'fixture',device:'desktop',fleetSource:'bundled-review',softwareRequested:false,renderer:'ANGLE Metal fixture',passed:false,p95Ms:18,stallsAbove250Ms:1}));
  const evidence=await observer.finalize(bytes);
  assert.equal(evidence.verdict.originalHarnessPassed,false);assert.equal(evidence.verdict.releaseAcceptance,false);assert.equal(evidence.verdict.collectionComplete,false);
  assert.equal(evidence.verdict.originalStallsAbove250Ms,1);assert.deepEqual(await readFile(join(output,'original-report.json')),bytes);
  assert.equal(fixture.chromium.launch,originalLaunch);
 }finally{await rm(output,{recursive:true,force:true});}
});
