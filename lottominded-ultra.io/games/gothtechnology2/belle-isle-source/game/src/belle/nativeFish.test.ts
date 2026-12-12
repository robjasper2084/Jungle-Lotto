import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,inside,type ParkMap} from './terrain.ts';
import {createBeachShelf} from './shorelineDepth.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {planNativeFish,nativeFishPose,createNativeFishGeometry,addNativeFish,NATIVE_FISH} from './nativeFish.ts';
import {createDogSwimmingNavigation} from './dogSwimmingNavigation.ts';
import {DOG_WATER_LIMITS,dogEntryPoint} from './dogSwimming.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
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

test('ordinary turning at the shipped beach entry exposes multiple existing fish schools',()=>{
 const {scene,terrain,surface,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf);
 const entry=createDogSwimmingNavigation(terrain,surface).entries.slice().sort((a,b)=>Math.hypot(a.x-1949,a.z-184)-Math.hypot(b.x-1949,b.z-184))[0];
 assert(entry);
 const shore=dogEntryPoint(entry,-DOG_WATER_LIMITS.entryInset),heading=Math.atan2(entry.nx,entry.nz);
 const core=new RideCore(terrain,{spawn:{position:{x:shore.x,y:terrain.height(shore.x,shore.z),z:shore.z},headingY:heading}});
 core.advance(1/60,{dismount:true,instantDismount:true});
 const initial={x:core.current.x,z:core.current.z},camera=new T.PerspectiveCamera(60,16/9,.1,12000);
 const view=(time:number)=>{
  const p=core.current,forward=new T.Vector3(Math.sin(p.headingY),0,Math.cos(p.headingY)),target=new T.Vector3(p.x,p.y+1.15,p.z);
  camera.position.copy(target).addScaledVector(forward,-4.8);camera.position.y+=1.4+.24*3;
  camera.lookAt(target);camera.updateMatrixWorld();fish.update(time,p.x,p.z,camera);
 };
 view(0);assert(fish.stats.visible>0);
 const population=fish.stats.plannedFish,schools=fish.stats.plannedSchools;
 let time=0;
 while(Math.atan2(Math.sin(core.current.headingY-heading),Math.cos(core.current.headingY-heading))>-.9){
  core.advance(1/30,{steer:1});time+=1/30;assert(time<2);
 }
 // This is the existing D-key motor and ordinary third-person camera. Neither
 // the school planner nor culling is changed to satisfy the native capture.
 for(let i=0;i<8;i++){core.advance(1/30);time+=1/30;view(time);assert(fish.stats.schools>=2);}
 assert(fish.stats.visibleSpecies.includes('Emerald shiner'));assert(fish.stats.visibleSpecies.includes('Yellow perch'));
 assert.equal(fish.stats.plannedFish,population);assert.equal(fish.stats.plannedSchools,schools);
 assert(Math.hypot(core.current.x-initial.x,core.current.z-initial.z)<1e-9);
 fish.dispose();
});

test('open river dive shows nearby fish, keeps schools fixed to the river and drops them above water',()=>{
 const {scene,terrain,surface,shelf}=setup(),camera=new T.PerspectiveCamera(58,16/10,.04,2000);
 const fish=addNativeFish(scene,map,terrain,shelf,true),baseline=fish.schools.length;
 const view=(x:number,y:number,time:number)=>{
  camera.position.set(x,y,661);camera.lookAt(589,-2.1,654);camera.updateMatrixWorld();
  surface.prepare(time,x,661,time);fish.update(time,x,661,camera);
 };
 view(594,-2.3,0);assert(fish.stats.visible>0&&fish.stats.draws<=4);
 assert(fish.schools.length>baseline&&fish.schools.length<=baseline+25);
 const paths=new Map(fish.schools.slice(baseline).map(s=>[s.id,nativeFishPose(s,0,0)]));
 for(const p of paths.values())assert(p.y<-.75&&p.y>-4.5);
 for(const m of scene.children)if(m instanceof T.InstancedMesh&&m.visible){
  assert.match(m.name,/LOD 0$/);assert(m.count<=m.instanceMatrix.count);
 }
 view(593,-2.3,0);
 const shared=fish.schools.slice(baseline).filter(s=>paths.has(s.id));
 assert(shared.length>0);
 for(const s of shared)assert.deepEqual(nativeFishPose(s,0,0),paths.get(s.id));
 view(594,3,.1);assert.equal(fish.schools.length,baseline);assert.equal(fish.stats.visible,0);
 fish.dispose();
});
