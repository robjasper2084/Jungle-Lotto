import {Group,type Camera,type Object3D,type Scene,type WebGLRenderer} from 'three';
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

/** Split the initial Metal submission only. SceneWarmup.prepare still checks
 * all programs, textures and shadow variants before any view is accepted. */
export async function primeMetalIsland(renderer:WebGLRenderer,scene:Scene,camera:Camera){
 const gl=renderer.getContext();
 if(!renderer.shadowMap.enabled||!gl.getExtension('KHR_parallel_shader_compile'))return;
 const epoch=preparationEpoch(renderer);
 assertPreparationEpoch(renderer,epoch);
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
