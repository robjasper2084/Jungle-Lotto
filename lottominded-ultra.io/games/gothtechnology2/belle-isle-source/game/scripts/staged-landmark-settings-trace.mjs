/** Bounded causal evidence around the unchanged phone settings actions.
 * Original results/deadlines are never replaced, and teardown never waits here. */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LIMITS as GPU_LIMITS,inspectOwnedProcesses,ownedProcessIds,parseSampleReport} from './settings-trace-vendor/pr294/identity.mjs';
import {summarizeTraceSource} from './settings-trace-vendor/pr294/sustained-trace-json.mjs';
import {SETTINGS_TRACE_LIMITS as LIMITS,SETTINGS_TRACE_CATEGORIES,isSettingsGameUrl,settingsSha256,createSettingsTraceAccumulator} from './staged-landmark-settings-trace-contract.mjs';
import {verifySettingsSource} from './staged-landmark-settings-trace-source.mjs';
export {installSettingsPageEvidence} from './staged-landmark-settings-trace-page.mjs';
export {settingsCausalPassed} from './staged-landmark-settings-trace-contract.mjs';

const errorText=e=>e?.stack||String(e);
const save=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n');
const targetViewport=Object.freeze({width:390,height:844});
const defaultFork=()=>fork(fileURLToPath(new URL('./settings-trace-vendor/pr294/supervisor.mjs',import.meta.url)),[],
 {execArgv:[],env:{...process.env,NODE_OPTIONS:''},stdio:['ignore','ignore','ignore','ipc']});

/** Archival attaches to the original command promise, independently of any
 * caller timeout. A later response remains raw evidence, never a late pass. */
export function retainCpuStopPromise(native,archive){
 const retained=Promise.resolve(native).then(async value=>{await archive(value.profile);return value.profile;});
 retained.catch(()=>{});return retained;
}

/** The unchanged reader deliberately drains after visitor errors. Abort each
 * actual file stream as well as guarding both passes, so an original boundary
 * stops local analysis without changing or truncating the archived raw file. */
export function summarizeSettingsTraceFile(file,cpu,page,{signal,assertActive,ownedGpuPid},readStream=createReadStream){
 const check=phase=>{assertActive(phase);signal.throwIfAborted();};
 const createAccumulator=(...args)=>{
  const accumulator=createSettingsTraceAccumulator(...args),guarded={};
  for(const name of ['index','beginCoverage','observe','finish'])guarded[name]=(...values)=>{check(name);return accumulator[name](...values);};
  return guarded;
 };
 return summarizeTraceSource(()=>{check('openStream');return readStream(file,{highWaterMark:1024*1024,signal});},cpu,page,{createAccumulator,ownedGpuPid});
}

export function assertSettingsPageBinding({browser,context,page,target}){
 assert.equal(context.browser(),browser,'Settings context belongs to a different browser');
 assert.equal(page.context(),context,'Settings page belongs to a different context');
 assert.deepEqual(browser.contexts(),[context],'Unexpected extra owned browser context');
 assert.deepEqual(context.pages(),[page],'Unexpected extra page in the settings context');
 assert.equal(page.isClosed(),false,'Settings page is closed');assert.deepEqual(page.viewportSize(),targetViewport,'Original phone viewport differs');
 assert(isSettingsGameUrl(page.url()),'The actual original game URL differs');
 assert.equal(target?.targetInfo?.type,'page');assert.equal(target.targetInfo.url,page.url(),'Page CDP session targets a different URL');
 for(const k of ['targetId','browserContextId'])assert(typeof target.targetInfo[k]==='string'&&target.targetInfo[k],'Missing owned target identity');
 return {sameBrowserAndContext:true,oneContext:true,onePage:true,viewport:page.viewportSize(),url:page.url(),target:structuredClone(target)};
}

/** Dependency injection is solely for local synthetic lifecycle controls. */
export function installSettingsTrace({browser,context,page,client,game,out,mode,source,build},dependencies={}){
 const now=dependencies.now??(()=>performance.now()),wall=dependencies.wall??(()=>Date.now());
 const setTimer=dependencies.setTimer??setTimeout,clearTimer=dependencies.clearTimer??clearTimeout;
 const inspect=dependencies.inspect??inspectOwnedProcesses,launch=dependencies.launch??defaultFork;
 const output=resolve(out,'settings-causal'),responseTasks=new Set(),pendingTraceReads=new Set(),pendingCpuArchives=new Set(),seenScripts=new Set(),listeners=[],timers=new Set(),analysisAbort=new AbortController();
 const receipt={schema:1,diagnosticOnly:true,releaseAcceptance:false,affectsOriginalVerdict:false,mode,source:structuredClone(source),build:structuredClone(build),
  scope:'Existing phone comparison, settings window only. No recovery, settings substitution, new browser, host-wide scan or90-second performance verdict.',
  limits:{...LIMITS,gpu:{...GPU_LIMITS}},status:'installing',passed:false,errors:[],droppedErrors:0,
  scriptReceipts:[],bufferUsage:[],droppedBufferUsage:0,traceCompletions:[],traceStreams:[],samplerStops:[],
  originalCalls:{launch:{channel:'chrome',headless:false,args:['--use-angle=metal']},context:{viewport:targetViewport,deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'}},
  startedHostMs:now(),startedUnixMs:wall(),originalVerdict:null};
 let final,closed=false,armed=false,arming,stopping,finished=false,browserSession,child,childClosed=false,childFinished=false,
  sampleStarted=false,recording=false,cpuRecording=false,traceCompleteResolve,traceCompleteReject,traceCompletionTimer,sampleStartResolve,
  sampleStartReject,supervisorResolve,supervisorReject,cancelBoundary,setupExpired=false,completionExpired=false,completionFailed=false,analysisActive=false,traceTask=null,cpuTask=null,persistQueue=Promise.resolve(),streamBytes=0,cpuArchives=0;
 const boundaryEnded=new Promise((_,reject)=>{cancelBoundary=reject;});boundaryEnded.catch(()=>{});
 const supervisorDone=new Promise((yes,no)=>{supervisorResolve=yes;supervisorReject=no;});supervisorDone.catch(()=>{});
 const fail=(where,error)=>{if(final)return;const row={where,message:errorText(error),hostMs:now()};if(receipt.errors.length<LIMITS.maximumErrors)receipt.errors.push(row);else receipt.droppedErrors++;receipt.passed=false;};
 const later=(fn,ms)=>{const id=setTimer(fn,ms);id?.unref?.();timers.add(id);return id;};
 const clear=id=>{if(id!==undefined){clearTimer(id);timers.delete(id);}};
 const bounded=async(promise,label,ms=LIMITS.operationMs)=>{let timer;try{return await Promise.race([promise,boundaryEnded,new Promise((_,reject)=>{timer=later(()=>reject(Error(label+' exceeded '+ms+'ms')),ms);})]);}finally{clear(timer);}};
 const call=(session,method,params={})=>bounded(session.send(method,params),method);
 const persist=()=>{if(final)return persistQueue;const text=JSON.stringify(receipt,null,2)+'\n';persistQueue=persistQueue.then(()=>mkdir(output,{recursive:true})).then(()=>writeFile(resolve(output,'receipt.json'),text)).catch(e=>fail('persist receipt',e));return persistQueue;};
 const on=(host,name,fn)=>{host.on(name,fn);listeners.push({host,name,fn});};
 const detach=()=>{for(const {host,name,fn}of listeners.splice(0))try{host.off(name,fn);}catch(e){fail('remove '+name,e);}};
 function stopSampler(reason){
  if(childClosed)return;receipt.samplerStops.push({reason,hostMs:now()});
  try{if(child?.connected)child.send({type:'stop',reason},e=>{if(e)fail('sampler stop IPC',e);});}catch(e){fail('sampler stop',e);}
 }
 const active=()=>{assert(!closed&&!setupExpired&&!completionExpired&&!completionFailed,'Original mode, setup or diagnostic completion boundary has closed');};
 async function startRecording(session,method,params,stopMethod,activate){
  const native=session.send(method,params);
  // A timed-out start command can still complete later. Stop that exact domain
  // on the same owned session; never attach a replacement or freeze a false pass.
  Promise.resolve(native).then(()=>{
   if(closed||setupExpired){try{(stopMethod==='Profiler.stop'?stopCpu():Promise.resolve(session.send(stopMethod,{}))).catch(()=>{});}catch{}}
   else activate();
  },()=>{});
  await bounded(native,method);active();
 }
 function stopCpu(){
  cpuRecording=false;
  const retained=retainCpuStopPromise(client.send('Profiler.stop'),async profile=>{
   const receivedHostMs=now(),late=closed||!!final,ordinal=++cpuArchives;
   const file=ordinal===1&&!late?'renderer.cpuprofile':'renderer-late-'+ordinal+'.cpuprofile';
   const bytes=Buffer.from(JSON.stringify(profile,null,2)+'\n');await mkdir(output,{recursive:true});await writeFile(resolve(output,file),bytes);
   const row={file,bytes:bytes.length,sha256:settingsSha256(bytes),startTime:profile?.startTime,endTime:profile?.endTime,receivedHostMs,receivedAfterOriginalBoundary:late,withinByteLimit:bytes.length<=LIMITS.maximumCpuBytes};
   await save(resolve(output,file+'.receipt.json'),row);
   if(!final){receipt.cpu=row;if(bytes.length>LIMITS.maximumCpuBytes)fail('CPU output budget',Error('Complete received CPU profile exceeds diagnostic byte bound'));}
  });
  pendingCpuArchives.add(retained);void retained.then(()=>pendingCpuArchives.delete(retained),()=>pendingCpuArchives.delete(retained));return retained;
 }
 async function recordScript(response){
  let url;try{url=new URL(response.url());}catch{return;}
  if(!url.pathname.endsWith('.js')||seenScripts.has(url.href))return;seenScripts.add(url.href);
  active();assert(seenScripts.size<=LIMITS.maximumScripts,'Too many source scripts');
  assert.equal(url.origin,new URL(page.url()).origin,'Unowned script origin');
  const name=decodeURIComponent(url.pathname).replace(/^\//,''),expected=build.compiled?.find(x=>x.file===name);
  assert(expected,'Browser consumed an unbound script');assert.equal(response.status(),200,'Consumed script failed');
  const bytes=await bounded(response.body(),'Consumed script bytes');active();
  assert(bytes.length<=LIMITS.maximumScriptBytes,'Script byte bound exceeded');assert.equal(bytes.length,expected.bytes);assert.equal(settingsSha256(bytes),expected.sha256);
  const file='scripts/'+expected.sha256+'.js';await mkdir(resolve(output,'scripts'),{recursive:true});await writeFile(resolve(output,file),bytes);active();
  receipt.scriptReceipts.push({url:url.href,file,bytes:bytes.length,sha256:expected.sha256,buildFile:name});
 }
 on(page,'response',response=>{if(closed)return;const p=recordScript(response).catch(e=>fail('consumed script',e)).finally(()=>responseTasks.delete(p));responseTasks.add(p);});
 on(page,'close',()=>{if(!closed){fail('page lifetime',Error('Original page closed before diagnostic boundary'));abort('original-page-closed');}});
 on(browser,'disconnected',()=>{if(!closed){fail('browser lifetime',Error('Owned browser disconnected before diagnostic boundary'));abort('original-browser-disconnected');}});

 async function drain(complete,row){
  const handle=complete.stream;row.bytes=0;row.complete=false;row.receivedChunks=0;row.lateChunks=0;
  try{
   assert(typeof handle==='string'&&handle,'Missing native trace stream');await mkdir(output,{recursive:true});const file=await open(resolve(output,row.file),'wx');await file.close();row.fileCreated=true;
   for(;;){
    active();let waitEnded=false;
    // Archive directly from the original CDP promise. A response returned after
    // an operation/original boundary remains raw evidence, never a late pass.
    const retained=Promise.resolve(browserSession.send('IO.read',{handle,size:1024*1024})).then(async chunk=>{
     const receivedHostMs=now(),afterWait=waitEnded,afterOriginal=closed,bytes=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8'),offset=row.bytes,ordinal=++row.receivedChunks;
     await writeFile(resolve(output,row.file),bytes,{flag:'a'});row.bytes+=bytes.length;streamBytes+=bytes.length;
     const late=afterWait||afterOriginal||closed||completionExpired||completionFailed;
     if(late){row.lateChunks++;await save(resolve(output,row.file+'.late-chunk-'+ordinal+'.receipt.json'),{file:row.file,ordinal,offset,bytes:bytes.length,sha256:settingsSha256(bytes),receivedHostMs,archivedHostMs:now(),receivedAfterOriginalBoundary:afterOriginal,receivedAfterReadWait:afterWait,archivedAfterOriginalBoundary:closed,eof:chunk.eof===true,acceptedForCompletion:false});}
     // The entire received crossing chunk is retained. No truncated or late
     // stream can pass, and no further read is issued beyond either boundary.
     if(streamBytes>LIMITS.maximumTraceBytes)throw Error('Raw trace byte bound exceeded; received bytes retained, unreceived tail unavailable');
     assert(bytes.length>0||chunk.eof===true,'Empty non-final trace chunk');return chunk;
    });
    pendingTraceReads.add(retained);void retained.then(()=>pendingTraceReads.delete(retained),()=>pendingTraceReads.delete(retained));retained.catch(()=>{});
    let chunk;try{chunk=await bounded(retained,'IO.read/archive');}finally{waitEnded=true;}active();
    if(chunk.eof){row.complete=true;break;}
   }
  }catch(e){fail('trace stream',e);row.error=errorText(e);}
  finally{
   try{await call(browserSession,'IO.close',{handle});row.handleClosed=true;}catch(e){row.complete=false;fail('trace handle close',e);}
   row.finishedHostMs=now();await persist();
  }
 }
 function traceCompleted(value){
  if(final)return;
  const at=now(),row={event:structuredClone(value),observedHostMs:at,afterStop:!!receipt.stop,withinDeadline:!!receipt.stop&&at<=receipt.stop.completionDeadlineHostMs};
  if(receipt.traceCompletions.length>=4){fail('trace completion',Error('Duplicate completion cardinality bound exceeded'));return;}
  receipt.traceCompletions.push(row);
  if(receipt.traceCompletions.length!==1||!row.afterStop||!row.withinDeadline)fail('trace completion',Error('Unexpected early, duplicate or late tracingComplete'));
  if(value?.dataLossOccurred===true)fail('trace completeness',Error('Native trace data loss reported'));
  const stream={file:receipt.traceStreams.length?'browser-trace-extra-'+(receipt.traceStreams.length+1)+'.json':'browser-trace.json',receivedHostMs:at};receipt.traceStreams.push(stream);
  if(row.afterStop&&row.withinDeadline&&!completionExpired&&!completionFailed&&!closed){
   const task=drain(value,stream);traceTask=traceTask?Promise.allSettled([traceTask,task]):task;
  }else{
   stream.complete=false;stream.skipped='No raw read is started beyond the requested settings completion window';
   if(typeof value?.stream==='string')try{Promise.resolve(browserSession.send('IO.close',{handle:value.stream})).catch(()=>{});}catch{}
  }
  traceCompleteResolve?.(value);void persist();
 }
 const ready=(async()=>{
  try{
   await mkdir(output,{recursive:true});assert(mode==='default'||mode==='staged','Actual original phone mode is required');receipt.sourceVerification=await (dependencies.verifySource??verifySettingsSource)({game,mode,source,build,signal:analysisAbort.signal});active();
   browserSession=await bounded(browser.newBrowserCDPSession(),'Owned browser CDP session');active();
   on(browserSession,'Tracing.tracingComplete',traceCompleted);
   on(browserSession,'Tracing.bufferUsage',value=>{if(final)return;if(receipt.bufferUsage.length<LIMITS.maximumBufferRows)receipt.bufferUsage.push({...value,observedHostMs:now()});else receipt.droppedBufferUsage++;});
   receipt.browserVersion=await call(browserSession,'Browser.getVersion');active();
   assert.equal(receipt.browserVersion.product,'Chrome/158.0.8127.89','Exact reviewed Chromium helper-name source qualification differs');
   await call(client,'Profiler.enable');await call(client,'Profiler.setSamplingInterval',{interval:1000});
   await call(client,'Performance.enable',{timeDomain:'timeTicks'});active();receipt.status='ready-for-settings';
  }catch(e){fail('setup',e);receipt.status='unavailable';}await persist();
 })();

 function startSampler(request){
  child=launch();assert(child&&typeof child.on==='function'&&typeof child.once==='function','Owned supervisor handle unavailable');
  child.on('message',message=>{
   if(final)return;
   if(message?.kind==='sample-start'){
    if(sampleStarted){fail('sample start',Error('Duplicate sampler start'));stopSampler('duplicate-start');return;}
    sampleStarted=true;receipt.sampleStartObservedHostMs=now();receipt.sampleCommand=message.sample;receipt.samplerPid=message.samplerPid;
    if(closed||setupExpired||now()>receipt.arm.deadlineHostMs){fail('sample start',Error('Sampler started outside the settings setup barrier'));stopSampler('late-start');sampleStartReject?.(Error('Late sampler start'));}
    else sampleStartResolve?.();
   }else if(message?.kind==='sample-close'){
    childClosed=true;receipt.sampleClosedObservedHostMs=now();receipt.sampleExit=message.exit;
   }else if(message?.kind==='finished'){
    childFinished=true;receipt.supervisor=message.receipt;
    if(message.receipt?.status!=='completed')fail('native sample',Error('Reviewed owned-GPU supervisor did not complete'));
    supervisorResolve(message.receipt);
    void persist();
   }
  });
  child.on('error',e=>{fail('supervisor process',e);sampleStartReject?.(e);stopSampler('supervisor-error');});
  child.once('exit',(code,signal)=>{if(final)return;receipt.supervisorExit={code,signal,hostMs:now()};
   if(!childFinished)supervisorReject(Error('Supervisor exited without its complete receipt'));
   if(!childClosed){fail('supervisor exit',Error('No actual sample-close receipt'));sampleStartReject?.(Error('Supervisor exited before sample start'));}});
  child.send({type:'start',request},e=>{if(e){fail('supervisor start IPC',e);sampleStartReject?.(e);}});
  child.unref?.();child.channel?.unref?.();
 }
 async function armBeforeConfigure(){
  if(arming){fail('arm',Error('Settings observation can be armed only once'));return arming;}
  receipt.arm={requestedHostMs:now(),deadlineHostMs:now()+LIMITS.setupMs};
  const sampleStart=new Promise((yes,no)=>{sampleStartResolve=yes;sampleStartReject=no;});sampleStart.catch(()=>{});
  const work=(async()=>{
   await ready;active();assert.equal(receipt.status,'ready-for-settings','Diagnostic setup unavailable');
   assert.equal(dependencies.platform??process.platform,'darwin','Owned native sample requires macOS');
   receipt.target=await call(client,'Target.getTargetInfo');active();receipt.binding=assertSettingsPageBinding({browser,context,page,target:receipt.target});
   receipt.processesAtStart=await call(browserSession,'SystemInfo.getProcessInfo');active();
   const current=await call(browserSession,'SystemInfo.getProcessInfo');active();
   receipt.identity=await inspect({initial:receipt.processesAtStart,current,uid:process.getuid?.(),record:value=>save(resolve(output,'process-metadata-before-launch.json'),value)});active();
   receipt.currentProcessInfo=current;receipt.metricClockStart=await call(client,'Performance.getMetrics');active();
   await startRecording(browserSession,'Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',bufferUsageReportingInterval:1000,
    traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:LIMITS.traceBufferKiB,includedCategories:[...SETTINGS_TRACE_CATEGORIES]}},'Tracing.end',()=>{recording=true;});
   await startRecording(client,'Profiler.start',{},'Profiler.stop',()=>{cpuRecording=true;});
   receipt.launchRequestedHostMs=now();receipt.launchRequestedUnixMs=wall();
   startSampler({output:resolve(output,'owned-gpu'),identity:receipt.identity,initialProcessInfo:receipt.processesAtStart,currentProcessInfo:current,
    latestStartUnixMs:wall()+Math.max(0,receipt.arm.deadlineHostMs-now())});
   await sampleStart;active();
   receipt.pageStart=await bounded(page.evaluate(()=>globalThis.__belleSettingsCausalEvidence?.start()),'Settings start marker');active();
   assert(receipt.pageStart?.active&&receipt.pageStart?.markers?.length===1,'Page settings start is unavailable');
   armed=true;receipt.status='recording-settings';receipt.arm.readyHostMs=now();
   // The observation window is independent of native sample symbol processing.
   // Original teardown can still end it early; this adds no completion tail.
   receipt.observationWindow={requestedMs:LIMITS.observationMs,startedHostMs:receipt.arm.readyHostMs,deadlineHostMs:receipt.arm.readyHostMs+LIMITS.observationMs};
   later(()=>{if(!closed&&!setupExpired){receipt.observationWindow.timerFiredHostMs=now();void stop('fixed-observation-window');}},Math.max(0,Math.ceil(receipt.observationWindow.deadlineHostMs-now())));
   // Unchanged owned sampler has50s execution,55s independent supervisor and60s
   // total parent bound. The original comparison proceeds immediately.
   later(()=>{if(!childClosed&&!closed){fail('sample total deadline',Error('Owned sampling exceeded60seconds'));stopSampler('total-deadline');}},Math.max(0,receipt.launchRequestedHostMs+GPU_LIMITS.totalDeadlineMs-now()));
  })();work.catch(()=>{});
  arming=(async()=>{try{await bounded(work,'Settings setup barrier',LIMITS.setupMs);return true;}
   catch(e){setupExpired=true;fail('settings setup barrier',e);sampleStartReject?.(e);stopSampler('setup-boundary');void stop('setup-failure');return false;}
   finally{sampleStartResolve=null;sampleStartReject=null;void persist();}})();
  return arming;
 }
 async function stop(trigger){
  if(stopping)return stopping;
  receipt.stop={trigger,requestedHostMs:now(),completionDeadlineHostMs:now()+LIMITS.traceCompletionMs};
  receipt.stop.completionBoundScope='Stop request through trace drain/handle close, raw CPU/source receipts, owned identity/sample and both local analysis passes';
  traceCompletionTimer=later(()=>{
   completionExpired=true;const error=Error('Original60second full diagnostic completion bound exceeded');fail('trace completion deadline',error);receipt.stop.deadlineExpiredHostMs=now();
   analysisAbort.abort(error);traceCompleteReject?.(error);cancelBoundary(error);stopSampler('diagnostic-completion-deadline');
   if(recording){recording=false;try{Promise.resolve(browserSession.send('Tracing.end')).catch(()=>{});}catch{}}
   if(cpuRecording)try{void stopCpu().catch(()=>{});}catch{}
  },Math.max(0,receipt.stop.completionDeadlineHostMs-now()));
  stopping=(async()=>{
   try{
    let markerError=null;
    if(armed&&!closed)try{receipt.pageEnd=await bounded(page.evaluate(()=>globalThis.__belleSettingsCausalEvidence?.stop()),'Settings end marker');}
    catch(e){markerError=e;fail('settings end marker',e);receipt.pageEndFailure={message:errorText(e),hostMs:now()};}
    if(!recording||!cpuRecording){
     if(recording){recording=false;await call(browserSession,'Tracing.end');}
     if(cpuRecording)await bounded(stopCpu(),'Profiler.stop partial archive');
     throw Error('Settings timeline/CPU capture was not fully armed');
    }
    const complete=new Promise((yes,no)=>{traceCompleteResolve=yes;traceCompleteReject=no;
     if(receipt.traceCompletions.length)yes(receipt.traceCompletions[0].event);
    });complete.catch(()=>{});
    cpuTask=bounded(stopCpu(),'Profiler.stop/archive');cpuTask.catch(e=>fail('Profiler.stop/archive',e));
    receipt.stop.traceEndIssuedHostMs=now();recording=false;await call(browserSession,'Tracing.end');
    await complete;await traceTask;receipt.stop.traceDrainFinishedHostMs=now();const cpu=await cpuTask;active();
    // A missing marker is still fatal, but it must not discard already returned
    // CPU/timeline data by skipping their owned stop commands.
    if(markerError)throw markerError;
    receipt.processesAtEnd=await call(browserSession,'SystemInfo.getProcessInfo');active();
    assert.deepEqual(ownedProcessIds(receipt.processesAtEnd),receipt.identity.ids,'Owned GPU/browser identity changed during settings');
    receipt.identityAfter=await inspect({initial:receipt.processesAtStart,current:receipt.processesAtEnd,uid:process.getuid?.(),previous:receipt.identity,
     record:value=>save(resolve(output,'process-metadata-after-window.json'),value)});active();
    await bounded(Promise.allSettled([...responseTasks]),'Consumed source receipt completion');active();
    assert(receipt.scriptReceipts.length>0,'No actual browser-consumed source bytes');
    assert.equal(receipt.traceCompletions.length,1,'Ambiguous raw timeline completion');assert.equal(receipt.traceCompletions[0].event.dataLossOccurred,false,'Native completeness flag absent or true');
    assert.equal(receipt.traceStreams.length,1);assert.equal(receipt.traceStreams[0].complete,true,'Raw timeline is incomplete');
    receipt.analysis={startedHostMs:now(),completed:false};analysisActive=true;
    const analyzed=await summarizeSettingsTraceFile(resolve(output,'browser-trace.json'),cpu,receipt.pageEnd,{signal:analysisAbort.signal,assertActive:active,ownedGpuPid:receipt.identity.ids.gpu},dependencies.readTraceStream??createReadStream);analysisActive=false;active();
    receipt.analysis.finishedHostMs=now();receipt.analysis.completed=true;
    receipt.traceReceipt=analyzed.receipt;receipt.traceSha256=analyzed.sha256;receipt.summary=analyzed.summary;
    assert.deepEqual(analyzed.summary.errors,[],'Settings CPU/timeline coverage incomplete');
    await bounded(supervisorDone,'Owned supervisor receipt',Math.max(0,receipt.launchRequestedHostMs+GPU_LIMITS.totalDeadlineMs-now()));active();
    assert(childClosed&&childFinished&&receipt.supervisor?.status==='completed','Owned sampler receipt incomplete before original result');
    assert.deepEqual(receipt.supervisor.errors,[]);assert.deepEqual(receipt.supervisor.exit,{code:0,signal:null});assert.deepEqual(receipt.sampleExit,{code:0,signal:null});
    assert.equal(receipt.sampleCommand.command,'/usr/bin/sample');
    assert.deepEqual(receipt.sampleCommand.args,[String(receipt.identity.ids.gpu),String(GPU_LIMITS.sampleSeconds),String(GPU_LIMITS.sampleIntervalMs),'-f',resolve(output,'owned-gpu/sample.txt')],'Original owned sample arguments differ');
    assert(Number.isFinite(receipt.sampleCommand.startMs)&&Number.isFinite(receipt.sampleCommand.startUnixMs),'Raw supervisor start clocks are absent');
    assert(receipt.sampleStartObservedHostMs>=receipt.launchRequestedHostMs&&receipt.sampleStartObservedHostMs<=receipt.arm.readyHostMs,'Owned sample start was not contained before original settings actions');
    assert(receipt.sampleClosedObservedHostMs>=receipt.sampleStartObservedHostMs&&receipt.sampleClosedObservedHostMs-receipt.launchRequestedHostMs<=GPU_LIMITS.totalDeadlineMs,'Owned sampler total envelope differs');
    const sample=await readFile(resolve(output,'owned-gpu/sample.txt'));receipt.nativeSample={bytes:sample.length,sha256:settingsSha256(sample),identity:parseSampleReport(sample.toString(),receipt.identity)};
    assert(sample.length<=GPU_LIMITS.maximumOutputBytes);receipt.metricClockEnd=await call(client,'Performance.getMetrics');active();
    receipt.collectedBeforeOriginalEndHostMs=now();receipt.stop.completionElapsedMs=now()-receipt.stop.requestedHostMs;
    assert(now()<=receipt.stop.completionDeadlineHostMs,'Full diagnostic completion exceeded60seconds');finished=true;receipt.status=receipt.errors.length||receipt.droppedErrors?'failed':'collected-awaiting-original-verdict';
   }catch(e){completionFailed=true;analysisAbort.abort(e);cancelBoundary(e);fail('settings trace completion',e);receipt.status='unavailable';}
   finally{analysisActive=false;receipt.stop.completionSettledHostMs=now();receipt.stop.completionElapsedMs=now()-receipt.stop.requestedHostMs;clear(traceCompletionTimer);await persist();}
  })();stopping.catch(e=>fail('background stop',e));return stopping;
 }
 function abort(reason){
  if(closed)return;closed=true;stopSampler(reason);
  analysisAbort.abort(Error('Original mode boundary stopped local trace analysis'));
  if(recording){recording=false;void call(browserSession,'Tracing.end').catch(e=>fail('ending trace at original boundary',e));}
  if(cpuRecording)void stopCpu().catch(e=>fail('ending CPU at original boundary',e));
  if(!finished){
   receipt.pageListenerCancellation={requestedHostMs:now(),completion:'not-awaited-at-original-boundary',fallback:'Original browser teardown destroys this owned page'};
   try{Promise.resolve(page.evaluate(()=>globalThis.__belleSettingsCausalEvidence?.cancel())).catch(()=>{});}catch{}
  }
  traceCompleteReject?.(Error('Original mode ended before diagnostic completion'));sampleStartReject?.(Error('Original mode ended during setup'));
  cancelBoundary(Error('Original mode boundary ended diagnostic observation'));supervisorReject(Error('Original mode boundary ended before supervisor receipt'));
  for(const id of timers)clearTimer(id);timers.clear();detach();
 }
 return Object.freeze({armBeforeConfigure,snapshotAndStop(original){
  if(final)return structuredClone(final);
  receipt.originalEndHostMs=now();receipt.originalVerdict={passed:original.passed,errors:structuredClone(original.errors),phase:original.phase};
  receipt.pendingAtOriginalBoundary={scriptResponses:responseTasks.size,traceReadArchives:pendingTraceReads.size,cpuStopArchives:pendingCpuArchives.size,localAnalysis:analysisActive};
  if(!finished||!childClosed||!childFinished)fail('original boundary',Error('Causal evidence did not finish before the unchanged original end-state/teardown boundary'));
  if(responseTasks.size||pendingTraceReads.size||pendingCpuArchives.size||analysisActive)fail('original boundary pending work',Error('Required evidence was still pending at the original boundary; late raw archives cannot become accepted coverage'));
  const originalLosses=original.endStateDiagnostic?.browser?.liveness?.lifecycle?.filter(x=>x.type==='webglcontextlost')??[];
  const observedLosses=receipt.pageEnd?.markers?.filter(x=>x.label==='context-lost')??[];
  if(originalLosses.length!==observedLosses.length)fail('loss coverage',Error('The original context-loss receipt is outside or missing from this causal window'));
  receipt.originalLossWindowComparison={qualification:'Same settings-window comparison, not exact event timestamp identity',maximumAbsoluteDeltaMs:1000,rows:originalLosses.map((loss,i)=>({originalPageMs:loss.atMs,causalPageMs:observedLosses[i]?.atMs??null,signedOriginalMinusCausalMs:Number.isFinite(loss.atMs)&&Number.isFinite(observedLosses[i]?.atMs)?loss.atMs-observedLosses[i].atMs:null}))};
  for(const row of receipt.originalLossWindowComparison.rows)if(!Number.isFinite(row.signedOriginalMinusCausalMs)||Math.abs(row.signedOriginalMinusCausalMs)>1000)
   fail('loss coverage',Error('Original and causal context-loss markers disagree on the same settings window'));
  abort('original-end-before-teardown');
  receipt.passed=finished&&childClosed&&childFinished&&receipt.errors.length===0&&receipt.droppedErrors===0;
  receipt.status=receipt.passed?'complete':'failed';receipt.finishedHostMs=now();
  // Synchronous snapshot only. No extra await or changed original five-second
  // reader/browser cleanup deadline is introduced at this boundary.
  final=structuredClone(receipt);void save(resolve(output,'receipt-at-original-end.json'),final).catch(()=>{});return structuredClone(final);
 }});
}
