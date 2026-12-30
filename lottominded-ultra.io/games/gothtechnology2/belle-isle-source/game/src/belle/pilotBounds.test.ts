import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {installPatrolBounds} from './pilotBounds.ts';
import {walkerSphere} from './jeffersonSphere.ts';

// Normal checkout: node --test src/belle/pilotBounds.test.ts
// For a staged tree BELLE_PILOT_ASSET_DIR can point at the original GLBs.
const assets=process.env.BELLE_PILOT_ASSET_DIR??fileURLToPath(new URL('../../public/belle/vehicles/',import.meta.url));
async function actor(file:string,digest:string){
 const bytes=readFileSync(join(assets,file));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),digest);
 // Suppress image decoding only in this in-memory copy for CPU-only Node.
 // All meshes, skeletons, weights and animation clips remain as delivered.
 const length=bytes.readUInt32LE(12);
 const gltf=JSON.parse(bytes.toString('utf8',20,20+length));
 assert.ok(gltf.buffers.every((b:{uri?:string})=>!b.uri));
 gltf.images=[];gltf.textures=[];
 gltf.materials=gltf.materials.map((m:{name:string})=>({name:m.name}));
 const json=Buffer.from(JSON.stringify(gltf));
 assert.ok(json.length<=length);
 bytes.fill(32,20,20+length);json.copy(bytes,20);
 const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
 const mixer=new T.AnimationMixer(scene);
 mixer.clipAction(animations[0]).play();
 return {scene,mixer};
}

// r185 uses null until the first query. The declarations omit that state.
function reset(mesh:T.SkinnedMesh){(mesh as {boundingSphere:T.Sphere|null}).boundingSphere=null;}

test('first query matches Three exactly across covered, animated and repeated patrol poses',async()=>{
 const actors=await Promise.all([
  actor('jetson-one.glb','ff1430525309ce62224c765d755bd77907df78bb9ea2207501ace7d17f7063af'),
  actor('pilot-professional.glb','679c53bacd02a366dcd011eb634bbb13fac97535eca455a1762c94e4465bfd37')
 ]);
 const root=new T.Group(),meshes:T.SkinnedMesh[]=[];
 for(const {scene} of actors)root.add(scene);
 root.traverse(o=>{if(o instanceof T.SkinnedMesh)meshes.push(o);});
 assert.equal(meshes.length,122);
 assert.equal(meshes.reduce((n,o)=>n+o.geometry.attributes.position.count,0),21123);
 const native=T.SkinnedMesh.prototype.computeBoundingSphere;
 const restore=installPatrolBounds(root);
 assert.ok(meshes.every(o=>o.computeBoundingSphere!==native&&o.boundingSphere===null));
 assert.equal(new T.SkinnedMesh().computeBoundingSphere,native);
 const camera=new T.PerspectiveCamera(60,1194/740,.08,22000);
 camera.position.set(264,12,477);camera.lookAt(267,11,483);camera.updateMatrixWorld(true);
 const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 for(let frame=0;frame<18;frame++){
  root.position.set(140-frame,70+.7*Math.sin(frame),1147+frame);
  root.rotation.set(.05*Math.sin(frame),.2*frame,.01*frame,'YXZ');
  for(const {mixer} of actors)mixer.update(frame===0?0:.053);
  root.updateMatrixWorld(true);
  for(const mesh of meshes){
   reset(mesh);
   native.call(mesh);
   const expected:T.Sphere=mesh.boundingSphere;
   const visible=frustum.intersectsObject(mesh);
   reset(mesh);
   assert.equal(frustum.intersectsObject(mesh),visible);
   assert.ok(expected.equals(mesh.boundingSphere),mesh.name+' frame '+frame);
  }
 }
 const retained=meshes.map(m=>m.boundingSphere);
 restore();restore();
 meshes.forEach((mesh,i)=>{
  assert.equal(mesh.computeBoundingSphere,native);
  assert.equal(mesh.boundingSphere,retained[i]);
 });
});

function triangle(){
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(new Float32Array([-.2,0,0, 1,0,0, 0,2,0]),3));
 geometry.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(12),4));
 geometry.setAttribute('skinWeight',new T.BufferAttribute(new Float32Array([1,0,0,0, 1,0,0,0, 1,0,0,0]),4));
 const bone=new T.Bone(),mesh=new T.SkinnedMesh(geometry);
 mesh.add(bone);mesh.bind(new T.Skeleton([bone]));mesh.updateMatrixWorld(true);
 return mesh;
}
for(const accelerated of [false,true])test('packed skinning preserves homogeneous bind coordinates, mixed weights and empty bounds'+(accelerated?' with walker acceleration':''),()=>{
 const mesh=triangle(),bones=[mesh.skeleton.bones[0],new T.Bone(),new T.Bone(),new T.Bone()];
 mesh.add(...bones.slice(1));mesh.bind(new T.Skeleton(bones));
 mesh.geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute([1,0,3,2, 3,2,1,0, 0,1,2,3],4));
 mesh.geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([.1,.1,.5,.3, .25,.5,.25,0, 0,0,0,0],4));
 mesh.bindMatrix.set(1,0,0,.7, 0,.3,0,-.2, 0,0,1,.1, .02,-.05,.1,1);
 mesh.bindMode=T.DetachedBindMode;
 const restore=installPatrolBounds(mesh,accelerated?(...args)=>{
  const ok=walkerSphere(...args);
  assert.equal(ok,args[0].length>0&&typeof WebAssembly!=='undefined');
  return ok;
 }:undefined);
 for(let i=0;i<9;i++){
  bones.forEach((bone,j)=>{
   bone.position.set(j-.1*i,.5*j,i-j);bone.rotation.set(i*.09,j*.04,.3);
  });
  mesh.updateMatrixWorld(true);
  if(i===8){
   mesh.geometry.setAttribute('position',new T.Float32BufferAttribute([],3));
   mesh.geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute([],4));
   mesh.geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([],4));
  }
  reset(mesh);T.SkinnedMesh.prototype.computeBoundingSphere.call(mesh);
  const expected=mesh.boundingSphere;
  reset(mesh);mesh.computeBoundingSphere();
  assert.deepEqual(mesh.boundingSphere,expected);
 }
 restore();
});
for(const fallback of ['unavailable','palette too large'])test('packed walker sphere keeps the scalar result when '+fallback,()=>{
 const mesh=triangle(),descriptor=Object.getOwnPropertyDescriptor(globalThis,'WebAssembly');
 if(fallback==='palette too large'){
  const bones=Array.from({length:257},()=>new T.Bone());
  mesh.add(...bones);mesh.bind(new T.Skeleton(bones));mesh.updateMatrixWorld(true);
 }
 T.SkinnedMesh.prototype.computeBoundingSphere.call(mesh);
 const expected=mesh.boundingSphere;reset(mesh);
 let attempted=false;
 const restore=installPatrolBounds(mesh,(...args)=>{
  attempted=true;
  const ok=walkerSphere(...args);assert.equal(ok,false);return ok;
 });
 try{
  if(fallback==='unavailable'&&descriptor)Object.defineProperty(globalThis,'WebAssembly',{...descriptor,value:undefined});
  mesh.computeBoundingSphere();
  assert.ok(attempted);assert.deepEqual(mesh.boundingSphere,expected);
 }finally{
  if(descriptor)Object.defineProperty(globalThis,'WebAssembly',descriptor);
  restore();
 }
});
test('invalid weighted indices reject the walker kernel without publishing partial bounds',()=>{
 const matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(3,4,5),6),before=sphere.clone();
 const positions=new Float32Array([1,2,3,4,5,6]),indices=new Uint8Array([0,255,0,0,255,0,0,0]);
 const weights=new Float32Array([1,0,0,0,1,0,0,0]);
 assert.equal(walkerSphere(positions,indices,weights,[matrix],1,matrix,matrix,sphere),false);
 assert.deepEqual(sphere,before);
});
test('custom hooks, hidden parts, explicit recomputes and later edits retain native behavior',()=>{
 const root=new T.Group(),mesh=triangle(),other=triangle();
 root.add(mesh,other);mesh.visible=false;
 const custom=()=>{other.boundingSphere=new T.Sphere(new T.Vector3(),7);};
 other.computeBoundingSphere=custom;
 const restore=installPatrolBounds(root);
 assert.equal(mesh.boundingSphere,null);
 assert.equal(other.computeBoundingSphere,custom);
 let queries=0;
 const source=mesh.getVertexPosition;
 mesh.getVertexPosition=function(i,p){queries++;return source.call(this,i,p).addScalar(2);};
 mesh.visible=true;mesh.computeBoundingSphere();
 assert.equal(queries,3);
 const retained=mesh.boundingSphere;
 mesh.computeBoundingSphere();
 assert.equal(mesh.boundingSphere,retained);
 assert.equal(queries,6);
 mesh.computeBoundingSphere=custom;
 restore();
 assert.equal(mesh.computeBoundingSphere,custom);
});
test('position morphs and normalized weights use native positions',()=>{
 for(const mode of ['morph','normalized']){
  const mesh=triangle(),restore=installPatrolBounds(mesh);
  if(mode==='morph'){
   mesh.geometry.morphAttributes.position=[new T.Float32BufferAttribute([2,5,3, 4,-1,0, 0,1,7],3)];
   mesh.updateMorphTargets();mesh.morphTargetInfluences![0]=.3;
  }else{
   mesh.geometry.setAttribute('skinWeight',new T.Uint8BufferAttribute([255,0,0,0, 255,0,0,0, 255,0,0,0],4,true));
  }
  T.SkinnedMesh.prototype.computeBoundingSphere.call(mesh);
  const expected=mesh.boundingSphere;
  reset(mesh);mesh.computeBoundingSphere();
  assert.ok(expected.equals(mesh.boundingSphere));restore();
 }
});
