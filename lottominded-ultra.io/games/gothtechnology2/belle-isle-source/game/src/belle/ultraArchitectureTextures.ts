import {surfaceAnisotropy} from './displayClarity.ts';
import * as T from 'three';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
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
 private readonly finish:()=>void;
 constructor(load:Loader,prepare:(texture:T.Texture,signal:AbortSignal)=>Promise<unknown>,finish=()=>{}){this.load=load;this.prepare=prepare;this.finish=finish;}
 bind(kind:Surface,base:T.Texture):{value:T.Texture}{
  if(!isFamily(kind))return {value:base};
  let binding=this.bindings.get(kind);
  if(!binding){binding={base,uniform:{value:this.owned.get(kind)??base}};this.bindings.set(kind,binding);}
  // An unrelated source texture must not inherit another material's binding.
  if(binding.base!==base)return {value:base};
  return binding.uniform;
 }
 get stats(){return {enabled:this.enabled,resident:[...this.owned.keys()],pending:!!this.pending};}
 get compressedBytes(){return [...this.owned.values()].reduce((sum,t)=>sum+compressedColorBytes(t),0);}
 get gpuFormats(){return [...this.owned.values()].map(t=>t.format);}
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
   }finally{this.finish();}
  })();
  this.pending=task;this.tail=task;
  void task.finally(()=>{if(this.pending===task)this.pending=undefined;if(this.tail===task)this.tail=undefined;}).catch(()=>{});
  return task;
 }
}
/** Report the actual transcoded bytes rather than WebP or KTX2 file size. */
export function compressedColorBytes(texture:T.Texture){
 if(!(texture instanceof T.CompressedTexture)||Number(texture.format)===Number(T.RGBAFormat))return 0;
 return texture.mipmaps.reduce((sum,mip)=>sum+mip.data.byteLength,0);
}
export function validateUltraColor(texture:T.Texture){
 if(!(texture instanceof T.CompressedTexture)||Number(texture.format)===Number(T.RGBAFormat)||texture.image.width!==4096||texture.image.height!==4096||texture.mipmaps.length!==13||!compressedColorBytes(texture))throw Error('Ultra requires a GPU-compressed 4096-square color map with complete mips');
 for(let i=0;i<13;i++){
  const mip=texture.mipmaps[i],size=Math.max(1,4096>>i);
  if(mip.width!==size||mip.height!==size||!mip.data.byteLength)throw Error('Incomplete Ultra mip chain');
 }
 return compressedColorBytes(texture);
}
export function ultraColorBudget(coarse:boolean){return (coarse?48:96)*1024*1024;}
export function configureUltraCompression(config:Pick<KTX2Loader['workerConfig'],'bptcSupported'|'dxtSupported'>,coarse:boolean,srgbDxt:boolean){
 // Three prefers BC7 over BC1. Three opaque BC7 mip chains need 64 MiB,
 // while BC1 fits the touch budget at 32 MiB. Only narrow detected formats.
 if(coarse&&config.dxtSupported&&srgbDxt)config.bptcSupported=false;
}
export function ultraColorSupported(renderer:T.WebGLRenderer){
 if(renderer.capabilities.maxTextureSize<4096)return false;
 // ETC1S cannot be assumed to transcode into ASTC. Only admit a supported
 // GPU-compressed destination and still verify the actual result afterward.
 return ['WEBGL_compressed_texture_etc','WEBGL_compressed_texture_etc1','WEBGL_compressed_texture_s3tc','EXT_texture_compression_bptc','WEBGL_compressed_texture_pvrtc'].some(name=>renderer.extensions.has(name));
}
const tiers=new WeakMap<T.WebGLRenderer,UltraArchitectureTextures>();
function tier(renderer:T.WebGLRenderer){
 let value=tiers.get(renderer);
 if(!value){
  let loader:KTX2Loader|undefined,stagedBytes=0,deadline=0;
  value=new UltraArchitectureTextures(async(kind,signal)=>{
   if(!loader){
    loader=new KTX2Loader().setTranscoderPath('./belle/jefferson-photo-review/basis/').setWorkerLimit(1).detectSupport(renderer);
    configureUltraCompression(loader.workerConfig,matchMedia('(pointer: coarse)').matches,renderer.extensions.has('WEBGL_compressed_texture_s3tc_srgb'));
    stagedBytes=0;deadline=performance.now()+25000;
   }
   const remaining=Math.floor(deadline-performance.now());
   if(remaining<=0)throw Error('Ultra optional texture preparation deadline exceeded');
   const texture=await startupResource(loader.loadAsync('./belle/ultra-skins/'+kind+'-color.ktx2'),remaining,'Ultra architectural KTX2 texture',t=>t.dispose(),signal);
   try{
    const bytes=validateUltraColor(texture);
    if(stagedBytes+bytes>ultraColorBudget(matchMedia('(pointer: coarse)').matches))throw Error('Ultra GPU color texture budget exceeded');
    stagedBytes+=bytes;
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=surfaceAnisotropy(renderer);
    // The encoder supplied sRGB-filtered mip levels and the Y-flipped source.
    // Do not ask WebGL to generate mipmaps or decompress the texture.
    texture.generateMipmaps=false;texture.flipY=false;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
    return texture;
   }catch(error){texture.dispose();throw error;}
  },async(texture,signal)=>{
   await warmTextureList(renderer,[texture],signal);
   if(performance.now()>deadline)throw Error('Ultra optional texture preparation deadline exceeded');
  },()=>{loader?.dispose();loader=undefined;stagedBytes=0;deadline=0;});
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
 if(!enabled||!ultraColorSupported(renderer)){disableUltraArchitecturalTextures(renderer);return Promise.resolve();}
 return tier(renderer).enable();
}
export function ultraArchitectureStats(renderer:T.WebGLRenderer){
 const owner=tiers.get(renderer);
 return {...(owner?.stats??{enabled:false,resident:[],pending:false}),compressedBytes:owner?.compressedBytes??0,gpuFormats:owner?.gpuFormats??[]};
}
