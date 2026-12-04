import type {ParkTerrain} from './terrain.ts';
import {getRockContactSurface} from './rockContacts.ts';
import {RideCore,type RideSpawn} from '../../runtime/ride-core/src/ridecore.ts';
import type {RiderProfile} from '../../runtime/ride-core/src/profiles.ts';

/** Guide coordinates describe the person's arrival, while RideCore reset
 * describes the parked wheel. Ask the real dismount controller where a clear
 * side step ends, then validate a parking point that lands at the requested
 * coordinate. No controller fields or collision rules are bypassed. */
export function planDogRockGuideArrival(terrain:ParkTerrain,view:{x:number;z:number;heading:number},profile?:RiderProfile):RideSpawn|null{
 if(![view.x,view.z,view.heading].every(Number.isFinite)||!terrain.land(view.x,view.z)||terrain.obstructed(view.x,view.z,.6))return null;
 const probe=(x:number,z:number)=>{
  if(!terrain.land(x,z)||terrain.obstructed(x,z,.6))return null;
  const spawn={position:{x,y:terrain.height(x,z),z},headingY:view.heading};
  const core=new RideCore(terrain,{spawn,profile});core.advance(1/60,{dismount:true,instantDismount:true});
  return core.current.footMode===2&&core.current.footBlend===1?{spawn,pose:core.current}:null;
 };
 const initial=probe(view.x,view.z);if(!initial)return null;
 const dx=initial.pose.x-view.x,dz=initial.pose.z-view.z;
 for(const side of [1,-1]){
  const corrected=probe(view.x-dx*side,view.z-dz*side);
  if(corrected&&Math.hypot(corrected.pose.x-view.x,corrected.pose.z-view.z)<1e-6)return corrected.spawn;
 }
 return null;
}
/** Read-only Guide location beside the actual mapped low boulder. The player
 * walks a clear parallel line while the following dog's normal side offset
 * crosses the visible stone. This never changes a dog/player pose itself. */
export function dogRockInspection(terrain:ParkTerrain){
 const surface=getRockContactSurface(terrain);if(!surface)return null;const profile=surface.snapshot().profile;
 const candidate=profile==='review'?{id:'boulder:31',x:2503.64,z:292.53,heading:Math.PI/6,start:{x:2502.58105125979,z:290.695846979346}}:{id:'boulder:15',x:2388.45,z:208.92,heading:Math.PI/12,start:{x:2387.909193029348,z:206.90168090843946}};
 const rock=surface.sample(candidate.x,candidate.z,5,5);if(!rock||rock.id!==candidate.id)return null;
 const heading=candidate.heading,forward={x:Math.sin(heading),z:Math.cos(heading)},side={x:Math.cos(heading),z:-Math.sin(heading)},start=candidate.start;
 const x=start.x-side.x*1.35-forward.x*.15,z=start.z-side.z*1.35-forward.z*.15;
 const end={x:x+forward.x*6,z:z+forward.z*6};
 // The High artwork's rear shoulder needs another metre for the whole
 // calibrated paw envelope to leave the visible stone before recall stops.
 // Look back across the rock from an oblique orbit on the far side. Keeping
 // this separate from heading preserves the recall path and keeps the
 // approaching paws beside the player's silhouette. The tested obliquity
 // also keeps the whole animated dog inside a 320×568 portrait viewport.
 const exit=profile==='review'?1:0,recall={x:2*candidate.x-start.x+forward.x*exit,z:2*candidate.z-start.z+forward.z*exit,heading,cameraYaw:Math.PI-.442};
 for(const point of [{x,z},recall])if(!terrain.land(point.x,point.z)||terrain.obstructed(point.x,point.z,.6)||terrain.raycastCamera({x:point.x,y:terrain.height(point.x,point.z)+.1,z:point.z},{x:0,y:1,z:0},1.8,.6)!==null)return null;
 for(let i=0;i<=30;i++){const px=x+(end.x-x)*i/30,pz=z+(end.z-z)*i/30;if(!terrain.land(px,pz)||terrain.obstructed(px,pz,.6))return null;}
 return Object.freeze({x,z,heading,cameraYaw:0,recall:Object.freeze(recall),rockId:rock.id,rock:Object.freeze({x:candidate.x,z:candidate.z,height:rock.y}),walkDistance:6,walkTo:Object.freeze(end),contactProfile:profile,requiredQuality:null,instructions:'Enable the Boerboel, visit this rock, and choose Stay. Visit the far side of the rock, then choose Come. Your dog crosses the actual visible stone and returns to ground.'});
}
