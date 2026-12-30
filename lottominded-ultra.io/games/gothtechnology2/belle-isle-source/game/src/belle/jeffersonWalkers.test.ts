import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {ParkTerrain,segment,type ParkMap} from './terrain.ts';
import {districts} from './detroitGround.ts';
import {streetFurniture} from './serengetiBlock.ts';
import {SERENGETI_DOOR as door} from './serengetiExterior.ts';
import {planJeffersonBuildings,registerJeffersonBuildingSolids} from './jeffersonBuildings.ts';
import {walkerRoutes} from './jeffersonWalkData.ts';
import {districtCollisions} from './jeffersonBlocks.ts';
import {installJeffersonWalkers} from './jeffersonWalkers.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(map,true);
districtCollisions(terrain);
registerJeffersonBuildingSolids(terrain,planJeffersonBuildings(map,(x,z)=>terrain.height(x,z)));
terrain.boxes.push(...streetFurniture(terrain.height(door.x,door.z)));

test('all 27 paths clear traffic, land boundaries, solids and the Serengeti threshold',()=>{
 assert.equal(walkerRoutes.length,27);
 const roads=[...map.roads.filter(r=>!r.foot),...districts.roads.filter(r=>r.id.startsWith('city-'))]
  .flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,half:r.width/2})));
 for(const [i,{a,b}] of walkerRoutes.entries()){
  const length=Math.hypot(a[0]-b[0],a[1]-b[1]),steps=Math.ceil(length*4);
  const near=roads.filter(e=>segment(a[0],a[1],e.a,e.b).d<=length+e.half+1);
  for(let j=0;j<=steps;j++){
   const x=T.MathUtils.lerp(a[0],b[0],j/steps),z=T.MathUtils.lerp(a[1],b[1],j/steps);
   assert.ok(terrain.land(x,z)&&!terrain.obstructed(x,z,.4),'solid or water on path '+i);
   assert.ok(Math.hypot(x-door.x,z-door.z)>3.5,'entry clearance '+i);
   assert.ok(near.every(e=>segment(x,z,e.a,e.b).d>e.half+.53),'road intrusion '+i);
  }
 }
});

async function rig(path:string){
 // Decode the actual authored mesh, skin and bones. No DOM needed for the albedo.
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 loader.register(()=>({name:'EXT_texture_webp',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const file=new URL(path,pathToFileURL(realpathSync(new URL('./terrain.ts',import.meta.url))));
 return (await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer,'')).scene;
}
const hoodie='../../public/exports/glb/DS_Hoodie_Woman_01/DS_Hoodie_Woman_01_LOD1.glb';
const suit='../../../../swoop-source/public/exports/rigged-heroes/DS_Man_01.glb';
function sole(actor:T.Object3D){
 const v=new T.Vector3();
 let low=Infinity;
 actor.traverse(mesh=>{
  if(mesh instanceof T.SkinnedMesh)for(let i=0;i<mesh.geometry.attributes.position.count;i++){
   mesh.getVertexPosition(i,v);low=Math.min(low,v.applyMatrix4(mesh.matrixWorld).y);
  }
 });
 return low;
}

test('both game rigs articulate, plant their feet, pause and detach outside the camera',async()=>{
 const scene=new T.Scene();
 let requests=0;
 const layer=installJeffersonWalkers(scene,terrain,async()=>{requests++;return Promise.all([rig(suit),rig(hoodie)]);});
 layer.update(1,false,5000,5000);
 assert.equal(requests,0);
 await Promise.all([layer.preload(),layer.preload()]);
 assert.equal(requests,1);
 layer.update(0,false,-490,250);
 assert.ok(layer.stats.active>1&&layer.stats.active<7);
 const pair=[1,2].map(i=>layer.root.getObjectByName('Jefferson walker '+i)!);
 const gait=()=>pair.flatMap(actor=>['LeftFoot','LeftArm'].map(b=>actor.getObjectByName(b)!.quaternion.clone()));
 const before=gait();
 for(let j=0;j<3;j++){
  layer.update(.11,false,-490,250);
  scene.updateMatrixWorld(true);
  for(const actor of pair)assert.ok(Math.abs(sole(actor)-2.22)<.014,'sole contact on sidewalk');
 }
 assert.ok(gait().every((q,i)=>q.angleTo(before[i])>.001));
 const still=gait();layer.update(0,false,-490,250);assert.deepEqual(gait(),still);
 layer.update(0,true,-490,250);
 const stopped=gait(),point=pair[0].position.clone();
 layer.update(20,true,-490,250);
 assert.deepEqual(gait(),stopped);assert.deepEqual(pair[0].position,point);
 const camera=new T.PerspectiveCamera(50,1,.1,1000);
 camera.position.set(-490,4,250);camera.lookAt(-490,100,250);camera.updateMatrixWorld(true);
 layer.update(0,false,-490,250,camera);
 assert.equal(layer.root.children.length,0);
 layer.update(0,false,-490,250);
 assert.equal(requests,1);
 layer.update(0,false,5000,5000);assert.equal(layer.stats.active,0);
 layer.dispose();assert.equal(scene.children.length,0);
});

test('the local rig animates every route when the optional suit is unavailable',async()=>{
 const scene=new T.Scene(),woman=await rig(hoodie);
 const layer=installJeffersonWalkers(scene,terrain,async()=>[undefined,woman]);
 await layer.preload();
 for(const [i,r] of walkerRoutes.entries()){
  layer.update(.2,false,r.a[0],r.a[1]);
  const actor=layer.root.getObjectByName('Jefferson walker '+i);
  assert.ok(actor);assert.ok(actor.position.toArray().every(Number.isFinite));
 }
 layer.dispose();
});

test('the covered launch primes both first-use bridge rigs and reuses the exact meshes',async()=>{
 const scene=new T.Scene(),[man,woman]=await Promise.all([rig(suit),rig(hoodie)]);
 let resolveSuit!:(s:T.Object3D)=>void,calls=0;
 const pair:[T.Object3D|undefined,T.Object3D]&{suitReady?:Promise<void>}=[undefined,woman];
 pair.suitReady=new Promise<T.Object3D>(done=>{resolveSuit=done;}).then(value=>{pair[0]=value;});
 const layer=installJeffersonWalkers(scene,terrain,async()=>{calls++;return pair;});
 await layer.preload();
 let ready=false;
 const launched=layer.preloadLaunch().then(()=>{ready=true;});
 await new Promise<void>(resolve=>setTimeout(resolve,0));
 assert.equal(ready,false);
 resolveSuit(man);await launched;
 assert.equal(calls,1);assert.equal(layer.root.children.length,0);
 const staged=layer.stageLaunch(0,2,0,0);
 const names=staged.meshes.map(m=>m.name);
 for(const name of ['DS_Man_01_Dressed_Surface','LeftArticulatedGlove','DS_Hoodie_Woman_01_Hoodie_Surface_0'])assert.ok(names.includes(name),name);
 assert.equal(layer.root.children.length,2);
 assert.ok(staged.meshes.every(m=>m.castShadow&&m.receiveShadow));
 assert.equal(layer.stats.active,0);
 const actors=layer.root.children.slice();
 const camera=new T.PerspectiveCamera(60,1194/740,.08,22000);
 camera.position.set(0,5.1,-4.8);camera.lookAt(0,3.4,0);camera.updateMatrixWorld(true);
 scene.updateMatrixWorld(true);
 const cone=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
 const skins=staged.meshes.filter((m):m is T.SkinnedMesh=>m instanceof T.SkinnedMesh);
 assert.ok(skins.length>0);
 const previousBounds=skins.map(m=>m.boundingSphere);
 assert.ok(staged.meshes.every(m=>cone.intersectsObject(m)));
 assert.ok(skins.every(m=>m.boundingSphere!==null));
 staged.restore();staged.restore();
 skins.forEach((mesh,i)=>assert.strictEqual(mesh.boundingSphere,previousBounds[i]));
 assert.equal(layer.root.children.length,0);
 // Use the measured iPad approach positions and a representative walking
 // phase. The trace does not expose the exact pedestrian animation clock.
 const view=new T.PerspectiveCamera(60,1194/740,.08,22000);
 view.position.set(76,9,137);view.lookAt(149,8,269);view.updateMatrixWorld(true);
 for(let i=0;i<209;i++)layer.update(.05,false,5000,5000);
 layer.update(.05,false,78.087236,141.044019,view);
 assert.ok(layer.root.getObjectByName('Jefferson walker 22')===actors[0]);
 layer.update(.05,false,78.544836,141.870553,view);
 layer.update(.05,false,79.002502,142.697205,view);
 assert.ok(layer.root.getObjectByName('Jefferson walker 16')===actors[1]);
 assert.equal(new Set(layer.root.children).size,layer.root.children.length);
 layer.dispose();assert.equal(scene.children.length,0);
});

test('a failed pedestrian transfer frees launch and the same layer retries by proximity',async t=>{
 const scene=new T.Scene(),woman=await rig(hoodie);
 let attempts=0;
 const layer=installJeffersonWalkers(scene,terrain,async()=>{
  if(++attempts===1)throw Error('offline');
  return [undefined,woman];
 });
 const warn=t.mock.method(console,'warn',()=>{});
 await layer.preloadLaunch();
 assert.equal(warn.mock.callCount(),1);assert.equal(layer.stats.errors,1);
 const staging=layer.stageLaunch(0,0,0,0);
 assert.equal(staging.meshes.length,0);staging.restore();
 const [x,z]=walkerRoutes[0].a;
 layer.update(1,false,x,z);assert.equal(attempts,1);
 layer.update(14.1,false,x,z);assert.equal(attempts,2);
 await layer.preload();
 layer.update(.1,false,x,z);assert.ok(layer.stats.active>0);
 layer.dispose();
});

test('covered and live Jefferson skin bounds match Three with one matrix product per bone',async()=>{
 const scene=new T.Scene(),models=await Promise.all([rig(suit),rig(hoodie)]);
 const layer=installJeffersonWalkers(scene,terrain,async()=>models);
 await layer.preloadLaunch();
 const staged=layer.stageLaunch(0,2,0,0);
 const skins=staged.meshes.filter((mesh):mesh is T.SkinnedMesh=>mesh instanceof T.SkinnedMesh);
 const native=T.SkinnedMesh.prototype.computeBoundingSphere;
 const camera=new T.PerspectiveCamera(60,1194/740,.08,22000);
 const frustum=new T.Frustum();
 function check(){
  scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  frustum.setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
  for(const mesh of skins){
   assert.equal(mesh.boundingSphere,null);
   native.call(mesh);
   const expected:T.Sphere=mesh.boundingSphere;
   const visible=frustum.intersectsObject(mesh);
   // r185 uses null to request a first-pose bound, including after staging.
   (mesh as {boundingSphere:T.Sphere|null}).boundingSphere=null;
   const multiply=T.Matrix4.prototype.multiplyMatrices;
   let products=0;
   try{
    T.Matrix4.prototype.multiplyMatrices=function(a,b){products++;return multiply.call(this,a,b);};
    assert.equal(frustum.intersectsObject(mesh),visible);
   }finally{T.Matrix4.prototype.multiplyMatrices=multiply;}
   assert.ok(expected.equals(mesh.boundingSphere),mesh.name);
   assert.equal(products,mesh.skeleton.bones.length,mesh.name);
  }
 }
 try{
  assert.equal(skins.length,4);
  for(const model of models)model.traverse(o=>{
   if(o instanceof T.SkinnedMesh)assert.equal(o.computeBoundingSphere,native);
  });
  camera.position.set(0,5.1,-4.8);camera.lookAt(0,3.4,0);
  try{check();}finally{staged.restore();}
  camera.position.set(76,9,137);camera.lookAt(149,8,269);
  layer.update(10.6,false,79.002502,142.697205,camera);
  assert.ok(skins.every(mesh=>layer.root.getObjectById(mesh.id)===mesh));
  check();
 }finally{layer.dispose();}
 assert.ok(skins.every(mesh=>mesh.computeBoundingSphere===native));
});
