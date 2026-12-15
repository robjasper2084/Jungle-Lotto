import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {freezeStaticWorldTransforms,WorldFrameWork,coopMappedShadows,directionalCasterEligible,directionalShadowResolution,softwareWebGLRenderer,ShadowMapCadence,ScenePreparationQueue,prepareSceneAsset,deferredSceneryRadius} from './worldPerformancePolicy.ts';

test('high and automatic preserve nearby landmark shadows but reject distant casters',()=>{
 assert.equal(directionalShadowResolution('high'),1536);
 assert.equal(directionalShadowResolution('automatic'),1024);
 assert.equal(directionalShadowResolution('smooth'),1024);
 assert.equal(directionalCasterEligible('high',90,0,true),true);
 assert.equal(directionalCasterEligible('high',111,0,true),false);
 assert.equal(directionalCasterEligible('automatic',95,0,true),false);
 assert.equal(directionalCasterEligible('high',123,15,true),true);
 assert.equal(directionalCasterEligible('high',4,0,false),false);
 assert.equal(directionalCasterEligible('smooth',4,0,true),false);
 assert.equal(directionalCasterEligible('high',Infinity,3,true),false);
});

test('world clock work runs once per simulation frame, not once per co-op view',()=>{
 const gate=new WorldFrameWork();
 assert.equal(gate.begin(10),true);
 assert.equal(gate.begin(10),false);
 assert.equal(gate.begin(10),false);
 assert.equal(gate.begin(10.016),true);
 assert.equal(gate.begin(10.016),false);
 gate.reset();
 assert.equal(gate.begin(10.016),true);
});

test('co-op keeps desktop two-player mapped shadows but uses contact shadows on phones and multi-pane',()=>{
 assert.equal(coopMappedShadows(2,false),true);
 assert.equal(coopMappedShadows(2,true),false);
 assert.equal(coopMappedShadows(3,false),false);
 assert.equal(coopMappedShadows(4,false),false);
});

test('shadow cadence preserves full-resolution first refresh and skips redundant GPU submissions',()=>{
 const cadence=new ShadowMapCadence();
 assert.equal(cadence.shouldRefresh(0),true,'first render must populate the full shadow map');
 assert.equal(cadence.shouldRefresh(.016),false);
 assert.equal(cadence.shouldRefresh(.090),false);
 assert.equal(cadence.shouldRefresh(.11),true,'unchanged shadows refresh after a bounded interval');
 assert.equal(cadence.shouldRefresh(.17),false);
 assert.equal(cadence.shouldRefresh(.25),true);
 cadence.reset();
 assert.equal(cadence.shouldRefresh(.26),true,'quality or sky changes refresh immediately');
 assert.equal(cadence.shouldRefresh(.01),true,'clock rewinds must also refresh');
 assert.equal(cadence.shouldRefresh(NaN),true,'invalid frame time must never hide shadows');
});

test('a slow view gets a color-only frame between shadow updates',()=>{
 const cadence=new ShadowMapCadence();
 assert.equal(cadence.shouldRefresh(0,310,560),true);
 assert.equal(cadence.shouldRefresh(.15,311,562),false);
 assert.equal(cadence.shouldRefresh(.15,311,562),false,'a second view is the same simulation frame');
 assert.equal(cadence.shouldRefresh(.30,312,564),true);
 assert.equal(cadence.shouldRefresh(.31,433,773),true,'a new location needs its shadow map immediately');
});


test('software WebGL retains real mapped shadows with smaller GPU submissions, while physical hardware keeps quality maps',()=>{
 assert.equal(softwareWebGLRenderer('ANGLE (Google, Vulkan SwiftShader Device (Subzero))'),true);
 assert.equal(softwareWebGLRenderer('Mesa llvmpipe (LLVM 19)'),true);
 assert.equal(softwareWebGLRenderer('NVIDIA GeForce RTX 4070'),false);
 for(const mode of ['high','automatic'] as const){
  assert.equal(directionalShadowResolution(mode,true),768);
  assert.equal(directionalShadowResolution(mode,false),mode==='high'?1536:1024);
 }
 assert.equal(directionalShadowResolution('smooth',true),1024);
});

test('optional scene preparation serializes texture and shader GPU work without omitting nearby assets',async()=>{
 const lane=new ScenePreparationQueue();let active=0,maximum=0;
 const order:string[]=[];let release!:(value?:void)=>void;
 const hold=new Promise<void>(resolve=>{release=resolve;});
 const first=lane.run(async()=>{active++;maximum=Math.max(maximum,active);order.push('yacht-start');await hold;active--;order.push('yacht-done');return 1;});
 const second=lane.run(async()=>{active++;maximum=Math.max(maximum,active);order.push('golf');active--;return 2;});
 const third=lane.run(async()=>{active++;maximum=Math.max(maximum,active);order.push('playgrounds');active--;return 3;});
 await Promise.resolve();
 assert.deepEqual(order,['yacht-start']);
 release();
 assert.deepEqual(await Promise.all([first,second,third]),[1,2,3]);
 assert.equal(maximum,1);
 assert.deepEqual(order,['yacht-start','yacht-done','golf','playgrounds']);
});

test('failed optional preparation leaves the lane available for subsequent scenery',async()=>{
 const lane=new ScenePreparationQueue();
 await assert.rejects(lane.run(async()=>{throw Error('optional mesh unavailable');}),/optional mesh unavailable/);
 assert.equal(await lane.run(async()=>42),42);
});

test('an unresolved optional model download cannot block berth or strict view GPU preparation',async()=>{
 const scenery=new ScenePreparationQueue(),gpu=new ScenePreparationQueue(),events:string[]=[];
 void prepareSceneAsset(scenery,gpu,()=>{
  events.push('download');return new Promise<never>(()=>{});
 },async()=>{assert.fail('an unresolved model must not prepare');});
 await Promise.resolve();
 await gpu.run(async()=>{events.push('berth');});
 await gpu.run(async()=>{events.push('view');});
 assert.deepEqual(events,['download','berth','view']);
});

test('a late optional decode waits for the strict view fence and restoration before GPU preparation',async()=>{
 const scenery=new ScenePreparationQueue(),gpu=new ScenePreparationQueue(),events:string[]=[];
 let decode!:(value:string)=>void,finishFence!:()=>void,finishRestore!:()=>void;
 const model=new Promise<string>(resolve=>{decode=resolve;});
 const fence=new Promise<void>(resolve=>{finishFence=resolve;});
 const restore=new Promise<void>(resolve=>{finishRestore=resolve;});
 let state='original';
 const asset=prepareSceneAsset(scenery,gpu,()=>{events.push('download');return model;},async value=>{
  assert.equal(state,'original');events.push(`upload:${value}`);events.push('programs');events.push('publish');return value;
 });
 const view=gpu.run(async()=>{
  state='staged';events.push('view');
  try{await fence;}finally{
   events.push('restore');await restore;state='original';events.push('restored');
  }
 });
 await Promise.resolve();decode('yacht');
 await new Promise<void>(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['download','view']);
 finishFence();await new Promise<void>(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['download','view','restore']);
 finishRestore();await view;assert.equal(await asset,'yacht');
 assert.deepEqual(events,['download','view','restore','restored','upload:yacht','programs','publish']);
});

test('optional model decode failure releases scenery without claiming the GPU lane',async()=>{
 const scenery=new ScenePreparationQueue(),gpu=new ScenePreparationQueue(),events:string[]=[];
 const failed=prepareSceneAsset(scenery,gpu,async()=>{throw Error('decode failed');},async()=>{assert.fail('failed decode must not prepare');});
 const next=prepareSceneAsset(scenery,gpu,async()=>{events.push('next-load');return 'golf';},async value=>{events.push(`prepare:${value}`);return value;});
 await assert.rejects(failed,/decode failed/);
 assert.equal(await next,'golf');
 await gpu.run(async()=>{events.push('view');});
 assert.deepEqual(events,['next-load','prepare:golf','view']);
});

test('optional GPU failure releases both lanes and preserves the remaining model preparations',async()=>{
 const scenery=new ScenePreparationQueue(),gpu=new ScenePreparationQueue(),events:string[]=[];
 const failed=prepareSceneAsset(scenery,gpu,async()=>{events.push('yacht-load');return 'yacht';},async value=>{
  events.push(`prepare:${value}`);throw Error('program preparation failed');
 });
 const next=prepareSceneAsset(scenery,gpu,async()=>{events.push('golf-load');return 'golf';},async value=>{events.push(`prepare:${value}`);return value;});
 await assert.rejects(failed,/program preparation failed/);
 assert.equal(await next,'golf');
 await gpu.run(async()=>{events.push('view');});
 assert.deepEqual(events,['yacht-load','prepare:yacht','golf-load','prepare:golf','view']);
});

test('software prefetch keeps all visible scenery while avoiding unnecessary Covered Bridge warmups',()=>{
 assert.equal(deferredSceneryRadius(700,1000,false,20),1000,'native GPU preserves golf prefetch');
 assert.equal(deferredSceneryRadius(420,760,false,100),760,'native GPU preserves playground prefetch');
 // At Flatwoods the marina is still hidden. Its shader warmup competes
 // with the visible grove on a software renderer.
 const yacht=deferredSceneryRadius(1000,1550,true,20);
 assert.ok(yacht>1000&&yacht<Math.hypot(2862.149-2310,637.473+235));
 assert.equal(deferredSceneryRadius(1000,1550,false,20),1550);
 const golf=deferredSceneryRadius(700,1000,true,20);
 const play=deferredSceneryRadius(420,760,true,100);
 assert.equal(golf,720);
 assert.equal(play,520);
 assert.ok(golf>700&&play>420,'software detail is prepared before it becomes visible');
 // Mapped Covered Bridge (2475.1,22.35) must not trigger distant optional
 // golf (3199.19,-67.75) and Oakway playground (3016,-126) shader warmups.
 assert.ok(Math.hypot(3199.191677670181-2475.1,-67.74931744497917-22.35)>golf);
 assert.ok(Math.hypot(3016-2475.1,-126-22.35)>play);
});


test('authored static world batches keep exact transforms, native ray hits and dynamic visibility without repeated matrix composition',()=>{
 const scene=new T.Scene(),root=new T.Group(),geometry=new T.BoxGeometry(2,2,2),material=new T.MeshStandardMaterial();
 root.position.set(12,3,-40);root.rotation.y=.31;scene.add(root);
 const mesh=new T.Mesh(geometry,material);mesh.position.set(1,2,-3);mesh.rotation.z=.2;mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
 const lamps=new T.InstancedMesh(geometry,material,2);lamps.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,0));lamps.setMatrixAt(1,new T.Matrix4().makeTranslation(4,0,0));root.add(lamps);
 scene.updateMatrixWorld(true);const nodes=[root,mesh,lamps],matrices=nodes.map(object=>({local:object.matrix.toArray(),world:object.matrixWorld.toArray()}));
 const ray=new T.Raycaster(mesh.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,0,10)),new T.Vector3(0,0,-1));
 const hits=()=>ray.intersectObject(mesh).map(hit=>({distance:hit.distance,face:hit.faceIndex,point:hit.point.toArray()}));
 const before=hits(),instanceBytes=lamps.instanceMatrix.array.slice(),positions=geometry.getAttribute('position').array.slice();assert(before.length>0);
 freezeStaticWorldTransforms([root,root]);
 for(const object of nodes){assert.equal(object.matrixAutoUpdate,false);assert.equal(object.matrixWorldAutoUpdate,false);object.updateMatrix=()=>{throw Error('immutable scenery must not recompose its local matrix');};}
 const dynamic=new T.Object3D();scene.add(dynamic);dynamic.position.x=7;
 for(let frame=0;frame<5;frame++){mesh.visible=frame%2===0;lamps.count=frame%2+1;scene.updateMatrixWorld(true);assert.equal(dynamic.matrixWorld.elements[12],7);nodes.forEach((object,i)=>{assert.deepEqual(object.matrix.toArray(),matrices[i].local);assert.deepEqual(object.matrixWorld.toArray(),matrices[i].world);});}
 mesh.visible=true;assert.deepEqual(hits(),before);assert.deepEqual(lamps.instanceMatrix.array,instanceBytes);assert.deepEqual(geometry.getAttribute('position').array,positions);assert.equal(mesh.material,material);assert(mesh.castShadow&&mesh.receiveShadow);geometry.dispose();material.dispose();
});

test('Ultra increases native sun map resolution without changing High or software',()=>{
 assert.equal(directionalShadowResolution('high',false,true),2048);
 assert.equal(directionalShadowResolution('high',false,false),1536);
 assert.equal(directionalShadowResolution('high',true,true),768);
 assert.equal(directionalShadowResolution('automatic',false,true),1024);
});

test('fixed scenery skips only redundant walks and resumes on nested changes',()=>{
 const scene=new T.Scene(),root=new T.Group(),branch=new T.Group(),leaf=new T.Object3D();
 scene.add(root);root.add(branch);branch.add(leaf);scene.matrixAutoUpdate=false;
 root.position.x=4;branch.position.y=2;
 freezeStaticWorldTransforms([root]);
 let visits=0;
 const update=leaf.updateMatrixWorld;
 leaf.updateMatrixWorld=function(force){visits++;update.call(this,force);};
 scene.updateMatrixWorld();
 assert.equal(visits,0);
 scene.updateMatrixWorld(true);
 assert.equal(visits,1);
 const moving=new T.Object3D();
 branch.add(moving);
 for(const z of [3,7]){
  moving.position.z=z;
  scene.updateMatrixWorld();
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(moving.matrixWorld).toArray(),[4,2,z]);
 }
 assert.equal(visits,3);
});
