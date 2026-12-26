import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addJeffersonBuildings,buildFrontBuffers,JEFFERSON_BUILDINGS,planJeffersonBuildings} from './jeffersonBuildings.ts';
import {ParkTerrain} from './terrain.ts';

test('staged fronts retain every Jefferson vertex, live material and distance switch, including stale-plan fallback',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
 const photos=new Map(JEFFERSON_BUILDINGS.map(p=>[p.id,new T.MeshStandardMaterial({name:'photo '+p.id})]));
 const a=new T.Scene(),b=new T.Scene(),ta=new ParkTerrain(map,true),tb=new ParkTerrain(map,true);
 const plans=planJeffersonBuildings(map,(x,z)=>ta.height(x,z));
 const fronts=structuredClone(buildFrontBuffers(structuredClone(plans)));
 assert.equal(fronts.length,6);
 // A change during assembly must rerun the original generator for that site.
 fronts[0]={plan:'stale',parts:[]};
 const expected=addJeffersonBuildings(a,ta,photos);
 const staged=addJeffersonBuildings(b,tb,photos,fronts);
 assert.deepEqual(expected.stats,staged.stats);assert.deepEqual(ta.boxes,tb.boxes);
 function inspect(scene:T.Scene){
  const result:unknown[]=[];
  scene.traverse(mesh=>{
   if(!(mesh instanceof T.Mesh))return;
   if(mesh.material.name.startsWith('photo '))assert.ok([...photos.values()].includes(mesh.material));
   const g=mesh.geometry;
   result.push([mesh.name,mesh.parent?.visible,mesh.castShadow,mesh.receiveShadow,mesh.material.name,g.boundingSphere,g.boundingBox,
    Object.fromEntries(Object.entries(g.attributes).map(([name,a])=>[name,(a as T.BufferAttribute).array]))]);
  });
  return result;
 }
 for(const x of [0,-1000]){
  expected.update(x,0);staged.update(x,0);assert.deepEqual(inspect(b),inspect(a));
 }
});
