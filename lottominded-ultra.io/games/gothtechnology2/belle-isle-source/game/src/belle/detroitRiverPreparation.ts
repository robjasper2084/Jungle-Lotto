import type * as T from 'three';
import {SceneWarmup} from './sceneWarmup.ts';

/** Keep island and auxiliary post compilation within the existing 90-second
 * hard ceiling. SceneWarmup keeps its original cancellation, epoch, uniform
 * reflection and async-completion checks. The 3-second draw fence is untouched. */
export function riverPreparationBudget(islandStarted:number,now:number){
 const remaining=90_000-(now-islandStarted);
 if(!Number.isFinite(remaining)||remaining<=0)throw Error('Graphics preparation deadline expired before river optics.');
 // SceneWarmup permits at most twice its inactivity budget, capped at 90 s.
 return Math.min(45_000,remaining/2);
}
type RiverOpticsPreparation={preparationRoot:T.Scene|null;preparationCamera:T.Camera;prepareCapture:(renderer:T.WebGLRenderer,transient?:boolean)=>()=>void};

export async function prepareDetroitRiverPost(renderer:T.WebGLRenderer,optics:RiverOpticsPreparation,scene:T.Scene,camera:T.Camera,busy:(value:boolean)=>void,islandStarted:number,
 tablet?:{releaseLandCapture?:boolean;deferEmpty?:ReadonlySet<T.Object3D>;submerged?:ReadonlySet<object>}){
 if(!optics.preparationRoot)return;
 const deadline=islandStarted+90_000,cancel=new AbortController();
 const remaining=riverPreparationBudget(islandStarted,performance.now())*2;
 const expire=()=>cancel.abort(Error('Graphics preparation deadline expired during river optics.'));
 const checkDeadline=()=>{if(performance.now()>=deadline)expire();cancel.signal.throwIfAborted();};
 const timeout=setTimeout(expire,Math.ceil(remaining));
 try{
  // Three selects linear, untone-mapped world programs on the capture target.
  // Warm them with the island camera and lights before switching back to display.
  const restore=optics.prepareCapture(renderer,tablet?.releaseLandCapture);
  try{
   checkDeadline();
   // This second world pass selects linear capture programs. Allow the same
   // bounded link overlap as the display world on parallel tablet drivers.
   // The small display post below still uses its ordinary queue.
   await new SceneWarmup(renderer,scene,camera,busy).prepare(undefined,cancel.signal,tablet?.deferEmpty,tablet?.submerged,!!tablet,'river-capture');
  }finally{restore();}
  checkDeadline();
  await new SceneWarmup(renderer,optics.preparationRoot,optics.preparationCamera,busy).prepare(undefined,cancel.signal,undefined,undefined,!!tablet);
  checkDeadline();
 }finally{clearTimeout(timeout);}
}

/** Share one capture pass per graphics lifetime. A failed launch can retry,
 * and a replaced context never inherits a previous renderer’s readiness. */
export function riverPreparationOnce(run:(started:number)=>Promise<void>){
 let pending:Promise<void>|undefined,epoch:AbortSignal|undefined;
 return (current:AbortSignal,started:number)=>{
  current.throwIfAborted();
  if(current===epoch&&pending)return pending;
  epoch=current;
  const task=run(started);
  pending=task;
  void task.catch(()=>{if(pending===task)pending=undefined;});
  return task;
 };
}
