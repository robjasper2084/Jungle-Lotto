import type {BufferGeometry,Matrix4} from 'three';

export type RockVector=Readonly<{x:number;y:number;z:number}>;
export type RockContact=Readonly<{x:number;y:number;z:number;normal:RockVector;id:string;collider:Readonly<{x:number;z:number}>;traction:number}>;
export type RockRayContact=RockContact&Readonly<{distance:number}>;
export type RockFootprintClearance=Readonly<{lift:number;contact:RockContact}>;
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
function clipPolygon(points:RockVector[],signedDistance:(point:RockVector)=>number):RockVector[]{
 const clipped:RockVector[]=[];if(!points.length)return clipped;
 let a=points[points.length-1],da=signedDistance(a);
 for(const b of points){
  const db=signedDistance(b),insideA=da>=-EPS,insideB=db>=-EPS;
  if(insideA!==insideB){
   const amount=Math.max(0,Math.min(1,da/(da-db)));
   clipped.push({x:a.x+(b.x-a.x)*amount,y:a.y+(b.y-a.y)*amount,z:a.z+(b.z-a.z)*amount});
  }
  if(insideB)clipped.push(b);a=b;da=db;
 }
 return clipped;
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
 private queries=0;private footprintQueries=0;private candidateTests=0;private triangleTests=0;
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
 /** Maximum signed vertical separation over a continuous, calibrated sole
  * plane. The caller supplies an ordered convex coplanar polygon; either
  * winding is accepted. A ridge inside that polygon is tested even if every
  * point ray at its corners misses it. Negative separation is retained so a
  * consumer can apply its existing sole clearance without changing physics.
  * Input bounds keep the broad phase local and independent of render culling.
  */
 footprintClearance(points:readonly RockVector[],originY:number,maxDrop:number):RockFootprintClearance|null{
  if(this.disposed||points.length<3||points.length>32||!points.every(valid)||![originY,maxDrop].every(Number.isFinite)||maxDrop<0)return null;
  const first=points[0],bounds=emptyBounds();for(const p of points)include(bounds,p.x,p.y,p.z);
  if(bounds.maxX-bounds.minX>4||bounds.maxZ-bounds.minZ>4)return null;
  let area=0,nx=0,ny=0,nz=0;
  for(let i=1;i<points.length-1;i++){
   const a=points[i],b=points[i+1],ux=a.x-first.x,uy=a.y-first.y,uz=a.z-first.z,vx=b.x-first.x,vy=b.y-first.y,vz=b.z-first.z;
   area+=ux*vz-uz*vx;
   if(Math.abs(ny)<EPS){nx=uy*vz-uz*vy;ny=uz*vx-ux*vz;nz=ux*vy-uy*vx;}
  }
  const length=Math.hypot(nx,ny,nz);if(Math.abs(area)<EPS||length<EPS||Math.abs(ny)/length<.0001)return null;
  for(const p of points)if(Math.abs(nx*(p.x-first.x)+ny*(p.y-first.y)+nz*(p.z-first.z))/length>1e-5)return null;
  const winding=Math.sign(area),edges=points.map((a,i)=>{const b=points[(i+1)%points.length];return{a,dx:b.x-a.x,dz:b.z-a.z};});
  // Reject concave/self-crossing input instead of silently expanding support.
  for(const edge of edges)for(const p of points)if(winding*(edge.dx*(p.z-edge.a.z)-edge.dz*(p.x-edge.a.x))<-EPS)return null;
  const planeY=(x:number,z:number)=>first.y-(nx*(x-first.x)+nz*(z-first.z))/ny;
  const profile=this.profiles.get(this.active)!;this.queries++;this.footprintQueries++;
  const tested=new Set<number>();let best=-Infinity,result:RockFootprintClearance|null=null;
  for(let x=Math.floor(bounds.minX/CELL);x<=Math.floor(bounds.maxX/CELL);x++)for(let z=Math.floor(bounds.minZ/CELL);z<=Math.floor(bounds.maxZ/CELL);z++){
   for(const id of profile.cells.get(key(x,z))??[]){
    if(tested.has(id))continue;tested.add(id);this.candidateTests++;const rock=profile.rocks[id],b=rock.bounds;
    if(b.maxX<bounds.minX||b.minX>bounds.maxX||b.maxZ<bounds.minZ||b.minZ>bounds.maxZ||b.maxY<originY-maxDrop||b.minY>originY)continue;
    for(const triangle of rock.triangles){
     if(triangle.ny<=EPS)continue;this.triangleTests++;
     if(Math.max(triangle.ax,triangle.bx,triangle.cx)<bounds.minX||Math.min(triangle.ax,triangle.bx,triangle.cx)>bounds.maxX||Math.max(triangle.az,triangle.bz,triangle.cz)<bounds.minZ||Math.min(triangle.az,triangle.bz,triangle.cz)>bounds.maxZ||Math.max(triangle.ay,triangle.by,triangle.cy)<originY-maxDrop||Math.min(triangle.ay,triangle.by,triangle.cy)>originY)continue;
     let polygon:RockVector[]=[{x:triangle.ax,y:triangle.ay,z:triangle.az},{x:triangle.bx,y:triangle.by,z:triangle.bz},{x:triangle.cx,y:triangle.cy,z:triangle.cz}];
     for(const edge of edges){polygon=clipPolygon(polygon,p=>winding*(edge.dx*(p.z-edge.a.z)-edge.dz*(p.x-edge.a.x)));if(!polygon.length)break;}
     if(!polygon.length)continue;
     polygon=clipPolygon(polygon,p=>originY-p.y);polygon=clipPolygon(polygon,p=>p.y-(originY-maxDrop));
     // Both surfaces are affine on each clipped triangle. Their maximum
     // separation is at an intersection vertex, including an interior peak.
     for(const p of polygon){const lift=p.y-planeY(p.x,p.z);if(lift>best){best=lift;result={lift,contact:{x:p.x,y:p.y,z:p.z,normal:{x:triangle.nx,y:triangle.ny,z:triangle.nz},id:rock.id,collider:rock.collider,traction:TRACTION}};}}
    }
   }
  }
  return result;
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
 snapshot(){const p=this.profiles.get(this.active);return Object.freeze({profile:this.active,rocks:p?.rocks.length??0,triangles:p?.triangles??0,cells:p?.cells.size??0,queries:this.queries,footprintQueries:this.footprintQueries,candidateTests:this.candidateTests,triangleTests:this.triangleTests});}
 dispose(){this.disposed=true;this.profiles.clear();}
}
const surfaces=new WeakMap<object,RockContactSurface>();
export function getRockContactSurface(terrain:object):RockContactSurface|null{return surfaces.get(terrain)??null;}
/** Registration cleanup cannot remove a newer surface installed for the owner. */
export function registerRockContactSurface(terrain:object,surface:RockContactSurface){
 surfaces.set(terrain,surface);return ()=>{if(surfaces.get(terrain)===surface)surfaces.delete(terrain);surface.dispose();};
}
