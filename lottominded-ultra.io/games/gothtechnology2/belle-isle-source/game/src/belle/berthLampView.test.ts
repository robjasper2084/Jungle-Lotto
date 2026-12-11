import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installBerthLampView,registerBerthLamps} from './berthLampView.ts';

function fixture(count=4){
 const scene=new T.Scene(),group=new T.Group(),camera=new T.PerspectiveCamera(90,1,.1,800);
 scene.add(group);
 const lamps=Array.from({length:count},()=>new T.SpotLight(0xffffff,10,14));
 group.add(...lamps);group.position.set(80,0,-30);
 const enabled=(view:T.Camera=camera)=>lamps.filter(l=>l.layers.test(view.layers)).length;
 let nested:(()=>void)|undefined;
 const state={target:false,scissor:false,presenting:false};
 const renderer={
  getRenderTarget:()=>state.target?{}:null,getScissorTest:()=>state.scissor,
  xr:{get isPresenting(){return state.presenting;}},
  render(world:T.Scene,view:T.Camera){
   world.updateMatrixWorld();view.updateMatrixWorld();
   const fn=nested;nested=undefined;fn?.();
   return enabled(view);
  }
 } as unknown as T.WebGLRenderer;
 const draw=(view:T.Camera=camera)=>renderer.render(scene,view) as unknown as number;
 registerBerthLamps(scene,group);
 const dispose=installBerthLampView(renderer,scene)!;
 return {state,scene,group,lamps,camera,enabled,draw,dispose,nest(fn:()=>void){nested=fn;}};
}
test('all four offscreen lamps are omitted only from the active display camera',()=>{
 const f=fixture();assert.equal(f.enabled(),4);assert.equal(f.draw(),0);assert.equal(f.enabled(),4);
 f.camera.lookAt(80,0,-30);assert.equal(f.draw(),4);
 f.camera.lookAt(0,0,-1);assert.equal(f.draw(),0);
 f.group.position.x=52;assert.equal(f.draw(),4,'14 m reach and 2 m guard intersect the view');
 f.group.position.x=80;f.lamps[2].position.x=-45;assert.equal(f.draw(),4);
 f.lamps[2].position.x=0;assert.equal(f.draw(),0);
 f.dispose();assert.equal(f.draw(),4);
});
test('shadow, mapped, unbounded, nonstandard and incomplete lighting always stays native',()=>{
 assert.equal(fixture(3).draw(),3);
 const f=fixture(),l=f.lamps[0];
 for(const value of [0,-1,Infinity,NaN]){l.distance=value;assert.equal(f.draw(),4);}
 l.distance=14;l.castShadow=true;assert.equal(f.draw(),4);l.castShadow=false;
 l.map=new T.Texture();assert.equal(f.draw(),4);l.map=null;
 l.layers.disableAll();f.camera.lookAt(80,0,-30);assert.equal(f.draw(),3);
 f.camera.lookAt(0,0,-1);f.group.removeFromParent();assert.equal(f.draw(),3);
});
test('nested offscreen renders, overrides, scissored warmup, XR and failures keep layer ownership',()=>{
 const f=fixture();
 for(const k of ['target','scissor','presenting'] as const){f.state[k]=true;assert.equal(f.draw(),4);f.state[k]=false;}
 f.scene.overrideMaterial=new T.MeshBasicMaterial();assert.equal(f.draw(),4);f.scene.overrideMaterial=null;
 assert.equal(f.draw(new T.OrthographicCamera()),4);assert.equal(f.draw(new T.ArrayCamera()),4);
 f.nest(()=>{assert.equal(f.enabled(new T.PerspectiveCamera()),4);f.state.target=true;assert.equal(f.draw(),4);f.state.target=false;});
 assert.equal(f.draw(),0);
 f.nest(()=>{throw Error('abort draw');});assert.throws(()=>f.draw(),/abort draw/);
 assert.equal(f.enabled(),4);assert.equal(f.draw(),0);
});
