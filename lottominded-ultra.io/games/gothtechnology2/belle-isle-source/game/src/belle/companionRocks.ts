import * as T from 'three';
import type {ShoreInstance} from './shoreDetail.ts';

/** Spatial shortlist of the same shoreline meshes used for rendering. Build
 * only for dog owners. The visible instance batch can change with the camera. */
export function shorelineFooting(stones:readonly ShoreInstance[],standard:T.BufferGeometry,near:T.BufferGeometry){
 const cells=new Map<number,ShoreInstance[]>();
 const key=(x:number,z:number)=>Math.floor(x/6)*65536+Math.floor(z/6);
 let indexed=false;
 const probe=new T.Mesh(standard),ray=new T.Raycaster(),hits:T.Intersection[]=[];
 ray.ray.direction.set(0,-1,0);
 const poses=new WeakMap<ShoreInstance,T.Matrix4>();
 function build(){
  for(const s of stones){
   const r=1.7*Math.max(s.sx,s.sy,s.sz);
   for(let x=Math.floor((s.x-r)/6);x<=Math.floor((s.x+r)/6);x++)
    for(let z=Math.floor((s.z-r)/6);z<=Math.floor((s.z+r)/6);z++){
     const k=key(x*6,z*6);
     if(!cells.has(k))cells.set(k,[]);
     cells.get(k)!.push(s);
    }
  }
  indexed=true;
 }
 return {
  quality(q:string){probe.geometry=q==='high'?near:standard;},
  top(x:number,z:number){
   if(!indexed)build();
   let top=-Infinity;
   const candidates=cells.get(key(x,z));
   if(!candidates)return top;
   ray.ray.origin.set(x,30,z);
   for(const s of candidates){
    const r=1.7*Math.max(s.sx,s.sy,s.sz);
    if(Math.abs(x-s.x)>r||Math.abs(z-s.z)>r)continue;
    let pose=poses.get(s);
    if(!pose){
     probe.rotation.set(.25*Math.sin(s.x*.78+s.z),s.yaw,.31*Math.sin(s.z*.83-s.x),'YXZ');
     probe.scale.set(s.sx,s.sy,s.sz);probe.position.set(s.x,s.y,s.z);probe.updateMatrix();
     pose=probe.matrix.clone();poses.set(s,pose);
    }
    probe.matrixWorld.copy(pose);hits.length=0;probe.raycast(ray,hits);
    for(const hit of hits)top=Math.max(top,hit.point.y);
   }
   return top;
  }
 };
}
