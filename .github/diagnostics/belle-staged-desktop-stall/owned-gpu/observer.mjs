/** Additive native stack observer. It never changes an original result or native promise. */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {observeCompletion} from '../observer.mjs';
import {isGameUrl,sha256} from '../contract.mjs';
import {LIMITS,inspectOwnedProcesses,ownedProcessIds,parseSampleReport,validateOwnedProcesses} from './identity.mjs';

const errorText=error=>error?.stack||String(error);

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
 let browserSession,sessionReady,gamePage,browserSeen=false;
 const lifecycle=createGpuLifecycle({original:observer.evidence,output:directory,source,diagnosticSource,persist,
  prepare:async()=>{
   assert.equal(process.platform,'darwin','The native sampler is only available on macOS');
   assert(gamePage&&isGameUrl(gamePage.url()),'The unchanged original game page is unavailable');
   assert.equal(observer.evidence.launches.length,1,'Sampling requires the single owned original browser');
   await sessionReady;assert(browserSession,'Owned browser CDP session is unavailable');
   let timer;const current=await Promise.race([browserSession.send('SystemInfo.getProcessInfo'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned process inventory deadline')),LIMITS.metadataTimeoutMs);})]).finally(()=>clearTimeout(timer));
   const identity=await inspectOwnedProcesses({initial:observer.evidence.processesAtStart,current,uid:process.getuid?.()});
   return {...identity,currentProcessInfo:current};
  },
  launch:()=>fork(fileURLToPath(new URL('./supervisor.mjs',import.meta.url)),[],{execArgv:[],env:{...process.env,NODE_OPTIONS:''},stdio:['ignore','ignore','ignore','ipc']})});
 const onError=error=>lifecycle.fail('supplemental observation',error);
 try{
  observeCompletion(chromium,'launch',{onError,after:(browser,args)=>{
   assert(!browserSeen,'More than one browser cannot be sampled');browserSeen=true;
   assert.deepEqual(args,[{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}]);
   let timer;sessionReady=Promise.race([browser.newBrowserCDPSession().then(session=>{browserSession=session;}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned browser session deadline')),LIMITS.metadataTimeoutMs);})])
    .catch(onError).finally(()=>clearTimeout(timer));
   observeBefore(browser,'close',()=>lifecycle.closeRequested('original-browser-close'),onError);
   observeCompletion(browser,'close',{onError,after:()=>lifecycle.finalize(),onRejected:()=>lifecycle.finalize()});
   observeCompletion(browser,'newPage',{onError,after:(page,pageArgs)=>{
    if(gamePage)return;
    assert.deepEqual(pageArgs,[{viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'}]);gamePage=page;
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
  result.containment=validateNativeWindow(receipt,original);
  const supervisor=JSON.parse(await readFile(resolve(directory,'supervisor.json'),'utf8'));
  assert.deepEqual(supervisor,receipt.supervisor,'Supervisor raw receipt differs from the observed IPC receipt');
  assert.deepEqual(supervisor.limits,LIMITS);assert.deepEqual(receipt.limits,LIMITS);
  const expectedArgs=[String(receipt.identity.ids.gpu),String(LIMITS.sampleSeconds),String(LIMITS.sampleIntervalMs),'-f',resolve(directory,'sample.txt')];
  assert.equal(supervisor.sample.command,'/usr/bin/sample');assert.deepEqual(supervisor.sample.args,expectedArgs);
  const selected=validateOwnedProcesses({initial:original.processesAtStart,current:receipt.identity.currentProcessInfo,
   browser:receipt.identity.browser,gpu:receipt.identity.gpu,uid:receipt.identity.uid});
  assert.deepEqual(selected.ids,receipt.identity.ids);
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
   }
   files.push({file:row.file,bytes:bytes.length,sha256:row.sha256});
  }
  result.files=files;result.originalHarnessPassed=original.verdict.originalHarnessPassed;result.passed=true;
 }catch(error){result.errors.push(errorText(error));}
 await writeFile(resolve(evidenceDirectory,'owned-gpu-validation.json'),JSON.stringify(result,null,2)+'\n');
 assert(result.passed,'Owned-GPU diagnostic unavailable: '+result.errors.join('; '));return result;
}
