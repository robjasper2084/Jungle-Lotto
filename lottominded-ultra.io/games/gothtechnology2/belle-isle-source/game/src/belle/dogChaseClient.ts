import {DOG_CHASE_LIMITS,type DogChaseRequest,type DogChaseResult,type DogChaseMessage,type DogChaseCancel} from './dogChasePlan.ts';

export type DogChaseWorkerPort={postMessage:(value:DogChaseMessage|DogChaseCancel)=>void;terminate:()=>void;
 onmessage:((event:MessageEvent<DogChaseResult>)=>void)|null;onerror:((event:ErrorEvent)=>void)|null;onmessageerror:((event:MessageEvent)=>void)|null};
export type DogChasePlannerStatus='idle'|'planning'|'ready'|'unavailable';
type Options={workerFactory?:()=>DogChaseWorkerPort;now?:()=>number;timeoutMs?:number};

/** Actual background worker, with 200 ms request spacing and immediate
 * generation cancellation. Worker failure holds the dog; it never invokes
 * a main-thread A* fallback or carries a stale chase across Come/Follow. */
export function createDogChasePlanner(options:Options={}){
 const now=options.now??(()=>performance.now());let worker:DogChaseWorkerPort|undefined;
 let status:DogChasePlannerStatus='idle',latest:DogChaseResult|null=null,error:string|null=null;
 let generation=-1,requestId=0,lastRequest=-Infinity,disposed=false,timeout:ReturnType<typeof setTimeout>|undefined;
 const evidence={started:false,requests:0,replies:0,completed:0,staleRejected:0,cancellations:0};
 const timeoutMs=options.timeoutMs??DOG_CHASE_LIMITS.workerTimeoutMs;
 const clearWatchdog=()=>{if(timeout!==undefined)clearTimeout(timeout);timeout=undefined;};
 const unavailable=(message:string)=>{clearWatchdog();requestId++;status='unavailable';latest=null;error=message;worker?.terminate();worker=undefined;};
 try{
  worker=options.workerFactory?.()??new Worker(new URL('./dogChase.worker.ts',import.meta.url),{type:'module'});
  evidence.started=true;
  worker.onmessage=event=>{
   const result=event.data;
   evidence.replies++;
   if(disposed||status==='unavailable'||!result||result.requestId!==requestId||result.generation!==generation){evidence.staleRejected++;return;}
   clearWatchdog();
   if(!['route','stand-off','blocked','no-target','invalid-grid'].includes(result.status)||!Array.isArray(result.path)||result.path.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z))){unavailable('Chase worker returned invalid navigation data');return;}
   latest=result;status='ready';error=null;evidence.completed++;
  };
  worker.onerror=event=>{event.preventDefault?.();unavailable('Chase worker unavailable: '+(event.message||'worker failed'));};
  worker.onmessageerror=()=>unavailable('Chase worker message could not be read');
 }catch(cause){unavailable('Chase worker unavailable: '+String(cause));}
 return {
  get latest(){return latest;},get status(){return status;},get error(){return error;},
  snapshot(){return Object.freeze({...evidence,status,generation,requestId,navRevision:latest?.navRevision??null,error});},
  request(input:DogChaseRequest){
   if(disposed||!worker||!Number.isInteger(input.generation)||input.generation<generation)return false;
   if(input.generation>generation){generation=input.generation;latest=null;requestId++;clearWatchdog();status='idle';}
   const time=now();if(!Number.isFinite(time)||time-lastRequest<DOG_CHASE_LIMITS.replanMs)return false;
   lastRequest=time;const message:DogChaseMessage={...input,type:'plan',requestId:++requestId};
   try{worker.postMessage(message);evidence.requests++;status='planning';if(timeout===undefined)timeout=setTimeout(()=>unavailable('Chase planning timed out; hold or recall the dog'),timeoutMs);return true;}
   catch(cause){unavailable('Chase request failed: '+String(cause));return false;}
  },
  cancel(nextGeneration:number){
   if(disposed||!Number.isInteger(nextGeneration)||nextGeneration<generation)return;
   generation=nextGeneration;requestId++;latest=null;clearWatchdog();if(status!=='unavailable')status='idle';evidence.cancellations++;
   try{worker?.postMessage({type:'cancel',generation,requestId});}catch(cause){unavailable('Chase cancellation failed: '+String(cause));}
  },
  dispose(){if(disposed)return;disposed=true;requestId++;latest=null;clearWatchdog();worker?.terminate();worker=undefined;status='unavailable';}
 };
}
