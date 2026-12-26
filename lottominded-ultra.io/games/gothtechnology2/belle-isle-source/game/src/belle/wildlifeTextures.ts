import * as T from 'three';
import {warmTextureList,startupResource,type TextureInitializer} from './startupWork.ts';
import {retrySurfaceTexture} from './surfaceRetry.ts';

// The coat is a shader uniform and is invisible to the generic material walk.
// A texture retains its identity across a retry, including on standalone rigs.
function surface(url:string,name:string,srgb:boolean){
 const texture=new T.Texture<HTMLImageElement>();
 texture.name=name;texture.anisotropy=4;
 if(srgb)texture.colorSpace=T.SRGBColorSpace;
 let pending:Promise<void>|undefined;
 function load(){
  if(!pending){
   const loader=new T.ImageLoader(),controller=new AbortController();
   pending=retrySurfaceTexture(attempt=>startupResource(
    loader.loadAsync(url+(attempt?'?retry='+attempt:'')),attempt?14000:30000,name,()=>{},controller.signal
   ),controller.signal).then(image=>{
    texture.image=image;texture.needsUpdate=true;
   }).catch(error=>{pending=undefined;throw error;});
  }
  return pending;
 }
 return {texture,load};
}

const coat=surface('./belle/wildlife/coats.webp','Belle Isle animal coats',false);
const feathers=surface('./belle/birds/plumage.webp','Belle Isle · Higgsfield plumage',true);
export function wildlifeTexture(which:'coat'|'feathers'){
 const source=which==='coat'?coat:feathers;
 if(typeof Image!=='undefined'&&!source.texture.image)void source.load().catch(()=>{});
 return source.texture;
}
export async function prepareWildlifeTextures(renderer:TextureInitializer){
 if(typeof Image==='undefined')return;
 await Promise.all([coat.load(),feathers.load()]);
 await warmTextureList(renderer,[coat.texture,feathers.texture]);
}
