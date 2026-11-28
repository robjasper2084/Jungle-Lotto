/** Independent ordinary-user deadline for the single owned /usr/bin/sample child. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,open,readFile,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LIMITS,inspectOwnedProcesses,parseSampleReport} from './identity.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const text=error=>error?.stack||String(error);

/** The injected clock/process adapter permits deadline tests without any sampling. */
export function createSampleSupervisor(request,{prepare,launch,finish,measure=async()=>0,emit=()=>{},now=()=>performance.now(),wall=()=>Date.now(),
 setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let child,started=false,closed=false,stopping=false,killTimer,deadlineTimer,sizeTimer;
 let resolveDone;const done=new Promise(resolve=>{resolveDone=resolve;});
 const receipt={schema:1,diagnosticOnly:true,releaseAcceptance:false,status:'waiting',limits:LIMITS,
  supervisorStartedMs:now(),sample:null,stops:[],errors:[],exit:null};
 const notify=(kind,extra={})=>{try{emit({kind,...extra});}catch(error){receipt.errors.push(text(error));}};
 async function complete(exit){
  if(closed)return;closed=true;clearTimer(deadlineTimer);clearTimer(killTimer);clearTimer(sizeTimer);receipt.exit=exit;receipt.closedMs=now();
  notify('sample-close',{exit,supervisorElapsedMs:receipt.closedMs-receipt.supervisorStartedMs});
  try{receipt.files=await finish(receipt);}catch(error){receipt.errors.push(text(error));}
  receipt.status=!stopping&&exit?.code===0&&!receipt.errors.length?'completed':'unavailable';
  notify('finished',{receipt});resolveDone(receipt);
 }
 function stop(reason){
  if(closed)return;receipt.stops.push({reason,atMs:now()});
  if(stopping)return;stopping=true;
  if(child){
   killTimer??=setTimer(()=>{if(!closed){try{child.kill('SIGKILL');}catch(error){receipt.errors.push(text(error));}}},LIMITS.killGraceMs);
   try{child.kill('SIGTERM');}catch(error){receipt.errors.push(text(error));}
  }else void complete({code:null,signal:null,reason});
 }
 async function checkSize(){
  if(closed)return;
  try{const bytes=await measure();if(closed)return;assert(Number.isSafeInteger(bytes)&&bytes>=0,'Invalid sampler output size');
   receipt.maximumObservedOutputBytes=Math.max(receipt.maximumObservedOutputBytes||0,bytes);
   if(bytes>LIMITS.maximumOutputBytes){receipt.errors.push('Native sampler output budget exceeded');stop('output-budget');return;}
  }catch(error){receipt.errors.push(text(error));stop('output-size-observation');return;}
  if(!closed&&!stopping)sizeTimer=setTimer(()=>{void checkSize();},1000);
 }
 function start(){
  if(started||closed)return done;started=true;receipt.status='preparing';
  deadlineTimer=setTimer(()=>stop('supervisor-deadline'),LIMITS.supervisorDeadlineMs);
  void(async()=>{try{
   assert(Number.isFinite(request.latestStartUnixMs),'Missing bounded start deadline');
   receipt.preparation=await prepare(request,()=>!closed&&!stopping);
   assert(!stopping&&wall()<request.latestStartUnixMs,'Sampling start window already closed');
   if(closed)return;
   receipt.sample={command:'/usr/bin/sample',args:[String(receipt.preparation.identity.ids.gpu),String(LIMITS.sampleSeconds),String(LIMITS.sampleIntervalMs),'-f',resolve(request.output,'sample.txt')],
    startMs:now(),startUnixMs:wall()};
   child=launch(receipt.sample,receipt.preparation);receipt.status='sampling';
   assert(child&&typeof child.kill==='function'&&typeof child.on==='function'&&typeof child.once==='function','Missing owned sampler handle');
   // Spawn and failed-termination errors are not process-closure evidence. Keep
   // listening for repeated errors and retain both watchdogs until actual close.
   child.on('error',error=>{receipt.errors.push(text(error));stop('sampler-process-error');});
   child.once('close',(code,signal)=>{void complete({code,signal});});
   sizeTimer=setTimer(()=>{void checkSize();},1000);
   notify('sample-start',{sample:receipt.sample,samplerPid:child.pid??null});
  }catch(error){receipt.errors.push(text(error));
   if(child)stop('sampler-setup-error');else await complete({code:null,signal:null,error:String(error)});
  }})();
  return done;
 }
 return {receipt,start,stop,done};
}

async function nativeAdapters(request){
 assert.equal(process.platform,'darwin','Native macOS sampler is unavailable on this platform');
 assert(Number.isSafeInteger(process.getuid?.())&&process.getuid()>0,'No elevated sampler is permitted');
 assert.equal(resolve(request.output),request.output,'An absolute diagnostic output directory is required');
 await mkdir(request.output,{recursive:true});
 let descriptors=[];
 return {
  prepare:async(_request,active)=>{
   const processMetadataFile='process-metadata-supervisor-before.json';
   const identity=await inspectOwnedProcesses({initial:request.initialProcessInfo,current:request.currentProcessInfo,
    uid:process.getuid(),previous:request.identity,
    record:value=>writeFile(resolve(request.output,processMetadataFile),JSON.stringify(value,null,2)+'\n')});
   assert(active(),'Sampler preparation was cancelled');
   const binary=await readFile('/usr/bin/sample'),metadata=await stat('/usr/bin/sample');
   assert(active(),'Sampler preparation was cancelled');
   assert(metadata.isFile()&&(metadata.mode&0o111),'Installed native sampler is not executable');
   const tool={path:'/usr/bin/sample',bytes:binary.length,sha256:hash(binary),mode:metadata.mode};
   try{const man=await readFile('/usr/share/man/man1/sample.1');tool.manual={path:'/usr/share/man/man1/sample.1',bytes:man.length,sha256:hash(man)};
    await writeFile(resolve(request.output,'installed-sample-manual.txt'),man,{flag:'wx'});
   }catch(error){tool.manualUnavailable=String(error);}
   assert(active(),'Sampler preparation was cancelled');
   const stdout=await open(resolve(request.output,'sample.stdout.log'),'wx');descriptors.push(stdout);
   if(!active()){await stdout.close();descriptors=[];throw Error('Sampler preparation was cancelled');}
   const stderr=await open(resolve(request.output,'sample.stderr.log'),'wx');descriptors.push(stderr);
   if(!active()){for(const handle of descriptors)await handle.close();descriptors=[];throw Error('Sampler preparation was cancelled');}
   return {identity,tool,processMetadataFile};
  },
  launch:sample=>{
   const child=spawn(sample.command,sample.args,{shell:false,stdio:['ignore',descriptors[0].fd,descriptors[1].fd]});
   for(const handle of descriptors)void handle.close();descriptors=[];return child;
  },
  measure:async()=>{let total=0;for(const name of ['sample.stdout.log','sample.stderr.log','sample.txt']){
   try{total+=(await stat(resolve(request.output,name))).size;}catch(error){if(error.code!=='ENOENT')throw error;}
  }return total;},
  finish:async receipt=>{
   for(const handle of descriptors)await handle.close();descriptors=[];
   const files=[];
   for(const name of ['sample.stdout.log','sample.stderr.log','sample.txt']){
    try{const path=resolve(request.output,name),info=await stat(path);assert(info.size<=LIMITS.maximumOutputBytes,'Native sampler output exceeds its bounded review size');
     const bytes=await readFile(path);const row={file:name,bytes:bytes.length,sha256:hash(bytes)};
     if(name==='sample.txt'&&receipt.exit?.code===0){row.nativeIdentity=parseSampleReport(bytes.toString('utf8'),receipt.preparation.identity);
      row.processMetadataFile='process-metadata-after-sample.json';
      row.processIdentityAfter=await inspectOwnedProcesses({initial:request.initialProcessInfo,current:request.currentProcessInfo,
       uid:process.getuid(),previous:receipt.preparation.identity,
       record:value=>writeFile(resolve(request.output,row.processMetadataFile),JSON.stringify(value,null,2)+'\n')});}
     files.push(row);
    }catch(error){files.push({file:name,error:text(error)});if(name==='sample.txt'||receipt.exit?.code===0)receipt.errors.push(text(error));}
   }
   return files;
  }
 };
}

async function main(){
 let supervisor,received=false,pendingStop;const emit=value=>{if(process.connected)process.send(value,()=>{});};
 // No original driver, browser or GPU process is ever signalled here.
 const stop=reason=>{pendingStop=reason;supervisor?.stop(reason);};
 process.on('disconnect',()=>stop('parent-disconnected'));
 process.on('SIGTERM',()=>stop('supervisor-termination'));
 process.on('message',async message=>{
  if(message?.type==='stop'){stop(message.reason||'parent-stop');return;}
  if(received||message?.type!=='start')return;received=true;
  const request=message.request;
  try{
   const adapters=await nativeAdapters(request);
   supervisor=createSampleSupervisor(request,{...adapters,emit});
   if(pendingStop||!process.connected)supervisor.stop(pendingStop||'parent-disconnected');
   await supervisor.start();
   await writeFile(resolve(request.output,'supervisor.json'),JSON.stringify(supervisor.receipt,null,2)+'\n');
   if(process.connected)process.disconnect();
  }catch(error){
   const receipt={schema:1,diagnosticOnly:true,releaseAcceptance:false,status:'unavailable',errors:[text(error)]};
   emit({kind:'finished',receipt});
   try{await writeFile(resolve(request.output,'supervisor.json'),JSON.stringify(receipt,null,2)+'\n');}catch{/* Parent retains the failure independently. */}
   if(process.connected)process.disconnect();
  }
 });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
