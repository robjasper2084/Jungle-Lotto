import {planJeffersonBuildings,type JeffersonFront} from './jeffersonBuildings.ts';
import type {ParkTerrain} from './terrain.ts';

/** Speculative CPU work only. Never wait for a worker during assembly. */
export function stageJeffersonFronts(terrain:ParkTerrain){
 let worker:Worker|undefined,ready:JeffersonFront[]|undefined;
 if(typeof Worker!=='undefined')try{
  const job=worker=new Worker(new URL('./jeffersonFront.worker.ts',import.meta.url),{type:'module'});
  job.onmessage=({data}:MessageEvent<JeffersonFront[]>)=>{
   if(worker===job)ready=data;
   job.terminate();
  };
  job.onerror=job.onmessageerror=()=>job.terminate();
  job.postMessage(planJeffersonBuildings(terrain.map,(x,z)=>terrain.height(x,z)));
 }catch{worker?.terminate();worker=undefined;}
 return ()=>{
  worker?.terminate();worker=undefined;
  const value=ready;ready=undefined;
  return value;
 };
}
