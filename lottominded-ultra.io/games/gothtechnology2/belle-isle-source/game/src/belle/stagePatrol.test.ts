import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {patrolPilotBatches} from './patrolPilotBatches.ts';
import {stagePatrolForView,queuePatrolDraw,takePatrolDraw} from './stagePatrol.ts';
import {prepareCoveredLaunchPrograms} from './softwareLaunchPrograms.ts';
import {warmRideShadows} from './rideShadowWarmup.ts';

test('patrol staging ignores absent, detached, live and matrix-owned actors',()=>{
 const actor=new T.Group(),view=new T.PerspectiveCamera(),scene=new T.Scene();
 assert.equal(stagePatrolForView(undefined,view),undefined);
 actor.visible=false;assert.equal(stagePatrolForView(actor,view),undefined);
 scene.add(actor);actor.visible=true;assert.equal(stagePatrolForView(actor,view),undefined);
 actor.visible=false;actor.matrixAutoUpdate=false;assert.equal(stagePatrolForView(actor,view),undefined);
});

for(const mode of ['covered','colour','full-colour'])for(const fail of [false,true]){
 test('hidden patrol restored before fences and on errors · '+mode+' · '+fail,async()=>{
  const actor=new T.Group(),scene=new T.Scene(),parent=new T.Group(),rider=new T.Group(),view=new T.PerspectiveCamera();
  scene.add(parent,rider);parent.add(actor);parent.position.set(1,3,5);parent.rotation.y=.45;
  view.position.set(5,8,12);view.lookAt(2,1,-8);actor.position.set(42,51,-17);actor.rotation.x=.25;
  actor.visible=false;scene.updateMatrixWorld(true);
  const saved=actor.matrixWorld.clone(),point=actor.position.clone();
  let rendered=0,fences=0;
  const restored=()=>{assert.equal(actor.visible,false);assert.deepEqual(actor.position,point);assert.deepEqual(actor.matrixWorld,saved);};
  const gl={isContextLost:()=>false,fenceSync(){restored();fences++;return {};},flush(){},ALREADY_SIGNALED:1,clientWaitSync(){restored();return 1;},deleteSync(){}};
  const renderer={shadowMap:{enabled:false,autoUpdate:true,needsUpdate:false},getContext:()=>gl,renderBufferDirect(){},
   getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
   getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
   render(){
    rendered++;assert.equal(actor.visible,true);
    const expected=view.getWorldDirection(new T.Vector3()).multiplyScalar(16).add(view.position);
    assert(actor.getWorldPosition(new T.Vector3()).distanceTo(expected)<1e-8);
    if(fail)throw Error('draw interrupted');
   }
  } as unknown as T.WebGLRenderer;
  queuePatrolDraw(view,actor);assert.equal(takePatrolDraw(new T.PerspectiveCamera()),undefined);
  const result=mode==='covered'?prepareCoveredLaunchPrograms(renderer,scene,rider,view):warmRideShadows(renderer,scene,rider,0,0,view,mode==='full-colour',false);
  if(fail)await assert.rejects(result,/draw interrupted/);else await result;
  restored();assert.equal(takePatrolDraw(view),undefined);assert.equal(rendered,1);assert.equal(fences,fail?0:1);
 });
}

test('the covered tablet pass leaves the first live pilot pose in charge of culling and depth order',async()=>{
 const data=readFileSync(new URL('../../public/belle/vehicles/pilot-professional.glb',import.meta.url));
 const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
 const view=new T.PerspectiveCamera(60,1194/740,.08,22000);
 view.updateMatrixWorld(true);
 function firstFlight(prepared:boolean){
  const scene=new T.Scene(),actor=clone(gltf.scene),parts:T.SkinnedMesh[]=[];
  actor.traverse(p=>{if(p instanceof T.SkinnedMesh)parts.push(p);});
  const pilot=patrolPilotBatches(actor);
  scene.add(actor);actor.visible=false;scene.updateMatrixWorld(true);
  const batchBounds=pilot.groups.map(g=>g.batch.boundingSphere);
  if(prepared){
   queuePatrolDraw(view,actor,{restorePilotBounds:true});
   const restore=takePatrolDraw(view)!()!;
   scene.updateMatrixWorld(true);pilot.begin(view);
   try{
    assert.equal(pilot.groups.filter(g=>g.batch.visible).length,8);
    assert(parts.some(p=>p.boundingSphere!==null));
   }finally{pilot.end();restore();}
   assert(parts.every(p=>p.boundingSphere===null));
   pilot.groups.forEach((g,i)=>assert.equal(g.batch.boundingSphere,batchBounds[i]));
  }
  const mixer=new T.AnimationMixer(actor);mixer.clipAction(gltf.animations[0]).play();
  mixer.update(.13);actor.visible=true;actor.position.z=-18;
  scene.updateMatrixWorld(true);pilot.begin(view);
  try{
   return {bounds:parts.map(p=>p.boundingSphere?.clone()),
    batches:pilot.groups.map(({batch})=>({visible:batch.visible,indices:batch.geometry.index!.array.slice()}))};
  }finally{pilot.end();pilot.dispose();}
 }
 assert.deepEqual(firstFlight(true),firstFlight(false));
});

test('a failed tablet render clears only newly initialized skinned bounds',async()=>{
 const view=new T.PerspectiveCamera(),scene=new T.Scene(),root=new T.Group();
 const fresh=new T.SkinnedMesh(),known=new T.SkinnedMesh(),bound=new T.Sphere(new T.Vector3(1,2,3),4);
 known.boundingSphere=bound;root.add(fresh,known);root.visible=false;scene.add(root);
 const renderer={shadowMap:{enabled:false},getContext:()=>({isContextLost:()=>false}),renderBufferDirect(){},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(){fresh.boundingSphere=new T.Sphere();throw Error('tablet warmup interrupted');}
 } as unknown as T.WebGLRenderer;
 queuePatrolDraw(view,root,{restorePilotBounds:true});
 await assert.rejects(warmRideShadows(renderer,scene,new T.Group(),0,0,view,true,false),/tablet warmup interrupted/);
 assert.equal(fresh.boundingSphere,null);assert.equal(known.boundingSphere,bound);assert.equal(root.visible,false);
});

for(const fail of [false,true])test('covered tablet motor bindings leave visibility and flight bounds intact '+fail,async()=>{
 const scene=new T.Scene(),root=new T.Group(),view=new T.PerspectiveCamera();
 scene.add(root);root.visible=false;
 const [blur,haze,other]=['Jetson_Rotor_Blur','Jetson_Motor_Haze','other'].map(name=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.ShaderMaterial(),8);
  mesh.name=name;mesh.visible=false;root.add(mesh);
  mesh.geometry.setAttribute('motorSample',new T.InstancedBufferAttribute(new Float32Array(16),2));
  return mesh;
 });
 const known=new T.Sphere();haze.boundingSphere=known;
 const gl={isContextLost:()=>false,fenceSync(){return {};},flush(){},ALREADY_SIGNALED:1,clientWaitSync(){return 1;},deleteSync(){}};
 let drew=false;
 const renderer={shadowMap:{enabled:false},getContext:()=>gl,renderBufferDirect(){},
  getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},
  getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
  render(){
   drew=true;assert(root.visible&&blur.visible&&haze.visible&&!other.visible);
   blur.computeBoundingSphere();if(fail)throw Error('interrupted motors');
  }
 } as unknown as T.WebGLRenderer;
 queuePatrolDraw(view,root,{restorePilotBounds:true,primeMotors:true});
 const work=warmRideShadows(renderer,scene,new T.Group(),0,0,view,true,false);
 if(fail)await assert.rejects(work,/interrupted motors/);else await work;
 assert(drew);assert(!root.visible&&!blur.visible&&!haze.visible&&!other.visible);
 assert.equal(blur.boundingSphere,null);assert.equal(haze.boundingSphere,known);
 assert.equal(blur.instanceMatrix.version,0);assert.equal(haze.instanceMatrix.version,0);
});
