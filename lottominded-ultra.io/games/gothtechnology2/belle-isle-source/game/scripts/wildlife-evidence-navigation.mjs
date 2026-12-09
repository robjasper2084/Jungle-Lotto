/** Ordinary-input guidance for the authored preserve. This module only reads
 * evidence poses and returns exterior waypoints or keyboard intent. It never
 * sets actor state, selects a chase target, or grants collision permission. */
const SIDES=['south','east','north','west'];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=n=>Math.atan2(Math.sin(n),Math.cos(n));

function habitat(state){
 const {bounds,awareness,animals}=state.deer??{};
 if(!bounds||!awareness||!Array.isArray(animals)||animals.length!==6||
  ![bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ,awareness.alert,awareness.flee,state.player?.x,state.player?.z].every(Number.isFinite)||
  bounds.minX>=bounds.maxX||bounds.minZ>=bounds.maxZ||awareness.flee<=0||awareness.alert<=awareness.flee||
  animals.some(a=>![a.x,a.z].every(Number.isFinite)))throw Error('A valid six-deer preserve receipt is required');
 return {bounds,awareness,animals};
}

/** Match DogChaseNavigation's existing two-metre cells, 1.72m footprint
 * inflation and the actual fence's .12m thickness. A further .55m arrival
 * margin keeps a nominal edge contact from being mistaken for a flee trigger.
 * The real worker and physical controller still decide whether a route exists. */
export function preserveChaseAccess(state,side){
 const {bounds:b,awareness,animals}=habitat(state);
 if(!SIDES.includes(side))throw Error('Unknown preserve side');
 const cell=2,clearance=1.72+.12;
 const row=side==='south'?Math.floor((b.minZ-clearance)/cell)*cell:
  side==='north'?Math.ceil((b.maxZ+clearance)/cell)*cell:
  side==='west'?Math.floor((b.minX-clearance)/cell)*cell:Math.ceil((b.maxX+clearance)/cell)*cell;
 return animals.map(animal=>{
  const contact=side==='south'||side==='north'?{x:Math.round(animal.x/cell)*cell,z:row}:{x:row,z:Math.round(animal.z/cell)*cell};
  const gap=distance(animal,contact);
  return {side,animalId:animal.id,lookAt:{x:animal.x,z:animal.z},contact,gap,ready:gap+.55<awareness.flee};
 }).sort((a,b)=>a.gap-b.gap)[0];
}

function ringPoint(t,r){
 const w=r.maxX-r.minX,h=r.maxZ-r.minZ,p=2*(w+h);t=((t%p)+p)%p;
 if(t<=w)return{x:r.minX+t,z:r.minZ};
 if(t<=w+h)return{x:r.maxX,z:r.minZ+t-w};
 if(t<=2*w+h)return{x:r.maxX-(t-w-h),z:r.maxZ};
 return{x:r.minX,z:r.maxZ-(t-2*w-h)};
}
function ringIndex(point,side,r){
 const w=r.maxX-r.minX,h=r.maxZ-r.minZ;
 return side==='south'?point.x-r.minX:side==='east'?w+point.z-r.minZ:
  side==='north'?w+h+r.maxX-point.x:2*w+h+r.maxZ-point.z;
}
function perimeter(start,end,startSide,endSide,r){
 const w=r.maxX-r.minX,h=r.maxZ-r.minZ,p=2*(w+h),a=ringIndex(start,startSide,r),b=ringIndex(end,endSide,r);
 const cw=((b-a)%p+p)%p,ccw=p-cw,direction=cw<=ccw?1:-1,length=Math.min(cw,ccw),corners=[0,w,w+h,2*w+h];
 const points=[];
 for(const corner of corners){const d=direction===1?((corner-a)%p+p)%p:((a-corner)%p+p)%p;if(d>1e-8&&d<length-1e-8)points.push({d,point:ringPoint(corner,r)});}
 points.sort((x,y)=>x.d-y.d);
 return [start,...points.map(p=>p.point),end].filter((point,i,array)=>i===0||distance(point,array[i-1])>1e-8);
}

/** Stay outside the 15m alert radius while waiting for natural grazing to
 * bring a deer within reach of a real exterior navigation cell. Issuing Chase
 * too early makes that animal alert and stops its grazing movement. */
export function planPreserveApproach(state,preferredSide){
 const {bounds:b,awareness}=habitat(state),player=state.player;
 const standOff=Math.max(8,awareness.alert+1),r={minX:b.minX-standOff,maxX:b.maxX+standOff,minZ:b.minZ-standOff,maxZ:b.maxZ+standOff};
 const outside=SIDES.filter(side=>side==='south'?player.z<b.minZ:side==='north'?player.z>b.maxZ:side==='west'?player.x<b.minX:player.x>b.maxX);
 if(!outside.length)throw Error('The player must remain outside the closed preserve');
 const pointOnSide=(point,side)=>side==='south'||side==='north'?{x:clamp(point.x,r.minX,r.maxX),z:side==='south'?r.minZ:r.maxZ}:
  {x:side==='west'?r.minX:r.maxX,z:clamp(point.z,r.minZ,r.maxZ)};
 const startSide=outside.sort((a,b)=>distance(player,pointOnSide(player,a))-distance(player,pointOnSide(player,b)))[0],start=pointOnSide(player,startSide);
 const candidates=(preferredSide?[preferredSide]:SIDES).map(side=>{
  const access=preserveChaseAccess(state,side),end=pointOnSide(access.lookAt,side),waypoints=perimeter(start,end,startSide,side,r);
  const routeLength=waypoints.reduce((sum,p,i)=>sum+distance(p,i?waypoints[i-1]:player),0);
  return {...access,standOff,waypoints,routeLength};
 });
 // Prefer actual contact margin. A short route toward an unreachable animal
 // would only repeat the closed-gate failure seen in the original capture.
 candidates.sort((a,b)=>Number(b.ready)-Number(a.ready)||a.gap-b.gap||a.routeLength-b.routeLength);
 return candidates[0];
}

/** A short look-ahead keeps each walking segment close to the safe exterior
 * route. .35rad turn tolerance avoids A/D oscillation with 100–200ms input
 * polling at the shipped 2.7rad/s turn speed; animal acceptance stays exact. */
export function wildlifeNavigationInput(pose,segmentStart,waypoint,{faceOnly=false}={}){
 if(![pose.x,pose.z,pose.heading,pose.speed,segmentStart.x,segmentStart.z,waypoint.x,waypoint.z].every(Number.isFinite))throw Error('Finite navigation poses and actual speed are required');
 const remaining=distance(pose,waypoint);
 // Releasing W does not cancel the on-foot motor's physical braking blend.
 // Observe its ordinary zero-speed snap before declaring a waypoint settled.
 const stopped=Math.abs(pose.speed)<1e-7;
 if(!faceOnly&&remaining<=.55)return {key:null,done:stopped,distance:remaining,headingError:0};
 let aim=waypoint;
 if(!faceOnly){
  const dx=waypoint.x-segmentStart.x,dz=waypoint.z-segmentStart.z,length=Math.hypot(dx,dz);
  if(length>1e-8){const projection=clamp(((pose.x-segmentStart.x)*dx+(pose.z-segmentStart.z)*dz)/(length*length),0,1),t=Math.min(1,projection+3/length);aim={x:segmentStart.x+dx*t,z:segmentStart.z+dz*t};}
 }
 const headingError=angle(Math.atan2(aim.x-pose.x,aim.z-pose.z)-pose.heading);
 if(Math.abs(headingError)>.35)return {key:headingError>0?'a':'d',done:false,distance:remaining,headingError};
 return {key:faceOnly?null:'w',done:faceOnly&&stopped,distance:remaining,headingError};
}
