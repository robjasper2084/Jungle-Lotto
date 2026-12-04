import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {createBeachShelf,beachShelfDepth,shorelineAlpha} from './shorelineDepth.ts';
import {addBeachWater,sampleBeachWaterGrid} from './shorelineWater.ts';
import {registerDisplayedWater,newWaterSample,displayedRiverVertex,sampleDisplayedRiver} from './displayedWater.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
test('beach attenuation preserves translucent shallows and stronger depth/grazing-angle absorption',()=>{
 let previous=0;for(let d=0;d<=36;d+=.25){const depth=beachShelfDepth(d),alpha=shorelineAlpha(depth);assert(depth>previous);previous=depth;assert(alpha>=0&&alpha<=1);assert(shorelineAlpha(depth,.25)>=alpha);}
 assert(shorelineAlpha(.12)<.10);assert(shorelineAlpha(5)>.93);assert.equal(beachShelfDepth(-1),.12);
});
test('mapped beach shelf never invents support outside its water mask or mutates source map',()=>{
 const before=JSON.stringify(map),terrain=new ParkTerrain(map),surface=registerDisplayedWater(new T.Scene(),map,terrain),shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 assert.equal(shelf.profiles.length,2);assert.equal(shelf.sample(1949,184),null);assert.equal(shelf.sample(-8000,2000),null);assert.equal(shelf.sample(NaN,1),null);
 const p=shelf.sample(1901,184);assert(p&&p.depth>.7&&p.bedHeight<0);assert.equal(JSON.stringify(map),before);
});
test('real beach materials use one complementary mask, declare depth before use, and avoid the filtered dark rim',()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain),shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const beach=addBeachWater(scene,shelf,()=>new T.MeshPhysicalMaterial());
 const opaque=new T.MeshPhysicalMaterial();beach.patchMaterial(opaque);
 const compile=(m:T.Material)=>{const shader={...T.ShaderLib.physical,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];m.onBeforeCompile(shader,{} as T.WebGLRenderer);return shader;};
 const shader=compile(opaque);assert.match(shader.fragmentShader,/if\(beachDepth.y> .5\)discard/);
 let water=0,bed=0;scene.traverse(o=>{if(!(o instanceof T.Mesh))return;const m=o.material as T.Material,s=compile(m);assert.match(s.fragmentShader,/if\(beachDepth.y< .5\)discard/);
  if(o.name.startsWith('Translucent')){water++;assert(m.transparent);assert(!m.depthWrite);assert.match(s.fragmentShader,/depthAlpha=1.-exp/);}
  else{bed++;assert(s.fragmentShader.indexOf('vec3 beachDepth=')<s.fragmentShader.indexOf('vec3(.19,.085,.035)*beachDepth.x'));}
 });assert.equal(water,2);assert.equal(bed,2);assert(beach.stats.triangles<16000);assert(beach.stats.textureBytes<400000);
 const texture=shader.uniforms.beachMap0.value as T.DataTexture,data=texture.image.data as Uint8Array,w=texture.image.width;
 let shorePairs=0;for(let i=0;i<data.length-4;i+=4){if(i/4%w===w-1)continue;if(data[i+1]!==data[i+5]&&Math.min(data[i+2],data[i+6])<10){assert(Math.abs(data[i]-data[i+4])<14,'Filtered dry-neighbor depth may not jump to a deep-water sentinel');shorePairs++;}}
 assert(shorePairs>20);beach.dispose();opaque.dispose();assert.equal(scene.children.length,0);
});
test('shore contacts reproduce rendered triangle interpolation and restore base river on disposal',()=>{
 const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain),shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const before=surface.sample(1901,184).height,beach=addBeachWater(scene,shelf,()=>new T.MeshPhysicalMaterial());
 const mesh=scene.children.find(o=>o.name==='Translucent beach shelf · 368854132') as T.Mesh;
 const pos=mesh.geometry.attributes.position,idx=mesh.geometry.index!;let checked=0;
 for(let t=0;t<10;t+=.5){const f=surface.prepare(t,1910,175,t);for(let i=0;i<idx.count;i+=39){
  const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)],x=ids.reduce((s,j)=>s+pos.getX(j),0)/3,z=ids.reduce((s,j)=>s+pos.getZ(j),0)/3;
  if(!shelf.sample(x,z))continue;const expected=ids.reduce((s,j)=>s+displayedRiverVertex(pos.getX(j),pos.getZ(j),f),0)/3;
  assert(Math.abs(surface.sample(x,z).height-expected)<.00005);checked++;
 }}assert(checked>200);beach.dispose();const frame=surface.snapshot();assert.equal(surface.sample(1901,184).height,sampleDisplayedRiver(1901,184,frame).height);assert(Number.isFinite(before));
 const flat={...frame,flat:true};assert.equal(sampleBeachWaterGrid(2,2,{minX:0,minZ:0,width:10,height:10,columns:3,rows:3},flat,newWaterSample()).height,0);
});
