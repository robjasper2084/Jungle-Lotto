import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WATERFOWL,NATIVE_DIVING_DUCKS,canalWaterfowl,waterfowlPose} from './waterfowlPlan.ts';
import {addWaterfowl,waterfowlWarmupBody} from './waterfowl.ts';
import {LineSegments,Scene} from 'three';
import {inside,segment,type ParkMap} from './terrain.ts';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('lagoon has exactly four swans and two distinct ducks',()=>{assert.equal(WATERFOWL.length,6);assert.equal(WATERFOWL.filter(b=>b.species==='swan').length,4);assert.deepEqual(WATERFOWL.filter(b=>b.species==='duck').map(b=>b.plumage),['drake','hen']);});
test('entire swimming cycles remain clear of shores, islands and bridges',()=>{
 const lagoon=map.waterSources!.find(w=>w.id==='32613819')!;
 for(const b of WATERFOWL)for(let i=0;i<=360;i++){
  const p=waterfowlPose(b,b.period*i/360);assert.ok(Object.values(p).every(Number.isFinite));assert.ok(inside(p.x,p.z,lagoon.points));
  const water=map.water.find(w=>inside(p.x,p.z,w.points)&&!w.holes.some(h=>inside(p.x,p.z,h)));assert.ok(water);
  for(const ring of [water.points,...water.holes])for(let j=1;j<ring.length;j++)assert.ok(segment(p.x,p.z,ring[j-1],ring[j]).d>2);
  for(const r of map.roads.filter(r=>r.bridge))for(let j=1;j<r.points.length;j++)assert.ok(segment(p.x,p.z,r.points[j-1],r.points[j]).d>r.width/2+1);
  assert.ok(Math.abs(p.y-1.05)<.02);
 }
});
test('each main canal has swans and ducks whose complete routes avoid land crossings',()=>{
 const residents=canalWaterfowl(map);
 for(const name of ['Loop Canal','Nashua Canal','Sylvan Canal']){
  const birds=residents.filter(r=>r.habitat===name);assert.ok(birds.some(b=>b.species==='swan'),name+' swans');assert.ok(birds.some(b=>b.species==='duck'),name+' ducks');
  const canal=map.waterwayRoutes!.find(c=>c.name===name)!;
  for(const bird of birds)for(let i=0;i<360;i++){
   const p=waterfowlPose(bird,bird.period*i/360);assert.ok(Object.values(p).every(Number.isFinite));
   assert.ok(canal.points.slice(1).some((v,j)=>segment(p.x,p.z,canal.points[j],v).d<canal.width/2-1));
   assert.ok(!map.roads.some(r=>r.points.slice(1).some((v,j)=>segment(p.x,p.z,r.points[j],v).d<r.width/2+1.9)));
  }
 }
 assert.ok(residents.length<=24);
});
test('a diving flock leaves the scene and returns with its original meshes and shared shader warmup',t=>{
 const documentBefore=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(documentBefore)Object.defineProperty(globalThis,'document',documentBefore);else Reflect.deleteProperty(globalThis,'document');});
 const scene=new Scene(),flock=addWaterfowl(scene);
 const group=scene.getObjectByName('Lagoon and canal swans and ducks')!;
 const warm=group.children.find(bird=>bird.userData.warmIslandShaders)!;
 const route=NATIVE_DIVING_DUCKS[0];
 flock.update(0,route.x,route.z);
 const diving=group.children.find(bird=>bird.visible&&bird.children[0].name.startsWith('canvasback'))!;
 assert(diving);
 const mesh=diving.children[0];
 assert.equal(flock.warmupBody,warm.children[0]);
 assert.equal(waterfowlWarmupBody(scene),warm.children[0]);
 assert.throws(()=>waterfowlWarmupBody(new Scene()),/no prepared waterfowl/);
 assert('material' in mesh);
 assert.equal(mesh.material,flock.warmupBody.material);
 flock.update(1,10000,10000);
 assert.equal(group.children.length,1);
 assert.equal(group.children[0],warm);
 assert.equal(flock.warmupBody.parent,warm);
 assert.equal(warm.visible,false);
 assert.equal(diving.parent,null);
 flock.update(30,route.x,route.z);
 assert.equal(diving.parent,group);
 assert.equal(diving.children[0],mesh);
 assert.equal(group.children.filter(bird=>bird.visible).length,flock.stats.visible);
});

test('waterfowl keep individual wake draws but share the two immutable point streams within one scene',t=>{
 const before=Object.getOwnPropertyDescriptor(globalThis,'document');
 const paint=new Proxy({},{get:()=>()=>{}});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>paint})}});
 t.after(()=>{if(before)Object.defineProperty(globalThis,'document',before);else Reflect.deleteProperty(globalThis,'document');});
 const collect=()=>{
  const scene=new Scene(),flock=addWaterfowl(scene);
  const group=scene.getObjectByName('Lagoon and canal swans and ducks')!;
  const wakes=group.children.map(holder=>{
   const wake=holder.children[1];
   assert(wake instanceof LineSegments);
   assert.equal(wake.parent,holder);
   const isSwan=holder.children[0].name.startsWith('swan ');
   const pos=wake.geometry.getAttribute('position');
   assert.equal(pos.count,32);
   assert.equal(pos.getX(0),Math.fround(isSwan?-.15:-.075));
   assert.equal(pos.getZ(31),Math.fround(isSwan?-2.22:-1.11));
   return wake;
  });
  assert.equal(new Set(wakes).size,flock.stats.ducks+flock.stats.swans);
  const geometries=new Set(wakes.map(wake=>wake.geometry));
  assert.equal(geometries.size,2);
  return geometries;
 };
 const first=collect();
 for(const geometry of collect())assert(!first.has(geometry));
});
