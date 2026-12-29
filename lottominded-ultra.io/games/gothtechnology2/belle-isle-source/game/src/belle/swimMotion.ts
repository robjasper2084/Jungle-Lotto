import type {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import type {RideActions} from '../../runtime/ride-core/src/controller.ts';
import type {TerrainSampler} from '../../runtime/ride-core/src/terrain.ts';
import type {ParkTerrain} from './terrain.ts';
import {swimDepth} from './swimDepth.ts';

export const treadDepth=1.27;
export function beachStart(terrain:ParkTerrain) {
 // A wide, gently graded part of the sand, with room to park the wheel.
 const edges=terrain.beaches.flatMap(p=>p.waterside);
 const length=({a,b}:typeof edges[number])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 for(const edge of edges.sort((a,b)=>length(b)-length(a))){
  const {a,b}=edge,d=length(edge);
  for(const sign of [-1,1]){
   const dx=sign*(b[1]-a[1])/d,dz=sign*(a[0]-b[0])/d;
   const x=(a[0]+b[0])*.5-2*dx,z=(a[1]+b[1])*.5-2*dz;
   if(!terrain.land(x,z)||terrain.obstructed(x,z,1.2)||terrain.height(x,z)>.38
    ||terrain.land(x+4*dx,z+4*dz)||terrain.land(x+22*dx,z+22*dz))continue;
   return {x,z,dx,dz};
  }
 }
}

export class SwimMotion{
 readonly terrain:ParkTerrain;
 private sampler:TerrainSampler;
 depth=0;
 diving=false;
 private immersion=treadDepth;
 private requestedDepth=treadDepth;
 private wasDiving=false;
 private climb=-6;
 datum:(x:number,z:number)=>number=()=>0;
 swimmingDepth(x:number,z:number){
  return this.datum(x,z)>0?.83:swimDepth(this.terrain,x,z);
 }
 constructor(terrain:ParkTerrain){
  this.terrain=terrain;
  this.sampler={
   sampleGround:(x,z,out,y)=>{
    if(terrain.land(x,z,y))return terrain.sampleGround(x,z,out,y);
    out.height=Math.max(this.datum(x,z)-Math.min(this.swimmingDepth(x,z),this.immersion),this.climb);
    out.normal.x=out.normal.z=0;out.normal.y=1;out.surface='sand';
    out.offCourse=Math.max(Math.abs(x),Math.abs(z))>=7390;
    return out;
   },
   raycast:terrain.raycast.bind(terrain),
   raycastObstacle:(o,d,max,half)=>terrain.raycastCamera(o,d,max,half)
  };
 }
 advance(core:RideCore,dt:number,input:Partial<RideActions>&{swimVertical?:number},enabled:boolean){
  const p=core.current,t=this.terrain;
  if(p.footMode!==2||input.reset||(!enabled&&t.land(p.x,p.z,p.y))){
   this.depth=0;this.diving=false;this.wasDiving=false;this.immersion=this.requestedDepth=treadDepth;this.climb=-6;
   return core.advance(dt,input);
  }
  const wet=!t.land(p.x,p.z,p.y);
  this.depth=wet?this.swimmingDepth(p.x,p.z):0;
  if(!wet||this.depth<1.6)this.diving=false;
  else if(input.hop)this.diving=!this.diving;
  const maxDepth=Math.min(4.7,this.depth);
  if(this.diving!==this.wasDiving)this.requestedDepth=this.diving?maxDepth:treadDepth;
  const vertical=Math.max(-1,Math.min(1,Number.isFinite(input.swimVertical)?input.swimVertical!:0));
  if(wet&&this.depth>=1.6&&vertical){
   // A held command starts from the current immersion, not the old toggle target.
   if(!this.wasDiving)this.requestedDepth=this.immersion;
   this.requestedDepth=Math.max(treadDepth,Math.min(maxDepth,this.requestedDepth+vertical*dt*1.4));
   this.diving=this.requestedDepth>treadDepth+1e-6;
  }
  this.wasDiving=this.diving;
  const goal=this.diving?Math.min(maxDepth,this.requestedDepth):treadDepth;
  const delta=(goal-this.immersion)*-Math.expm1(-dt*3.6);
  const nextImmersion=wet?this.immersion+Math.max(-dt*1.95,Math.min(dt*1.65,delta)):treadDepth;
  if(wet&&Math.abs(nextImmersion-this.immersion)>1e-6){
   const y=this.datum(p.x,p.z)-Math.min(this.depth,nextImmersion),dy=y-p.y;
   const obstacle=Math.abs(dy)>.005&&t.raycastCamera({x:p.x,y:p.y+(dy>0?1.55:.12),z:p.z},{x:0,y:Math.sign(dy),z:0},Math.abs(dy),.28)!==null;
   if(!obstacle)this.immersion=nextImmersion;
  }else this.immersion=nextImmersion;
  // Climb low banks at the surface, still using the ordinary body sweeps
  // and curb limit to step onto land. Never climb a bridge deck from below.
  this.climb=-6;
  if(wet&&!this.diving&&p.y>=-1.4&&input.throttle){
   const ahead=.27*Math.sign(input.throttle),x=p.x+ahead*Math.sin(p.headingY),z=p.z+ahead*Math.cos(p.headingY);
   if(t.land(x,z,p.y)){
    const h=t.height(x,z,p.y);
    if(h<=2.25&&p.y<h+.08&&t.raycastCamera({x:p.x,y:p.y+1.58,z:p.z},
      {x:0,y:1,z:0},Math.max(.23,h-p.y+.23),.27)===null)this.climb=Math.min(h,p.y+3*dt);
   }
  }
  if(wet){
   input={...input,throttle:Math.max(-1,Math.min(1,input.throttle??0))*(input.run?1:.72),
    run:false,hop:false,hopHeld:false,dismount:false};
  }
  // The 120 Hz motor still owns position, body sweeps and parking. No
  // change to the shared terrain used by the wheel, recovery or vehicles.
  const original=core.controller.terrain;
  core.controller.terrain=this.sampler;
  try{return core.advance(dt,input)}
  finally{core.controller.terrain=original}
 }
}
