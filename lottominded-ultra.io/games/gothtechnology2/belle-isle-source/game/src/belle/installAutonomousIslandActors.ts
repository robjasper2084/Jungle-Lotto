import type * as T from 'three';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import type {createWorld} from './world.ts';
import {AutonomousJetsonPatrol} from './autonomousJetsonPatrol.ts';
import {AutonomousUnicyclist} from './autonomousUnicyclist.ts';

type IslandWorld=Awaited<ReturnType<typeof createWorld>>;

/**
 * Attach the two optional autonomous island actors OUTSIDE the historically
 * source-pinned wildlife/collision world authority. This composes with the
 * existing displayed-water view and ecology wrappers without changing a byte
 * of the reviewed world.ts, its collision support or native render geometry.
 *
 * World update still runs first, including roadTraffic; as in the earlier
 * integrated version, the unicyclist sees that frame's car positions and
 * roadTraffic observes the pedestrian/cyclist actor on its following step.
 * Jetson and rider presentation remain independent of the player's controls.
 */
export function installAutonomousIslandActors(
 world:IslandWorld,scene:T.Scene,terrain:ParkTerrain,map:ParkMap
){
 const unicyclist=new AutonomousUnicyclist(scene,terrain,map);
 const jetsonPatrol=new AutonomousJetsonPatrol(scene,terrain,map);
 const originalUpdate=world.update;
 world.update=(...args:Parameters<IslandWorld['update']>)=>{
  originalUpdate.apply(world,args);
  const [time,x,z,,running=true,allowDeferred=true]=args;
  const advance=running&&allowDeferred;
  unicyclist.update(time,x,z,advance,
   scene.userData.roadFleetEnabled===false?[]:scene.userData.roadFleetVehicles??[]);
  jetsonPatrol.update(time,x,z,advance);
 };
 // Preserve the original diagnostic interface for existing test consumers.
 Object.assign(world,{
  autonomousUnicyclistDiagnostics:()=>unicyclist.diagnostics,
  autonomousJetsonDiagnostics:()=>jetsonPatrol.diagnostics,
 });
 const params=new URLSearchParams(location.search);
 if(params.has('check')){
  (window as Window&{autonomousJetsonStatus?:()=>unknown}).autonomousJetsonStatus=
   ()=>jetsonPatrol.diagnostics;
 }
 window.addEventListener('pagehide',event=>{
  if(event.persisted)return;
  unicyclist.dispose();jetsonPatrol.dispose();
  if(params.has('check'))
   Reflect.deleteProperty(window,'autonomousJetsonStatus');
 });
 return {unicyclist,jetsonPatrol};
}
