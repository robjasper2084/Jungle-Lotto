/** Install before the unchanged application. This observer forwards existing
 * renderer methods and exposes copied receipts only; it never renders a scene,
 * changes a camera/material, updates a matrix, or supplies application input. */
export function installLandmarkComparisonObserver(options={}){
 const root=globalThis,historyLimit=options.historyLimit??8,maxInventoryNodes=options.maxInventoryNodes??20000,maxLandmarkNodes=options.maxLandmarkNodes??2048;
 if(!Number.isSafeInteger(historyLimit)||historyLimit<1||historyLimit>32||!Number.isSafeInteger(maxInventoryNodes)||maxInventoryNodes<2||maxInventoryNodes>100000||!Number.isSafeInteger(maxLandmarkNodes)||maxLandmarkNodes<2||maxLandmarkNodes>8192)throw Error('Invalid bounded landmark comparison observer configuration');
 if(root.__landmarkComparisonObserver)throw Error('Landmark comparison observer already installed');
 const requiredNames=['107227742_Aquarium illuminated habitat','107310050_Conservatory concrete paving'];
 const coverage={renderer:false,render:false,direct:false},errors=[],history=[],scopes=[],firstInvalidPasses=[],firstCaptureInvalidPasses=[];
 let captureWindow=null;
 let renderer,island,latest,attestedRender,attestedDirect,sequence=0,invalidPasses=0,ignoredOffscreenRenders=0,ignoredOtherSceneRenders=0;
 let completedOffscreenPasses=0,invalidOffscreenPasses=0,invalidNativePasses=0,lastObservedNativeFrame=null;
 const firstNativeLedgerFailures=[],firstCaptureNativeLedgerFailures=[];
 const copy=value=>structuredClone(value),now=()=>performance.now();
 const own=(value,key)=>{try{const descriptor=value&&Object.getOwnPropertyDescriptor(value,key);return descriptor&&'value'in descriptor?descriptor.value:undefined;}catch{return undefined;}};
 const number=(value,fallback=null)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
 const id=value=>Number.isSafeInteger(own(value,'id'))?own(value,'id'):null;
 const label=(value,key='name')=>typeof own(value,key)==='string'?own(value,key).slice(0,160):'';
 const identity=value=>({id:id(value),uuid:label(value,'uuid'),name:label(value),type:label(value,'type')});
 const error=(where,value)=>{if(errors.length<32)errors.push({where,message:String(value)});};
 const issue=(scope,code)=>{if(!scope.record.issues.includes(code)&&scope.record.issues.length<32)scope.record.issues.push(code);};
 const zero=()=>({calls:0,triangles:0,lines:0,points:0});
 const counts=()=>{const value=renderer.info.render;return{calls:value.calls,triangles:value.triangles,lines:value.lines,points:value.points};};
 const validCounts=value=>Object.values(value).every(n=>Number.isFinite(n)&&n>=0);
 const add=(target,delta)=>{for(const key of Object.keys(target))target[key]+=delta[key];};
 const equalArray=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
 const equalCounts=(a,b)=>Object.keys(a).every(key=>a[key]===b?.[key]);
 const nativeLedger=()=>({version:1,offscreenAttempts:ignoredOffscreenRenders,completedOffscreenPasses,
  invalidOffscreenPasses,invalidNativePasses,otherScenePasses:ignoredOtherSceneRenders});
 const validNativeFrame=value=>Number.isSafeInteger(value)&&value>=0;
 function finishNativePass(pass){
  const after=renderer.info.render.frame;pass.rendererFrameAfter=after;
  if(!validNativeFrame(pass.rendererFrameBefore)||!validNativeFrame(after)||after!==pass.rendererFrameBefore+1)pass.issues.push('unexpected-native-frame-progression');
  if(pass.threw)pass.issues.push('original-render-threw');
  if(pass.kind==='offscreen'){
   if(!pass.target||typeof pass.target!=='object')pass.issues.push('invalid-offscreen-target');
   if(renderer.getRenderTarget()!==pass.target)pass.issues.push('changed-offscreen-target');
   if(renderer.info.autoReset!==true)pass.issues.push('native-counter-auto-reset-disabled');
   if(renderer.render!==pass.publicRender||renderer.renderBufferDirect!==pass.publicDirect)pass.issues.push('changed-offscreen-render-hooks');
  }
  lastObservedNativeFrame=after;
  if(pass.issues.length){
   invalidNativePasses++;if(pass.kind==='offscreen')invalidOffscreenPasses++;
   const failure={kind:pass.kind,rendererFrameBefore:pass.rendererFrameBefore,rendererFrameAfter:after,
    issues:[...new Set(pass.issues)],atMs:now(),observationPhase:captureWindow?'capture':'preparation'};
   if(firstNativeLedgerFailures.length<8)firstNativeLedgerFailures.push(failure);
   if(captureWindow&&firstCaptureNativeLedgerFailures.length<8)firstCaptureNativeLedgerFailures.push(failure);
  }else if(pass.kind==='offscreen')completedOffscreenPasses++;
 }
 function matrix(value){
  const elements=value?.elements;if(!elements||elements.length!==16)throw Error('A complete camera matrix is required');
  const result=Array.from(elements);if(!result.every(v=>typeof v==='number'&&Number.isFinite(v)))throw Error('Nonfinite camera matrix');return result;
 }
 function floats(values){const value=new Float32Array(values);if(!Array.from(value).every(Number.isFinite))throw Error('Nonfinite Float32 camera input');return{values:Array.from(value),bits:Array.from(new Uint32Array(value.buffer))};}
 function cameraReceipt(camera){
  const matrixWorld=matrix(camera.matrixWorld),matrixWorldInverse=matrix(camera.matrixWorldInverse),projectionMatrix=matrix(camera.projectionMatrix),projectionMatrixInverse=matrix(camera.projectionMatrixInverse);
  const position=matrixWorld.slice(12,15),view=floats(matrixWorldInverse),projection=floats(projectionMatrix),location=floats(position);
  return{...identity(camera),matrixWorld,matrixWorldInverse,projectionMatrix,projectionMatrixInverse,position,
   projection:{fov:number(camera.fov),aspect:number(camera.aspect),near:number(camera.near),far:number(camera.far),zoom:number(camera.zoom)},
   gpu:{viewMatrix:view.values,projectionMatrix:projection.values,cameraPosition:location.values,
    viewMatrixBits:view.bits,projectionMatrixBits:projection.bits,cameraPositionBits:location.bits}};
 }
 function sameCamera(a,b){
  return a.id===b.id&&a.uuid===b.uuid&&['matrixWorld','matrixWorldInverse','projectionMatrix','projectionMatrixInverse','position'].every(key=>equalArray(a[key],b[key]))&&
   Object.keys(a.projection).every(key=>Object.is(a.projection[key],b.projection[key]));
 }
 function sameInputCamera(receipt,camera){
  // Equal raw inputs imply equal Float32 GPU bits. Avoid allocating a fresh
  // matrix/typed-array receipt for every unchanged draw in the same pass.
  for(const key of ['matrixWorld','matrixWorldInverse','projectionMatrix','projectionMatrixInverse']){
   const actual=camera[key]?.elements,expected=receipt[key];if(!actual||actual.length!==16)return false;
   for(let i=0;i<16;i++)if(!Object.is(actual[i],expected[i]))return false;
  }
  return Object.keys(receipt.projection).every(key=>Object.is(number(camera[key]),receipt.projection[key]));
 }
 function inventory(scene){
  const result={scene:identity(scene),scannedNodes:0,overflow:false,requiredNames:[],actualRequiredNames:[],nodes:[],
   note:'Copied scene inventory at read time. Visibility includes ancestor visibility; it is not a frustum, occlusion, or submitted-triangle claim. triangleCount is the current geometry record count divided by three.'};
  const found=new Set(),seen=new Set(),stack=[{node:scene,parent:null,worldVisible:true,landmark:null}];
  while(stack.length){
   const item=stack.pop(),node=item.node;
   if(seen.has(node)){result.overflow=true;break;}seen.add(node);
   if(++result.scannedNodes>maxInventoryNodes){result.overflow=true;break;}
   const name=label(node),visible=own(node,'visible')!==false,worldVisible=item.worldVisible&&visible;
   // GLTFLoader converts authored spaces to underscores. Only normalize the
   // suffix following one exact site ID; retain the actual loaded name below.
   for(const required of requiredNames){const prefix=required.slice(0,required.indexOf('_')+1);
    if(name.startsWith(prefix)&&name.slice(prefix.length).replaceAll('_',' ')===required.slice(prefix.length)){
     found.add(required);result.actualRequiredNames.push({required,actual:name,id:id(node)});
    }
   }
   const words=name.replaceAll('_',' ');
   const landmark=name.startsWith('107227742_')||/\bAquarium\b/i.test(words)?'aquarium':name.startsWith('107310050_')||/\bConservatory\b/i.test(words)?'conservatory':item.landmark;
   if(landmark){
    if(result.nodes.length>=maxLandmarkNodes){result.overflow=true;break;}
    const geometry=own(node,'geometry'),index=own(geometry,'index'),attributes=own(geometry,'attributes'),position=own(attributes,'position'),material=own(node,'material'),materials=Array.isArray(material)?material:material?[material]:[];
    const local=own(node,'position'),world=own(node,'matrixWorld'),count=number(index?.count,number(position?.count));
    result.nodes.push({...identity(node),parentId:id(item.parent),parentName:label(item.parent),landmark,visible,worldVisible,
     layers:number(own(own(node,'layers'),'mask')),mesh:own(node,'isMesh')===true,geometryId:id(geometry),materialIds:materials.map(id),
     triangleCount:count===null?null:count/3,position:local?[number(local.x),number(local.y),number(local.z)]:null,
     matrixWorld:world?.elements?.length===16?Array.from(world.elements):null});
   }
   const children=own(node,'children');
   if(Array.isArray(children)){
    if(children.length+stack.length+result.scannedNodes>maxInventoryNodes){result.overflow=true;break;}
    for(let i=children.length-1;i>=0;i--)stack.push({node:children[i],parent:node,worldVisible,landmark});
   }
  }
  result.requiredNames=requiredNames.filter(name=>found.has(name));return result;
 }
 function selectScene(scene){
  if(scene===island)return true;
  if(own(scene,'isScene')!==true)return false;
  const scan=inventory(scene);
  if(scan.overflow){error('scene inventory','Scene inspection exceeded its bounds or found a cycle');return false;}
  if(scan.requiredNames.length!==requiredNames.length)return false;
  if(island&&island!==scene){error('scene selection','More than one Scene contains both retained landmark names');return false;}
  island=scene;return true;
 }
 function wrap(target,key,factory,flag){
  try{
   const original=target[key];if(typeof original!=='function')throw Error('Native renderer method unavailable');
   const descriptor=Object.getOwnPropertyDescriptor(target,key);if(descriptor&&!('value'in descriptor))throw Error('Accessor renderer methods are unsupported');
   const wrapped=factory(original);
   Object.defineProperty(target,key,descriptor?{...descriptor,value:wrapped}:{value:wrapped,writable:true,configurable:true});
   if(target[key]!==wrapped)throw Error('Renderer wrapper was not installed');coverage[flag]=true;
  }catch(e){error('install '+key,e);}
 }

 // Opt-in comparison-only watchdog. Never schedule another RAF, call render,
 // change application inputs, graphics, camera or GPU fences. The watchdog is
 // independent of the one-shot capture verdict, and bounded even on failure.
 const watch=options.diagnosticWatchdog===true?{
  version:1,diagnosticOnly:true,releaseAcceptance:false,
  loop:{available:false,registrations:0,registrationFailures:0,active:null,generation:0,starts:0,completions:0,throws:0,nativeAdvances:0,islandAdvances:0,lastStartMs:null,lastEndMs:null,lastRafTimestampMs:null,lastNativeBefore:null,lastNativeAfter:null,lastSequenceBefore:null,lastSequenceAfter:null,lastCallbackGeneration:null},
  samples:[],sampleOverflow:false,contextEvents:[],contextEventOverflow:false,errors:[],
  limits:{intervalMs:1000,samples:2048,contextEvents:32},
  scope:'Diagnostic only: observed callback delivery, native counters, hook and context state, and public Guide/UI state. Native callback delivery is not GPU execution/presentation. Private application preparation and pacing guard decisions are not directly observed.'
 }:null;
 let attestedSet,lastWatchMs=-Infinity;
 function watchError(where,e){try{if(watch&&watch.errors.length<16)watch.errors.push({where,message:String(e)});}catch{}}
 function observeWatch(where,fn){try{return fn();}catch(e){watchError(where,e);}}
 function nativeFrame(){const v=renderer?.info?.render?.frame;return Number.isSafeInteger(v)&&v>=0?v:null;}
 function installWatchdog(){
  if(!watch)return;
  observeWatch('install animation watchdog',()=>{
   const original=renderer.setAnimationLoop,descriptor=Object.getOwnPropertyDescriptor(renderer,'setAnimationLoop');
   if(typeof original!=='function'||descriptor&&!('value'in descriptor))return;
   const wrapped=function(callback,...rest){
    const loop=watch.loop,isCallback=typeof callback==='function',generation=loop.generation+1;loop.registrations++;
    // Observe the real registered callback, including the application's
    // forwarding pacing wrapper. Preserve original receiver, arguments,
    // return value, throw identity, null cancellation and callback timing.
    const forwarded=isCallback?function(...args){
     let before=null,seq=sequence;loop.starts++;
     observeWatch('callback start',()=>{before=nativeFrame();loop.lastStartMs=now();loop.lastRafTimestampMs=number(args[0]);loop.lastNativeBefore=before;loop.lastSequenceBefore=seq;loop.lastCallbackGeneration=generation;});
     try{return Reflect.apply(callback,this,args);}
     catch(e){loop.throws++;throw e;}
     finally{
      loop.completions++;
      observeWatch('callback finish',()=>{
       const after=nativeFrame();loop.lastEndMs=now();loop.lastNativeAfter=after;loop.lastSequenceAfter=sequence;
       if(before!==null&&after!==null&&after!==before)loop.nativeAdvances++;
       if(sequence!==seq)loop.islandAdvances++;
      });
     }
    }:callback;
    try{
     const result=Reflect.apply(original,this,[forwarded,...rest]);
     loop.active=isCallback;loop.generation=generation;
     observeWatch('registration receipt',()=>{attestedSet=renderer.setAnimationLoop;});
     return result;
    }catch(e){loop.registrationFailures++;throw e;}
   };
   Object.defineProperty(renderer,'setAnimationLoop',descriptor?{...descriptor,value:wrapped}:{value:wrapped,writable:true,configurable:true});
   watch.loop.available=renderer.setAnimationLoop===wrapped;
  });
  observeWatch('install context listeners',()=>{
   for(const type of ['webglcontextlost','webglcontextrestored'])renderer.domElement?.addEventListener?.(type,()=>{
    observeWatch('context event',()=>{
     if(watch.contextEvents.length>=watch.limits.contextEvents){watch.contextEventOverflow=true;return;}
     watch.contextEvents.push({type,atMs:now(),sequence,rendererFrame:nativeFrame()});
    });
   });
  });
 }
 function sampleWatchdog(reason,force=false){
  if(!watch)return;
  observeWatch('watchdog sample',()=>{
   const atMs=now();if(!force&&atMs-lastWatchMs<watch.limits.intervalMs)return;lastWatchMs=atMs;
   if(watch.samples.length>=watch.limits.samples){watch.sampleOverflow=true;return;}
   const doc=root.document,element=id=>doc?.getElementById?.(id),gl=renderer?.getContext?.(),s=state();
   watch.samples.push({reason,atMs,phase:root.__landmarkComparisonInputs?.phase??null,rendererFrame:nativeFrame(),sequence,latestFinishedAtMs:latest?.finishedAtMs??null,
    ready:s.ready,fresh:s.fresh,captureInvalidPasses:s.captureInvalidPasses,ignoredOffscreenRenders,ignoredOtherSceneRenders,
    currentRenderHook:s.coverage.currentRenderHook,currentDirectHook:s.coverage.currentDirectHook,
    registrationHookCurrent:attestedSet?renderer?.setAnimationLoop===attestedSet:null,loop:{...watch.loop},
    contextLost:typeof gl?.isContextLost==='function'?gl.isContextLost():null,
    visibility:doc?.visibilityState??null,focused:typeof doc?.hasFocus==='function'?doc.hasFocus():null,
    guideOpen:element('guide')?.open??null,settingsOpen:element('settings')?.open??null,
    atStart:doc?.body?.classList?.contains('at-start')??null,welcomeState:element('welcome')?.dataset?.state??null,
    rideMode:element('ride-mode')?.textContent?.slice(0,80)??null,place:element('place')?.textContent?.slice(0,160)??null,
    effectiveQuality:element('profile')?.dataset?.effectiveQuality??null,frameCap:element('profile')?.dataset?.frameCap??null});
  });
 }
 function watchdogSnapshot(){sampleWatchdog('final',true);return copy(watch);}

 function observeRenderer(value){
  if(renderer||value?.domElement!==root.document?.getElementById('game')||typeof value?.render!=='function'||typeof value?.renderBufferDirect!=='function'||typeof value?.getRenderTarget!=='function'||!value.info?.render)return;
  renderer=value;coverage.renderer=true;installWatchdog();
  wrap(renderer,'render',original=>function(...args){
   let scope;const parentEntry=scopes.at(-1),parent=parentEntry?.scope;
   const native={kind:'unclassified',rendererFrameBefore:null,rendererFrameAfter:null,target:null,threw:false,issues:[],
    publicRender:null,publicDirect:null};
   if(parent)issue(parent,'nested-render');
   if(parentEntry){native.issues.push('nested-render');parentEntry.native.issues.push('nested-render');}
   try{
    native.publicRender=renderer.render;native.publicDirect=renderer.renderBufferDirect;
    native.rendererFrameBefore=renderer.info.render.frame;
    if(this!==renderer)native.issues.push('different-renderer-receiver');
    if(lastObservedNativeFrame!==null&&native.rendererFrameBefore!==lastObservedNativeFrame)native.issues.push('unaccounted-native-frame-progression');
    const target=renderer.getRenderTarget();native.target=target;
    if(target!==null){native.kind='offscreen';ignoredOffscreenRenders++;}
    else if(selectScene(args[0])){
     native.kind='island';
     const record={sequence:++sequence,valid:false,startedAtMs:now(),finishedAtMs:null,scene:identity(args[0]),camera:null,postCamera:null,
      rendererFrameBefore:renderer.info.render.frame,rendererFrameAfter:null,nativeLedger:null,canvas:{id:'game',width:renderer.domElement.width,height:renderer.domElement.height},
      colorDirectInvocations:0,shadowDirectInvocations:0,otherDirectInvocations:0,colorSubmitted:zero(),shadowSubmitted:zero(),otherSubmitted:zero(),
      counters:zero(),nativeEndTotals:null,issues:[],threw:false};
     scope={record,scene:args[0],camera:args[1],directDepth:0,publicRender:renderer.render,publicDirect:renderer.renderBufferDirect};
     if(this!==renderer)issue(scope,'different-renderer-receiver');
     if(renderer.xr?.isPresenting)issue(scope,'xr-camera');
     if(args[1]?.isArrayCamera)issue(scope,'array-camera');
     if(args[1]?.isCamera!==true)issue(scope,'missing-input-camera');
     if(renderer.info.autoReset!==true)issue(scope,'native-counter-auto-reset-disabled');
     if(parent)issue(scope,'nested-island-render');
    }else{native.kind='other-scene';ignoredOtherSceneRenders++;}
   }catch(e){native.issues.push('begin-observation-error');error('begin render observation',e);}
   scopes.push({scope,native});
   try{return Reflect.apply(original,this,args);}
   catch(e){native.threw=true;if(scope){scope.record.threw=true;issue(scope,'original-render-threw');}throw e;}
   finally{
    scopes.pop();
    try{finishNativePass(native);}catch(e){error('finish native pass ledger',e);}
    if(scope){const row=scope.record;try{
     row.finishedAtMs=now();row.rendererFrameAfter=renderer.info.render.frame;row.nativeLedger=nativeLedger();row.nativeEndTotals=counts();
     if(native.issues.length)issue(scope,'invalid-native-pass-ledger');
     if(row.colorDirectInvocations===0||row.colorSubmitted.calls===0)issue(scope,'missing-color-draw-coverage');
     if(!validCounts(row.counters)||!validCounts(row.nativeEndTotals)||!equalCounts(row.counters,row.nativeEndTotals))issue(scope,'partial-native-draw-coverage');
     if(row.rendererFrameAfter!==row.rendererFrameBefore+1)issue(scope,'unexpected-native-render-count');
     if(renderer.getRenderTarget()!==null)issue(scope,'changed-post-render-target');
     row.postCamera=cameraReceipt(scope.camera);
     if(!row.camera||!sameCamera(row.camera,row.postCamera))issue(scope,'changed-post-render-camera');
     if(renderer.render!==scope.publicRender||renderer.renderBufferDirect!==scope.publicDirect)issue(scope,'changed-render-hooks-during-pass');
    }catch(e){issue(scope,'finish-observation-error');error('finish render observation',e);}
    finally{
     row.valid=row.issues.length===0&&!row.threw;
     row.observationPhase=captureWindow?'capture':'preparation';
     if(!row.valid){
      invalidPasses++;
      // Keep the first failed receipts even after thousands of later valid
      // frames evict them from the short settling history. Never clear these.
      if(firstInvalidPasses.length<8)firstInvalidPasses.push(row);
      if(captureWindow&&firstCaptureInvalidPasses.length<8)firstCaptureInvalidPasses.push(row);
     }
     if(row.valid){attestedRender=scope.publicRender;attestedDirect=scope.publicDirect;}
     latest=row;history.push(row);if(history.length>historyLimit)history.shift();
    }}
   }
  },'render');
  wrap(renderer,'renderBufferDirect',original=>function(...args){
   const scope=scopes.at(-1)?.scope;
   if(!scope)return Reflect.apply(original,this,args);
   let before,kind='other';scope.directDepth++;
   try{
    if(scope.directDepth!==1)issue(scope,'nested-direct-invocation');
    if(this!==renderer)issue(scope,'different-direct-receiver');
    const target=renderer.getRenderTarget(),camera=args[0],scene=args[1],material=args[3];
    const depth=material?.isMeshDepthMaterial===true||material?.isMeshDistanceMaterial===true;
    // Three r185 intentionally passes a null Scene to its shadow submissions.
    if(target!==null&&depth&&scene===null&&camera!==scope.camera)kind='shadow';
    else if(target===null&&!depth&&scene===scope.scene&&camera===scope.camera){
     kind='color';
     if(!scope.record.camera)scope.record.camera=cameraReceipt(camera);
     else if(!sameInputCamera(scope.record.camera,camera))issue(scope,'changed-color-draw-camera');
     if(renderer.xr?.isPresenting||camera.isArrayCamera)issue(scope,'unsupported-color-camera');
    }else issue(scope,target!==null?'unexpected-direct-target':'unexpected-direct-camera-or-scene');
    scope.record[kind+'DirectInvocations']++;
    before=counts();
   }catch(e){issue(scope,'direct-observation-error');error('begin direct observation',e);}
   try{return Reflect.apply(original,this,args);}
   catch(e){issue(scope,'original-direct-threw');throw e;}
   finally{
    try{if(before){const after=counts(),delta=Object.fromEntries(Object.keys(before).map(key=>[key,after[key]-before[key]]));
     if(!validCounts(delta))issue(scope,'native-counters-reset-during-direct');
     else{add(scope.record.counters,delta);add(scope.record[kind+'Submitted'],delta);}
    }}catch(e){issue(scope,'direct-counter-observation-error');error('finish direct observation',e);}
    scope.directDepth--;
   }
  },'direct');
 }
 function state(){
  const fresh=!!latest&&!!renderer&&renderer.info.render.frame===latest.rendererFrameAfter;
  // The application installs legitimate forwarding wrappers after construction.
  // Attest their public identities only through a completely conserved native
  // island pass; any later replacement is unproven until another full pass.
  const currentRenderHook=!!attestedRender&&renderer?.render===attestedRender,currentDirectHook=!!attestedDirect&&renderer?.renderBufferDirect===attestedDirect;
  const currentPassReady=Object.values(coverage).every(Boolean)&&currentRenderHook&&currentDirectHook&&!!latest?.valid&&fresh&&errors.length===0;
  const captureInvalidPasses=captureWindow?invalidPasses-captureWindow.preparationInvalidPasses:null;
  const captureNativeLedgerFailures=captureWindow?invalidNativePasses-captureWindow.nativeLedger.invalidNativePasses:null;
  const captureOtherScenes=captureWindow?ignoredOtherSceneRenders-captureWindow.nativeLedger.otherScenePasses:null;
  return{ready:currentPassReady&&(captureWindow?latest.sequence>captureWindow.afterSequence&&captureInvalidPasses===0&&captureNativeLedgerFailures===0&&captureOtherScenes===0:invalidPasses===0&&invalidNativePasses===0),
   canArm:!captureWindow&&currentPassReady&&scopes.length===0,captureWindow:captureWindow?copy(captureWindow):null,captureInvalidPasses,
   captureNativeLedgerFailures,nativeLedger:nativeLedger(),firstNativeLedgerFailures:copy(firstNativeLedgerFailures),firstCaptureNativeLedgerFailures:copy(firstCaptureNativeLedgerFailures),
   fresh,frame:sequence,coverage:{...coverage,currentRenderHook,currentDirectHook},errors:copy(errors),invalidPasses,ignoredOffscreenRenders,ignoredOtherSceneRenders,
   limits:{historyLimit,maxInventoryNodes,maxLandmarkNodes,invalidHistoryLimit:8},scope:'Read-only camera/submission comparison receipts. A completed renderer call is not a GPU fence or presentation proof; the native screenshot workflow supplies that separate evidence.'};
 }
 function arm(){
  if(captureWindow)throw Error('The comparison capture window is one-shot and cannot be reset');
  if(!state().canArm)throw Error('A current complete native island pass with intact hooks is required before arming');
  captureWindow=Object.freeze({kind:'one-shot-native-pass-boundary',atMs:now(),afterSequence:sequence,
   afterRendererFrame:renderer.info.render.frame,preparationInvalidPasses:invalidPasses,nativeLedger:nativeLedger()});
  sampleWatchdog('armed',true);
  return copy(captureWindow);
 }
 function snapshot(){
  let scan=null;
  try{if(island){scan=inventory(island);if(scan.overflow||scan.requiredNames.length!==requiredNames.length)error('snapshot inventory','The complete retained island inventory is unavailable');}}
  catch(e){error('snapshot inventory',e);}
  return copy({...state(),latest,history,firstInvalidPasses,firstCaptureInvalidPasses,inventory:scan});
 }
 Object.defineProperty(root,'__landmarkComparisonObserver',{value:Object.freeze({ready:()=>{sampleWatchdog('poll');return state().ready;},canArm:()=>{sampleWatchdog('preparation-poll');return state().canArm;},arm,frame:()=>sequence,snapshot,...(watch?{watchdogMark:()=>sampleWatchdog('phase',true),watchdogSnapshot}:{})}),configurable:false});
 const existing=root.__THREE_DEVTOOLS__;
 if(existing!==undefined&&typeof existing.addEventListener!=='function'){error('devtools hook','An incompatible existing hook was retained');return;}
 const events=existing??new EventTarget();if(existing===undefined)root.__THREE_DEVTOOLS__=events;
 events.addEventListener('observe',event=>{try{observeRenderer(event.detail);}catch(e){error('observe renderer',e);}});
}
