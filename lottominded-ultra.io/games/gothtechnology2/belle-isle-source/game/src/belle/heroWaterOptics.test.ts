import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createHeroWaterOptics,waterRayLength,waterCameraContact,HERO_WATER_IOR} from './heroWaterOptics.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import type {ParkMap} from './terrain.ts';
import {CameraRearLcd} from './cameraRearLcd.ts';

const map={water:[],island:[[0,0],[20,0],[20,20],[0,20],[0,0]],mainland:[],outerIslets:[]} as unknown as ParkMap;
function fixture(pixelRatio=1){
 const scene=new T.Scene(),surface=registerDisplayedWater(scene,map);surface.setQuality('smooth');
 const camera=new T.PerspectiveCamera(60,16/9,.1,200);camera.position.set(-5,-1,0);camera.lookAt(-5,-1,10);camera.updateMatrixWorld();
 let current:T.WebGLRenderTarget|null=null;const viewport=new T.Vector4(12,16,2560,1440),scissor=new T.Vector4(20,22,2500,1400);
 const physicalViewport=viewport.clone().multiplyScalar(pixelRatio).round();
 const renders:T.Scene[]=[];let scissorTest=true;
 const renderer={xr:{isPresenting:false},extensions:{has:()=>true},capabilities:{maxSamples:4},autoClear:false,
  getContext:()=>({getContextAttributes:()=>({antialias:true})}),
  info:{autoReset:true,render:{calls:17},reset(){this.render.calls=0;}},
  getDrawingBufferSize:(out:T.Vector2)=>out.set(2560*pixelRatio,1440*pixelRatio),
  getRenderTarget:()=>current,setRenderTarget:(value:T.WebGLRenderTarget|null)=>{current=value;physicalViewport.copy(value?value.viewport:viewport.clone().multiplyScalar(pixelRatio).floor());},
  getViewport:(out:T.Vector4)=>out.copy(viewport),getScissor:(out:T.Vector4)=>out.copy(scissor),getScissorTest:()=>scissorTest,
  setViewport:(x:number|T.Vector4,y?:number,z?:number,w?:number)=>{typeof x==='number'?viewport.set(x,y!,z!,w!):viewport.copy(x);physicalViewport.copy(viewport).multiplyScalar(pixelRatio).round();},
  setScissor:(value:T.Vector4)=>scissor.copy(value),setScissorTest:(value:boolean)=>{scissorTest=value;},
  render:(rendered:T.Scene)=>{renders.push(rendered);renderer.info.render.calls++;},
 };
 return {scene,surface,camera,renderer,renders,get target(){return current;},viewport,physicalViewport,scissor};
}
test('water ray length follows camera angle, surface crossing and scene occlusion',()=>{
 assert.equal(waterRayLength(1,1,20),1);assert.equal(waterRayLength(1,0,20),20);assert.equal(waterRayLength(1,-1,20),20);
 assert.equal(waterRayLength(1,1,.4),.4);assert.equal(waterRayLength(-1,1,20),0);assert.equal(waterRayLength(-1,-1,20),19);
 assert.equal(waterRayLength(-1,-1,.5),0);assert.equal(waterRayLength(NaN,1,20),0);assert.equal(waterRayLength(1,1,-2),0);
});
test('camera submersion uses the displayed water and land mask independently of swimmer state',()=>{
 const f=fixture();assert.equal(waterCameraContact(f.surface,{x:5,y:-1,z:5}),null);
 const below=waterCameraContact(f.surface,{x:-5,y:-1,z:0});assert(below?.enabled);assert.equal(below.depth,1);
 assert.equal(waterCameraContact(f.surface,{x:-5,y:3,z:0})?.enabled,false);
 f.surface.setQuality('high');f.surface.prepare(2,-5,0,2);
 const sample=f.surface.sample(-5,0),at=waterCameraContact(f.surface,{x:-5,y:sample.height-.1,z:0});
 assert(at?.enabled);assert(Math.abs(at.depth-.1*sample.normalY)<1e-8);
});
test('native-size color/depth capture preserves MSAA, counts all passes and restores renderer state',()=>{
 const f=fixture(),effect=createHeroWaterOptics(f.scene),originalViewport=f.viewport.clone(),originalScissor=f.scissor.clone();let target:T.WebGLRenderTarget|null=null;
 effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{target=f.target;f.renderer.info.render.calls+=7;});
 const captured=target as unknown as T.WebGLRenderTarget;assert(captured);assert.equal(captured.width,2560);assert.equal(captured.height,1440);assert(captured.depthTexture instanceof T.DepthTexture);assert.equal(captured.samples,4);
 assert.equal(f.renderer.info.render.calls,8);assert.equal(f.renderer.info.autoReset,true);assert.equal(f.renderer.autoClear,false);assert.equal(f.target,null);assert(f.viewport.equals(originalViewport));assert(f.scissor.equals(originalScissor));assert.equal(f.renderer.getScissorTest(),true);
 const quad=f.renders[0].children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 assert.equal(quad.material.uniforms.waterIOR.value,HERO_WATER_IOR);assert.equal(quad.material.uniforms.cameraDepth.value,1);
 assert.match(quad.material.fragmentShader,/refract\(/);assert.match(quad.material.fragmentShader,/texture2D\(waterDepth/);assert.match(quad.material.fragmentShader,/exp\(-absorption\*path\)/);
 assert.equal(effect.snapshot().blur,false);assert.equal(effect.snapshot().passes,2);effect.dispose();
});
test('waterline crossings reuse one target and failed captures restore target, scissor and accounting',()=>{
 const f=fixture(),effect=createHeroWaterOptics(f.scene);let first:T.WebGLRenderTarget|null=null,disposed=0;
 effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{first=f.target;first!.addEventListener('dispose',()=>disposed++);});
 f.camera.position.y=1;effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{assert.equal(f.target,null);});assert.equal(disposed,0);assert.equal(effect.snapshot().enabled,false);
 f.camera.position.y=-1;assert.throws(()=>effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{assert.equal(f.target,first);throw Error('world draw failed');}),/world draw failed/);
 assert.equal(f.target,null);assert.equal(f.renderer.info.autoReset,true);assert.equal(f.renderer.autoClear,false);assert.equal(f.renderer.getScissorTest(),true);
 effect.dispose();effect.dispose();assert.equal(disposed,1);
});
test('submarine survey lamps follow both mounts without another draw or leaking into the next view',()=>{
 const f=fixture(),effect=createHeroWaterOptics(f.scene,{riverRealism:true});
 const rig=new T.Group(),left=new T.Object3D(),right=new T.Object3D();
 rig.add(left,right);rig.position.set(-5,-2,0);rig.rotation.y=Math.PI/2;
 left.position.set(-.3,0,2);right.position.set(.3,0,2);
 const renderer=f.renderer as unknown as T.WebGLRenderer;
 effect.render(renderer,f.camera,()=>{},{body:rig,left,right,power:3});
 const quad=f.renders[0].children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 const m=quad.material,u=m.uniforms;
 assert.equal(u.surveyPower.value,3);
 assert(u.surveyLeft.value.distanceTo(new T.Vector3(-3,-2,.3))<1e-6);
 assert(u.surveyRight.value.distanceTo(new T.Vector3(-3,-2,-.3))<1e-6);
 assert(u.surveyAxis.value.x>.95);assert.equal(f.renders.length,1);
 effect.render(renderer,f.camera,()=>{},{body:rig,left,right,power:.66});
 assert.equal(u.surveyPower.value,.66);
 effect.render(renderer,f.camera,()=>{});
 assert.equal(u.surveyPower.value,0);assert.equal(quad.material,m);assert.equal(f.renders.length,3);
 effect.dispose();
});
test('high-DPI water capture fills the physical target without scaling the viewport twice',()=>{
 for(const ratio of [1.25,2]){
  const f=fixture(ratio),effect=createHeroWaterOptics(f.scene),original=f.viewport.clone(),physical=f.physicalViewport.clone();
  effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{
   assert(f.target);assert.equal(f.target.width,2560*ratio);assert.equal(f.target.height,1440*ratio);
   assert(f.physicalViewport.equals(new T.Vector4(0,0,f.target.width,f.target.height)),
    'Scene color and depth must occupy the same full physical viewport as the sampled texture');
  });
  assert(f.viewport.equals(original));assert(f.physicalViewport.equals(physical));assert.equal(f.target,null);effect.dispose();
 }
});
test('camera capture and rear LCD consume the completed water pass before the hand overlay',()=>{
 const lcd=new CameraRearLcd(),scene=new T.Scene(),camera=new T.PerspectiveCamera(),rig=new T.Group(),body=new T.Group();rig.add(body);scene.add(rig);lcd.mount(body,'static');
 const order:string[]=[];const renderer={xr:{isPresenting:false},autoClear:true,shadowMap:{autoUpdate:true},
  render:()=>order.push('hands'),getDrawingBufferSize:(out:T.Vector2)=>out.set(2560,1440),copyFramebufferToTexture:()=>order.push('lcd-copy'),clearDepth:()=>order.push('clear-overlay-depth')};
 lcd.render(renderer as unknown as T.WebGLRenderer,scene,camera,rig,10,false,()=>order.push('photo-capture'),camera,()=>{assert.equal(rig.visible,false);order.push('world-and-refraction');});
 assert.deepEqual(order,['world-and-refraction','photo-capture','lcd-copy','clear-overlay-depth','hands']);assert.equal(rig.visible,true);assert.equal(renderer.autoClear,true);assert.equal(renderer.shadowMap.autoUpdate,true);lcd.dispose();
});

test('water optics reads the same current parented camera matrices with one world update',()=>{
 const f=fixture(),effect=createHeroWaterOptics(f.scene),parent=new T.Group();
 parent.position.set(-11,-3,2);parent.rotation.set(.11,.2,.03);parent.add(f.camera);
 f.camera.position.set(-5,-1,0);f.camera.rotation.set(.03,.2,.1);
 f.camera.updateWorldMatrix(true,false);
 const expectedPosition=f.camera.getWorldPosition(new T.Vector3());
 const expectedWorld=f.camera.matrixWorld.clone(),expectedView=f.camera.matrixWorldInverse.clone();
 let updates=0,draws=0;const update=f.camera.updateWorldMatrix;
 f.camera.updateWorldMatrix=function(updateParents,updateChildren){updates++;return update.call(this,updateParents,updateChildren);};
 effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{draws++;assert(f.target);});
 assert.equal(updates,1);assert.equal(draws,1);assert.equal(effect.snapshot().passes,2);
 const quad=f.renders[0].children[0] as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 assert.deepEqual(quad.material.uniforms.cameraWorld.value.toArray(),expectedPosition.toArray());
 assert.deepEqual(quad.material.uniforms.sourceWorld.value.elements,expectedWorld.elements);
 assert.deepEqual(quad.material.uniforms.sourceView.value.elements,expectedView.elements);
 parent.position.y=8;updates=0;
 effect.render(f.renderer as unknown as T.WebGLRenderer,f.camera,()=>{draws++;assert.equal(f.target,null);});
 assert.equal(updates,1);assert.equal(draws,2);assert.equal(effect.snapshot().passes,0);
 effect.dispose();
});
