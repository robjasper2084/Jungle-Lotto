/** Only the frame-target lifecycle lane uses this isolated, headed Chrome.
 * Playwright 1.61.1 enables focus emulation on ordinary contexts. Its public
 * connectOverCDP({noDefaults:true}) skips it ONLY for the default context.
 * A second CDP session cannot release the first session's visibility capture.
 * Do not replace this with newContext() or synthetic focus/visibility events.
 * https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp-option-no-defaults */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access,mkdtemp,rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
async function bounded(promise,ms,message){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]);}
 finally{clearTimeout(timer);}
}

export async function connectFrameTargetContext(chromium,endpoint,{viewport,phone}){
 const browser=await chromium.connectOverCDP(endpoint,{noDefaults:true,timeout:30000});
 try{
  const contexts=browser.contexts();assert.equal(contexts.length,1,'Expected the isolated Chrome default context');
  const context=contexts[0];
  async function configure(page){
   // Keep the public viewport bookkeeping; then explicitly restore the same
   // native device metrics and media previously supplied to newContext().
   await page.setViewportSize(viewport);
   const cdp=await context.newCDPSession(page);
   await cdp.send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1,mobile:phone,
    screenWidth:viewport.width,screenHeight:viewport.height,
    screenOrientation:phone?{angle:0,type:'portraitPrimary'}:{angle:0,type:'landscapePrimary'}});
   await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:phone});
   await page.emulateMedia({colorScheme:'light',reducedMotion:phone?'reduce':'no-preference',forcedColors:'none',contrast:'no-preference'});
   // This session owns the metrics. Keep it attached through navigation and
   // reload; detaching can clear its overrides. Browser teardown releases it.
   return page;
  }
  const page=await configure(context.pages()[0]??await context.newPage());
  return {browser,context,page,newPage:async()=>configure(await context.newPage())};
 }catch(error){await bounded(browser.close(),5000,'CDP disconnect timed out').catch(()=>{});throw error;}
}

export async function launchFrameTargetNativeBrowser(chromium,options,receipt={},io={}){
 const runtime={spawn,access,mkdtemp,rm,platform:process.platform,...io};
 assert.equal(runtime.platform,'darwin','Frame-target lifecycle requires headed Chrome on macOS');
 await runtime.access(chrome,constants.X_OK);
 const profile=await runtime.mkdtemp(join(tmpdir(),'belle-frame-target-chrome-'));
 Object.assign(receipt,{mode:'isolated headed Chrome, CDP default context',noDefaults:true,isolatedProfile:true,
  viewport:options.viewport,deviceScaleFactor:1,mobile:options.phone,hasTouch:options.phone,
  reducedMotion:options.phone?'reduce':'no-preference',stderr:'',stderrBytes:0,stderrTailBytes:0,stderrTruncated:false});
 const args=['--enable-gpu','--use-gl=angle','--use-angle=metal','--no-first-run','--no-default-browser-check',
  '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,
  '--window-size='+options.viewport.width+','+options.viewport.height,'about:blank'];
 let child,connected,exited,closing,stderrTail=Buffer.alloc(0);
 async function close(){
  if(closing)return closing;
  closing=(async()=>{
   try{
    if(connected)await bounded(connected.browser.close(),5000,'CDP disconnect timed out').catch(error=>{receipt.disconnectFailure=String(error);});
    if(child?.pid&&child.exitCode===null&&child.signalCode===null){
     child.kill('SIGTERM');
     try{await bounded(exited,5000,'Chrome did not exit');}
     catch{child.kill('SIGKILL');await bounded(exited,5000,'Chrome did not exit after SIGKILL');}
    }
   }finally{
    // Retry transient profile-removal errors such as the native phone ENOTEMPTY.
    // Exhaustion still rejects close() and fails the integration lane.
    await runtime.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
   }
  })();return closing;
 }
 try{
  child=runtime.spawn(chrome,args,{stdio:['ignore','ignore','pipe']});
  exited=new Promise(resolve=>child.once('exit',(code,signal)=>{receipt.exit={code,signal};resolve();}));
  const endpoint=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish(Error('Chrome debugging endpoint did not start')),30000);
   function finish(error,value){clearTimeout(timer);child.off('error',failed);child.off('exit',earlyExit);error?reject(error):resolve(value);}
   const failed=error=>finish(error),earlyExit=(code,signal)=>finish(Error('Chrome exited before CDP: '+code+'/'+signal));
   child.once('error',failed);child.once('exit',earlyExit);
   child.stderr.on('data',chunk=>{
    const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
    receipt.stderrBytes+=bytes.length;stderrTail=Buffer.concat([stderrTail,bytes]).subarray(-32768);
    receipt.stderr=stderrTail.toString('utf8');receipt.stderrTailBytes=stderrTail.length;
    receipt.stderrTruncated=receipt.stderrBytes>stderrTail.length;
    const match=receipt.stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
    if(match)finish(null,match[1]);
   });
  });
  connected=await connectFrameTargetContext(chromium,endpoint,options);
  return {...connected,close};
 }catch(error){
  receipt.failure=error.stack||String(error);
  await close().catch(cleanupError=>{receipt.cleanupFailure=cleanupError.stack||String(cleanupError);});
  throw error;
 }
}
