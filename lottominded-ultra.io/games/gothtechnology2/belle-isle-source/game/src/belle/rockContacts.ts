import type {BufferGeometry,Matrix4} from 'three';

export type RockVector=Readonly<{x:number;y:number;z:number}>;
export type RockContact=Readonly<{x:number;y:number;z:number;normal:RockVector;id:string;collider:Readonly<{x:number;z:number}>;traction:number}>;
export type RockRayContact=RockContact&Readonly<{distance:number}>;
export type RockContactInstance=Readonly<{id:string;geometry:BufferGeometry;matrix:Matrix4;collider:Readonly<{x:number;z:number}>}>;
type Bounds={minX:number;minY:number;minZ:number;maxX:number;maxY:number;maxZ:number};
type Triangle={ax:number;ay:number;az:number;bx:number;by:number;bz:number;cx:number;cy:number;cz:number;nx:number;ny:number;nz:number};
type Rock={id:string;collider:Readonly<{x:number;z:number}>;bounds:Bounds;triangles:Triangle[]};
type Profile={rocks:Rock[];cells:Map<string,number[]>;bounds:Bounds;triangles:number};
const CELL=8,EPS=1e-9,TRACTION=1.45;
const emptyBounds=():Bounds=>({minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity});
const valid=(v:RockVector)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const key=(x:number,z:number)=>x+','+z;
function include(b:Bounds,x:number,y:number,z:number){b.minX=Math.min(b.minX,x);b.minY=Math.min(b.minY,y);b.minZ=Math.min(b.minZ,z);b.maxX=Math.max(b.maxX,x);b.maxY=Math.max(b.maxY,y);b.maxZ=Math.max(b.maxZ,z);}
function profile(instances:readonly RockContactInstance[]):Profile{
 const rocks:Rock[]=[],cells=new Map<string,number[]>(),bounds=emptyBounds(),ids=new Set<string>();let triangles=0;
 for(const instance of instances){
  if(ids.has(instance.id))throw Error('Duplicate rock contact ID: '+instance.id);ids.add(instance.id);
  if(!Number.isFinite(instance.collider.x)||!Number.isFinite(instance.collider.z)||instance.matrix.elements.some(v=>!Number.isFinite(v)))throw Error('Invalid rock contact transform');
  const position=instance.geometry.getAttribute('position'),index=instance.geometry.getIndex();
  if(!position||position.itemSize!==3)throw Error('Rock contact geometry needs position triangles');
  const count=index?.count??position.count,start=instance.geometry.drawRange.start,end=Math.min(count,start+instance.geometry.drawRange.count);
  if(start%3||end%3)throw Error('Incomplete rock contact triangle');
  const rock:Rock={id:instance.id,collider:Object.freeze({...instance.collider}),bounds:emptyBounds(),triangles:[]},m=instance.matrix.elements;
  const point=(n:number)=>{const i=index?index.getX(n):n,x=position.getX(i),y=position.getY(i),z=position.getZ(i);return {x:m[0]*x+m[4]*y+m[8]*z+m[12],y:m[1]*x+m[5]*y+m[9]*z+m[13],z:m[2]*x+m[6]*y+m[10]*z+m[14]};};
  for(let i=start;i<end;i+=3){
   const a=point(i),b=point(i+1),c=point(i+2);if(!valid(a)||!valid(b)||!valid(c))throw Error('Non-finite rock contact vertex');
   const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
   let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const length=Math.hypot(nx,ny,nz);if(length<EPS)continue;
   nx/=length;ny/=length;nz/=length;
   rock.triangles.push({ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z,cx:c.x,cy:c.y,cz:c.z,nx,ny,nz});
   for(const p of [a,b,c]){include(rock.bounds,p.x,p.y,p.z);include(bounds,p.x,p.y,p.z);}
  }
  if(!rock.triangles.length)continue;const id=rocks.length;rocks.push(rock);triangles+=rock.triangles.length;
  for(let x=Math.floor(rock.bounds.minX/CELL);x<=Math.floor(rock.bounds.maxX/CELL);x++)for(let z=Math.floor(rock.bounds.minZ/CELL);z<=Math.floor(rock.bounds.maxZ/CELL);z++){
   const k=key(x,z),bucket=cells.get(k);if(bucket)bucket.push(id);else cells.set(k,[id]);
  }
 }
 return {rocks,cells,bounds,triangles};
}
function interval(b:Bounds,o:RockVector,d:RockVector,max:number){
 let lo=0,hi=max;
 for(const [origin,direction,min,max] of [[o.x,d.x,b.minX,b.maxX],[o.y,d.y,b.minY,b.maxY],[o.z,d.z,b.minZ,b.maxZ]]){
  if(Math.abs(direction)<EPS){if(origin<min-EPS||origin>max+EPS)return null;continue;}
  const a=(min-origin)/direction,c=(max-origin)/direction;lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));if(lo>hi+EPS)return null;
 }
 return {lo,hi};
}
function intersection(t:Triangle,o:RockVector,d:RockVector,max:number){
 const e1x=t.bx-t.ax,e1y=t.by-t.ay,e1z=t.bz-t.az,e2x=t.cx-t.ax,e2y=t.cy-t.ay,e2z=t.cz-t.az;
 const px=d.y*e2z-d.z*e2y,py=d.z*e2x-d.x*e2z,pz=d.x*e2y-d.y*e2x,det=e1x*px+e1y*py+e1z*pz;
 if(Math.abs(det)<EPS)return null;const inv=1/det,tx=o.x-t.ax,ty=o.y-t.ay,tz=o.z-t.az,u=(tx*px+ty*py+tz*pz)*inv;
 if(u < -EPS||u>1+EPS)return null;
 const qx=ty*e1z-tz*e1y,qy=tz*e1x-tx*e1z,qz=tx*e1y-ty*e1x,v=(d.x*qx+d.y*qy+d.z*qz)*inv;
 if(v < -EPS||u+v>1+EPS)return null;
 const distance=(e2x*qx+e2y*qy+e2z*qz)*inv;return distance>=-EPS&&distance<=max+EPS?Math.max(0,distance):null;
}

/** Exact immutable copies of the near rock triangles and instance transforms.
 * The 8 m spatial index is physics-owned: neither visibility nor pool prefixes
 * change its lifetime. Artwork profiles change only when the global near-mesh
 * mode changes; a distant/frustum-culled rock retains the same support shape.
 * Existing terrain cylinders remain the default collision authority. Only an
 * actor that validates this contact may opt into terrain's support-aware path.
 */
export class RockContactSurface {
 private profiles=new Map<string,Profile>();private active='fallback';private disposed=false;
 private queries=0;private candidateTests=0;private triangleTests=0;
 constructor(instances:readonly RockContactInstance[]){this.profiles.set('fallback',profile(instances));}
 addProfile(name:string,instances:readonly RockContactInstance[]){if(this.disposed||this.profiles.has(name))throw Error('Duplicate/disposed rock contact profile');this.profiles.set(name,profile(instances));}
 setProfile(name:string){if(this.disposed||!this.profiles.has(name))return false;this.active=name;return true;}
 private contact(rock:Rock,t:Triangle,o:RockVector,d:RockVector,distance:number):RockRayContact{
  return {x:o.x+d.x*distance,y:o.y+d.y*distance,z:o.z+d.z*distance,normal:{x:t.nx,y:t.ny,z:t.nz},id:rock.id,collider:rock.collider,traction:TRACTION,distance};
 }
 sample(x:number,z:number,originY:number,maxDrop:number):RockContact|null{
  if(this.disposed||![x,z,originY,maxDrop].every(Number.isFinite)||maxDrop<0)return null;
  const p=this.profiles.get(this.active)!;this.queries++;let best=maxDrop,hit:RockRayContact|null=null;
  const o={x,y:originY,z},d={x:0,y:-1,z:0};
  for(const i of p.cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)))??[]){
   const rock=p.rocks[i];this.candidateTests++;if(!interval(rock.bounds,o,d,best))continue;
   for(const triangle of rock.triangles){
    // The underside of an overhang cannot authorize walking through the rock.
    if(triangle.ny<=EPS)continue;this.triangleTests++;const distance=intersection(triangle,o,d,best);
    if(distance!==null){best=distance;hit=this.contact(rock,triangle,o,d,distance);}
   }
  }
  return hit;
 }
 raycast(origin:RockVector,direction:RockVector,maxDistance:number):RockRayContact|null{
  if(this.disposed||!valid(origin)||!valid(direction)||!Number.isFinite(maxDistance)||maxDistance<0)return null;
  const length=Math.hypot(direction.x,direction.y,direction.z);if(length<EPS)return null;
  const d={x:direction.x/length,y:direction.y/length,z:direction.z/length},p=this.profiles.get(this.active)!;this.queries++;
  if(!p.rocks.length)return null;const range=interval(p.bounds,origin,d,maxDistance);if(!range)return null;
  let best=maxDistance,hit:RockRayContact|null=null;const tested=new Set<number>();
  const visit=(cx:number,cz:number)=>{
   for(const i of p.cells.get(key(cx,cz))??[]){
    if(tested.has(i))continue;tested.add(i);this.candidateTests++;const rock=p.rocks[i];if(!interval(rock.bounds,origin,d,best))continue;
    for(const triangle of rock.triangles){this.triangleTests++;const distance=intersection(triangle,origin,d,best);if(distance!==null){best=distance;hit=this.contact(rock,triangle,origin,d,distance);}}
   }
  };
  let x=Math.floor((origin.x+d.x*range.lo)/CELL),z=Math.floor((origin.z+d.z*range.lo)/CELL),at=range.lo;
  const sx=Math.sign(d.x),sz=Math.sign(d.z),stepX=Math.abs(d.x)<EPS?Infinity:CELL/Math.abs(d.x),stepZ=Math.abs(d.z)<EPS?Infinity:CELL/Math.abs(d.z);
  let nextX=sx===0?Infinity:((x+(sx>0?1:0))*CELL-origin.x)/d.x,nextZ=sz===0?Infinity:((z+(sz>0?1:0))*CELL-origin.z)/d.z;
  // Amanatides–Woo traversal visits cells crossed by the ray, not its entire
  // rectangular footprint. Boundary/corner neighbors retain tangent hits.
  while(at<=Math.min(range.hi,best)+EPS){
   visit(x,z);if(nextX===Infinity&&nextZ===Infinity)break;
   if(Math.abs(nextX-nextZ)<EPS){visit(x+sx,z);visit(x,z+sz);at=nextX;x+=sx;z+=sz;nextX+=stepX;nextZ+=stepZ;}
   else if(nextX<nextZ){at=nextX;x+=sx;nextX+=stepX;}else{at=nextZ;z+=sz;nextZ+=stepZ;}
  }
  return hit;
 }
 snapshot(){const p=this.profiles.get(this.active);return Object.freeze({profile:this.active,rocks:p?.rocks.length??0,triangles:p?.triangles??0,cells:p?.cells.size??0,queries:this.queries,candidateTests:this.candidateTests,triangleTests:this.triangleTests});}
 dispose(){this.disposed=true;this.profiles.clear();}
}
const surfaces=new WeakMap<object,RockContactSurface>();
export function getRockContactSurface(terrain:object):RockContactSurface|null{return surfaces.get(terrain)??null;}
/** Registration cleanup cannot remove a newer surface installed for the owner. */
export function registerRockContactSurface(terrain:object,surface:RockContactSurface){
 surfaces.set(terrain,surface);return ()=>{if(surfaces.get(terrain)===surface)surfaces.delete(terrain);surface.dispose();};
}
