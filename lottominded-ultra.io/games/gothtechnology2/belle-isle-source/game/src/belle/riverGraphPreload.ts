import type {ParkTerrain} from './terrain.ts';
import type {RiverGraph} from './riverGraph.ts';

type Job={worker:Worker;result?:RiverGraph};
const jobs=new WeakMap<ParkTerrain,Job>();

/** Only used during initial world assembly, before traffic, boulders or later
 * buildings attach. The worker receives the same prepared map as the main
 * connected terrain constructor. No renderer or model state crosses threads. */
export function primeRiverGraph(terrain:ParkTerrain){
 if(typeof Worker==='undefined'||jobs.has(terrain))return;
 let worker:Worker|undefined;
 try{
  worker=new Worker(new URL('./riverGraph.worker.ts',import.meta.url),{type:'module'});
  const job:Job={worker};
  jobs.set(terrain,job);
  worker.onmessage=({data}:MessageEvent<RiverGraph|undefined>)=>{
   job.result=data;job.worker.terminate();
  };
  worker.onerror=worker.onmessageerror=()=>job.worker.terminate();
  worker.postMessage(terrain.map);
 }catch{worker?.terminate();jobs.delete(terrain);}
}

/** Never block startup waiting for a speculative job. Slow, unavailable
 * and failed workers retain the original live terrain calculation. */
export function takeRiverGraph(terrain:ParkTerrain){
 const job=jobs.get(terrain);
 if(!job)return;
 jobs.delete(terrain);
 job.worker.terminate();
 return job.result;
}
