import {DoubleSide,Group,Mesh,PerspectiveCamera,type BufferGeometry,type Material,type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';
import {assertPreparationEpoch,preparationEpoch} from './gpuPreparationEpoch.ts';
import {yieldStartupTask} from './startupWork.ts';

// Three r185 collects visible lights from the target scene and then compiles
// materials on the supplied root, even under a hidden parent. Leave all
// objects in their original hierarchy and don't submit a second set of lights.
class MaterialBatch extends Group {
 private entries:Object3D[];
 constructor(entries:Object3D[]){super();this.entries=entries;}
 override traverse(visit:(object:Object3D)=>void){for(const entry of this.entries)visit(entry);}
}

/** The patrol and cyclist load after the island compile. Queue their visible
 * color variants before the first screen draw can block on shader reflection.
 * Keep the staged hierarchy, pilot batching and all readiness checks intact. */
export function prelinkBridgeActors(renderer:WebGLRenderer,scene:Scene,camera:Camera,actors:readonly (Object3D|undefined)[]){
 // In extremely narrow windows some staged meshes never enter this
 // first view. Keep the original per-draw path in those cases.
 if(!(camera instanceof PerspectiveCamera)||!Number.isFinite(camera.aspect)||camera.aspect<1/3)return;
 if(!renderer.shadowMap.enabled||renderer.xr.isPresenting||renderer.getRenderTarget()||scene.overrideMaterial||
    !renderer.getContext().getExtension('KHR_parallel_shader_compile'))return;
 const entries:Mesh<BufferGeometry,Material&{id:number}>[]=[];
 for(const actor of actors)if(actor?.parent===scene)actor.traverseVisible(object=>{
  if(!(object instanceof Mesh)||!object.layers.test(camera.layers))return;
  const m=object.material;
  // Wheel batching leaves hidden source materials on visible meshes.
  // Three's double-sided transparent compile path changes material versions.
  if(!Array.isArray(m)&&m.visible&&!(m.transparent&&m.side===DoubleSide&&!m.forceSinglePass))entries.push(object);
 });
 if(!entries.length)return;
 // Match the first opaque material name Three uses for a shared shader.
 entries.sort((a,b)=>a.material.id-b.material.id);
 const epoch=preparationEpoch(renderer);
 assertPreparationEpoch(renderer,epoch);
 renderer.compile(new MaterialBatch(entries),camera,scene);
 assertPreparationEpoch(renderer,epoch);
}

/** Split the initial Metal submission only. SceneWarmup.prepare still checks
 * all programs, textures and shadow variants before any view is accepted. */
export async function primeMetalIsland(renderer:WebGLRenderer,scene:Scene,camera:Camera,before?:(epoch:AbortSignal)=>void){
 const gl=renderer.getContext();
 if(!renderer.shadowMap.enabled||!gl.getExtension('KHR_parallel_shader_compile'))return;
 const epoch=preparationEpoch(renderer);
 assertPreparationEpoch(renderer,epoch);
 before?.(epoch);
 const objects:Object3D[]=[];
 scene.traverse(object=>{if('material' in object)objects.push(object);});
 // Only batch boundaries move to a posted task. Use a private channel per
 // prime so a concurrent context restore cannot consume another wake-up.
 let channel:MessageChannel|undefined;
 const pause=()=>{
  if(typeof window==='undefined'||typeof document==='undefined'||document.hidden||
     typeof navigator==='undefined'||navigator.maxTouchPoints!==0||
     typeof MessageChannel==='undefined')return yieldStartupTask();
  try{
   const pair=channel??=new MessageChannel();
   const next=new Promise<void>(resolve=>{pair.port1.onmessage=()=>resolve();});
   pair.port2.postMessage(null);
   return next;
  }catch{return yieldStartupTask();}
 };
 try{
  for(let start=0;start<objects.length;start+=128){
   if(start)await pause();
   assertPreparationEpoch(renderer,epoch);
   renderer.compile(new MaterialBatch(objects.slice(start,start+128)),camera,scene);
   gl.flush();
   assertPreparationEpoch(renderer,epoch);
  }
 }finally{
  channel?.port1.close();
  channel?.port2.close();
 }
}
