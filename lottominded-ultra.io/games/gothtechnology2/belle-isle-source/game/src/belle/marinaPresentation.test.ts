import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {assignMarinaOwners,installMarinaPresentation,MARINA_BOATS,MARINA_VARIANTS} from './marinaPresentation.ts';
import {getMaritimeDiagnostics} from './maritimePresentation.ts';
import {registerDisplayedWater,sampleWaterPose} from './displayedWater.ts';
import type {ParkMap} from './terrain.ts';

async function marina(){const bytes=readFileSync(new URL('../../public/belle/yacht-club.glb',import.meta.url)),loader=new GLTFLoader();loader.register(()=>({name:'CPU_ONLY_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));return (await loader.parseAsync(Uint8Array.from(bytes).buffer,'')).scene;}

test('actual marina triangles have one safe owner and retain exactly eight draw batches',async()=>{
 const root=await marina(),source=new Map<T.Mesh,{geometry:T.BufferGeometry;material:T.Material|T.Material[]}>();root.traverse(o=>{if(o instanceof T.Mesh&&o.name.includes('moored'))source.set(o,{geometry:o.geometry,material:o.material});});
 const before=root.children.length,p=installMarinaPresentation(root);assert.equal(p.stats.boats,32);assert.equal(p.stats.batches,8);assert.equal(p.stats.riggingFlags,10);assert(p.stats.ownedVertices.every(n=>n>0));assert.equal(root.children.length,before);assert.equal(new Set(MARINA_VARIANTS.map(v=>v.seed)).size,32);assert(MARINA_VARIANTS.every(v=>v.exposure>=.45&&v.exposure<=1&&v.patina>=0&&v.patina<=1));
 for(const [mesh,old]of source){assert.notEqual(mesh.geometry,old.geometry);const g=mesh.geometry,owners=g.getAttribute('marinaOwner'),index=g.index!,position=g.getAttribute('position');assert.equal(owners.count,position.count);for(let i=0;i<index.count;i+=3){const a=owners.getX(index.getX(i));assert.equal(owners.getX(index.getX(i+1)),a);assert.equal(owners.getX(index.getX(i+2)),a);}assert(Array.from(position.array).every(Number.isFinite));}
 const canvas=[...source.keys()].find(mesh=>(mesh.material as T.Material).name==='DYC marine canvas')!,flex=canvas.geometry.getAttribute('marineFlex');assert(Array.from(flex.array).some(v=>v>0));assert(p.stats.extraShadowLights===0);
 p.dispose();for(const [mesh,old]of source){assert.equal(mesh.geometry,old.geometry);assert.equal(mesh.material,old.material);}
});

test('foreign triangles fail ownership instead of borrowing a nearby boat',()=>{
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,0,1],3));assert.throws(()=>assignMarinaOwners(g),/outside/);g.dispose();
 const a=MARINA_BOATS[0],b=MARINA_BOATS[1],cross=new T.BufferGeometry();cross.setAttribute('position',new T.Float32BufferAttribute([a.x,0,a.z,a.x+.1,0,a.z,b.x,0,b.z],3));assert.throws(()=>assignMarinaOwners(cross),/crosses boat owners/);cross.dispose();
});

test('marina batches follow displayed water with pause-stable transforms and restorable hooks',async()=>{
 const root=await marina(),scene=new T.Scene();scene.add(root);const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,surface=registerDisplayedWater(scene,map),presentation=installMarinaPresentation(root),boat=MARINA_BOATS[0];
 surface.prepare(1,boat.x,boat.z,10,true,false);presentation.update();const record=getMaritimeDiagnostics(scene).models.find(m=>m.kind==='marina')!,pose=sampleWaterPose(surface,boat.x,boat.z,boat.heading,boat.length,boat.width);assert(Math.abs((record.heaves as number[])[0]-pose.height)<1e-7);
 const first=JSON.stringify(record.rotations);surface.prepare(2,boat.x,boat.z,10,false,false);presentation.update();assert.equal(JSON.stringify(getMaritimeDiagnostics(scene).models.find(m=>m.kind==='marina')!.rotations),first);
 const meshes:T.Mesh[]=[];root.traverse(o=>{if(o instanceof T.Mesh&&o.name.includes('moored'))meshes.push(o);});for(const mesh of meshes){const material=mesh.material as T.Material,shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader} as Parameters<T.Material['onBeforeCompile']>[0];material.onBeforeCompile(shader,{} as T.WebGLRenderer);assert.match(shader.vertexShader,/marinaRotations\[32\]/);assert.match(shader.vertexShader,/objectNormal=marinaRotate/);if(shader.uniforms.maritimeVariants){assert.equal(shader.uniforms.maritimeVariants.value.length,32);assert.match(shader.vertexShader,/maritimeVariant=maritimeVariants\[int\(marinaOwner\+\.5\)\]/);if(/fiberglass|navy hull|canvas|glazing/.test(material.name))assert(!shader.fragmentShader.includes('float marineRust='));}}
 surface.setQuality('smooth');surface.prepare(3,boat.x,boat.z,11,true,false);presentation.update();const smooth=getMaritimeDiagnostics(scene).models.find(m=>m.kind==='marina')!;assert.equal((smooth.heaves as number[])[0],0);assert.deepEqual((smooth.rotations as number[][])[0],[0,0,0,1]);
 presentation.dispose();assert.equal(getMaritimeDiagnostics(scene).models.length,0);
});
