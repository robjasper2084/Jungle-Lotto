import {takePatrolDraw} from './stagePatrol.ts';
import {Vector4,type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';
import {GpuFrameGate,gpuFramePacingDiagnostics} from './gpuFramePacing.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';

// A successful covered software pass may leave the shadow target cold.
// Transfer this hint only to the same view and GPU preparation epoch.
const covered=new WeakMap<Camera,AbortSignal>();
export function takeCoveredLaunch(view:Camera,epoch:AbortSignal){
 const owner=covered.get(view);
 covered.delete(view);
 return owner===epoch&&!epoch.aborted;
}

export const needsBridgePreflight=(fraction:number)=>fraction===.34||fraction===.94;

/** A linked shader may still have a cold native draw pipeline.
 * Use small batches in the covered launch view. Never replace the actual
 * launch draw, its program validation, or its three-second completion check.
 * The caller holds the preparation lock. No scene state spans an async wait.
 */
export async function prepareCoveredLaunchPrograms(renderer:WebGLRenderer,scene:Scene,rider:Object3D,view:Camera,tablet=false,extra:Object3D[]=[]){
 const gl=renderer.getContext() as WebGL2RenderingContext,epoch=preparationEpoch(renderer);
 covered.delete(view);
 const deadline=performance.now()+45000;
 const check=()=>{
  assertPreparationEpoch(renderer,epoch);
  if(performance.now()>=deadline)throw Error('Covered pipeline preparation timed out');
 };
 // Selecting a new tier can enqueue a full title redraw. Wait for the
 // animation loop's existing display fence before submitting the first
 // software sample. The same 45 s clock covers this wait. Never consume
 // that fence here or change the 3 s limit for a submitted batch.
 if(!tablet)while(gpuFramePacingDiagnostics(renderer)?.pendingCallbacks){
  check();
  await new Promise<void>(done=>setTimeout(done,12));
 }
 check();
 const stageColour=takePatrolDraw(view);
 // Ease into the first cold software pipelines with 1, 2 and 4 draws.
 // Each slice traverses the whole scene. After the first 63 bindings, grow
 // only on fast completions, then back off on a cold batch. Keep each 3 s
 // fence, the absolute deadline and the final full validation unchanged.
 // The tablet has already prelinked the station. Group its covered draws
 // to avoid traversing the island for every eight objects on native Metal.
 let end=Infinity,softwareSize=4;
 for(let offset=0;offset<end;){
  const size=tablet?32:Math.min(softwareSize,offset+1);
  const batchStarted=performance.now();
  check();
  const draw=renderer.renderBufferDirect,previous=renderer.getRenderTarget();
  const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
  const scissor=renderer.getScissor(new Vector4()),clipped=renderer.getScissorTest();
  const shadow=renderer.shadowMap,auto=shadow.autoUpdate,needs=shadow.needsUpdate,visible=rider.visible;
  let index=0;
  try{
   shadow.autoUpdate=false;shadow.needsUpdate=false;rider.visible=true;
   renderer.setRenderTarget(null);renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);
   renderer.renderBufferDirect=function(camera,world,geometry,material,object,group){
    if(camera===view&&world===scene&&renderer.getRenderTarget()===null){
     const slot=index++;
     if(slot<offset||slot>=offset+size)return;
     // A single primitive uses the same native program, index buffer, vertex
     // bindings and instance count on the one-pixel covered preflight. Keep
     // every actual launch draw, nested target, batched and wire pass intact.
     if(geometry?.isBufferGeometry&&object?.isObject3D&&material?.isMaterial&&!('isBatchedMesh' in object)&&!('wireframe' in material&&material.wireframe)){
      const {start,count}=geometry.drawRange;
      const first=Math.max(start,group?.start??start);
      const end=Math.min(start+count,group?group.start+group.count:Infinity);
      const sample='isPoints' in object?1:'isLine' in object?2:3;
      geometry.setDrawRange(first,Math.max(0,Math.min(sample,end-first)));
      try{return draw.call(this,camera,world,geometry,material,object,group);}
      finally{geometry.setDrawRange(start,count);}
     }
    }
    draw.call(this,camera,world,geometry,material,object,group);
   };
   const restore=stageColour?.();
   // A car may look past the club during startup. Submit the original
   // hull bindings under the covered scissor before the first passing view.
   const forced=extra.filter(o=>o.parent&&o.frustumCulled);
   try{
    for(const object of forced)object.frustumCulled=false;
    renderer.render(scene,view);
   }finally{
    for(const object of forced)object.frustumCulled=true;
    restore?.();
   }
   // The cold pass fixes the amount of speculative work even if a late
   // asset arrives. The normal launch draw still covers the complete view.
   end=Math.min(end,index);
  }finally{
   renderer.renderBufferDirect=draw;rider.visible=visible;shadow.autoUpdate=auto;shadow.needsUpdate=needs;
   renderer.setRenderTarget(previous,face,level);renderer.setScissor(scissor);renderer.setScissorTest(clipped);
  }
  check();
  const gate=new GpuFrameGate(gl),until=Math.min(deadline,performance.now()+3000);
  try{
   if(!gate.submitted())throw Error('Graphics context lost during software pipeline preparation');
   for(;;){
    check();
    const ready=gate.ready();
    check();
    if(performance.now()>=until)throw Error('Covered pipeline batch timed out at draw '+offset+' of '+end);
    if(ready)break;
    await new Promise<void>(done=>setTimeout(done,12));
   }
  }finally{if(epoch.aborted||gl.isContextLost())gate.forgetLostContext();else gate.clear();}
  offset+=size;
  if(!tablet&&offset>=63){
   const elapsed=performance.now()-batchStarted;
   if(elapsed<200)softwareSize=Math.min(12,softwareSize+4);
   else if(elapsed>=400)softwareSize=4;
  }
 }
 if(!tablet)covered.set(view,epoch);
}
