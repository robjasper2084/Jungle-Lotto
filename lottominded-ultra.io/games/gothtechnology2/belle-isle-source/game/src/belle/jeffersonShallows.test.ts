import {calmSurfaceByRiver,prepareCalmShoal} from './bridgeWaterPrograms.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installJeffersonShallows,validateJeffersonShallows,type JeffersonShallowSite} from './jeffersonShallows.ts';
import type {ParkMap,Point} from './terrain.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';

const ring=(x:number,z:number,s=2):Point[]=>[[x-s,z-s],[x+s,z-s],[x+s,z+s],[x-s,z+s],[x-s,z-s]];
const map={mainland:ring(10000,10000),island:ring(10100,10100),water:[],roads:[],bridge:{a:[10000,10000],b:[10100,10000],length:100,width:26}} as unknown as ParkMap;
const terrain={map,land:()=>false,obstructed:()=>false,bridge:()=>({active:false,t:0,side:100})};
const sites:JeffersonShallowSite[]=[{id:'one',x:10400,z:10400,radius:3}];
function shader(){return {uniforms:{},vertexShader:'#include <begin_vertex>\n#include <project_vertex>',fragmentShader:'#include <clipping_planes_fragment>\n#include <color_fragment>'} as unknown as T.WebGLProgramParametersWithUniforms;}
test('shoal disks use full radius clearance and reject land, overlapping disks and bridge spans',()=>{
 assert.equal(validateJeffersonShallows(terrain,sites).accepted.length,1);
 // A tiny island lies between the perimeter sampling angles; edge distance
 // rejects the entire disk even though its centre and sampled edge are water.
 const islandMap={...map,outerIslets:[{id:'tiny',name:'tiny',points:ring(10401.1,10401.1,.05)}]};
 assert.equal(validateJeffersonShallows({...terrain,map:islandMap},sites).accepted.length,0);
 assert.equal(validateJeffersonShallows({...terrain,land:()=>true},sites).accepted.length,0);
 assert.equal(validateJeffersonShallows(terrain,[...sites,{id:'two',x:10403,z:10400,radius:3}]).accepted.length,1);
 assert.equal(validateJeffersonShallows(terrain,[{id:'bridge',x:10050,z:10004,radius:3}]).accepted.length,0);
 assert.throws(()=>validateJeffersonShallows(terrain,[{...sites[0],waterY:1.05}]),/Invalid/);
 assert.throws(()=>validateJeffersonShallows(terrain,Array.from({length:4},(_,i)=>({...sites[0],id:String(i)}))),/At most/);
});
test('only actual river materials receive spatially bounded cutouts and matching cloned wave uniforms',()=>{
 const scene=new T.Scene(),nearMat=new T.MeshPhysicalMaterial(),farMat=new T.MeshPhysicalMaterial(),unrelated=new T.MeshStandardMaterial(),wave={value:12};
 nearMat.onBeforeCompile=s=>{s.uniforms.existingWave=wave;s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.y+=.1;');};
 const original=nearMat.onBeforeCompile,originalKey=nearMat.customProgramCacheKey;
 const near:T.Mesh=new T.Mesh(new T.PlaneGeometry(1,1),nearMat);near.name='Detroit River rolling waves';
 const far:T.Mesh=new T.Mesh(new T.PlaneGeometry(1,1),farMat);far.name='Detroit River distant water';scene.add(near,far,new T.Mesh(new T.PlaneGeometry(1,1),unrelated));
 const unrelatedHook=unrelated.onBeforeCompile,water=installJeffersonShallows(scene,terrain,sites);assert.equal(water.stats.windows,1);assert.equal(water.stats.maxDraws,2);assert.equal(unrelated.onBeforeCompile,unrelatedHook);
 const host=shader();nearMat.onBeforeCompile(host,{} as T.WebGLRenderer);assert.equal(host.uniforms.existingWave.value,12);assert.match(host.fragmentShader,/distance\(jeffersonShoalWorld/);assert.match(host.fragmentShader,/shoal<3/);
 const patch=scene.getObjectByName('Jefferson transparent water shoals') as T.Mesh,material=patch.material as T.Material;
 assert(material.transparent);assert.equal(material.depthWrite,false);assert.equal(material.depthTest,true);
 const local=shader();material.onBeforeCompile(local,{} as T.WebGLRenderer);assert.equal(local.uniforms.existingWave,host.uniforms.existingWave);assert.match(local.vertexShader,/transformed.y\+=.1/);assert.doesNotMatch(local.fragmentShader,/discard/);assert.match(local.fragmentShader,/shoalFresnel/);
 const normals=patch.geometry.getAttribute('normal');for(let i=0;i<normals.count;i++)assert(normals.getY(i)>=0,'patch must face the sky');
 const bed=scene.getObjectByName('Jefferson underwater shoal beds') as T.Mesh;bed.geometry.computeBoundingBox();assert(bed.geometry.boundingBox!.min.y< -1.3);assert(bed.geometry.boundingBox!.max.y<-.23);
 water.update(10400,10400);assert(patch.visible&&bed.visible);assert.equal(host.uniforms.jeffersonShoalCount.value,1);
 water.update(0,0);assert(!patch.visible&&!bed.visible);assert.equal(host.uniforms.jeffersonShoalCount.value,0);
 const calm=new T.MeshBasicMaterial();calmSurfaceByRiver.set(near,calm);
 const initial=patch.material,preview=prepareCalmShoal.get(patch)!()!;
 assert.equal(patch.material,initial);assert.equal(preview.geometry,patch.geometry);
 assert.equal(preview.parent,null);assert.equal(near.material,nearMat);
 near.material=far.material=calm;water.setQuality();assert.equal(patch.material,preview.material);const calmShader=shader();calm.onBeforeCompile(calmShader,{} as T.WebGLRenderer);assert.match(calmShader.fragmentShader,/discard/);
 assert((patch.material as T.Material).transparent);assert.equal((patch.material as T.Material).depthWrite,false);
 water.dispose();assert.equal(nearMat.onBeforeCompile,original);assert.equal(nearMat.customProgramCacheKey,originalKey);assert.equal(scene.children.length,3);water.dispose();
});
test('late shallow clones preserve exactly one atmosphere composition and upward normals',()=>{
 const scene=new T.Scene(),nearMat=new T.MeshPhysicalMaterial(),farMat=new T.MeshPhysicalMaterial();
 const near:T.Mesh=new T.Mesh(new T.PlaneGeometry(1,1),nearMat);near.name='Detroit River rolling waves';
 const far:T.Mesh=new T.Mesh(new T.PlaneGeometry(1,1),farMat);far.name='Detroit River distant water';scene.add(near,far);
 const noise=new T.DataTexture(new Uint8Array([127,127,127,255]),1,1),atmosphere=new WorldAtmosphere(scene,noise);atmosphere.flush();
 const water=installJeffersonShallows(scene,terrain,sites);atmosphere.flush();
 const patch=scene.getObjectByName('Jefferson transparent water shoals') as T.Mesh,mat=patch.material as T.Material;
 const source={...shader(),vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
 mat.onBeforeCompile(source,{} as T.WebGLRenderer);
 assert.equal(source.vertexShader.split('varying vec3 belleAtmosphereWorld;').length-1,1);
 assert.equal(source.vertexShader.split('varying vec3 jeffersonShoalWorld;').length-1,1);
 assert.equal(mat.customProgramCacheKey().split('belle-height-fog-clouds-v2').length-1,1);
 assert.equal(source.uniforms.belleCloudTime,atmosphere.uniforms.belleCloudTime);
 const normals=patch.geometry.getAttribute('normal');assert(Array.from({length:normals.count},(_,i)=>normals.getY(i)).some(y=>y>.999));
 water.dispose();atmosphere.dispose();noise.dispose();near.geometry.dispose();far.geometry.dispose();nearMat.dispose();farMat.dispose();
});
test('transmitted oblique rays meet a submerged bed and local waves match the original grid topology',()=>{
 const scene=new T.Scene(),nearMaterial=new T.MeshPhysicalMaterial(),farMaterial=new T.MeshPhysicalMaterial(),time={value:3},centre={value:new T.Vector2(10400,10400)};
 nearMaterial.onBeforeCompile=s=>{Object.assign(s.uniforms,{riverTime:time,riverCentre:centre});s.vertexShader='uniform float riverTime;uniform vec2 riverCentre;\n'+s.vertexShader;};
 const near=new T.Mesh(new T.PlaneGeometry(1,1),nearMaterial),far=new T.Mesh(new T.PlaneGeometry(1,1),farMaterial);near.name='Detroit River rolling waves';far.name='Detroit River distant water';scene.add(near,far);
 const water=installJeffersonShallows(scene,terrain,sites),bed=scene.getObjectByName('Jefferson underwater shoal beds') as T.Mesh,patch=scene.getObjectByName('Jefferson transparent water shoals') as T.Mesh;scene.updateMatrixWorld();
 // The old open bed disk missed these oblique rays, exposing a bright sky
 // crescent through the water. Test the actual triangle volume, not a radius
 // approximation or a shader-string assertion for that geometry regression.
 for(let i=0;i<24;i++)for(const radius of [0,1,1.8]){
  const angle=i*Math.PI/12,ray=new T.Raycaster(new T.Vector3(10400+Math.cos(angle)*radius,.18,10400+Math.sin(angle)*radius),new T.Vector3(Math.cos(angle),-.4,Math.sin(angle)).normalize());
  assert(ray.intersectObject(bed).length>0,'Water viewing ray escapes above the bed at angle '+angle);
 }
 const source={...shader(),vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};(patch.material as T.Material).onBeforeCompile(source,{} as T.WebGLRenderer);
 assert.equal(source.uniforms.riverTime,time);assert.equal(source.uniforms.riverCentre,centre);assert.match(source.vertexShader,/float jeffersonGridWave\(vec2 wp\)/);assert.match(source.vertexShader,/shoalCellSize=3\.125000/);assert.match(source.vertexShader,/shoalFrac\.x\+shoalFrac\.y<=1\./);assert.match(source.fragmentShader,/shoalRimOcclusion/);
 const positions=patch.geometry.getAttribute('position');assert(Array.from({length:positions.count},(_,i)=>Math.hypot(positions.getX(i)-10400,positions.getZ(i)-10400)).some(r=>r>3.02));assert.equal(patch.receiveShadow,near.receiveShadow);
 water.dispose();near.geometry.dispose();far.geometry.dispose();nearMaterial.dispose();farMaterial.dispose();
});
