import type {DogTarget} from '../detroit/elmwood-companion.ts';

type Point={x:number;z:number};
export type PreserveBounds={minX:number;maxX:number;minZ:number;maxZ:number};
export type ChasePlan={epoch:number;dog:Point;previous:DogTarget[];targets:DogTarget[];bounds?:PreserveBounds};
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));

/** Refresh the interception point every 200 ms, ending on the dog's side
 * of the closed preserve. Final collision authority remains on the main thread. */
export function planChase({dog,previous,targets,bounds}:ChasePlan){
 for(const t of targets){
  const old=previous.find(p=>p.id===t.id)??t;
  const x=t.x+clamp(t.x-old.x,-1,1),z=t.z+clamp(t.z-old.z,-1,1);
  const d=Math.max(1.55,Math.hypot(x-dog.x,z-dog.z));
  t.aim={x:x+(dog.x-x)*1.55/d,z:z+(dog.z-z)*1.55/d};
  if(bounds&&(t.kind==='deer'||(bounds.minX<=t.x&&t.x<=bounds.maxX&&bounds.minZ<=t.z&&t.z<=bounds.maxZ))){
   const left=bounds.minX-1.05,right=bounds.maxX+1.05,back=bounds.minZ-1.05,front=bounds.maxZ+1.05;
   const dx=Math.max(left-dog.x,dog.x-right),dz=Math.max(back-dog.z,dog.z-front);
   if(dx>dz)t.aim={x:dog.x<(left+right)/2?left:right,z:clamp(z,back,front)};
   else t.aim={x:clamp(x,left,right),z:dog.z<(back+front)/2?back:front};
  }
 }
 return targets;
}
