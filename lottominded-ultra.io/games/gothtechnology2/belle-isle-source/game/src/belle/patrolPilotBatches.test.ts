import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {patrolPilotBatches} from './patrolPilotBatches.ts';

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
