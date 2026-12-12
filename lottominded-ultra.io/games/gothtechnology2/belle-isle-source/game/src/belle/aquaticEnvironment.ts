import type {ShipWake} from './riverTraffic.ts';
import type {NativeFishCurrent,NativeFishWake} from './nativeFishEnvironment.ts';

// Authored gameplay tuning in world metres/second, not live river measurements.
// X increases east, Z south. Sheltered inland water has no imposed through-flow.
export const AUTHORED_RIVER_CURRENT=Object.freeze({x:-.12,z:.08});
export function sampleAuthoredWaterCurrent(waterY:number,out:NativeFishCurrent){
 out.x=waterY===0?AUTHORED_RIVER_CURRENT.x:0;
 out.z=waterY===0?AUTHORED_RIVER_CURRENT.z:0;
 return out;
}

export type PhysicalShipWake=ShipWake&{waterY?:number;y?:number};
/** Preserve the existing player/fleet then traffic selection exactly, without
 * allocating concatenated arrays for every main/reflection/secondary view. */
export function collectShipWakes(out:PhysicalShipWake[],player:PhysicalShipWake|null,
 fleet:readonly PhysicalShipWake[]|null|undefined,traffic:readonly PhysicalShipWake[]){
 out.length=0;
 if(fleet!=null){for(const wake of fleet){if(out.length===4)break;out.push(wake);}}
 else if(player)out.push(player);
 for(const wake of traffic){if(out.length===4)break;out.push(wake);}
 return out;
}

/** A reusable four-entry bridge between the actual renderer wake sources and
 * school simulation. A river wake cannot affect an inland school by proximity. */
export function createFishWakeBridge(datum:(x:number,z:number)=>number){
 const pool=Array.from({length:4},()=>({x:0,z:0,dx:0,dz:1,length:1,width:1,power:0,waterY:0,y:0}));
 const wakes:NativeFishWake[]=[];
 return {wakes,update(source:readonly PhysicalShipWake[]){
  const count=Math.min(pool.length,source.length);wakes.length=count;
  for(let i=0;i<count;i++){
   const wake=source[i],out=pool[i];
   out.x=wake.x;out.z=wake.z;out.dx=wake.dx;out.dz=wake.dz;
   out.length=wake.length;out.width=wake.width;out.power=wake.power;
   out.waterY=Number.isFinite(wake.waterY)?wake.waterY!:datum(wake.x,wake.z);
   out.y=Number.isFinite(wake.y)?wake.y!:out.waterY;wakes[i]=out;
  }
  return wakes;
 }};
}
