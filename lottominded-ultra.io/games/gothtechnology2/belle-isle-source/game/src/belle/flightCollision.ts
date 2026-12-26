import type {ParkMap} from './terrain.ts';
import {BANK_RUN,PIER_HALF_WIDTH,WING_DEPTH,WING_INNER,approachRise} from './macArthurGrade.ts';
export type Vec={x:number;y:number;z:number};
export type Solid={x:number;z:number;bottom:number;top:number;radius:number;kind:'tree'|'lamp'|'sign'|'rock'};
export type RockSupportCenter=Readonly<{x:number;z:number}>;
/** Static scenery broad phase: one local cell query instead of every tree per physics step. */
export class FlightSolids {
 private cells=new Map<string,Solid[]>();
 // Only a companion ray can use a fully retracted meadow gate. Keep
 // the closed fence volume for the rider, cameras and other vehicles.
 private gates=new WeakMap<Solid,{open:number}>();
 add(s:Solid,gate?:{open:number}){
  if(gate)this.gates.set(s,gate);
  const k=Math.floor(s.x/32)+','+Math.floor(s.z/32);const a=this.cells.get(k)||[];a.push(s);this.cells.set(k,a);}
 ray(o:Vec,d:Vec,max:number,half:number,supportRocks?:readonly RockSupportCenter[]|boolean){let hit=max+1;
  const walkRocks=supportRocks===true;if(typeof supportRocks==='boolean')supportRocks=undefined;
  const end={x:o.x+d.x*max,z:o.z+d.z*max};
  for(let x=Math.floor((Math.min(o.x,end.x)-half-3)/32);x<=Math.floor((Math.max(o.x,end.x)+half+3)/32);x++)for(let z=Math.floor((Math.min(o.z,end.z)-half-3)/32);z<=Math.floor((Math.max(o.z,end.z)+half+3)/32);z++)for(const s of this.cells.get(x+','+z)||[]){
   if(walkRocks&&(s.kind==='rock'||this.gates.get(s)?.open===1))continue;
   if(s.kind==='rock'&&supportRocks?.some(p=>p.x===s.x&&p.z===s.z))continue;
   const r=s.radius+half,ox=o.x-s.x,oz=o.z-s.z,a=d.x*d.x+d.z*d.z,b=2*(ox*d.x+oz*d.z),c=ox*ox+oz*oz-r*r;
   let lo=0,hi=max;if(a<1e-10){if(c>0)continue;}else{const disc=b*b-4*a*c;if(disc<0)continue;lo=Math.max(0,(-b-Math.sqrt(disc))/(2*a));hi=Math.min(max,(-b+Math.sqrt(disc))/(2*a));}
   if(Math.abs(d.y)<1e-8){if(o.y<s.bottom||o.y>s.top)continue;}else{const a=(s.bottom-o.y)/d.y,b=(s.top-o.y)/d.y;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
   if(lo<=hi)hit=Math.min(hit,lo);
  }return hit<=max?hit:null;
 }
}
export function bridgeDeck(map:ParkMap,x:number,z:number){const b=map.bridge,dx=b.b[0]-b.a[0],dz=b.b[1]-b.a[1],length=Math.hypot(dx,dz),s=((x-b.a[0])*dx+(z-b.a[1])*dz)/length,side=((x-b.a[0])*dz-(z-b.a[1])*dx)/length;return{s,side,length,height:6+4*Math.sin(Math.PI*Math.max(0,Math.min(1,s/length)))};}
/** Separate deck, piers, arch ribs and railings; water below the arch is not a collider. Matches bridge_geometry.py. */
export function bridgeSolid(map:ParkMap,p:Vec,radius=0){const b=bridgeDeck(map,p.x,p.z);
 const width=Math.abs(b.side),spanIn=Math.min(b.s,b.length-b.s);
 if(spanIn < -radius-1e-7||width>WING_INNER+radius)return false;
 // Only the short front closure and the inside of the rounded shoulders
 // are masonry. Ground height carries the rider over the grass outside.
 if(spanIn<=BANK_RUN+radius&&width>=PIER_HALF_WIDTH-radius&&p.y>=2&&p.y<=6){
  if(spanIn<=WING_DEPTH+radius)return true;
  if(width>=WING_INNER-WING_DEPTH-radius){
   const run=Math.max(0,spanIn-radius);
   if(run<BANK_RUN&&p.y<=2+approachRise(-run,WING_INNER,b.s>b.length/2))return true;
  }
 }
 if(width>13+radius)return false;
 const deck=b.height;if(p.y>=deck-.35&&p.y<=deck+.08)return true;
 if(Math.abs(b.side)>11.8-radius&&p.y>=deck&&p.y<=deck+1.6)return true;
 const span=b.length/19,q=((b.s%span)+span)%span,near=Math.min(q,span-q);
 if(near<.75+radius&&Math.abs(b.side)<PIER_HALF_WIDTH+radius&&p.y<=deck&&p.y>=-.5)return true;
 if(near<2.1+radius&&p.y<1&&p.y>=-.5)return true;
 if(p.y>deck||p.y<.3)return false;
 const rib=[-11.7,-7,-2.35,2.35,7,11.7].some(v=>Math.abs(b.side-v)<.34+radius);
 // End of the swept footprint is lower on either side of each arch crown.
 const arch=(s:number)=>1.25+(deck-2.05)*Math.sin(Math.PI*Math.max(0,Math.min(1,s/span)))-.65;
 return rib&&p.y>=Math.min(arch(q-radius),arch(q+radius));
}
export function bridgeRay(map:ParkMap,o:Vec,d:Vec,max:number,radius:number){
 // Tight broad phase keeps distant bridge checks out of tree/urban flight.
 const a=bridgeDeck(map,o.x,o.z),reach=max*Math.sqrt(d.x*d.x+d.z*d.z);
 const spanIn=Math.min(a.s,a.length-a.s),padding=radius+reach+1e-7;
 const halfWidth=spanIn<=BANK_RUN+padding?WING_INNER:13;
 if(Math.abs(a.side)>halfWidth+padding||spanIn < -padding)return null;
 // The crowned deck rises by at most 4*pi/length per horizontal metre.
 // For a ray wholly inside both railings, even its lowest point may be
 // above every possible deck or pier hit. All boundary cases stay sampled.
 if(max>=0&&radius>=0&&a.length>0){
  if(Math.abs(a.side)+reach<11.8-radius-1e-6&&
     Math.min(o.y,o.y+d.y*max)>a.height+.08+4*Math.PI*reach/a.length+1e-6)return null;
 }
 const steps=Math.max(1,Math.ceil(max/.18));for(let i=0;i<=steps;i++){const t=max*i/steps;if(bridgeSolid(map,{x:o.x+d.x*t,y:o.y+d.y*t,z:o.z+d.z*t},radius))return t;}return null;
}
