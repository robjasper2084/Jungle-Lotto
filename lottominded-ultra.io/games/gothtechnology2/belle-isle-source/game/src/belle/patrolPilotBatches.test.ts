import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {patrolPilotBatches,sharePatrolPalettes} from './patrolPilotBatches.ts';

async function fixture(){
 const data=readFileSync(new URL('../../public/belle/vehicles/pilot-professional.glb',import.meta.url));
 const model=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
 const root=clone(model.scene),camera=new T.PerspectiveCamera(60,1.5,.1,2000);
 root.updateMatrixWorld(true);
 const pilot=patrolPilotBatches(root);
 root.updateMatrixWorld(true);
 camera.position.z=8;camera.updateMatrixWorld(true);
 return {pilot,root,camera,model};
}
test('the patrol preserves the exact animated pilot vertices and source index order',async()=>{
 const {pilot,root,camera,model}=await fixture();
 assert.equal(pilot.groups.length,8);
 assert.equal(pilot.groups.reduce((n,g)=>n+g.parts.length-1,0),99);
 const mixer=new T.AnimationMixer(root);mixer.clipAction(model.animations[0]).play();
 const projection=new T.Matrix4(),point=new T.Vector4();
 for(const x of [0,3,-6,1]){
  mixer.update(.17);root.position.set(3,4,6);root.rotation.y=x*.23;root.updateMatrixWorld(true);
  camera.position.set(3+x,4,14);camera.lookAt(root.position);camera.updateMatrixWorld(true);
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  pilot.begin(camera);
  for(const {batch,parts} of pilot.groups){
   assert(batch.visible);assert(parts.every(p=>!p.visible));
   const z=(p:T.SkinnedMesh)=>point.set(p.boundingSphere!.center.x,p.boundingSphere!.center.y,p.boundingSphere!.center.z,1).applyMatrix4(p.matrixWorld).applyMatrix4(projection).z;
   const sorted=parts.slice().sort((a,b)=>z(a)-z(b)||a.id-b.id);
   let offset=0;
   const base=new Map<typeof parts[number],number>();
   for(const p of parts){
    base.set(p,offset);
    const n=p.geometry.attributes.position.count;
    for(const [key,a] of Object.entries(p.geometry.attributes)){
     const b=batch.geometry.attributes[key];
     assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);
     assert.deepEqual(b.array.slice(offset*b.itemSize,(offset+n)*b.itemSize),a.array);
    }
    for(const i of [0,n-1])assert.deepEqual(batch.getVertexPosition(offset+i,new T.Vector3()),p.getVertexPosition(i,new T.Vector3()));
    offset+=n;
   }
   const expected=sorted.flatMap(p=>Array.from(p.geometry.index!.array,i=>i+base.get(p)!));
   assert.deepEqual(Array.from(batch.geometry.index!.array),expected);
  }
  pilot.end();assert(pilot.groups.every(g=>!g.batch.visible&&g.parts.every(p=>p.visible)));
 }
 pilot.dispose();assert(pilot.groups.every(g=>g.batch.parent===null));
});

test('hidden, clipped, shadow-casting and independently moving pilot parts stay native',async()=>{
 const {pilot,root,camera}=await fixture();
 const {batch,parts}=pilot.groups.find(g=>g.parts.length===35)!;
 const part=parts[0];
 for(const change of ['hidden','shadow','transform','clipped']){
  part.visible=change!=='hidden';part.castShadow=change==='shadow';
  part.position.x=change==='transform'?1:0;
  camera.position.z=change==='clipped'?-10:8;
  root.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  pilot.begin(camera);assert(!batch.visible,change);pilot.end();
  assert.equal(part.visible,change!=='hidden');
 }
 pilot.dispose();
});

test('private patrol clones share one exact animation palette and restore their owners',async()=>{
 const data=readFileSync(new URL('../../public/belle/vehicles/pilot-professional.glb',import.meta.url));
 const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
 const root=clone(gltf.scene),parts:T.SkinnedMesh[]=[];
 root.traverse(o=>{if(o instanceof T.SkinnedMesh)parts.push(o);});
 const originals=parts.map(p=>p.skeleton);
 assert.equal(parts.length,108);
 assert.equal(new Set(originals).size,parts.length);
 const pilot=patrolPilotBatches(root);
 assert.equal(new Set(parts.map(p=>p.skeleton)).size,1);
 for(const g of pilot.groups)assert.equal(g.batch.skeleton,parts[0].skeleton);
 const mixer=new T.AnimationMixer(root);mixer.clipAction(gltf.animations[0]).play();
 for(const dt of [0,.13,.29,.07]){
  mixer.update(dt);root.rotation.y+=.15;root.updateMatrixWorld(true);
  const shared=parts[0].skeleton;shared.update();
  for(const s of originals){s.update();assert.deepEqual(s.boneMatrices,shared.boneMatrices);}
 }
 pilot.dispose();pilot.dispose();
 parts.forEach((part,i)=>assert.equal(part.skeleton,originals[i]));
});

test('different bones, independent inverse arrays and already uploaded palettes stay separate',()=>{
 const root=new T.Group(),a=new T.Bone(),b=new T.Bone(),inverses=[new T.Matrix4(),new T.Matrix4()];
 const add=(s:T.Skeleton)=>{const m=new T.SkinnedMesh();m.skeleton=s;root.add(m);return m;};
 const first=add(new T.Skeleton([a,b],inverses)),same=add(first.skeleton.clone());
 const reversed=add(new T.Skeleton([b,a],inverses)),own=add(new T.Skeleton([a,b],inverses.slice()));
 const uploaded=add(first.skeleton.clone());uploaded.skeleton.computeBoneTexture();
 const restore=sharePatrolPalettes(root);
 assert.equal(same.skeleton,first.skeleton);
 for(const mesh of [reversed,own,uploaded])assert.notEqual(mesh.skeleton,first.skeleton);
 const other=new T.Skeleton([b]);same.skeleton=other;
 restore();assert.equal(same.skeleton,other);uploaded.skeleton.dispose();
});

test('the patrol keeps the exact ordered visible triangles while the pilot crosses either camera edge',async()=>{
 const {pilot,root,camera,model}=await fixture();
 const mixer=new T.AnimationMixer(root);mixer.clipAction(model.animations[0]).play();
 const projection=new T.Matrix4(),frustum=new T.Frustum(),point=new T.Vector4();
 let partial=0,outside=0;
 for(const step of [0,60,64,66,67,68,69,70,71,72,74,78,90,-90,-77,-74,-72,-70,-69,-68,-67,-66,-64,-60,0]){
  mixer.update(.08);root.rotation.y+=.043;root.updateMatrixWorld(true);
  camera.position.set(step/10,0,8);camera.updateMatrixWorld(true);
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projection,T.WebGLCoordinateSystem,camera.reversedDepth);
  pilot.begin(camera);
  for(const {parts,batch} of pilot.groups){
   const visible=parts.filter(p=>!p.frustumCulled||frustum.intersectsObject(p));
   if(!visible.length){outside++;assert(!batch.visible);continue;}
   if(visible.length<parts.length)partial++;
   assert(batch.visible);assert(parts.every(p=>!p.visible));
   const z=(p:T.SkinnedMesh)=>point.set(p.boundingSphere!.center.x,p.boundingSphere!.center.y,p.boundingSphere!.center.z,1).applyMatrix4(p.matrixWorld).applyMatrix4(projection).z;
   visible.sort((a,b)=>z(a)-z(b)||a.id-b.id);
   const bases=new Map<typeof parts[number],number>();
   let offset=0;
   for(const p of parts){bases.set(p,offset);offset+=p.geometry.attributes.position.count;}
   const expected=visible.flatMap(p=>Array.from(p.geometry.index!.array,i=>i+bases.get(p)!));
   const {index,drawRange}=batch.geometry;
   assert.equal(drawRange.start,0);
   assert.equal(Math.min(index!.count,drawRange.count),expected.length);
   assert.deepEqual(Array.from(index!.array.subarray(0,expected.length)),expected);
  }
  pilot.end();assert(pilot.groups.every(g=>!g.batch.visible&&g.parts.every(p=>p.visible)));
 }
 assert(partial>0&&outside>0);
 pilot.dispose();
});
