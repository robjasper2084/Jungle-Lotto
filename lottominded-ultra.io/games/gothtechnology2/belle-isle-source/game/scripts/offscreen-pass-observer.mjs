/**
 * Injected diagnostic only. Keep this function self-contained: Playwright
 * serializes it for addInitScript, without this module's surrounding scope.
 * Default mode calls no GL methods. The optional diagnostic mode adds bounded
 * elapsed queries only; no application draw or fence is added.
 */
export function installOffscreenPassObserver(options = {}) {
 const globalName='__belleOffscreenPassEvidence',prefix='belle-offscreen-pass-v1:';
 const prior=Object.getOwnPropertyDescriptor(window,globalName);
 if(prior)return 'value' in prior?prior.value:undefined;
 const own=(value,key)=>value!==null&&(typeof value==='object'||typeof value==='function')?Object.getOwnPropertyDescriptor(value,key):undefined;
 const option=(key,fallback,maximum)=>{
  let value;try{const descriptor=own(options,key);value=descriptor&&'value' in descriptor?descriptor.value:undefined;}catch{}
  return Number.isSafeInteger(value)&&value>0&&value<=maximum?value:fallback;
 };
 const limits={passes:option('maxPasses',24000,65536),callbacks:option('maxCallbacks',12000,65536),
  drawsPerPass:option('maxDrawsPerPass',512,4096),draws:option('maxDraws',131072,262144),
  programs:option('maxPrograms',2048,8192),keyCodeUnits:option('maxKeyCodeUnits',8192,8192),
  mainAssociationRows:option('maxMainAssociations',2048,8192),mainChecksPerPass:option('mainChecksPerPass',64,256),
  errors:32,markers:16,contextEvents:64,nesting:64};
 const timelineMarks=own(options,'timelineMarks')?.value===true;
 const mainAssociations={enabled:own(options,'mainAssociations')?.value===true,
  limits:{rows:limits.mainAssociationRows,checksPerPass:limits.mainChecksPerPass},
  mode:'capture-first-observed in a deterministic rotating draw window; not native first use',
  checks:0,skippedCalls:0,droppedRows:0,missingProgramStates:0,metadataFailures:0,layoutTruncations:0,
  programsDropped:0,keysTruncated:0,rows:[],programs:[]};
 const counters={callbacksObserved:0,callbacksDropped:0,mainPasses:0,offscreenPasses:0,passesDropped:0,
  offscreenDirectDraws:0,drawsDropped:0,mainDirectDrawsExcluded:0,programsDropped:0,keysTruncated:0,
  missingProgramStates:0,unclassifiedOffscreenPasses:0,unassociatedPasses:0,metadataFailures:0,
  observerErrors:0,contextLosses:0,contextRestores:0,markersDropped:0,errorsDropped:0,
  marksFailed:0,marksEmitted:0,rejectedUntrustedMarkers:0,contextEventsDropped:0,bindingChanges:0};
 const passes=[],callbacks=[],programs=[],markers=[],contextEvents=[],errors=[],passStack=[],callbackStack=[];
 const programMap=new Map(),mainProgramMap=new Map(),identities=new WeakMap(),mainWindows=new WeakMap(),mainRecipes=new Set();
 let mainMetadata=false;
 let nextIdentity=1,nextPass=1,nextCallback=1,retainedDraws=0,captureEpoch=0,generation=0;
 let started=false,stopped=false,recording=false,startedAtMs=null,stopAtMs=null,stopReason=null;
 let startedGeneration=null,stoppedGeneration=null,keydownSeen=false;
 let renderer,world,canvas,registeredBindings,animationRegistered=false;

 // Opt-in diagnostic. Native timer support is not assumed. Sample whole
 // outer render passes, never wait, and never submit an additional draw.
 const timerEnabled=own(options,'gpuTimer')?.value===true;
 const stride=option('gpuTimerStride',8,64),maxQueries=1536,maxPending=64;
 const gpu={supported:null,status:timerEnabled?'not-started':'disabled',stride,maxQueries,maxPending,
  samples:[],errors:[],skippedNested:0,skippedForeign:0,skippedCapacity:0,disjoint:false,pendingAtStop:0};
 let gl=null,ext=null,active=null,lastPoll=null;
 const pending=[];
 const error=e=>{gpu.status='error';if(gpu.errors.length<16)gpu.errors.push(String(e).slice(0,512));};
 function release(q){try{if(!gl.isContextLost())gl.deleteQuery(q);}catch(e){error(e);}}
 function discard(reason,all=false){
  if(all)for(const row of gpu.samples)if(row.status==='complete')row.status=reason;
  for(const item of pending.splice(0)){item.row.status=reason;release(item.query);}
 }
 function check(){
  if(gpu.status!=='measuring')return false;
  if(gl.isContextLost()){gpu.status='context-interrupted';discard('context-interrupted',true);return false;}
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)){gpu.disjoint=true;gpu.status='disjoint';discard('disjoint',true);return false;}
  return true;
 }
 function startTimer(){
  if(!timerEnabled||gpu.status!=='not-started')return;
  try{
   gl=renderer.getContext();
   if(!gl||gl.isContextLost()){gpu.status='no-active-context';return;}
   ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');gpu.supported=!!ext;
   gpu.status=ext?'measuring':'unsupported';
   if(ext)check();
  }catch(e){error(e);}
 }
 function poll(){
  if(!check())return;
  for(let i=0;i<pending.length;){
   const {row,query}=pending[i];
   if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){i++;continue;}
   const value=gl.getQueryParameter(query,gl.QUERY_RESULT);
   row.elapsedNs=typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
   row.status=row.elapsedNs===null?'invalid-result':'complete';row.resultAtMs=now();
   pending.splice(i,1);release(query);
  }
  check();
 }
 function beginTimer(token){
  const row=token?.row;if(gpu.status!=='measuring'||!row||!Number.isSafeInteger(row.callbackId)||row.callbackId%stride!==0)return null;
  if(row.parentPassId!==null||active){gpu.skippedNested++;return null;}
  try{
   if(lastPoll!==row.callbackId){lastPoll=row.callbackId;poll();}
   if(gpu.status!=='measuring')return null;
   if(pending.length>=maxPending||gpu.samples.length>=maxQueries){gpu.skippedCapacity++;return null;}
   if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)){gpu.skippedForeign++;return null;}
   const query=gl.createQuery();if(!query){error('createQuery returned null');return null;}
   const sample={passId:row.id,callbackId:row.callbackId,owner:row.owner.label,contextGeneration:row.contextGeneration,
    startMs:now(),endMs:null,resultAtMs:null,elapsedNs:null,status:'active'};
   gpu.samples.push(sample);
   try{
    gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
    if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==query)throw Error('Elapsed query did not become current');
   }catch(e){sample.status='begin-failed';release(query);error(e);return null;}
   return active={query,row:sample};
  }catch(e){error(e);return null;}
 }
 function endTimer(item,completed){
  if(!item||active!==item)return;
  active=null;item.row.endMs=now();
  try{
   if(gl.isContextLost()){item.row.status='context-interrupted';gpu.status='context-interrupted';discard('context-interrupted',true);return;}
   if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==item.query)throw Error('Elapsed query ownership changed');
   gl.endQuery(ext.TIME_ELAPSED_EXT);
   if(completed){item.row.status='pending';pending.push(item);}else{item.row.status='render-failed';release(item.query);}
  }catch(e){item.row.status='end-failed';release(item.query);error(e);}
 }
 function stopTimer(){
  if(!timerEnabled)return;
  try{if(gpu.status==='measuring')poll();}catch(e){error(e);}
  gpu.pendingAtStop=pending.length;discard('unavailable-at-stop');
  if(gpu.status==='measuring')gpu.status='finished';
 }

 const handoff={received:false,count:0,valid:false,atMs:null,sceneId:null,canvasId:null};
 const hooks=['render','renderBufferDirect','setAnimationLoop'].map(method=>({
  name:'renderer.'+method,method,status:'missing',reason:null,observedCalls:0,forwardedCalls:0,
  registrationBinding:null,bindingStable:true
 }));
 const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
 const id=value=>Number.isSafeInteger(value)&&value>=0?value:null;
 const label=value=>typeof value==='string'?value.slice(0,96):'';
 const object=value=>value!==null&&(typeof value==='object'||typeof value==='function');
 function now(){try{return number(performance.now());}catch{return null;}}
 function fault(code){
  counters.observerErrors++;
  if(errors.length<limits.errors)errors.push({code,atMs:now()});else counters.errorsDropped++;
 }
 function read(value,key){
  if(!object(value))return undefined;
  try{const descriptor=own(value,key);if(!descriptor)return undefined;
   if('value' in descriptor)return descriptor.value;
  }catch{}
  if(mainMetadata)mainAssociations.metadataFailures++;else counters.metadataFailures++;return undefined;
 }
 function method(value,key){
  let current=value;
  try{for(let depth=0;object(current)&&depth<64;depth++,current=Object.getPrototypeOf(current)){
   const descriptor=own(current,key);
   if(descriptor)return 'value' in descriptor&&typeof descriptor.value==='function'?descriptor.value:undefined;
  }}catch{}
  return undefined;
 }
 function identity(value){
  if(!object(value))return null;
  let token=identities.get(value);if(token===undefined){token=nextIdentity++;identities.set(value,token);}return token;
 }
 function entity(value){
  if(!object(value))return null;
  return {token:identity(value),id:id(read(value,'id')),name:label(read(value,'name')),type:label(read(value,'type'))};
 }
 function cameraReceipt(value){
  const result=entity(value);if(!result)return null;
  const position=read(value,'position');
  return {...result,position:{x:number(read(position,'x')),y:number(read(position,'y')),z:number(read(position,'z'))}};
 }
 function targetState(){
  const getTarget=method(renderer,'getRenderTarget');
  if(!getTarget){counters.metadataFailures++;return {known:false,raw:undefined,texture:undefined,receipt:null};}
  let target;
  try{target=Reflect.apply(getTarget,renderer,[]);}catch{counters.metadataFailures++;return {known:false,raw:undefined,texture:undefined,receipt:null};}
  if(target===null)return {known:true,raw:null,texture:null,receipt:null};
  if(!object(target)){counters.metadataFailures++;return {known:false,raw:undefined,texture:undefined,receipt:null};}
  const textures=read(target,'textures');
  const texture=Array.isArray(textures)?read(textures,'0'):read(target,'texture');
  return {known:true,raw:target,texture,receipt:{id:identity(target),width:number(read(target,'width')),
   height:number(read(target,'height')),textureId:id(read(texture,'id'))}};
 }
 function ownerOf(root,target){
  if(target.known&&target.raw===null)return {label:'main',classified:true,evidence:'default-framebuffer'};
  const userData=read(world,'userData'),reflection=read(userData,'bridgeReflection');
  const mirrorTexture=read(read(reflection,'biMirror'),'value');
  if(object(mirrorTexture)&&mirrorTexture===target.texture)
   return {label:'bridge-mirror',classified:true,evidence:'world.bridgeReflection.biMirror texture identity'};
  if(read(root,'name')==='River displacement pass'&&read(root,'isMesh')===true)
   return {label:'river-height',classified:true,evidence:'authored River displacement pass root'};
  return {label:'unclassified',classified:false,evidence:'scene/target/draw identities retained'};
 }
 function programReceipt(material,recordGeneration){
  const observations=mainMetadata?mainAssociations:counters,before=observations.metadataFailures;
  const dictionary=mainMetadata?mainAssociations.programs:programs,index=mainMetadata?mainProgramMap:programMap;
  const maximum=mainMetadata?limits.mainAssociationRows:limits.programs;
  const properties=read(renderer,'properties'),has=method(properties,'has'),get=method(properties,'get');
  let materialProperties;
  try{if(object(material)&&has&&get&&Reflect.apply(has,properties,[material])===true)
   materialProperties=Reflect.apply(get,properties,[material]);
  }catch{observations.metadataFailures++;}
  const program=read(materialProperties,'currentProgram'),rawKey=read(program,'cacheKey');
  const programId=id(read(program,'id'));
  if(!object(program)||programId===null||typeof rawKey!=='string'||before!==observations.metadataFailures){
   observations.missingProgramStates++;return null;
  }
  const key=recordGeneration+':'+identity(program);
  const existing=index.get(key);
  if(existing!==undefined){
   const row=dictionary[existing];
   if(row.cacheKeyLength!==rawKey.length||row.cacheKey!==rawKey.slice(0,limits.keyCodeUnits)){
    observations.metadataFailures++;return null;
   }
   return row.ref;
  }
  if(dictionary.length>=maximum){observations.programsDropped++;return null;}
  const truncated=rawKey.length>limits.keyCodeUnits;if(truncated)observations.keysTruncated++;
  const row={ref:dictionary.length+1,contextGeneration:recordGeneration,programId,programToken:identity(program),
   cacheKey:rawKey.slice(0,limits.keyCodeUnits),cacheKeyLength:rawKey.length,truncated};
  index.set(key,dictionary.length);dictionary.push(row);return row.ref;
 }
 function attributeLayout(attribute){
  if(!object(attribute))return null;
  const interleaved=read(attribute,'isInterleavedBufferAttribute')===true;
  const data=interleaved?read(attribute,'data'):attribute,array=read(data,'array');
  let arrayType='';
  try{const prototype=object(array)?Object.getPrototypeOf(array):null;arrayType=label(read(read(prototype,'constructor'),'name'));}
  catch{mainAssociations.metadataFailures++;}
  return {itemSize:number(read(attribute,'itemSize')),count:number(read(attribute,'count')),
   normalized:read(attribute,'normalized')===true,arrayType,interleaved,
   stride:number(read(data,'stride')),offset:number(read(attribute,'offset')),
   gpuType:number(read(attribute,'gpuType')),meshPerAttribute:number(read(data,'meshPerAttribute'))};
 }
 function layout(geometry,object){
  const attributes=read(geometry,'attributes');let names=[];
  try{if(attributes&&typeof attributes==='object')names=Object.getOwnPropertyNames(attributes).sort();}
  catch{mainAssociations.metadataFailures++;}
  if(names.length>32)mainAssociations.layoutTruncations++;
  return {attributes:names.slice(0,32).map(name=>({name:name.slice(0,96),...attributeLayout(read(attributes,name))})),
   attributeCount:names.length,index:attributeLayout(read(geometry,'index')),
   instanceMatrix:attributeLayout(read(object,'instanceMatrix')),instanceColor:attributeLayout(read(object,'instanceColor'))};
 }
 function observeMainAssociation(token,args,atMs){
  const previous=mainMetadata;mainMetadata=true;
  try{
   const properties=read(renderer,'properties'),has=method(properties,'has'),get=method(properties,'get');
   let materialProperties;
   try{if(has&&get&&object(args[3])&&Reflect.apply(has,properties,[args[3]])===true)materialProperties=Reflect.apply(get,properties,[args[3]]);}
   catch{mainAssociations.metadataFailures++;}
   const program=read(materialProperties,'currentProgram');
   if(!object(program)){mainAssociations.missingProgramStates++;return;}
   const recipe=token.generation+':'+identity(program)+':'+identity(args[2])+':'+identity(args[3]);
   if(mainRecipes.has(recipe))return;
   if(mainAssociations.rows.length>=limits.mainAssociationRows){mainAssociations.droppedRows++;return;}
   const programRef=programReceipt(args[3],token.generation);
   if(programRef===null)return;
   const row={id:mainAssociations.rows.length+1,observation:'capture-first-observed-sampled',
    firstPassId:token.id,callbackId:token.row.callbackId,rafTimestampMs:token.row.rafTimestampMs,
    atMs,contextGeneration:token.generation,programRef,geometry:entity(args[2]),material:entity(args[3]),object:entity(args[4]),
    layout:layout(args[2],args[4])};
   mainRecipes.add(recipe);mainAssociations.rows.push(row);
  }finally{mainMetadata=previous;}
 }
 function mark(name,atMs){
  if(!timelineMarks)return null;
  if(atMs===null){counters.marksFailed++;return null;}
  try{performance.mark(name,{startTime:atMs});counters.marksEmitted++;return name;}
  catch{counters.marksFailed++;return null;}
 }
 function activePass(){
  const token=passStack.at(-1);
  return token&&token.epoch===captureEpoch&&token.generation===generation?token:undefined;
 }
 function currentCallback(){
  const token=callbackStack.at(-1);return token&&token.epoch===captureEpoch?token:undefined;
 }
 function beginPass(args){
  const target=targetState(),offscreen=target.known?target.raw!==null:null;
  if(offscreen)counters.offscreenPasses++;else if(offscreen===false)counters.mainPasses++;
  const parent=activePass(),callback=currentCallback(),passId=nextPass++;
  if(passes.length>=limits.passes||passStack.length>=limits.nesting){counters.passesDropped++;return {suppressed:true,epoch:captureEpoch,generation,id:passId};}
  const owner=ownerOf(args[0],target);
  if(offscreen&&!owner.classified)counters.unclassifiedOffscreenPasses++;
  if(!callback)counters.unassociatedPasses++;
  const window=offscreen===false&&object(args[0])?mainWindows.get(args[0]):undefined;
  const row={id:passId,callbackId:callback?.id??null,rafTimestampMs:callback?.row?.rafTimestampMs??null,
   parentPassId:parent?.id??null,contextGeneration:generation,startMs:now(),endMs:null,completed:false,interrupted:null,
   offscreen,owner,scene:entity(args[0]),camera:cameraReceipt(args[1]),target:target.receipt,
   draws:[],directCalls:0,startMark:null,endMark:null,
   drawMetadataExcluded:offscreen?null:'per-draw history belongs to existing-main-render-observer',
   mainAssociationWindow:offscreen===false&&mainAssociations.enabled?{start:window?.nextStart??0,
    limit:limits.mainChecksPerPass,checks:0,totalDirectCalls:0}:null};
  if(offscreen)row.startMark=mark(prefix+passId+':start:'+owner.label,row.startMs);
  passes.push(row);
  return {row,id:passId,epoch:captureEpoch,generation,suppressed:false,root:args[0]};
 }
 function finishPass(token,completed){
  if(!token||token.suppressed)return;
  const row=token.row;
  if(token.epoch!==captureEpoch||token.generation!==generation){row.interrupted='context-changed';return;}
  if(!recording){row.interrupted='capture-stopped';return;}
  row.endMs=now();row.completed=completed;
  if(row.mainAssociationWindow&&object(token.root)){
   const window=row.mainAssociationWindow,total=window.totalDirectCalls;
   mainWindows.set(token.root,{nextStart:total?(window.start+window.limit)%total:0});
  }
  if(row.startMs===null||row.endMs===null||row.endMs<row.startMs)counters.metadataFailures++;
  if(row.offscreen)row.endMark=mark(prefix+row.id+':end:'+row.owner.label,row.endMs);
 }
 function remove(stack,token){const index=stack.lastIndexOf(token);if(index>=0)stack.splice(index,1);}
 function inspectBindings(){
  if(!registeredBindings)return;
  for(const hook of hooks){
   const current=method(renderer,hook.method);
   if(current!==registeredBindings[hook.method]&&hook.bindingStable){
    hook.bindingStable=false;hook.reason='registered-binding-changed';counters.bindingChanges++;
   }
  }
 }
 function install(name,makeWrapper){
  const hook=hooks.find(entry=>entry.method===name);
  try{
   const descriptor=own(renderer,name),original=method(renderer,name);
   let declared=descriptor,parent=renderer;
   for(let depth=0;!declared&&object(parent)&&depth<64;depth++){parent=Object.getPrototypeOf(parent);declared=own(parent,name);}
   if(!original||declared&&(!('value' in declared)||declared.writable===false)){
    hook.status='failed';hook.reason='missing-accessor-or-nonwritable';return;
   }
   const wrapper=makeWrapper(original,hook);hook.wrapper=wrapper;
   Object.defineProperty(renderer,name,descriptor?{...descriptor,value:wrapper}:{value:wrapper,writable:true,configurable:true});
   if(own(renderer,name)?.value!==wrapper)throw new Error('Observer hook was not retained');
   hook.status='installed';
  }catch{hook.status='failed';hook.reason='hook-install-failed';fault('hook-install-'+name);}
 }
 function onHandoff(event){
  handoff.count++;
  if(handoff.received){fault('duplicate-renderer-handoff');return;}
  handoff.received=true;handoff.atMs=now();
  try{
   const detail=event.detail;renderer=read(detail,'renderer');world=read(detail,'scene');
   canvas=read(renderer,'domElement');handoff.sceneId=id(read(world,'id'));
   handoff.canvasId=typeof canvas?.id==='string'?canvas.id:null;
   if(!object(renderer)||!object(world)||!canvas||typeof canvas.addEventListener!=='function'){
    fault('invalid-renderer-handoff');return;
   }
   handoff.valid=true;
   install('render',(original,hook)=>function(...args){
    hook.forwardedCalls++;
    if(this!==renderer||!recording)return Reflect.apply(original,this,args);
    hook.observedCalls++;let token;
    try{token=beginPass(args);passStack.push(token);}catch{
     fault('render-entry-observation');token={suppressed:true,epoch:captureEpoch,generation,id:nextPass++};passStack.push(token);
    }
    const query=beginTimer(token);
    let completed=false;
    try{const result=Reflect.apply(original,this,args);completed=true;return result;}
    finally{try{endTimer(query,completed);finishPass(token,completed);}catch{fault('render-exit-observation');}finally{remove(passStack,token);}}
   });
   install('renderBufferDirect',(original,hook)=>function(...args){
    hook.forwardedCalls++;
    if(this!==renderer||!recording)return Reflect.apply(original,this,args);
    hook.observedCalls++;
    const token=activePass();
    if(!token||token.suppressed)return Reflect.apply(original,this,args);
    const pass=token.row;
    if(!pass.offscreen){
     counters.mainDirectDrawsExcluded++;
     const window=pass.mainAssociationWindow,index=window?window.totalDirectCalls++:0;
     const selected=window&&index>=window.start&&window.checks<window.limit;
     if(!selected){if(mainAssociations.enabled)mainAssociations.skippedCalls++;return Reflect.apply(original,this,args);}
     window.checks++;mainAssociations.checks++;
     let completed=false;
     try{const result=Reflect.apply(original,this,args);completed=true;return result;}
     finally{
      if(completed&&recording&&token.epoch===captureEpoch&&token.generation===generation)
       try{observeMainAssociation(token,args,now());}catch{mainAssociations.metadataFailures++;}
     }
    }
    counters.offscreenDirectDraws++;pass.directCalls++;
    if(pass.draws.length>=limits.drawsPerPass||retainedDraws>=limits.draws){counters.drawsDropped++;return Reflect.apply(original,this,args);}
    let row;
    try{row={index:pass.directCalls,startMs:now(),endMs:null,completed:false,interrupted:null,
     object:entity(args[4]),geometry:entity(args[2]),material:entity(args[3]),programRef:null,
     materialVersion:id(read(args[3],'version'))};pass.draws.push(row);retainedDraws++;}
    catch{fault('direct-entry-observation');}
    let completed=false;
    try{const result=Reflect.apply(original,this,args);completed=true;return result;}
    finally{try{
     if(row){
      if(token.epoch!==captureEpoch||token.generation!==generation)row.interrupted='context-changed';
      else if(!recording)row.interrupted='capture-stopped';
      else{
       row.endMs=now();row.completed=completed;
       if(row.startMs===null||row.endMs===null||row.endMs<row.startMs)counters.metadataFailures++;
       row.programRef=programReceipt(args[3],token.generation);
      }
     }
    }catch{fault('direct-exit-observation');}}
   });
   install('setAnimationLoop',(original,hook)=>function(...args){
    hook.forwardedCalls++;
    if(this!==renderer||typeof args[0]!=='function')return Reflect.apply(original,this,args);
    const callback=args[0];
    animationRegistered=true;registeredBindings=Object.fromEntries(hooks.map(entry=>[entry.method,method(renderer,entry.method)]));
    for(const entry of hooks)entry.registrationBinding=registeredBindings[entry.method]===entry.wrapper?'same':'wrapped-later';
    const wrapped=function(...callbackArgs){
     if(!recording)return Reflect.apply(callback,this,callbackArgs);
     hook.observedCalls++;counters.callbacksObserved++;
     let token;
     try{
      inspectBindings();
      const callbackId=nextCallback++;
      if(callbacks.length>=limits.callbacks||callbackStack.length>=limits.nesting){counters.callbacksDropped++;token={id:callbackId,epoch:captureEpoch,row:null};}
      else{
       const row={id:callbackId,rafTimestampMs:number(callbackArgs[0]),startMs:now(),endMs:null,
        completed:false,contextGeneration:generation,endContextGeneration:null,interrupted:null};
       callbacks.push(row);token={id:callbackId,epoch:captureEpoch,row};
      }
      callbackStack.push(token);
     }catch{fault('callback-entry-observation');}
     let completed=false;
     try{const result=Reflect.apply(callback,this,callbackArgs);completed=true;return result;}
     finally{try{
      if(token?.row){
       token.row.endContextGeneration=generation;
       if(!recording||token.epoch!==captureEpoch)token.row.interrupted='capture-stopped';
       else{token.row.endMs=now();token.row.completed=completed;inspectBindings();}
      }
     }catch{fault('callback-exit-observation');}finally{remove(callbackStack,token);}}
    };
    return Reflect.apply(original,this,[wrapped,...args.slice(1)]);
   });
   const changed=kind=>{
    generation++;
    if(!recording)return;
    if(kind==='lost')counters.contextLosses++;else counters.contextRestores++;
    if(timerEnabled&&gpu.status==='measuring'){gpu.status='context-interrupted';discard('context-interrupted',true);}
    if(contextEvents.length<limits.contextEvents)contextEvents.push({kind,contextGeneration:generation,atMs:now()});
    else counters.contextEventsDropped++;
   };
   canvas.addEventListener('webglcontextlost',()=>changed('lost'));
   canvas.addEventListener('webglcontextrestored',()=>changed('restored'));
  }catch{fault('handoff-observation');}
 }
 function marker(name,event){
  if(event.isTrusted!==true){counters.rejectedUntrustedMarkers++;return false;}
  if(markers.length>=limits.markers){counters.markersDropped++;return false;}
  markers.push({label:name,trusted:true,atMs:now()});return true;
 }
 function stop(reason='external-stop'){
  if(stopped)return;
  recording=false;stopped=true;stopAtMs=now();stopReason=typeof reason==='string'?reason.slice(0,96):'external-stop';
  stoppedGeneration=generation;
  stopTimer();
 }
 const onClick=event=>{
  if(started||stopped)return;
  try{
   const button=event.target?.closest?.('#ride-profile button');
   if(!button||!button.textContent?.startsWith('Start'))return;
   if(!marker('profile-start-click',event))return;
   started=true;recording=true;captureEpoch++;startedAtMs=markers.at(-1).atMs;startedGeneration=generation;
   inspectBindings();
  }catch{fault('trusted-start-observation');}
 };
 const onDown=event=>{
  if(!recording||keydownSeen||event.code!=='KeyW')return;
  if(marker('first-w-keydown',event)){keydownSeen=true;startTimer();}
 };
 const onUp=event=>{
  if(!recording||!keydownSeen||event.code!=='KeyW')return;
  if(marker('w-keyup',event))stop('trusted-W-keyup');
 };
 function snapshot(){
  const bindingStable=hooks.every(hook=>hook.bindingStable);
  const interrupted=passes.some(pass=>pass.interrupted||pass.endMs===null)||callbacks.some(callback=>callback.interrupted||callback.endMs===null);
  const coverage={handoffReady:handoff.valid&&handoff.count===1,
   wrappersInstalled:hooks.every(hook=>hook.status==='installed'),animationRegistered,bindingStable,
   callbackAssociationComplete:counters.callbacksDropped===0&&counters.unassociatedPasses===0,
   metadataComplete:counters.metadataFailures===0&&counters.missingProgramStates===0,
   recordsComplete:counters.passesDropped===0&&counters.drawsDropped===0&&counters.programsDropped===0&&
    counters.keysTruncated===0&&counters.markersDropped===0&&counters.contextEventsDropped===0&&!interrupted,
   ownerClassificationComplete:counters.unclassifiedOffscreenPasses===0,
   marksComplete:!timelineMarks||counters.marksFailed===0&&passes.filter(pass=>pass.offscreen).every(pass=>pass.startMark&&pass.endMark),
   complete:false};
  coverage.complete=Object.entries(coverage).every(([key,value])=>key==='complete'||value===true)&&
   counters.observerErrors===0&&counters.contextLosses===0&&counters.contextRestores===0;
  const result={version:1,diagnosticOnly:true,releaseAcceptance:false,url:location.href,
   timeOriginMs:number(performance.timeOrigin),viewport:[innerWidth,innerHeight,devicePixelRatio],
   started,stopped,recording,stopReason,startedAtMs,stopAtMs,captureEpoch,
   contextGeneration:stopped?stoppedGeneration:generation,startedGeneration,
   handoff:{...handoff},limits:{...limits},hooks:hooks.map(({wrapper,...hook})=>({...hook})),
   coverage,counters:{...counters},markers,contextEvents,callbacks,passes,programs,errors,mainAssociations,
   marks:{enabled:timelineMarks,prefix},
   ...(timerEnabled?{gpuTiming:{...gpu,scope:'Bounded native TIME_ELAPSED_EXT of outer render passes; not whole-frame latency or shader attribution.'}}:{}),
   limitations:[
    'Injected diagnostic overhead only; never acceptance evidence or GPU execution time.',
    'Original main-render interval/counter definitions, program receipts and performance gates remain unchanged; measured wall times include diagnostic overhead.',
    'Offscreen draw keys are existing JavaScript currentProgram associations, including reuse; no native GL query establishes use or completion.',
    'Main per-draw history is excluded; the existing application observer owns it.',
    'Optional main associations sample a rotating bounded draw window and retain only bounded capture-first-observed recipes; skips or a full dictionary do not establish complete main coverage.',
    'Callback IDs are collector ordinals, not accepted profile samples; only exact RAF/time associations are supported.',
    'Unclassified owners and dropped, truncated, interrupted or unavailable observations are explicit coverage gaps.',
    'Frame and pass wall times include observer overhead; nested scopes must not be added.',
   ]};
  return JSON.parse(JSON.stringify(result));
 }
 const api=Object.freeze({snapshot,stop});
 Object.defineProperty(window,globalName,{value:api,configurable:false,writable:false});
 window.addEventListener('belle-water-check',onHandoff);
 document.addEventListener('click',onClick,true);
 document.addEventListener('keydown',onDown,true);
 document.addEventListener('keyup',onUp,true);
 return api;
}
