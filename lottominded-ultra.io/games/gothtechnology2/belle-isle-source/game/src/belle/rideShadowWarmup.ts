import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,Frustum,Group,Matrix4,
 type Camera,type DirectionalLight,type Material,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {createWarmupSubmissionTrace,warmupMaterialId} from './warmupSubmissionTrace.ts';
import {findWarmupTextureOwners} from './warmupBindingEvidence.mjs';
import {capturePreparationSpotlights} from './spotlightPreparation.ts';
import {VehicleReadinessError,vehicleReadinessError} from './vehicleReadiness.ts';

export type RideWarmupPose={x:number;y:number;z:number;heading:number};
/** Preparation-only transform of the original authored root, not a clone or
 * physics teleport. Restore even explicitly frozen descendant matrices. */
export async function withRideWarmupPose<T>(rider:Object3D,pose:RideWarmupPose,work:()=>Promise<T>):Promise<T>{
 const position=rider.position.clone(),rotation=rider.rotation.clone(),quaternion=rider.quaternion.clone();
 const states:{object:Object3D;matrix:Object3D['matrix'];world:Object3D['matrixWorld'];auto:boolean;dirty:boolean}[]=[];
 rider.traverse(object=>states.push({object,matrix:object.matrix.clone(),world:object.matrixWorld.clone(),auto:object.matrixWorldAutoUpdate,dirty:object.matrixWorldNeedsUpdate}));
 try{
  for(const {object} of states)object.matrixWorldAutoUpdate=true;
  rider.position.set(pose.x,pose.y,pose.z);rider.rotation.set(0,pose.heading,0,'YXZ');rider.updateMatrix();rider.updateMatrixWorld(true);
  return await work();
 }finally{
  rider.position.copy(position);rider.rotation.copy(rotation);rider.quaternion.copy(quaternion);
  for(const state of states){state.object.matrix.copy(state.matrix);state.object.matrixWorld.copy(state.world);state.object.matrixWorldAutoUpdate=state.auto;state.object.matrixWorldNeedsUpdate=state.dirty;}
 }
}

type LaunchVariant={id:number|null;name:string|null;key:string|null;keyLength:number;state:string;polls:number;pollMs:number;linkMs:number;reflectionMs:number};
type LaunchEvidence={stage:string;passed:boolean;elapsedMs:number;drawables:number;existing:number;newPrograms:number;remaining:number;
 selectionMs:number;submissionMs:number;flushMs:number;pollMs:number;waitMs:number;linkMs:number;reflectionMs:number;omitted:number;variants:LaunchVariant[]};
// A failed launch must not turn an unfinished GL program into a verified one
// merely because Three still has its handle on the next invocation.
const unfinishedLaunchPrograms=new WeakSet<WebGLProgram>();
type LaunchProgramIdentity={program:WebGLProgram;getUniforms():unknown};
type LaunchProgramReceipt={handle:WebGLProgram;reflect:LaunchProgramIdentity['getUniforms']};
// These receipts are scoped to one warmup transaction, never material names,
// shader-key guesses or a later gameplay/context lifetime.
function exactLaunchReceipt(entry:LaunchProgramIdentity,receipt:LaunchProgramReceipt|undefined){
 return !!receipt&&entry.program===receipt.handle&&entry.getUniforms===receipt.reflect;
}

/** Prepare actual visible variants, retain the original deadline and fence.
 * Time the CPU operations separately; none of these timings is GPU duration. */
export async function prepareLaunchColorPrograms(renderer:WebGLRenderer,scene:Scene,camera:Camera,gl:WebGL2RenderingContext,
 options:{clock?:()=>number;report?:(evidence:LaunchEvidence)=>void}={}){
 const verified=new Map<LaunchProgramIdentity,LaunchProgramReceipt>();
 const entries=renderer.info?.programs;
 if(typeof renderer.compile!=='function'||!entries)return verified;
 if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Launch color preparation lost its WebGL context');
 const extension=gl.getExtension('KHR_parallel_shader_compile');
 if(!extension)return verified;
 const now=options.clock??(()=>performance.now()),started=now(),deadline=started+3000;
 const data:LaunchEvidence={stage:'selection',passed:false,elapsedMs:0,drawables:0,existing:entries.length,newPrograms:0,remaining:0,
  selectionMs:0,submissionMs:0,flushMs:0,pollMs:0,waitMs:0,linkMs:0,reflectionMs:0,omitted:0,variants:[]};
 const check=()=>{
  if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Launch color preparation lost its WebGL context');
  if(now()>=deadline)throw new VehicleReadinessError('SHADER_PREPARATION_TIMEOUT','Launch color shader preparation exceeded its bounded deadline at '+data.stage);
 };
 const time=<T>(field:'selectionMs'|'submissionMs'|'flushMs'|'pollMs'|'linkMs'|'reflectionMs',work:()=>T):T=>{
  const before=now();try{return work();}finally{data[field]+=Math.max(0,now()-before);}
 };
 const existing=new Set(entries.map(entry=>entry.program));
 const pending=new Map<WebGLProgram,{entry:(typeof entries)[number];row:LaunchVariant}>();
 const collect=()=>{
  for(const entry of renderer.info.programs??[]){
   const handle=entry.program as WebGLProgram;if(!handle)continue;
   if(!existing.has(handle)&&!unfinishedLaunchPrograms.has(handle)){unfinishedLaunchPrograms.add(handle);data.newPrograms++;}
   if(!unfinishedLaunchPrograms.has(handle)||pending.has(handle))continue;
   const identity=entry as typeof entry&{id?:number;name?:string;cacheKey?:string};
   const key=typeof identity.cacheKey==='string'?identity.cacheKey:'';
   const row:LaunchVariant={id:identity.id??null,name:identity.name??null,key:key?key.slice(0,768):null,keyLength:key.length,state:'pending',polls:0,pollMs:0,linkMs:0,reflectionMs:0};
   pending.set(handle,{entry,row});data.variants.push(row);
  }
 };
 try{
  const drawables:Object3D[]=[];
  time('selectionMs',()=>{
   if(scene.matrixWorldAutoUpdate)scene.updateMatrixWorld();
   if(camera.parent===null&&camera.matrixWorldAutoUpdate)camera.updateMatrixWorld();
   const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   scene.traverseVisible(object=>{
    const candidate=object as Object3D&{isMesh?:boolean;isLine?:boolean;isPoints?:boolean;isSprite?:boolean;material?:Material|Material[]};
    if(!candidate.layers.test(camera.layers)||!candidate.material)return;
    if(!(candidate.isMesh||candidate.isLine||candidate.isPoints||candidate.isSprite))return;
    if(candidate.frustumCulled&&!candidate.isSprite&&!frustum.intersectsObject(candidate))return;
    if(Array.isArray(candidate.material)?!candidate.material.some(material=>material.visible):!candidate.material.visible)return;
    drawables.push(candidate);
   });
  });
  data.drawables=drawables.length;collect();check();
  if(drawables.length){
   const root=new Group();root.traverse=callback=>{for(const object of drawables)callback(object);};
   data.stage='compile submission';
   try{time('submissionMs',()=>renderer.compile(root,camera,scene));}finally{collect();}
   check();
  }
  if(pending.size){
   data.stage='flush';time('flushMs',()=>gl.flush());check();
   while(pending.size){
    data.stage='completion polling';check();
    for(const [handle,{entry,row}] of pending){
     data.stage='completion polling';check();
     const reflect=entry.getUniforms;
     const checkIdentity=()=>{
      check();
      if(entry.program!==handle||entry.getUniforms!==reflect)throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Launch program identity changed during preparation');
     };
     checkIdentity();
     const p=now();row.polls++;
     let complete:boolean;
     try{complete=!!time('pollMs',()=>gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR));}
     finally{row.pollMs+=Math.max(0,now()-p);}
     if(complete)row.state='complete';
     checkIdentity();
     if(!complete)continue;
     data.stage='link validation';const l=now();
     try{
      if(!time('linkMs',()=>gl.getProgramParameter(handle,gl.LINK_STATUS)))throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Launch color shader link failed: '+gl.getProgramInfoLog(handle));
      row.state='linked';
     }finally{row.linkMs+=Math.max(0,now()-l);}
     checkIdentity();
     data.stage='uniform reflection';const r=now();
     try{time('reflectionMs',()=>reflect.call(entry));row.state='reflected';}finally{row.reflectionMs+=Math.max(0,now()-r);}
     checkIdentity();
     verified.set(entry,{handle,reflect});
     unfinishedLaunchPrograms.delete(handle);pending.delete(handle);
    }
    if(pending.size){
     data.stage='completion wait';const w=now();
     try{await new Promise<void>(resolve=>setTimeout(resolve,10));}finally{data.waitMs+=Math.max(0,now()-w);}
     check();
    }
   }
  }
  data.stage='complete';data.passed=true;
 }finally{
  data.elapsedMs=Math.max(0,now()-started);data.remaining=pending.size;
  data.variants.sort((a,b)=>Number(b.state!=='reflected')-Number(a.state!=='reflected')||(b.pollMs+b.linkMs+b.reflectionMs)-(a.pollMs+a.linkMs+a.reflectionMs));
  data.omitted=Math.max(0,data.variants.length-128);data.variants=data.variants.slice(0,128);
  try{options.report?.(data);}catch{/* diagnostics cannot grant or revoke readiness */}
 }
 return verified;
}

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,verifyDrawPrograms=false){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 if(gl.isContextLost()){if(verifyDrawPrograms||fullLaunchDraw)throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context');return;}
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView)return;
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 const target=light?new WebGLRenderTarget(1,1):undefined;
 const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
 const scissorTest=launchView?renderer.getScissorTest():false;
 const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
 // Observe actual color/depth program handles, including reused programs.
 // This is limited to the preparation draw, never the gameplay render loop.
 type Program={program:WebGLProgram;getUniforms():unknown;id?:number;cacheKey?:string};
 type GrassVariant={programId:number|null;cacheKeyTail:string|null;instanceColor:boolean;instances:number;
  receiveShadow:boolean;castShadow:boolean;side:number;completion:boolean|null;linked:boolean|null};
 const programs=new Set<Program>(),riderObjects=new Set<Object3D>();let riderProgram=false;
 // The existing full native launch views already submit the original pool.
 // Inspect only that real color draw; never synthesize a grass material or
 // change its instance count, visibility, weather, geometry or shader code.
 const observeGrass=verifyDrawPrograms||(fullLaunchDraw&&typeof renderer.properties?.get==='function');
 const grassVariants=new Map<WebGLProgram,GrassVariant>();
 let launchReceipts=new Map<LaunchProgramIdentity,LaunchProgramReceipt>();
 let contextChanged=false;
 const onContextChange=()=>{contextChanged=true;launchReceipts.clear();};
 const canvas=renderer.domElement;
 // Without a lifetime observer, retain the complete original post-draw checks.
 const trackLaunchContext=fullLaunchDraw&&observeGrass&&typeof canvas?.addEventListener==='function'&&typeof canvas?.removeEventListener==='function';
 let grassDraws=0,missingGrassProgram=false;
 const strict=()=>verifyDrawPrograms||grassDraws>0;
 const grassEvidence=()=>JSON.stringify({draws:grassDraws,missingProgram:missingGrassProgram,variants:[...grassVariants.values()]});
 if(verifyDrawPrograms)rider.traverse(object=>riderObjects.add(object));
 const submit:WebGLRenderer['renderBufferDirect']=function(view,drawScene,geometry,material,object,group){
  const instance=object as Object3D&{isInstancedMesh?:boolean;count?:number;instanceColor?:unknown};
  const grass=observeGrass&&drawScene!==null&&material.name==='Shore bank grass'&&instance.isInstancedMesh===true&&(instance.count??0)>0;
  if(observeGrass&&gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context before direct draw');
  const work=()=>draw.call(renderer,view,drawScene,geometry,material,object,group);
  const observedWork=()=>grass&&trace?trace.grassDraw(work):work();
  if(trace)trace.materialDraw({objectId:object.id,object:object.name,materialId:warmupMaterialId(material),material:material.name,
   materialType:material.type,pass:drawScene===null?'depth':'color'},observedWork);
  else observedWork();
  if(!verifyDrawPrograms&&!grass)return;
  const entry=(renderer.properties.get(material) as {currentProgram?:Program}).currentProgram;
  if(entry?.program){programs.add(entry);if(riderObjects.has(object)&&drawScene!==null)riderProgram=true;}
  if(grass){
   grassDraws++;
   if(!entry?.program){missingGrassProgram=true;return;}
   if(!grassVariants.has(entry.program))grassVariants.set(entry.program,{programId:entry.id??null,
    cacheKeyTail:typeof entry.cacheKey==='string'?entry.cacheKey.slice(-160):null,instanceColor:!!instance.instanceColor,
    instances:instance.count!,receiveShadow:object.receiveShadow,castShadow:object.castShadow,side:material.side,completion:null,linked:null});
  }
 };
 const offset=light?new Vector3(x-light.target.position.x,0,z-light.target.position.z):undefined;
 if(light&&offset){
  light.position.add(offset);light.target.position.add(offset);
  light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
 }
 rider.visible=true;
 // Observe all original lights, including zero-intensity and hidden ones.
 // Do not change scene visibility, light intensity or shader selection.
 const spotlightSamples:{stage:string;state:ReturnType<typeof capturePreparationSpotlights>|null}[]=[];
 const recordSpotlights=(stage:string)=>{
  if(!launchView||typeof gl.bindFramebuffer!=='function')return;
  try{spotlightSamples.push({stage,state:capturePreparationSpotlights(scene,launchView)});}
  catch{spotlightSamples.push({stage,state:null});}
 };
 recordSpotlights('before-depth');
 // Only strict preparation, never the ordinary gameplay loop. A real WebGL2
 // context supports framebuffer binding; minimal test doubles need not.
 const trace=observeGrass&&typeof gl.bindFramebuffer==='function'?createWarmupSubmissionTrace(gl):undefined;
 const phase=<T>(name:string,work:()=>T,checkpoint=false)=>trace?trace.phase(name,work,checkpoint):work();
 let finalFence:{elapsedMs:number;deadlineMs:number;pending:boolean;completed:number}|null=null;
 // Checkpoint before binding the scratch target, then after the initial
 // depth pass. Both are diagnostic-only: the original final fence still
 // decides readiness. No extra flush, wait loop or deadline extension.
 let precedingCheckpoint:WebGLSync|null=null,depthCheckpoint:WebGLSync|null=null;
 const checkpoint=()=>{try{return gl.isContextLost()?null:gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);}catch{return null;}};
 const checkpointStatus=(sync:WebGLSync|null)=>{
  if(!sync)return 'unavailable';
  try{
   if(gl.isContextLost())return 'context-lost';
   const status=gl.clientWaitSync(sync,0,0);
   return status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED?'retired':status===gl.TIMEOUT_EXPIRED?'pending':'unknown';
  }catch{return 'unknown';}
 };
 try{
 if(trackLaunchContext){
  canvas.addEventListener('webglcontextlost',onContextChange);
  canvas.addEventListener('webglcontextrestored',onContextChange);
 }
 try{
  if(target){
   renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
    // Three r185 passes a null scene for a depth draw. Submit only the first
    // triangle so the driver prepares the actual vertex and depth pipeline.
    if(drawScene!==null)return;
    const {start,count}=geometry.drawRange;
    geometry.setDrawRange(start,Math.min(count,3));
    try{submit.call(this,view,drawScene,geometry,material,object,group);}
    finally{geometry.setDrawRange(start,count);}
   };
   if(observeGrass&&launchView)precedingCheckpoint=checkpoint();
   phase('depth-target-bind',()=>renderer.setRenderTarget(target));
   phase('depth-render',()=>renderer.render(scene,camera));
   if(observeGrass&&launchView)depthCheckpoint=checkpoint();
  }
  if(observeGrass&&gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context before the launch draw');
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   renderer.renderBufferDirect=observeGrass?submit:draw;
   phase('launch-target-bind',()=>{
    renderer.setRenderTarget(null);
    if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
    renderer.setScissorTest(!fullLaunchDraw);
   },true);
   recordSpotlights('before-color-preparation');
   if(fullLaunchDraw&&observeGrass){
    const verified=await prepareLaunchColorPrograms(renderer,scene,launchView,gl,{report:data=>console.info('[Belle launch color preparation] '+JSON.stringify({x,z,...data}))});
    if(contextChanged||gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Launch color preparation changed WebGL context');
    if(trackLaunchContext&&renderer.getContext()===gl)launchReceipts=verified;
   }
   recordSpotlights('before-color-draw');
   phase('launch-render',()=>renderer.render(scene,launchView),true);
   if(observeGrass&&gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context during the launch draw');
  }
 }finally{
  recordSpotlights('view-exit');
  if(spotlightSamples.length)try{console.info('[Belle warmup spotlights] '+JSON.stringify({x,z,fullLaunchDraw,verifyDrawPrograms,samples:spotlightSamples}));}
  catch{/* observation never changes readiness */}
  renderer.renderBufferDirect=draw;rider.visible=visible;
  if(light&&offset){
   light.position.sub(offset);light.target.position.sub(offset);light.shadow.autoUpdate=autoUpdate!;
   renderer.shadowMap.needsUpdate=true;
  }
  // The game guard owns recovery of a dead canvas; do not bind more GL
  // targets into a lost context. CPU-side model and light state is restored.
  if(!observeGrass||!gl.isContextLost()){
   phase('restore-target',()=>{
    renderer.setRenderTarget(previousTarget,cube,mip);
    if(previousScissor){renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);}
   },true);
  }
  if(target)phase('scratch-disposal',()=>target.dispose(),true);
  trace?.detach();
 }
 // A driver can return from the warmup with uploads still queued. Let the
 // loading screen paint until those commands retire before accepting input.
 const gate=new GpuFrameGate(gl);
 const deadline=performance.now()+3000;
 let readinessStage:'fence'|'program'='fence';
 try{
  phase('final-fence-submit',()=>gate.submitted());
  while(!phase('final-fence-poll',()=>gate.ready())&&!gl.isContextLost()&&performance.now()<deadline){
   const waitStarted=trace?.beginFrameWait();
   try{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));}
   finally{if(waitStarted!==undefined)trace?.endFrameWait(waitStarted);}
  }
  if(trace)finalFence={elapsedMs:Math.max(0,performance.now()-(deadline-3000)),deadlineMs:3000,pending:gate.pending,completed:gate.completed};
  if(strict()){
   if(contextChanged||gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context');
   if(gate.pending)throw new VehicleReadinessError('GPU_FENCE_TIMEOUT',`Ride draw preparation GPU completion was not confirmed; initial depth checkpoint=${checkpointStatus(depthCheckpoint)}; preceding commands checkpoint=${checkpointStatus(precedingCheckpoint)}; shore grass=${grassEvidence()}`);
   readinessStage='program';
   if(verifyDrawPrograms&&(!riderProgram||!programs.size))throw new VehicleReadinessError('RESOURCE_NOT_READY','Ride draw preparation did not exercise the selected model');
   if(missingGrassProgram)throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Actual Shore bank grass draw had no program handle; '+grassEvidence());
   const extension=gl.getExtension('KHR_parallel_shader_compile');
   for(const entry of programs){
    const grass=grassVariants.get(entry.program);
    if(contextChanged||gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Actual ride draw program was not ready');
    // The original full-screen draw and final GPU fence have completed.
    // A just-linked/reflected exact wrapper in the same context does not
    // need a second synchronous status/reflection round trip. Unobserved,
    // changed, absent, or previously existing entries use the original path.
    if(trackLaunchContext&&renderer.getContext()===gl&&exactLaunchReceipt(entry,launchReceipts.get(entry))&&
     (renderer.info?.programs as unknown as readonly unknown[]|undefined)?.includes(entry)){
     if(grass){grass.completion=true;grass.linked=true;}
     continue;
    }
    const complete=extension?!!gl.getProgramParameter(entry.program,extension.COMPLETION_STATUS_KHR):null;
    if(grass)grass.completion=complete;
    if(complete===false)throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Actual ride draw program was not ready'+(grass?'; Shore bank grass '+grassEvidence():''));
    if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Actual ride draw program was not ready');
    const linked=!!gl.getProgramParameter(entry.program,gl.LINK_STATUS);
    if(grass)grass.linked=linked;
    if(!linked)throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Actual ride draw program was not ready'+(grass?'; Shore bank grass '+grassEvidence():''));
    // Three r185 initializes the reflected uniform and attribute caches here.
    entry.getUniforms();
    if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader reflection lost its WebGL context');
   }
   if(grassDraws)console.info('[Belle shore grass preparation] '+grassEvidence());
  }
 }catch(error){if(strict())throw vehicleReadinessError(error,readinessStage==='fence'?'GPU_FENCE_FAILED':'SHADER_COMPILATION_FAILED');throw error;}finally{if(gl.isContextLost())gate.forgetLostContext();else gate.clear();}
 }finally{
  if(trackLaunchContext){
   canvas.removeEventListener('webglcontextlost',onContextChange);
   canvas.removeEventListener('webglcontextrestored',onContextChange);
  }
  launchReceipts.clear();
  trace?.detach();
  if(trace){
   try{console.info('[Belle warmup GPU trace] '+JSON.stringify({x,z,fullLaunchDraw,strict:strict(),finalFence,...trace.report(handle=>findWarmupTextureOwners(scene,renderer.properties,handle))}));}
   catch{/* evidence collection cannot grant or revoke readiness */}
   finally{trace.release();}
  }
  if(!gl.isContextLost()){
   if(depthCheckpoint)gl.deleteSync(depthCheckpoint);
   if(precedingCheckpoint)gl.deleteSync(precedingCheckpoint);
  }
 }
}

