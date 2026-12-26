import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3,Ray} from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {localPoint} from './landmarkGeometry.ts';
import {addHartPlaza} from './hartPlaza.ts';
import {hart,hartPlazaHeight} from './hartPlazaGround.ts';

const here=localPoint(hart.east,hart.south,hart.bearing);
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));

test('the plaza walking surface meets the rendered ramp and both stair flights',()=>{
 const terrain=new ParkTerrain(map,true),triangles:Vector3[][]=[];
 // Record the actual upward-facing paving and tread faces for ray tests.
 addHartPlaza((id,a,b,c,d)=>{
  if(id!==20&&id!==21)return;
  if(b.clone().sub(a).cross(c.clone().sub(a)).y<=0)return;
  triangles.push([a,b,c]);
  if(d)triangles.push([a,c,d]);
 });
 const ray=new Ray(new Vector3(),new Vector3(0,-1,0)),hit=new Vector3();
 function verify(x:number,z:number,y:number){
  const p=here(x,50,z);
  ray.origin.copy(p);
  let surface=-Infinity;
  for(const [a,b,c] of triangles)if(ray.intersectTriangle(a,b,c,true,hit))surface=Math.max(surface,hit.y);
  assert.ok(Math.abs(surface-y)<1e-6,'paving mismatch at '+[x,z]);
  assert.ok(Math.abs(terrain.height(p.x,p.z)-y)<1e-6);
  assert.ok(terrain.land(p.x,p.z)&&!terrain.obstructed(p.x,p.z,.2));
 }
 const {north,southStairs,ramp,ground,deck}=hart;
 for(let i=1;i<100;i++){
  const f=i/100;
  verify((ramp.left+ramp.right)/2,ramp.low+f*(ramp.high-ramp.low),ground+f*(deck-ground));
 }
 for(const steps of [north,southStairs])for(let i=0;i<steps.steps;i++){
  const f=(i+.5)/steps.steps;
  verify((steps.left+steps.right)/2,steps.low+f*(steps.high-steps.low),ground+(i+1)/steps.steps*(deck-ground));
 }
});

test('the plaza floor follows the two stages and stays clear of the island, river and Jefferson',()=>{
 const terrain=new ParkTerrain(map,true),islandOnly=new ParkTerrain(map,false);
 for(const [x,z,y] of [[-43,24,6.3],[-94.5,48,2.53],[-94.5,66,3+2/3],[-4,112,2.9],[-4,147,13.38],[-4,140,9.62]]){
  const p=here(x,0,z);
  assert.ok(Math.abs(terrain.height(p.x,p.z)-y)<1e-6);
  assert.ok(Math.abs(terrain.raycast({x:p.x,y:25,z:p.z},{x:0,y:-1,z:0},40)!-(25-y))<1e-6);
  assert.notEqual(islandOnly.height(p.x,p.z),terrain.height(p.x,p.z));
 }
 for(const [x,z] of [[380,691],[-3512.366,2035.429],[-3500,2300],[-187.01,1491.38],[-3088,2067],[map.spawn.x,map.spawn.z]])
  assert.equal(hartPlazaHeight(x,z),undefined);
});

test('the raised plaza stays clear of the mapped Jefferson forecourt and curb edges',()=>{
 const source=JSON.parse(readFileSync(new URL('./jeffersonSidewalks.json',import.meta.url),'utf8'));
 const checkEdge=(points:[number,number][])=>{
  for(let i=1;i<points.length;i++){
   const [x,z]=points[i-1],[u,v]=points[i];
   const steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)/.1));
   for(let j=0;j<=steps;j++){
    const t=j/steps;
    assert.equal(hartPlazaHeight(x+(u-x)*t,z+(v-z)*t),undefined);
   }
  }
 };
 let panels=0,curbs=0;
 for(const patch of source.surfaces)if(patch.id.startsWith('jefferson-walk-27-')){
  checkEdge(patch.outer);for(const hole of patch.holes??[])checkEdge(hole);panels++;
 }
 for(const curb of source.curbs)if(/^jefferson-curb-(17|18|33|855|856)$/.test(curb.id)){
  checkEdge(curb.points);curbs++;
 }
 assert.deepEqual([panels,curbs],[3,5]);
});

test('each handrail upright meets both the walking surface and the sloping steel rail',()=>{
 const rails:Vector3[][]=[],posts:Vector3[][]=[];
 addHartPlaza((id,a,b,c,d)=>{
  if(id===24&&d&&b.clone().sub(a).cross(c.clone().sub(a)).y>0){
   rails.push([a,b,c],[a,c,d]);
  }
  // One quadrilateral per upright on the side facing increasing local z.
  if(id===22&&d&&Math.abs(a.distanceTo(b)-.09)<1e-6&&c.y>b.y&&b.x>a.x&&b.z<a.z)
   posts.push([a,b,c,d]);
 });
 const ray=new Ray(new Vector3(),new Vector3(0,-1,0)),hit=new Vector3();
 for(const [a,b,c] of posts){
  const centre=a.clone().lerp(b,.5).addScaledVector(here(0,0,1).sub(here(0,0,0)),-.045);
  const y=hartPlazaHeight(centre.x,centre.z);
  assert.ok(y!==undefined&&Math.abs(a.y+.01-y)<1e-6,'upright misses paving');
  ray.origin.copy(centre);ray.origin.y=hart.deck+2;
  let top=-Infinity;
  for(const [i,j,k] of rails)if(ray.intersectTriangle(i,j,k,true,hit))top=Math.max(top,hit.y);
  assert.ok(Math.abs(top-c.y-.04)<1e-6,'upright misses rail');
 }
 assert.equal(posts.length,2*(12+9+25));
});
