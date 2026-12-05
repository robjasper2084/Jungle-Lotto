import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {createZCockpit} from './seabreacherZInteriors.mjs';
import {createSeabreacherCinematic} from './seabreacherZCinematic.mjs';

// Exercise real Three scene traversal/matrices and the effect's target lifecycle.
// This CPU renderer does not rasterize or establish visible bloom in an image.
function sceneRenderer(){
 let target=null,scissorTest=true;
 const viewport=new T.Vector4(3,5,2550,1430),scissor=new T.Vector4(7,9,2500,1400),targets=[],passes=[];
 const gl={MAX_RENDERBUFFER_SIZE:1,MAX_SAMPLES:2,VIEWPORT:3,FRAMEBUFFER:4,FRAMEBUFFER_COMPLETE:5,
  getParameter(key){return key===this.VIEWPORT?viewport.toArray():key===this.MAX_SAMPLES?4:8192;},
  getExtension(){return {};},getContextAttributes(){return {antialias:true};},
  checkFramebufferStatus(){return renderer.incomplete?0:this.FRAMEBUFFER_COMPLETE;}};
 const renderer={targets,passes,incomplete:false,capabilities:{getMaxAnisotropy:()=>16,maxTextureSize:8192},
  info:{render:{calls:0,triangles:0}},shadowMap:{enabled:false,autoUpdate:false,needsUpdate:true},autoClear:false,
  getContext:()=>gl,getDrawingBufferSize:v=>v.set(2560,1440),getRenderTarget:()=>target,
  getViewport:v=>v.copy(viewport),getScissor:v=>v.copy(scissor),getScissorTest:()=>scissorTest,
  setViewport:v=>viewport.copy(v),setScissor:v=>scissor.copy(v),setScissorTest:v=>scissorTest=v,
  setRenderTarget(value){target=value;if(value){viewport.copy(value.viewport);if(!targets.includes(value))targets.push(value);}},
  render(scene,camera){
   if(scene.matrixWorldAutoUpdate)scene.updateMatrixWorld();
   if(camera.parent===null&&camera.matrixWorldAutoUpdate)camera.updateMatrixWorld();
   const objects=[];scene.traverseVisible(o=>{if(camera.layers.test(o.layers))objects.push(o);});
   passes.push({scene,objects,target});
  }};
 return renderer;
}
function lampScene(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,.1,200),sun=new T.DirectionalLight();
 scene.background=new T.Color(0x315e64);camera.position.y=-3;sun.position.set(-18,35,12);scene.add(camera,sun);
 const parent=new T.Group(),vessel=createSeabreacherZVisual(),cockpit=createZCockpit(camera);scene.add(parent);parent.add(vessel.root);
 const sources=[];vessel.root.traverse(o=>{if(o.isMesh&&o.name.startsWith('Observation lamp'))sources.push(o);});
 const snapshot={pose:{x:1,z:-4,depth:3,heading:.2},pitch:.15,light:'survey',speed:0};vessel.apply(snapshot,0);
 const bounds={minX:-7.5,maxX:7.5,minZ:-7.5,maxZ:7.5,minimumDepth:8};
 return {scene,camera,sun,parent,vessel,cockpit,sources,snapshot,
  create:()=>createSeabreacherCinematic({scene,camera,sun,beds:[],bounds,vessel,cockpit}),
  dispose(){
   vessel.dispose();const geometries=new Set(),materials=new Set();
   cockpit.root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});
   for(const g of geometries)g.dispose();for(const m of materials)m.dispose();cockpit.root.removeFromParent();
  }};
}
function lampEffects(scene){
 return scene.children.filter(o=>o.name.startsWith('Z observation optics ')).map(anchor=>({anchor,sprite:anchor.children.find(o=>o.isSprite),light:anchor.children.find(o=>o.isPointLight)}));
}
function eligibleLamps(renderer,scene){
 const pass=renderer.passes.findLast(p=>p.scene===scene);
 return {glows:pass.objects.filter(o=>o.isSprite&&o.material.visible&&o.material.opacity>0),lights:pass.objects.filter(o=>o.isPointLight&&o.intensity>0)};
}

test('cinematic resources preserve survey topology and restore all original material and scene state',()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),sun=new T.DirectionalLight(0xffffff,2);
 scene.background=new T.Color(0x315e64);const fog=new T.FogExp2(0x315e64,.04);scene.fog=fog;
 scene.add(camera,sun);sun.position.set(-18,35,12);
 const geo=new T.PlaneGeometry(15,15,3,3).rotateX(-Math.PI/2);
 const material=new T.MeshStandardMaterial({color:0x686e54,vertexColors:false}),bed=new T.Mesh(geo,material);bed.position.y=-8;scene.add(bed);
 const surface=new T.Mesh(new T.PlaneGeometry(15,15),new T.MeshStandardMaterial());scene.add(surface);
 const vessel=createSeabreacherZVisual();scene.add(vessel.root);const cockpit=createZCockpit(camera);
 const pos=geo.getAttribute('position'),index=geo.index,uv=geo.getAttribute('uv'),positions=Array.from(pos.array),indices=Array.from(index.array),baseSize=sun.shadow.mapSize.clone();
 const canopy=vessel.root.getObjectByName('Panoramic cockpit canopy'),originalCanopy=canopy.material;
 let cinematic;
 try{
  cinematic=createSeabreacherCinematic({scene,camera,sun,beds:[bed],bounds:{minX:-7.5,maxX:7.5,minZ:-7.5,maxZ:7.5,minimumDepth:8},originalSurface:surface,vessel,cockpit});
  assert.equal(geo.getAttribute('position'),pos);assert.equal(geo.index,index);assert.deepEqual(Array.from(pos.array),positions);assert.deepEqual(Array.from(index.array),indices);
  assert.notEqual(bed.material,material);assert.notEqual(geo.getAttribute('uv'),uv);assert.ok(bed.material.map&&bed.material.normalMap);assert.equal(bed.receiveShadow,true);
  assert.equal(surface.visible,false);assert.equal(sun.castShadow,true);assert.equal(sun.shadow.mapSize.x,2048);assert.equal(sun.target.parent,scene);
  const water=scene.getObjectByName('Z cinematic PBR wave surface'),particles=scene.getObjectByName('Suspended freshwater particles (artistic)'),pane=cockpit.root.getObjectByName('Z cockpit screen-space refractive glazing');
  assert.ok(water.material.isMeshPhysicalMaterial&&water.material.transmission>0&&water.material.normalMap&&water.material.clearcoatNormalMap);assert.ok(pane.material.isMeshPhysicalMaterial&&pane.material.transmission>0);
  assert.ok(particles.geometry.attributes.position.count>0);assert.notEqual(canopy.material,originalCanopy);
  for(const [m,lib,pattern] of [[water.material,T.ShaderLib.physical,'zHeight(zP)'],[bed.material,T.ShaderLib.standard,'zTransmission']]){
   const shader={uniforms:{},vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader};
   m.onBeforeCompile(shader);assert.ok((shader.vertexShader+shader.fragmentShader).includes(pattern));assert.ok(shader.uniforms.zTime);
  }
 }finally{cinematic?.dispose();}
 assert.equal(bed.material,material);assert.equal(geo.getAttribute('uv'),uv);assert.equal(surface.visible,true);assert.equal(bed.receiveShadow,false);assert.equal(sun.castShadow,false);assert.deepEqual(sun.shadow.mapSize.toArray(),baseSize.toArray());assert.equal(sun.target.parent,null);assert.equal(scene.fog,fog);assert.equal(canopy.material,originalCanopy);assert.equal(scene.getObjectByName('Z cinematic PBR wave surface'),undefined);assert.equal(cockpit.root.getObjectByName('Z cockpit screen-space refractive glazing'),undefined);
 geo.dispose();material.dispose();surface.geometry.dispose();surface.material.dispose();vessel.dispose();
 cockpit.root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
});

test('cockpit lamps remain scene-visible with bit-exact chase world transforms through movement, pitch, reflection and shear',()=>{
 const f=lampScene(),renderer=sceneRenderer(),effect=f.create(),optics=lampEffects(f.scene);
 assert.equal(optics.length,2);
 // The old hierarchy is retained as non-rendering reference children. Comparing
 // actual Three world matrices catches lost rotation/scale and stale movement.
 const references=f.sources.map(source=>{
  const sprite=new T.Object3D(),light=new T.Object3D();sprite.scale.set(.85,.85,1);sprite.visible=light.visible=false;source.add(sprite,light);return {sprite,light};
 });
 const world=new T.Group();world.position.set(7,-2,11);world.rotation.set(.2,-.5,.1);world.scale.set(.7,1.3,-1.1);world.add(f.scene);
 f.scene.position.set(-5,1,3);f.scene.rotation.set(-.13,.21,.08);f.scene.scale.set(-1.15,.9,1.3);
 f.parent.matrixAutoUpdate=false;f.vessel.root.scale.set(-.8,1.4,.9);
 try{
  for(const reduced of [false,true])for(let frame=0;frame<3;frame++)for(const cockpit of [false,true]){
   f.parent.matrix.makeShear(.12,-.17,.08,.23,-.09,.04+frame*.03).setPosition(4+frame,-2,9-frame);f.parent.matrixWorldNeedsUpdate=true;
   const snapshot={...f.snapshot,pose:{x:1+frame*3.7,z:-4+frame*2.2,depth:3+frame*.2,heading:.2+frame*.4},pitch:.15-frame*.31};
   f.vessel.apply(snapshot,.07*frame);f.vessel.root.visible=!cockpit;f.cockpit.update(snapshot,cockpit);
   const receipt=effect.render(renderer,{snapshot,dt:1/60,reduced});
   assert.equal(receipt.activeLampGlows,2);assert.equal(receipt.activeLampLights,2);assert.equal(receipt.cockpitGlassVisible,cockpit);
   assert.equal(receipt.lampVisibilityScope,'scene-ancestor-camera-layer (not pixel visibility)');
   const seen=eligibleLamps(renderer,f.scene);assert.equal(seen.glows.length,2);assert.equal(seen.lights.length,2);
   assert.equal(renderer.passes.at(-1).objects.includes(f.vessel.root),!cockpit,'exterior shell visibility stays unchanged');
   for(let i=0;i<2;i++){
    const {anchor,sprite,light}=optics[i];assert.equal(anchor.parent,f.scene);
    assert.deepEqual(anchor.matrixWorld.elements,f.sources[i].matrixWorld.elements);
    assert.deepEqual(sprite.matrixWorld.elements,references[i].sprite.matrixWorld.elements);
    assert.deepEqual(light.matrixWorld.elements,references[i].light.matrixWorld.elements);
    assert.deepEqual(sprite.scale.toArray(),[.85,.85,1]);assert.equal(sprite.material.opacity,.65);
    assert.equal(sprite.material.blending,T.AdditiveBlending);assert.equal(sprite.material.depthWrite,false);assert.equal(sprite.material.toneMapped,false);
    assert.equal(sprite.material.color.getHex(),0x94dce7);assert.equal(light.color.getHex(),0x9fe2ec);assert.equal(light.intensity,6);assert.equal(light.distance,10);assert.equal(light.decay,2);
   }
  }
 }finally{effect.dispose();f.dispose();}
});

test('lamp receipts follow actual scene attachment, ancestor visibility, camera layers and Observe strength',()=>{
 const f=lampScene(),renderer=sceneRenderer(),effect=f.create(),optics=lampEffects(f.scene),body=f.vessel.root.getObjectByName('Dolphin chassis');
 f.vessel.root.visible=false;f.cockpit.update(f.snapshot,true);
 const check=(glows,lights,{snapshot=f.snapshot,...options}={})=>{
  const receipt=effect.render(renderer,{snapshot,...options}),seen=eligibleLamps(renderer,f.scene);
  assert.equal(receipt.activeLampGlows,glows);assert.equal(receipt.activeLampLights,lights);
  assert.equal(seen.glows.length,glows);assert.equal(seen.lights.length,lights);return receipt;
 };
 try{
  check(2,2);
  for(const object of [body,f.parent,f.scene,f.camera,f.cockpit.root]){
   object.visible=false;check(0,0);assert.ok(optics.every(l=>l.sprite.visible),'local sprite visibility is not sufficient evidence');object.visible=true;
  }
  f.sources[0].visible=false;check(1,1);f.sources[0].visible=true;
  f.vessel.root.removeFromParent();check(0,0);f.parent.add(f.vessel.root);
  f.cockpit.root.removeFromParent();check(0,0);f.camera.add(f.cockpit.root);
  optics[0].anchor.removeFromParent();check(1,1);f.scene.add(optics[0].anchor);
  optics[0].light.visible=false;check(2,1);optics[0].light.visible=true;
  optics[0].sprite.material.visible=false;check(1,2);optics[0].sprite.material.visible=true;
  optics[0].light.layers.set(1);check(2,1);optics[0].light.layers.set(0);
  f.camera.layers.set(1);check(0,0);
  // An excluded cockpit cannot authorize the hidden-shell exception even if
  // someone enables the independent effect objects on the camera's layer.
  for(const l of optics){l.sprite.layers.set(1);l.light.layers.set(1);}check(0,0);
  f.camera.layers.set(0);for(const l of optics){l.sprite.layers.set(0);l.light.layers.set(0);}
  check(0,0,{snapshot:{...f.snapshot,light:'off'}});
  check(2,2,{snapshot:{...f.snapshot,light:'dim'}});
  for(const l of optics){assert.equal(l.light.intensity,6*.22);assert.equal(l.sprite.material.opacity,.65*.22);}
  f.camera.position.y=.5;check(0,0);f.camera.position.y=-3;check(2,2,{reduced:true});
  f.cockpit.root.visible=false;f.vessel.root.visible=true;check(2,2);
  f.vessel.root.visible=false;check(0,0);
 }finally{effect.dispose();f.dispose();}
});

test('lamp anchors retain native and fixed 4K rendering state and release cleanly across baseline recreation and render failure',()=>{
 const f=lampScene(),renderer=sceneRenderer();let effect=f.create();f.vessel.root.visible=false;f.cockpit.update(f.snapshot,true);
 const before={viewport:renderer.getViewport(new T.Vector4()).toArray(),scissor:renderer.getScissor(new T.Vector4()).toArray(),aspect:f.camera.aspect,shadow:{...renderer.shadowMap}};
 const restored=()=>{
  assert.equal(renderer.getRenderTarget(),null);assert.deepEqual(renderer.getViewport(new T.Vector4()).toArray(),before.viewport);assert.deepEqual(renderer.getScissor(new T.Vector4()).toArray(),before.scissor);
  assert.equal(renderer.getScissorTest(),true);assert.equal(renderer.autoClear,false);assert.deepEqual(renderer.shadowMap,before.shadow);assert.equal(f.camera.aspect,before.aspect);
 };
 try{
  let targetDisposals=0,trackedTarget=null;
  for(const force4k of [false,true,true,false]){
   const receipt=effect.render(renderer,{snapshot:f.snapshot,force4k,reduced:true});
   assert.equal(receipt.mode,force4k?'cinematic-4k':'cinematic-native');assert.equal(receipt.width,force4k?3840:2560);assert.equal(receipt.height,force4k?2160:1440);
   assert.equal(receipt.displayWidth,2560);assert.equal(receipt.displayHeight,1440);assert.equal(receipt.activeLampGlows,2);assert.equal(receipt.activeLampLights,2);
   assert.equal(receipt.anisotropy,16);assert.equal(receipt.requestedShadowSize,2048);assert.equal(receipt.waterIOR,1.333);assert.equal(receipt.glassIOR,1.46);
   assert.equal(eligibleLamps(renderer,f.scene).glows.length,2);assert.equal(eligibleLamps(renderer,f.scene).lights.length,2);restored();
   if(force4k&&renderer.targets.length===1&&targetDisposals===0){
    const target=renderer.targets[0];if(trackedTarget!==target){trackedTarget=target;target.addEventListener('dispose',()=>targetDisposals++);}
    assert.equal(target.width,3840);assert.equal(target.height,2160);assert.equal(target.texture.type,T.HalfFloatType);assert.equal(target.samples,4);
   }
  }
  assert.equal(renderer.targets.length,1,'repeated 4K frames reuse the same target');assert.equal(targetDisposals,1);
  const prior=lampEffects(f.scene);let glowDisposals=0;for(const l of prior)l.sprite.material.addEventListener('dispose',()=>glowDisposals++);
  effect.dispose();effect.dispose();assert.equal(glowDisposals,2);assert.equal(lampEffects(f.scene).length,0);
  assert.ok(prior.every(l=>!l.anchor.parent&&!l.sprite.parent&&!l.light.parent));assert.equal(f.vessel.root.visible,false);
  assert.throws(()=>effect.render(renderer,{snapshot:f.snapshot}),/Disposed cinematic review/);
  // Baseline owns no independent effects; re-enabling starts with fresh resources.
  effect=f.create();assert.equal(lampEffects(f.scene).length,2);assert.ok(lampEffects(f.scene).every(l=>!prior.some(p=>p.anchor===l.anchor)));
  assert.equal(effect.render(renderer,{snapshot:f.snapshot}).activeLampLights,2);
  renderer.incomplete=true;assert.throws(()=>effect.render(renderer,{snapshot:f.snapshot,force4k:true}),/4K render target not complete/);restored();
  let failedTargetDisposals=0;renderer.targets.at(-1).addEventListener('dispose',()=>failedTargetDisposals++);
  effect.dispose();assert.equal(failedTargetDisposals,1);assert.equal(lampEffects(f.scene).length,0);
 }finally{effect.dispose();f.dispose();}
});
