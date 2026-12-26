import test from 'node:test';
import {Mesh,PerspectiveCamera,Scene,Texture,Vector3} from 'three';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCanalEcologyClearance,makeCanalEcologyPlan,canalFoliageY,canalPhotoEye,CANAL_FOLIAGE_BOTTOM} from './canalEcologyPlan.ts';
import {CANAL_FLORA_SPECIES,createCanalFloraModel} from './canalFloraModels.ts';
import {ParkTerrain,inside,segment,type ParkMap,type Point} from './terrain.ts';
import {addShoreStrata,shoreStrataBuffers} from './shoreStrata.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const envelopes=Object.fromEntries(CANAL_FLORA_SPECIES.map(s=>{
 let radius=0;for(const detail of ['near','far'] as const){const model=createCanalFloraModel(s,detail);radius=Math.max(radius,model.bounds.radiusMeters);model.geometry.dispose();model.material.dispose();}
 return [s,Math.ceil((radius+.02)*1000)/1000];
})) as Record<typeof CANAL_FLORA_SPECIES[number],number>;
const plan=makeCanalEcologyPlan(map,envelopes),terrain=new ParkTerrain(map,true);
const ring=(x:number,z:number,r:number):Point[]=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r]];

test('canal planting is deterministic, bounded and preserves full source geometry footprints',()=>{
 assert.deepEqual(makeCanalEcologyPlan(map,envelopes),plan);assert.equal(plan.zones.length,3);assert.equal(plan.views.length,3);assert(plan.plants.length>=plan.zones.length*4&&plan.plants.length<=720);assert(plan.margins.length<=36);
 assert.equal(plan.productionAccepted,false);assert.match(plan.evidence,/not measured/);
 for(const p of plan.plants){
  const radius=envelopes[p.species]*p.scale,w=map.water.find(w=>w.id===p.waterId)!;assert(w);assert(inside(p.x,p.z,w.points));assert(!w.holes.some(h=>inside(p.x,p.z,h)));
  // Exact distance to every segment closes gaps that sampled perimeter checks
  // would miss around narrow islets, polygon concavities and small holes.
  for(const points of [w.points,...w.holes,map.island,map.mainland,...(map.outerIslets??[]).map(i=>i.points)])for(let i=0;i<points.length;i++)assert(segment(p.x,p.z,points[i],points[(i+1)%points.length]).d>=radius+.1199);
  for(const r of map.roads)for(let i=1;i<r.points.length;i++)assert(segment(p.x,p.z,r.points[i-1],r.points[i]).d>=radius+r.width*.5+.9999);
  for(const r of map.waterwayRoutes??[])for(let i=1;i<r.points.length;i++)assert(segment(p.x,p.z,r.points[i-1],r.points[i]).d>=Math.max(1.8,Math.min(3,r.width*.24))+radius+.3499);
  for(let i=0;i<16;i++){const a=i*Math.PI/8;assert(!terrain.land(p.x+Math.cos(a)*radius,p.z+Math.sin(a)*radius,.2));}
 }
 for(const zone of plan.zones)for(const species of CANAL_FLORA_SPECIES)assert(plan.plants.some(p=>p.zoneId===zone.id&&p.species===species));
});

test('normal Guide views are dry and clear, and new pads never overlap either existing lake habitat',()=>{
 const clearance=createCanalEcologyClearance(map,terrain);
 for(const v of plan.views){assert(clearance.view(v.x,v.z));assert(Number.isFinite(v.heading)&&Number.isFinite(v.pitch));assert.equal(v.kind,'landscape');assert(!terrain.obstructed(v.x,v.z,1.5));}
 for(const name of ['okonoka','heron']){
  const lake=JSON.parse(readFileSync(new URL('../../public/belle/nature/'+name+'.json',import.meta.url),'utf8')) as {pads:{x:number;z:number;size:number}[]};assert(lake.pads.length>0);
  for(const p of plan.plants)for(const old of lake.pads)assert(Math.hypot(p.x-old.x,p.z-old.z)>envelopes[p.species]*p.scale+old.size,'Existing '+name+' pad footprint overlaps the new canal planting');
 }
});

test('whole-disk clearance rejects small unsampled holes, nested islets, channels, paths and markers',()=>{
 const base={water:[{id:'water',name:'water',points:ring(0,0,20),holes:[]}],mainland:ring(100,100,1),island:ring(0,0,30),outerIslets:[],roads:[],waterwayRoutes:[],pois:[],landmarks:[]} as unknown as ParkMap;
 const stub={land:()=>false,height:()=>2,obstructed:()=>false,bridge:()=>({active:false,t:0,side:100})};
 const accept=(m:ParkMap)=>createCanalEcologyClearance(m,stub).wet(0,0,1);
 assert.equal(accept(base),'water');
 assert.equal(accept({...base,water:[{...base.water[0],holes:[ring(.51,.63,.025)]}]}),undefined);
 assert.equal(accept({...base,outerIslets:[{id:'tiny',name:'tiny',points:ring(.51,.63,.025)}]}),undefined);
 assert.equal(accept({...base,outerIslets:[{id:'large',name:'large',points:ring(0,0,4)}]}),undefined);
 assert.equal(accept({...base,waterwayRoutes:[{id:'route',name:'route',width:8,widthEvidence:'authored',points:[[-5,0],[5,0]]}]}),undefined);
 assert.equal(accept({...base,roads:[{id:'path',name:'path',width:2,foot:true,bridge:false,surface:'ground',points:[[-5,1.5],[5,1.5]]}]}),undefined);
 assert.equal(accept({...base,pois:[{name:'Canal navigation marker',x:4,z:0,radius:.2}]}),undefined);
 assert.equal(createCanalEcologyClearance(base,{...stub,obstructed:()=>true}).wet(0,0,1),undefined);
});


test('canal clearance reuses only the matching scene bank and includes off-camera triangles',()=>{
 const scene=new Scene(),scree=new Texture();
 const {stats}=addShoreStrata(scene,map,scree);
 const mesh=scene.getObjectByName('Joined canal and lagoon banks');
 assert(mesh instanceof Mesh&&mesh.geometry.index&&!Array.isArray(mesh.material));
 mesh.geometry.setDrawRange(0,0);
 assert.equal(shoreStrataBuffers(new Scene(),map),undefined);
 assert.equal(shoreStrataBuffers(scene,{...map}),undefined);
 const buffers=shoreStrataBuffers(scene,map);
 assert(buffers);
 assert.equal(buffers.positions,mesh.geometry.attributes.position.array);
 assert.equal(buffers.indices,mesh.geometry.index.array);
 const bank=createCanalEcologyClearance(map,terrain,buffers).bank;
 assert.equal(bank.triangles,stats.triangles);
 assert.equal(bank.foliageOpen(414.652,968.666,.341*.905,canalFoliageY('fragrant-water-lily',.905)),false);
 for(const p of plan.plants)assert(bank.foliageOpen(p.x,p.z,envelopes[p.species]*p.scale,canalFoliageY(p.species,p.scale,p.y)));
 assert.equal(mesh.geometry.drawRange.count,0);
 mesh.removeFromParent();
 assert.equal(shoreStrataBuffers(scene,map),undefined);
 mesh.geometry.dispose();mesh.material.dispose();scree.dispose();
});

test('native foliage clears the rendered bank slope, with species-specific foliage floors rather than root stems',()=>{
 const clearance=createCanalEcologyClearance(map,terrain);
 for(const species of CANAL_FLORA_SPECIES)for(const detail of ['near','far'] as const){
  const model=createCanalFloraModel(species,detail),positions=model.geometry.getAttribute('position'),part=model.geometry.getAttribute('ecologyPart');
  let bottom=Infinity;for(let i=0;i<positions.count;i++)if(part.getX(i)>0)bottom=Math.min(bottom,positions.getY(i));
  assert(CANAL_FOLIAGE_BOTTOM[species]<=bottom,'Declared foliage floor must stay below every actual leaf and flower vertex');
  model.geometry.dispose();model.material.dispose();
 }
 for(const p of plan.plants){
  assert.equal(p.y,1.05,'The unchanged mapped lagoon water datum is the floating plant datum');
  assert(clearance.bank.foliageOpen(p.x,p.z,envelopes[p.species]*p.scale,canalFoliageY(p.species,p.scale,p.y)));
  assert.equal(clearance.wet(p.x,p.z,envelopes[p.species]*p.scale,canalFoliageY(p.species,p.scale,p.y)),p.waterId);
 }
 // Captured regression: this former lily location is inside mapped water but
 // its foliage was embedded in the actual joined bank, obscuring the pads.
 assert(map.water.some(w=>inside(414.652,968.666,w.points)));
 assert.equal(clearance.bank.foliageOpen(414.652,968.666,.341*.905,canalFoliageY('fragrant-water-lily',.905)),false);
});

test('all four species have a clear near-bank Photo35 sight line from the real shoulder camera',()=>{
 const clearance=createCanalEcologyClearance(map,terrain);
 for(const v of plan.views){
  const eye=canalPhotoEye(v,terrain),centre=canalPhotoEye(v,terrain,false),camera=new PerspectiveCamera(37.84928883210247,1.6,.1,200);
  camera.position.set(eye.x,eye.y,eye.z);camera.lookAt(eye.x+Math.sin(v.heading)*Math.cos(v.pitch),eye.y-Math.sin(v.pitch),eye.z+Math.cos(v.heading)*Math.cos(v.pitch));camera.updateMatrixWorld();
  assert(Math.abs(Math.hypot(eye.x-v.x,eye.z-v.z)-.68)<1e-9);
  const targets=plan.sightTargets.filter(t=>t.viewId===v.id);assert.equal(new Set(targets.map(t=>t.species)).size,4);
  for(const target of targets){
   const plant=plan.plants[target.plantIndex];assert.equal(target.species,plant.species);assert.equal(target.x,plant.x);assert.equal(target.z,plant.z);
   assert(Math.hypot(target.x-eye.x,target.z-eye.z)<11,'Native plants should be close enough to inspect at their original scale');
   assert(clearance.lineOfSight(eye,target),'Actual shoulder ray intersects bank or dry ground');assert(clearance.lineOfSight(centre,target));
   const ndc=new Vector3(target.x,target.y,target.z).project(camera);assert(Math.abs(ndc.x)<.9&&Math.abs(ndc.y)<.85&&ndc.z>-1&&ndc.z<1,'Photo35 clips the target');
  }
 }
 // The former camera was about 6.4 m inland: this ray enters dry ground or
 // the bank slope before reaching the former water-lily position.
 assert.equal(clearance.lineOfSight({x:416.26267938923,y:3.55,z:960.2133590206979},{x:414.652,y:1.08,z:968.666}),false);
});
