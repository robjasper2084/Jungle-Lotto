import {HydroZ} from './zHydro.mjs';
export function stick(x,y,r){
 if(![x,y,r].every(Number.isFinite)||r<=0)return {x:0,y:0};
 const n=Math.hypot(x,y),dead=.07*r;
 if(n<=dead)return {x:0,y:0};
 const gain=Math.min(1,(n-dead)/(r-dead))/n;
 return {x:x*gain,y:y*gain}
}
export function proximity(s,env){
 const p=s.pose,target=env.dock(p);
 const range=Math.hypot(p.x-target.x,p.z-target.z,p.depth-target.depth);
 const angle=Math.atan2(Math.sin(p.heading-target.heading),Math.cos(p.heading-target.heading));
 return {range,action:s.docked?'Release':range<=.6&&Math.abs(angle)<=.2&&Math.abs(s.speed)<.15&&Math.abs(s.verticalSpeed)<.12?'Dock':range<6?'Align':s.fishDetected?'Observe':'Scan'}
}
export function margin(s,env,dive,steer,input={dive,steer}){
 if(s.emergency)return s.mode==='emergency-hold'?'BLOCKED':'RECOVERY';
 if(s.docked)return 'DOCKED';
 if(s.collision)return 'BOUNDARY';
 if((s.pose.depth>s.depthLimit-.12&&dive>0)||(s.pose.depth<.1&&dive<0))return 'LIMIT';
 // One-second look-ahead probes the same swept-hull query as the pilot.
 if(s.helm!==undefined){
  // Predict with the same forces but no lifecycle, docking or resource changes.
  const pilot=Object.assign(new HydroZ(),s);
  for(let i=0;i<12;i++){
   const p=pilot.pose, {heading}=pilot.freeMotion(1/12,input);
   const q={x:p.x+pilot.speed*Math.sin(heading)/12,z:p.z+pilot.speed*Math.cos(heading)/12,
    depth:pilot.targetDepth,heading};
   if((q.depth>=s.depthLimit-.01&&q.depth>p.depth)||!env.sweep(p,q))return 'CAUTION';
   pilot.pose=q;
  }
  if(s.cavitation>.025)return 'CAVITATION';
  if(Math.abs(dive)>.1&&s.drive<.04)return 'ADD THRUST';
  return Math.abs(s.pitch)>.15?'PITCH':'CLEAR';
 }
 let p=s.pose;
 for(let i=0;i<4;i++){
  const h=p.heading+.65*steer*.25;
  const q={x:p.x+.25*s.speed*Math.sin(h),z:p.z+.25*s.speed*Math.cos(h),
   depth:Math.max(0,p.depth+.25*s.verticalSpeed),heading:h};
  if(q.depth>s.depthLimit||!env.sweep(p,q))return 'CAUTION';
  p=q;
 }
 return Math.abs(s.pitch)>.15?'PITCH':'CLEAR';
}
