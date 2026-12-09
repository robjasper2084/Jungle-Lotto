import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,Frustum,Group,Matrix4,
 type Camera,type DirectionalLight,type Material,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {createWarmupSubmissionTrace,warmupMaterialId} from './warmupSubmissionTrace.ts';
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

/** Submit only visible launch-view color variants before the actual full draw.
 * Three r185 reflects a newly linked program on first use; waiting for the
 * parallel compiler before reflection avoids serializing that work per draw.
 * This is not a replacement for the original full draw or its final fence. */
export async function prepareLaunchColorPrograms(renderer:WebGLRenderer,scene:Scene,camera:Camera,gl:WebGL2RenderingContext){
 const entries=renderer.info?.programs;
 if(typeof renderer.compile!=='function'||!entries)return;
 if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Launch color preparation lost its WebGL context');
 const extension=gl.getExtension('KHR_parallel_shader_compile');
 // Do not introduce a synchronous compilation path on unsupported drivers.
 if(!extension)return;
 const deadline=performance.now()+3000;
 const check=()=>{
  if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Launch color preparation lost its WebGL context');
  if(performance.now()>=deadline)throw new VehicleReadinessError('SHADER_PREPARATION_TIMEOUT','Launch color shader preparation exceeded its bounded deadline');
 };
 if(scene.matrixWorldAutoUpdate)scene.updateMatrixWorld();
 if(camera.parent===null&&camera.matrixWorldAutoUpdate)camera.updateMatrixWorld();
 const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 const drawables:Object3D[]=[];
 scene.traverseVisible(object=>{
  const candidate=object as Object3D&{isMesh?:boolean;isLine?:boolean;isPoints?:boolean;isSprite?:boolean;material?:Material|Material[]};
  if(!candidate.layers.test(camera.layers)||!candidate.material)return;
  if(!(candidate.isMesh||candidate.isLine||candidate.isPoints||candidate.isSprite))return;
  if(candidate.frustumCulled&&!candidate.isSprite&&!frustum.intersectsObject(candidate))return;
  if(Array.isArray(candidate.material)?!candidate.material.some(material=>material.visible):!candidate.material.visible)return;
  drawables.push(candidate);
 });
 if(!drawables.length)return;
 const existing=new Set(entries.map(entry=>entry.program));
 // This traversal-only root owns no lights and never reparents a live object.
 const root=new Group();root.traverse=callback=>{for(const object of drawables)callback(object);};
 check();
 renderer.compile(root,camera,scene);
 check();
 // Keep every new handle, including multiple variants of one material.
 // compileAsync's per-material current pointer alone cannot do that.
 const pending=new Map<WebGLProgram,(typeof entries)[number]>();
 for(const entry of renderer.info.programs??[])if(!existing.has(entry.program)&&entry.program)pending.set(entry.program as WebGLProgram,entry);
 if(!pending.size)return;
 gl.flush();
 while(pending.size){
  check();
  for(const [handle,entry] of pending){
   check();
   if(!gl.getProgramParameter(handle,extension.COMPLETION_STATUS_KHR))continue;
   check();
   if(!gl.getProgramParameter(handle,gl.LINK_STATUS))throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Launch color shader link failed: '+gl.getProgramInfoLog(handle));
   check();
   // Keep Three's original diagnostics and reflection intact, but invoke
   // them only after the nonblocking completion query has succeeded.
   entry.getUniforms();
   check();
   pending.delete(handle);
  }
  if(pending.size)await new Promise<void>(resolve=>setTimeout(resolve,10));
 }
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
 // Only strict preparation, never the ordinary gameplay loop. A real WebGL2
 // context supports framebuffer binding; minimal test doubles need not.
 const trace=observeGrass&&typeof gl.bindFramebuffer==='function'?createWarmupSubmissionTrace(gl):undefined;
 const phase=<T>(name:string,work:()=>T,checkpoint=false)=>trace?trace.phase(name,work,checkpoint):work();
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
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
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
   if(fullLaunchDraw&&observeGrass)await prepareLaunchColorPrograms(renderer,scene,launchView,gl);
   phase('launch-render',()=>renderer.render(scene,launchView),true);
   if(observeGrass&&gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context during the launch draw');
  }
 }finally{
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
  gate.submitted();
  while(!gate.ready()&&!gl.isContextLost()&&performance.now()<deadline)
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
  if(strict()){
   if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context');
   if(gate.pending)throw new VehicleReadinessError('GPU_FENCE_TIMEOUT',`Ride draw preparation GPU completion was not confirmed; initial depth checkpoint=${checkpointStatus(depthCheckpoint)}; preceding commands checkpoint=${checkpointStatus(precedingCheckpoint)}; shore grass=${grassEvidence()}`);
   readinessStage='program';
   if(verifyDrawPrograms&&(!riderProgram||!programs.size))throw new VehicleReadinessError('RESOURCE_NOT_READY','Ride draw preparation did not exercise the selected model');
   if(missingGrassProgram)throw new VehicleReadinessError('SHADER_PROGRAM_NOT_READY','Actual Shore bank grass draw had no program handle; '+grassEvidence());
   const extension=gl.getExtension('KHR_parallel_shader_compile');
   for(const entry of programs){
    const grass=grassVariants.get(entry.program);
    if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Actual ride draw program was not ready');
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
  trace?.detach();
  if(trace){
   try{console.info('[Belle warmup GPU trace] '+JSON.stringify({x,z,fullLaunchDraw,strict:strict(),...trace.report()}));}
   catch{/* evidence collection cannot grant or revoke readiness */}
   finally{trace.release();}
  }
  if(!gl.isContextLost()){
   if(depthCheckpoint)gl.deleteSync(depthCheckpoint);
   if(precedingCheckpoint)gl.deleteSync(precedingCheckpoint);
  }
 }
}

