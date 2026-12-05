/** Additive diagnostic observation. The original preview harness is not edited. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,sep,basename} from 'node:path';
import {observeMethod,cdp} from './sustained-trace-observer.mjs';
import {HARNESS_BLOB,MARKER_PREFIX,isMeasurementCall,summarizeHydroTrace} from './hydrofest-trace-contract.mjs';
import {isHydroScriptResponse,bindHydroSource} from './hydrofest-trace-sources.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const save=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n');
const text=error=>error?.stack||String(error);
const categories=Object.freeze(['toplevel','devtools.timeline','disabled-by-default-devtools.timeline','blink.user_timing',
 'v8','disabled-by-default-v8.gc','renderer.scheduler','gpu','viz','cc','disabled-by-default-gpu.service']);

export const knownEvaluationScript=url=>url===''||url==='__playwright_evaluation_script__';

export async function withinDeadline(promise,milliseconds,label){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' exceeded its evidence-export deadline')),milliseconds);})]);}
 finally{clearTimeout(timer);}
}

/** Observe the native promise span, including rejection, without replacing the
 * receiver, arguments, returned bytes or thrown object. Page markers are a
 * separate enclosing bracket; neither clock is a hardware capture timestamp. */
export function observeHydroOperation(owner,key,{shouldObserve=()=>true,before,after,onError=()=>{}}={}){
 const original=owner[key],descriptor=Object.getOwnPropertyDescriptor(owner,key);
 const failed=error=>{try{onError(error);}catch{}};
 const observe=async(action,...args)=>{try{await action?.(...args);}catch(error){failed(error);}};
 const wrapped=async function(...args){
  let selected=false;try{selected=shouldObserve(args,this);}catch(error){failed(error);}
  if(!selected)return Reflect.apply(original,this,args);
  const receipt={hostStartNs:null,hostEndNs:null,outcome:null};
  await observe(before,receipt,args,this);
  receipt.hostStartNs=process.hrtime.bigint().toString();
  let result,error,rejected=false;
  try{result=await Reflect.apply(original,this,args);}catch(value){error=value;rejected=true;}
  receipt.hostEndNs=process.hrtime.bigint().toString();receipt.outcome=rejected?'rejected':'fulfilled';
  if(rejected)receipt.error=text(error);
  await observe(after,receipt,args,this);
  if(rejected)throw error;return result;
 };
 Object.defineProperty(owner,key,{configurable:true,writable:true,value:wrapped});
 return ()=>{if(owner[key]!==wrapped)return;if(descriptor)Object.defineProperty(owner,key,descriptor);else delete owner[key];};
}

export const isHydroClassificationCall=fn=>typeof fn==='function'&&Function.prototype.toString.call(fn)==="()=>window.__hydrofestPreviewDiagnostics().state==='closed'";

export function nativeHydroLane(platform,device){
 assert.ok(['darwin','win32','linux'].includes(platform),'Unsupported native host');
 assert.ok(['desktop','ipad','phone'].includes(device),'Unknown Hydrofest device lane');
 const backend=platform==='darwin'?'metal':platform==='win32'?'d3d11':'gl';
 return {device,backend,launch:{channel:'chrome',headless:platform!=='darwin',args:['--enable-gpu','--use-gl=angle','--use-angle='+backend]},
  page:{viewport:device==='phone'?{width:390,height:844}:device==='ipad'?{width:1194,height:834}:{width:1440,height:900},
   deviceScaleFactor:device==='desktop'?1:2,hasTouch:device!=='desktop',isMobile:device!=='desktop'}};
}

/** Observes RAF timestamps; never replaces RAF or changes the original callback.
 * Its sequence must uniquely match every original interval before attribution. */
export function installHydroFrameProbe({prefix,maxFrames=100000}){
 if(Object.hasOwn(window,'__hydrofestNativeTraceProbe'))throw Error('Duplicate Hydrofest trace probe');
 const timestamps=[],markers=[],errors=[];let active=true,id=null,droppedFrames=0;
 const state=()=>{
  try{const value=window.__hydrofestPreviewDiagnostics?.();return value?{clockMs:value.clockMs,state:value.state,paused:value.paused,reason:value.reason,
   boats:value.boats.map(boat=>({id:boat.id,status:boat.status,retired:boat.retired}))}:null;
  }catch(error){errors.push(String(error));return null;}
 };
 const mark=label=>{const name=prefix+label;performance.mark(name);const row={label,atMs:performance.getEntriesByName(name,'mark').at(-1).startTime,state:state()};markers.push(row);return row;};
 const record=now=>{if(!active)return;if(timestamps.length<maxFrames)timestamps.push(now);else droppedFrames++;id=requestAnimationFrame(record);};
 mark('measurement-before');id=requestAnimationFrame(record);
 Object.defineProperty(window,'__hydrofestNativeTraceProbe',{value:Object.freeze({mark,endMeasurement(){return mark('measurement-after');},stop(){
  if(active){active=false;cancelAnimationFrame(id);mark('capture-after');}
  return {url:location.href,timeOriginMs:performance.timeOrigin,markers:markers.map(row=>({...row})),timestamps:[...timestamps],errors:[...errors],droppedFrames};
 }}),configurable:false});
}

export async function hydroSourcePin(game){
 const git=args=>execFileSync('git',args,{cwd:game,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const source={head:git(['rev-parse','HEAD']),tree:git(['rev-parse','HEAD^{tree}']),root:git(['rev-parse','--show-toplevel']),
  modifiedTrackedFiles:git(['diff','--name-only','HEAD','--']).split('\n').filter(Boolean)};
 assert.deepEqual(source.modifiedTrackedFiles,[],'Diagnostic source must be clean');
 const harness=await readFile(resolve(game,'scripts/hydrofest-browser-review.mjs'));
 const blob=createHash('sha1').update('blob '+harness.length+'\0').update(harness).digest('hex');
 assert.equal(blob,HARNESS_BLOB,'Original Hydrofest harness changed');
 source.harness={gitBlob:blob,sha256:hash(harness),bytes:harness.length};
 source.observerInputs=[];
 for(const file of ['scripts/hydrofest-stall-trace.mjs','scripts/hydrofest-trace-observer.mjs','scripts/hydrofest-trace-contract.mjs',
  'scripts/hydrofest-trace-sources.mjs','scripts/sustained-trace-observer.mjs','scripts/sustained-trace-contract.mjs','scripts/sustained-trace-stream.mjs']){
  const bytes=await readFile(resolve(game,file)),repoPath=relative(source.root,resolve(game,file)).split(sep).join('/');
  const committed=execFileSync('git',['show',source.head+':'+repoPath],{cwd:game,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe'],timeout:15000});
  assert.ok(bytes.equals(committed),'Executed diagnostic module is not the committed source: '+file);
  source.observerInputs.push({file,bytes:bytes.length,sha256:hash(bytes)});
 }
 source.dependencyInputs=[];
 for(const file of ['package.json','package-lock.json','../../package.json','../../package-lock.json']){
  const bytes=await readFile(resolve(game,file));source.dependencyInputs.push({file,bytes:bytes.length,sha256:hash(bytes)});
 }
 return source;
}

export async function installHydroTrace(chromium,{game,output,source,lane,port}){
 await mkdir(output,{recursive:true});
 const evidence={version:2,diagnosticOnly:true,releaseAcceptance:false,source,lane,errors:[],unsupported:[],launches:[],pages:[],operations:[],
  categories:{requested:[...categories],available:null,enumerationAdvisory:true},responses:[],scripts:[],measurement:null,pageEvidence:null};
 const fail=error=>evidence.errors.push(text(error));
 const restores=[],tasks=new Set(),parsed=new Map(),served=new Map(),originalSources=new Map();
 let browserSession,pageSession,gamePage,rawEvaluate,recording=false,cpuRecording=false,finishing,traceFile=null,cpu=null;
 const watch=promise=>{const task=promise.catch(fail);tasks.add(task);task.finally(()=>tasks.delete(task));};
 const optional=async(session,method)=>{try{return await cdp(session,method);}catch(error){evidence.unsupported.push({method,error:text(error)});return null;}};
 const readSource=async name=>{
  assert.equal(typeof name,'string');const path=resolve(game,name);assert.ok(path.startsWith(resolve(game)+sep),'Source escapes game');
  const repoPath=relative(source.root,path).split(sep).join('/');
  if(!originalSources.has(repoPath))originalSources.set(repoPath,execFileSync('git',['show',source.head+':'+repoPath],{cwd:game,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe'],timeout:15000}));
  return originalSources.get(repoPath);
 };
 const inOrigin=url=>{try{const u=new URL(url);return u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port===String(port);}catch{return false;}};
 const saveSource=async(row,directory)=>{
  if(row.bytes===null)return {...row,bytes:null,artifact:null};
  const bytes=Buffer.from(row.bytes),sha256=hash(bytes),artifact=directory+'/'+sha256+'.source';
  assert.equal(sha256,row.sha256,'Source record hash differs from retained bytes');
  await mkdir(resolve(output,directory),{recursive:true});await writeFile(resolve(output,artifact),bytes);
  return {...row,bytes:bytes.length,artifact};
 };
 async function captureResponse(response){
  if(!inOrigin(response.url()))return;
  const headers=await withinDeadline(response.allHeaders(),15000,'Script response headers'),mime=headers['content-type']||'';
  if(!isHydroScriptResponse(response.url(),mime))return;
  assert.equal(response.status(),200,'Script response failed: '+response.url());
  const received={wallTimeMs:Date.now(),hostMonotonicNs:process.hrtime.bigint().toString()};
  const bytes=await withinDeadline(response.body(),15000,'Script response body'),sha256=hash(bytes),file='sources/'+sha256+'.js';
  await mkdir(resolve(output,'sources'),{recursive:true});await writeFile(resolve(output,file),bytes);
  const record={url:response.url(),status:response.status(),mime,bytes:bytes.length,sha256,file,received};
  evidence.responses.push(record);
  const previous=served.get(record.url);assert.ok(!previous||previous.sha256===sha256,'Script changed within capture: '+record.url);served.set(record.url,record);
  let binding=await bindHydroSource({url:record.url,body:bytes,readSource});
  if(binding.externalSourceMapUrl){
   assert.ok(inOrigin(binding.externalSourceMapUrl),'External map is outside the pinned preview');
   const response=await fetch(binding.externalSourceMapUrl,{signal:AbortSignal.timeout(15000)});assert.ok(response.ok,'External source map unavailable');
   const mapBytes=Buffer.from(await response.arrayBuffer());
   binding=await bindHydroSource({url:record.url,body:bytes,readSource,sourceMapResponse:{url:binding.externalSourceMapUrl,body:mapBytes}});
  }
  record.kind=binding.kind;record.bindingStatus=binding.bindingStatus;
  record.originalSources=await Promise.all(binding.sources.map(row=>saveSource(row,'original-sources')));record.transforms=binding.transforms;
  if(binding.kind==='application')assert.equal(binding.bindingStatus,'git-bound','Application script is not bound to committed source');
  for(const transform of binding.transforms??[]){
   const env=transform.values??transform.env;
   if(env&&Object.hasOwn(env,'VITE_HYDROFEST_SOURCE_SHA'))assert.equal(env.VITE_HYDROFEST_SOURCE_SHA,source.head,'Vite source identifier differs from checkout');
  }
  if(binding.sourceMap){
   const mapBytes=Buffer.from(binding.sourceMap.bytes),mapHash=hash(mapBytes),mapFile='maps/'+mapHash+'.map';
   await mkdir(resolve(output,'maps'),{recursive:true});await writeFile(resolve(output,mapFile),mapBytes);
   record.sourceMap={...binding.sourceMap,file:mapFile,bytes:mapBytes.length,sha256:mapHash,
    sources:await Promise.all(binding.sourceMap.sources.map(row=>saveSource(row,'map-sources')))};
  }
  assert.notEqual(binding.bindingStatus,'external-map-required','External source map remains unresolved');
  record.bound=true;
 }

 async function finishCapture(){
  if(finishing)return finishing;
  finishing=(async()=>{
   try{
    if(gamePage&&!gamePage.isClosed()){
     if(!evidence.pageEvidence)evidence.pageEvidence=await withinDeadline(rawEvaluate(()=>window.__hydrofestNativeTraceProbe?.stop()??null),15000,'Final passive RAF evidence');
     evidence.targetAtEnd=await cdp(pageSession,'Target.getTargetInfo');
     evidence.metricClockEnd=await cdp(pageSession,'Performance.getMetrics');
    }
   }catch(error){fail(error);}
   // A failed optional target/clock read must not prevent raw CPU recovery.
   if(cpuRecording)try{const result=await cdp(pageSession,'Profiler.stop');cpuRecording=false;cpu=result.profile;
    await save(resolve(output,'renderer.cpuprofile'),cpu);evidence.cpu={file:'renderer.cpuprofile',sha256:hash(await readFile(resolve(output,'renderer.cpuprofile'))),samples:cpu.samples?.length??0};
   }catch(error){fail(error);}
   if(recording&&browserSession){
    let timer,onComplete;
    const complete=new Promise((ok,reject)=>{onComplete=ok;timer=setTimeout(()=>reject(Error('Native trace flush exceeded 180 seconds')),180000);});
    browserSession.once('Tracing.tracingComplete',onComplete);
    try{
     const [,receipt]=await Promise.all([cdp(browserSession,'Tracing.end'),complete]);evidence.traceComplete=receipt;recording=false;
     assert.equal(typeof receipt.stream,'string','Missing trace stream');
     traceFile=resolve(output,'browser-trace.json');const file=await open(traceFile,'w'),exportStart=performance.now();
     evidence.traceExport={streamEof:false,bytes:0,deadlineMs:180000};
     try{let emptyReads=0;while(!evidence.traceExport.streamEof){
      const remaining=180000-(performance.now()-exportStart);assert.ok(remaining>0,'Full native trace export exceeded 180 seconds');
      const chunk=await cdp(browserSession,'IO.read',{handle:receipt.stream,size:1024*1024},Math.min(15000,remaining));
      const bytes=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8');await file.writeFile(bytes);evidence.traceExport.bytes+=bytes.length;
      evidence.traceExport.streamEof=chunk.eof===true;emptyReads=bytes.length?0:emptyReads+1;
      assert.ok(evidence.traceExport.streamEof||emptyReads<=32,'Native trace stream repeatedly returned no data without EOF');
     }}
     finally{await file.close();await cdp(browserSession,'IO.close',{handle:receipt.stream});}
    }catch(error){fail(error);}finally{clearTimeout(timer);browserSession.off('Tracing.tracingComplete',onComplete);}
   }
   if(browserSession)evidence.processesAtEnd=await optional(browserSession,'SystemInfo.getProcessInfo');
   const drainStart=performance.now();
   while(tasks.size){try{
    const remaining=60000-(performance.now()-drainStart);assert.ok(remaining>0,'Source receipt drain exceeded 60 seconds');
    await withinDeadline(Promise.allSettled([...tasks]),remaining,'Source receipt drain');
   }catch(error){fail(error);break;}}
   // Fetch sampled JS while the actual target remains open. These reads happen
   // after profiling/tracing stop, so source export cannot create a timed stall.
   const ids=[...new Set((cpu?.nodes??[]).map(node=>node.callFrame?.scriptId).filter(id=>id&&id!=='0'))];
   const sourceExportStart=performance.now();
   for(let offset=0;offset<ids.length;offset+=4){
    const remaining=180000-(performance.now()-sourceExportStart);if(remaining<=0){fail(Error('Sampled source export exceeded 180 seconds'));break;}
    await Promise.allSettled(ids.slice(offset,offset+4).map(async scriptId=>{
     try{
      const metadata=parsed.get(scriptId);assert.ok(metadata,'Missing parsed script identity: '+scriptId);
      const result=await cdp(pageSession,'Debugger.getScriptSource',{scriptId},Math.min(15000,remaining)),bytes=Buffer.from(result.scriptSource,'utf8'),sha256=hash(bytes),file='sampled-scripts/'+sha256+'.js';
      await mkdir(resolve(output,'sampled-scripts'),{recursive:true});await writeFile(resolve(output,file),bytes);
      const record={scriptId,url:metadata.url,file,sha256,bytes:bytes.length,executionContextId:metadata.executionContextId,bound:false};evidence.scripts.push(record);
      if(inOrigin(metadata.url)){
       const response=served.get(metadata.url);assert.ok(response?.bound,'Sampled local script has no bound browser response: '+metadata.url);
       assert.equal(sha256,response.sha256,'Debugger and HTTP script bodies differ');record.responseSha256=response.sha256;record.bound=true;
       if(response.sourceMap)assert.ok(response.sourceMap.sources.every(row=>row.bytes!==null),'Sampled source map is missing original source contents');
      }else{record.kind=knownEvaluationScript(metadata.url)?'evaluation-script':'unbound-external-script';
       assert.ok(knownEvaluationScript(metadata.url),'Sampled external script is not source-bound: '+metadata.url);record.bound=true;}
     }catch(error){fail(error);}
    }));
   }
   await save(resolve(output,'script-parsed.json'),[...parsed.values()]);
   evidence.scriptParsedReceipt={file:'script-parsed.json',sha256:hash(await readFile(resolve(output,'script-parsed.json'))),scripts:parsed.size};
   await save(resolve(output,'trace-evidence.json'),{...evidence,status:'captured-awaiting-original-report'});
  })();return finishing;
 }

 restores.push(observeMethod(chromium,'launch',{onError:fail,before:async args=>{
  evidence.launches.push(args[0]);assert.deepEqual(args,[lane.launch],'Original native launch options changed');
 },after:async browser=>{
  restores.push(observeMethod(browser,'close',{before:finishCapture,onError:fail}));
  browserSession=await browser.newBrowserCDPSession();evidence.browser=await cdp(browserSession,'Browser.getVersion');
  evidence.systemInfo=await optional(browserSession,'SystemInfo.getInfo');
  evidence.processesAtStart=await optional(browserSession,'SystemInfo.getProcessInfo');
  const supported=await optional(browserSession,'Tracing.getCategories');evidence.categories.available=supported?.categories??null;
  await cdp(browserSession,'Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',
   traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:262144,includedCategories:[...categories]}});recording=true;
  restores.push(observeMethod(browser,'newPage',{onError:fail,after:async(page,args)=>{
   evidence.pages.push(args[0]);assert.deepEqual(args,[lane.page],'Original viewport, DPR or input options changed');assert.ok(!gamePage,'More than one preview page');
   gamePage=page;rawEvaluate=page.evaluate.bind(page);pageSession=await page.context().newCDPSession(page);
   page.on('response',response=>watch(captureResponse(response)));
   pageSession.on('Debugger.scriptParsed',event=>{if(parsed.size>=2048&&!parsed.has(event.scriptId)){fail(Error('Parsed script capacity exceeded'));return;}parsed.set(event.scriptId,event);});
   await cdp(pageSession,'Debugger.enable');await cdp(pageSession,'Performance.enable',{timeDomain:'timeTicks'});
   await cdp(pageSession,'Profiler.enable');await cdp(pageSession,'Profiler.setSamplingInterval',{interval:1000});
   await cdp(pageSession,'Profiler.start');cpuRecording=true;
   const observeOperation=(key,kind,selected)=>observeHydroOperation(page,key,{onError:fail,
    shouldObserve:args=>evidence.measurement?.completed===true&&selected(args),
    before:async(receipt,args)=>{
     const id=evidence.operations.length;Object.assign(receipt,{id,kind,name:kind==='screenshot'?basename(args[0]?.path||'unnamed'):'six-boat-classification',
      beforeLabel:'operation-'+id+'-before',afterLabel:null});
     if(kind==='screenshot')receipt.options={path:args[0]?.path??null,fullPage:args[0]?.fullPage??false};
     else receipt.timeoutMs=args[2]?.timeout??null;
     evidence.operations.push(receipt);
     receipt.before=await withinDeadline(rawEvaluate(label=>window.__hydrofestNativeTraceProbe.mark(label),receipt.beforeLabel),15000,'Operation before marker');
    },after:async receipt=>{
     receipt.afterLabel='operation-'+receipt.id+(receipt.outcome==='rejected'?'-error':'-after');
     receipt.after=await withinDeadline(rawEvaluate(label=>window.__hydrofestNativeTraceProbe.mark(label),receipt.afterLabel),15000,'Operation completion marker');
    }});
   restores.push(observeOperation('screenshot','screenshot',()=>true));
   restores.push(observeOperation('waitForFunction','classification',args=>isHydroClassificationCall(args[0])));
   restores.push(observeMethod(page,'goto',{onError:fail,after:async(_result,args)=>{
    const url=new URL(args[0]);assert.ok(inOrigin(url.href)&&url.pathname==='/hydrofest-preview.html'&&url.searchParams.get('hydrofestDiagnostics')==='1','Unexpected preview URL');
    evidence.targetAtStart=await cdp(pageSession,'Target.getTargetInfo');evidence.metricClockStart=await cdp(pageSession,'Performance.getMetrics');
   }}));
   restores.push(observeMethod(page,'evaluate',{onError:fail,before:async args=>{
    if(!isMeasurementCall(args[0]))return;assert.equal(evidence.measurement,null,'Original measurement ran more than once');
    evidence.measurement={calls:1,completed:false};await withinDeadline(rawEvaluate(installHydroFrameProbe,{prefix:MARKER_PREFIX}),15000,'Passive RAF probe installation');
   },after:async(result,args)=>{
    if(!isMeasurementCall(args[0]))return;evidence.measurement.result=structuredClone(result);evidence.measurement.completed=true;
    evidence.measurement.endMarker=await withinDeadline(rawEvaluate(()=>window.__hydrofestNativeTraceProbe.endMeasurement()),15000,'Measurement completion marker');
   }}));
  }}));
 }}));

 async function finalize(reportBytes){
  await finishCapture();
  let report=null;try{assert.ok(Buffer.isBuffer(reportBytes),'Fresh original report is missing');report=JSON.parse(reportBytes);await writeFile(resolve(output,'original-report.json'),reportBytes);
   evidence.originalReport={file:'original-report.json',sha256:hash(reportBytes),bytes:reportBytes.length};
   assert.equal(report.sourceHead,source.head,'Original report source mismatch');assert.equal(report.device,lane.device,'Original report device mismatch');
   assert.equal(report.fleetSource,'bundled-review','Original fleet lane changed');assert.equal(report.softwareRequested,false,'Software diagnostic cannot provide native evidence');
   assert.ok(typeof report.renderer==='string'&&!/swiftshader|llvmpipe|softpipe|software/i.test(report.renderer),'Native renderer missing');
   if(lane.backend==='metal')assert.match(report.renderer,/Metal/i,'Native Metal renderer missing');
   if(lane.backend==='d3d11')assert.match(report.renderer,/D3D11|Direct3D11/i,'Native D3D11 renderer missing');
   assert.deepEqual(report.frames,evidence.measurement?.result,'Original frame result differs from observed result');
  }catch(error){fail(error);}
  try{
   assert.ok(traceFile&&cpu&&evidence.pageEvidence&&evidence.measurement?.completed,'Measurement or raw trace is missing');
   const result=await summarizeHydroTrace(traceFile,cpu,evidence.pageEvidence,evidence.measurement.result,evidence.operations);evidence.traceValidation=result.receipt;evidence.summary=result.summary;
  }catch(error){if(error.traceReceipt)evidence.traceValidation=error.traceReceipt;fail(error);}
  try{assert.deepEqual(await hydroSourcePin(game),source,'Source changed during diagnostic');}catch(error){fail(error);}
  const errors=[...evidence.errors,...(evidence.summary?.errors??[])];
  const check=(value,message)=>{if(!value)errors.push(message);};
  check(evidence.launches.length===1&&evidence.pages.length===1,'Expected one native browser and preview page');
  check(evidence.traceComplete?.dataLossOccurred===false,'Trace loss flag missing or data was lost');
  check(evidence.traceExport?.streamEof===true,'Raw trace stream did not reach EOF');
  check(evidence.responses.some(row=>row.kind==='application'&&row.bound)&&evidence.responses.every(row=>row.bound),'Application source receipts incomplete');
  check(evidence.summary&&evidence.traceValidation?.completeFile&&evidence.traceValidation?.completeDocument,'Full raw trace validation incomplete');
  evidence.verdict={diagnosticOnly:true,releaseAcceptance:false,collectionComplete:errors.length===0,attributionReady:errors.length===0,
   originalHarnessPassed:report?.passed??null,originalP95Ms:report?.p95Ms??null,originalStallsAbove250Ms:report?.stallsAbove250Ms??null,errors,
   limitations:['CPU sampling, debugger observation and the independent RAF observer add overhead; this run cannot qualify release performance.',
    'Post-window screenshot and classification marks enclose observed Playwright promise spans; temporal overlap is not screenshot causation or hardware readback timing.',
    'Browser/GPU process activity is retained, but it is not proof of hardware GPU execution timing or the cause of a delay.',
    'Original source files, raw traces, signed CPU time deltas and adverse frame samples are never replaced by summary data.']};
  evidence.status='finished';await save(resolve(output,'trace-evidence.json'),evidence);
  for(const restore of restores.reverse())restore();return evidence;
 }
 return {evidence,finishCapture,finalize,fail};
}
