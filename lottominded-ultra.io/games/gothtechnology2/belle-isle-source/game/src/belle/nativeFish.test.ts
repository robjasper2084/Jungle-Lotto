import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,inside,type ParkMap} from './terrain.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {planNativeFish,nativeFishPose,createNativeFishGeometry,addNativeFish,NATIVE_FISH} from './nativeFish.ts';
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
function setup(){const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain),shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));return{scene,terrain,surface,shelf};}
test('native fish population is bounded and includes dense forage schools and occasional large fish',()=>{
 const {terrain,shelf}=setup(),schools=planNativeFish(map,terrain,shelf),counts=Object.fromEntries(Object.keys(NATIVE_FISH).map(k=>[k,schools.filter(s=>s.species===k).reduce((n,s)=>n+s.count,0)]));
 assert.deepEqual(Object.keys(counts).sort(),['perch','shiner','sturgeon','walleye']);assert(counts.shiner>=150);assert(counts.perch>=50);assert(counts.sturgeon>0&&counts.sturgeon<=2);assert(counts.walleye>0&&counts.walleye<=4);assert(schools.length<=32);assert(Object.values(counts).reduce((a,b)=>a+b,0)<=500);
 for(const s of schools)for(let t=0;t<120;t+=.75)for(let i=0;i<s.count;i++){
  const p=nativeFishPose(s,i,t);assert(!terrain.land(p.x,p.z,s.waterY-.1));assert(Math.hypot(p.x-s.x,p.z-s.z)<s.radius);assert(p.y<s.waterY-.1&&p.y>s.waterY-s.depth);
  if(!s.waterY)assert(shelf.sample(p.x,p.z));else assert(map.water.some(w=>inside(p.x,p.z,w.points)&&!w.holes.some(h=>inside(p.x,p.z,h))));
 }
});
test('fish LOD removes real geometry while retaining distinct species silhouettes',()=>{
 for(const k of Object.keys(NATIVE_FISH) as (keyof typeof NATIVE_FISH)[]){const a=createNativeFishGeometry(k,0),b=createNativeFishGeometry(k,1),c=createNativeFishGeometry(k,2);assert(a.attributes.position.count>b.attributes.position.count*2);assert(b.attributes.position.count>c.attributes.position.count*2);assert(a.boundingSphere!.radius>0);for(const g of [a,b,c])g.dispose();}
});
test('frustum rejection removes fish draws, revisiting restores them, and pause cannot accumulate a jump',()=>{
 const {scene,terrain,surface,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf),camera=new T.PerspectiveCamera(65,16/9,.1,500);
 camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);camera.updateMatrixWorld();surface.prepare(0,1920,180,0);fish.update(0,1920,180,camera);assert(fish.stats.visible>0);assert(fish.stats.draws<=12);const count=fish.stats.visible;
 camera.lookAt(1990,20,180);camera.updateMatrixWorld();fish.update(.1,1920,180,camera);assert.equal(fish.stats.visible,0);assert.equal(fish.stats.draws,0);
 camera.lookAt(1900,-.6,183);camera.updateMatrixWorld();fish.update(.2,1920,180,camera);assert.equal(fish.stats.visible,count);
 fish.update(.3,1920,180,camera,false);const clock=fish.stats.clock;fish.update(60,1920,180,camera,false);fish.update(60.01,1920,180,camera,true);assert.equal(fish.stats.clock,clock);
 const meshes=scene.children.filter(o=>o instanceof T.InstancedMesh) as T.InstancedMesh[];assert(meshes.every(m=>m.frustumCulled));fish.dispose();assert.equal(scene.children.length,0);
});
