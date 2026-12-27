import {TUNNEL_END,TUNNEL_HEADING,tunnelLocal,tunnelWorld} from './jeffersonTunnel.ts';
import type {ParkTerrain} from './terrain.ts';
import type {StreetLamp} from './streetLightPlan.ts';

// These three fixtures were in the former medians. Move each to an open
// verge, aiming its head back over the road. Do this on the completed plan
// so none of the original spacing decisions for other lamps are disturbed.
// Source station / lateral offset, destination station / lateral offset.
const verges=[
 [-50.71,6.69,-61.38,23.96],
 [93.36,-7.98,92.95,-30.98],
 [159.17,-2.44,158.46,-16.05],
] as const;

export function placeTunnelLamps(plan:StreetLamp[],terrain:Pick<ParkTerrain,'height'>){
 for(const lamp of plan){
  const q=tunnelLocal(lamp.x,lamp.z);
  if(!q)continue;
  const site=verges.find(([s,x])=>Math.abs(s-q.s)<.5&&Math.abs(x-q.x)<.5);
  if(!site)continue;
  const [,,s,offset]=site,[x,z]=tunnelWorld(s,offset),direction=Math.sign(offset);
  lamp.x=x;lamp.z=z;lamp.y=terrain.height(x,z);
  lamp.dx=direction*Math.cos(TUNNEL_HEADING);
  lamp.dz=-direction*Math.sin(TUNNEL_HEADING);
 }
}

// Keep both sides of the straight Grand Boulevard entry free of median curbs.
export function overlapsTunnelMerge(s:number,x:number,ds:number,dx:number){
 const low=s-ds,high=s+ds;
 if(high< -166||low>220||(low> -TUNNEL_END&&high<TUNNEL_END))return false;
 // Leave a car length of clear median at Grand. At the far end the two
 // lanes and their shoulders flare into a 20-metre-wide bridge carriageway.
 const half=7.1+2.9*Math.max(0,Math.min(1,(high-TUNNEL_END)/(220-TUNNEL_END)));
 return x+dx> -half&&x-dx<half;
}
