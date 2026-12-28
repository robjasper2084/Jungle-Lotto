import type {ParkTerrain} from './terrain.ts';

type Span={x:number;z:number;dx:number;dz:number;inverse:number;radius:number};
const cell=(x:number,z:number)=>Math.floor(x/32)*1024+Math.floor(z/32);

/** Low deck approaches, including roads which cross canals without a bridge
 * tag. MacArthur's high arches use the regular bridge and camera ray tests. */
export class PaddlePassages{
 private tiles=new Map<number,Span[]>();
 constructor(terrain:ParkTerrain){
  for(const road of terrain.decks){
   const id=(road as {id?:string}).id;
   if(id==='58465724'||id==='660010940'||id==='660010941')continue;
   for(let i=1;i<road.points.length;i++){
    const [x,z]=road.points[i-1],[b,c]=road.points[i],dx=b-x,dz=c-z;
    const span={x,z,dx,dz,inverse:1/(dx*dx+dz*dz||1),radius:road.width*.5};
    const pad=span.radius+7;
    for(let u=Math.floor((Math.min(x,b)-pad)/32);u<=Math.floor((Math.max(x,b)+pad)/32);u++)
     for(let v=Math.floor((Math.min(z,c)-pad)/32);v<=Math.floor((Math.max(z,c)+pad)/32);v++){
      const key=u*1024+v;
      let bucket=this.tiles.get(key);
      if(!bucket)this.tiles.set(key,bucket=[]);
      bucket.push(span);
     }
   }
  }
 }
 cover(x:number,z:number){
  const spans=this.tiles.get(cell(x,z));
  if(!spans)return 0;
  let gap=7;
  for(const s of spans){
   const a=x-s.x,b=z-s.z,t=Math.max(0,Math.min(1,(a*s.dx+b*s.dz)*s.inverse));
   gap=Math.min(gap,Math.hypot(a-t*s.dx,b-t*s.dz)-s.radius);
  }
  // Fully tuck before either end of a loaded 4.8 m hull enters the span.
  const f=Math.min(1,(7-gap)/4);
  return f*f*(3-2*f);
 }
}
