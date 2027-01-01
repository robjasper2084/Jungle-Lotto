import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {queueBridgeCadillac,stagePatrolForView,queuePatrolDraw,takePatrolDraw} from './stagePatrol.ts';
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

test('Fleetwood preparation borrows only the hidden ambient actor with no lights or pending patrol',()=>{
 const scene=new T.Scene(),view=new T.PerspectiveCamera(),car=new T.Group(),jet=new T.Group();
 scene.add(car,jet);jet.visible=false;car.visible=false;
 assert.equal(queueBridgeCadillac(scene,view,undefined),false);
 assert.equal(queueBridgeCadillac(scene,view,car),false);
 car.name='Ambient gray Cadillac';car.visible=true;
 assert.equal(queueBridgeCadillac(scene,view,car),false);
 car.visible=false;car.matrixAutoUpdate=false;
 assert.equal(queueBridgeCadillac(scene,view,car),false);
 car.matrixAutoUpdate=true;
 const lamp=new T.SpotLight();car.add(lamp);
 assert.equal(queueBridgeCadillac(scene,view,car),false);
 assert.equal(takePatrolDraw(view),undefined);
 car.remove(lamp);queuePatrolDraw(view,jet);
 assert.equal(queueBridgeCadillac(scene,view,car),false);
 const restore=takePatrolDraw(view)!();
 assert(jet.visible&&!car.visible);restore?.();
 assert.equal(queueBridgeCadillac(new T.Scene(),view,car),false);
});

for(const fail of [false,true])test('covered Metal Fleetwood restores before the original fence and preserves both lighting layouts, fail='+fail,async()=>{
 const scene=new T.Scene(),view=new T.PerspectiveCamera(60,1.6,.08,22000);
 const rider=new T.Group(),car=new T.Group(),sun=new T.DirectionalLight();
 car.name='Ambient gray Cadillac';car.position.set(-42,0,700);car.rotation.y=.4;car.visible=false;
 const glass=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({transparent:true})),trim=new T.Mesh();
 const inactive=new T.Mesh();inactive.visible=false;
 car.add(trim,glass,inactive);sun.castShadow=true;scene.add(sun,rider,car);
 view.position.set(100,12,250);view.lookAt(110,7,275);scene.updateMatrixWorld(true);
 const before=car.matrixWorld.clone(),paint=glass.material;
 const restored=()=>{assert(!car.visible);assert(car.matrixWorld.equals(before));assert.equal(car.parent,scene);
  assert.equal(glass.material,paint);assert.equal(trim.castShadow,false);assert.equal(inactive.visible,false);};
 let target:T.WebGLRenderTarget|null=null,fences=0,depth=0,screen=0;
 const gl={isContextLost:()=>false,fenceSync(){restored();fences++;return {};},flush(){},ALREADY_SIGNALED:1,clientWaitSync(){return 1;},deleteSync(){}};
 for(const lamps of [1,5]){
  const lights=Array.from({length:lamps},()=>new T.SpotLight());scene.add(...lights);
  const renderer={shadowMap:{enabled:true,needsUpdate:false},getContext:()=>gl,renderBufferDirect(){},
   getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget:(t:T.WebGLRenderTarget|null)=>{target=t;},
   getScissor:(v:T.Vector4)=>v,getScissorTest:()=>false,setScissor(){},setScissorTest(){},
   render(world:T.Scene,camera:T.Camera){
    assert.equal(world,scene);assert.equal(camera,view);
    if(target){depth++;restored();return;}
    screen++;assert(car.visible);
    const current:T.SpotLight[]=[],drawn:T.Mesh[]=[];
    scene.traverseVisible(o=>{if(o instanceof T.SpotLight)current.push(o);if(o instanceof T.Mesh)drawn.push(o);});
    assert.deepEqual(current,lights);assert.deepEqual(drawn,[trim,glass]);
    assert(car.getWorldPosition(new T.Vector3()).distanceTo(view.position.clone().addScaledVector(view.getWorldDirection(new T.Vector3()),16))<1e-6);
    if(fail)throw Error('interrupted Fleetwood draw');
   }
  } as unknown as T.WebGLRenderer;
  assert(queueBridgeCadillac(scene,view,car));
  const warm=warmRideShadows(renderer,scene,rider,100,250,view,true,false,false,true);
  if(fail)await assert.rejects(warm,/interrupted Fleetwood draw/);else await warm;
  restored();assert.equal(takePatrolDraw(view),undefined);scene.remove(...lights);
 }
 assert.equal(depth,2);assert.equal(screen,2);assert.equal(fences,fail?0:2);
});
