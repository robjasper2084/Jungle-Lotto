import {DETROIT_CANDIDATE} from './hydrofestDetroitCourse.mjs';
export const WATERFRONT_ASSETS=Object.freeze([
 Object.freeze({id:'skyline',path:'./belle/detroit-skyline.glb',bytes:2788944,gitBlob:'6f5a5ac5b2720f5e4719944e7e4208637ddefaf5'}),
 Object.freeze({id:'yacht',path:'./belle/yacht-club.glb',bytes:8144556,gitBlob:'b7d5982bc36271f99d80693bef8ec9965073d3f5'})
]);
export function isWaterfrontMesh(id,name){name=String(name).replaceAll('_',' ');return id==='skyline'?/^Detroit Skyline /.test(name)&&!/riverbank/i.test(name):id==='yacht'?/^DYC (exterior |lettering )/.test(name):false;}
export function waterfrontBoxAllowed(b,course=DETROIT_CANDIDATE,margin=3){
 if(!b||![b.minX,b.maxX,b.minZ,b.maxZ,margin].every(Number.isFinite)||b.minX>b.maxX||b.minZ>b.maxZ||margin<0)return false;
 const corners=[b.minX,b.maxX].flatMap(x=>[b.minZ,b.maxZ].map(z=>course.toLocal({x,z})));
 const x0=Math.min(...corners.map(p=>p.x)),x1=Math.max(...corners.map(p=>p.x)),z0=Math.min(...corners.map(p=>p.z)),z1=Math.max(...corners.map(p=>p.z));
 return waterfrontLocalBoundsAllowed({x0,x1,z0,z1},course,margin);
}
export function waterfrontLocalBoundsAllowed({x0,x1,z0,z1},course=DETROIT_CANDIDATE,margin=3){
 if(![x0,x1,z0,z1,margin].every(Number.isFinite)||x0>x1||z0>z1||margin<0)return false;
 const dx=x0>0?x0:x1<0?-x1:0,H=course.straightM/2,dz=z0>H?z0-H:z1< -H?-H-z1:0;
 return Math.hypot(dx,dz)>=course.radiusM+course.widthM/2+margin;
}
export function planWaterfrontBuildings(map,course=DETROIT_CANDIDATE){
 if(course.synthetic)return [];
 if(!Array.isArray(map?.buildings))throw Error('Mapped buildings unavailable');
 return map.buildings.filter(b=>{
  const p=b.points;if(!Array.isArray(p)||p.length<3||!p.every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite))||!Number.isFinite(b.height)||b.height<2||b.height>300)return false;
  const center=course.toLocal({x:p.reduce((a,b)=>a+b[0],0)/p.length,z:p.reduce((a,b)=>a+b[1],0)/p.length});
  if(Math.abs(center.x)>1150||Math.abs(center.z)>course.straightM/2+550)return false;
  return waterfrontBoxAllowed({minX:Math.min(...p.map(a=>a[0])),maxX:Math.max(...p.map(a=>a[0])),minZ:Math.min(...p.map(a=>a[1])),maxZ:Math.max(...p.map(a=>a[1]))},course);
 }).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
}
