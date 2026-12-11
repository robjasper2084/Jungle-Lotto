import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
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

const fishMeshes=(scene:T.Scene)=>scene.children.filter((o):o is T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>=>o instanceof T.InstancedMesh);

test('LOD pools share one material per species and release each owned resource once',()=>{
 const {scene,terrain,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf),meshes=fishMeshes(scene);
 const materials=new Set(meshes.map(m=>m.material));assert.equal(meshes.length,12);assert.equal(materials.size,4);
 for(const species of Object.values(NATIVE_FISH)){
  const lods=meshes.filter(m=>m.name.startsWith(species.name+' · LOD '));assert.equal(lods.length,3);assert.equal(new Set(lods.map(m=>m.material)).size,1);
 }
 const disposed=new Map<object,number>();
 const record=(resource:object)=>disposed.set(resource,(disposed.get(resource)??0)+1);
 for(const material of materials)material.addEventListener('dispose',()=>record(material));
 for(const mesh of meshes){mesh.addEventListener('dispose',()=>record(mesh));mesh.geometry.addEventListener('dispose',()=>record(mesh.geometry));}
 fish.dispose();assert.equal(scene.children.length,0);assert.equal(disposed.size,28);assert([...disposed.values()].every(n=>n===1));
 const replacement=addNativeFish(scene,map,terrain,shelf);assert(fishMeshes(scene).every(m=>!materials.has(m.material)));replacement.dispose();
});

test('moving fish retain phase buffers until their stored occupants change',()=>{
 const {scene,terrain,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf),camera=new T.PerspectiveCamera(65,16/9,.1,500);
 camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);fish.update(0,1920,180,camera);
 const meshes=fishMeshes(scene),initial=meshes.map(m=>({phase:(m.geometry.attributes.fishPhase as T.InstancedBufferAttribute).version,matrix:m.instanceMatrix.version}));
 assert(meshes.some(m=>m.visible));
 for(let i=1;i<=12;i++)fish.update(i/10,1920,180,camera);
 for(const [i,m] of meshes.entries()){
  assert.equal((m.geometry.attributes.fishPhase as T.InstancedBufferAttribute).version,initial[i].phase,m.name+' keeps its phase buffer');
  if(m.visible)assert(m.instanceMatrix.version>initial[i].matrix,m.name+' continues swimming');
 }
 let changed=0,unchanged=0,time=1.2;
 for(const school of fish.schools)for(const distance of [12,45,90]){
  const before=meshes.map(m=>({version:(m.geometry.attributes.fishPhase as T.InstancedBufferAttribute).version,bytes:Buffer.from(m.geometry.attributes.fishPhase.array.buffer).toString('hex')}));
  camera.position.set(school.x,school.waterY+2,school.z+distance);camera.lookAt(school.x,school.waterY-school.depth*.5,school.z);time+=.1;fish.update(time,school.x,school.z,camera);
  for(const [i,m] of meshes.entries()){
   const phase=m.geometry.attributes.fishPhase as T.InstancedBufferAttribute,different=Buffer.from(phase.array.buffer).toString('hex')!==before[i].bytes;
   assert.equal(phase.version,before[i].version+(different?1:0),m.name+' publishes every changed phase buffer');
   if(different)changed++;else if(m.visible)unchanged++;
  }
 }
 assert(changed>12,'camera and LOD changes replace occupants in each pool');assert(unchanged>0,'unchanged occupied pools need no new phase upload');fish.dispose();
});

test('the installed Three.js uploader initializes and recreates unchanged phase buffers',()=>{
 const {scene,terrain,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf),camera=new T.PerspectiveCamera(65,16/9,.1,500);
 camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);fish.update(0,1920,180,camera);
 const phases=fishMeshes(scene).map(m=>m.geometry.attributes.fishPhase as T.InstancedBufferAttribute),uploaded=new Map<object,Float32Array>();
 let bound:object,initialUploads=0,updates=0;
 const gl={FLOAT:5126,ARRAY_BUFFER:34962,createBuffer:()=>({}),bindBuffer:(_target:number,buffer:object)=>{bound=buffer;},bufferData:(_target:number,data:Float32Array)=>{initialUploads++;uploaded.set(bound,data.slice());},bufferSubData:(_target:number,offset:number,data:Float32Array)=>{updates++;uploaded.get(bound)!.set(data,offset/4);}} as unknown as WebGL2RenderingContext;
 let attributes=new WebGLAttributes(gl);
 const submit=()=>{for(const phase of phases){attributes.update(phase,gl.ARRAY_BUFFER);assert.deepEqual(uploaded.get(attributes.get(phase)!.buffer),phase.array);}};
 submit();assert.equal(initialUploads,12);assert(phases.some(p=>p.version===0),'zero-version data is initialized too');
 fish.update(.1,1920,180,camera);submit();assert.equal(updates,0,'stable occupants issue no bufferSubData');
 const school=fish.schools.find(s=>s.species==='sturgeon')!;camera.position.set(school.x,school.waterY+2,school.z+45);camera.lookAt(school.x,school.waterY-school.depth*.5,school.z);fish.update(.2,school.x,school.z,camera);submit();assert(updates>0,'changed occupants reach the uploader');
 // A newly initialized renderer cache models attribute allocation after context
 // restoration; this verifies data delivery, not native device recovery.
 const priorUpdates=updates;attributes=new WebGLAttributes(gl);submit();assert.equal(initialUploads,24);assert.equal(updates,priorUpdates);fish.dispose();
});

// Baseline snapshots come from unmodified ca26f829f311adc5f39cd6024e7a35938ca627e9,
// nativeFish.ts blob 9e0dcc348d0cdd00c0fea28d29c5c029a16f945e. They contain
// actual buffer bytes and visual state, not a second copy of the new algorithm.
function nativeFishVisualDigest(scene:T.Scene,stats:unknown,geometry=false){
 const hash=createHash('sha256'),json=(value:unknown)=>hash.update(JSON.stringify(value)+'\n');json(stats);
 const attribute=(a:T.BufferAttribute)=>{json([a.array.constructor.name,a.itemSize,a.normalized,a.usage,'meshPerAttribute' in a?a.meshPerAttribute:null]);hash.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));};
 for(const mesh of fishMeshes(scene)){
  const {uuid,...material}=mesh.material.toJSON();
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:''} as unknown as Parameters<T.Material['onBeforeCompile']>[0];
  mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  json({name:mesh.name,count:mesh.count,visible:mesh.visible,frustumCulled:mesh.frustumCulled,castShadow:mesh.castShadow,receiveShadow:mesh.receiveShadow,renderOrder:mesh.renderOrder,layers:mesh.layers.mask,bounds:mesh.boundingSphere,material,shader,cacheKey:mesh.material.customProgramCacheKey()});
  attribute(mesh.instanceMatrix);attribute(mesh.geometry.attributes.fishPhase as T.BufferAttribute);
  if(geometry){
   json(mesh.geometry.groups);json(mesh.geometry.drawRange);json(mesh.geometry.boundingSphere);
   for(const key of Object.keys(mesh.geometry.attributes).sort()){json(key);attribute(mesh.geometry.attributes[key] as T.BufferAttribute);}
   if(mesh.geometry.index)attribute(mesh.geometry.index);
  }
 }
 return hash.digest('hex');
}

function nativeFishBaselineSequence(){
 const {scene,terrain,surface,shelf}=setup(),fish=addNativeFish(scene,map,terrain,shelf),camera=new T.PerspectiveCamera(65,16/9,.1,500),result:Record<string,string>={};
 result.constructed=nativeFishVisualDigest(scene,fish.stats,true);
 const sample=(name:string,time:number,running=true,reduced=false)=>{surface.prepare(time,camera.position.x,camera.position.z,0);fish.update(time,camera.position.x,camera.position.z,camera,running,reduced);result[name]=nativeFishVisualDigest(scene,fish.stats);};
 camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);
 sample('beach-first',0);sample('beach-moving',.1);sample('reduced-enter',.2,true,true);sample('reduced-moving',.3,true,true);sample('pause',.4,false);sample('long-pause',60,false);sample('resume',60.01);
 let time=60.01;
 for(const species of Object.keys(NATIVE_FISH)){
  const school=fish.schools.find(s=>s.species===species)!;assert(school);
  for(const distance of [12,45,90]){camera.position.set(school.x,school.waterY+2,school.z+distance);camera.lookAt(school.x,school.waterY-school.depth*.5,school.z);sample(species+'-'+distance,time+=.1);}
 }
 for(const quality of ['smooth','automatic','ultra','high']){fish.setQuality(quality);sample(quality,time+=.1);}
 camera.lookAt(camera.position.x,camera.position.y+1000,camera.position.z);sample('culled',time+=.1);
 camera.position.set(1920,8,180);camera.lookAt(1900,-.6,183);sample('revisit',time+=.1);fish.dispose();
 return result;
}

test('fish buffers, material appearance, shader clocks and visibility match the pinned baseline',()=>{
 const expected:Record<string,string>={
  constructed:'bf7a2d0924964772ba00d910a3d04eb7f495ee4a6dbc951117d169cb5743ddbe',
  'beach-first':'745db0f793f2e8e71c227b3f2a8d6d58cb12fbbc6e6de9df2abafa1b891c047d',
  'beach-moving':'d0bfe7d7680d92e4ccac3ceb9f24ef4aa8eb04196df3b4a18836258904c3cbd5',
  'reduced-enter':'1cddf0372137a31498ff3068d75862b0d73b7e1152f4bdae575b3540b280c5c9',
  'reduced-moving':'9472d79a89e10f56ddfeac976a8c445c0da7e21daf8712835b866b4b880dccc5',
  pause:'ace8e5d1a8d5942711c9dab0ee793ca35090e0ffb6f4ce142001478fd7b5affa',
  'long-pause':'ace8e5d1a8d5942711c9dab0ee793ca35090e0ffb6f4ce142001478fd7b5affa',
  resume:'2c1a1033d90c8f5501552962593f2aba6b71aec295b20696230c9f98fad96a1d',
  'shiner-12':'b1d944fab08fe16e868793a0850897a1d22fbe8b47408e0848a701c745c57a9b',
  'shiner-45':'7a4ed24ea140cd1236b894e15dd4a3ec6d3c3dc0c6e98f87cad95982c026976f',
  'shiner-90':'f46b71e2a8a50b471d010262a977ddc7364bc964314149fc1163748b84fde27b',
  'perch-12':'fd7225af22c90d922973fdbfda7d957e635add3a77671dc4788d0fb7c96724b9',
  'perch-45':'4fe86015f59c37a62823af995c3a8a55ec9ac8ca332f90d806e1aca08dc46aec',
  'perch-90':'44b7b127d644b986f2d181c284df0d7660fba8d52db734b76f00aef24d013921',
  'walleye-12':'4da29847054ee6c817429ce3a0eca6c1b8a6ce84820bb12c6ff61fb672f22402',
  'walleye-45':'1ab0fee3e597e715e2dbeee465f4723e99278eb11f2ef8bf2085d69f952f716d',
  'walleye-90':'297cd3e004dc6fc784d68e92a4dc92c4c44c084a8ebe41671469edbdd657769c',
  'sturgeon-12':'74f4b52ec06d85f8d7c2856fb5b489e37ca7803e3b6abcd6c220f35632e3bbb8',
  'sturgeon-45':'34376d50a6e1c51669d403fdd190dba9863cb51bc631a99b2b75336723409e14',
  'sturgeon-90':'f35c11e3187f6860453a66098b876087486e162ca2829cf541e4e730fd2cdf5f',
  smooth:'ef199f1ae6b948c1f755517f8fa00e1290a51c22d403105f77259bde574dc848',
  automatic:'2da0fb1e3d609a983b6552530cdd9bbfc0ce7590e893b1497c6ccc227ba4a8b3',
  ultra:'351b747d8fa847c9bad01ec9a35dc83926213c8105c04aacca79d5b8c3915071',
  high:'8afe74217e6f4eb2abeace2cbafd7dc0b3a9470a6f5d7d50a7b5fa45d618ef6f',
  culled:'66aa28a4415d74c14908d9dfaeaf86c92c45798292a44f9906f781b17e22a4a8',
  revisit:'e2203b9c30c7bf3075656becccf832b3e8bd55ebd237d2cb00af5dcaefec9abc'
 };
 assert.deepEqual(nativeFishBaselineSequence(),expected);
});
