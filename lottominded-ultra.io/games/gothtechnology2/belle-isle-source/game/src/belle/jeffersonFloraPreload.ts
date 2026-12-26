import * as T from 'three';
import {jeffersonFloraMaterial,type JeffersonFloraModel} from './jeffersonFloraModels.ts';

export type PreparedPlant=Omit<JeffersonFloraModel,'material'|'geometry'>&{
 compact:boolean;
 name:string;
 metadata:Record<string,unknown>;
 box:number[];
 sphere:number[];
 attributes:{name:string;array:Float32Array;size:number}[];
};

type Job={worker:Worker;plants?:PreparedPlant[]};
const jobs=new WeakMap<T.Scene,Job>();

/** Prepare only the authored local models. Placement, seasonal materials,
 * visibility and scene attachment still belong to the live scene. */
export function primeJeffersonFlora(scene:T.Scene){
 if(typeof Worker==='undefined'||jobs.has(scene))return;
 let worker:Worker|undefined;
 try{
  worker=new Worker(new URL('./jeffersonFlora.worker.ts',import.meta.url),{type:'module'});
  const job:Job={worker};
  jobs.set(scene,job);
  worker.onmessage=({data}:MessageEvent<PreparedPlant[]>)=>{
   job.plants=data;
   job.worker.terminate();
  };
  worker.onerror=worker.onmessageerror=()=>job.worker.terminate();
  worker.postMessage(null);
 }catch{worker?.terminate();jobs.delete(scene);}
}

/** Never wait on the speculative job. On a miss the caller builds the exact
 * same models in the original order, yielding between species. */
export function takeJeffersonFlora(scene:T.Scene){
 const job=jobs.get(scene);
 if(!job)return;
 jobs.delete(scene);job.worker.terminate();
 return job.plants;
}

export function restoreJeffersonFloraModel(plant:PreparedPlant):JeffersonFloraModel{
 const {species,detail,bounds,leafCount,flowerCount,triangleCount,box,sphere}=plant;
 const geometry=new T.BufferGeometry();
 geometry.name=plant.name;
 geometry.userData=plant.metadata;
 for(const a of plant.attributes)geometry.setAttribute(a.name,new T.BufferAttribute(a.array,a.size));
 geometry.boundingBox=new T.Box3(new T.Vector3().fromArray(box),new T.Vector3().fromArray(box,3));
 geometry.boundingSphere=new T.Sphere(new T.Vector3().fromArray(sphere),sphere[3]);
 return {species,detail,geometry,material:jeffersonFloraMaterial(species),bounds,leafCount,flowerCount,triangleCount};
}
