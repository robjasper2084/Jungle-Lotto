import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import {hasAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {addCanalEcology, installCanalMarginWater} from './canalEcology.ts';
import type {CanalEcologyPlan} from './canalEcologyPlan.ts';
import {createCanalFloraModel, type CanalFloraSpecies} from './canalFloraModels.ts';
import {CANAL_PLANT_MAX_SWAY, installCanalBankFinish, mappedCanalEdges} from './canalRealism.ts';
import {registerDisplayedWater} from './displayedWater.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {addShallowWater} from './shallowWater.ts';
import {addShoreStrata} from './shoreStrata.ts';
import {ParkTerrain, segment, type ParkMap} from './terrain.ts';
import {addWoodsideBank} from './woodsideBank.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {installWorldWeather} from './worldWeather.ts';

const map: ParkMap = JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const plan: CanalEcologyPlan = JSON.parse(readFileSync(new URL('./canalEcologyPlacements.json',import.meta.url),'utf8'));
const renderer = {} as T.WebGLRenderer;
const compile = (material: T.Material) => {
 const source = {uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader} as T.WebGLProgramParametersWithUniforms;
 material.onBeforeCompile(source,renderer);
 return source;
};
const digest = (source:string) => createHash('sha256').update(source).digest('hex');
const options = {yieldStartup:false,listenToSeason:false};
// Shader digests captured from canalEcology.ts at 0a7fcfc6 with the locked r185 ShaderLib.
const legacyPlantVertex = 'a8f665a521ee0dc5ca74e85c76ce5781fe4c37918485619a3b77b0a163490641';
const legacyPlantFragment = {
 near:'b776df3820fa2e85223868d459206366d2003e45081066a699bec8a20e673ddc',
 far:'3986e7853cca00a943b86d3ca4dfc5258fb5ab43dc54240d3a3a03b0c2bc7343',
};

test('Higgsfield shore maps match their provenance, dimensions and distinct approved jobs', () => {
 const manifest = JSON.parse(readFileSync(new URL('./shoreTextures/hf-source.json',import.meta.url),'utf8'));
 assert.equal(manifest.provider,'Higgsfield');
 assert.equal(manifest.textures.length,4);
 const jobs = new Set<string>();
 for (const name of ['bank-soil','limestone','canal-sand','beach-sand']) {
  const file='hf-'+name+'.webp';
  const receipt=manifest.textures.find((row:{file:string})=>row.file===file);
  assert.ok(receipt);
  const data=readFileSync(new URL('./shoreTextures/'+file,import.meta.url));
  assert.equal(data.toString('ascii',8,16),'WEBPVP8 ');
  assert.equal(data.readUInt16LE(26),receipt.gameEdge);
  assert.equal(data.readUInt16LE(28),receipt.gameEdge);
  assert.equal(receipt.gameEdge,name==='beach-sand'?2048:1024);
  assert.equal(data.length,receipt.bytes);
  assert.equal(createHash('sha256').update(data).digest('hex'),receipt.sha256);
  assert.match(receipt.job,/^[a-f0-9-]{36}$/);
  jobs.add(receipt.job);
 }
 assert.equal(jobs.size,4);
});

test('default and explicit off lagoon shaders retain their r185 byte digests', () => {
 const scene = new T.Scene();
 const lagoon = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 lagoon.name = 'Lagoon · fixture';
 lagoon.material.customProgramCacheKey = () => 'fixture';
 scene.add(lagoon);
 for (const option of [undefined,{realism:false}]) {
  const water = installCanalMarginWater(scene,plan.margins,plan.zones,option);
  const shader = compile(lagoon.material);
  assert.equal(digest(shader.vertexShader),'f3fee8d611e703f99c005aefd8a2d23b786d4b34e464dcf76cf6b191baaa449c');
  assert.equal(digest(shader.fragmentShader),'bb14c119935d9421ad61b9f5a5afec6262274bdf0b8751171109cd249e5a1bfc');
  assert.equal(lagoon.material.customProgramCacheKey(),'fixture-native-canal-margin-optics-v1');
  assert(!Object.hasOwn(water.stats,'finish'));
  water.dispose();
 }
});

test('default ecology keeps the existing bank hook and all eight legacy plant programs', async () => {
 const scene = new T.Scene();
 const shore = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 shore.name = 'Joined canal and lagoon banks';
 const original = shore.material.onBeforeCompile;
 scene.add(shore);
 const ecology = await addCanalEcology(scene,new ParkTerrain(map,true),plan,options);
 assert(!Object.hasOwn(ecology.stats,'realism'));
 assert.equal(shore.material.onBeforeCompile,original);
 assert.equal(scene.children.length,9);
 for (const mesh of scene.children.slice(1) as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>[]) {
  const detail = mesh.geometry.userData.detail as keyof typeof legacyPlantFragment;
  const source = compile(mesh.material);
  assert.equal(digest(source.vertexShader),legacyPlantVertex);
  assert.equal(digest(source.fragmentShader),legacyPlantFragment[detail]);
  assert(mesh.material.customProgramCacheKey().endsWith('-native-canal-season-'+(detail==='near')+'-v1'));
 }
 ecology.dispose();
});

test('silt optics replace one diffuse treatment within the original bounded lagoon margins', () => {
 const scene = new T.Scene();
 const material = new T.MeshPhysicalMaterial({transparent:true,opacity:.76,depthWrite:false,roughness:.2});
 const reflections = {value:new T.Texture()};
 const host: T.Material['onBeforeCompile'] = function (this:T.Material,shader,actualRenderer) {
  assert.equal(this,material);
  assert.equal(actualRenderer,renderer);
  shader.uniforms.hostReflection = reflections;
  shader.fragmentShader = 'uniform sampler2D hostReflection;\n' + shader.fragmentShader
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(normal+vec3(.01,0.,0.));')
   .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectSpecular+=texture2D(hostReflection,vec2(.5)).rgb;');
 };
 const key = () => 'lagoon-host';
 material.onBeforeCompile = host;
 material.customProgramCacheKey = key;
 const lagoon = new T.Mesh(new T.PlaneGeometry(),material);
 lagoon.name = 'Lagoon · fixture';
 scene.add(lagoon);
 const water = installCanalMarginWater(scene,plan.margins,plan.zones,{realism:true});
 const {vertexShader,fragmentShader,uniforms} = compile(material);
 assert.deepEqual(scene.children,[lagoon]);
 assert.equal(lagoon.material,material);
 assert.equal(material.opacity,.76);
 assert.equal(material.transparent,true);
 assert.equal(material.depthWrite,false);
 assert.equal(uniforms.hostReflection,reflections);
 assert.ok(fragmentShader.indexOf('texture2D(hostReflection') < fragmentShader.indexOf('vec3 canalRay=reflect(-canalView,canalNormal)'));
 assert.match(fragmentShader,/reflectedLight\.indirectSpecular=mix\(reflectedLight\.indirectSpecular,bankLight\*reflectance/);
 assert.equal(fragmentShader.match(/texture2D\(/g)?.length,1);
 assert.match(vertexShader,/canalMarginWorld=\(modelMatrix\*vec4\(transformed,1\.\)\).xyz/);
 assert.match(fragmentShader,/normal=normalize\(normal\+vec3\(\.01,0\.,0\.\)\)/);
 assert.match(fragmentShader,/reflectedLight\.indirectSpecular\+=texture2D\(hostReflection/);
 assert.match(fragmentShader,/for\(int zone=0;zone<3;zone\+\+\)/);
 assert.match(fragmentShader,/for\(int edge=0;edge<12;edge\+\+\)/);
 assert.match(fragmentShader,/smoothstep\(80\.,90\.,length\(canalMarginWorld\.xz-canalMarginEye\)\)/);
 assert.match(fragmentShader,/float canalBlend=\(1\.-smoothstep\(2\.2,4\.8,canalBank\)\)\*canalZoneWeight/);
 assert.match(fragmentShader,/canalTransmittance=exp\(-canalExtinction\*canalPath\)/);
 assert.match(fragmentShader,/canalDiffuse\*canalThrough,canalBlend\*\.40/);
 assert.equal(fragmentShader.match(/reflectedLight\.indirectDiffuse=mix\(/g)?.length,1);
 assert.doesNotMatch(fragmentShader,/canalGrain|canalBlend\*\.38/);
 assert.equal(material.customProgramCacheKey(),'lagoon-host-native-canal-margin-silt-optics-v1');
 assert.equal(water.stats.materials,1);
 assert.equal(water.stats.extraDraws,0);
 assert.equal(water.stats.extraTextures,0);
 assert.equal(water.stats.renderTargets,0);
 assert.equal(uniforms.canalMarginZones.value.length,3);
 assert.deepEqual(uniforms.canalMarginZones.value.map((zone:T.Vector3)=>zone.toArray()),plan.zones.map(zone=>[zone.x,zone.z,zone.radius]));
 water.update(plan.views[0].x,plan.views[0].z);
 assert(uniforms.canalMarginCount.value > 0 && uniforms.canalMarginCount.value <= 12);
 water.update(-5000,-5000);
 assert.equal(uniforms.canalMarginCount.value,0);
 water.dispose();
 assert.equal(material.onBeforeCompile,host);
 assert.equal(material.customProgramCacheKey,key);
 reflections.value.dispose();
});

test('every Guide approach uses the nearest mapped bank within the same twelve-segment budget', async () => {
 const scene = new T.Scene();
 const lagoon = new T.Mesh(new T.PlaneGeometry(),new T.MeshPhysicalMaterial());
 lagoon.name = 'Lagoon · mapped';
 scene.add(lagoon);
 const edges = mappedCanalEdges(map,plan);
 const ecology = await addCanalEcology(scene,new ParkTerrain(map,true),plan,{...options,realism:true});
 const uniforms = compile(lagoon.material).uniforms;
 for (const view of plan.views) {
  ecology.update(view.x,view.z);
  const count = uniforms.canalMarginCount.value;
  assert.ok(count>0 && count<=12);
  const distance = (a:number,b:number,c:number,d:number) => segment(view.x,view.z,[a,b],[c,d]).d;
  const nearest = Math.min(...edges.filter(e=>e.zoneId===view.id).map(e=>distance(e.ax,e.az,e.bx,e.bz)));
  assert.ok(nearest<2,view.name);
  const edge:T.Vector4 = uniforms.canalMarginSegments.value[0];
  assert.equal(distance(edge.x,edge.y,edge.z,edge.w),nearest);
 }
 ecology.update(-1000,-1000);
 assert.equal(uniforms.canalMarginCount.value,0);
 ecology.dispose();
});

test('shoal fade uses aligned strip pairs, preserves the ripple clock and restores the gradient', () => {
 const scene = new T.Scene();
 addShallowWater(scene,map,()=>new T.PlaneGeometry());
 const lagoon = new T.Mesh(new T.PlaneGeometry(),new T.MeshPhysicalMaterial());
 lagoon.name = 'Lagoon · shore';
 scene.add(lagoon);
 const edge = scene.getObjectByName('Lagoon shallow-depth and ripple gradient') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 const {geometry,material} = edge;
 const original = material.onBeforeCompile;
 const uv = geometry.getAttribute('uv');
 assert.equal(uv.count%4,0);
 for (let i=0;i<uv.count;i+=4) {
  assert.equal(uv.getX(i),uv.getX(i+2));
  assert.equal(uv.getX(i+1),uv.getX(i+3));
  assert.ok(uv.getX(i+1)>uv.getX(i));
 }
 const water = installCanalMarginWater(scene,plan.margins,plan.zones,{realism:true});
 const source = {vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
  uniforms:{...material.uniforms}} as T.WebGLProgramParametersWithUniforms;
 material.onBeforeCompile(source,renderer);
 assert.equal(source.uniforms.time,material.uniforms.time);
 assert.equal(source.uniforms.canalMarginZones,compile(lagoon.material).uniforms.canalMarginZones);
 assert.match(source.vertexShader,/canalAlong=float\(gl_VertexID%2\)/);
 assert.match(source.fragmentShader,/featherEnd\*featherSide/);
 water.dispose();
 assert.equal(material.onBeforeCompile,original);
 assert.equal(edge.geometry,geometry);
});

test('bank finish keeps real bank resources, accepts the instance transform, and restores the hooks it owns', () => {
 const scene = new T.Scene();
 const scree = new T.Texture();
 addShoreStrata(scene,map,scree);
 addWoodsideBank(scene,map);
 const joined = scene.getObjectByName('Joined canal and lagoon banks') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const woodside = scene.getObjectByName('Nashua Canal · Woodside stone banks') as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const retaining = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 retaining.name = 'Model yacht basin and Koi pond retaining walls';
 scene.add(retaining);
 const atmosphere = new WorldAtmosphere(scene,new T.Texture());
 atmosphere.flush();
 const originals = [joined,woodside,retaining].map(mesh=>({
  mesh,material:mesh.material,geometry:mesh.geometry,attributes:mesh.geometry.attributes,range:mesh.geometry.drawRange,
  compile:mesh.material.onBeforeCompile,key:mesh.material.customProgramCacheKey,cast:mesh.castShadow,receive:mesh.receiveShadow,
 }));
 const instanceData = woodside.instanceMatrix.array;
 const bank = installCanalBankFinish(scene,plan.zones);
 assert.deepEqual(bank.stats,{meshes:2,materials:2,extraDraws:0,extraTextures:0,renderTargets:0});
 assert.deepEqual(scene.children,[joined,woodside,retaining]);
 assert.equal(woodside.instanceMatrix.array,instanceData);
 const competing = installCanalBankFinish(scene,plan.zones);
 assert.equal(competing.stats.materials,0);
 competing.dispose();
 for (const owner of originals) {
  assert.equal(owner.mesh.geometry,owner.geometry);
  assert.equal(owner.mesh.geometry.attributes,owner.attributes);
  assert.equal(owner.mesh.geometry.drawRange,owner.range);
  assert.equal(owner.mesh.material,owner.material);
  assert.equal(owner.mesh.castShadow,owner.cast);
  assert.equal(owner.mesh.receiveShadow,owner.receive);
  assert(hasAtmosphereProgram(owner.material.onBeforeCompile,atmosphere));
 }
 assert.equal(retaining.material.onBeforeCompile,originals[2].compile);
 const shore = compile(joined.material);
 assert.equal(shore.uniforms.gardenStoneSkin.value,scree);
 assert.equal(shore.uniforms.canalFinishZoneCount.value,3);
 assert.deepEqual(shore.uniforms.canalFinishZones.value.map((zone:T.Vector3)=>zone.toArray()),plan.zones.map(zone=>[zone.x,zone.z,zone.radius]));
 assert.match(shore.fragmentShader,/canalFinishMask=max\(canalFinishMask,1\.-smoothstep/);
 assert.match(shore.fragmentShader,/fwidth\(canalFinishWorld\);\ncanalFinishMask\*=canalFinishEnabled/);
 assert(shore.fragmentShader.indexOf('roughnessFactor=mix(roughnessFactor,.61') < shore.fragmentShader.indexOf('canalFinishFootprint=fwidth'));
 assert.equal(shore.vertexShader.match(/varying vec3 belleAtmosphereWorld;/g)?.length,1);
 assert(joined.material.customProgramCacheKey().startsWith('canal-joined-shoreline-v4'));
 const wood = compile(woodside.material);
 assert.match(wood.vertexShader,/#ifdef USE_INSTANCING\n canalFinishPosition=instanceMatrix\*canalFinishPosition/);
 assert.match(wood.vertexShader,/canalFinishWorld=\(modelMatrix\*canalFinishPosition\).xyz/);
 assert.match(wood.fragmentShader,/float canalFinishMask=1\.;/);
 assert.equal(wood.uniforms.canalFinishZones,undefined);
 assert.equal(wood.uniforms.canalFinishEnabled,shore.uniforms.canalFinishEnabled);

 const prior = woodside.material.onBeforeCompile;
 const continued: T.Material['onBeforeCompile'] = function (this:T.Material,shader,activeRenderer) { prior.call(this,shader,activeRenderer); };
 const nextKey = () => 'later-decorator';
 woodside.material.onBeforeCompile = continued;
 woodside.material.customProgramCacheKey = nextKey;
 assert(registerSharedGeometryShader(woodside.material,prior));
 bank.dispose();
 bank.dispose();
 assert.equal(shore.uniforms.canalFinishEnabled.value,0);
 assert.equal(compile(woodside.material).uniforms.canalFinishEnabled.value,0);
 assert.equal(woodside.material.onBeforeCompile,continued);
 assert.equal(woodside.material.customProgramCacheKey,nextKey);
 assert.equal(joined.material.onBeforeCompile,originals[0].compile);
 assert.equal(joined.material.customProgramCacheKey,originals[0].key);
 atmosphere.dispose();
 scree.dispose();
});

test('reinstalling the canal finish refreshes cached bank and water uniforms without re-compilation', () => {
 const scene = new T.Scene();
 const shore = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 const lagoon = new T.Mesh(shore.geometry,new T.MeshPhysicalMaterial());
 shore.name = 'Joined canal and lagoon banks';
 lagoon.name = 'Lagoon · test';
 scene.add(shore,lagoon);
 const bank = installCanalBankFinish(scene,plan.zones);
 const water = installCanalMarginWater(scene,plan.margins,plan.zones);
 // Retain just the first compile, as the renderer does on a program cache hit.
 const stone = compile(shore.material).uniforms;
 const surface = compile(lagoon.material).uniforms;
 water.update(plan.views[0].x,plan.views[0].z);
 assert.ok(surface.canalMarginCount.value>0);
 bank.dispose();
 water.dispose();
 assert.equal(stone.canalFinishEnabled.value,0);
 assert.equal(surface.canalMarginCount.value,0);
 const zones = plan.zones.slice(1);
 const nextBank = installCanalBankFinish(scene,zones);
 const nextWater = installCanalMarginWater(scene,plan.margins,zones,{realism:true});
 nextWater.update(plan.views[1].x,plan.views[1].z);
 bank.dispose();
 water.dispose();
 assert.equal(stone.canalFinishEnabled.value,1);
 assert.equal(stone.canalFinishZoneCount.value,zones.length);
 assert.equal(surface.canalMarginZoneCount.value,zones.length);
 for (const cells of [stone.canalFinishZones,surface.canalMarginZones]) {
  assert.deepEqual(cells.value[0].toArray(),[zones[0].x,zones[0].z,zones[0].radius]);
 }
 assert.deepEqual(surface.canalMarginEye.value.toArray(),[plan.views[1].x,plan.views[1].z]);
 assert.ok(surface.canalMarginCount.value>0);
 nextBank.dispose();
 nextWater.dispose();
 assert.equal(stone.canalFinishEnabled.value,0);
 assert.equal(surface.canalMarginCount.value,0);
});

test('a material shared with unrelated geometry is left in its original scope', () => {
 const scene = new T.Scene();
 const joined = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial());
 joined.name = 'Joined canal and lagoon banks';
 const unrelated = new T.Mesh(joined.geometry,joined.material);
 const original = joined.material.onBeforeCompile;
 scene.add(joined,unrelated);
 const finish = installCanalBankFinish(scene,plan.zones);
 assert.equal(finish.stats.materials,0);
 assert.equal(joined.material.onBeforeCompile,original);
 finish.dispose();
});

test('emergent pools share one held visual clock and expand bounds within authored clearance', async () => {
 const scene = new T.Scene();
 const previous = scene.onBeforeRender;
 const terrain = new ParkTerrain(map,true);
 const colliders = terrain.boxes.length;
 const surface = registerDisplayedWater(scene,map,terrain);
 const ecology = await addCanalEcology(scene,terrain,plan,{...options,realism:true});
 assert.equal(ecology.stats.rejected.length,0);
 assert.equal(ecology.stats.realism?.emergentPools,4);
 assert.equal(ecology.stats.realism?.maxLocalSway,CANAL_PLANT_MAX_SWAY);
 assert.equal(scene.children.length,8);
 assert.equal(terrain.boxes.length,colliders);
 assert(CANAL_PLANT_MAX_SWAY > 0 && CANAL_PLANT_MAX_SWAY <= .007);

 const uniforms = new Set<T.IUniform<number>>();
 for (const mesh of scene.children as T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>[]) {
  const species = mesh.material.userData.canalFloraSpecies as CanalFloraSpecies;
  const detail = mesh.geometry.userData.detail as 'near'|'far';
  const reference = createCanalFloraModel(species,detail);
  const source = compile(mesh.material);
  const sway = species === 'pickerelweed' || species === 'broadleaf-arrowhead';
  assert.equal(mesh.castShadow,false);
  assert.equal(mesh.receiveShadow,true);
  assert.equal(mesh.customDepthMaterial,undefined);
  assert.equal(mesh.material.transparent,false);
  assert.deepEqual(Object.keys(mesh.geometry.attributes),[...Object.keys(reference.geometry.attributes),'ecologyWeight']);
  const delta = sway ? CANAL_PLANT_MAX_SWAY : 0;
  assert.equal(mesh.geometry.boundingSphere!.radius,reference.geometry.boundingSphere!.radius+delta);
  assert(mesh.geometry.boundingSphere!.center.equals(reference.geometry.boundingSphere!.center));
  assert(mesh.geometry.boundingBox!.equals(reference.geometry.boundingBox!.clone().expandByVector(new T.Vector3(delta,0,delta))));
  assert(reference.bounds.radiusMeters+delta < plan.envelopes[species]);
  if (sway) {
   uniforms.add(source.uniforms.canalPlantTime);
   assert.match(source.vertexShader,/canalPlantOrigin=\(modelMatrix\*instanceMatrix\[3\]\).xyz/);
   assert.match(source.vertexShader,/canalPlantTip=smoothstep\(0\.,\.82,position\.y\)/);
   assert.match(source.vertexShader,/transformed\.xz\+=vec2\(\.8,\.6\)\*\(0\.0065\*canalPlantTip\*sin/);
   assert.match(mesh.material.customProgramCacheKey(),/-sway-v1$/);
  } else {
   assert.equal(source.uniforms.canalPlantTime,undefined);
   assert.equal(digest(source.vertexShader),legacyPlantVertex);
  }
  assert.equal(digest(source.fragmentShader),legacyPlantFragment[detail]);
  reference.material.dispose();
  reference.geometry.dispose();
 }
 assert.equal(uniforms.size,1);
 const [time] = uniforms;
 const camera = new T.PerspectiveCamera();
 const render = (view:number) => {
  const v = plan.views[view];
  camera.position.set(v.x,3.7,v.z);
  camera.lookAt(v.x+Math.sin(v.heading)*8,3.7-Math.tan(v.pitch)*8,v.z+Math.cos(v.heading)*8);
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  scene.onBeforeRender(renderer,scene,camera,{} as T.BufferGeometry,{} as T.Material,{} as T.Group);
 };
 assert.equal(time.value,0);
 surface.prepare(1,0,0,1.2);
 render(0);
 assert.equal(time.value,1.2);
 surface.prepare(2,0,0,32,false,false);
 render(1);
 assert.equal(time.value,1.2);
 surface.prepare(3,0,0,33,true,true);
 render(2);
 assert.equal(time.value,1.2);

 const weather = installWorldWeather(scene,terrain);
 const live = {running:true,reducedMotion:false,quality:'high' as const};
 weather.update(.1,live);
 render(0);
 assert.equal(time.value,.1);
 weather.configure({windSpeed:11,windDirection:1.3});
 weather.update(0,live);
 render(1);
 assert.equal(time.value,.1);
 weather.update(.1,{...live,reducedMotion:true});
 render(2);
 assert.equal(time.value,.1);
 weather.update(.1,{...live,running:false});
 render(0);
 assert.equal(time.value,.1);
 weather.update(.1,live);
 render(1);
 assert.equal(time.value,.2);
 ecology.dispose();
 weather.dispose();
 assert.equal(scene.onBeforeRender,previous);
 assert.equal(scene.children.length,0);
});
