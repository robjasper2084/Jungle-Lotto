/** Additive native stack observer. It never changes an original result or native promise. */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {observeCompletion} from '../observer.mjs';
import {isGameUrl,sha256} from '../contract.mjs';
import {LIMITS,inspectOwnedProcesses,ownedProcessIds,parseSampleReport,validateOwnedProcesses,verifyProcessMetadata} from './identity.mjs';

const errorText=error=>error?.stack||String(error);
const desktopOptions=Object.freeze({viewport:Object.freeze({width:1440,height:900}),deviceScaleFactor:1,
 isMobile:false,hasTouch:false,reducedMotion:'reduce'});

/** Bind the exact original probe-close-game flow, not an arbitrary matching page.
 * The pinned original observer wraps newPage before this completion hook; both
 * receive the same returned Page. GPS later uses context.newPage, not this API.
 */
export function createOriginalGamePageBinding(browser,original,rows=[]){
 let probe,probeContext,game,gameContext;
 function observe(page,args,receiver){
  assert(rows.length<3,'Unexpected additional original browser page');
  const row={index:rows.length,argumentCount:args.length,options:structuredClone(args[0]??null),role:'unverified'};rows.push(row);
  try{
   const context=page.context();
   Object.assign(row,{receiverIsOwnedBrowser:receiver===browser,contextIsOwnedBrowser:context.browser()===browser,
    viewport:page.viewportSize(),url:page.url(),closed:page.isClosed(),originalEntry:structuredClone(original.pages?.[row.index]??null)});
   assert.equal(receiver,browser,'Page call used a different browser receiver');
   assert.equal(context.browser(),browser,'Page context belongs to another browser');
   assert.equal(row.closed,false,'Original page is already closed');assert.equal(row.url,'about:blank','Original page already navigated');
   assert.equal(original.pages.length,row.index+1,'Original page-observer sequence differs');
   if(row.index===0){
    assert.deepEqual(args,[],'The first original newPage is the zero-argument renderer probe');
    assert.deepEqual(row.originalEntry,{options:null,observedGame:false},'Original observer misidentified the probe');
    probe=page;probeContext=context;row.role='renderer-probe';return null;
   }
   assert.equal(row.index,1,'Only the original probe and game browser pages are permitted');
   assert.deepEqual(args,[desktopOptions],'Original desktop page options changed');
   assert(probe&&probe.isClosed(),'The original renderer probe was not closed before the game page');
   assert.notEqual(page,probe,'The game page aliases the renderer probe');assert.notEqual(context,probeContext,'The game shares the closed probe context');
   assert.deepEqual(row.viewport,desktopOptions.viewport,'Actual game viewport differs from the original desktop request');
   assert.deepEqual(row.originalEntry,{options:desktopOptions,observedGame:true},'Original observer did not bind this game-page call');
   row.probeClosedBeforeGame=true;row.role='original-game';game=page;gameContext=context;return game;
  }catch(error){row.error=errorText(error);throw error;}
 }
 function assertCurrent(){
  assert.equal(rows.length,2,'Exact original probe/game sequence is absent');assert(game&&probe,'Original game binding is unavailable');
  assert.equal(probe.isClosed(),true,'Renderer probe reopened');assert.equal(game.isClosed(),false,'Original game page closed');
  assert.equal(game.context(),gameContext);assert.equal(gameContext.browser(),browser,'Original game browser changed');
  const viewport=game.viewportSize(),url=game.url();assert.deepEqual(viewport,desktopOptions.viewport,'Original game viewport changed');
  assert(isGameUrl(url),'The unchanged original game page is unavailable');
  const target=original.targetAtStart?.targetInfo;
  assert(target&&target.type==='page'&&typeof target.targetId==='string'&&target.targetId&&
   typeof target.browserContextId==='string'&&target.browserContextId,'Original game target identity is absent');
  assert.equal(target.url,url,'Original observer target differs from the actual bound game URL');
  return {gamePageIndex:1,probeClosed:true,contextAndBrowserStillOwned:true,viewport,url,targetAtStart:structuredClone(original.targetAtStart),
   bindingBasis:'Same returned Page and receiver as the pinned original newPage observer; original CDP target came from that Page'};
 }
 return {observe,assertCurrent};
}

export function validateOriginalGamePageReceipt(rows,start,original){
 assert.equal(rows?.length,2,'Missing exact original probe/game page receipts');
 assert.deepEqual(original.pages,[{options:null,observedGame:false},{options:desktopOptions,observedGame:true}]);
 for(let i=0;i<2;i++){
  const row=rows[i];assert.equal(row.index,i);assert.equal(row.argumentCount,i);
  assert.deepEqual(row.options,original.pages[i].options);assert.deepEqual(row.originalEntry,original.pages[i]);
  assert.equal(row.receiverIsOwnedBrowser,true);assert.equal(row.contextIsOwnedBrowser,true);assert.equal(row.closed,false);
  assert.equal(row.url,'about:blank');assert.equal(row.error,undefined);assert.equal(row.role,i?'original-game':'renderer-probe');
 }
 assert.deepEqual(rows[1].viewport,desktopOptions.viewport);assert.equal(rows[1].probeClosedBeforeGame,true);
 assert.equal(start?.gamePageIndex,1);assert.equal(start.probeClosed,true);assert.equal(start.contextAndBrowserStillOwned,true);
 assert.deepEqual(start.viewport,desktopOptions.viewport);assert(isGameUrl(start.url));
 assert.deepEqual(start.targetAtStart,original.targetAtStart);assert.equal(start.targetAtStart.targetInfo.url,start.url);
 assert.equal(start.targetAtStart.targetInfo.type,'page');
 for(const key of ['targetId','browserContextId'])assert(typeof start.targetAtStart.targetInfo[key]==='string'&&start.targetAtStart.targetInfo[key]);
 return {verified:true,pages:2,originalGamePageIndex:1,sourceBoundPageAlias:true};
}

/** A synchronous before hook forwards the same arguments, receiver and exact promise. */
export function observeBefore(owner,key,before,onError=()=>{}){
 const descriptor=Object.getOwnPropertyDescriptor(owner,key),original=owner[key];
 const wrapped=function(...args){try{before(args,this);}catch(error){try{onError(error);}catch{}}
  return Reflect.apply(original,this,args);};
 Object.defineProperty(owner,key,{configurable:true,writable:true,value:wrapped});
 return()=>{if(owner[key]!==wrapped)return;if(descriptor)Object.defineProperty(owner,key,descriptor);else delete owner[key];};
}

export function validateNativeWindow(receipt,original){
 const markers=original?.pageEvidence?.markers??[];
 for(const label of ['profile-start-click','first-w-keydown','w-keyup'])assert.equal(markers.filter(row=>row.label===label).length,1,'Original trusted marker missing or duplicated: '+label);
 const down=markers.find(row=>row.label==='first-w-keydown').atMs,up=markers.find(row=>row.label==='w-keyup').atMs;
 assert(Number.isFinite(down)&&Number.isFinite(up)&&up>down,'Invalid original trusted W window');
 for(const key of ['wDownCompletedHostMs','launchRequestedHostMs','sampleStartObservedHostMs','sampleClosedObservedHostMs','wUpRequestedHostMs']){
  assert(Number.isFinite(receipt[key]),'Missing finite original/sampler host boundary: '+key);
 }
 assert(receipt.launchRequestedHostMs>=receipt.wDownCompletedHostMs,'Sampler was requested before original W completion');
 assert(receipt.sampleStartObservedHostMs>=receipt.launchRequestedHostMs,'Sampler start was observed before its launch request');
 assert(receipt.sampleStartObservedHostMs-receipt.wDownCompletedHostMs<=LIMITS.startDeadlineMs,'Sampler started after its bounded start window');
 assert(receipt.sampleClosedObservedHostMs>=receipt.sampleStartObservedHostMs,'Sampler closure was observed before its start');
 assert(receipt.sampleClosedObservedHostMs>=receipt.launchRequestedHostMs&&receipt.sampleClosedObservedHostMs<receipt.wUpRequestedHostMs,
  'Sampler closure was not observed before the original W-up call');
 assert(receipt.sampleClosedObservedHostMs-receipt.wDownCompletedHostMs<=LIMITS.totalDeadlineMs,'Sampler exceeded the bounded native observation window');
 assert.deepEqual(ownedProcessIds(original.processesAtEnd),receipt.identity.ids,'Original ending GPU identity changed');
 assert.equal(receipt.supervisor?.status,'completed','Native sampler is unavailable or incomplete');
 assert.deepEqual(receipt.supervisor?.errors,[]);assert.deepEqual(receipt.errors,[]);
 assert(receipt.supervisor.files.some(file=>file.file==='sample.txt'&&file.nativeIdentity&&file.bytes>0),'Source-bound native stack report is absent');
 assert.equal(original.verdict?.collectionComplete,true,'Original full trace collection is not valid');
 return {contained:true,ordering:'Original trusted keydown precedes completed down call; sampler closes before the original up call is forwarded',
  originalTrustedDownMs:down,originalTrustedUpMs:up,originalTrustedDurationMs:up-down,
  samplerHostEnvelopeMs:receipt.sampleClosedObservedHostMs-receipt.launchRequestedHostMs,
  originalCollectionComplete:original.verdict?.collectionComplete??null,originalHarnessPassed:original.verdict?.originalHarnessPassed??null};
}

export function createGpuLifecycle({original,output,source,diagnosticSource,prepare,launch,persist=async()=>{},now=()=>performance.now(),wall=()=>Date.now(),
 setTimer=setTimeout,clearTimer=clearTimeout}){
 const receipt={schema:1,diagnosticOnly:true,releaseAcceptance:false,source,diagnosticSource,limits:LIMITS,
  status:'waiting-for-original-W',errors:[],unsupported:[],stops:[],heartbeatCompletions:0,
  originalExitCodeNeverChanged:true,originalNativeCallsNeverAwaitObserver:true,originalTraceAndCpuUnchanged:true};
 let child,attempted=false,released=false,closed=false,startTimer,totalTimer,finalizing;
 const save=()=>{try{Promise.resolve(persist(receipt)).catch(()=>{});}catch{}};
 const fail=(where,error)=>{receipt.errors.push(where+': '+errorText(error));receipt.status='unavailable';save();};
 function stop(reason){
  if(!closed){receipt.stops.push({reason,hostMs:now()});
   try{if(child?.connected)child.send({type:'stop',reason},()=>{});}catch(error){fail('sampler stop',error);}}
 }
 async function begin(){
  try{
   receipt.identity=await prepare();
   assert.deepEqual(receipt.errors,[],'An earlier supplemental identity/setup failure prevents sampling');
   assert(!released&&now()-receipt.wDownCompletedHostMs<LIMITS.startDeadlineMs,'Native W sampling start boundary has closed');
   receipt.launchRequestedHostMs=now();
   child=launch({output,identity:receipt.identity,initialProcessInfo:original.processesAtStart,
    currentProcessInfo:receipt.identity.currentProcessInfo,
    latestStartUnixMs:wall()+Math.max(0,LIMITS.startDeadlineMs-(now()-receipt.wDownCompletedHostMs))});
   child.on('message',message=>{
    if(message?.kind==='sample-start'){
     receipt.sampleStartObservedHostMs=now();receipt.sampleCommand=message.sample;receipt.samplerPid=message.samplerPid;
     if(released||receipt.sampleStartObservedHostMs-receipt.wDownCompletedHostMs>LIMITS.startDeadlineMs){fail('sampler start',Error('Late sample start'));stop('late-start');}
     else{receipt.status='sampling';clearTimer(startTimer);}
    }else if(message?.kind==='sample-close'){
     receipt.sampleClosedObservedHostMs=now();receipt.sampleExit=message.exit;closed=true;clearTimer(startTimer);clearTimer(totalTimer);
    }else if(message?.kind==='finished'){
     receipt.supervisor=message.receipt;receipt.status=message.receipt.status==='completed'?'collected-awaiting-original-boundaries':'unavailable';
    }
    save();
   });
   child.once('error',error=>{fail('supervisor process',error);stop('supervisor-error');});
   child.once('exit',(code,signal)=>{receipt.supervisorExit={code,signal,hostMs:now()};
    if(!closed){fail('supervisor exit',Error('Supervisor ended without a sampler-close receipt'));clearTimer(startTimer);clearTimer(totalTimer);}save();});
   // The child is wholly owned and has an independent ordinary-user watchdog.
   child.send({type:'start',request:{output,identity:receipt.identity,initialProcessInfo:original.processesAtStart,
    currentProcessInfo:receipt.identity.currentProcessInfo,latestStartUnixMs:wall()+Math.max(0,LIMITS.startDeadlineMs-(now()-receipt.wDownCompletedHostMs))}},error=>{if(error)fail('supervisor start message',error);});
   child.unref?.();child.channel?.unref?.();save();
  }catch(error){receipt.unsupported.push(errorText(error));receipt.status='unavailable';closed=true;clearTimer(startTimer);clearTimer(totalTimer);save();}
 }
 function downCompleted(args){
  if(args[0]!=='w'||released)return;
  if(attempted){receipt.heartbeatCompletions++;return;}
  if(original.status!=='armed'||original.stop)return;
  attempted=true;receipt.wDownCompletedHostMs=now();receipt.wDownCompletedUnixMs=wall();
  if(args.length!==1){fail('original down arguments',Error('Expected the unchanged one-argument W call'));closed=true;return;}
  startTimer=setTimer(()=>{if(!receipt.sampleStartObservedHostMs){fail('start deadline',Error('Owned sampler did not start within five seconds'));released=true;stop('start-deadline');}},LIMITS.startDeadlineMs);
  totalTimer=setTimer(()=>{if(!closed){fail('total deadline',Error('Owned sampler exceeded sixty seconds'));stop('total-deadline');}},LIMITS.totalDeadlineMs);
  void begin();save();
 }
 function upRequested(args){
  if(args[0]!=='w'||!attempted||receipt.wUpRequestedHostMs!==undefined)return;
  released=true;receipt.wUpRequestedHostMs=now();
  if(args.length!==1)fail('original up arguments',Error('Expected the unchanged one-argument W call'));
  if(!closed){fail('native W boundary',Error('Original W-up arrived before sampler closure'));stop('original-W-up');}
  clearTimer(startTimer);clearTimer(totalTimer);save();
 }
 function closeRequested(reason){released=true;if(!closed)stop(reason);clearTimer(startTimer);clearTimer(totalTimer);save();}
 async function finalize(){
  if(finalizing)return finalizing;
  finalizing=(async()=>{
   try{receipt.containment=validateNativeWindow(receipt,original);receipt.status='complete';}
   catch(error){receipt.status='unavailable';receipt.finalValidationError=errorText(error);}
   receipt.originalResult={collectionComplete:original.verdict?.collectionComplete??null,originalHarnessPassed:original.verdict?.originalHarnessPassed??null};
   await persist(receipt);return receipt;
  })();return finalizing;
 }
 return {receipt,downCompleted,upRequested,closeRequested,finalize,fail};
}

export function installOwnedGpuStackObserver(chromium,{observer,output,source,diagnosticSource}){
 const directory=resolve(output,'owned-gpu');let persistQueue=mkdir(directory,{recursive:true});
 const persist=receipt=>{const bytes=JSON.stringify(receipt,null,2)+'\n';persistQueue=persistQueue.then(()=>writeFile(resolve(directory,'observer.json'),bytes)).catch(error=>{
  console.error('Owned GPU diagnostic receipt write failed:',String(error));});return persistQueue;};
 let browserSession,sessionReady,gamePage,pageBinding,browserSeen=false;
 const lifecycle=createGpuLifecycle({original:observer.evidence,output:directory,source,diagnosticSource,persist,
  prepare:async()=>{
   assert.equal(process.platform,'darwin','The native sampler is only available on macOS');
   assert(gamePage&&isGameUrl(gamePage.url()),'The unchanged original game page is unavailable');
   lifecycle.receipt.pageBindingAtStart=pageBinding.assertCurrent();
   assert.equal(observer.evidence.launches.length,1,'Sampling requires the single owned original browser');
   await sessionReady;assert(browserSession,'Owned browser CDP session is unavailable');
   let timer;const current=await Promise.race([browserSession.send('SystemInfo.getProcessInfo'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned process inventory deadline')),LIMITS.metadataTimeoutMs);})]).finally(()=>clearTimeout(timer));
   const identity=await inspectOwnedProcesses({initial:observer.evidence.processesAtStart,current,uid:process.getuid?.(),
    record:value=>writeFile(resolve(directory,'process-metadata-before-launch.json'),JSON.stringify(value,null,2)+'\n')});
   return {...identity,currentProcessInfo:current};
  },
  launch:()=>fork(fileURLToPath(new URL('./supervisor.mjs',import.meta.url)),[],{execArgv:[],env:{...process.env,NODE_OPTIONS:''},stdio:['ignore','ignore','ignore','ipc']})});
 const onError=error=>lifecycle.fail('supplemental observation',error);
 try{
  observeCompletion(chromium,'launch',{onError,after:(browser,args)=>{
   assert(!browserSeen,'More than one browser cannot be sampled');browserSeen=true;
   assert.deepEqual(args,[{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}]);
   lifecycle.receipt.pageCalls=[];pageBinding=createOriginalGamePageBinding(browser,observer.evidence,lifecycle.receipt.pageCalls);
   let timer;sessionReady=Promise.race([browser.newBrowserCDPSession().then(session=>{browserSession=session;}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned browser session deadline')),LIMITS.metadataTimeoutMs);})])
    .catch(onError).finally(()=>clearTimeout(timer));
   observeBefore(browser,'close',()=>lifecycle.closeRequested('original-browser-close'),onError);
   observeCompletion(browser,'close',{onError,after:()=>lifecycle.finalize(),onRejected:()=>lifecycle.finalize()});
   observeCompletion(browser,'newPage',{onError,after:(page,pageArgs,receiver)=>{
    const selected=pageBinding.observe(page,pageArgs,receiver);void persist(lifecycle.receipt);if(!selected)return;gamePage=selected;
    observeCompletion(page.keyboard,'down',{onError,after:(_value,args)=>lifecycle.downCompleted(args),onRejected:error=>lifecycle.fail('original down rejected',error)});
    observeBefore(page.keyboard,'up',args=>lifecycle.upRequested(args),onError);
    observeBefore(page.context(),'close',()=>lifecycle.closeRequested('original-context-close'),onError);
    page.on('close',()=>lifecycle.closeRequested('original-page-closed'));
   }});
  }});
  process.once('beforeExit',()=>{lifecycle.closeRequested('original-process-before-exit');void lifecycle.finalize().catch(onError);});
  process.once('exit',()=>lifecycle.closeRequested('original-process-exit'));
 }catch(error){onError(error);}
 void persist(lifecycle.receipt);return lifecycle;
}

/** Additive raw-output validation runs through the existing supplemental verify command. */
export async function verifyOwnedGpuEvidence(evidenceDirectory){
 const capture=resolve(evidenceDirectory,'capture'),directory=resolve(capture,'owned-gpu');
 const result={schema:1,diagnosticOnly:true,releaseAcceptance:false,passed:false,originalResultReplaced:false,errors:[]};
 try{
  const receipt=JSON.parse(await readFile(resolve(directory,'observer.json'),'utf8'));
  const original=JSON.parse(await readFile(resolve(capture,'trace-evidence.json'),'utf8'));
  assert.deepEqual(receipt.source,original.source,'Sampler application/build binding differs from the original observer');
  assert.deepEqual(receipt.diagnosticSource,original.diagnosticSource,'Sampler diagnostic source binding differs');
  assert.equal(receipt.status,'complete','Sampler did not complete its native interval validation');
  result.pageBinding=validateOriginalGamePageReceipt(receipt.pageCalls,receipt.pageBindingAtStart,original);
  result.containment=validateNativeWindow(receipt,original);
  const supervisor=JSON.parse(await readFile(resolve(directory,'supervisor.json'),'utf8'));
  assert.deepEqual(supervisor,receipt.supervisor,'Supervisor raw receipt differs from the observed IPC receipt');
  assert.deepEqual(supervisor.limits,LIMITS);assert.deepEqual(receipt.limits,LIMITS);
  const expectedArgs=[String(receipt.identity.ids.gpu),String(LIMITS.sampleSeconds),String(LIMITS.sampleIntervalMs),'-f',resolve(directory,'sample.txt')];
  assert.equal(supervisor.sample.command,'/usr/bin/sample');assert.deepEqual(supervisor.sample.args,expectedArgs);
  const selected=validateOwnedProcesses({initial:original.processesAtStart,current:receipt.identity.currentProcessInfo,
   browser:receipt.identity.browser,gpu:receipt.identity.gpu,uid:receipt.identity.uid});
  assert.deepEqual(selected.ids,receipt.identity.ids);
  const metadata=[];
  async function verifyMetadata(file,identity,previous=null){
   const bytes=await readFile(resolve(directory,file));
   const replay=await verifyProcessMetadata(JSON.parse(bytes),{initial:original.processesAtStart,
    current:receipt.identity.currentProcessInfo,identity,previous});
   metadata.push({file,bytes:bytes.length,sha256:sha256(bytes),replay});
  }
  await verifyMetadata('process-metadata-before-launch.json',receipt.identity);
  assert.equal(supervisor.preparation.processMetadataFile,'process-metadata-supervisor-before.json');
  await verifyMetadata(supervisor.preparation.processMetadataFile,supervisor.preparation.identity,receipt.identity);
  const files=[];let total=0;
  assert.deepEqual(supervisor.files.map(row=>row.file).sort(),['sample.stderr.log','sample.stdout.log','sample.txt']);
  for(const row of supervisor.files){
   assert(!row.error,'Native sampler file receipt contains an error');
   const bytes=await readFile(resolve(directory,row.file));total+=bytes.length;assert(total<=LIMITS.maximumOutputBytes,'Native sampler output exceeds its bound');
   assert.equal(bytes.length,row.bytes);assert.equal(sha256(bytes),row.sha256,'Native sampler raw bytes changed');
   if(row.file==='sample.txt'){
    assert.deepEqual(parseSampleReport(bytes.toString('utf8'),receipt.identity),row.nativeIdentity);
    const after=row.processIdentityAfter;
    validateOwnedProcesses({initial:original.processesAtStart,current:receipt.identity.currentProcessInfo,
     browser:after.browser,gpu:after.gpu,uid:after.uid,previous:receipt.identity});
    assert.equal(row.processMetadataFile,'process-metadata-after-sample.json');
    await verifyMetadata(row.processMetadataFile,after,supervisor.preparation.identity);
   }
   files.push({file:row.file,bytes:bytes.length,sha256:row.sha256});
  }
  result.files=files;result.processMetadata=metadata;result.originalHarnessPassed=original.verdict.originalHarnessPassed;result.passed=true;
 }catch(error){result.errors.push(errorText(error));}
 await writeFile(resolve(evidenceDirectory,'owned-gpu-validation.json'),JSON.stringify(result,null,2)+'\n');
 assert(result.passed,'Owned-GPU diagnostic unavailable: '+result.errors.join('; '));return result;
}
