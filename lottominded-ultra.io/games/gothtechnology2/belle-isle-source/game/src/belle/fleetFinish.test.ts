import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {BoatSkinPreferences,resolveBoatSkin} from './boatSkinPreferences.ts';
import {fitRiverFinish} from './riverFinish.ts';
import {installOffshoreRig} from './offshoreRig.ts';
import type {BoatController} from './boatController.ts';
import {mirrorPosition,mountCarGlass,drawMirrors,disposeMirrors,clearMirrorStatus,crewMirrorsEnabled} from './liveMirrors.ts';
import {VEHICLES} from './coop/coop.ts';
import {detroitPanels} from './vehicles/detroitPanels.ts';
import {normalizeRideChoice} from './rideChoice.ts';

test('local Ghoulies choice stays on offshore, including save, reload and shared override',()=>{
 const s=new BoatSkinPreferences(),v={livery:'ghoulies',finish:'maintained'};
 assert.equal(s.set('hydroplane',v),false);
 assert(s.set('offshore',v));
 const saved=new BoatSkinPreferences(s.serialize());
 assert.deepEqual(saved.get('offshore'),v);
 assert.equal(resolveBoatSkin(saved,'offshore',null,true).appearance,null);
 assert.equal(saved.appearance('offshore')?.livery,'lottomind-2084');
 assert.equal(saved.appearance('offshore')?.wear,.16);
});
test('both hull UV directions, deck, original finish and live rig survive the GLB export',async()=>{
 // run-tests.mjs bundles this test in .test/ and runs it from the game root.
 const src=await readFile('public/belle/vehicles/speedboat.glb');
 const root=fitRiverFinish((await new GLTFLoader().parseAsync(Uint8Array.from(src).buffer,'')).scene);
 const node=(n:string)=>root.getObjectByName(n)!;
 const rig=installOffshoreRig(root);
 const bow=node('Decal_Ghoulies_Bow'),old=node('LottoMind_2084_Decals');
 const mesh=node('Speedboat_2084_crimson_marine_paint') as T.Mesh;
 const geometry=mesh.geometry,uv=geometry.getAttribute('uv1'),position=geometry.getAttribute('position'),stock=mesh.material;
 for(const sign of [-1,1]){
  const near:number[]=[],far:number[]=[];
  for(let i=0;i<uv.count;i++){
   if(sign*position.getX(i)<.25)continue;
   const z=position.getZ(i);
   if(z>1.4)near.push(uv.getX(i));else if(z< -1.4)far.push(uv.getX(i));
  }
  assert(near.length&&far.length);
  assert(sign>0?Math.max(...near)<Math.min(...far):Math.max(...far)<Math.min(...near));
 }
 assert(!bow.visible&&old.visible);rig.wrap.set(true);assert(bow.visible&&!old.visible);
 assert.notEqual(mesh.material,stock);rig.wrap.set(false);assert.equal(mesh.material,stock);
 const sim={pose:{speed:0},telemetry:{throttle:0}} as BoatController;
 assert(rig.toggle(sim));for(let i=0;i<70;i++)rig.update(sim,1/60);
 assert(node('Engine_Hatches').rotation.x< -1.3);
 sim.telemetry.throttle=1;
 for(let i=0;i<70;i++)rig.update(sim,1/60);
 assert(!rig.open&&rig.lift===0);assert(node('Twin_Throttles').rotation.x>.58);
 assert(!rig.toggle(sim));rig.reset();assert.equal(node('Twin_Throttles').rotation.x,0);
 rig.wrap.dispose();
});
test('Detroit panels use both source maps on explicit Jetson selection only',()=>{
 const j=normalizeRideChoice({vehicle:'jetson',livery:'detroit'});
 assert.equal(j.livery,'detroit');assert.equal(normalizeRideChoice({vehicle:'corleo',livery:'detroit'}).livery,'industrial');
 const root=new T.Group(),a=new T.Texture(),b=new T.Texture(),art=detroitPanels(root,a,b);
 const faces=art.group.children.filter(o=>o instanceof T.Mesh) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[];
 assert.equal(faces.filter(o=>o.material.map===a).length,3);assert.equal(faces.filter(o=>o.material.map===b).length,3);
 art.dispose();assert.equal(root.children.length,0);
});
test('mirrors follow vehicle heading, remain independent of camera orbit and release door inserts',()=>{
 for(const headingY of [0,.91,Math.PI,-.66]){
  const p={x:90,y:.3,z:-12,headingY},v=mirrorPosition(p,2,1.1,new T.Vector3());
  assert(Math.abs((v.x-p.x)*Math.sin(headingY)+(v.z-p.z)*Math.cos(headingY)+2)<1e-6);
  assert(Math.abs(v.y-1.4)<1e-6);
 }
 const body=new T.Group(),left=new T.Group(),right=new T.Group();body.add(left,right);
 const dispose=mountCarGlass(body,true,left,right);assert.equal(body.children.length,3);
 assert(left.getObjectByName('Left mirror glass'));assert(right.getObjectByName('Right mirror glass'));dispose();
 assert(!left.children.length&&!right.children.length);assert.equal(body.children.length,2);
});
test('both Fleetwoods use the inside windshield mirror without a second floating copy',()=>{
 const cabin=new T.Group(),scene=new T.Scene(),pose={x:0,y:1,z:0,headingY:0},passes:string[]=[];
 scene.add(cabin);
 const remove=mountCarGlass(cabin,false);
 let target:T.WebGLRenderTarget|null=null;
 const renderer=Object.assign(Object.create(T.WebGLRenderer.prototype),{
  domElement:{dataset:{}},autoClear:true,shadowMap:{autoUpdate:true,needsUpdate:false},
  info:{autoReset:true,render:{calls:0,triangles:0,lines:0,points:0}},
  getRenderTarget:()=>target,setRenderTarget:(next:T.WebGLRenderTarget|null)=>{target=next;},
  getViewport:(v:T.Vector4)=>v.set(0,0,1140,700),
  render:()=>passes.push(target?'rear':'hud')
 });
 try{
  const center=cabin.getObjectByName('Rearview mirror glass') as T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  assert.deepEqual(center.position.toArray(),[.235,1.296,.561]);
  const forward=new T.Vector3(0,0,1).applyQuaternion(center.quaternion);
  assert(forward.dot(new T.Vector3(.43,1.23,.19).sub(center.position).normalize())>.9);
  assert(cabin.getObjectByName('Rearview mirror housing')&&cabin.getObjectByName('Rearview mirror stem'));
  drawMirrors(renderer,scene,pose,'cadillac',3.35,1.22);
  assert.deepEqual(passes,['rear']);assert(center.visible&&center.material.uniforms.feed.value);
  for(const side of ['Left','Right'])assert(cabin.getObjectByName(side+' mirror glass')?.visible);
  drawMirrors(renderer,scene,pose,'car',3.35,1.22);
  assert.deepEqual(passes,['rear','rear','hud']);
 }finally{remove();disposeMirrors(renderer);}
 assert.equal(cabin.children.length,0);
});
test('co-op hides mirrors only for electric unicycles, independently for each seat',()=>{
 for(const {id,adapter} of VEHICLES){
  const wheel=id==='euc'||id.startsWith('euc:');
  assert.equal(crewMirrorsEnabled(adapter,0,false),!wheel,id);
  assert.equal(crewMirrorsEnabled(adapter,0,true),!wheel,id);
  assert.equal(crewMirrorsEnabled(adapter,1,false),false,id);
 }
});
test('racing keeps rear captures and HUD overlays after returning from free ride',()=>{
 const scene=new T.Scene(),pose={x:0,y:1,z:0,headingY:0},passes:string[]=[];
 let target:T.WebGLRenderTarget|null=null;
 const renderer=Object.assign(Object.create(T.WebGLRenderer.prototype),{
  domElement:{dataset:{}},autoClear:true,shadowMap:{enabled:true,autoUpdate:true,needsUpdate:true},
  info:{autoReset:true,render:{calls:0,triangles:0,lines:0,points:0}},
  getRenderTarget:()=>target,setRenderTarget:(next:T.WebGLRenderTarget|null)=>{target=next;},
  getViewport:(v:T.Vector4)=>v.set(0,0,720,450),
  render:()=>passes.push(target?'rear':'hud')
 });
 for(const seat of [0,1])drawMirrors(renderer,scene,pose,'race',1,1.49,seat,true);
 assert.deepEqual(passes,['rear','hud','rear','hud']);
 clearMirrorStatus(renderer.domElement);
 assert.deepEqual(renderer.domElement.dataset,{});
 drawMirrors(renderer,scene,pose,'race',1,1.49,0,true);
 assert.equal(renderer.domElement.dataset.liveMirrors,'race');
 assert.deepEqual(passes.slice(4),['rear','hud']);
 disposeMirrors(renderer);
});
test('rear capture restores vehicle paint, live lights and renderer state even if the view fails',()=>{
 const scene=new T.Scene(),lamp=new T.PointLight(),sun=new T.DirectionalLight();
 const art=new T.Texture(),finish=new T.MeshStandardMaterial({map:art,color:0xa04422});
 const car=new T.Mesh(new T.BoxGeometry(),finish);
 scene.add(lamp,sun,car);
 let target:T.WebGLRenderTarget|null=null;
 const renderer=Object.assign(Object.create(T.WebGLRenderer.prototype),{
  domElement:{dataset:{}},autoClear:true,shadowMap:{enabled:true,autoUpdate:true,needsUpdate:true},
  info:{autoReset:true,render:{calls:4,triangles:12,lines:0,points:0}},
  getRenderTarget:()=>target,setRenderTarget:(next:T.WebGLRenderTarget|null)=>{target=next;},
  getViewport:(v:T.Vector4)=>v.set(0,0,1440,900),
  render:()=>{
   assert(!lamp.visible&&sun.visible);
   assert.notEqual(car.material,finish);assert.equal(car.material.map,art);
   assert(car.material.color.equals(finish.color));
   throw new Error('interrupted capture');
  }
 });
 assert.throws(()=>drawMirrors(renderer,scene,{x:0,y:1,z:0,headingY:0},'car',1,1),/interrupted capture/);
 assert.equal(car.material,finish);assert(lamp.visible&&sun.visible);
 assert.equal(target,null);assert(scene.matrixWorldAutoUpdate);
 assert(renderer.shadowMap.enabled&&renderer.shadowMap.autoUpdate&&renderer.shadowMap.needsUpdate);
 assert(renderer.autoClear&&renderer.info.autoReset);
 finish.dispose();art.dispose();car.geometry.dispose();disposeMirrors(renderer);
});
