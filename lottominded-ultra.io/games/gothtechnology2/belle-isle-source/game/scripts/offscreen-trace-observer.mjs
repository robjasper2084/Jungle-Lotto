/** Observe the unchanged desktop/full driver; add only the declared diagnostic query flags. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {observeMethod,cdp,installPageMarkers} from './sustained-trace-observer.mjs';
import {MARKER_PREFIX,sha256} from './sustained-trace-contract.mjs';
import {submissionResponseBody} from './sustained-submission-observer.mjs';
import {isOriginalFullTraceUrl,isOffscreenTraceUrl,offscreenTraceUrl,summarizeOffscreenTraceFile,offscreenTraceVerdict,OFFSCREEN_TRACE_LIMITATIONS} from './offscreen-trace-contract.mjs';
import {installOffscreenPassObserver} from './offscreen-pass-observer.mjs';

export const OFFSCREEN_TRACE_CATEGORIES=Object.freeze(['toplevel','devtools.timeline','disabled-by-default-devtools.timeline','blink.user_timing',
 'v8','disabled-by-default-v8.gc','renderer.scheduler','gpu','viz','cc','disabled-by-default-gpu.service']);
export const OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS=180_000;
export const OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS=35_000;
export const OFFSCREEN_TRACE_MAX_BYTES=1024*1024*1024;
const save=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n');
const errorText=error=>error?.stack||String(error);
/** The only intentional change to driver arguments. Preserve both URLs and
 * every other argument/result/error; never mask location or page.url(). */
export function installOffscreenNavigation(page,navigations,onFailure){
 const original=page.goto;
 page.goto=function(...args){
  let forwarded=args;
  try{
   const requestedUrl=args[0],url=offscreenTraceUrl(requestedUrl);
   navigations.push({requestedUrl,url});forwarded=[url,...args.slice(1)];
  }catch(error){onFailure(error);}
  return Reflect.apply(original,this,forwarded);
 };
}
/** Bound the whole accepted-read set independently of any body helper retries. */
export async function drainOffscreenTraceResponses(tasks,timeoutMs=OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS){
 assert.ok(Number.isFinite(timeoutMs)&&timeoutMs>0&&timeoutMs<=120_000,'Invalid accepted response drain deadline');
 const accepted=[...tasks];if(!accepted.length)return;let timer;
 const deadline=performance.now()+timeoutMs,expired=()=>Error('Accepted browser response reads exceeded the source-context close deadline ('+timeoutMs+' ms)');
 try{await Promise.race([
  Promise.allSettled(accepted),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(expired()),timeoutMs);}),
 ]);if(performance.now()>=deadline)throw expired();}finally{clearTimeout(timer);}
}
async function boundedPageSnapshot(page){
 let timer;
 try{return await Promise.race([
  page.evaluate(()=>({page:window.__belleNativeTraceEvidence?.()??null,raw:document.querySelector('#ride-profile textarea')?.value??null})),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Source page snapshot timed out')),15_000);}),
 ]);}finally{clearTimeout(timer);}
}
async function boundedOffscreenSnapshot(page){
 let timer;
 try{return await Promise.race([
  page.evaluate(()=>{
   const observer=window.__belleOffscreenPassEvidence;
   observer?.stop('source-context-close');
   return {url:location.href,evidence:observer?.snapshot()??null};
  }),
  new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Offscreen pass snapshot timed out')),30_000);}),
 ]);}finally{clearTimeout(timer);}
}

export async function installOffscreenTrace(chromium,{game,output,source,onFailure=()=>{}}){
 await mkdir(output,{recursive:true});
 const evidence={version:1,diagnosticOnly:true,releaseAcceptance:false,status:'starting',source,
  host:{platform:process.platform,arch:process.arch},lane:{device:'desktop',mode:'full',quality:'high',viewport:[1440,900,1],seconds:90},
  boundaries:{timelineStart:'before original browser probe',cpuStart:'after actual diagnostic navigation',rideSnapshot:null,offscreenSnapshot:null,recordingStop:null,
   timelineExport:'background after source recording stops; awaited only at browser close'},
  limitations:[...OFFSCREEN_TRACE_LIMITATIONS],errors:[],unsupported:[],launches:[],pages:[],navigations:[],receipts:[],
  browser:null,traceComplete:null,pageEvidence:null,profileAtKeyup:null,offscreenReceipt:null,cpu:null,summary:null,verdict:null,responseDrain:null,
  exportLimits:{deadlineMs:OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS,maximumBytes:OFFSCREEN_TRACE_MAX_BYTES}};
 const fail=error=>{evidence.errors.push(errorText(error));onFailure(error);};
 const optional=async(session,method)=>{try{return await cdp(session,method);}catch(error){evidence.unsupported.push({method,error:errorText(error)});return null;}};
 let browserSession,gameSession,gamePage,offscreenEvidence=null,recording=false,cpuRecording=false,responsesOpen=true,responseEvidenceSealed=false,keyCaptured=false,stopping,exporting,finishing;
 const pending=new Set();
 await save(resolve(output,'trace-evidence.json'),evidence);

 async function captureKeyup(){
  if(keyCaptured)return;keyCaptured=true;responsesOpen=false;
  const value=await boundedPageSnapshot(gamePage);
  assert.ok(value.page&&typeof value.raw==='string'&&value.raw.length,'Trusted keyup did not produce the original ride profile');
  evidence.pageEvidence=value.page;evidence.profileAtKeyup=JSON.parse(value.raw);
  evidence.boundaries.rideSnapshot='immediately after original trusted W-keyup';
  await writeFile(resolve(output,'profile-at-keyup.json'),value.raw+'\n');
  await save(resolve(output,'trusted-input.json'),value.page);
  // Do not stop/export here. The driver next reads its own browser/CDP counters.
 }
 function beginTimelineExport(){
  if(exporting||!browserSession||!recording)return;
  recording=false;
  exporting=(async()=>{
   let timer,onComplete;const deadline=performance.now()+OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS;
   const remaining=()=>{const value=deadline-performance.now();if(value<=0)throw Error('Timeline export exceeded its total deadline');return Math.min(15_000,value);};
   try{
    const ended=new Promise((resolveEnd,reject)=>{
     onComplete=resolveEnd;timer=setTimeout(()=>reject(Error('Timeline flush timed out after '+OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS+' ms')),OFFSCREEN_TRACE_FLUSH_TIMEOUT_MS);
    });
    browserSession.once('Tracing.tracingComplete',onComplete);
    try{await cdp(browserSession,'Tracing.end',{},remaining());evidence.traceComplete=await ended;remaining();}
    finally{clearTimeout(timer);browserSession.off('Tracing.tracingComplete',onComplete);}
    assert.ok(evidence.traceComplete.stream,'Missing raw timeline stream');
    const file=await open(resolve(output,'browser-trace.json'),'w');
    try{
     let done=false,bytes=0;
     while(!done){
      const chunk=await cdp(browserSession,'IO.read',{handle:evidence.traceComplete.stream,size:1024*1024},remaining());
      const value=Buffer.from(chunk.data,chunk.base64Encoded?'base64':'utf8');bytes+=value.length;
      assert.ok(bytes<=OFFSCREEN_TRACE_MAX_BYTES,'Raw timeline exceeds its retained byte limit');
      await file.writeFile(value);remaining();done=chunk.eof;
     }
    }finally{await file.close();await cdp(browserSession,'IO.close',{handle:evidence.traceComplete.stream});}
   }catch(error){fail(error);}
  })();
 }
 async function stopSourceRecording(reason){
  if(stopping)return stopping;
  stopping=(async()=>{
   responsesOpen=false;evidence.boundaries.recordingStop=reason;
   // Source-context close is called by the unchanged driver after its counter
   // snapshots and report.profile copy. Its own GPS checks remain untouched.
   if(gamePage&&!gamePage.isClosed()){
    try{
     if(!evidence.pageEvidence){
      const value=await boundedPageSnapshot(gamePage);evidence.pageEvidence=value.page;
      await save(resolve(output,'source-page-at-stop.json'),value);
     }
     if(gameSession){
      const [target,tree,metrics]=await Promise.all([
       cdp(gameSession,'Target.getTargetInfo'),cdp(gameSession,'Page.getFrameTree'),cdp(gameSession,'Performance.getMetrics'),
      ]);
      evidence.targetAtEnd=target;evidence.frameTree=tree;evidence.metricClockEnd=metrics;
     }
    }catch(error){fail(error);}
   }
   if(cpuRecording){
    cpuRecording=false;
    try{
     const result=await cdp(gameSession,'Profiler.stop');
     assert.ok(result.profile&&typeof result.profile==='object','CPU profile missing');
     evidence.cpu={file:'renderer.cpuprofile',samples:result.profile.samples?.length??0,startTime:result.profile.startTime,endTime:result.profile.endTime};
     await save(resolve(output,'renderer.cpuprofile'),result.profile);
    }catch(error){fail(error);}
   }
   // The potentially larger pass dictionary is copied after the unchanged
   // driver's immediate counters/profile and after CPU sampling has stopped.
   if(gamePage&&!gamePage.isClosed()){
    try{
     offscreenEvidence=await boundedOffscreenSnapshot(gamePage);
     const bytes=Buffer.from(JSON.stringify(offscreenEvidence,null,2)+'\n');
     await writeFile(resolve(output,'offscreen-passes.json'),bytes);
     evidence.offscreenReceipt={file:'offscreen-passes.json',bytes:bytes.length,sha256:sha256(bytes)};
     evidence.boundaries.offscreenSnapshot='source-context-close after original counters/profile and CPU stop';
    }catch(error){fail(error);}
   }
   if(browserSession)evidence.processesAtEnd=await optional(browserSession,'SystemInfo.getProcessInfo');
   beginTimelineExport();
   // Native response bodies still belong to this context. Finish every accepted
   // read before allowing its original close; a separate deadline covers the
   // complete read/hash/write task even if its body helper retries or stalls.
   evidence.responseDrain={timeoutMs:OFFSCREEN_TRACE_RESPONSE_DRAIN_TIMEOUT_MS,pendingAtStart:pending.size,completed:false,pendingAtClose:null};
   try{await drainOffscreenTraceResponses(pending);evidence.responseDrain.completed=true;}
   catch(error){fail(error);}
   finally{responseEvidenceSealed=true;evidence.responseDrain.pendingAtClose=pending.size;}
   // Deliberately do not await the 180-second flush/stream here. The original
   // context closes and its isolated GPS fixture proceeds while bytes export.
  })();return stopping;
 }
 async function finish(){
  if(finishing)return finishing;
  finishing=(async()=>{
   await stopSourceRecording('browser-close fallback after original report');
   await exporting;
   responsesOpen=false;
   let report=null;
   try{
    const bytes=await readFile(resolve(game,'output/sustained-profile/full/desktop/report.json'));
    report=JSON.parse(bytes);evidence.originalReportSha256=sha256(bytes);
    await writeFile(resolve(output,'original-report.json'),bytes);
   }catch(error){fail(error);}
   let cpu=null;
   try{const bytes=await readFile(resolve(output,'renderer.cpuprofile'));evidence.cpuProfileSha256=sha256(bytes);cpu=JSON.parse(bytes);}
   catch(error){fail(error);}
   try{
    // Hash/validate retained raw startup traces even if no CPU profile survived.
    const result=await summarizeOffscreenTraceFile(resolve(output,'browser-trace.json'),cpu,evidence.pageEvidence,offscreenEvidence);
    evidence.traceSha256=result.receipt.sha256;evidence.traceValidation=result.receipt;evidence.summary=result.summary;
   }catch(error){
    if(error.traceReceipt){evidence.traceValidation=error.traceReceipt;evidence.traceSha256=error.traceReceipt.sha256;}
    fail(error);
   }
   if(evidence.launches.length!==1||evidence.pages.filter(row=>row.observedGame).length!==1||evidence.navigations.length!==1)fail(Error('Expected one original Metal launch and one observed source page'));
   evidence.verdict=offscreenTraceVerdict({source,report,traceComplete:evidence.traceComplete,traceValidation:evidence.traceValidation,
    summary:evidence.summary,pageEvidence:evidence.pageEvidence,profileAtKeyup:evidence.profileAtKeyup,navigations:evidence.navigations,receipts:evidence.receipts,errors:evidence.errors});
   evidence.status='finished';if(!evidence.verdict.collectionComplete)onFailure(Error('Current native trace evidence incomplete'));
   await save(resolve(output,'trace-evidence.json'),evidence);
  })();return finishing;
 }
 observeMethod(chromium,'launch',{onError:fail,after:async(browser,args)=>{
  evidence.launches.push(args[0]);observeMethod(browser,'close',{before:finish,onError:fail});
  assert.deepEqual(args,[{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}],'Original native launch options changed');
  browserSession=await browser.newBrowserCDPSession();
  evidence.browser=await cdp(browserSession,'Browser.getVersion');
  evidence.systemInfo=await optional(browserSession,'SystemInfo.getInfo');
  evidence.processesAtStart=await optional(browserSession,'SystemInfo.getProcessInfo');
  const supported=await optional(browserSession,'Tracing.getCategories');
  evidence.categories={available:Array.isArray(supported?.categories)?supported.categories:null,requested:[...OFFSCREEN_TRACE_CATEGORIES],
   selected:[...OFFSCREEN_TRACE_CATEGORIES],enumerationAdvisory:true};
  await cdp(browserSession,'Tracing.start',{transferMode:'ReturnAsStream',streamFormat:'json',streamCompression:'none',
   traceConfig:{recordMode:'recordUntilFull',traceBufferSizeInKb:262144,includedCategories:[...OFFSCREEN_TRACE_CATEGORIES]}});
  recording=true;
  observeMethod(browser,'newPage',{onError:fail,after:async(page,args)=>{
   const entry={options:args[0]??null,observedGame:false};evidence.pages.push(entry);
   if(args[0]?.viewport?.width!==1440||args[0]?.viewport?.height!==900)return;
   assert.deepEqual(args,[{viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'}],'Original desktop page options changed');
   assert.ok(!gamePage,'Multiple observed source pages');gamePage=page;entry.observedGame=true;
   await page.addInitScript(installPageMarkers,{prefix:MARKER_PREFIX});
   await page.addInitScript(installOffscreenPassObserver,{timelineMarks:true,mainAssociations:true,gpuTimer:true,gpuTimerStride:8});
   observeMethod(page.keyboard,'up',{onError:fail,after:async(_result,args)=>{if(args[0]==='w')await captureKeyup();}});
   observeMethod(page.context(),'close',{before:()=>stopSourceRecording('source-context-close after original counters/profile and native GPS checks'),onError:fail});
   page.on('response',response=>{
    if(!responsesOpen)return;
    const url=new URL(response.url());
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!(url.pathname==='/'||/\.(?:js|css)$/.test(url.pathname)))return;
    const task=(async()=>{
     const file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).slice(1),expected=source.files.find(row=>row.file===file);
     assert.ok(expected,'Unbound application response: '+file);assert.equal(response.status(),200,'Application response failed');
     const bytes=await submissionResponseBody(response);
     if(responseEvidenceSealed)return;
     assert.equal(bytes.length,expected.bytes,'Application response length mismatch');assert.equal(sha256(bytes),expected.sha256,'Browser response/build hash mismatch');
     const retained='responses/'+expected.sha256+(file.endsWith('.js')?'.js':file.endsWith('.css')?'.css':'.html');
     await mkdir(resolve(output,'responses'),{recursive:true});await writeFile(resolve(output,retained),bytes);
     if(!responseEvidenceSealed)evidence.receipts.push({file,bytes:bytes.length,sha256:expected.sha256,url:response.url(),retained,receivedBy:'browser-response-body'});
    })().catch(error=>{if(!responseEvidenceSealed)fail(error);});pending.add(task);task.finally(()=>pending.delete(task));
   });
   installOffscreenNavigation(page,evidence.navigations,fail);
   observeMethod(page,'goto',{onError:fail,after:async(_response,args)=>{
    assert.ok(isOriginalFullTraceUrl(args[0]),'Original full-scene navigation changed');
    const navigation=evidence.navigations.at(-1);assert.ok(navigation&&isOffscreenTraceUrl(navigation.url),'Declared diagnostic navigation missing');
    gameSession=await page.context().newCDPSession(page);
    evidence.targetAtStart=await cdp(gameSession,'Target.getTargetInfo');
    assert.equal(evidence.targetAtStart.targetInfo.type,'page');assert.equal(evidence.targetAtStart.targetInfo.url,navigation.url,'Profiler attached to the wrong actual target');
    await cdp(gameSession,'Performance.enable',{timeDomain:'timeTicks'});
    evidence.metricClockStart=await cdp(gameSession,'Performance.getMetrics');
    evidence.pageClockStart=await page.evaluate(()=>({url:location.href,nowMs:performance.now(),timeOriginMs:performance.timeOrigin,wallTimeMs:Date.now()}));
    assert.equal(evidence.pageClockStart.url,navigation.url,'Page URL does not match the actual diagnostic navigation');
    await cdp(gameSession,'Profiler.enable');await cdp(gameSession,'Profiler.setSamplingInterval',{interval:1000});
    await cdp(gameSession,'Profiler.start');cpuRecording=true;
   }});
  }});
 }});
 return {evidence,finish};
}
