import {BOAT_CLUB,clubWorld} from './boatClubPlan.ts';
import {stationEntryAllowed,advanceStationWalk} from './seabreacherZStationWalk.mjs';

// A fictional observation post in the existing game, on the open-water flat.
// The rim looks toward the pier. The vessel stays outside at a standoff.
const heading=BOAT_CLUB.heading;
export const RIVER_DOCK=Object.freeze({id:'club-observatory',...clubWorld(12,70),depth:3.25,heading});
export const RIVER_DOME=Object.freeze({...clubWorld(12,76.8),heading:heading+Math.PI,depth:RIVER_DOCK.depth+.72});
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const axis=x=>clamp(x,-1,1);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const range=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);

export function stationAvailable(volume){
 const d=RIVER_DOME;
 // Require the entire expanded footprint, the approach and a flat foundation.
 return volume.depth(d)>=5.4&&volume.depth(RIVER_DOCK)>=RIVER_DOCK.depth+1.5&&
  volume.bedAt(d.x,d.z)>=5.4&&volume.bedAt(d.x,d.z)<=5.52;
}

// Segment vs a vertical cylinder, expanded for the hull or the camera.
// The vertical slab clips the segment first, so passing over the dome is legal.
export function stationContact(a,b,radius,height){
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
 const low=-5.52-height,high=-RIVER_DOME.depth+2.08+height;
 let lo=0,hi=1;
 if(Math.abs(dy)<1e-9){
  if(a.y<low||a.y>high)return null;
 }else{
  const t=(low-a.y)/dy,u=(high-a.y)/dy;
  lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
  if(lo>hi)return null;
 }
 const x=a.x-RIVER_DOME.x,z=a.z-RIVER_DOME.z;
 const k=dx*dx+dz*dz,dot=x*dx+z*dz,c=x*x+z*z-(2.57+radius)**2;
 if(k<1e-12)return c<=0?lo:null;
 const discriminant=dot*dot-k*c;
 if(discriminant<0)return null;
 const root=Math.sqrt(discriminant);
 lo=Math.max(lo,(-dot-root)/k);hi=Math.min(hi,(-dot+root)/k);
 return lo<=hi?lo:null;
}

export function stationClear(a,b,altA,altB,pitch,extent=0){
 if(Math.abs(a.x-RIVER_DOME.x)>6+Math.abs(b.x-a.x)||Math.abs(a.z-RIVER_DOME.z)>6+Math.abs(b.z-a.z))return true;
 const half=Math.max(1.5,Math.abs(Math.sin(pitch))*2.55+.75,extent);
 return stationContact({x:a.x,y:altA-a.depth,z:a.z},{x:b.x,y:altB-b.depth,z:b.z},3,half)===null;
}

export function dockApproach(p){
 const dx=RIVER_DOCK.x-p.x,dz=RIVER_DOCK.z-p.z,dist=Math.hypot(dx,dz);
 const yaw=angle(RIVER_DOCK.heading-p.heading);
 const headingError=dist>4?angle(Math.atan2(dx,dz)-p.heading):yaw;
 return {dist,yaw,headingError,along:Math.sin(p.heading)*dx+Math.cos(p.heading)*dz,
  across:Math.cos(p.heading)*dx-Math.sin(p.heading)*dz,below:RIVER_DOCK.depth-p.depth};
}

export function canLatch(s){
 const a=dockApproach(s.pose);
 return !s.emergency&&!s.docked&&!s.alt&&!s.recovery&&!s.stunt&&!s.collision&&
  Math.hypot(a.dist,a.below)<=.6&&Math.abs(a.yaw)<=.2&&
  Math.abs(s.speed)<.15&&Math.abs(s.sideSpeed||0)<.12&&Math.abs(s.verticalSpeed)<.12;
}

// Only request regular helm inputs. The normal controller owns motion, final
// alignment and every swept-volume test, including the last 60 cm of docking.
export function guideHelm(s){
 const a=dockApproach(s.pose),close=a.dist<=4;
 const target=close?clamp(a.along*.82,-.85,1.15):
  clamp((a.dist-2)*.44,0,2.65)*Math.max(0,Math.cos(a.headingError));
 const brake=Math.abs(s.speed)>Math.abs(target)+.22||Math.abs(target)<.14;
 const throttle=brake?0:axis(target/4+.48*(target-s.speed));
 return {throttle,steer:axis(2.7*a.headingError),side:close?axis(a.across*.95):0,
  brake,heave:0,dive:0,pitch:0,roll:0,holdDepth:RIVER_DOCK.depth,acrobatic:false,dock:canLatch(s)};
}

export function serviceVessel(h,dt){
 if(h.alt||h.emergency&&h.mode!=='emergency-surface')return;
 const docked=stationEntryAllowed(h)&&h.docked===RIVER_DOCK.id;
 const resting=h.pose.depth<=.008&&Math.abs(h.speed)<.15&&Math.abs(h.verticalSpeed)<.12;
 if(!docked&&!resting)return;
 const amount=dt*(docked?.12:.025);
 h.battery=Math.min(1,h.battery+amount);
 h.oxygen=Math.min(1,h.oxygen+amount);
 h.co2=Math.max(0,h.co2-amount);
 if(resting&&['battery','oxygen','co2'].includes(h.emergency)&&h.battery>=.25&&h.oxygen>=.3&&h.co2<=.7){
  h.emergency=null;h.distress=false;h.mode='surface';
 }
}

export class RiverExpedition{
 constructor(volume){
  this.available=stationAvailable(volume);
  this.walk=null;this.observe=false;this.fish=false;this.reset();
 }
 reset(){
  this.guide=false;this.hover=null;this.trim=0;this.dock=false;this.release=false;
  this.elapsed=0;this.message='';
 }
 visit(s){
  if(this.walk){this.walk=null;return;}
  if(this.available&&s.docked===RIVER_DOCK.id&&stationEntryAllowed(s))this.walk={x:0,z:0,heading:0};
 }
 request(s){
  if(s.emergency||!this.available)return;
  if(s.docked){this.walk=null;this.release=true;return;}
  if(this.guide){this.reset();return;}
  if(s.alt||s.recovery||s.stunt||range(s.pose,RIVER_DOCK)>80)return;
  this.reset();
  if(canLatch(s))this.dock=true;
  else this.guide=true;
 }
 helm(s,input,dt,leap){
  if(s.emergency||input.emergency||input.deadMan){
   this.reset();this.walk=null;this.observe=false;
   return {...input,observe:false,dock:false,releaseDock:false};
  }
  if(!stationEntryAllowed(s))this.walk=null;
  if(this.walk)this.walk=advanceStationWalk(this.walk,{forward:input.throttle,turn:input.steer},dt);
  if(s.docked){
   const releaseDock=this.release;
   this.reset();
   return {observe:this.observe,releaseDock,holdDepth:s.pose.depth};
  }
  if(leap||s.alt||s.recovery||s.stunt)this.reset();
  if(this.guide&&(input.throttle||input.steer||input.heave||input.pitch||input.side||input.roll||input.brake)){
   this.reset();this.message='Manual control';
  }
  if(this.guide){
   this.elapsed+=dt;
   if(this.elapsed>65){this.reset();this.message='Approach paused. Move into open water.';}
   else return {...guideHelm(s),observe:this.observe};
  }
  if(input.acrobatic){this.hover=null;this.trim=0;}
  if(this.dock){
   this.dock=false;
   return {dock:canLatch(s),holdDepth:s.pose.depth,observe:this.observe};
  }
  if(this.hover!==null)this.hover=clamp(this.hover+(input.heave||0)*dt*.8,0,s.depthLimit);
  return {...input,observe:this.observe,holdDepth:this.hover,ballastTrim:this.trim};
 }
 after(s,hit){
  if(hit||s.emergency||s.docked){
   this.reset();
   if(hit)this.message='Path blocked. Check clearance.';
  }
  if(!stationEntryAllowed(s))this.walk=null;
 }
}
