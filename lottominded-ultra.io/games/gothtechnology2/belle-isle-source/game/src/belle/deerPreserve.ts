import type {ParkMap} from './terrain.ts';

export type DeerMode='idle'|'grazing'|'alert'|'fleeing';
export type WildlifePoint={x:number;z:number};
export type DeerObstacle=WildlifePoint&{radius:number};
export type DeerPreserve={id:string;center:WildlifePoint;minX:number;maxX:number;minZ:number;maxZ:number;fenceHeight:number;gate:{x:number;z:number;width:number;closed:true};provenance:string};
// Covers the fully lowered neck and ears, not only the standing torso.
export const DEER_BODY_RADIUS=1.65;
export const DEER_AWARENESS=Object.freeze({alert:15,flee:7});
export const DEER_GRAZE_PIVOT=[0,.85,.36] as const;
export const DEER_GRAZE_ANGLE=1.65;
export const DEER_TAIL_ANGLE=1.15;
export const DEER_FIXED_STEP=1/30;
export const DEER_BEHAVIOR_STEP=1/15;
export type DeerState=WildlifePoint&{id:number;heading:number;speed:number;phase:number;mode:DeerMode;age:number;calm:number;walk:number;head:number;tail:number};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const finite=(...n:number[])=>n.every(Number.isFinite);

/** Authored game habitat beside the mapped Nature Center. It does not assert a
 * current zoo population, historical enclosure boundary or surveyed fence. */
export function planDeerPreserve(map:Pick<ParkMap,'landmarks'>,clear:(x:number,z:number)=>boolean):DeerPreserve|null{
 const nature=map.landmarks.find(l=>l.id==='368859182');if(!nature||!finite(nature.x,nature.z))return null;
 const center={x:nature.x-17.02,z:nature.z+89.59};
 const preserve:DeerPreserve={id:'nature-center-white-tailed-deer',center,minX:center.x-15,maxX:center.x+15,minZ:center.z-10,maxZ:center.z+10,fenceHeight:2.2,
  gate:{x:center.x,z:center.z-10,width:2.2,closed:true},
  provenance:'Authored white-tailed deer game preserve beside the mapped Nature Center; not a surveyed enclosure or real-world population.'};
 // Validate the whole habitat, not just its corners, against mapped land,
 // buildings, roads and play structures before installing fence or animals.
 for(let x=preserve.minX;x<=preserve.maxX+.001;x+=1)for(let z=preserve.minZ;z<=preserve.maxZ+.001;z+=1)if(!clear(x,z))return null;
 return preserve;
}

export function insideDeerPreserve(p:DeerPreserve,x:number,z:number,radius=DEER_BODY_RADIUS){
 return finite(x,z,radius)&&radius>=0&&x>=p.minX+radius&&x<=p.maxX-radius&&z>=p.minZ+radius&&z<=p.maxZ-radius;
}

/** Exact continuous segment against an axis-aligned convex inset. Stops before
 * first contact; never projects a moving animal across a corner or fence. */
export function moveWithinPreserve(p:DeerPreserve,from:WildlifePoint,dx:number,dz:number,radius=DEER_BODY_RADIUS,obstacles:readonly DeerObstacle[]=[]){
 if(!insideDeerPreserve(p,from.x,from.z,radius)||!finite(dx,dz))return {x:from.x,z:from.z,fraction:0,blocked:true};
 let t=1;
 if(dx>0)t=Math.min(t,(p.maxX-radius-from.x)/dx);else if(dx<0)t=Math.min(t,(p.minX+radius-from.x)/dx);
 if(dz>0)t=Math.min(t,(p.maxZ-radius-from.z)/dz);else if(dz<0)t=Math.min(t,(p.minZ+radius-from.z)/dz);
 const a=dx*dx+dz*dz;
 for(const o of obstacles){if(!finite(o.x,o.z,o.radius)||o.radius<0)continue;const sx=from.x-o.x,sz=from.z-o.z,r=radius+o.radius,c=sx*sx+sz*sz-r*r;if(c<0){t=0;break;}if(a<=1e-16)continue;const b=2*(sx*dx+sz*dz),disc=b*b-4*a*c;if(disc<0)continue;const contact=(-b-Math.sqrt(disc))/(2*a);if(contact>=0&&contact<t)t=contact;}
 const hit=t<1;if(hit)t=Math.max(0,t-1e-8);
 return {x:from.x+dx*t,z:from.z+dz*t,fraction:t,blocked:hit};
}

export function createDeerHerd(p:DeerPreserve):DeerState[]{
 return [[0,-6],[5,4],[-3,5],[8,-4],[-8,-1],[5,-1]].map(([x,z],id)=>({id,x:p.center.x+x,z:p.center.z+z,heading:id*1.73,speed:0,phase:id*2.399963,mode:id%2?'idle':'grazing',age:id*1.2,calm:0,walk:0,head:id%2?0:1,tail:0}));
}
const wrapped=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** Fixed-step behavior remains active when visual LOD is culled. Threats only
 * startle the small preserve herd; no path leaves its inset navigation area. */
export function stepDeer(state:DeerState,p:DeerPreserve,dt:number,threats:readonly WildlifePoint[],herd:readonly DeerState[]=[],time=0,obstacles:readonly DeerObstacle[]=[]){
 if(!finite(dt,time)||dt<=0)return;
 // Make one behavioral decision at the caller's 15 Hz cadence. Only physical
 // movement is subdivided below; wall/trunk collision remains at <=1/30 s.
 const duration=Math.min(dt,.25),steps=Math.max(1,Math.ceil(duration/DEER_FIXED_STEP)),h=duration/steps;
 state.age+=duration;let nearest:WildlifePoint|undefined,distance=Infinity;
 for(const threat of threats){if(!finite(threat.x,threat.z))continue;const d=Math.hypot(state.x-threat.x,state.z-threat.z);if(d<distance){distance=d;nearest=threat;}}
 const change=(mode:DeerMode)=>{if(state.mode!==mode){state.mode=mode;state.age=0;}};
 if(distance<DEER_AWARENESS.flee){change('fleeing');state.calm=0;}
 else if(distance<DEER_AWARENESS.alert){if(state.mode!=='fleeing')change('alert');state.calm=0;}
 else {state.calm+=duration;if(state.mode==='fleeing'&&state.calm>2.4)change('alert');else if(state.mode==='alert'&&state.calm>6)change('idle');}
 if(state.mode==='idle'&&state.age>4+state.id*.65)change('grazing');
 else if(state.mode==='grazing'&&state.age>9+state.id*.8)change('idle');
 const targetSpeed=state.mode==='fleeing'?3.7:state.mode==='grazing'?.13:0;
 let dx=Math.sin(state.heading),dz=Math.cos(state.heading);
 if(state.mode==='fleeing'&&nearest){
  // Escape toward the farthest reachable inset boundary from the threat,
  // instead of blindly driving a straight away-vector through the near wall.
  const inset=DEER_BODY_RADIUS+.55,corners=[[p.minX+inset,p.minZ+inset],[p.maxX-inset,p.minZ+inset],[p.maxX-inset,p.maxZ-inset],[p.minX+inset,p.maxZ-inset]];
  let target=corners[0],best=-Infinity;for(const corner of corners){const score=(corner[0]-nearest.x)**2+(corner[1]-nearest.z)**2;if(score>best){best=score;target=corner;}}
  dx=target[0]-state.x;dz=target[1]-state.z;
 }else if(state.mode==='grazing'){const a=state.phase+Math.sin((time+state.age)*.09)*1.6;dx=Math.sin(a);dz=Math.cos(a);}
 else if(state.mode==='alert'&&nearest){dx=nearest.x-state.x;dz=nearest.z-state.z;}
 if(state.mode==='fleeing'||state.mode==='grazing'){
  const len=Math.hypot(dx,dz)||1;dx/=len;dz/=len;
  const inner=DEER_BODY_RADIUS+2.4;
  dx+=Math.max(0,inner-(state.x-p.minX))*.9-Math.max(0,inner-(p.maxX-state.x))*.9;
  dz+=Math.max(0,inner-(state.z-p.minZ))*.9-Math.max(0,inner-(p.maxZ-state.z))*.9;
  for(const obstacle of obstacles){const sx=state.x-obstacle.x,sz=state.z-obstacle.z,d=Math.hypot(sx,sz),clearance=DEER_BODY_RADIUS+obstacle.radius+1.2;if(d>0&&d<clearance){dx+=sx/d*(clearance-d)*1.5;dz+=sz/d*(clearance-d)*1.5;}}
  for(const other of herd){if(other===state)continue;const sx=state.x-other.x,sz=state.z-other.z,d=Math.hypot(sx,sz);if(d>0&&d<3.5){dx+=sx/d*(3.5-d)*.6;dz+=sz/d*(3.5-d)*.6;}}
 }
 const desired=Math.atan2(dx,dz);
 for(let n=0;n<steps;n++){
  const turn=clamp(wrapped(desired-state.heading),-h*2.8,h*2.8);state.heading=wrapped(state.heading+turn);
  state.speed+=(targetSpeed-state.speed)*(1-Math.exp(-h*6));
  const move=moveWithinPreserve(p,state,Math.sin(state.heading)*state.speed*h,Math.cos(state.heading)*state.speed*h,DEER_BODY_RADIUS,obstacles);
  state.x=move.x;state.z=move.z;
  if(move.blocked){state.speed*=.35;state.heading=Math.atan2(p.center.x-state.x,p.center.z-state.z);}
  state.walk+=state.speed*h*5.8;
  state.head+=((state.mode==='grazing'?1:0)-state.head)*(1-Math.exp(-h*4));
  state.tail+=((state.mode==='fleeing'?1:0)-state.tail)*(1-Math.exp(-h*7));
 }
}

export function deerPreserveFenceBoxes(p:DeerPreserve,height:(x:number,z:number)=>number){
 const thickness=.12,base=height(p.center.x,p.center.z);
 return [
  {minX:p.minX-thickness,maxX:p.minX+thickness,minZ:p.minZ-thickness,maxZ:p.maxZ+thickness,height:p.fenceHeight,base},
  {minX:p.maxX-thickness,maxX:p.maxX+thickness,minZ:p.minZ-thickness,maxZ:p.maxZ+thickness,height:p.fenceHeight,base},
  {minX:p.minX,maxX:p.maxX,minZ:p.minZ-thickness,maxZ:p.minZ+thickness,height:p.fenceHeight,base},
  {minX:p.minX,maxX:p.maxX,minZ:p.maxZ-thickness,maxZ:p.maxZ+thickness,height:p.fenceHeight,base}
 ];
}
