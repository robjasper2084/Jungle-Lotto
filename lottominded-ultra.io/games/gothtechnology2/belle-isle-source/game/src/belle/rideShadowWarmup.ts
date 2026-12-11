import {
 OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type SpotLight,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms} from './landmarkPrograms.ts';

// Three includes the number of visible, camera-layer spotlights in its
// program keys. The Boat Club adds four to the rider's original headlamp.
export function hasMultipleSpotlights(scene:Scene,view:Camera){
 let count=0;
 scene.traverseVisible(object=>{
  if((object as SpotLight).isSpotLight&&view.layers.test(object.layers))count++;
 });
 return count>1;
}

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,forceAuthoredRoot=false,softwareStartup=false,appleMetal=false){
 const epoch=preparationEpoch(renderer);assertPreparationEpoch(renderer,epoch);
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
 const offset=light?new Vector3(x-light.target.position.x,0,z-light.target.position.z):undefined;
 if(light&&offset){
  light.position.add(offset);light.target.position.add(offset);
  light.shadow.autoUpdate=true;renderer.shadowMap.needsUpdate=true;
 }
 rider.visible=true;
 const culling:{object:Object3D;value:boolean}[]=[];
 try{
  // Submit the explicitly selected actor's original mesh/skin bindings even
  // when its navigation has not yet started. Restore every temporary flag.
  if(forceAuthoredRoot)rider.traverse(object=>{if((object as Object3D&{isMesh?:boolean}).isMesh){culling.push({object,value:object.frustumCulled});object.frustumCulled=false;}});
  if(target){
   renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
    // Three r185 passes a null scene for a depth draw. Submit only the first
    // triangle so the driver prepares the actual vertex and depth pipeline.
    if(drawScene!==null)return;
    const {start,count}=geometry.drawRange;
    // Three intersects the draw range with the current material group.
    const first=Math.max(start,group?.start??start);
    const end=Math.min(start+count,group?group.start+group.count:Infinity);
    geometry.setDrawRange(first,Math.max(0,Math.min(3,end-first)));
    try{draw.call(this,view,drawScene,geometry,material,object,group);}
    finally{geometry.setDrawRange(start,count);}
   };
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   renderer.renderBufferDirect=draw;
   renderer.setRenderTarget(null);
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   if(!fullLaunchDraw&&(softwareStartup||appleMetal))await submitScissoredView(renderer,scene,launchView,epoch,x,z,softwareStartup?'software':'metal');
   else renderer.render(scene,launchView);
  }
 }finally{
  renderer.renderBufferDirect=draw;rider.visible=visible;
  for(const {object,value} of culling)object.frustumCulled=value;
  if(light&&offset){
   light.position.sub(offset);light.target.position.sub(offset);light.shadow.autoUpdate=autoUpdate!;
   renderer.shadowMap.needsUpdate=true;
  }
  renderer.setRenderTarget(previousTarget,cube,mip);
  if(previousScissor){renderer.setScissor(previousScissor);renderer.setScissorTest(scissorTest);}
  target?.dispose();
 }
 if(renderer.info?.programs?.length)await verifyWarmDrawPrograms(renderer,epoch);
 await waitForWarmupGpu(renderer,epoch,x,z,fullLaunchDraw,!!launchView);
}

// Even a one-pixel scissor can queue expensive first-use pipelines on Metal
// and SwiftShader. Submit each original color draw exactly once, in order.
// Keep the same target and depth contents. Full-screen views stay atomic.
async function submitScissoredView(renderer:WebGLRenderer,scene:Scene,view:Camera,epoch:AbortSignal,x:number,z:number,backend:'software'|'metal'){
 const draw=renderer.renderBufferDirect;
 const autoClear=renderer.autoClear;
 const shadowAutoUpdate=renderer.shadowMap.autoUpdate;
 // Separate pending selector and depth commands from cold color pipelines.
 await waitForWarmupGpu(renderer,epoch,x,z,false,true,{backend,phase:'before-color'});
 // The first view with dock lighting can introduce dozens of cold variants
 // in the same draw list. Keep the ordinary single-light Metal path wider.
 const batchSize=backend==='metal'&&!hasMultipleSpotlights(scene,view)?32:8;
 const order:{object:Object3D;material:unknown;geometry:unknown;group:unknown}[]=[];
 for(let first=0;;first+=batchSize){
  assertPreparationEpoch(renderer,epoch);
  let index=0;
  try{
   if(first>0){
    renderer.autoClear=false;
    // This is still one frozen view. Its original shadow pass already ran
    // with the first slice. Do not redraw that pass for every Metal slice.
    if(backend==='metal')renderer.shadowMap.autoUpdate=false;
   }
   renderer.renderBufferDirect=function(camera,drawScene,geometry,material,object,group){
    if(camera!==view||!drawScene){
     draw.call(this,camera,drawScene,geometry,material,object,group);
     return;
    }
    const slot=index++;
    if(first===0)order.push({object,material,geometry,group});
    else{
     const expected=order[slot];
     if(expected?.object!==object||expected.material!==material||expected.geometry!==geometry||expected.group!==group){
      throw Error('Launch scene changed during '+backend+' preparation');
     }
    }
    if(slot>=first&&slot<first+batchSize)draw.call(this,camera,drawScene,geometry,material,object,group);
   };
   renderer.render(scene,view);
  }finally{
   renderer.renderBufferDirect=draw;
   renderer.autoClear=autoClear;
   if(backend==='metal')renderer.shadowMap.autoUpdate=shadowAutoUpdate;
  }
  if(index!==order.length)throw Error('Launch draw count changed during '+backend+' preparation');
  if(first+batchSize>=index)return;
  // The caller verifies every program and fences the last slice.
  await waitForWarmupGpu(renderer,epoch,x,z,false,true,{backend,phase:'color',first,draws:batchSize,total:index});
 }
}

type WarmupBatch={backend:'software'|'metal'}&({phase:'before-color'}|{phase:'color';first:number;draws:number;total:number});
async function waitForWarmupGpu(renderer:WebGLRenderer,epoch:AbortSignal,x:number,z:number,fullLaunchDraw:boolean,launchView:boolean,batch?:WarmupBatch){
 const gl=renderer.getContext() as WebGL2RenderingContext;
 // A driver can return from the warmup with uploads still queued. Let the
 // loading screen paint until those commands retire before accepting input.
 const gate=new GpuFrameGate(gl);
 const startedAt=performance.now(),deadline=startedAt+3000;
 let polls=0;
 try{
  assertPreparationEpoch(renderer,epoch);
  if(!gate.submitted())throw Error('Graphics context lost before warmup submission');
  while(performance.now()<deadline){
   assertPreparationEpoch(renderer,epoch);
   const complete=gate.ready();
   polls++;
   assertPreparationEpoch(renderer,epoch);
   const remaining=deadline-performance.now();
   if(remaining<=0)break;
   if(complete)return;
   // A busy compositor can withhold animation callbacks even after the GPU
   // signals. Yield between zero-timeout polls while the loading screen paints.
   await new Promise<void>(resolve=>setTimeout(resolve,Math.min(16,remaining)));
  }
  assertPreparationEpoch(renderer,epoch);
  const error=Error('Graphics warmup GPU completion timed out');
  // Preserve the player-facing message and expose the failed view in native CI.
  error.stack+='\nGPU warmup '+JSON.stringify({x,z,fullLaunchDraw,launchView:!!launchView,polls,elapsedMs:performance.now()-startedAt,batch});
  throw error;
 }finally{if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();}
}

