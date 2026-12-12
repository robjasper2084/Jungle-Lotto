import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {caughtFish} from './fishingModels.ts';
import {swimFish} from './swimFish.ts';
import {pinnedFishBaseline} from './pinnedFishBaseline.test-support.ts';

const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function attributeSnapshot(attribute:T.BufferAttribute|T.InterleavedBufferAttribute){
 assert(attribute instanceof T.BufferAttribute,'these authored models use ordinary attributes');
 const array=attribute.array;
 return {type:array.constructor.name,itemSize:attribute.itemSize,count:attribute.count,normalized:attribute.normalized,
  bytes:Buffer.from(array.buffer,array.byteOffset,array.byteLength).toString('hex')};
}
function geometrySnapshot(geometry:T.BufferGeometry){
 return {attributes:Object.fromEntries(Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b)).map(([name,attribute])=>[name,attributeSnapshot(attribute)])),
  index:geometry.index?attributeSnapshot(geometry.index):null,groups:geometry.groups,drawRange:geometry.drawRange};
}
function materialSnapshot(material:T.Material){
 const json=JSON.parse(JSON.stringify(material.toJSON(),(key,value)=>key==='uuid'||key==='metadata'?undefined:value));
 return {json,program:material.customProgramCacheKey(),compile:material.onBeforeCompile.toString()};
}
function modelSnapshot(root:T.Object3D,meshesOnly=false){
 const rows:unknown[]=[];
 root.traverse(object=>{
  if(meshesOnly&&!(object instanceof T.Mesh))return;
  const drawable=object instanceof T.Mesh||object instanceof T.Line?object:undefined;
  rows.push({type:object.type,name:object.name,position:object.position.toArray(),quaternion:object.quaternion.toArray(),scale:object.scale.toArray(),
   visible:object.visible,castShadow:object.castShadow,receiveShadow:object.receiveShadow,frustumCulled:object.frustumCulled,
   layers:object.layers.mask,renderOrder:object.renderOrder,matrixAutoUpdate:object.matrixAutoUpdate,
   geometry:drawable?geometrySnapshot(drawable.geometry):null,
   material:drawable?(Array.isArray(drawable.material)?drawable.material:[drawable.material]).map(materialSnapshot):null});
 });
 return rows;
}
function release(root:T.Object3D){
 const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
 root.traverse(object=>{
  if(object instanceof T.Mesh||object instanceof T.Line){geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);}
 });
 for(const geometry of geometries)geometry.dispose();
 for(const material of materials)material.dispose();
}
const groups=[0,1,2,3].map(kind=>({kind,x:kind*9-12,y:-1.5-kind*.25,z:kind*3-4,seed:kind*17}));
function swimmingTrace(times:readonly number[],transitions=false,create=swimFish,alterPose=false){
 const scene=new T.Scene(),update=create(scene),banks=scene.children as T.InstancedMesh[];
 const frames:unknown[]=[];
 const record=(time:number,shoals=groups)=>{
  update(time,shoals);
  if(alterPose&&banks[0].count)banks[0].instanceMatrix.array[12]+=.01;
  frames.push({time,banks:banks.map(mesh=>({count:mesh.count,visible:mesh.visible,frustumCulled:mesh.frustumCulled,
   matrices:attributeSnapshot(mesh.instanceMatrix),version:mesh.instanceMatrix.version,
   sphere:mesh.boundingSphere?{center:mesh.boundingSphere.center.toArray(),radius:mesh.boundingSphere.radius}:null}))});
 };
 for(const time of times)record(time);
 if(transitions){
  record(1,[]);record(1);record(1);record(.25);record(.25,[]);record(.25,[]);record(2);
  const crowded=Array.from({length:40},(_,i)=>({...groups[i%4],x:i*3,z:-i,seed:i*7}));
  record(3,crowded);record(4,[]);record(4);record(4+1/120);
 }
 const hash=digest(frames);release(scene);return hash;
}
// Frozen expected values are generated from unmodified main ca26f829f311adc5f39cd6024e7a35938ca627e9.
// The tests never read Git or regenerate their expected values at runtime.
// fishingModels.ts Git blob ff06bde632c25575c4e3febb8626fb6f68a3164f.
const BASELINE={
 schoolMeshes:'81f6b9a2d66b0cd28aa5c9c12dd65e6f4ec5e2bb05b33cf2c83bd60fdef1274f',
 closeup:'baf46fbc6cf267e217c014cd49c9d062ce69ece0887174d40c3b43fcb1afefa2',
 swimmingGeometry:[
  'b318734d61572b3cebe168df7796478f2c4b215760f82510274d348dc728750f',
  '226a93dad729b7c4201b13f766b3ceb1681fe823521ea38076c5a13022780baf',
  'd01d972e510b1a0340f3ee9eba1dec6054ec924637446a3141e93adced608584',
  'd51ded84b1e2e5c2276d59bf2937e62c3ed3203f9f23b029dd8026553db68fa1'
 ],
 swimmingMaterials:Array(4).fill('247e3b0472643b7c729e0cbe8ef53d5a21505ece1aa180a8428e569631275720'),
 originalDiscardedRays:{geometries:20,materials:4,positionBytes:1728}
};

test('school conversion retains every authored mesh byte and close-up fishing retains its fin rays',()=>{
 const school=caughtFish(true).group,closeup=caughtFish().group;
 try{
  assert.equal(digest(modelSnapshot(school,true)),BASELINE.schoolMeshes);
  assert.equal(digest(modelSnapshot(closeup)),BASELINE.closeup);
  let schoolRays=0,closeupRays=0;
  school.traverse(object=>{if(object instanceof T.Line)schoolRays++;});
  closeup.traverse(object=>{if(object instanceof T.Line)closeupRays++;});
  assert.equal(schoolRays,0);assert.equal(closeupRays,BASELINE.originalDiscardedRays.geometries);
 }finally{release(school);release(closeup);}
});

test('swimming geometry, indices, normals, colours, materials and shader source equal the frozen original',()=>{
 const scene=new T.Scene();swimFish(scene);
 try{
  const banks=scene.children as T.InstancedMesh[];
  assert.equal(banks.length,4);assert.equal(new Set(banks.map(mesh=>mesh.material)).size,1);
  assert.deepEqual(banks.map(mesh=>digest(geometrySnapshot(mesh.geometry))),BASELINE.swimmingGeometry);
  assert.deepEqual(banks.map(mesh=>digest(materialSnapshot(mesh.material as T.Material))),BASELINE.swimmingMaterials);
  const first=banks[0].geometry,position=first.attributes.position;
  const before=position.getX(0);position.setX(0,before+.01);
  assert.notEqual(digest(geometrySnapshot(first)),BASELINE.swimmingGeometry[0],'negative control detects changed retained geometry');
  position.setX(0,before);
  (banks[0].material as T.MeshStandardMaterial).roughness=.45;
  assert.notEqual(digest(materialSnapshot(banks[0].material as T.Material)),BASELINE.swimmingMaterials[0],'negative control detects changed material');
 }finally{release(scene);}
});

test('normal, slow, frozen and re-entry clocks retain exact original poses, counts, visibility and upload cadence',async()=>{
 const baseline=await pinnedFishBaseline();
 const cases=[{name:'normal',times:Array.from({length:121},(_,i)=>i/60)},
  {name:'slow clock',times:Array.from({length:121},(_,i)=>i/240)},
  {name:'frozen',times:Array(20).fill(1)},
  {name:'re-entry',times:[0,1/120,1/60,1/15,1/15,1/15+1e-10,.5],transitions:true}];
 for(const {name,times,transitions=false} of cases){
  assert.equal(swimmingTrace(times,transitions),swimmingTrace(times,transitions,baseline.swimFish),name+' matches exact reference bytes on this runtime');
 }
 assert.notEqual(swimmingTrace([0],false,swimFish,true),swimmingTrace([0],false,baseline.swimFish),'negative control rejects changed pose bytes without a tolerance');
});

test('fish conversion releases only private source and copied construction resources, once each',()=>{
 const geometries:T.BufferGeometry[]=[],materials:T.Material[]=[],textures:T.Texture[]=[];
 const disposeGeometry=T.BufferGeometry.prototype.dispose,disposeMaterial=T.Material.prototype.dispose,disposeTexture=T.Texture.prototype.dispose;
 const scene=new T.Scene();
 T.BufferGeometry.prototype.dispose=function(){geometries.push(this);return disposeGeometry.call(this);};
 T.Material.prototype.dispose=function(){materials.push(this);return disposeMaterial.call(this);};
 T.Texture.prototype.dispose=function(){textures.push(this);return disposeTexture.call(this);};
 try{swimFish(scene);}
 finally{T.BufferGeometry.prototype.dispose=disposeGeometry;T.Material.prototype.dispose=disposeMaterial;T.Texture.prototype.dispose=disposeTexture;}
 try{
  assert.equal(geometries.length,108,'54 private source geometries plus 54 independent transformed copies');
  assert.equal(materials.length,38,'private source materials, excluding four unneeded ray materials');
  assert.equal(new Set(geometries).size,geometries.length);assert.equal(new Set(materials).size,materials.length);
  assert.equal(textures.length,0,'shared skin textures belong to their asset cache');
  for(const mesh of scene.children as T.InstancedMesh[]){assert(!geometries.includes(mesh.geometry));assert(!materials.includes(mesh.material as T.Material));}
 }finally{release(scene);}
});
