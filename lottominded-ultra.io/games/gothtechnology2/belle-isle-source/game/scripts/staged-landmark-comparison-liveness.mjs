/** Diagnostic only: observe the existing renderer callback, without scheduling
 * one, changing its timestamp, or changing any capture/acceptance predicate. */
export function installComparisonLiveness(){
 const root=globalThis,limits={callbacks:64,lifecycle:64,registrations:16,phases:32,errors:16,contextStatusCodeUnits:8192};
 if(root.__landmarkComparisonLiveness)return;
 const errors=[],callbacks=[],lifecycle=[],registrations=[],phases=[],phaseMap=new Map(),wrappedCallbacks=new WeakMap();
 const totals={callbacksEntered:0,callbacksCompleted:0,callbacksThrew:0,rendererCounterChanged:0,observerSequenceChanged:0,
  contextLostAtEntry:0,contextStateUnavailable:0,registrationsEntered:0,registrationsCompleted:0,registrationsThrew:0,
  lifecycleEvents:0,contextLostEvents:0,contextRestoredEvents:0};
 const dropped={callbacks:0,lifecycle:0,registrations:0,phaseCallbacks:0,errors:0,contextStatusMessages:0};
 let contextEventDetailErrors=0;
 let renderer=null,context=null,installedSet=null,firstCallback=null,lastCallback=null,nextCallbackId=0,activeCallbacks=0;
 let installedAtMs=null,rendererObservedAtMs=null,initialDocument=null,initialContextLost=null;
 const finite=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
 const text=value=>typeof value==='string'?value.slice(0,160):null;
 const failure=(where,error)=>{if(errors.length<limits.errors)errors.push({where,message:String(error?.message??error).slice(0,256)});else dropped.errors++;};
 const read=(where,action)=>{try{return action();}catch(error){failure(where,error);return null;}};
 const now=()=>read('clock',()=>finite(performance.now()));
 const retain=(name,list,row)=>{list.push(row);if(list.length>limits[name]){list.shift();dropped[name]++;}};
 const phase=()=>read('phase',()=>text(root.__landmarkComparisonInputs?.phase))??'unavailable';
 const documentState=()=>read('document state',()=>({hidden:document.hidden,visibilityState:text(document.visibilityState),focused:document.hasFocus()}));
 const frame=()=>read('renderer counter',()=>finite(renderer?.info?.render?.frame));
 const sequence=()=>read('observer sequence',()=>typeof root.__landmarkComparisonObserver?.frame==='function'?finite(root.__landmarkComparisonObserver.frame()):null);
 const contextLost=()=>read('existing context loss',()=>{const value=context&&typeof context.isContextLost==='function'?context.isContextLost():null;return typeof value==='boolean'?value:null;});
 const observe=action=>{try{return action();}catch(error){failure('diagnostic observation',error);return null;}};
 function phaseTotals(name){
  if(phaseMap.has(name))return phaseMap.get(name);
  if(phases.length>=limits.phases){dropped.phaseCallbacks++;return null;}
  const row={phase:name,callbacksEntered:0,callbacksCompleted:0,callbacksThrew:0,rendererCounterChanged:0,observerSequenceChanged:0,
   contextLostAtEntry:0,firstAtMs:null,lastAtMs:null,firstObserverSequence:null,lastObserverSequence:null};
  phaseMap.set(name,row);phases.push(row);return row;
 }
 function lifecycleEvent(type,event){
  observe(()=>{
   totals.lifecycleEvents++;if(type==='webglcontextlost')totals.contextLostEvents++;if(type==='webglcontextrestored')totals.contextRestoredEvents++;
   let contextDetails=null;
   if(type==='webglcontextlost'||type==='webglcontextrestored'){
    const field=(name,readValue)=>{try{return readValue();}catch(error){contextEventDetailErrors++;failure('context event '+name,error);return null;}};
    let statusMessage=field('statusMessage',()=>{const value=event?.statusMessage;if(typeof value!=='string')throw Error('Missing string WebGLContextEvent.statusMessage');return value;});
    const statusMessageCodeUnits=statusMessage?.length??null;
    if(statusMessageCodeUnits>limits.contextStatusCodeUnits){dropped.contextStatusMessages++;statusMessage=null;failure('context event statusMessage','Full context status exceeds its8192-code-unit diagnostic bound');}
    contextDetails={statusMessage,statusMessageCodeUnits,statusMessageRetained:statusMessage!==null,
     defaultPrevented:field('defaultPrevented',()=>{const value=event?.defaultPrevented;if(typeof value!=='boolean')throw Error('Missing boolean WebGLContextEvent.defaultPrevented');return value;}),
     cancelable:field('cancelable',()=>{const value=event?.cancelable;if(typeof value!=='boolean')throw Error('Missing boolean WebGLContextEvent.cancelable');return value;})};
   }
   retain('lifecycle',lifecycle,{type,atMs:now(),trusted:event?.isTrusted===true,persisted:typeof event?.persisted==='boolean'?event.persisted:null,
    contextDetails,
    phase:phase(),callbacksEntered:totals.callbacksEntered,callbacksCompleted:totals.callbacksCompleted,
    rendererFrame:frame(),observerSequence:sequence(),contextLost:contextLost(),document:documentState()});
  });
 }
 function callbackFor(original){
  if(wrappedCallbacks.has(original))return wrappedCallbacks.get(original);
  const id=++nextCallbackId;
  const wrapped=function(...args){
   let row=null,byPhase=null,threw=false;
   observe(()=>{
    const name=phase();byPhase=phaseTotals(name);activeCallbacks++;totals.callbacksEntered++;
    row={ordinal:totals.callbacksEntered,callbackId:id,phase:name,enteredAtMs:now(),completedAtMs:null,
     deliveredTimestamp:finite(args[0]),argumentCount:args.length,hasSecondArgument:args.length>1,
     rendererFrameBefore:frame(),rendererFrameAfter:null,observerSequenceBefore:sequence(),observerSequenceAfter:null,
     contextLostAtEntry:contextLost(),threw:false};
    if(row.contextLostAtEntry===true)totals.contextLostAtEntry++;else if(row.contextLostAtEntry===null)totals.contextStateUnavailable++;
    if(byPhase){byPhase.callbacksEntered++;byPhase.firstAtMs??=row.enteredAtMs;byPhase.lastAtMs=row.enteredAtMs;
     byPhase.firstObserverSequence??=row.observerSequenceBefore;if(row.contextLostAtEntry===true)byPhase.contextLostAtEntry++;}
    firstCallback??=row;lastCallback=row;
   });
   // Exactly one call, with the original receiver, complete argument list,
   // returned value (including a Promise), and original exception identity.
   try{return Reflect.apply(original,this,args);}
   catch(error){threw=true;throw error;}
   finally{observe(()=>{
    activeCallbacks--;totals.callbacksCompleted++;if(threw)totals.callbacksThrew++;
    if(row){row.completedAtMs=now();row.rendererFrameAfter=frame();row.observerSequenceAfter=sequence();row.threw=threw;
     const rendered=row.rendererFrameBefore!==null&&row.rendererFrameAfter!==null&&row.rendererFrameBefore!==row.rendererFrameAfter;
     const observed=row.observerSequenceBefore!==null&&row.observerSequenceAfter!==null&&row.observerSequenceBefore!==row.observerSequenceAfter;
     if(rendered)totals.rendererCounterChanged++;if(observed)totals.observerSequenceChanged++;
     if(byPhase){byPhase.callbacksCompleted++;if(threw)byPhase.callbacksThrew++;if(rendered)byPhase.rendererCounterChanged++;if(observed)byPhase.observerSequenceChanged++;
      byPhase.lastAtMs=row.completedAtMs;byPhase.lastObserverSequence=row.observerSequenceAfter;}
     retain('callbacks',callbacks,row);
    }
   });}
  };
  wrappedCallbacks.set(original,wrapped);return wrapped;
 }
 function observeRenderer(value){
  if(renderer||value?.domElement!==root.document?.getElementById('game')||typeof value?.render!=='function'||
   typeof value?.renderBufferDirect!=='function'||typeof value?.getContext!=='function'||!value.info?.render)return;
  renderer=value;rendererObservedAtMs=now();
  // Three emits this existing event after constructing its WebGL context.
  // getContext returns that context; no canvas context or extension is created.
  context=read('observed renderer context',()=>renderer.getContext());initialContextLost=contextLost();
  for(const type of ['webglcontextlost','webglcontextrestored'])read('listen '+type,()=>renderer.domElement.addEventListener(type,event=>lifecycleEvent(type,event),{passive:true}));
  read('forward existing animation registration',()=>{
   const descriptor=Object.getOwnPropertyDescriptor(renderer,'setAnimationLoop'),original=renderer.setAnimationLoop;
   if(typeof original!=='function'||descriptor&&!('value'in descriptor))throw Error('Existing setAnimationLoop is not a data method');
   const forwarded=function(...args){
    let row=null,callArgs=args;
    // Observation failures leave the original arguments untouched.
    observe(()=>{
     totals.registrationsEntered++;
     row={ordinal:totals.registrationsEntered,atMs:now(),phase:phase(),callbackType:args[0]===null?'null':typeof args[0],
      argumentCount:args.length,receiverIsObservedRenderer:this===renderer,completed:false,threw:false};
     if(typeof args[0]==='function'){callArgs=[...args];callArgs[0]=callbackFor(args[0]);}
     retain('registrations',registrations,row);
    });
    try{const result=Reflect.apply(original,this,callArgs);observe(()=>{totals.registrationsCompleted++;if(row)row.completed=true;});return result;}
    catch(error){observe(()=>{totals.registrationsThrew++;if(row)row.threw=true;});throw error;}
   };
   Object.defineProperty(renderer,'setAnimationLoop',descriptor?{...descriptor,value:forwarded}:{value:forwarded,writable:true,configurable:true});
   if(renderer.setAnimationLoop!==forwarded)throw Error('Existing animation registration was not forwarded');installedSet=forwarded;
  });
 }
 function snapshot(){
  return structuredClone({schema:1,diagnosticOnly:true,affectsOriginalVerdict:false,installedAtMs,rendererObservedAtMs,
   observedAtMs:now(),currentPhase:phase(),limits,totals,dropped,errors,
   contextEventDetailsPassed:contextEventDetailErrors===0&&dropped.contextStatusMessages===0&&dropped.lifecycle===0,
   contextEventDetailErrors,
   coverage:{renderer:!!renderer,existingContext:!!context,registrationForwarderInstalled:!!installedSet,
    publicRegistrationStillForwarder:!!installedSet&&renderer?.setAnimationLoop===installedSet,activeCallbacks},
   initialDocument,currentDocument:documentState(),initialContextLost,currentContextLost:contextLost(),
   currentRendererFrame:frame(),currentObserverSequence:sequence(),firstCallback,lastCallback,callbacks,lifecycle,registrations,phases,
   unavailable:{applicationCallbackBodyEntries:null,scenePreparing:null,applicationPaused:null,actualGpuPacingMode:null,gpuPacingCounters:null},
   scope:'Forwards callbacks registered through the constructor-time renderer method. Existing later application wrappers may gate their bodies. Counter/sequence changes are not valid-pass, GPU-completion or presentation proof. A later registration bypass is unobserved. No callback is scheduled, recovered or retried; no capture or deadline is changed.'});
 }
 Object.defineProperty(root,'__landmarkComparisonLiveness',{value:Object.freeze({snapshot}),configurable:false});
 installedAtMs=now();initialDocument=documentState();
 for(const type of ['visibilitychange','freeze','resume'])read('listen '+type,()=>document.addEventListener(type,event=>lifecycleEvent(type,event),{passive:true}));
 for(const type of ['focus','blur','pagehide','pageshow'])read('listen '+type,()=>root.addEventListener(type,event=>{if(event.target===root)lifecycleEvent(type,event);},{passive:true}));
 const existing=root.__THREE_DEVTOOLS__;
 if(existing!==undefined&&typeof existing.addEventListener!=='function'){failure('devtools hook','An incompatible existing hook was retained');return;}
 const events=existing??new EventTarget();if(existing===undefined)root.__THREE_DEVTOOLS__=events;
 events.addEventListener('observe',event=>observe(()=>observeRenderer(event.detail)));
}
