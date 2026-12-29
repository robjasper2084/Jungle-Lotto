import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {ParkTerrain,segment,inside,type ParkMap,type Point} from './terrain.ts';import {FacilityCollision,facilityPlan} from './facilityPlan.ts';
import {coastGuardWallFooting} from './coastGuardWallFooting.ts';
import {buildRiverBank} from './riverBank.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,plan=facilityPlan(map),terrain=new ParkTerrain(map);
test('mapped facilities include shelters, restrooms, sheds and gates without duplicate footprints',()=>{const s=map.facilities!.sites;assert.equal(s.length,new Set(s.map(s=>s.id)).size);assert(s.filter(s=>s.kind==='shelter').length>=20);assert(s.filter(s=>s.kind==='restroom').length>=8);assert(s.filter(s=>s.kind==='shed').length>=2);assert(map.facilities!.gates.length>15);assert(s.every(s=>map.buildings.some(b=>b.id===s.id)));});
test('shelters have open centers and their support posts collide',()=>{for(const s of plan.shelters){assert(!terrain.facilities.blocked(...s.site.center,.32),s.site.name+' center');assert(!terrain.boxes.some(b=>b.points===s.site.points));for(const p of s.posts)assert(terrain.facilities.blocked(...p,.32),s.site.name+' post');}});
test('new fences keep mapped road and pedestrian centerlines clear',()=>{const fences=new FacilityCollision({...map,facilities:{...map.facilities!,sites:[],gates:[]}});for(const r of map.roads)for(let i=1;i<r.points.length;i++){const a=r.points[i-1],b=r.points[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.ceil(l/1.2);for(let j=0;j<=steps;j++){const x=a[0]+(b[0]-a[0])*j/steps,z=a[1]+(b[1]-a[1])*j/steps;assert(!fences.blocked(x,z,.35),'route '+r.id+' at '+x+','+z);}}});
test('open gates do not block their center, and fence raycasts stop at visible height',()=>{const gates=new FacilityCollision({...map,facilities:{...map.facilities!,sites:[],fences:[]}});for(const g of map.facilities!.gates)assert(!gates.blocked(...g.p,.4),g.id);const sample={...map,facilities:{version:1,sites:[],gates:[],notes:'test',fences:[{id:'test',a:[0,0] as [number,number],b:[5,0] as [number,number],height:1.25,style:'iron' as const}]}};const c=new FacilityCollision(sample);assert(c.ray({x:2,y:3,z:-3},{x:0,y:0,z:1},6,.3)!<3);assert.equal(c.ray({x:2,y:4,z:-3},{x:0,y:0,z:1},6,.3),null);});

test('Coast Guard basin wall footing covers the actual rendered bank without shifting the original barrier',()=>{
 const fences=map.facilities!.fences.filter(f=>f.id==='1115181548'&&f.style==='stone');
 assert(fences.length>0,'mapped Coast Guard wall is required');
 const dryLand=JSON.parse(fs.readFileSync(new URL('../../public/belle/beach-land.json',import.meta.url),'utf8')) as Point[][][];
 const xs=fences.flatMap(f=>[f.a[0],f.b[0]]),zs=fences.flatMap(f=>[f.a[1],f.b[1]]);
 const minX=Math.min(...xs)-.5,maxX=Math.max(...xs)+.5,minZ=Math.min(...zs)-.5,maxZ=Math.max(...zs)+.5;
 const bank=buildRiverBank(map,terrain),positions=bank.getAttribute('position'),indices=bank.index!;
 type Vertex=[number,number,number];
 const triangles:[Vertex,Vertex,Vertex][]=[];
 const vertex=(i:number):Vertex=>[positions.getX(i),positions.getZ(i),positions.getY(i)];
 for(let i=0;i<indices.count;i+=3){
  const a=vertex(indices.getX(i)),b=vertex(indices.getX(i+1)),c=vertex(indices.getX(i+2));
  if(Math.max(a[0],b[0],c[0])<minX||Math.min(a[0],b[0],c[0])>maxX||Math.max(a[1],b[1],c[1])<minZ||Math.min(a[1],b[1],c[1])>maxZ)continue;
  triangles.push([a,b,c]);
 }
 bank.dispose();
 assert(triangles.length>0,'rendered bank triangles are required');
 const grade=(x:number,z:number)=>{
  if(dryLand.some(p=>inside(x,z,p[0])&&!p.slice(1).some(h=>inside(x,z,h))))return 2;
  let y=-Infinity;
  for(const [a,b,c]of triangles){
   const dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-a[0],ez=c[1]-a[1],det=dx*ez-dz*ex;
   if(Math.abs(det)<1e-10)continue;
   const u=((x-a[0])*ez-(z-a[1])*ex)/det,v=(dx*(z-a[1])-dz*(x-a[0]))/det;
   if(u>=-1e-5&&v>=-1e-5&&u+v<=1+1e-5)y=Math.max(y,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));
  }
  return y;
 };
 let lowerBankSamples=0;
 for(const f of fences){
  const footing=coastGuardWallFooting(f)!;
  assert.equal(footing.bottom,1.8);assert.equal(footing.top,2+f.height);
  const dx=f.b[0]-f.a[0],dz=f.b[1]-f.a[1],length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length,steps=Math.ceil(length/.25);
  for(let j=0;j<=steps;j++)for(const offset of [-.17,-.085,0,.085,.17]){
   const x=f.a[0]+dx*j/steps+nx*offset,z=f.a[1]+dz*j/steps+nz*offset,y=grade(x,z);
   assert(Number.isFinite(y),'missing shoreline support at '+x+','+z);
   assert(y>=footing.bottom+.05,'exposed foundation at '+x+','+z);
   assert(y>=1.90,'original collision bottom must remain below the exposed bank at '+x+','+z);
   if(y<1.99)lowerBankSamples++;
  }
  // Isolate each existing wall span; the map-wide route-clearance test above
  // continues to cover all adjacent path and gate openings.
  const isolated=new FacilityCollision({...map,facilities:{...map.facilities!,sites:[],gates:[],fences:[f]}});
  const x=(f.a[0]+f.b[0])/2,z=(f.a[1]+f.b[1])/2;
  assert(isolated.blocked(x,z));assert(!isolated.blocked(x+nx*.6,z+nz*.6,.2));
  assert.equal(isolated.solids[0].radius,.17);assert.equal(isolated.solids[0].height,f.height);
  const ray=(y:number)=>isolated.ray({x:x+nx*.6,y,z:z+nz*.6},{x:-nx,y:0,z:-nz},1,0);
  const footingHit=ray(1.90);assert(footingHit!==null&&footingHit<.6,'original collider must cover the exposed foundation above bank support');
  assert.equal(ray(1.89),null);const wallHit=ray(3);assert(wallHit!==null&&wallHit<.6);assert.equal(ray(footing.top+.01),null);
 }
 assert(lowerBankSamples>0,'regression must exercise the former air gap');
 assert.equal(coastGuardWallFooting({...fences[0],id:'unrelated'}),undefined);
 assert.equal(coastGuardWallFooting({...fences[0],style:'wire'}),undefined);
});
