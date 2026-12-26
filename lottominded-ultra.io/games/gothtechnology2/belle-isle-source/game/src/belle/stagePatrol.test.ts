import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {stagePatrolForView,queuePatrolDraw,queueRoadPatrolDraw,takePatrolDraw} from './stagePatrol.ts';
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

test('covered road paint shares its geometry and texture, restores the scene and never advances a car',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),car=new T.Group();
 const paint=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({map:new T.Texture()}));
 paint.receiveShadow=true;car.add(paint);scene.add(car);car.position.set(10,4,12);camera.position.z=30;
 const before=car.position.clone();
 queueRoadPatrolDraw(camera,scene,paint);
 const prepare=takePatrolDraw(camera)!;
 assert.equal(takePatrolDraw(camera),undefined);
 for(let i=0;i<2;i++){
  const restore=prepare()!;
  const sample=scene.children[1] as T.Mesh;
  assert.notEqual(sample,paint);assert.equal(sample.material,paint.material);assert.equal(sample.geometry,paint.geometry);
  assert.equal(sample.receiveShadow,true);assert.equal(sample.frustumCulled,false);
  assert.equal(paint.parent,car);assert.deepEqual(before,car.position);
  restore();
  assert.deepEqual(scene.children,[car]);
 }
});
