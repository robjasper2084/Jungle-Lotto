/** Opt-in isolated diagnostic subprocess only. No changes to driver actions or GPU commands. */
'use strict';
const {createRequire}=require('node:module');
const {createHash}=require('node:crypto');
const {readFileSync,writeFileSync,realpathSync}=require('node:fs');
const {dirname,resolve,basename}=require('node:path');
const assert=require('node:assert/strict');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const expectedDriver='4bdf5c0e37520dc244f43bad8719c3086b115c777a208c8255a0553a0dde8d38';
const launchOptions={channel:'chromium',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--gpu-watchdog-timeout-seconds=60']};
const contextOptions={viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce',isMobile:false,hasTouch:false};
const names=['before-default','after-gds-photo'];
if(process.env.BELLE_GDS_DIAGNOSTIC_MODE!=='sealed-swiftshader-only'||process.env.GDS_GAME!=='belle')throw Error('Refusing non-diagnostic preload');
const driver=realpathSync(process.env.BELLE_GDS_DIAGNOSTIC_DRIVER||'');
const receipts=realpathSync(process.env.BELLE_GDS_DIAGNOSTIC_RECEIPTS||'');
const output=realpathSync(process.env.GDS_CAPTURE_OUTPUT||'');
const probe=realpathSync(process.env.BELLE_GDS_DIAGNOSTIC_PROBE||'');
if(realpathSync(process.argv[1])!==driver||basename(driver)!=='captureVisualEvidence.mjs'||
 digest(readFileSync(driver))!==expectedDriver||
 basename(receipts)!=='probe-receipts'||basename(output)!=='original-driver'||dirname(receipts)!==dirname(output)||
 !/^[0-9a-f]{40}$/.test(process.env.GDS_CANDIDATE_SHA||'')||
 digest(readFileSync(probe))!==process.env.BELLE_GDS_DIAGNOSTIC_PROBE_SHA256)
 throw Error('Preload driver, probe, source or diagnostic output identity mismatch');
const write=(filename,value)=>writeFileSync(resolve(receipts,filename),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const requireDriver=createRequire(resolve(dirname(driver),'../../package.json'));
const {chromium}=requireDriver('playwright');
function wrap(owner,name,wrapper){
 const original=owner[name],descriptor=Object.getOwnPropertyDescriptor(owner,name);
 if(typeof original!=='function')throw Error('Missing original Playwright '+name);
 Object.defineProperty(owner,name,{configurable:true,writable:true,enumerable:descriptor?.enumerable??false,value:wrapper(original)});
}
let launched=false,ordinal=0;
wrap(chromium,'launch',original=>async function(...args){
 if(launched||this!==chromium)throw Error('Unexpected Chromium launch contract');
 assert.deepEqual(args,[launchOptions]);launched=true;
 write('launch.json',{diagnosticOnly:true,releaseAcceptance:false,driverSha256:expectedDriver,requestedBackend:'SwiftShader (launch arguments; no additional GL query)',launchOptions:args[0]});
 const browser=await original.apply(this,args);
 wrap(browser,'newContext',newContext=>async function(...contextArgs){
  if(this!==browser||ordinal>=names.length)throw Error('Unexpected driver context contract');
  assert.deepEqual(contextArgs,[contextOptions]);
  const index=ordinal++,label=names[index],context=await newContext.apply(this,contextArgs);
  const row={diagnosticOnly:true,releaseAcceptance:false,index,label,contextOptions:contextArgs[0],initialization:false,afterDriver:null,errors:[]};
  // The original driver creates its page only after newContext resolves.
  // Add the observer first. No setting, URL, timeout or user action override.
  try{await context.addInitScript({path:probe});row.initialization=true;}
  catch(error){row.errors.push('init: '+String(error));}
  let closed=false;
  wrap(context,'close',close=>async function(...closeArgs){
   if(closed)return close.apply(this,closeArgs);
   closed=true;
   // Capture strictly after the matching original case completed or failed.
   // Snapshot is JS-only; do not call backendAfterCapture or any GL API.
   // Bound observation read independently; the original driver readiness and
   // browser timeouts are untouched. A lost/unresponsive page is invalid evidence.
   let timer;
   try{
    const pages=context.pages();
    if(pages.length!==1)throw Error('Expected one original driver page');
    const page=pages[0],url=page.url(),parsed=new URL(url);
    row.url=url;
    if(parsed.protocol!=='http:'||parsed.hostname!=='127.0.0.1'||!parsed.port||parsed.pathname!=='/index.html'||
     parsed.search!=='?gds-capture'+(index===1?'&gds-photo':''))throw Error('Original case URL could not be verified');
    row.afterDriver=await Promise.race([page.evaluate(()=>{
     const observer=globalThis.__belleWarmupProbe;
     if(typeof observer?.snapshot!=='function')throw Error('Diagnostic observer absent');
     return {probe:observer.snapshot(),welcomeState:document.querySelector('#welcome')?.dataset.state??null,
      loading:document.querySelector('#loading')?.textContent??null,
      rideHudHidden:document.querySelector('#ridehud')?.hidden??null,
      quality:document.querySelector('#quality')?.value??null};
    }),new Promise((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Diagnostic snapshot read timed out after original case')),15000);})]);
   }catch(error){row.errors.push('receipt: '+String(error));}
   finally{clearTimeout(timer);}
   // Forward the real close exactly once with the original receiver/arguments.
   // Receipt failures cannot turn a driver's own failure into success.
   try{return await close.apply(this,closeArgs);}
   catch(error){row.errors.push('original close: '+String(error));throw error;}
   finally{try{write(String(index+1).padStart(2,'0')+'-'+label+'.json',row);}
    catch(error){process.stderr.write('Diagnostic receipt write failed: '+String(error)+'\n');}}
  });
  return context;
 });
 return browser;
});
