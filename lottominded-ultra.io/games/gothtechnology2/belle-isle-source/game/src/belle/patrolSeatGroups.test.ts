import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {patrolPilotBatches} from './patrolPilotBatches.ts';
import {AutonomousJetsonPatrol,enablePatrolSeatBatches} from './autonomousJetsonPatrol.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';

const data=readFileSync(new URL('../../public/belle/vehicles/jetson-one.glb',import.meta.url));
// Decode the published geometry, rig and animation. No image canvas is needed.
const source=new GLTFLoader().register(()=>({name:'CPU material textures',loadTexture:async()=>new T.Texture()}))
 .parseAsync(Uint8Array.from(data).buffer,'');
type Panel=T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
async function aircraft(){
 const gltf=await source,root=clone(gltf.scene),rider=new T.Group();
 root.name='Autonomous Jetson ONE · Belle Isle coastline patrol';
 rider.userData={PilotID:'professional',jetson_pilot_instance:true};root.add(rider);
 const materials=new Map<T.Material,T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  o.castShadow=false;o.receiveShadow=true;
  if(!materials.has(o.material))materials.set(o.material,o.material.clone());
  o.material=materials.get(o.material)!;
 });
 const base=root.getObjectByName('CTRL_SeatBase')!;
 const parts=base.children.filter(o=>o instanceof T.SkinnedMesh) as Panel[];
 for(const p of parts)p.geometry=p.geometry.clone();
 root.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);
 camera.position.z=7;camera.updateMatrixWorld(true);
 return {root,rider,parts,camera,base,gltf};
}

test('the three private seat runs preserve animated vertices, material variants and r185 ordered triangle indices',async()=>{
 assert.equal(createHash('sha256').update(data).digest('hex'),'ff1430525309ce62224c765d755bd77907df78bb9ea2207501ace7d17f7063af');
 const {root,rider,gltf,parts,camera}=await aircraft(),old=parts.map(p=>p.skeleton);
 const pack=patrolPilotBatches(rider,root,true);
 assert.deepEqual(pack.seats.map(g=>g.parts.length),[7,5,2]);
 assert.equal(parts.length,14);
 const mixer=new T.AnimationMixer(root);mixer.clipAction(gltf.animations[0]).play();
 const projection=new T.Matrix4(),frustum=new T.Frustum(),point=new T.Vector4();
 let partial=0,draws=0;
 for(const {batch,parts}of pack.seats){
  let offset=0;
  for(const p of parts){
   assert.equal(p.skeleton,batch.skeleton);assert.equal(p.material,batch.material);
   const n=p.geometry.attributes.position.count;
   for(const [name,a]of Object.entries(p.geometry.attributes)){
    const b=batch.geometry.attributes[name];
    assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);
    assert.deepEqual(b.array.slice(offset*b.itemSize,(offset+n)*b.itemSize),a.array);
   }
   offset+=n;
  }
  // Rigid owners sort in materialVariant 0 before the skinned run in 1.
  root.traverse(o=>{
   if(o instanceof T.SkinnedMesh&&o.material===batch.material)assert(o===batch||parts.includes(o));
  });
 }
 for(let i=0;i<80;i++){
  const a=i*.23;mixer.update(.057);root.rotation.y=a*.17;root.position.set(12,-7,36);root.updateMatrixWorld(true);
  camera.position.set(12+Math.sin(a)*5,-6,36+Math.cos(a)*5);camera.lookAt(12+(i%4===0?4:0),-7,36);
  camera.updateMatrixWorld(true);
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projection);pack.begin(camera,true);
  for(const {batch,parts}of pack.seats){
   const visible=parts.filter(p=>!p.frustumCulled||frustum.intersectsObject(p));
   if(!visible.length){assert(!batch.visible);continue;}
   if(visible.length<parts.length)partial++;
   assert(batch.visible&&parts.every(p=>!p.visible));
   const base=new Map<Panel,number>();let n=0;
   for(const p of parts){
    base.set(p,n);
    assert(p.matrixWorld.equals(batch.matrixWorld)&&p.bindMatrixInverse.equals(batch.bindMatrixInverse));
    assert(p.getVertexPosition(0,new T.Vector3()).equals(batch.getVertexPosition(n,new T.Vector3())));
    n+=p.geometry.attributes.position.count;
   }
   const z=(p:Panel)=>point.set(p.boundingSphere!.center.x,p.boundingSphere!.center.y,p.boundingSphere!.center.z,1).applyMatrix4(p.matrixWorld).applyMatrix4(projection).z;
   visible.sort((a,b)=>z(a)-z(b)||a.id-b.id);
   const expected=visible.flatMap(p=>Array.from(p.geometry.index!.array,v=>base.get(p)!+v));
   const indices=batch.geometry.index!.array.slice(0,batch.geometry.drawRange.count);
   assert.deepEqual(Array.from(indices),expected);draws++;
  }
  pack.end();assert(parts.every(p=>p.visible));
 }
 assert(draws>100&&partial>0);
 let released=0;for(const {batch}of pack.seats)batch.geometry.addEventListener('dispose',()=>{released++;});
 pack.begin(camera,true);pack.dispose();pack.dispose();pack.begin(camera,true);
 assert.equal(released,3);assert(pack.seats.every(g=>!g.batch.parent&&!g.batch.visible));
 assert(parts.every((p,i)=>p.visible&&p.skeleton===old[i]));
});

test('private model, owner, exact cohort and disjoint skinned material checks reject substitutions',async()=>{
 for(const fault of ['off','model','rider','missing','palette','duplicate','extra','uniform','shadow','geometry']){
  const {root,rider,parts,base}=await aircraft();
  const first=parts[0];
  switch(fault){
   case 'model':root.name='Selectable Jetson';break;
   case 'rider':rider.userData.PilotID='maverick';break;
   case 'missing':first.removeFromParent();break;
   case 'palette':first.skeleton.boneInverses=first.skeleton.boneInverses.map(m=>m.clone());break;
   case 'duplicate':base.add(first.clone());break;
   case 'extra':root.add(first.clone());break;
   case 'uniform':first.material=first.material.clone();break;
   case 'shadow':first.castShadow=true;break;
   case 'geometry':first.geometry.setDrawRange(3,6);break;
  }
  const pack=patrolPilotBatches(rider,root,fault!=='off');
  assert.equal(pack.seats.length,0,fault);pack.dispose();
 }
});

test('seat visibility, camera changes and interrupted selection restore original meshes',async()=>{
 const {root,rider,camera}=await aircraft(),pack=patrolPilotBatches(rider,root,true);
 root.updateMatrixWorld(true);const {batch,parts}=pack.seats[0],part=parts[0];
 pack.begin(camera);assert(!batch.visible);
 pack.begin(camera,true);assert(batch.visible);
 pack.begin(camera,false);assert(!batch.visible&&part.visible);
 part.visible=false;pack.begin(camera,true);assert(!batch.visible);pack.end();assert(!part.visible);part.visible=true;
 part.castShadow=true;pack.begin(camera,true);assert(!batch.visible);pack.end();part.castShadow=false;
 part.position.x+=1;root.updateMatrixWorld(true);pack.begin(camera,true);assert(!batch.visible);pack.end();
 part.position.x-=1;root.updateMatrixWorld(true);
 const failure=pack.seats[1].parts[0],original=failure.computeBoundingSphere;
 Reflect.set(failure,'boundingSphere',null);failure.computeBoundingSphere=()=>{throw Error('selection failed');};
 assert.throws(()=>pack.begin(camera,true),/selection failed/);failure.computeBoundingSphere=original;
 assert(pack.seats.every(g=>!g.batch.visible&&g.parts.every(p=>p.visible)));
 part.geometry.attributes.position.needsUpdate=true;pack.begin(camera,true);
 assert(pack.seats.every(g=>!g.batch.visible));pack.dispose();
});

test('only a registered desktop renderer draws seat packets in its own main scene using the original sort',async()=>{
 const {root,rider,camera}=await aircraft(),scene=new T.Scene();
 const r=Object.assign(Object.create(T.WebGLRenderer.prototype),{xr:{isPresenting:false},capabilities:{isWebGL2:true},sortObjects:true,getRenderTarget:()=>null});
 enablePatrolSeatBatches(scene,r);
 const controller=new AutonomousJetsonPatrol(scene,{} as ParkTerrain,{island:[]} as unknown as ParkMap);
 const pack=patrolPilotBatches(rider,root,true);
 scene.add(root);scene.updateMatrixWorld(true);
 Object.assign(controller,{aircraft:{root,dispose(){}},pilot:pack});
 const draw=(renderer=r,view:T.Camera=camera,target:unknown=null)=>{
  Reflect.apply(scene.onBeforeRender,scene,[renderer,scene,view,target]);
  const visible=pack.seats.filter(g=>g.batch.visible).length;
  Reflect.apply(scene.onAfterRender,scene,[renderer,scene,view,target]);
  assert(pack.seats.every(g=>!g.batch.visible&&g.parts.every(p=>p.visible)));return visible;
 };
 assert.equal(draw(),3);assert.equal(draw({...r}),0);assert.equal(draw(r,camera,{}),0);
 assert.equal(draw(r,new T.OrthographicCamera()),0);assert.equal(draw(r,new T.ArrayCamera()),0);
 r.sortObjects=false;assert.equal(draw(),0);r.sortObjects=true;
 r.xr.isPresenting=true;assert.equal(draw(),0);r.xr.isPresenting=false;
 scene.overrideMaterial=new T.MeshBasicMaterial();assert.equal(draw(),0);scene.overrideMaterial=null;
 assert.equal(draw(),3);controller.dispose();assert.equal(draw(),0);
});
