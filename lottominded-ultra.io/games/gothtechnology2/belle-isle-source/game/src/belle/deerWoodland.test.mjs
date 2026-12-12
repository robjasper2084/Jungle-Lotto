import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from './deerHerd.mjs';
import {forestClearings} from './forestDeer.ts';
import {inside,ParkTerrain} from './terrain.ts';
import {planBoulders} from './geology.ts';

const data=file=>JSON.parse(readFileSync(new URL('../../public/belle/'+file,import.meta.url),'utf8'));
const map=data('map.json'),terrain=new ParkTerrain(map,true);
const ecology=JSON.parse(readFileSync(new URL('./jeffersonEcologyPlacements.json',import.meta.url),'utf8'));
const trees=[...data('nature/placements.json').trees,...ecology.plants],rocks=planBoulders(map,terrain);
test('all four woodland pairs live on dry forest floor in clear reach of the Guide',()=>{
 assert.equal(forestClearings.length,4);
 assert.equal(new Set(forestClearings.map(c=>c.area)).size,4);
 for(const {x,z,area} of forestClearings){
  const wood=map.areas.find(a=>a.id===area);
  assert.ok(['wood','forest'].includes(wood.kind));
  for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++){
   assert.ok(inside(x+i,z+j,wood.points));
   assert.ok(!wood.holes?.some(h=>inside(x+i,z+j,h)));
   assert.ok(terrain.land(x+i,z+j)&&!terrain.obstructed(x+i,z+j,1.2));
  }
  const distances=trees.map(t=>Math.hypot(x-t.x,z-t.z));
  assert.ok(Math.min(...distances)>10.5&&distances.filter(d=>d<36).length>=8);
  assert.ok(rocks.every(r=>Math.hypot(x-r.x,z-r.z)>10+r.radius));
 }
});
test('forest deer graze, walk, flee from the player and dog, and leave the six meadow deer alone',()=>{
 const scene=new T.Scene(),world={scene,T,mergeGeometries,terrain};
 const meadow=makeHerd(world);
 meadow.pose(0);
 const {meadowGate,preserveBounds,herdTargets}=scene.userData;
 assert.equal(herdTargets.length,6);
 const ids=new Set(herdTargets.map(a=>a.id));
 for(const clearing of forestClearings){
  const pair=makeHerd({...world,clearing});
  const animals=pair.group.children.filter(o=>o.isSkinnedMesh);
  assert.deepEqual(animals.map(a=>a.skeleton.bones[0].name),{
   woods:['Buck','Doe'],nashua:['Doe','Spotted fawn'],
   shadownook:['Doe','Buck'],woodside:['Spotted fawn','Doe']
  }[clearing.id]);
  assert.equal(pair.group.children.length,6,'only two rigs, two shadows and two distant silhouettes');
  for(const a of pair.targets)ids.add(a.id);
  const seen=new Set(),visitor={x:clearing.x,z:clearing.z-7};
  const step=i=>{
   pair.pose(i/30,7,visitor);
   for(const a of animals){
    seen.add(a.userData.state);
    assert.ok(Math.abs(a.position.x)<=6&&Math.abs(a.position.z)<=6);
    assert.ok(Number.isFinite(a.position.y));
   }
  };
  for(let i=0;i<330;i++)step(i);
  assert.deepEqual(seen,new Set(['graze','walk']));
  visitor.z=clearing.z;
  for(let i=330;i<382;i++)step(i);
  assert.ok(seen.has('alert')&&seen.has('flee'));
  assert.ok(pair.targets.every(a=>Math.hypot(a.x-visitor.x,a.z-visitor.z)>4));
  visitor.z-=12;
  for(let i=382;i<850;i++)step(i);
  assert.ok(animals.every(a=>['graze','walk'].includes(a.userData.state)));
  scene.userData.chasingDog={x:clearing.x,z:clearing.z-3};
  for(let i=850;i<870;i++)step(i);
  assert.ok(animals.every(a=>a.userData.state==='flee'));
  scene.userData.chasingDog=null;
  pair.pose(30,65);
  assert.equal(pair.group.children.filter(o=>o.visible).length,2);
  assert.equal(scene.userData.meadowGate,meadowGate);
  assert.equal(scene.userData.preserveBounds,preserveBounds);
  assert.equal(scene.userData.herdTargets,herdTargets);
 }
 assert.equal(ids.size,14);
});
