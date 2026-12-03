import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addCanalEcology,canalSeason,CANAL_ECOLOGY_LIMITS,installCanalMarginWater,selectCanalEcology} from './canalEcology.ts';
import {makeCanalEcologyPlan} from './canalEcologyPlan.ts';
import {CANAL_FLORA_SPECIES} from './canalFloraModels.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const plan=makeCanalEcologyPlan(map,{'fragrant-water-lily':.341,'yellow-pond-lily':.379,pickerelweed:.381,'broadleaf-arrowhead':.345});
const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader}) as T.WebGLProgramParametersWithUniforms;

test('near and far selections retain one deterministic source planting under independent species budgets',()=>{
 for(const quality of ['smooth','automatic','high'] as const)for(const view of plan.views){
  const selection=selectCanalEcology(plan.plants,quality,view.x,view.z),limits=CANAL_ECOLOGY_LIMITS[quality];
  assert.deepEqual(selection,selectCanalEcology(plan.plants,quality,view.x,view.z));
  for(const species of CANAL_FLORA_SPECIES)for(const level of ['near','far'] as const)assert(selection[level].filter(p=>plan.plants[p.index].species===species).length<=limits.species[species][level]);
  const weights=new Map<number,number>();for(const part of [...selection.near,...selection.far]){assert(part.weight>0&&part.weight<=1);weights.set(part.index,(weights.get(part.index)??0)+part.weight);}
  for(const value of weights.values())assert(Math.abs(value-1)<1e-10,'Source weight must remain complete through its detail transition');
 }
 assert.deepEqual(selectCanalEcology(plan.plants,'high',NaN,0),{near:[],far:[]});
});

test('rendered pools have all four species at reachable summer Guide views, winter hides them, and disposal restores ownership',async()=>{
 const scene=new T.Scene(),previous=scene.onBeforeRender,terrain=new ParkTerrain(map,true),collisionCount=terrain.boxes.length;
 const ecology=await addCanalEcology(scene,terrain,plan,{yieldStartup:false,listenToSeason:false});assert.equal(ecology.stats.rejected.length,0);assert.equal(scene.children.length,8);assert.equal(terrain.boxes.length,collisionCount);
 const meshes=scene.children as T.InstancedMesh[];let geometryDisposals=0,materialDisposals=0;
 for(const mesh of meshes){assert(mesh instanceof T.InstancedMesh);assert.equal(mesh.castShadow,false);assert.equal((mesh.material as T.Material).transparent,false);mesh.geometry.addEventListener('dispose',()=>geometryDisposals++);(mesh.material as T.Material).addEventListener('dispose',()=>materialDisposals++);}
 const camera=new T.PerspectiveCamera(60,1.7,.1,1000),render=()=>{camera.updateMatrixWorld();scene.updateMatrixWorld();scene.onBeforeRender({} as T.WebGLRenderer,scene,camera,{} as T.BufferGeometry,{} as T.Material,{} as T.Group);};
 ecology.setMonth(7);
 for(const v of plan.views){camera.position.set(v.x,3.7,v.z);camera.lookAt(v.x+Math.sin(v.heading)*8,3.7-Math.tan(v.pitch)*8,v.z+Math.cos(v.heading)*8);render();for(const species of CANAL_FLORA_SPECIES)assert(ecology.stats.visible[species]>0,v.name+' lacks '+species);assert(ecology.stats.draws<=8);}
 ecology.setMonth(1);render();assert.equal(ecology.stats.draws,0);assert.equal(ecology.stats.visibleInstances,0);assert.equal(ecology.stats.season.leaves,0);assert(Object.values(ecology.stats.season.flowers).every(n=>n===0));
 ecology.setMonth(7);render();assert(ecology.stats.draws>0);assert(Object.values(ecology.stats.visible).every(n=>n>0));
 camera.position.set(-5000,3,-5000);camera.lookAt(-5001,3,-5001);render();assert.equal(ecology.stats.draws,0);
 ecology.dispose();ecology.dispose();assert.equal(scene.children.length,0);assert.equal(scene.onBeforeRender,previous);assert.equal(geometryDisposals,8);assert.equal(materialDisposals,8);
 assert.deepEqual(canalSeason(NaN),canalSeason(7));
});

test('analytical canal optics are restricted to actual lagoon materials and preserve host waves and atmosphere exactly once',()=>{
 const scene=new T.Scene(),material=new T.MeshPhysicalMaterial({opacity:.76,transparent:true,depthWrite:false}),wave={value:2};
 material.onBeforeCompile=s=>{s.uniforms.originalWave=wave;s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=normalize(normal+vec3(.01,0.,0.));');};
 const lagoon=new T.Mesh(new T.PlaneGeometry(1,1),material);lagoon.name='Lagoon · connected canal';
 const river=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshPhysicalMaterial()),koi=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshPhysicalMaterial());river.name='Detroit River rolling waves';koi.name='Koi pond · clear surface';scene.add(lagoon,river,koi);
 const noise=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1),atmosphere=new WorldAtmosphere(scene,noise);atmosphere.flush();
 const original=material.onBeforeCompile,originalKey=material.customProgramCacheKey,riverCompile=river.material.onBeforeCompile,koiCompile=koi.material.onBeforeCompile,objectCount=scene.children.length;
 const water=installCanalMarginWater(scene,plan.margins,plan.zones);atmosphere.flush();assert.equal(scene.children.length,objectCount);assert.equal(water.stats.extraDraws,0);assert.equal(water.stats.materials,1);assert.equal(material.opacity,.76);assert.equal(material.transparent,true);assert.equal(material.depthWrite,false);assert.equal(river.material.onBeforeCompile,riverCompile);assert.equal(koi.material.onBeforeCompile,koiCompile);
 const source=shader();material.onBeforeCompile(source,{} as T.WebGLRenderer);assert.equal(source.uniforms.originalWave,wave);assert.match(source.fragmentShader,/normal=normalize\(normal\+vec3\(.01/);assert.match(source.fragmentShader,/canalTransmittance=exp/);assert.match(source.fragmentShader,/canalRefracted=/);assert.match(source.fragmentShader,/canalMarginCount>0/);assert.match(source.fragmentShader,/edge<12/);assert.equal(source.vertexShader.split('varying vec3 belleAtmosphereWorld;').length-1,1);assert.equal(source.uniforms.belleCloudTime,atmosphere.uniforms.belleCloudTime);
 water.update(plan.views[0].x,plan.views[0].z);assert(water.stats.activeSegments>0&&water.stats.activeSegments<=12);assert.equal(source.uniforms.canalMarginCount.value,water.stats.activeSegments);
 water.update(-5000,-5000);assert.equal(source.uniforms.canalMarginCount.value,0);water.dispose();assert.equal(material.onBeforeCompile,original);assert.equal(material.customProgramCacheKey,originalKey);
 atmosphere.dispose();noise.dispose();for(const mesh of [lagoon,river,koi]){mesh.geometry.dispose();mesh.material.dispose();}
});
