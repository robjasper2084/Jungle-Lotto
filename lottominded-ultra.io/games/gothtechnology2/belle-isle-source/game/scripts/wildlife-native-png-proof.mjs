/** Static, exact-size PNG acquisition comparison. No game frame-time or release-acceptance claim. */
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {captureNativePng,writeNativePng,decodeNativePng,NATIVE_PNG_TIMEOUT_MS} from './wildlife-native-png.mjs';

export const NATIVE_PNG_BLOCK_SEQUENCE=Object.freeze(['playwright','cdp-fast','cdp-fast','playwright']);
export const NATIVE_PNG_SAMPLES_PER_BLOCK=4;
export const NATIVE_PNG_PROOF_BUDGET_MS=180000;
export const NATIVE_PNG_GAIN_RULE=Object.freeze({minimumMeanMs:10,minimumMeanFraction:.05,bothCandidateBlocksBelowBothBaselineBlocks:true});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const requireValue=(condition,message)=>{if(!condition)throw Error(message);};
const errorText=error=>String(error?.stack??error);
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);

export function nativePngPlan(){return NATIVE_PNG_BLOCK_SEQUENCE.flatMap((mode,blockIndex)=>Array.from({length:NATIVE_PNG_SAMPLES_PER_BLOCK},(_,sampleIndex)=>({
 id:String(blockIndex*NATIVE_PNG_SAMPLES_PER_BLOCK+sampleIndex).padStart(2,'0')+'-'+mode,blockIndex,sampleIndex,mode,status:'not-run',
})));}

function validStaticState(state,width,height){
 return !!state&&state.htmlUnchanged===true&&state.sourceUnchanged===true&&state.mutationCount===0&&state.animations===0&&state.inputs===0&&
  state.focused===true&&state.hidden===false&&state.dpr===1&&state.width===width&&state.height===height&&state.scrollX===0&&state.scrollY===0&&
  state.image?.complete===true&&state.image.naturalWidth===width&&state.image.naturalHeight===height&&
  same(state.image.rect,{x:0,y:0,width,height})&&state.selection===''&&state.activeElement==='BODY';
}

/** Structural and numerical checks are independent of a caller's native-renderer verification. */
export function evaluateNativePngProof(report){
 const plan=nativePngPlan(),samples=report?.samples??[],width=report?.source?.width,height=report?.source?.height;
 const complete=samples.length===plan.length&&samples.every((row,index)=>{
  const expected=plan[index];return row.id===expected.id&&row.mode===expected.mode&&row.blockIndex===expected.blockIndex&&row.sampleIndex===expected.sampleIndex&&
   row.status==='captured'&&row.error===null&&row.receipt?.passed===true&&row.receipt.mode===row.mode&&row.receipt.timeoutMs===NATIVE_PNG_TIMEOUT_MS&&
   Number.isFinite(row.receipt.acquisitionMs)&&row.receipt.acquisitionMs>=0&&row.receipt.png?.width===width&&row.receipt.png?.height===height&&
   row.write?.bytes===row.receipt.png.bytes&&/^[a-f0-9]{64}$/.test(row.write?.sha256??'')&&row.decoded?.pngSha256===row.write.sha256;
 });
 const pixelsExact=complete&&samples.every(row=>row.decoded?.width===width&&row.decoded?.height===height&&row.decoded?.rgbaSha256===report.source.rgbaSha256&&
  row.sourceComparison?.changedPixels===0&&row.sourceComparison?.maxChannelDelta===0&&row.baselineComparison?.changedPixels===0&&row.baselineComparison?.maxChannelDelta===0);
 const domStable=complete&&samples.every(row=>validStaticState(row.before,width,height)&&validStaticState(row.after,width,height)&&same(row.before,row.after));
 const errorsAbsent=Array.isArray(report?.errors)&&report.errors.length===0;
 const technicalParity=complete&&pixelsExact&&domStable&&errorsAbsent&&report.source?.nonuniform===true&&
  report.source?.write?.sha256===report.source?.pngSha256&&report.source?.write?.bytes===report.source?.bytes;
 const blocks=NATIVE_PNG_BLOCK_SEQUENCE.map((mode,blockIndex)=>{
  const rows=samples.filter(row=>row.blockIndex===blockIndex),times=rows.map(row=>row.receipt?.acquisitionMs);
  return {mode,blockIndex,samples:rows.length,meanAcquisitionMs:rows.length===NATIVE_PNG_SAMPLES_PER_BLOCK&&times.every(Number.isFinite)?mean(times):null};
 });
 let timing={complete:false,baselineMeanMs:null,candidateMeanMs:null,meanGainMs:null,meanGainFraction:null,separatedBlocks:false,usefulGain:false};
 if(complete&&blocks.every(block=>Number.isFinite(block.meanAcquisitionMs))){
  const baseline=samples.filter(row=>row.mode==='playwright').map(row=>row.receipt.acquisitionMs),candidate=samples.filter(row=>row.mode==='cdp-fast').map(row=>row.receipt.acquisitionMs);
  const baselineMeanMs=mean(baseline),candidateMeanMs=mean(candidate),meanGainMs=baselineMeanMs-candidateMeanMs,meanGainFraction=baselineMeanMs>0?meanGainMs/baselineMeanMs:0;
  const separatedBlocks=Math.max(...blocks.filter(block=>block.mode==='cdp-fast').map(block=>block.meanAcquisitionMs))<Math.min(...blocks.filter(block=>block.mode==='playwright').map(block=>block.meanAcquisitionMs));
  timing={complete:true,baselineMeanMs,candidateMeanMs,meanGainMs,meanGainFraction,separatedBlocks,
   usefulGain:meanGainMs>=NATIVE_PNG_GAIN_RULE.minimumMeanMs&&meanGainFraction>=NATIVE_PNG_GAIN_RULE.minimumMeanFraction&&separatedBlocks};
 }
 return {qualify:technicalParity&&timing.usefulGain,technicalParity,complete,pixelsExact,domStable,errorsAbsent,blocks,timing,usefulGain:timing.usefulGain,
  status:!technicalParity?'incomplete-or-parity-failure':timing.usefulGain?'useful-capture-acquisition-gain':timing.meanGainMs<0?'complete-capture-regression':'complete-neutral-or-mixed',
  nativeProvenance:'Caller must independently verify this same browser is native Chrome Metal; this result does not establish native provenance.',
  scope:'Exact static-image acquisition only. Includes Playwright preparation or CDP attach/capture/base64/detach and cheap header validation. Excludes later pixel decode/hash/disk I/O. No game frame-time gain claim.'};
}

function compareRgba(left,right){
 requireValue(left.length===right.length,'RGBA comparison lengths differ');
 let changedPixels=0,maxChannelDelta=0;
 for(let offset=0;offset<left.length;offset+=4){let changed=false;for(let channel=0;channel<4;channel++){
  const delta=Math.abs(left[offset+channel]-right[offset+channel]);if(delta)changed=true;if(delta>maxChannelDelta)maxChannelDelta=delta;
 }if(changed)changedPixels++;}
 return {changedPixels,maxChannelDelta};
}

/** Uses a caller-supplied, separate, blank page in the already verified browser. Never touches the game page. */
export async function runNativePngProof(page,{input,width,height,outputDirectory=resolve(import.meta.dirname,'../output/native-png-proof'),sourceLabel='caller supplied native PNG'}={}){
 const report={schema:1,qualify:false,technicalParity:false,usefulGain:false,nativeQualified:false,gameFrameGainClaim:false,
  startedAtMs:performance.now(),finishedAtMs:null,outputDirectory:resolve(outputDirectory),sourceLabel,
  protocol:{baseline:'page.screenshot({timeout:180000}) with its original preparation/caret defaults; only path omitted',
   candidate:'Page.captureScreenshot({format:"png",fromSurface:true,captureBeyondViewport:false,optimizeForSpeed:true})',
   timeoutMs:NATIVE_PNG_TIMEOUT_MS,proofBudgetMs:NATIVE_PNG_PROOF_BUDGET_MS,
   budgetSemantics:'A 180-second whole-calibration watchdog closes only this separate page, interrupts pending browser calls, retains acquired bytes, and marks remaining slots not-run. The live capture deadline remains unchanged.',
   blockSequence:[...NATIVE_PNG_BLOCK_SEQUENCE],samplesPerBlock:NATIVE_PNG_SAMPLES_PER_BLOCK,
   warmupSamplesDiscarded:0,gainRule:{...NATIVE_PNG_GAIN_RULE},pixelTolerance:0},source:null,samples:nativePngPlan(),errors:[],result:null,
  watchdog:{expired:false,closeRequested:false,closeCompleted:false,closed:false,error:null}};
 await mkdir(report.outputDirectory,{recursive:true});
 let checkpointTail=Promise.resolve();
 const checkpoint=()=>{
  const bytes=JSON.stringify(report,null,2)+'\n';
  checkpointTail=checkpointTail.catch(()=>{}).then(()=>writeFile(resolve(report.outputDirectory,'report.json'),bytes));
  return checkpointTail;
 };
 let original,baselineRgba=null,watchdogTimer=null,closePromise=null;
 const expire=()=>{
  if(report.watchdog.expired)return;
  report.watchdog.expired=true;report.watchdog.closeRequested=true;
  report.errors.push('Static PNG calibration exceeded its '+NATIVE_PNG_PROOF_BUDGET_MS+' ms whole-proof budget; remaining fixed observations are not-run.');
  closePromise=Promise.resolve().then(()=>page.close()).then(()=>{
   report.watchdog.closeCompleted=true;report.watchdog.closed=page.isClosed();
   if(!report.watchdog.closed)throw Error('Calibration close resolved without an observed closed page');
  }).catch(error=>{report.watchdog.error=errorText(error);report.errors.push(report.watchdog.error);});
  void checkpoint().catch(()=>{});
 };
 const expired=()=>{if(performance.now()-report.startedAtMs>=NATIVE_PNG_PROOF_BUDGET_MS)expire();return report.watchdog.expired;};
 try{
  requireValue(page.url()==='about:blank','PNG qualification requires a separate blank page, never the live game page');
  watchdogTimer=setTimeout(expire,NATIVE_PNG_PROOF_BUDGET_MS);
  requireValue(Buffer.isBuffer(input),'Qualification requires the actual original native PNG Buffer');
  const inputWrite=await writeNativePng(resolve(report.outputDirectory,'source.png'),input);
  original=decodeNativePng(input,{width,height});width=original.width;height=original.height;
  requireValue(same(page.viewportSize(),{width,height}),'Calibration viewport must already match the native PNG exactly');
  let nonuniform=false;for(let offset=4;offset<original.rgba.length;offset+=4){if(!original.rgba.subarray(offset,offset+4).equals(original.rgba.subarray(0,4))){nonuniform=true;break;}}
  report.source={width,height,bytes:input.length,pngSha256:original.pngSha256,rgbaSha256:original.rgbaSha256,bitDepth:original.bitDepth,colorType:original.colorType,nonuniform,write:inputWrite};
  const src='data:image/png;base64,'+input.toString('base64');
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><title>Native PNG capture calibration</title><style>html,body{margin:0;padding:0;overflow:hidden;background:#000}img{display:block;max-width:none;max-height:none}</style></head><body tabindex="-1"><img id="native-png-source" width="'+width+'" height="'+height+'" alt="" src="'+src+'"></body></html>',{waitUntil:'load',timeout:NATIVE_PNG_TIMEOUT_MS});
  await page.bringToFront();
  await page.evaluate(async()=>{
   const image=document.getElementById('native-png-source');await image.decode();await document.fonts.ready;
   document.body.focus();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const html=document.documentElement.outerHTML,source=image.src;let mutationCount=0;
   const observer=new MutationObserver(rows=>{mutationCount+=rows.length;});observer.observe(document.documentElement,{attributes:true,childList:true,characterData:true,subtree:true});
   window.__nativePngProofSnapshot=()=>{
    mutationCount+=observer.takeRecords().length;const rect=image.getBoundingClientRect();
    return {htmlUnchanged:document.documentElement.outerHTML===html,sourceUnchanged:image.src===source,mutationCount,
     width:innerWidth,height:innerHeight,dpr:devicePixelRatio,focused:document.hasFocus(),hidden:document.hidden,scrollX,scrollY,
     animations:document.getAnimations().length,inputs:document.querySelectorAll('input,textarea,[contenteditable]').length,
     activeElement:document.activeElement?.tagName??null,selection:String(getSelection()),
     image:{complete:image.complete,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}}};
   };
  });
  const snapshot=()=>page.evaluate(()=>window.__nativePngProofSnapshot());
  await checkpoint();
  for(const row of report.samples){
   if(expired())break;
   row.status='attempting';row.error=null;row.before=null;row.after=null;row.receipt=null;row.write=null;row.decoded=null;row.sourceComparison=null;row.baselineComparison=null;
   let buffer=null;
   try{
    row.before=await snapshot();
    try{const captured=await captureNativePng(page,{width,height,mode:row.mode});buffer=captured.buffer;row.receipt=captured.receipt;}
    catch(error){buffer=error.buffer??null;row.receipt=error.receipt??null;row.error=errorText(error);}
    // This order is identical to the live caller: observe first, then any hash/decode/write.
    try{row.after=await snapshot();}catch(error){row.error=[row.error,errorText(error)].filter(Boolean).join('\n');}
    if(buffer){
     row.write=await writeNativePng(resolve(report.outputDirectory,row.id+'.png'),buffer);
     const decoded=decodeNativePng(buffer,{width,height});
     row.decoded={width:decoded.width,height:decoded.height,bytes:decoded.bytes,pngSha256:decoded.pngSha256,rgbaSha256:decoded.rgbaSha256,bitDepth:decoded.bitDepth,colorType:decoded.colorType};
     if(!baselineRgba&&row.mode==='playwright')baselineRgba=decoded.rgba;
     row.sourceComparison=compareRgba(original.rgba,decoded.rgba);
     row.baselineComparison=baselineRgba?compareRgba(baselineRgba,decoded.rgba):null;
    }
    row.status=row.error?'failed':'captured';
   }catch(error){row.error=[row.error,errorText(error)].filter(Boolean).join('\n');row.status='failed';}
   await checkpoint();
  }
 }catch(error){report.errors.push(errorText(error));}
 finally{
  if(watchdogTimer!==null)expired();
  clearTimeout(watchdogTimer);
  if(report.watchdog.expired){
   for(const row of report.samples)if(row.status==='not-run')row.notRunReason='The fixed whole-calibration budget expired; no retry or replacement sample.';
   // An unresolved close is not reported as completed proof cleanup.
   await closePromise;
  }
 }
 report.finishedAtMs=performance.now();report.result=evaluateNativePngProof(report);
 report.qualify=report.result.qualify;report.technicalParity=report.result.technicalParity;report.usefulGain=report.result.usefulGain;
 await checkpoint();return report;
}

async function main(){
 const game=resolve(import.meta.dirname,'..'),inputPath=process.env.BELLE_NATIVE_PNG_INPUT,native=process.env.BELLE_NATIVE_PNG_NATIVE==='1';
 requireValue(typeof inputPath==='string'&&inputPath.length>0,'BELLE_NATIVE_PNG_INPUT must identify an original native screenshot');
 const input=await readFile(resolve(inputPath)),header=decodeNativePng(input),outputDirectory=resolve(process.env.BELLE_NATIVE_PNG_OUTPUT??resolve(game,'output/native-png-proof',native?'native':'local'));
 const projectRequire=createRequire(resolve(game,'../../package.json'));
 let dependencyRequire=projectRequire,packageName='@playwright/test',playwright;
 try{playwright=dependencyRequire(packageName);}catch(error){
  if(native)throw error;
  requireValue(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'Local proof needs Playwright or the primary runtime module path');
  dependencyRequire=createRequire(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'package.json'));packageName='playwright';playwright=dependencyRequire(packageName);
 }
 const playwrightVersion=dependencyRequire(packageName+'/package.json').version;
 if(native)requireValue(process.platform==='darwin','Native qualification requires macOS headful Chrome Metal');
 const options=native?{channel:'chrome',headless:false,args:['--enable-gpu','--use-gl=angle','--use-angle=metal']}:
  {headless:true,executablePath:process.env.BELLE_NATIVE_PNG_CHROMIUM??'/usr/bin/chromium'};
 let browser,report,gpu=null;
 try{
  browser=await playwright.chromium.launch(options);
  const page=await browser.newPage({viewport:{width:header.width,height:header.height},deviceScaleFactor:1,reducedMotion:'no-preference'});
  gpu=await page.evaluate(()=>{const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2');if(!gl)return null;const extension=gl.getExtension('WEBGL_debug_renderer_info');const renderer=extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);gl.getExtension('WEBGL_lose_context')?.loseContext();return renderer;});
  const nativeBrowserVerified=native&&process.platform==='darwin'&&/Metal/i.test(gpu??'')&&!/SwiftShader|llvmpipe|software/i.test(gpu??'');
  requireValue(!native||nativeBrowserVerified,'Native Chrome Metal renderer was not observed');
  report=await runNativePngProof(page,{input,width:header.width,height:header.height,outputDirectory,sourceLabel:resolve(inputPath)});
  report.environment={platform:process.platform,node:process.version,playwrightVersion,browserVersion:browser.version(),launch:options,gpu,nativeRequested:native,nativeBrowserVerified,localHeadless:!native};
  report.nativeQualified=nativeBrowserVerified&&report.qualify;
  report.sourceFileSha256=digest(input);
  await writeFile(resolve(outputDirectory,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({report:resolve(outputDirectory,'report.json'),technicalParity:report.technicalParity,usefulGain:report.usefulGain,qualify:report.qualify,nativeQualified:report.nativeQualified,status:report.result.status,timing:report.result.timing},null,2));
  if(!report.qualify)process.exitCode=1;
 }catch(error){
  await mkdir(outputDirectory,{recursive:true});
  const sourceWrite=await writeNativePng(resolve(outputDirectory,'source.png'),input);
  report??={schema:1,qualify:false,technicalParity:false,usefulGain:false,nativeQualified:false,gameFrameGainClaim:false,
   sourceLabel:resolve(inputPath),outputDirectory,
   protocol:{baseline:'page.screenshot({timeout:180000})',candidate:'Page.captureScreenshot with optimizeForSpeed:true',
    timeoutMs:NATIVE_PNG_TIMEOUT_MS,proofBudgetMs:NATIVE_PNG_PROOF_BUDGET_MS,blockSequence:[...NATIVE_PNG_BLOCK_SEQUENCE],samplesPerBlock:NATIVE_PNG_SAMPLES_PER_BLOCK,gainRule:{...NATIVE_PNG_GAIN_RULE},pixelTolerance:0,warmupSamplesDiscarded:0},
   source:{width:header.width,height:header.height,bytes:input.length,pngSha256:header.pngSha256,rgbaSha256:header.rgbaSha256,write:sourceWrite},
   samples:nativePngPlan().map(row=>({...row,notRunReason:'Browser setup failed before this fixed observation.'})),errors:[]};
  report.errors.push(errorText(error));report.result=evaluateNativePngProof(report);report.qualify=false;report.nativeQualified=false;
  report.environment={platform:process.platform,node:process.version,playwrightVersion,browserVersion:browser?.version()??null,launch:options,gpu,nativeRequested:native,nativeBrowserVerified:false,localHeadless:!native};
  await writeFile(resolve(outputDirectory,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.error(JSON.stringify({report:resolve(outputDirectory,'report.json'),qualify:false,nativeQualified:false,status:report.result.status,error:errorText(error)},null,2));
  process.exitCode=1;
 }finally{await browser?.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(errorText(error));process.exitCode=1;});
