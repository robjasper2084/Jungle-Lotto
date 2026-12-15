import type {BufferGeometry,Material,Object3D,Skeleton,Texture} from 'three';

/** All callers share the same pending load, including startup warmup callers. */
export function shareModelPreparation(){
 let pending:Promise<void>|undefined;
 return (work:()=>Promise<void>)=>{
  if(pending)return pending;
  const task=Promise.resolve().then(work);
  pending=task;
  const clear=()=>{if(pending===task)pending=undefined;};
  void task.then(clear,clear);
  return task;
 };
}

/** Retire both acquired and late-arriving actor-owned assets after a failed
 * pair or disposal. Do not wait for a second request to fail before rejecting. */
export async function loadOwnedModelPair<T>(first:()=>Promise<T>,second:()=>Promise<T>,release:(asset:T)=>void,isDisposed:()=>boolean):Promise<[T,T]|undefined>{
 let abandoned=false;
 const acquired=new Set<T>(),released=new Set<T>();
 const retire=(asset:T)=>{if(!released.has(asset)){released.add(asset);release(asset);}};
 const retireAcquired=()=>{for(const asset of acquired)retire(asset);acquired.clear();};
 const load=async(start:()=>Promise<T>)=>{
  const asset=await start();
  if(abandoned||isDisposed())retire(asset);else acquired.add(asset);
  return asset;
 };
 try{
  if(isDisposed())return undefined;
  const pair=await Promise.all([load(first),load(second)]);
  if(isDisposed()){retireAcquired();return undefined;}
  return pair;
 }catch(error){abandoned=true;retireAcquired();throw error;}
}

/** Only call for this actor's privately loaded roots. A single weak receipt
 * prevents duplicate disposal of shared materials, textures and skeletons.
 * Do not close image sources: the loader/browser may share those elsewhere. */
export function releaseOwnedModel(root:Object3D,released:WeakSet<object>){
 const retire=(resource:{dispose():void}|undefined)=>{
  if(resource&&!released.has(resource)){released.add(resource);resource.dispose();}
 };
 root.traverse(node=>{
  const draw=node as Object3D&{geometry?:BufferGeometry;material?:Material|Material[];skeleton?:Skeleton};
  retire(draw.geometry);
  for(const material of draw.material?(Array.isArray(draw.material)?draw.material:[draw.material]):[]){
   for(const value of Object.values(material))if(value&&typeof value==='object'&&(value as Texture).isTexture)retire(value as Texture);
   retire(material);
  }
  retire(draw.skeleton);
 });
}
