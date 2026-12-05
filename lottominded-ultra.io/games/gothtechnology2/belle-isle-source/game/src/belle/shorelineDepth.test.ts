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
 const shader=compile(opaque);assert.match(shader.fragmentShader,/if\(beachDepth.y> .5\|\|beachDepth.a<.5\)discard/);
 let water=0,bed=0;scene.traverse(o=>{if(!(o instanceof T.Mesh))return;const m=o.material as T.Material,s=compile(m);assert.match(s.fragmentShader,/if\(beachDepth.y< .5\)discard/);
  if(o.name.startsWith('Translucent')){water++;assert(m.transparent);assert(!m.depthWrite);assert.match(s.fragmentShader,/depthAlpha=1.-exp/);}
  else{bed++;assert(s.fragmentShader.indexOf('vec4 beachDepth=')<s.fragmentShader.indexOf('vec3(.19,.085,.035)*beachDepth.x'));}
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

function maskFixture(){
 const scene=new T.Scene(),terrain=new ParkTerrain(map),surface=registerDisplayedWater(scene,map,terrain);
 const shelf=createBeachShelf(map,(x,z)=>surface.datum(x,z)===0&&surface.isWater(x,z));
 const beach=addBeachWater(scene,shelf,()=>new T.MeshPhysicalMaterial()),opaque=new T.MeshPhysicalMaterial();beach.patchMaterial(opaque);
 const shader={...T.ShaderLib.physical,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];opaque.onBeforeCompile(shader,{} as T.WebGLRenderer);
 const patches=shelf.profiles.map((_,i)=>({bounds:shader.uniforms['beachBounds'+i].value as T.Vector4,texture:shader.uniforms['beachMap'+i].value as T.DataTexture}));
 // Independent normalized, clamp-to-edge bilinear lookup of the shipped bytes.
 function sample(x:number,z:number){
  let green=0,alpha=1;
  for(const {bounds:b,texture} of patches){
   const u=(x-b.x)/b.z,v=(z-b.y)/b.w;if(u<0||u>1||v<0||v>1)continue;
   const {width:w,height:h,data}=texture.image as {width:number;height:number;data:Uint8Array};
   const gx=u*w-.5,gz=v*h-.5,ix=Math.floor(gx),iz=Math.floor(gz),fx=gx-ix,fz=gz-iz;
   const channel=(c:number)=>{
    let value=0;for(let dz=0;dz<2;dz++)for(let dx=0;dx<2;dx++){
     const xx=Math.max(0,Math.min(w-1,ix+dx)),zz=Math.max(0,Math.min(h-1,iz+dz));
     value+=data[(zz*w+xx)*4+c]/255*(dx?fx:1-fx)*(dz?fz:1-fz);
    }return value;
   };
   green=Math.max(green,channel(1));alpha=Math.min(alpha,channel(3));
  }return {green,alpha};
 }
 return {scene,terrain,surface,shelf,beach,opaque,patches,sample,dispose(){beach.dispose();opaque.dispose();}};
}

test('native dry-sand coverage preserves current wave contacts while suppressing opaque river fragments',()=>{
 const f=maskFixture();
 try{
  const points=[[1925.3770351944697,175.95793196819056],[1925.5512669826173,175.28208493703244],[1925.5547778444031,175.2836349564003]];
  for(const [x,z] of points){assert(!f.surface.isWater(x,z));assert.equal(f.shelf.sample(x,z),null);const m=f.sample(x,z);assert(m.green<=.5&&m.alpha<.5);}
  // The original native crest is historical evidence: the shared wave field
  // now evolves differently. The mask must preserve its current triangle
  // interpolation, including the old coordinate/time, rather than pinning an
  // obsolete phase or searching for a new crest that happens to pass.
  for(const time of [0,11,50.15,90])for(const [x,z] of points){
   const frame=f.surface.prepare(time,x,z,time);
   assert.deepEqual(f.surface.sample(x,z,newWaterSample()),sampleDisplayedRiver(x,z,frame,newWaterSample()));
  }
  assert.equal(f.beach.stats.patches,2);assert.equal(f.scene.children.length,4);
  for(const {texture} of f.patches){const data=texture.image.data as Uint8Array;for(let i=0;i<data.length;i+=4)assert(data[i+1]<=data[i+3],'Original shelf coverage must remain inside retained water coverage');}
 }finally{f.dispose();}
});

test('filtered mask preserves real river at shoreline corners and beyond both beach endpoints',()=>{
 const f=maskFixture();
 try{
  // A raw 0/1 water mask incorrectly removes these wet samples: the existing
  // green shelf coverage is below .5, so no transparent shelf can fill a hole.
  const points=[[1926.377035194,167.657931968],[1749.417949192,392.25],[3766.36495614,-251.685305556],[3802.610038053,-261.880871557]];
  for(const [x,z] of points){assert(f.surface.isWater(x,z));const m=f.sample(x,z);assert(m.green<=.5);assert(Math.abs(m.alpha-1)<1e-12,'Valid opaque water must remain covered');}
  // Outside active patch bounds the original river is untouched.
  assert.deepEqual(f.sample(-8000,2000),{green:0,alpha:1});
 }finally{f.dispose();}
});

test('full bilinear-footprint guard retains wet coast samples while keeping the original geometry and texture budget',()=>{
 const f=maskFixture();let wet=0,dry=0;
 try{
  for(const {bounds:b,texture} of f.patches){
   const radius=Math.hypot(b.z/texture.image.width,b.w/texture.image.height);
   for(let i=0;i<map.island.length;i++){
    const a=map.island[i],c=map.island[(i+1)%map.island.length],dx=c[0]-a[0],dz=c[1]-a[1],length=Math.hypot(dx,dz);if(length<.001)continue;
    if(Math.max(a[0],c[0])<b.x-radius||Math.min(a[0],c[0])>b.x+b.z+radius||Math.max(a[1],c[1])<b.y-radius||Math.min(a[1],c[1])>b.y+b.w+radius)continue;
    for(const t of [0,.125,.25,.5,.75,.875,1])for(const offset of [-3,-1.5,-.75,-.25,-.05,.05,.25,.75,1.5,3]){
     const x=a[0]+dx*t-dz/length*offset,z=a[1]+dz*t+dx/length*offset;
     if(x<b.x||x>b.x+b.z||z<b.y||z>b.y+b.w)continue;
     if(f.surface.datum(x,z)===0&&f.surface.isWater(x,z)){assert(Math.abs(f.sample(x,z).alpha-1)<1e-12);wet++;}
     else if(f.shelf.drySand(x,z,radius))dry++;
    }
   }
  }
  assert(wet>500&&dry>20);assert(f.beach.stats.triangles<16000);assert(f.beach.stats.textureBytes<400000);
  assert.match(f.opaque.customProgramCacheKey(),/-beach-depth-v2-opaque-2$/);
 }finally{f.dispose();}
});
