import type {Scene} from 'three';
import type {ParkTerrain} from './terrain.ts';
import type {MapleSite,CanopySource,CanopyResult} from './referenceMaples.ts';

type Job={worker:Worker;source:CanopySource;result?:CanopyResult};
const jobs=new WeakMap<Scene,Job>();
export function startCanopies(scene:Scene,source:CanopySource){
 if(jobs.has(scene))return;
 let worker:Worker|undefined;
 try{
  worker=new Worker(new URL('./referenceMaples.worker.ts',import.meta.url),{type:'module'});
  const job:Job={worker,source};jobs.set(scene,job);
  worker.onmessage=({data}:MessageEvent<CanopyResult>)=>{job.result=data;job.worker.terminate();};
  worker.onerror=worker.onmessageerror=()=>job.worker.terminate();
  worker.postMessage(source);
 }catch{worker?.terminate();jobs.delete(scene);}
}

// Always recheck the live sites. Changed terrain, a blocked worker or a slow
// result falls back to the original in-order generation before publication.
export function takeCanopies(scene:Scene,terrain:ParkTerrain,sites:MapleSite[],seed:number){
 const job=jobs.get(scene);if(!job)return;
 jobs.delete(scene);job.worker.terminate();
 const {source,result}=job;
 if(!result||source.seed!==seed||source.sites.length!==sites.length)return;
 if(!sites.every(({x,z,h,r},i)=>{
  const p=source.sites[i];
  return p.x===x&&p.z===z&&p.h===h&&p.r===r&&p.y===terrain.height(x,z);
 }))return;
 return result;
}
