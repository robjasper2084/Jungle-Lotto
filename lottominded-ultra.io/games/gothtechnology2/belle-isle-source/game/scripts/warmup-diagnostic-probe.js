/* Diagnostic only. Every intercepted GPU operation forwards exactly once. */
(()=>{
 const records=[],bridgePrepasses=[],cameraPreparations=[],errors=[],ids=new WeakMap(),limit=256,recordLimit=64,textureLimit=256,ownerLimit=8;
 const ownerRoots=new WeakMap(),textureOwners=new WeakMap();
 let sequence=0,current=null,lastContext=null;
 const id=value=>value&&(typeof value==='object'||typeof value==='function')?
  (ids.has(value)?ids.get(value):(ids.set(value,++sequence),sequence)):null;
 const observe=fn=>{try{return fn();}catch(error){if(errors.length<32)errors.push(String(error?.stack||error));return null;}};
 const arr=value=>value?.toArray?.()??null;
 const path=object=>{const nodes=[];for(let node=object;node;node=node.parent)nodes.push(`${node.type}:${node.name||''}#${node.id}`);return nodes.reverse().join('/');};
 const visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};
 const camera=view=>view?{id:id(view),position:arr(view.position),quaternion:arr(view.quaternion),projection:arr(view.projectionMatrix),layers:view.layers.mask}:null;
 const bounded=value=>typeof value==='string'?{value:value.slice(0,2048),truncated:value.length>2048}:null;
 const caller=()=>String(new Error('Diagnostic texture initialization caller').stack??'').slice(0,4096);
 function imageSource(value){
  if(!value||typeof value!=='object')return null;
  if(ArrayBuffer.isView(value)||value instanceof ArrayBuffer)return {id:id(value),byteLength:value.byteLength};
  return {id:id(value),width:value.width??null,height:value.height??null,depth:value.depth??null,
   naturalWidth:value.naturalWidth??null,naturalHeight:value.naturalHeight??null,nodeName:value.nodeName??null,
   src:bounded(value.currentSrc||value.src),byteLength:value.data?.byteLength??null};
 }
 function rememberTexture(state,texture){
  const key=id(texture);if(key===null)return null;
  if(!state.data.textureInventory[key]){
   if(Object.keys(state.data.textureInventory).length>=textureLimit){state.data.droppedTextureInventory++;return null;}
   const ownership=textureOwners.get(state.renderer)?.get(texture);
   state.data.textureInventory[key]={id:key,firstInitializationMs:performance.now(),uuid:texture.uuid??null,name:bounded(texture.name),version:texture.version??null,
    isRenderTargetTexture:!!texture.isRenderTargetTexture,sourceId:id(texture.source),image:imageSource(texture.image),
    owners:ownership?.owners.map(owner=>({...owner}))??[],droppedOwnerObservations:ownership?.dropped??0};
  }
  return key;
 }
 function retainTextureRow(data,key,value){
  if(data[key].length<textureLimit)data[key].push(value);else data[key==='textureInitializations'?'droppedTextureInitializations':'droppedTextureUploadEvents']++;
 }
 function lights(scene,view){const result=[];scene.traverse(object=>{
  if(object.isSpotLight||object.isDirectionalLight)result.push({id:id(object),sceneId:object.id,path:path(object),type:object.type,
   visible:object.visible,effectiveVisible:visible(object),cameraLayer:view?view.layers.test(object.layers):null,
   castShadow:object.castShadow,intensity:object.intensity,position:arr(object.position),matrixWorld:arr(object.matrixWorld),
   targetPath:object.target?path(object.target):null,targetPosition:arr(object.target?.position)});
 });return result;}
 function count(table,key,ms){const row=table[key]??={count:0,wallMs:0,maxMs:0};row.count++;row.wallMs+=ms;row.maxMs=Math.max(row.maxMs,ms);}
 function tail(data,item){
  if(data.operationTail.length===limit){data.operationTail[data.droppedOperationTail%limit]=item;data.droppedOperationTail++;}
  else data.operationTail.push(item);
 }
 function orderedTail(data){const i=data.droppedOperationTail%limit;return i?[...data.operationTail.slice(i),...data.operationTail.slice(0,i)]:data.operationTail.slice();}
 function snapshotLights(state,phase,edge,view){
  if(!view)return;
  state.data.lightSnapshots.push({phase,edge,atMs:performance.now(),actorVisible:state.rider.visible,camera:camera(view),lights:lights(state.scene,view)});
 }
 const P={
  labelTextureOwner(renderer,root,label){observe(()=>{
   ownerRoots.set(root,{renderer,assetUrl:bounded(label.assetUrl),caller:bounded(label.caller)});
  });},
  registerTextureOwners(renderer,root){observe(()=>{
   let inventory=textureOwners.get(renderer);if(!inventory){inventory=new WeakMap();textureOwners.set(renderer,inventory);}
   const label=ownerRoots.get(root),ownerRoot={id:id(root),registeredMs:performance.now(),path:bounded(path(root)),assetUrl:label?.renderer===renderer?label.assetUrl:null,
    caller:label?.renderer===renderer?label.caller:null,registration:'warmObjectTextures CPU material inventory'};
   root.traverse(object=>{
    const add=(texture,material,slot)=>{
     if(!texture?.isTexture)return;
     let row=inventory.get(texture);if(!row){row={owners:[],dropped:0};inventory.set(texture,row);}
     const owner={root:ownerRoot,object:id(object),objectPath:bounded(path(object)),material:id(material),
      materialName:bounded(material.name),slot};
     if(row.owners.some(value=>value.root.id===ownerRoot.id&&value.root.assetUrl?.value===ownerRoot.assetUrl?.value&&value.object===owner.object&&value.material===owner.material&&value.slot===slot))return;
     if(row.owners.length<ownerLimit)row.owners.push(owner);else row.dropped++;
    };
    for(const material of object.material?(Array.isArray(object.material)?object.material:[object.material]):[]){
     for(const [slot,value] of Object.entries(material))add(value,material,slot);
     for(const [name,uniform] of Object.entries(material.uniforms??{})){
      if(Array.isArray(uniform?.value))uniform.value.forEach((value,index)=>add(value,material,`uniforms.${name}[${index}]`));
      else add(uniform?.value,material,`uniforms.${name}`);
     }
    }
   });
  });},
  measure(name,fn,view){
   if(!current)return fn();
   const state=current,data=state.data,previous=data.phase,start=performance.now();data.phase=name;
   observe(()=>snapshotLights(state,name,'before',view));
   try{return fn();}finally{observe(()=>{count(data.phases,name,performance.now()-start);snapshotLights(state,name,'after',view);});data.phase=previous;}
  },
  async measureAsync(name,fn){
   if(!current)return fn();
   const data=current.data,previous=data.phase,start=performance.now();data.phase=name;
   try{return await fn();}finally{observe(()=>count(data.phases,name,performance.now()-start));data.phase=previous;}
  },
  fenceWindow(deadline){if(current)observe(()=>{
   const data=current.data;data.fences.push({deadlineMs:deadline,startedMs:deadline-3000,polls:[]});
  });},
  fenceDone(){if(current)observe(()=>{
   const fence=current.data.fences.at(-1);if(!fence)return;
   fence.finishedMs=performance.now();fence.wallMs=fence.finishedMs-fence.startedMs;
   fence.observedAfterDeadlineMs=Math.max(0,fence.finishedMs-fence.deadlineMs);
  });},
  async capture(args,fn,kind='draw'){
   const [renderer,scene,rider,x,z,view,full,authored]=args;
   if(current){
    if(kind==='draw'&&current.kind==='view'&&current.renderer===renderer&&current.scene===scene&&current.data.x===x&&current.data.z===z)
     return P.measureAsync('warmDraw',fn);
    const message='Concurrent diagnostic views cannot be safely attributed';if(errors.length<32)errors.push(message);throw Error(message);
   }
   if(kind==='carriedCamera'?cameraPreparations.length>=recordLimit:records.length+bridgePrepasses.length>=recordLimit){const message='Diagnostic view inventory limit exceeded';if(errors.length<32)errors.push(message);throw Error(message);}
   const rows=kind==='bridgePrepass'?bridgePrepasses:kind==='carriedCamera'?cameraPreparations:records;
   const data={index:rows.length+1,kind,x,z,fullLaunchDraw:!!full,forceAuthoredRoot:!!authored,
    shadowMapEnabled:renderer.shadowMap.enabled,entryCamera:camera(view),actor:{path:path(rider),visible:rider.visible},
    phase:kind==='bridgePrepass'?'bridgePrepass':kind==='carriedCamera'?'carriedCameraPreparation':'prepareView',phases:{},lightSnapshots:[],draws:{},drawTimings:{},materials:{},objects:{},targets:{},gl:{},programQueries:{},
    bindingRequests:{},bufferUploads:{},textureUploads:{},bonePalettes:{},mipmapRequests:{},fences:[],operationTail:[],droppedOperationTail:0,operationTailLimit:limit,
    textureInventory:{},textureInitializations:[],textureUploadEvents:[],textureAttributionLimit:textureLimit,
    droppedTextureInventory:0,droppedTextureInitializations:0,droppedTextureUploadEvents:0,
    startedMs:performance.now(),finishedMs:null,outcome:'running',programCountBefore:renderer.info?.programs?.length??null};
   rows.push(data);
   const state={data,kind,renderer,scene,rider,gl:renderer.getContext(),textureUnit:null,textures:new Map(),buffers:new Map(),vao:null,vaoObserved:false,program:undefined};
   current=state;lastContext=state.gl;
   const originalDirect=renderer.renderBufferDirect,originalRender=renderer.render,originalInit=renderer.initTexture;
   const initDescriptor=Object.getOwnPropertyDescriptor(renderer,'initTexture');let initInstalled=false,initializationSequence=0;
   function initTexture(...args){
    if(this!==renderer||current!==state)return originalInit.apply(this,args);
    const previous=state.activeTextureInitialization,start=performance.now();let row=null,returned=false;
    state.activeTextureInitialization=null;
    observe(()=>{
     row={id:++initializationSequence,phase:data.phase,atMs:start,texture:rememberTexture(state,args[0]),
      version:args[0]?.version??null,image:imageSource(args[0]?.image),caller:caller()};
     state.activeTextureInitialization=row;
    });
    try{const result=originalInit.apply(this,args);returned=true;return result;}
    finally{
     observe(()=>{if(row){const end=performance.now();retainTextureRow(data,'textureInitializations',{...row,endMs:end,wallMs:end-start,returned});}});
     state.activeTextureInitialization=previous;
    }
   }
   function direct(view,drawScene,geometry,material,object,group){
    const start=performance.now(),previousDraw=state.activeDraw;
    state.activeDraw={object:id(object),material:id(material),geometry:geometry.id,side:material.side};
    observe(()=>{
     const target=renderer.getRenderTarget(),type=drawScene===null?'shadow-depth':target?'offscreen-color':'screen-color';
     const key=data.phase+'/'+type,row=data.draws[key]??={calls:0,materials:{},targets:{}};
     const materialId=id(material),objectId=id(object);row.calls++;
     row.materials[materialId]=(row.materials[materialId]||0)+1;const targetId=target?id(target):'screen';row.targets[targetId]=(row.targets[targetId]||0)+1;
     const destination=data.targets[targetId]??={id:targetId,states:[]};
     const dimensions={width:target?.width??renderer.domElement?.width??null,height:target?.height??renderer.domElement?.height??null,
      samples:target?.samples??null,texture:target?id(target.texture):null};
     const last=destination.states.at(-1);
     if(!last||Object.keys(dimensions).some(key=>dimensions[key]!==last[key]))destination.states.push({...dimensions,phase:data.phase,atMs:performance.now()});
     data.materials[materialId]??={id:materialId,sceneId:material.id,name:material.name,type:material.type,transparent:material.transparent,transmission:material.transmission??null,firstObservedSide:material.side};
     data.objects[objectId]??={id:objectId,sceneId:object.id,path:path(object),type:object.type};
     tail(data,{name:'renderBufferDirect',phase:data.phase,atMs:performance.now(),object:objectId,material:materialId,materialSide:material.side,geometry:geometry.id,target:targetId,
      range:{start:geometry.drawRange.start,count:Number.isFinite(geometry.drawRange.count)?geometry.drawRange.count:'Infinity'},
      group:group?{start:group.start,count:group.count,materialIndex:group.materialIndex}:null});
    });
    let completed=false;
    try{const result=originalDirect.call(this,view,drawScene,geometry,material,object,group);completed=true;return result;}
    finally{
     observe(()=>{
      count(data.drawTimings,data.phase+'/'+id(material)+'/side:'+material.side,performance.now()-start);
      // Inspect only Three's existing JavaScript receipt after its original draw.
      // Do not invoke reflection, query the driver, or collect new program keys.
      const wrapper=completed?renderer.properties?.get(material)?.currentProgram:null;
      if(wrapper?.program){const row=data.materials[id(material)];row.programs??={};row.programs[id(wrapper.program)]={
       name:wrapper.name??null,cacheKey:typeof wrapper.cacheKey==='string'?wrapper.cacheKey.slice(0,2048):null,
       cacheKeyTruncated:typeof wrapper.cacheKey==='string'&&wrapper.cacheKey.length>2048};}
      // Relate an actual skinned draw to Three's existing texture receipt.
      // Never initialize a missing texture or query the driver to fill a gap.
      const skeleton=completed&&object.isSkinnedMesh?object.skeleton:null,texture=skeleton?.boneTexture;
      if(texture){
       const properties=renderer.properties?.has?.(texture)?renderer.properties.get(texture):null;
       const gpuTexture=properties?.__webglTexture? id(properties.__webglTexture):null;
       const key=id(skeleton)+'/'+id(texture)+'/'+(gpuTexture??'unobserved');
       const row=data.bonePalettes[key]??={skeleton:id(skeleton),texture:id(texture),gpuTexture,
        gpuHandleObserved:gpuTexture!==null,width:texture.image?.width??null,height:texture.image?.height??null,
        sourceBytes:ArrayBuffer.isView(texture.image?.data)?texture.image.data.byteLength:null,
        objects:{},phases:{},firstTextureVersion:texture.version??null,lastTextureVersion:null,lastUploadedVersion:null};
       const objectId=id(object);row.objects[objectId]=(row.objects[objectId]||0)+1;row.phases[data.phase]=(row.phases[data.phase]||0)+1;
       row.lastTextureVersion=texture.version??null;row.lastUploadedVersion=properties?.__version??null;
      }
     });
     state.activeDraw=previousDraw;
    }
   }
   function render(...args){
    const target=renderer.getRenderTarget(),start=performance.now(),phase=data.phase;
    try{return originalRender.apply(this,args);}finally{observe(()=>{
     count(data.phases,phase+'/'+(target?'offscreenRendererCall':'screenRendererCall'),performance.now()-start);
    });}
   }
   renderer.renderBufferDirect=direct;renderer.render=render;
   if(typeof originalInit==='function')observe(()=>{
    Object.defineProperty(renderer,'initTexture',{configurable:true,writable:true,enumerable:true,...initDescriptor,value:initTexture});initInstalled=true;
   });
   try{const result=await fn();data.outcome='complete';return result;}
   catch(error){data.outcome='failed';data.error=String(error?.stack||error);throw error;}
   finally{
    if(renderer.renderBufferDirect===direct)renderer.renderBufferDirect=originalDirect;else errors.push('renderBufferDirect owner changed');
    if(renderer.render===render)renderer.render=originalRender;else errors.push('render owner changed');
    if(initInstalled){
     if(renderer.initTexture===initTexture)observe(()=>{if(initDescriptor)Object.defineProperty(renderer,'initTexture',initDescriptor);else delete renderer.initTexture;});
     else errors.push('initTexture owner changed');
    }
    data.finishedMs=performance.now();data.programCountAfter=renderer.info?.programs?.length??null;current=null;
   }
  },
  backendAfterCapture(){
   if(current)return {unavailable:'capture-active'};
   if(!lastContext)return {unavailable:'no-warmup-game-context'};
   const gl=lastContext;
   if(gl.isContextLost())return {contextLost:true,renderer:null};
   const extension=gl.getExtension('WEBGL_debug_renderer_info');
   return {contextLost:false,renderer:String(gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL??gl.RENDERER))};
  },
  snapshot(){return {diagnosticOnly:true,releaseAcceptance:false,active:!!current,errors:[...errors],recordLimit,
   scope:'CPU/wall durations with instrumentation overhead. Nested timings overlap; they are not GPU execution time. Light snapshots show scene eligibility, not Three internal selection. Bindings are observed requests, not verified driver state. Texture sourceBytes measure available CPU typed-array payload after explicit offsets, an upper availability bound rather than GPU transfer bytes or unpack layout. Bone associations read existing Three receipts after actual draws. Texture inventory snapshots CPU material references at first observed initialization; later labels never backfill earlier ownership and nested roots do not inherit pack labels. Caller stacks may be minified. Upload events without an active initTexture call remain explicitly unattributed. Work queued before a capture is not attributed. A separate bridgePrepasses receipt observes the existing world selection, actor staging and early native pipeline submission, not GPU completion. Its actor is the original hero reference; staged actors are described by draw object paths. It never counts as a prepared view. The separately bounded cameraPreparations receipt covers only the original covered software OneWheel carried-camera preparation. Scratch target create/bind measurements and framebuffer summaries observe original CPU requests, not actual GPU execution or retirement. No additional synchronization. Owner metadata and operation/event tails are bounded with dropped counts. No extra GL query or draw during capture.',
   records:records.map(data=>({...data,operationTail:orderedTail(data)})),bridgePrepasses:bridgePrepasses.map(data=>({...data,operationTail:orderedTail(data)})),cameraPreparations:cameraPreparations.map(data=>({...data,operationTail:orderedTail(data)}))};},
 };
 window.__belleWarmupProbe=P;
 const proto=WebGL2RenderingContext.prototype;
 const detailed=new Set(['generateMipmap','texImage2D','texSubImage2D','texStorage2D','texImage3D','texSubImage3D','texStorage3D',
  'compressedTexImage2D','compressedTexSubImage2D','bindTexture','activeTexture','bufferData','bufferSubData','bindBuffer','bindVertexArray',
  'createFramebuffer','deleteFramebuffer','bindFramebuffer','createRenderbuffer','deleteRenderbuffer','bindRenderbuffer',
  'renderbufferStorage','renderbufferStorageMultisample','framebufferTexture2D','framebufferTextureLayer','framebufferRenderbuffer','blitFramebuffer','useProgram','linkProgram','getProgramParameter','fenceSync','flush','clientWaitSync','deleteSync']);
 const methods=new Set([...detailed,'getActiveUniform','getUniformLocation','getActiveAttrib','getAttribLocation','drawArrays','drawElements',
  'drawArraysInstanced','drawElementsInstanced','clear','getProgramInfoLog','getShaderInfoLog','compileShader','shaderSource','attachShader','detachShader']);
 const textureUploadMethods=new Set(['texImage2D','texSubImage2D','texImage3D','texSubImage3D','compressedTexImage2D','compressedTexSubImage2D']);
 const summarize=args=>args.map(value=>typeof value==='number'||typeof value==='boolean'||value==null?value:
  typeof value==='string'?{stringLength:value.length}:ArrayBuffer.isView(value)||value instanceof ArrayBuffer?{byteLength:value.byteLength}:{handle:id(value)});
 // Cube faces share one TEXTURE_CUBE_MAP binding. Unknown targets never borrow
 // a known texture; omitted/cached bindings remain explicitly unobserved.
 const textureTarget=target=>Number.isInteger(target)?target>=34069&&target<=34074?34067:[3553,34067,32879,35866].includes(target)?target:null:null;
 function textureSourceBytes(name,args){
  const index={texImage2D:8,texSubImage2D:8,texImage3D:9,texSubImage3D:10,compressedTexImage2D:6,compressedTexSubImage2D:7}[name];
  const payload=args[index];
  // DOM sources, null allocations and numeric PBO offsets have no observable
  // typed-array payload size. Do not invent dimensions or unpack state.
  if(!ArrayBuffer.isView(payload))return null;
  const stride=payload.BYTES_PER_ELEMENT??1,offset=args[index+1]??0;
  const length=name.startsWith('compressed')?(args[index+2]??0):0;
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<0)return null;
  const available=payload.byteLength-offset*stride,bytes=length?length*stride:available;
  return available>=0&&bytes<=available?bytes:null;
 }
 function binding(state,name,args,returned){
  const data=state.data,handle=value=>value===null?null:id(value);let key,previous,next;
  if(name==='activeTexture'){key='texture-unit';previous=state.textureUnit;next=args[0];if(returned)state.textureUnit=next;}
  else if(name==='bindTexture'){key=`texture:${state.textureUnit??'unobserved'}:${args[0]}`;previous=state.textures.get(key);next=handle(args[1]);if(returned)state.textures.set(key,next);}
  else if(name==='bindVertexArray'){key='vao';previous=state.vaoObserved?state.vao:undefined;next=handle(args[0]);if(returned){state.vao=next;state.vaoObserved=true;}}
  else if(name==='bindBuffer'){key=`buffer:${args[0]}${args[0]===34963?':vao:'+(state.vaoObserved?String(state.vao):'unobserved'):''}`;previous=state.buffers.get(key);next=handle(args[1]);if(returned)state.buffers.set(key,next);}
  else if(name==='useProgram'){key='program';previous=state.program;next=handle(args[0]);if(returned)state.program=next;}
  if(key!==undefined){const row=data.bindingRequests[name]??={count:0,sameObservedRequest:0};row.count++;if(returned&&previous!==undefined&&previous===next)row.sameObservedRequest++;return {key,previous:previous??null,next,previousObserved:previous!==undefined};}
  if(name==='generateMipmap'){key=`texture:${state.textureUnit??'unobserved'}:${args[0]}`;const known=state.textures.has(key),texture=state.textures.get(key)??null;const row=data.mipmapRequests[`${key}:${known?String(texture):'unobserved'}`]??={count:0};row.count++;return {key,texture,observedBindingRequest:known};}
  if(textureUploadMethods.has(name)){
   const target=textureTarget(args[0]);key=`texture:${state.textureUnit??'unobserved'}:${target??'unrecognized'}`;
   const known=state.textureUnit!==null&&target!==null&&state.textures.has(key),texture=known?state.textures.get(key):null;
   const bytes=textureSourceBytes(name,args),aggregate=`${data.phase}/${name}/${key}/${known?String(texture):'unobserved'}`;
   const row=data.textureUploads[aggregate]??={phase:data.phase,operation:name,key,texture,observedBindingRequest:known,
    calls:0,returnedCalls:0,sourceBytes:0,unknownSourceSizeCalls:0,objects:{}};
   row.calls++;if(returned)row.returnedCalls++;if(bytes===null)row.unknownSourceSizeCalls++;else row.sourceBytes+=bytes;
   if(state.activeDraw)row.objects[state.activeDraw.object]=(row.objects[state.activeDraw.object]||0)+1;
   return {key,texture,observedBindingRequest:known,sourceBytes:bytes};
  }
  if(name==='bufferData'||name==='bufferSubData'){
   key=`buffer:${args[0]}${args[0]===34963?':vao:'+(state.vaoObserved?String(state.vao):'unobserved'):''}`;
   const payload=args[name==='bufferData'?1:2],elementBytes=payload?.BYTES_PER_ELEMENT??1;
   const bytes=typeof payload==='number'?payload:ArrayBuffer.isView(payload)||payload instanceof ArrayBuffer?
    (args[4]?args[4]*elementBytes:payload.byteLength-(args[3]??0)*elementBytes):null;
   const buffer=state.buffers.get(key)??null,row=data.bufferUploads[`${data.phase}/${name}/${key}/${buffer}`]??={calls:0,requestedBytes:0,unknownSizeCalls:0};
   row.calls++;if(Number.isFinite(bytes)&&bytes>=0)row.requestedBytes+=bytes;else row.unknownSizeCalls++;
   return {key,buffer,observedBindingRequest:state.buffers.has(key),requestedBytes:bytes};
  }
 }
 for(const name of methods){
  const descriptor=Object.getOwnPropertyDescriptor(proto,name),original=proto[name];
  if(typeof original!=='function')continue;
  const wrapped=function(...args){
   const state=current;if(!state||this!==state.gl)return original.apply(this,args);
   const data=state.data,phase=data.phase,start=performance.now();let result,returned=false;
   try{result=original.apply(this,args);returned=true;return result;}
   finally{observe(()=>{
    const end=performance.now(),request=binding(state,name,args,returned);count(data.gl,phase+'/'+name,end-start);
    if(detailed.has(name)||end-start>=1)tail(data,{name,phase,atMs:start,endMs:end,wallMs:end-start,args:summarize(args),draw:state.activeDraw??null,binding:request,returned,result:typeof result==='number'||typeof result==='boolean'?result:null});
    if(textureUploadMethods.has(name)){
     const initialization=state.activeTextureInitialization;
     retainTextureRow(data,'textureUploadEvents',{name,phase,atMs:start,endMs:end,wallMs:end-start,returned,
      attribution:initialization?'initTexture':'unattributed',initialization:initialization?.id??null,texture:initialization?.texture??null,
      binding:{key:request.key,handle:request.texture,observedBindingRequest:request.observedBindingRequest},sourceBytes:request.sourceBytes,
      source:args.filter(value=>value&&typeof value==='object').map(imageSource),draw:state.activeDraw??null});
    }
    if(name==='getProgramParameter'){const key=id(args[0])+'/'+args[1],row=data.programQueries[key]??={calls:0,last:null};row.calls++;row.last=typeof result==='number'||typeof result==='boolean'?result:null;}
    const fence=data.fences.at(-1);
    if(name==='clientWaitSync'&&fence)fence.polls.push({startMs:start,endMs:end,state:typeof result==='number'?result:null,sync:id(args[0]),flags:args[1],timeout:args[2],afterDeadlineMs:Math.max(0,end-fence.deadlineMs)});
    if(name==='fenceSync'&&fence){fence.issuedMs=end;fence.sync=id(result);}
   });}
  };
  observe(()=>Object.defineProperty(proto,name,{configurable:true,writable:true,...descriptor,value:wrapped}));
 }
})();
