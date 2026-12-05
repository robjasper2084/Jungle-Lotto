/** Native focus/visibility require an externally launched Chrome default context.
 * Playwright-created contexts enable focus emulation, even in headed Chrome. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {rmSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export const FRAME_TARGET_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STARTUP_TIMEOUT=30000,SHUTDOWN_TIMEOUT=1000;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function bounded(promise,ms,message){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]);}
 finally{clearTimeout(timer);}
}
function failureDetails(error){
 return {name:error?.name??'Error',message:error?.message??String(error),stack:error?.stack??null,
  ...(error instanceof AggregateError?{errors:Array.from(error.errors,failureDetails)}:{})};
}

/** The injectable executable/profile root allow lifecycle tests with real child
 * processes; they do not substitute a renderer or simulate browser evidence. */
export async function startFrameTargetChrome({executablePath=FRAME_TARGET_CHROME,profileRoot=tmpdir(),startupTimeoutMs=STARTUP_TIMEOUT}={}){
 assert(Number.isInteger(startupTimeoutMs)&&startupTimeoutMs>0&&startupTimeoutMs<=STARTUP_TIMEOUT,'Chrome startup must be bounded to at most 30 seconds');
 const profile=await mkdtemp(join(profileRoot,'belle-frame-target-chrome-')),deadline=Date.now()+startupTimeoutMs;
 let child,exited=false,launchError,exitDescription='',stderr='',closing,resolveExit;
 const childExit=new Promise(resolve=>{resolveExit=resolve;});
 const kill=signal=>{
  if(!child?.pid)return;
  try{process.kill(-child.pid,signal);}catch(error){if(error.code!=='ESRCH')throw error;}
 };
 const onExit=()=>{
  try{kill('SIGKILL');}catch{}
  try{rmSync(profile,{recursive:true,force:true});}catch{}
 };
 const signalHandlers=new Map([['SIGINT',130],['SIGTERM',143],['SIGHUP',129]].map(([signal,code])=>[signal,()=>{
  void close().catch(error=>console.error('Native Chrome cleanup failed:',error)).finally(()=>process.exit(code));
 }]));
 const removeHandlers=()=>{process.removeListener('exit',onExit);for(const [signal,handler]of signalHandlers)process.removeListener(signal,handler);};
 function close(){
  return closing??=(async()=>{
   const errors=[];
   try{
    kill('SIGTERM');
    if(child?.pid&&!exited)await bounded(childExit,SHUTDOWN_TIMEOUT,'Chrome did not stop after SIGTERM').catch(()=>{});
    // Also reap helpers left in the owned process group after its leader exits.
    kill('SIGKILL');
    if(child?.pid&&!exited)await bounded(childExit,SHUTDOWN_TIMEOUT,'Chrome did not stop after SIGKILL');
   }catch(error){errors.push(error);}
   try{await rm(profile,{recursive:true,force:true});}catch(error){errors.push(error);}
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
  child.once('error',error=>{launchError=error;exited=true;resolveExit();void close().catch(()=>{});});
  child.once('exit',(code,signal)=>{exited=true;exitDescription=signal||String(code);resolveExit();void close().catch(()=>{});});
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
 const owned=await startFrameTargetChrome(launchOptions);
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
