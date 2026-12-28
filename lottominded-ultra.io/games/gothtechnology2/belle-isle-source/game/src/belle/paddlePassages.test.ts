import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics} from './paddlePhysics.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(map,true),water=new DisplayedWaterSurface(map,terrain);
type Crossing={id:string;x:number;z:number;heading:number;reach:number};
const routes:Crossing[]=[];

// Derive the widest continuous water corridor independently of canPlace.
// Parallel walks on MacArthur share the main arch test below.
for(const r of map.roads.filter(r=>r.bridge)){
 const a=r.points[0],b=r.points[r.points.length-1];
 const length=Math.hypot(a[0]-b[0],a[1]-b[1]),u=(b[0]-a[0])/length,v=(b[1]-a[1])/length;
 if(length>600)continue;
 const reach=r.width*.5+3;
 let run=0,best=0,route:Crossing|undefined;
 for(let d=0;d<length;d+=.4){
  const x=a[0]+u*d,z=a[1]+v*d,level=water.datum(x,z);
  let valid=true;
  for(let j=-reach;j<=reach;j+=.65){
   const X=x+v*j,Z=z-u*j;
   if(terrain.land(X,Z,level,[])||water.datum(X,Z)!==level){valid=false;break;}
  }
  run=valid?run+1:0;
  if(run<=best)continue;
  best=run;
  route={id:r.id,x:x-(best-1)*.2*u,z:z-(best-1)*.2*v,heading:Math.atan2(v,-u),reach};
 }
 if(route)routes.push(route);
}
const {a,b,width,length,arches=19}=map.bridge,u=(b[0]-a[0])/length,v=(b[1]-a[1])/length;
const small=routes.length;
for(let i=0;i<arches;i++){
 // The first span is wholly over land. The island-side bank cuts across
 // the last opening, leaving a narrow navigable lane beside the last pier.
 const along=length*i/arches+(i===arches-1?3.25:.5*length/arches);
 const x=a[0]+u*along,z=a[1]+v*along;
 if(!i){assert(terrain.land(x,z,0,[]));continue;}
 routes.push({id:'MacArthur '+(i+1),x,z,heading:Math.atan2(v,-u),reach:width*.5+4});
}
test('crossing inventory retains low spans, open arches and solid pier foundations',()=>{
 assert.equal(small,40);
 assert.equal(routes.length,58);
 const sim=new PaddlePhysics('canoe',terrain,water);
 const d=length*8/arches;
 assert(!sim.canPlace(a[0]+u*d,a[1]+v*d,Math.atan2(v,-u),true));
});

for(const mode of ['canoe','kayak','motor'] as const)for(const loaded of [false,true]){
 test(mode+' crosses all mapped water passages in both directions '+(loaded?'with dog':'solo'),()=>{
  const sim=new PaddlePhysics(mode==='canoe'?'canoe':'kayak',terrain,water);
  for(const {id,x,z,heading,reach} of routes)for(const sign of [-1,1]){
   const h=heading+(sign<0?Math.PI:0),dx=Math.sin(h),dz=Math.cos(h);
   const startX=x-dx*reach,startZ=z-dz*reach;
   water.prepare(0,startX,startZ,0);
   assert(sim.reset(startX,startZ,h,loaded),id+' approach '+sign);
   sim.motor=mode==='motor';
   let crossed=false,low=false;
   for(let frame=1;frame<=900;frame++){
    const p=sim.pose;
    water.prepare(frame,p.x,p.z,frame/30);
    sim.advance(1/30,1,0,false);
    low||=sim.overhead>.98;
    assert(!sim.collision,id+' contact '+sign+' frame '+frame);
    if((p.x-x)*dx+(p.z-z)*dz>=reach){crossed=true;break;}
   }
   assert(crossed,id+' exit '+sign);
   if(!id.startsWith('MacArthur'))assert(low,id+' missing low view');
  }
 });
}
