import {loadStartupBytes} from './startupAssets.ts';
import {decodeStreetTiles,type StreetSource} from './streetGeometry.ts';
import type {StreetPlan} from './streetPlan.ts';

async function loadStreets(){
 const response=await fetch('./belle/street-details.json');
 if(!response.ok)throw Error('Street details '+response.status);
 const plan=await response.json() as StreetPlan&Pick<StreetSource,'stride'|'materials'>;
 const data=new Float32Array(await loadStartupBytes('./belle/street-details.bin'));
 plan.boxes=[];
 return {plan,source:{data,stride:plan.stride,materials:plan.materials}};
}

/** Start the required transfer while shoreline construction is underway.
 * Keep the 1.6 MB source for local fallback. Only the finished typed arrays
 * move between threads; no material, renderer or canvas work is speculative. */
export function stageStreetDetails(enabled:boolean){
 let worker:Worker|undefined,prepared:ReturnType<typeof decodeStreetTiles>|undefined;
 let pending=enabled?loadStreets().then(input=>{
  if(typeof Worker!=='undefined')try{
   const job=worker=new Worker(new URL('./streetGeometry.worker.ts',import.meta.url),{type:'module'});
   job.onmessage=({data})=>{if(worker===job)prepared=data;job.terminate();};
   job.onerror=job.onmessageerror=()=>job.terminate();
   job.postMessage(input.source);
  }catch{worker?.terminate();}
  return input;
 }).catch(()=>undefined):undefined;
 return async()=>{
  const request=pending;pending=undefined;
  const input=await request??await loadStreets();
  worker?.terminate();worker=undefined;
  const geometry=prepared??decodeStreetTiles(input.source);prepared=undefined;
  return {plan:input.plan,geometry};
 };
}
