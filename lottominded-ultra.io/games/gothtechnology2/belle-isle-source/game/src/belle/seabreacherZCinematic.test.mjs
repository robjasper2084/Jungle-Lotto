import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {createZCockpit} from './seabreacherZInteriors.mjs';
import {createSeabreacherCinematic} from './seabreacherZCinematic.mjs';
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
