import type {DogTarget,ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import type {CompanionAnchor} from './companionSafety.ts';
import {planChase,type PreserveBounds} from './chasePlan.ts';

type Point={x:number;z:number};
type Gate=Point&{requested:boolean;open:number};
type Deer=Point&{id:string};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));

/** Only the built Nature Center meadow has a sliding gate. Other preserves
 * retain the ordinary closed-boundary planner. */
export class MeadowChase {
 private gate:Gate;
 private bounds:PreserveBounds;
 private elapsed=0;
 private focus='';
 private previous:DogTarget[]=[];
 private inside=false;
 private crossing=false;

 constructor(gate:Gate,bounds:PreserveBounds){
  this.gate=gate;this.bounds=bounds;
 }
 private herd(deer:readonly Deer[]):DogTarget[]{
  return deer.map(({x,z,id})=>({x,z,id,kind:'deer',radius:.56}));
 }
 start(dog:ElmwoodCompanion,deer:readonly Deer[]){
  this.elapsed=0;this.focus='';this.previous=[];
  dog.order('chase',this.herd(deer));
 }
 close(){this.gate.requested=false;}

 // Walk around the outside when the rider approaches from a side or behind.
 private approach(dog:Point){
  const {minX,maxX,maxZ}=this.bounds,g=this.gate;
  const x=dog.x<g.x?minX-1.25:maxX+1.25;
  if(dog.z>maxZ&&dog.x>minX-.9&&dog.x<maxX+.9)return {x,z:maxZ+1.25};
  if(dog.z>g.z-.9&&(dog.x<minX||dog.x>maxX))return {x,z:g.z-1.25};
  return {x:g.x,z:g.z-1.25};
 }
 // Keep following the outside rails until there is a clear line to the
 // rider. Handing off right at the door can strand the dog against a post.
 private returnPath(dog:Point,rider:Point){
  const {minX,maxX,maxZ}=this.bounds,g=this.gate;
  if(rider.z<=g.z||dog.z>=maxZ+.85)return;
  const right=rider.x>=g.x,x=right?maxX+1.25:minX-1.25;
  if(right?dog.x<maxX+.85:dog.x>minX-.85)return {x,z:g.z-1.25};
  if(rider.z>=maxZ)return {x,z:maxZ+1.25};
 }
 // Steer around a deer that cuts across the next stride. Otherwise
 // repeated contact rejections can pin the dog against a resting deer.
 private steer(dog:Point,goal:Point,deer:DogTarget[]){
  const dx=goal.x-dog.x,dz=goal.z-dog.z,len=Math.hypot(dx,dz);
  if(len<.06)return goal;
  const {minX,maxX,minZ,maxZ}=this.bounds;
  for(const turn of [0,.45,-.45,.9,-.9,1.45,-1.45,2,-2]){
   const a=Math.atan2(dx,dz)+turn,vx=Math.sin(a),vz=Math.cos(a);
   const step=Math.min(.55,len),x=dog.x+vx*step,z=dog.z+vz*step;
   if(x<minX+.8||x>maxX-.8||z<minZ+.8||z>maxZ-.8)continue;
   if(deer.some(t=>{
    const along=clamp((t.x-dog.x)*vx+(t.z-dog.z)*vz,0,step);
    return along>0&&Math.hypot(t.x-dog.x-vx*along,t.z-dog.z-vz*along)<1.09;
   }))continue;
   return turn===0?goal:{x:dog.x+vx,z:dog.z+vz};
  }
  return goal;
 }
 private pursuit(dog:Point,targets:DogTarget[]){
  // Lead the moving deer using the existing planner. Keep a gap at each
  // interception and switch to another runner instead of pinning a corner.
  planChase({epoch:0,dog,targets,previous:this.previous});
  this.previous=targets;
  let target=targets.find(t=>t.id===this.focus);
  if(!target||distance(dog,target)<2.1){
   const runners=targets.filter(t=>distance(dog,t)>3.5);
   const choices=runners.length?runners:targets;
   target=choices.reduce((a,b)=>distance(dog,a)<distance(dog,b)?a:b);
   this.focus=target.id;
  }
  const {minX,maxX,minZ,maxZ}=this.bounds,aim=target.aim!;
  return {x:clamp(aim.x,minX+1,maxX-1),z:clamp(aim.z,minZ+1,maxZ-1)};
 }

 // Return false to hand control back to ordinary follow navigation outside.
 step(dog:ElmwoodCompanion,rider:CompanionAnchor,deer:readonly Deer[],dt:number){
  const g=this.gate;
  if(distance(dog,rider)>45){this.close();dog.reset(rider);return false;}
  if(dog.command==='chase'){
   this.elapsed+=dt;
   if(!deer.length||this.elapsed>=15||distance(dog,rider)>35)dog.order('come');
  }
  if(dog.command!=='chase'&&dog.command!=='follow'){
   // Holding in the doorway must not close the leaf through the dog.
   g.requested=this.crossing;
   dog.update(rider,dt);
   return true;
  }
  const entering=dog.command==='chase';
  const targets=this.herd(deer);
  const front={x:g.x,z:g.z-1.25},back={x:g.x,z:g.z+1.25};
  const destination=entering?back:front;
  if(this.crossing&&distance(dog,destination)<.22){
   this.inside=entering;this.crossing=false;
  }
  let goal:Point;
  if(this.crossing||entering!==this.inside){
   const approach=entering?this.approach(dog):back;
   g.requested=this.crossing||distance(dog,g)<3.5;
   if(g.open===1&&distance(dog,entering?front:back)<.22)this.crossing=true;
   goal=this.crossing?destination:approach;
   dog.note=entering?'Entering deer meadow':'Returning through gate';
  }else{
   this.close();
   if(!entering){
    const path=this.returnPath(dog,rider);
    if(!path){dog.note='Following';return false;}
    goal=path;dog.note='Coming back';
   }else{
    goal=this.pursuit(dog,targets);
    dog.note='Chasing deer';
   }
  }
  if(this.inside&&!this.crossing)goal=this.steer(dog,goal,targets);
  dog.update(rider,dt,targets,goal);
  return true;
 }
}
