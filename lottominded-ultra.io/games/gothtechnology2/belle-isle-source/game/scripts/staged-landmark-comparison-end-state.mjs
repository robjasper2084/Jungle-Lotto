/** A bounded, post-run observation only. Original capture verdicts and inputs are untouched. */
export const COMPARISON_END_STATE_DEADLINE_MS=5_000;

export function summarizeComparisonObserver(value){
 if(!value||typeof value!=='object')return null;
 const latest=value.latest;
 return {
  ready:value.ready??null,canArm:value.canArm??null,fresh:value.fresh??null,frame:value.frame??null,
  captureWindow:value.captureWindow?{kind:value.captureWindow.kind,atMs:value.captureWindow.atMs,
   afterSequence:value.captureWindow.afterSequence,afterRendererFrame:value.captureWindow.afterRendererFrame,
   preparationInvalidPasses:value.captureWindow.preparationInvalidPasses}:null,
  captureInvalidPasses:value.captureInvalidPasses??null,invalidPasses:value.invalidPasses??null,
  coverage:value.coverage?Object.fromEntries(['renderer','render','direct','currentRenderHook','currentDirectHook'].map(key=>[key,value.coverage[key]])):null,
  errors:Array.isArray(value.errors)?value.errors.slice(0,32).map(error=>({where:String(error?.where??'').slice(0,96),message:String(error?.message??error).slice(0,256)})):null,
  latest:latest?{
   sequence:latest.sequence??null,valid:latest.valid??null,
   startedAtMs:latest.startedAtMs??null,finishedAtMs:latest.finishedAtMs??null,
   rendererFrameBefore:latest.rendererFrameBefore??null,rendererFrameAfter:latest.rendererFrameAfter??null,
   canvas:latest.canvas?{id:latest.canvas.id,width:latest.canvas.width,height:latest.canvas.height}:null,
  }:null,
 };
}

/** Serialized once by Playwright, after the original finalObserver receipt.
 * No listeners, render calls, GPU fences, extension enabling, input or app hooks.
 * The pinned original producer binds the observed renderer to the fixed #game canvas.
 */
export function readComparisonEndState(originalObserver){
 const errors=[];let droppedErrors=0;
 const text=value=>typeof value==='string'?value.slice(0,512):null;
 const read=(where,action)=>{try{return action();}catch(error){
  if(errors.length<16)errors.push({where,message:String(error?.message||error).slice(0,256)});else droppedErrors++;
  return null;
 }};
 const element=selector=>document.querySelector(selector);
 const elementState=value=>value?{
  tag:text(value.tagName),id:text(value.id),hidden:value.hidden===true,
  open:typeof value.open==='boolean'?value.open:null,
  value:typeof value.value==='string'?text(value.value):null,
  checked:typeof value.checked==='boolean'?value.checked:null,
  ariaPressed:read('aria-pressed',()=>value.getAttribute('aria-pressed')),
  text:text(value.textContent),
 }:null;
 const profile=read('profile element',()=>element('#profile'));
 const profileKeys=['quality','effectiveQuality','adaptiveScale','frameCap','activeFrames','stalledFrames',
  'severeFrames','longestFrameMs','pixelRatio','programs','sampleCount','frameP50Ms','frameP95Ms',
  'frameP99Ms','drawCalls','triangles','textures','geometries'];
 const profileDataset=read('profile dataset',()=>profile?Object.fromEntries(profileKeys.map(key=>[key,text(profile.dataset[key])])):null);
 const ui=read('UI state',()=>({
  atStart:document.body?.classList.contains('at-start')??null,
  activeElement:document.activeElement?{tag:text(document.activeElement.tagName),id:text(document.activeElement.id)}:null,
  openDialogs:Array.from(document.querySelectorAll('dialog[open]')).slice(0,16).map(value=>({id:text(value.id),open:value.open===true})),
  controls:Object.fromEntries(['#welcome','#settings','#guide','#quality','#fps','#anti-aliasing',
   '#sky-cycle','#sky-hour','#sky-clouds','#view','#pause','#ride-mode','#place',
   '.cinema-ride-picker','#ride-profile'].map(selector=>[selector,elementState(element(selector))])),
 }));
 const canvas=read('game canvas',()=>element('#game'));
 const graphics={contextLookup:'not-attempted',contextLostBefore:null,contextLostAfter:null,
  maskedRenderer:null,actualBackendDescription:null,contextAttributes:null,
  note:'Only the existing observed #game WebGL2 context is queried. A masked renderer string does not identify the backend. No extension is enabled and no GPU work is sampled.'};
 // Without an original completed pass, do not risk creating a context on an unused canvas.
 const observedExistingGame=originalObserver?.coverage?.renderer===true&&
  originalObserver?.latest?.canvas?.id==='game'&&Number.isSafeInteger(originalObserver?.latest?.rendererFrameAfter)&&
  originalObserver.latest.rendererFrameAfter>0&&canvas?.id==='game'&&canvas?.tagName==='CANVAS';
 if(observedExistingGame){
  const gl=read('existing WebGL2 context',()=>canvas.getContext('webgl2'));
  graphics.contextLookup=gl?'original-observed-game-context':'context-unavailable';
  if(gl){
   graphics.contextLostBefore=read('context loss before',()=>gl.isContextLost());
   if(graphics.contextLostBefore===false){
    graphics.maskedRenderer=read('masked renderer',()=>text(gl.getParameter(gl.RENDERER)));
    graphics.contextAttributes=read('context attributes',()=>gl.getContextAttributes());
   }
   graphics.contextLostAfter=read('context loss after',()=>gl.isContextLost());
   if(graphics.contextLostBefore!==false||graphics.contextLostAfter!==false){
    graphics.maskedRenderer=null;graphics.contextAttributes=null;
   }
  }
 }
 const observer=globalThis.__landmarkComparisonObserver;
 return {
  schema:1,observedAtMs:read('observation clock',()=>performance.now()),
  document:read('document state',()=>({readyState:document.readyState,visibilityState:document.visibilityState,
   hidden:document.hidden,focused:document.hasFocus(),wasDiscarded:document.wasDiscarded??null})),
  viewport:read('viewport',()=>({width:innerWidth,height:innerHeight,devicePixelRatio})),
  canvas:canvas?{id:text(canvas.id),width:canvas.width,height:canvas.height,isConnected:canvas.isConnected===true}:null,
  ui,profile:{dataset:profileDataset,text:read('profile text',()=>text(profile?.textContent)),
   freshness:'Last application-published DOM values; their update time is unavailable and they may be stale.'},
  observer:{originalFinalReceipt:originalObserver,
   currentFrame:read('current observer frame',()=>typeof observer?.frame==='function'?observer.frame():null),
   currentReady:read('current observer readiness',()=>typeof observer?.ready==='function'?observer.ready():null),
   note:'The original finalObserver was collected earlier. These two cheap reads do not re-scan the scene or attest a new rendered frame.'},
  graphics,
  liveness:read('bounded callback/lifecycle receipt',()=>globalThis.__landmarkComparisonLiveness?.snapshot()??null),
  unavailable:{loopCounters:'No existing public read-only accessor; private instrumentation was not accessed.',
   gpuPacingCounters:'No existing public read-only accessor; private instrumentation was not accessed.',
   actualGpuPacingMode:null,applicationPaused:null,scenePreparing:null},
  observationErrors:errors,droppedObservationErrors:droppedErrors,
 };
}

export async function captureComparisonEndState(page,report){
 const started=Date.now();
 const receipt={schema:1,kind:'separate-post-run-read-only-state',diagnosticOnly:true,affectsOriginalVerdict:false,
  deadlineMs:COMPARISON_END_STATE_DEADLINE_MS,
  source:{head:report.sourceSha??null,tree:report.sourceTree??null},
  boundary:{mode:report.mode??null,layout:report.layout??null,phase:report.phase??null,
   originalPassedBeforeCleanup:report.passed===true,afterOriginalFinalObserver:true},
  status:'unavailable',browser:null,observationError:null};
 let timer;
 try{
  const previous=summarizeComparisonObserver(report.finalObserver);
  receipt.browser=await Promise.race([
   page.evaluate(readComparisonEndState,previous),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Post-run state observation exceeded its separate 5000 ms deadline')),COMPARISON_END_STATE_DEADLINE_MS);}),
  ]);
  receipt.status='available';
 }catch(error){receipt.observationError=String(error?.message||error).slice(0,1024);}
 finally{clearTimeout(timer);receipt.elapsedMs=Date.now()-started;}
 return receipt;
}

