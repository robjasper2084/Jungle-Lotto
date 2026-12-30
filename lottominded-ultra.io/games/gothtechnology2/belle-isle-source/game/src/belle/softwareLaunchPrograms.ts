import {takePatrolDraw} from './stagePatrol.ts';
import {Mesh,Vector4,type Camera,type InstancedMesh,type Object3D,type Scene,type WebGLRenderer} from 'three';
import {GpuFrameGate} from './gpuFramePacing.ts';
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

// Only for an obscured, one-pixel color binding probe. Instancing selects
// the same program and VAO for one instance as for the entire population.
// The full view, auxiliary passes and shadow maps keep their real counts.
export function drawCoveredBinding(renderer:WebGLRenderer,draw:WebGLRenderer['renderBufferDirect'],...args:Parameters<WebGLRenderer['renderBufferDirect']>){
 const mesh=args[4] as InstancedMesh;
 if(mesh?.isInstancedMesh===true&&!('isBatchedMesh' in mesh)){
  const count=mesh.count;
  if(Number.isSafeInteger(count)&&count>1&&count<=mesh.instanceMatrix.count){
   mesh.count=1;
   try{draw.call(renderer,...args);}
   finally{mesh.count=count;}
   return count-1;
  }
 }
 draw.call(renderer,...args);
 return 0;
}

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
 const stageColour=takePatrolDraw(view);
 // Ease into the first cold software pipelines with 1, 2 and 4 draws.
 // Keep steady-state slices at four, and keep the 3 s fence per slice.
 // The tablet has already prelinked the station. Group its covered draws
 // to avoid traversing the island for every eight objects on native Metal.
 let end=Infinity,batches=0,bindings=0,avoidedInstances=0;
 for(let offset=0;offset<end;){
  const size=tablet?32:Math.min(4,offset+1);
  check();
  batches++;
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
     bindings++;
     // A 1x1 scissor still runs the entire vertex range. On software GL
     // prime only the first triangle of an ordinary mesh. The subsequent
     // launch pass still submits every original vertex and instance.
     const ordinary=!tablet&&object instanceof Mesh&&Object.getPrototypeOf(object)===Mesh.prototype&&
      geometry===object.geometry&&geometry.isBufferGeometry&&!('isInstancedBufferGeometry' in geometry)&&
      !object.morphTargetInfluences;
     if((tablet||ordinary)&&geometry&&object&&'isMesh' in object&&!('isBatchedMesh' in object)&&
        !('wireframe' in material&&material.wireframe)){
      const {start,count}=geometry.drawRange;
      const first=Math.max(start,group?.start??start);
      const end=Math.min(start+count,group?group.start+group.count:Infinity);
      if(end-first>=3){
       if(end-first>3)geometry.setDrawRange(first,3);
       try{avoidedInstances+=drawCoveredBinding(this,draw,camera,world,geometry,material,object,group);}
       finally{if(end-first>3)geometry.setDrawRange(start,count);}
       return;
      }
     }else if(tablet&&geometry?.isBufferGeometry&&object?.isObject3D&&material?.isMaterial&&
        ('isPoints' in object||'isLine' in object)&&!('isBatchedMesh' in object)&&!('wireframe' in material&&material.wireframe)){
      const {start,count}=geometry.drawRange;
      const first=Math.max(start,group?.start??start);
      const end=Math.min(start+count,group?group.start+group.count:Infinity);
      geometry.setDrawRange(first,Math.max(0,Math.min('isPoints' in object?1:2,end-first)));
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
 }
 if(!tablet)covered.set(view,epoch);
 return {batches,bindings,avoidedInstances};
}
