import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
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

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,verifyDrawPrograms=false){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 if(gl.isContextLost()){if(verifyDrawPrograms)throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context');return;}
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
 type Program={program:WebGLProgram;getUniforms():unknown};
 const programs=new Set<Program>(),riderObjects=new Set<Object3D>();let riderProgram=false;
 if(verifyDrawPrograms)rider.traverse(object=>riderObjects.add(object));
 const submit:WebGLRenderer['renderBufferDirect']=function(view,drawScene,geometry,material,object,group){
  draw.call(renderer,view,drawScene,geometry,material,object,group);
  if(!verifyDrawPrograms)return;
  const entry=(renderer.properties.get(material) as {currentProgram?:Program}).currentProgram;
  if(entry?.program){programs.add(entry);if(riderObjects.has(object)&&drawScene!==null)riderProgram=true;}
 };
 const offset=light?new Vector3(x-light.target.position.x,0,z-light.target.position.z):undefined;
 if(light&&offset){
  light.position.add(offset);light.target.position.add(offset);
  light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
 }
 rider.visible=true;
 // A diagnostic-only checkpoint between the initial depth pass and the
 // launch draw. The original final fence still decides readiness. Do not
 // flush or wait here: preserve submission order and the existing deadline.
 let depthCheckpoint:WebGLSync|null=null;
 const depthStatus=()=>{
  if(!depthCheckpoint)return 'unavailable';
  try{
   if(gl.isContextLost())return 'context-lost';
   const status=gl.clientWaitSync(depthCheckpoint,0,0);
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
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
   if(verifyDrawPrograms&&launchView&&!gl.isContextLost()){
    try{depthCheckpoint=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);}catch{/* diagnostic unavailable; final readiness is unchanged */}
   }
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   renderer.renderBufferDirect=verifyDrawPrograms?submit:draw;
   renderer.setRenderTarget(null);
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   renderer.render(scene,launchView);
  }
 }finally{
  renderer.renderBufferDirect=draw;rider.visible=visible;
  if(light&&offset){
   light.position.sub(offset);light.target.position.sub(offset);light.shadow.autoUpdate=autoUpdate!;
   renderer.shadowMap.needsUpdate=true;
  }
  renderer.setRenderTarget(previousTarget,cube,mip);
  if(previousScissor){renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);}
  target?.dispose();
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
  if(verifyDrawPrograms){
   if(gl.isContextLost())throw new VehicleReadinessError('GPU_CONTEXT_LOST','Ride shader preparation lost its WebGL context');
   if(gate.pending)throw new VehicleReadinessError('GPU_FENCE_TIMEOUT',`Ride draw preparation GPU completion was not confirmed; initial depth checkpoint=${depthStatus()}`);
   readinessStage='program';
   if(!riderProgram||!programs.size)throw new VehicleReadinessError('RESOURCE_NOT_READY','Ride draw preparation did not exercise the selected model');
   const extension=gl.getExtension('KHR_parallel_shader_compile');
   for(const entry of programs){
    if(gl.isContextLost()||(extension&&!gl.getProgramParameter(entry.program,extension.COMPLETION_STATUS_KHR))||!gl.getProgramParameter(entry.program,gl.LINK_STATUS))
     throw new VehicleReadinessError(gl.isContextLost()?'GPU_CONTEXT_LOST':'SHADER_PROGRAM_NOT_READY','Actual ride draw program was not ready');
    // Three r185 initializes the reflected uniform and attribute caches here.
    entry.getUniforms();
   }
  }
 }catch(error){if(verifyDrawPrograms)throw vehicleReadinessError(error,readinessStage==='fence'?'GPU_FENCE_FAILED':'SHADER_COMPILATION_FAILED');throw error;}finally{gate.clear();}
 }finally{
  if(depthCheckpoint&&!gl.isContextLost())gl.deleteSync(depthCheckpoint);
 }
}

