import type {Camera,Light,Material,Object3D,Scene,WebGLRenderer} from 'three';

type Kind='seabreacher-berths'|'hydroplane'|'speedboat'|'coast-guard'|'boat-club';
const roots=new WeakMap<Scene,Map<Object3D,Kind>>();
/** Register the existing scene-owned object, not a clone or another load. */
export function registerMaritimeRoot(scene:Scene,root:Object3D,kind:Kind){
 let group=roots.get(scene);
 if(!group){group=new Map();roots.set(scene,group);}
 group.set(root,kind);
}
function visibleInScene(root:Object3D,scene:Scene){
 for(let node:Object3D|null=root;node;node=node.parent){
  if(!node.visible)return false;
  if(node===scene)return true;
 }
 return false;
}
type Program={program:WebGLProgram;getUniforms():unknown;getAttributes():unknown};
type ProgramProperties={programs?:Map<string,Program>};
export type MaritimePreparationReceipt={
 roots:Record<string,number>;drawables:number;materials:number;programs:number;verified:number;reused:number;
 lights:Record<string,number>;mappedShadows:boolean;
};
const yieldTask=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
/** Loading-lock-only program preparation. Compile the real, visible maritime
 * drawables against the complete live scene light state. The synthetic batch
 * has no children or lights, never joins the world, and allocates no geometry.
 * Cache only validated live program objects within one flight preparation.
 * Never infer shader-key equality from the light count. The actual color and
 * shadow draws and their GPU fence are still required by the caller. */
export function createMaritimeProgramWarmup(renderer:WebGLRenderer,scene:Scene,makeBatch:()=>Object3D,check:()=>void){
 const gl=renderer.getContext();
 const verified=new WeakMap<Program,WebGLProgram>();
 return async(camera:Camera):Promise<MaritimePreparationReceipt>=>{
  const deadline=performance.now()+45000;
  const current=()=>{
   check();
   if(gl.isContextLost()||renderer.getContext()!==gl)throw Error('Graphics context changed during maritime preparation');
   if(performance.now()>=deadline)throw Error('Maritime shader preparation timed out');
  };
  current();
  const rootCounts:Record<string,number>={},lights:Record<string,number>={};
  const drawables=new Set<Object3D>();
  for(const [root,kind] of roots.get(scene)??[]){
   if(!visibleInScene(root,scene))continue;
   rootCounts[kind]=(rootCounts[kind]??0)+1;
   root.traverseVisible(object=>{
    if('material' in object&&object.layers.test(camera.layers))drawables.add(object);
   });
  }
  scene.traverseVisible(object=>{
   const light=object as Light;
   if(light.isLight&&light.layers.test(camera.layers)){
    lights[light.type]=(lights[light.type]??0)+1;
    if(light.castShadow)lights[light.type+'Shadow']=(lights[light.type+'Shadow']??0)+1;
   }
  });
  const list=[...drawables],materials=new Set<Material>(),programs=new Set<Program>();
  for(let offset=0;offset<list.length;offset+=64){
   current();
   const batch=makeBatch();
   const slice=list.slice(offset,offset+64);
   batch.traverse=callback=>{for(const object of slice)callback(object);};
   for(const material of renderer.compile(batch,camera,scene))materials.add(material);
   current();
   if(offset+64<list.length){await yieldTask();current();}
  }
  for(const material of materials){
   const entries=(renderer.properties.get(material) as ProgramProperties).programs;
   if(!entries?.size)throw Error('Maritime material program unavailable: '+material.name);
   for(const program of entries.values())programs.add(program);
  }
  const pending=new Set<Program>();let reused=0,count=0;
  for(const entry of programs){
   if(!entry.program)throw Error('Maritime shader handle unavailable');
   if(verified.get(entry)===entry.program)reused++;else pending.add(entry);
  }
  if(pending.size){
   const parallel=gl.getExtension('KHR_parallel_shader_compile');
   gl.flush();
   let sliceStart=performance.now();
   while(pending.size){
    current();
    for(const entry of pending){
     current();
     const handle=entry.program;
     if(parallel&&!gl.getProgramParameter(handle,parallel.COMPLETION_STATUS_KHR))continue;
     if(!gl.getProgramParameter(handle,gl.LINK_STATUS))throw Error('Maritime shader failed to link');
     current();
     entry.getUniforms();current();
     entry.getAttributes();current();
     if(entry.program!==handle)throw Error('Maritime shader handle changed during reflection');
     verified.set(entry,handle);pending.delete(entry);count++;
     if(performance.now()-sliceStart>=8){await yieldTask();current();sliceStart=performance.now();}
    }
    if(pending.size){await new Promise<void>(resolve=>setTimeout(resolve,10));current();}
   }
  }
  current();
  return {roots:rootCounts,drawables:drawables.size,materials:materials.size,programs:programs.size,verified:count,reused,lights,mappedShadows:renderer.shadowMap.enabled};
 };
}
