import {takePatrolDraw} from './stagePatrol.ts';
import {
 BatchedMesh,REVISION,OrthographicCamera,Vector3,Vector4,WebGLRenderTarget,
 type Camera,type DirectionalLight,type Object3D,type Scene,type WebGLRenderer
} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {verifyWarmDrawPrograms} from './landmarkPrograms.ts';

/** Prepare Three's real depth programs while the ride selector covers the view.
 * compile() only visits color materials. The shadow pass chooses its own
 * programs based on the caster, including skinning and the material's maps.
 */
export async function warmRideShadows(renderer:WebGLRenderer,scene:Scene,rider:Object3D,x:number,z:number,launchView?:Camera,fullLaunchDraw=false,forceAuthoredRoot=false,softwareStartup=false,desktopMetal=false){
 const epoch=preparationEpoch(renderer);assertPreparationEpoch(renderer,epoch);
 const gl=renderer.getContext() as WebGL2RenderingContext;
 const light=renderer.shadowMap.enabled
  ?scene.children.find(object=>(object as DirectionalLight).isDirectionalLight&&object.castShadow) as DirectionalLight|undefined
  :undefined;
 if(!light&&!launchView)return;
 const stageColour=launchView?takePatrolDraw(launchView):undefined;
 const camera=new OrthographicCamera(-20,20,20,-20,.1,300);
 camera.position.set(x,120,z+12);camera.lookAt(x,0,z);
 const target=light?new WebGLRenderTarget(1,1):undefined;
 const previousTarget=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
 const previousScissor=launchView?renderer.getScissor(new Vector4()):undefined;
 const scissorTest=launchView?renderer.getScissorTest():false;
 const draw=renderer.renderBufferDirect,visible=rider.visible,autoUpdate=light?.shadow.autoUpdate;
 const drawSample=(sampleSize:number,...args:Parameters<WebGLRenderer['renderBufferDirect']>)=>{
  const [,,geometry,,,group]=args;
  const {start,count}=geometry.drawRange;
  // Three intersects the draw range with the current material group.
  const first=Math.max(start,group?.start??start);
  const end=Math.min(start+count,group?group.start+group.count:Infinity);
  geometry.setDrawRange(first,Math.max(0,Math.min(sampleSize,end-first)));
  try{draw.call(renderer,...args);}
  finally{geometry.setDrawRange(start,count);}
 };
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
    drawSample(3,view,drawScene,geometry,material,object,group);
   };
   renderer.setRenderTarget(target);
   // Scene hooks select and upload vegetation for the active view. Use the
   // actual launch view so the depth pass does not upload an unrelated
   // overhead selection immediately before replacing it for the color pass.
   // Three still renders depth with each light's own shadow camera.
   renderer.render(scene,launchView??camera);
   // Let the driver process the depth draws while Three prepares the screen
   // draw. The final fence still verifies both passes before accepting input.
   if(launchView)gl.flush();
  }
  if(launchView){
   // A render target uses different color output state from the screen.
   // Scratch views only need to warm shaders and vertex bindings. The actual
   // launch view can also exercise full-viewport rasterization and resolve.
   renderer.renderBufferDirect=draw;
   renderer.setRenderTarget(null);
   if(!fullLaunchDraw)renderer.setScissor(0,0,1,1);
   renderer.setScissorTest(!fullLaunchDraw);
   const restore=stageColour?.();
   try{
    // The covered one-pixel Metal pass only needs each original program and
    // vertex binding. Full-screen views and auxiliary passes render normally.
    if(desktopMetal&&!softwareStartup&&!fullLaunchDraw){
     // r185 BatchedMesh submits _multiDrawCounts directly in both its native
     // multi-draw and fallback paths. BufferGeometry.drawRange cannot bound
     // those draws. Keep every selected ID, offset and binding in order.
     type Batch=BatchedMesh&{_multiDrawCounts:Int32Array;_multiDrawCount:number};
     let active:{batch:Batch;original:Int32Array}|undefined;
     renderer.renderBufferDirect=function(view,drawScene,geometry,material,object,group){
      if(active){
       // Nested draws (including auxiliary passes) see the native array.
       const {batch,original}=active,sample=batch._multiDrawCounts;
       batch._multiDrawCounts=original;
       try{draw.call(this,view,drawScene,geometry,material,object,group);}finally{batch._multiDrawCounts=sample;}
       return;
      }
      if(view!==launchView||drawScene!==scene){
       draw.call(this,view,drawScene,geometry,material,object,group);
       return;
      }
      if(object instanceof BatchedMesh){
       const batch=object as Batch,original=batch._multiDrawCounts,n=batch._multiDrawCount;
       if(REVISION!=='185'||Object.getPrototypeOf(batch)!==BatchedMesh.prototype||renderer.getRenderTarget()!==null||
          !Object.getOwnPropertyDescriptor(batch,'_multiDrawCounts')?.writable||
          !(original instanceof Int32Array)||!Number.isSafeInteger(n)||n<=0||n>original.length||
          ('wireframe' in material&&material.wireframe)){
        draw.call(this,view,drawScene,geometry,material,object,group);
        return;
       }
       const sample=original.slice();
       for(let i=0;i<n;i++)sample[i]=Math.min(3,original[i]);
       active={batch,original};
       try{batch._multiDrawCounts=sample;draw.call(this,view,drawScene,geometry,material,object,group);}
       finally{batch._multiDrawCounts=original;active=undefined;}
       return;
      }
      const primitiveSize='isPoints' in object?1:'isLine' in object?2:3;
      drawSample(primitiveSize,view,drawScene,geometry,material,object,group);
     };
    }
    if(softwareStartup&&!fullLaunchDraw)await submitSoftwareView(renderer,scene,launchView,epoch,x,z);
    else renderer.render(scene,launchView);
   }finally{restore?.();}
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

// SwiftShader queues a large amount of CPU work even for a one-pixel scissor.
// Submit each original color draw exactly once, in order. Keep the same target
// and depth contents across slices. Full-screen and hardware draws stay atomic.
async function submitSoftwareView(renderer:WebGLRenderer,scene:Scene,view:Camera,epoch:AbortSignal,x:number,z:number){
 const draw=renderer.renderBufferDirect;
 const autoClear=renderer.autoClear;
 // On cold CPU renderers the selector and depth pass can still be in flight
 // at Start. Drain those commands separately from the first shader bindings.
 await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'before-color'});
 const batchSize=8;
 const order:{object:Object3D;material:unknown;geometry:unknown;group:unknown}[]=[];
 for(let first=0;;first+=batchSize){
  assertPreparationEpoch(renderer,epoch);
  let index=0;
  try{
   if(first>0)renderer.autoClear=false;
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
      throw Error('Launch scene changed during software preparation');
     }
    }
    if(slot>=first&&slot<first+batchSize)draw.call(this,camera,drawScene,geometry,material,object,group);
   };
   renderer.render(scene,view);
  }finally{
   renderer.renderBufferDirect=draw;
   renderer.autoClear=autoClear;
  }
  if(index!==order.length)throw Error('Launch draw count changed during software preparation');
  if(first+batchSize>=index)return;
  // The caller verifies every program and fences the last slice.
  await waitForWarmupGpu(renderer,epoch,x,z,false,true,{phase:'color',first,draws:batchSize,total:index});
 }
}

type SoftwareBatch={phase:'before-color'}|{phase:'color';first:number;draws:number;total:number};
async function waitForWarmupGpu(renderer:WebGLRenderer,epoch:AbortSignal,x:number,z:number,fullLaunchDraw:boolean,launchView:boolean,software?:SoftwareBatch){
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
  error.stack+='\nGPU warmup '+JSON.stringify({x,z,fullLaunchDraw,launchView:!!launchView,polls,elapsedMs:performance.now()-startedAt,software});
  throw error;
 }finally{if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();}
}

