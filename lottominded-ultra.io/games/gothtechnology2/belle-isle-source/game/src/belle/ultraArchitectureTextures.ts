import * as T from 'three';
import type {Surface} from './realisticMaterialRules.ts';
import {startupResource,warmTextureList,yieldStartupTask} from './startupWork.ts';
const families=['concrete','limestone','brick'] as const;
type Family=typeof families[number];
const isFamily=(kind:Surface):kind is Family=>(families as readonly string[]).includes(kind);
type Binding={base:T.Texture;uniform:{value:T.Texture}};
type Loader=(kind:Family,signal:AbortSignal)=>Promise<T.Texture>;
/** No extra shader sampler or material program variant: only the existing
 * color uniform changes, with shared references for all meshes of a family. */
export class UltraArchitectureTextures {
 private bindings=new Map<Family,Binding>();
 private owned=new Map<Family,T.Texture>();
 private pending?:Promise<void>;
 private controller?:AbortController;
 private enabled=false;
 private readonly load:Loader;
 private readonly prepare:(texture:T.Texture,signal:AbortSignal)=>Promise<unknown>;
 private tail?:Promise<void>;
 constructor(load:Loader,prepare:(texture:T.Texture,signal:AbortSignal)=>Promise<unknown>){this.load=load;this.prepare=prepare;}
 bind(kind:Surface,base:T.Texture):{value:T.Texture}{
  if(!isFamily(kind))return {value:base};
  let binding=this.bindings.get(kind);
  if(!binding){binding={base,uniform:{value:this.owned.get(kind)??base}};this.bindings.set(kind,binding);}
  // An unrelated source texture must not inherit another material's binding.
  if(binding.base!==base)return {value:base};
  return binding.uniform;
 }
 get stats(){return {enabled:this.enabled,resident:[...this.owned.keys()],pending:!!this.pending};}
 disable(){
  this.enabled=false;this.controller?.abort();this.controller=undefined;this.pending=undefined;
  for(const b of this.bindings.values())b.uniform.value=b.base;
  for(const texture of this.owned.values())texture.dispose();
  this.owned.clear();
 }
 enable():Promise<void>{
  if(this.pending)return this.pending;
  if(this.enabled&&this.owned.size===families.length)return Promise.resolve();
  this.enabled=true;
  const controller=new AbortController();this.controller=controller;
  const staged=new Map<Family,T.Texture>();
  const previous=this.tail;
  const task=(async()=>{
   try{
    // A rapid off/on switch cannot overlap the previous preparation lane.
    if(previous)await previous.catch(()=>{});
    if(controller.signal.aborted)throw controller.signal.reason;
    for(const kind of families){
     const texture=await this.load(kind,controller.signal);
     staged.set(kind,texture);
     if(controller.signal.aborted)throw controller.signal.reason;
     await this.prepare(texture,controller.signal);
     if(controller.signal.aborted)throw controller.signal.reason;
     await yieldStartupTask();
    }
    if(controller.signal.aborted||this.controller!==controller)throw Error('Ultra selection changed');
    // Publish only after every color is prepared. High remains visible until then.
    this.owned=staged;
    for(const [kind,b] of this.bindings)b.uniform.value=staged.get(kind)??b.base;
   }catch(error){
    for(const texture of staged.values())texture.dispose();
    if(!controller.signal.aborted&&this.controller===controller){this.enabled=false;throw error;}
   }
  })();
  this.pending=task;this.tail=task;
  void task.finally(()=>{if(this.pending===task)this.pending=undefined;if(this.tail===task)this.tail=undefined;}).catch(()=>{});
  return task;
 }
}
const tiers=new WeakMap<T.WebGLRenderer,UltraArchitectureTextures>();
function tier(renderer:T.WebGLRenderer){
 let value=tiers.get(renderer);
 if(!value){
  value=new UltraArchitectureTextures(async(kind,signal)=>{
   const loader=new T.TextureLoader();
   const texture=await startupResource(loader.loadAsync('./belle/ultra-skins/'+kind+'-color.webp'),25000,'Ultra architectural texture',t=>t.dispose(),signal);
   try{
    const image=texture.image as {width:number;height:number};
    if(image.width!==4096||image.height!==4096)throw Error('Incorrect Ultra texture dimensions');
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.needsUpdate=true;
    return texture;
   }catch(error){texture.dispose();throw error;}
  },(texture,signal)=>warmTextureList(renderer,[texture],signal));
  const owner=value;
  renderer.domElement?.addEventListener('webglcontextlost',()=>owner.disable());
  tiers.set(renderer,value);
 }
 return value;
}
export function ultraArchitecturalColorUniform(renderer:T.WebGLRenderer,kind:Surface,base:T.Texture){
 return renderer&&isFamily(kind)?tier(renderer).bind(kind,base):{value:base};
}
export function disableUltraArchitecturalTextures(renderer:T.WebGLRenderer){tiers.get(renderer)?.disable();}
export function prepareUltraArchitecturalTextures(renderer:T.WebGLRenderer,enabled:boolean){
 if(!enabled||renderer.capabilities.maxTextureSize<4096){disableUltraArchitecturalTextures(renderer);return Promise.resolve();}
 return tier(renderer).enable();
}
export function ultraArchitectureStats(renderer:T.WebGLRenderer){return tiers.get(renderer)?.stats??{enabled:false,resident:[],pending:false};}
