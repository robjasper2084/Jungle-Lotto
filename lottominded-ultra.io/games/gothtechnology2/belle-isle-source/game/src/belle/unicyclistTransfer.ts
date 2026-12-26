import {FileLoader,LoaderUtils} from 'three';
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

/** Use Three's ordinary manager (including its pinned URL replacements).
 * No GLTF parsing, dependencies, GPU objects or scene changes until consumed. */
export function stageUnicyclistModel(url:string){
 const file=new FileLoader().setResponseType('arraybuffer');
 let pending:Promise<ArrayBuffer|string|undefined>|undefined=file.loadAsync(url).catch(()=>undefined);
 return async(loader:GLTFLoader)=>{
  const job=pending;pending=undefined;
  const bytes=await job;
  return bytes instanceof ArrayBuffer?loader.parseAsync(bytes,LoaderUtils.extractUrlBase(url)):loader.loadAsync(url);
 };
}
