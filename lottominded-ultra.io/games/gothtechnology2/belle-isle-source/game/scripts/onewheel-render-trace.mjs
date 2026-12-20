/** Manual, supplemental desktop native render-submission observation.
 * Uses the unchanged 90s one-wheel harness, but enables its existing localhost
 * render trace only for the exact first ride navigation. Instrumentation can
 * perturb timing. Never use this output as release or device acceptance.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {RECEIPT,sha256} from './sustained-trace-contract.mjs';
import {verifyLaneBuildReceipt,DEFAULT_VARIANT,RIVER_VARIANT} from './onewheel-trace-build.mjs';

const script=fileURLToPath(import.meta.url),game=resolve(import.meta.dirname,'..');
const driver=resolve(game,'scripts/sustained-ride-profile.mjs');
const marker='BELLE_ONEWHEEL_TRACE_PRELOAD';
const operationNames=['matrix','directDraw','bufferData','bufferSubData','textureUpload',
 'programCompile','programLink','programStatus','programUse','draw'];
const hooks=['renderer.renderBufferDirect','scene.updateMatrixWorld',
 ...['bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D',
 'compressedTexImage2D','compressedTexSubImage2D','compressedTexImage3D','compressedTexSubImage3D',
 'texStorage2D','texStorage3D','copyTexImage2D','copyTexSubImage2D','copyTexSubImage3D','generateMipmap',
 'compileShader','linkProgram','getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog',
 'getUniformLocation','getAttribLocation','getActiveUniform','getActiveAttrib','getUniformBlockIndex',
 'getActiveUniformBlockParameter','getUniformIndices','getActiveUniforms','useProgram',
 'drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced'].map(x=>'gl.'+x)];
const viewport={width:1440,height:900},nativeLaunch={channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']};
const gamePage={viewport,deviceScaleFactor:1,isMobile:false,hasTouch:false,reducedMotion:'reduce'};

export function readLane(env=process.env,platform=process.platform){
 assert.equal(platform,'darwin','Requires actual macOS Chrome Metal, not software fallback');
 assert.equal(env.BELLE_PROFILE_DEVICE,'desktop','Desktop lane only');
 assert.ok(['diagnostic','full'].includes(env.BELLE_PROFILE_MODE),'Explicit full or reduced (diagnostic) mode required');
 assert.equal(env.BELLE_PROFILE_SECONDS,'90','Use the protected 90-second ride');
 return env.BELLE_PROFILE_MODE;
}

export function traceUrl(value,mode){
 assert.ok(['diagnostic','full'].includes(mode),'Unexpected lane');
 const u=new URL(value),search=mode==='diagnostic'?'?profile=1&perfProbe=1':'?profile=1&locationPerf=1';
 assert.ok(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port&&u.pathname==='/'&&
  !u.username&&!u.password&&!u.hash&&u.search===search&&value===u.origin+'/'+search,
  'Unexpected one-wheel ride navigation; refusing to inject trace');
 return value+'&renderTrace=1';
}

/** Exactly one probe page, exactly one desktop ride page. Restore the methods
 * before forwarding the one changed navigation, leaving all later GPS and
 * other pages untouched. No extra inputs, renderer calls, or CDP observations. */
export function installOneWheelNavigation(chromium,mode,evidence){
 const launch=chromium.launch;
 chromium.launch=async function(...args){
  chromium.launch=launch;
  assert.deepEqual(args,[nativeLaunch],'Unexpected native Chrome launch');
  evidence.nativeLaunch=true;
  const browser=await Reflect.apply(launch,this,args),newPage=browser.newPage;
  let pages=0;
  browser.newPage=async function(...pageArgs){
   pages++;
   if(pages===1){
    assert.deepEqual(pageArgs,[],'Unexpected WebGL probe page');
    return Reflect.apply(newPage,this,pageArgs);
   }
   browser.newPage=newPage;
   assert.equal(pages,2);
   assert.deepEqual(pageArgs,[gamePage],'Unexpected desktop ride page options');
   evidence.desktopPage=true;
   const page=await Reflect.apply(newPage,this,pageArgs),go=page.goto;
   page.goto=async function(...goArgs){
    page.goto=go;
    assert.equal(goArgs.length,2);
    assert.deepEqual(goArgs[1],{waitUntil:'domcontentloaded'},'Unexpected navigation timing options');
    const url=traceUrl(goArgs[0],mode);
    evidence.requestedUrl=goArgs[0];evidence.effectiveUrl=url;
    const response=await Reflect.apply(go,this,[url,goArgs[1]]);
    evidence.actualUrl=page.url();
    evidence.responseUrl=response?.url()??null;
    evidence.responseStatus=response?.status()??null;
    assert.equal(evidence.actualUrl,url,'Unexpected final ride URL');
    assert.equal(evidence.responseUrl,url,'Unexpected navigation response URL');
    assert.equal(evidence.responseStatus,200,'Unexpected navigation response status');
    return response;
   };
   return page;
  };
  return browser;
 };
}

const finite=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const native=value=>typeof value==='string'&&/Metal/i.test(value)&&!/SwiftShader|llvmpipe|software rasterizer/i.test(value);
const fullCoverage=value=>value?.installed===true&&value.status==='complete'&&value.context==='available'&&
 Array.isArray(value.hooks)&&value.hooks.length===hooks.length&&hooks.every(name=>
  value.hooks.filter(row=>row.name===name&&row.status==='installed').length===1);
const settingsMatch=(s,mode)=>s?.vehicle==='onewheel'&&s.quality==='high'&&s.effectiveQuality==='high'&&
 s.cap===60&&s.pixelRatio===1&&s.adaptiveScale===1&&s.diagnosticReduction===(mode==='diagnostic')&&
 s.world?.performanceDiagnostic===(mode==='diagnostic')&&
 s.world?.wildlifePreview?.enabled===(mode==='full')&&s.world?.livingIslandPreview?.enabled===(mode==='full');

export function evidenceVerdict({mode,source,report,navigation}){
 const errors=[];
 const check=(ok,reason)=>{if(!ok)errors.push(reason);};
 const p=report?.profile,a=p?.submissionInstrumentation?.atStart,b=p?.submissionInstrumentation?.atFinish;
 check(navigation?.nativeLaunch===true&&navigation?.desktopPage===true,'Missing native desktop launch/page receipt');
 let urlOk=false;
 try{urlOk=traceUrl(navigation.requestedUrl,mode)===navigation.effectiveUrl&&
  navigation.actualUrl===navigation.effectiveUrl&&navigation.responseUrl===navigation.effectiveUrl&&navigation.responseStatus===200;}catch{}
 check(urlOk,'Missing exact loopback renderTrace navigation evidence');
 check(typeof source?.head==='string'&&report?.sourceHead===source.head,'Report source does not match build receipt');
 check(source?.variant===(mode==='full'?RIVER_VARIANT:DEFAULT_VARIANT),'Incorrect pinned scene build variant');
 check(report?.device==='desktop'&&report.mode===mode&&report.requestedSeconds===90&&
  report.viewport?.width===1440&&report.viewport?.height===900,'Incorrect original lane, viewport, or duration');
 check(report?.renderBackend==='angle-metal'&&native(report.probeRenderer)&&native(report.actualGpu?.renderer)&&!report.rendererFallback,'Native Metal proof missing');
 check(JSON.stringify(p?.viewport)===JSON.stringify([1440,900,1])&&settingsMatch(p?.settingsAtStart,mode)&&settingsMatch(p?.settings,mode),'Actual capture settings differ from desktop High one-wheel lane');
 check(report?.input?.keydowns>=1&&report?.input?.keyups>=1&&!report?.input?.heartbeatError&&
  p?.stopReason==='trusted-W-keyup','Missing genuine W-keydown/keyup');
 const transitions=report?.browserSchedulerProbe?.observationWindow?.transitions;
 const first=Array.isArray(transitions)&&transitions.find(row=>row.event==='first-w-keydown');
 const last=Array.isArray(transitions)&&transitions.find(row=>row.event==='w-keyup');
 // Native relative event times are rounded and delivery can be slightly delayed.
 // Report these independently; the harness still holds W for exactly its 90s timer.
 const observedHoldMs=first&&last&&finite(first.atMs)&&finite(last.atMs)?last.atMs-first.atMs:null;
 check(observedHoldMs!==null&&observedHoldMs>=89000,'Missing 90-second sustained trusted input observation');
 check(p?.frames>=8&&p?.movingSeconds>=5&&p?.distanceMetres>=3&&finite(p?.metrics?.frameMs?.p95),'Missing actual riding samples');
 check(Array.isArray(report?.errors)&&!report.errors.length&&Array.isArray(report?.failedRequests)&&!report.failedRequests.length,'Original ride reports page or request errors');
 check(fullCoverage(a)&&fullCoverage(b),'Submission hook coverage missing or partial; do not treat absent calls as free');
 const summary=p?.submissionDiagnostics;
 const validOperation=row=>row&&['calls','cpuMs','maxCallCpuMs','maxFrameCpuMs','outsideDirectCalls','outsideDirectCpuMs','maxOutsideDirectFrameCpuMs'].every(key=>finite(row[key]));
 check(summary?.profiledCallbacks>0&&summary.profiledCallbacks+summary.invalidDiagnosticSamples===p?.frames&&summary.invalidDiagnosticSamples===0&&
  operationNames.every(name=>validOperation(summary?.operations?.[name]))&&summary.operations.directDraw.calls>0&&summary.operations.draw.calls>0,
  'Incomplete native draw/upload/program CPU attribution');
 const slows=Array.isArray(p?.slowFrames)?p.slowFrames.filter(row=>row.frameMs>250):[];
 const missingPreceding=slows.filter(row=>!row.previousEligibleCallback?.submission).length;
 return {instrumentationComplete:errors.length===0,errors,observedHoldMs,profiledCallbacks:summary?.profiledCallbacks??null,
  coverageAtStart:a?.status??null,coverageAtFinish:b?.status??null,retainedStalls:slows.length,retainedStallsWithoutPrecedingSubmission:missingPreceding,
  retainedStallAttributionComplete:slows.length?missingPreceding===0:null,
  caveat:'Per-call CPU wall time only; timings overlap and include observer overhead. Top direct-draw identities and preceding callback associations are bounded. Extension draw calls are not intercepted. This is not GPU execution time or release acceptance.',
  releasePerformanceVerified:false};
}

export function preservedExitCode(status,instrumentationComplete,originalPassed){
 return status!==0?(status??1):instrumentationComplete&&originalPassed===true?0:1;
}

const readJson=path=>JSON.parse(readFileSync(path,'utf8'));
const writeJson=(path,obj)=>writeFileSync(path,JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
const diagnosticOutput=mode=>resolve(game,'output/onewheel-render-trace',mode,'desktop');
const originalOutput=mode=>resolve(game,'output/sustained-profile',mode,'desktop');

async function preload(){
 assert.equal(resolve(process.argv[1]),driver,'Preload only supports the protected original driver');
 const mode=readLane(),output=diagnosticOutput(mode);
 assert.ok(existsSync(output)&&!existsSync(resolve(output,'navigation.json')),'Missing fresh trace output');
 const evidence={};
 process.on('exit',()=>writeJson(resolve(output,'navigation.json'),evidence));
 const require=createRequire(resolve(game,'../../package.json'));
 installOneWheelNavigation(require('@playwright/test').chromium,mode,evidence);
}

async function run(){
 const mode=readLane(),out=diagnosticOutput(mode),original=originalOutput(mode);
 assert.ok(!existsSync(out)&&!existsSync(original),'Use a fresh output directory; refusing to overwrite or mix any existing evidence');
 const source=await verifyLaneBuildReceipt(game,mode,readJson(resolve(game,'dist',RECEIPT)));
 mkdirSync(out,{recursive:true});
 writeJson(resolve(out,'source.json'),{source,mode,observerSha256:sha256(readFileSync(script)),
  instrumentationOnly:true,releasePerformanceVerified:false});
 const result=spawnSync(process.execPath,['--import',script,driver],{
  cwd:game,stdio:'inherit',timeout:30*60*1000,killSignal:'SIGTERM',
  env:{...process.env,[marker]:'1'}
 });
 // Move the original unmodified report and screenshot out of the normal gate
 // location, whether the original pass/fail result was success or failure.
 const captured=resolve(out,'protected-driver-output');
 if(existsSync(original))renameSync(original,captured);
 let report,navigation;
 const extractionErrors=[];
 try{report=readJson(resolve(captured,'report.json'));}catch(error){extractionErrors.push(String(error));}
 try{navigation=readJson(resolve(out,'navigation.json'));}catch(error){extractionErrors.push(String(error));}
 const verdict=evidenceVerdict({mode,source,report,navigation});
 verdict.errors.push(...extractionErrors);
 try{await verifyLaneBuildReceipt(game,mode,readJson(resolve(game,'dist',RECEIPT)));}catch(error){verdict.errors.push('Post-run source/build receipt: '+String(error));}
 if(result.error||result.signal)verdict.errors.push(String(result.error??result.signal));
 if(result.status===0&&report?.passed!==true)verdict.errors.push('Original driver success lacks a matching original passed report');
 verdict.instrumentationComplete=verdict.errors.length===0;
 writeJson(resolve(out,'diagnostic-manifest.json'),{...verdict,mode,originalDriverExitCode:result.status,
  originalDriverPassed:report?.passed??null,originalFrameQualityAccepted:report?.frameQualityAccepted??null,
  originalBaselinePassed:report?.baselinePassed??null,acceptanceScope:'INSTRUMENTED DIAGNOSTIC ONLY; original pass/fail preserved, never release acceptance'});
 console.log(JSON.stringify({output:out,originalDriverExitCode:result.status,...verdict}));
 // Never turn any original driver failure into success.
 process.exitCode=preservedExitCode(result.status,verdict.instrumentationComplete,report?.passed);
}
if(process.env[marker]==='1')await preload();
else if(process.argv[1]&&resolve(process.argv[1])===script)await run();
