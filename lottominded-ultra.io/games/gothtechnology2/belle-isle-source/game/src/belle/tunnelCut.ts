import * as T from 'three';
import type {GroundRange} from './groundDrawRange.ts';
import type {StreetPlan} from './streetPlan.ts';
import {overlapsTunnelMerge} from './tunnelStreets.ts';
import {TUNNEL_END,TUNNEL_HEADING,TUNNEL_PORTAL,tunnelLocal,tunnelWorld} from './jeffersonTunnel.ts';

// Inside the retaining-wall thickness. The middle span stays intact so
// pedestrians and vehicles on Jefferson can cross over the excavation.
export const TUNNEL_CUT_HALF=6.36;
const [ox,oz]=tunnelWorld(0,0),ux=Math.sin(TUNNEL_HEADING),uz=Math.cos(TUNNEL_HEADING);
const rx=Math.abs(ux)*TUNNEL_END+Math.abs(uz)*TUNNEL_CUT_HALF;
const rz=Math.abs(uz)*TUNNEL_END+Math.abs(ux)*TUNNEL_CUT_HALF;
type Site={x:number;z:number};
type Plane=(v:Site)=>number;
// A single flat-land triangle can span the whole city. Its vertices may all
// be outside tunnelLocal's fast query bounds and still cover both openings.
const station=(v:Site)=>(v.x-ox)*ux+(v.z-oz)*uz;
const right=(v:Site)=>(v.z-oz)*ux-(v.x-ox)*uz;
const cuts:Plane[][]=[-1,1].map(k=>[
 v=>k*station(v)-TUNNEL_PORTAL,v=>TUNNEL_END-k*station(v),
 v=>TUNNEL_CUT_HALF-right(v),v=>TUNNEL_CUT_HALF+right(v)
]);
function near(ax:number,az:number,bx:number,bz:number,cx:number,cz:number){
 return Math.min(ax,bx,cx)<ox+rx&&Math.max(ax,bx,cx)>ox-rx&&Math.min(az,bz,cz)<oz+rz&&Math.max(az,bz,cz)>oz-rz;
}

/** Subtract convex boxes one plane at a time. Each outside piece is final
 * for that box. Use full 3D edges so vertical curb faces survive too.
 * null means unchanged, [] means the whole triangle was inside the void. */
export function clipTunnelTriangle<V extends Site>(a:V,b:V,c:V,lerp:(a:V,b:V,t:number)=>V):V[][]|null{
 if(!near(a.x,a.z,b.x,b.z,c.x,c.z))return null;
 let parts=[[a,b,c]],changed=false;
 for(const planes of cuts){
  const kept:V[][]=[];
  for(const part of parts){
   let candidate=part;
   const outside:V[][]=[];
   for(const distance of planes){
    const inner:V[]=[],outer:V[]=[];
    let prev=candidate[candidate.length-1],d=distance(prev),inside=false;
    if(Math.abs(d)<1e-8)d=0;
    for(const p of candidate){
     let next=distance(p);if(Math.abs(next)<1e-8)next=0;
     if(d*next<0){const cut=lerp(prev,p,d/(d-next));inner.push(cut);outer.push(cut);}
     if(next>0)inside=true;
     if(next>=0)inner.push(p);
     if(next<=0)outer.push(p);
     prev=p;d=next;
    }
    if(!inside||inner.length<3){
     candidate=[];break;
    }
    if(outer.length>=3)outside.push(outer);
    candidate=inner;
   }
   if(!candidate.length)kept.push(part);
   else {changed=true;kept.push(...outside);}
  }
  parts=kept;
 }
 return changed?parts:null;
}

type Vertex=Site&{index:number;edge?:[Vertex,Vertex,number]};
const blend=(a:Vertex,b:Vertex,t:number):Vertex=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,index:-1,edge:[a,b,t]});

/** Clip before registering geometry for ground contact or merging tiles.
 * New edge vertices interpolate all source channels (including routeCoord).
 * Preserve the order and original indices of every unaffected triangle.
 * A fragment stays inside its source range's box, so only range ends move. */
export function cutTunnelGeometry(g:T.BufferGeometry,ranges?:GroundRange[]){
 const source=g.index;if(!source||source.count===0)return ranges;
 const p=g.getAttribute('position');
 const original=(index:number):Vertex=>({index,x:p.getX(index),z:p.getZ(index)});
 const extra:Vertex[]=[],out:number[]=[];
 function emit(v:Vertex){
  if(v.index<0){v.index=p.count+extra.length;extra.push(v);}
  out.push(v.index);
 }
 let copied=0,range=0;
 const ends:number[]=[];
 for(let i=0;i<source.count;i+=3){
  const a=source.getX(i),b=source.getX(i+1),c=source.getX(i+2);
  if(near(p.getX(a),p.getZ(a),p.getX(b),p.getZ(b),p.getX(c),p.getZ(c))){
   const pieces=clipTunnelTriangle(original(a),original(b),original(c),blend);
   if(pieces){
    for(let j=copied;j<i;j++)out.push(source.getX(j));
    for(const part of pieces)for(let j=2;j<part.length;j++){
     emit(part[0]);emit(part[j-1]);emit(part[j]);
    }
    copied=i+3;
   }
  }
  if(ranges&&range<ranges.length&&ranges[range][0]===i+3){ends.push(out.length+i+3-copied);range++;}
 }
 if(!copied)return ranges;
 for(let j=copied;j<source.count;j++)out.push(source.getX(j));
 if(extra.length)for(const [name,attr] of Object.entries(g.attributes)){
  const n=attr.itemSize,values=new Float32Array((p.count+extra.length)*n);
  if(attr instanceof T.BufferAttribute)values.set(attr.array);
  else for(let i=0;i<p.count;i++)for(let k=0;k<n;k++)values[i*n+k]=attr.getComponent(i,k);
  function value(v:Vertex,k:number):number{
   if(!v.edge)return attr.getComponent(v.index,k);
   const [a,b,t]=v.edge;
   return (1-t)*value(a,k)+t*value(b,k);
  }
  for(const v of extra)for(let k=0;k<n;k++)values[v.index*n+k]=value(v,k);
  g.setAttribute(name,new T.BufferAttribute(values,n,attr.normalized));
 }
 g.setIndex(out);
 return ranges?.map((r,i):GroundRange=>[ends[i],r[1],r[2],r[3],r[4],r[5],r[6]])
  .filter((r,i)=>r[0]>(i?ends[i-1]:0));
}

/** Remove the displaced surface furniture before street batches and sign
 * atlases are built. Check extents as well as centres for long curb runs. */
export function clearTunnelStreetDetails(plan:StreetPlan){
 function keep(b:{x:number;z:number;w:number;yaw:number;l?:number}){
  const q=tunnelLocal(b.x,b.z);if(!q)return true;
  const a=b.yaw-TUNNEL_HEADING,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),l=b.l??.16;
  const ds=(s*b.w+c*l)*.5,dx=(c*b.w+s*l)*.5;
  if(b.l!==undefined&&overlapsTunnelMerge(q.s,q.x,ds,dx))return false;
  return Math.abs(q.x)>=TUNNEL_CUT_HALF+dx||Math.abs(q.s)<=TUNNEL_PORTAL-ds||Math.abs(q.s)>=TUNNEL_END+ds;
 }
 plan.boxes=plan.boxes.filter(keep);
 plan.signs=plan.signs.filter(keep);
}
