/** Native focus/visibility require an externally launched Chrome default context.
 * Playwright-created contexts enable focus emulation, even in headed Chrome. */
import assert from 'node:assert/strict';
import {execFile,execFileSync,spawn} from 'node:child_process';
import {rmSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';

export const FRAME_TARGET_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STARTUP_TIMEOUT=30000,SHUTDOWN_TIMEOUT=1000,PROCESS_INVENTORY_TIMEOUT=1000,PROCESS_MAX_BUFFER=1024*1024;
const execFileAsync=promisify(execFile),PROCESS_FIELDS=['-A','-o','pid=,ppid=,pgid=,uid=,stat='];
const processOptions=()=>({encoding:'utf8',timeout:PROCESS_INVENTORY_TIMEOUT,killSignal:'SIGKILL',maxBuffer:PROCESS_MAX_BUFFER});
const censusReceipt=()=>({command:'/bin/ps',args:[...PROCESS_FIELDS],timeoutMs:PROCESS_INVENTORY_TIMEOUT,maxBufferBytes:PROCESS_MAX_BUFFER,startedAtMs:performance.now()});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function bounded(promise,ms,message){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]);}
 finally{clearTimeout(timer);}
}
function failureDetails(error){
 const stdout=error?.stdout==null?null:String(error.stdout),stderr=error?.stderr==null?null:String(error.stderr);
 return {name:error?.name??'Error',message:error?.message??String(error),stack:error?.stack??null,
  code:error?.code??null,errno:error?.errno??null,syscall:error?.syscall??null,
  signal:error?.signal??null,killed:typeof error?.killed==='boolean'?error.killed:null,
  cmd:typeof error?.cmd==='string'?error.cmd.slice(0,4096):null,
  stdoutBytes:stdout===null?null:Buffer.byteLength(stdout),stderrBytes:stderr===null?null:Buffer.byteLength(stderr),
  stderrTail:stderr===null?null:stderr.slice(-4096),
  ...(error instanceof AggregateError?{errors:Array.from(error.errors,failureDetails)}:{})};
}

/** Both macOS and Linux ps support these numeric fields. Parse the complete -A
 * listing before filtering: failed/partial inventory must never mean empty. */
export function parseFrameTargetProcessGroup(output,pgid){
 assert(Number.isSafeInteger(pgid)&&pgid>0,'Invalid owned process group');
 assert(typeof output==='string'&&output.trim(),'Empty process inventory');
 const processes=output.trim().split(/\r?\n/).map(line=>{
  const fields=line.trim().split(/\s+/);
  assert(fields.length===5&&fields.slice(0,4).every(value=>/^\d+$/.test(value)),'Malformed process inventory');
  const [pid,ppid,group,uid]=fields.slice(0,4).map(Number);
  assert([pid,ppid,group,uid].every(Number.isSafeInteger),'Invalid numeric process inventory');
  return {pid,ppid,pgid:group,uid,state:fields[4]};
 });
 assert(new Set(processes.map(row=>row.pid)).size===processes.length,'Duplicate process inventory');
 return {leader:processes.find(row=>row.pid===pgid)??null,members:processes.filter(row=>row.pgid===pgid)};
}
// ps may append documented BSD/Linux flags. Unknown state text stays live.
const isLive=row=>!/^Z[+<>AELNSsVWXl]*$/.test(row.state);
const stopped=snapshot=>!snapshot.members.some(isLive)&&(!snapshot.leader||!isLive(snapshot.leader));
function assertOwnedGroup(snapshot,pid,uid,leaderHasExited){
 if(snapshot.leader&&isLive(snapshot.leader)){
  assert(!leaderHasExited,'A live process reused the exited Chrome leader PID');
  assert(snapshot.leader.pgid===pid&&snapshot.leader.uid===uid,'Owned Chrome leader changed process-group identity');
 }
 assert(snapshot.members.filter(isLive).every(row=>row.uid===uid),'Owned Chrome group contains a live process with a different UID');
}
async function readProcessGroup(pid){
 const {stdout}=await execFileAsync('/bin/ps',PROCESS_FIELDS,processOptions());
 return parseFrameTargetProcessGroup(stdout,pid);
}

/** Injectable syscall/inventory functions cover failure policy without claiming
 * to simulate a browser. The real launcher always uses the native defaults. */
export async function stopFrameTargetProcessGroup({pid,uid,leaderExited,record=()=>{},inspect=readProcessGroup,signal=(group,name)=>process.kill(-group,name)}){
 const signalErrors=[];let leaderExitRefreshUsed=false;
 for(const name of ['SIGTERM','SIGKILL']){
  let deadline=null;
  const observe=async()=>{
   const row={signal:name,pgid:pid,leaderExited:leaderExited(),census:censusReceipt(),
    graceRemainingMs:deadline===null?null:Math.max(0,deadline-performance.now())};
   try{
    const exitedBeforeRead=row.leaderExited;
    const snapshot=await inspect(pid,PROCESS_INVENTORY_TIMEOUT);
    Object.assign(row.census,{completed:true,elapsedMs:performance.now()-row.census.startedAtMs});
    Object.assign(row,snapshot,{leaderExited:leaderExited()});record('process-group-observation',row);
    if(!exitedBeforeRead&&row.leaderExited&&snapshot.leader&&isLive(snapshot.leader)){
     // ps may have sampled just before the child exit callback. Do not signal
     // that stale identity or mistake it for PID reuse without a fresh read.
     assert(!leaderExitRefreshUsed,'Repeated leader-exit transition exceeded the single inventory refresh');
     leaderExitRefreshUsed=true;
     record('process-group-stale-observation',{pgid:pid,reason:'Leader exited while process inventory was being read'});
     // One refresh across the entire cleanup may finish this in-flight
     // observation after grace expires. It never retries a failed census.
     return observe();
    }
    assertOwnedGroup(snapshot,pid,uid,row.leaderExited);
    return snapshot;
   }catch(error){
    Object.assign(row.census,{completed:row.census.completed??false,elapsedMs:performance.now()-row.census.startedAtMs});
    record('process-group-inventory-failure',{...row,failure:failureDetails(error)});throw error;
   }
  };
  let snapshot=await observe();
  const verified=()=>{
   if(!snapshot||!leaderExited()||!stopped(snapshot))return false;
   record('process-group-stopped',{pgid:pid,leaderExited:true,...snapshot,reconciledSignalErrors:signalErrors.map(failureDetails)});
   return true;
  };
  if(verified())return;
  if(snapshot?.members.some(isLive)){
   try{signal(pid,name);record('process-group-signal',{pgid:pid,signal:name,sent:true,atMs:performance.now()});}
   catch(error){
    record('process-group-signal',{pgid:pid,signal:name,sent:false,atMs:performance.now(),failure:failureDetails(error)});
    if(error.code!=='ESRCH'&&error.code!=='EPERM')throw error;
    signalErrors.push(error);
   }
  }
  // Inventory work must not consume the process's grace or receive a shrinking
  // command timeout. Each in-flight census keeps its separate bounded budget.
  const startedAtMs=performance.now();deadline=startedAtMs+SHUTDOWN_TIMEOUT;
  record('process-group-grace',{pgid:pid,signal:name,startedAtMs,deadlineAtMs:deadline,durationMs:SHUTDOWN_TIMEOUT});
  while(performance.now()<deadline){
   await delay(Math.min(50,Math.max(0,deadline-performance.now())));
   if(performance.now()>=deadline)break;
   snapshot=await observe();
   if(verified())return;
  }
 }
 throw new AggregateError([...signalErrors,Error('Owned Chrome leader or live process-group members remained after bounded cleanup')],'Native Chrome process group did not stop');
}

/** The injectable executable/profile root allow lifecycle tests with real child
 * processes; they do not substitute a renderer or simulate browser evidence. */
export async function startFrameTargetChrome({executablePath=FRAME_TARGET_CHROME,profileRoot=tmpdir(),startupTimeoutMs=STARTUP_TIMEOUT,record=()=>{},inspectProcessGroup=readProcessGroup}={}){
 assert(Number.isInteger(startupTimeoutMs)&&startupTimeoutMs>0&&startupTimeoutMs<=STARTUP_TIMEOUT,'Chrome startup must be bounded to at most 30 seconds');
 const profile=await mkdtemp(join(profileRoot,'belle-frame-target-chrome-')),deadline=Date.now()+startupTimeoutMs;
 let child,exited=false,launchError,exitDescription='',stderr='',closing,verifiedStopped=false;
 const uid=process.getuid();
 const onExit=()=>{
  // Never retry a failed asynchronous cleanup against a potentially reused PGID,
  // or erase the retained profile when that cleanup could not verify a stop.
  if(closing||verifiedStopped)return;
  try{
   if(!child?.pid){rmSync(profile,{recursive:true,force:true});return;}
   const inspect=()=>{
    const census=censusReceipt();
    try{
     const snapshot=parseFrameTargetProcessGroup(execFileSync('/bin/ps',PROCESS_FIELDS,processOptions()),child.pid);
     Object.assign(census,{completed:true,elapsedMs:performance.now()-census.startedAtMs});
     record('process-group-exit-observation',{pgid:child.pid,...snapshot,census});return snapshot;
    }catch(error){
     Object.assign(census,{completed:false,elapsedMs:performance.now()-census.startedAtMs});
     record('process-group-exit-inventory-failure',{pgid:child.pid,census,failure:failureDetails(error)});throw error;
    }
   };
   let snapshot=inspect();assertOwnedGroup(snapshot,child.pid,uid,exited);
   if(snapshot.members.some(isLive)){
    // A live identified leader still binds this fresh fallback to our process.
    assert(!exited&&snapshot.leader&&isLive(snapshot.leader),'Cannot verify exit-fallback process-group ownership');
    try{process.kill(-child.pid,'SIGKILL');record('process-group-exit-signal',{pgid:child.pid,signal:'SIGKILL',sent:true,atMs:performance.now()});}
    catch(error){
     record('process-group-exit-signal',{pgid:child.pid,signal:'SIGKILL',sent:false,atMs:performance.now(),failure:failureDetails(error)});
     if(error.code!=='ESRCH'&&error.code!=='EPERM')throw error;
    }
   }
   const startedAtMs=performance.now(),deadline=startedAtMs+SHUTDOWN_TIMEOUT;
   record('process-group-exit-grace',{pgid:child.pid,startedAtMs,deadlineAtMs:deadline,durationMs:SHUTDOWN_TIMEOUT});
   while(!stopped(snapshot)&&performance.now()<deadline)snapshot=inspect();
   if(stopped(snapshot))rmSync(profile,{recursive:true,force:true});
  }catch{/* Preserve the profile whenever synchronous stop verification fails. */}
 };
 const signalHandlers=new Map([['SIGINT',130],['SIGTERM',143],['SIGHUP',129]].map(([signal,code])=>[signal,()=>{
  void close().catch(error=>console.error('Native Chrome cleanup failed:',error)).finally(()=>process.exit(code));
 }]));
 const removeHandlers=()=>{process.removeListener('exit',onExit);for(const [signal,handler]of signalHandlers)process.removeListener(signal,handler);};
 function close(){
  return closing??=(async()=>{
   const errors=[];
   try{
    if(child?.pid)await stopFrameTargetProcessGroup({pid:child.pid,uid,leaderExited:()=>exited,record,inspect:inspectProcessGroup});
    verifiedStopped=true;
   }catch(error){errors.push(error);}
   if(verifiedStopped){
    try{await rm(profile,{recursive:true,force:true});record('process-profile-removed',{profile,pgid:child?.pid??null,verifiedStopped:true});}
    catch(error){errors.push(error);}
   }else{
    record('process-profile-retained',{profile,pgid:child?.pid??null,verifiedStopped:false});
    // The failure must still reach the report/exit status if the OS would not
    // let us stop a child. Never let its process or stderr handle hang CI.
    child?.unref();child?.stderr?.destroy();
   }
   if(errors.length)throw new AggregateError(errors,'Native Chrome cleanup failed');
   removeHandlers();
  })();
 }
 process.once('exit',onExit);for(const [signal,handler]of signalHandlers)process.once(signal,handler);
 try{
  child=spawn(executablePath,[
   '--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
   '--no-first-run','--no-default-browser-check','--enable-gpu','--use-gl=angle','--use-angle=metal','--new-window','about:blank'
  ],{detached:true,stdio:['ignore','ignore','pipe']});
  child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-4096);});
  child.once('error',error=>{launchError=error;exited=true;record('process-leader-error',{pid:child.pid??null,failure:failureDetails(error)});void close().catch(()=>{});});
  child.once('exit',(code,signal)=>{exited=true;exitDescription=signal||String(code);record('process-leader-exit',{pid:child.pid,code,signal});void close().catch(()=>{});});
  while(Date.now()<deadline){
   if(launchError)throw launchError;
   if(exited)throw Error('Native Chrome exited before debugging was ready ('+exitDescription+'): '+stderr);
   let portFile;
   try{portFile=await readFile(join(profile,'DevToolsActivePort'),'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
   if(portFile){
    const [port,path]=portFile.trim().split(/\r?\n/);
    assert(/^\d+$/.test(port)&&Number(port)>0&&Number(port)<=65535&&/^\/devtools\/browser\/[^\s/]+$/.test(path??''),'Invalid owned Chrome debugging endpoint');
    return {profile,pid:child.pid,endpoint:'http://127.0.0.1:'+port,deadline,close};
   }
   await delay(Math.min(50,Math.max(1,deadline-Date.now())));
  }
  throw Error('Native Chrome debugging startup exceeded '+startupTimeoutMs+' ms: '+stderr);
 }catch(error){
  try{await close();}catch(cleanup){throw new AggregateError([error,cleanup],'Native Chrome startup and cleanup failed');}
  throw error;
 }
}

export function assertFrameTargetEnvironment(observed,{viewport,phone,inset={width:0,height:0}}){
 assert.deepEqual(observed.viewport,viewport,'Native capture viewport differs from requested viewport');
 assert.deepEqual(observed.screen,viewport,'Native capture screen metrics differ from requested viewport');
 assert.equal(observed.deviceScaleFactor,1,'Native capture must use DPR 1');
 assert.equal(observed.touch,phone,'Native capture touch capability differs from requested device');
 assert.equal(observed.coarsePointer,phone,'Native capture pointer capability differs from requested device');
 assert.equal(observed.reducedMotion,phone,'Native capture reduced-motion setting differs from requested device');
 assert.equal(observed.lightColorScheme,true,'Native capture must preserve the light color scheme');
 assert.equal(observed.forcedColors,false,'Native capture must not enable forced colors');
 assert.equal(observed.moreContrast,false,'Native capture must not enable extra contrast');
 assert(observed.nativeWindow.width>=viewport.width+inset.width&&observed.nativeWindow.height>=viewport.height+inset.height,'Native Chrome window is smaller than the capture viewport and browser chrome');
 return observed;
}

export async function launchFrameTargetNativeBrowser(chromium,{viewport,phone=false,observations=[],...launchOptions}){
 assert(Array.isArray(observations),'Browser observations must be a caller-owned array');
 const record=(stage,details={})=>{const row={stage,...structuredClone(details)};observations.push(row);return row;};
 const owned=await startFrameTargetChrome({...launchOptions,record});
 let browser,closing;
 const remaining=()=>Math.max(1,owned.deadline-Date.now());
 const close=()=>closing??=(async()=>{
  const errors=[];
  try{if(browser)await bounded(browser.close(),SHUTDOWN_TIMEOUT,'Playwright CDP disconnect timed out');}
  catch(error){errors.push(error);record('cleanup-failure',{operation:'CDP disconnect',failure:failureDetails(error)});}
  try{await owned.close();}
  catch(error){errors.push(error);record('cleanup-failure',{operation:'Owned Chrome cleanup',failure:failureDetails(error)});}
  if(errors.length)throw new AggregateError(errors,'Native browser cleanup failed');
 })();
 try{
  browser=await bounded(chromium.connectOverCDP(owned.endpoint,{noDefaults:true,timeout:remaining()}),remaining(),'Native Chrome CDP connection exceeded the startup deadline');
  const context=browser.contexts()[0];assert(context,'Native Chrome default context is unavailable');
  const setup=(async()=>{
   const page=context.pages()[0]??await context.newPage();
   const session=await context.newCDPSession(page);
   const readEnvironment=()=>page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},screen:{width:screen.width,height:screen.height},
    availableScreen:{width:screen.availWidth,height:screen.availHeight,left:screen.availLeft,top:screen.availTop},
    deviceScaleFactor:devicePixelRatio,touch:navigator.maxTouchPoints>0,coarsePointer:matchMedia('(pointer:coarse)').matches,
    reducedMotion:matchMedia('(prefers-reduced-motion:reduce)').matches,lightColorScheme:matchMedia('(prefers-color-scheme:light)').matches,
    forcedColors:matchMedia('(forced-colors:active)').matches,moreContrast:matchMedia('(prefers-contrast:more)').matches,
    outer:{width:outerWidth,height:outerHeight}}));
   // noDefaults does not initialize Playwright's window-size handling. Size the
   // real headed window before applying the original viewport/device emulation.
   // Publish each receipt before the next operation can fail. Dimensions are
   // browser CSS/DIP observations, not a claim about physical display pixels.
   const initial=record('preflight-initial',{browserVersion:browser.version(),url:page.url()});
   initial.environment=await readEnvironment();
   const rawInsets={width:initial.environment.outer.width-initial.environment.viewport.width,height:initial.environment.outer.height-initial.environment.viewport.height};
   const inset={width:Math.max(0,rawInsets.width),height:Math.max(0,rawInsets.height)};
   const requestedBounds={width:viewport.width+inset.width,height:viewport.height+inset.height};
   Object.assign(initial,{rawInsets,inset,requestedBounds});
   const {windowId}=await session.send('Browser.getWindowForTarget');
   initial.nativeWindow=(await session.send('Browser.getWindowBounds',{windowId})).bounds;
   const snapshot=async stage=>{
    const row=record(stage,{url:page.url()});
    try{row.environment=await readEnvironment();row.nativeWindow=(await session.send('Browser.getWindowBounds',{windowId})).bounds;return row;}
    catch(error){row.failure=failureDetails(error);throw error;}
   };
   await session.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});
   await snapshot('preflight-after-normal');
   await session.send('Browser.setWindowBounds',{windowId,bounds:{width:viewport.width+inset.width,height:viewport.height+inset.height}});
   await snapshot('preflight-after-resize');
   await page.setViewportSize(viewport);
   await snapshot('preflight-after-viewport');
   await page.emulateMedia({colorScheme:'light',reducedMotion:phone?'reduce':'no-preference',forcedColors:'none',contrast:'no-preference'});
   await session.send('Emulation.setTouchEmulationEnabled',{enabled:phone,maxTouchPoints:1});
   // Apply this last: Playwright's default context has no isMobile/DPR options.
   await session.send('Emulation.setDeviceMetricsOverride',{...viewport,screenWidth:viewport.width,screenHeight:viewport.height,
    deviceScaleFactor:1,mobile:phone,screenOrientation:viewport.width>viewport.height?{type:'landscapePrimary',angle:phone?90:0}:{type:'portraitPrimary',angle:0}});
   await snapshot('preflight-after-metrics');
   // An empty mobile document otherwise has a 980px layout viewport. Use the
   // game's viewport contract for this pre-navigation configuration observation.
   await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">',{timeout:remaining()});
   await page.waitForFunction(expected=>innerWidth===expected.width&&innerHeight===expected.height,viewport,{timeout:remaining()});
   const observeEnvironment=async(stage='preflight')=>{
    const row=await snapshot(stage),observed=row.environment;
    // Mobile emulation also overrides JS outerWidth/outerHeight; only CDP's
    // browser-window bounds describe the native headed window and its chrome.
    const bounds=row.nativeWindow;
    observed.nativeWindow={width:bounds.width,height:bounds.height};observed.nativeInsets=inset;
    try{return assertFrameTargetEnvironment(observed,{viewport,phone,inset});}
    catch(error){row.failure=failureDetails(error);throw error;}
   };
   const environment=await observeEnvironment();
   // Keep the session attached: its device/touch overrides must survive reloads.
   return {browser,context,page,session,environment,observeEnvironment,close};
  })();
  return await bounded(setup,remaining(),'Native Chrome configuration exceeded the 30-second startup deadline');
 }catch(error){
  record('launch-failure',{failure:failureDetails(error)});
  try{await close();}catch(cleanup){throw new AggregateError([error,cleanup],'Native browser setup and cleanup failed');}
  throw error;
 }
}
