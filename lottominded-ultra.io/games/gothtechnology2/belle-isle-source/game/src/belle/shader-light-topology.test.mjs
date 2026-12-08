import test from 'node:test';import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,DirectionalLight,SpotLight} from 'three';
import {SceneWarmup} from './sceneWarmup.ts';
test('changed light ownership and visibility invalidate an otherwise healthy model receipt',async()=>{
 const scene=new Scene(),sun=new DirectionalLight(),model=new Group(),dock=new Group(),spot=new SpotLight();
 sun.castShadow=true;model.visible=false;scene.add(sun,model);dock.add(spot);let calls=0;
 const renderer={shadowMap:{enabled:false},compileAsync:async()=>{calls++;return scene}};
 const warmup=new SceneWarmup(renderer,scene,new PerspectiveCamera(),()=>{},async()=>{});
 await warmup.prepare(model);await warmup.prepare(model);assert.equal(calls,1);
 scene.add(dock);await warmup.prepare(model);assert.equal(calls,2);
 dock.visible=false;await warmup.prepare(model);assert.equal(calls,3);
 await warmup.prepare(model);assert.equal(calls,3);
 assert.equal(model.visible,false);assert.equal(sun.castShadow,true);assert.equal(dock.visible,false);
});
test('changed light topology during asynchronous preparation cannot certify stale work',async()=>{
 const scene=new Scene(),model=new Group();model.visible=false;scene.add(model);let first=true,calls=0;
 const renderer={shadowMap:{enabled:false},compileAsync:async()=>{calls++;if(first){first=false;scene.add(new SpotLight())}return scene}};
 const warmup=new SceneWarmup(renderer,scene,new PerspectiveCamera(),()=>{},async()=>{});
 await assert.rejects(warmup.prepare(model),/Light topology changed/);
 await warmup.prepare(model);await warmup.prepare(model);assert.equal(calls,2);assert.equal(model.visible,false);
});
