import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createWater} from './water.ts';
import {createWater as createPreviewWater} from './waterPreview.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';
import {DETROIT_RIVER_IOR,DETROIT_RIVER_F0,createDetroitRiverProfile,updateDetroitRiverProfile,riverFresnel,riverTransmittance,getDetroitRiverEnvironment,updateDetroitRiverEnvironment,setDetroitRiverLighting,updateDetroitRiverPresentation} from './detroitRiverEnvironment.ts';
import {attachDetroitRiverSurface,nearestDetroitPier} from './detroitRiverSurface.ts';
import {riverPreparationBudget} from './detroitRiverPreparation.ts';
import {installWorldWeather} from './worldWeather.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';

const bridge={a:[0,0] as [number,number],b:[0,700] as [number,number],length:700,width:26,arches:19};
function fixture(enabled:boolean,optics=false,weather=false,preview=false){
 const scene=new T.Scene();
 const map={island:[[400,400],[500,400],[500,500],[400,500],[400,400]],mainland:[],water:[],outerIslets:[],bridge} as unknown as ParkMap;
 const terrain={land:()=>false} as unknown as ParkTerrain;
 if(weather)installWorldWeather(scene,terrain);
 const renderer={capabilities:{getMaxAnisotropy:()=>1}} as unknown as T.WebGLRenderer;
 const water=preview?createPreviewWater(scene,renderer,map,terrain,()=>new T.PlaneGeometry(1,1),{riverRealism:enabled}):createWater(scene,renderer,map,terrain,()=>new T.PlaneGeometry(1,1),optics,enabled);
 const near=scene.getObjectByName('Detroit River rolling waves') as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
 const far=scene.getObjectByName('Detroit River distant water') as typeof near;
 const compile=(material:T.Material)=>{
  const shader={vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);return shader;
 };
 return{scene,map,water,near,far,compile};
}

test('air-water dielectric Fresnel reaches the physical endpoints monotonically',()=>{
 assert.equal(DETROIT_RIVER_IOR,1.333);assert(Math.abs(DETROIT_RIVER_F0-.02037318784)<1e-9);
 assert.equal(riverFresnel(0),1);assert.equal(riverFresnel(1),DETROIT_RIVER_F0);
 assert(riverFresnel(.2)>riverFresnel(.6));assert(riverFresnel(.6)>riverFresnel(1));
 assert.equal(riverFresnel(-1),1);assert.equal(riverFresnel(2),DETROIT_RIVER_F0);
});

test('sediment extinction is bounded, wavelength-dependent and increases with distance and turbidity',()=>{
 const clear=createDetroitRiverProfile(),murky=createDetroitRiverProfile();updateDetroitRiverProfile(murky,{rain:1,wetness:1});
 assert.deepEqual(riverTransmittance(clear,0),[1,1,1]);
 const near=riverTransmittance(clear,1),far=riverTransmittance(clear,5),silt=riverTransmittance(murky,5);
 for(let i=0;i<3;i++){assert(near[i]>far[i]);assert(far[i]>silt[i]);assert(silt[i]>0&&near[i]<1);}
 assert(far[1]>far[0]&&far[1]>far[2],'green travels farther than red/blue in this authored sediment profile');
 const arrays=[clear.absorption,clear.scattering,clear.scatterColor,clear.deepColor,clear.foamColor];
 assert.equal(updateDetroitRiverProfile(clear,{rain:NaN,wetness:Infinity,night:-Infinity},NaN),clear);
 assert.deepEqual([clear.absorption,clear.scattering,clear.scatterColor,clear.deepColor,clear.foamColor],arrays);
 arrays.forEach((value,i)=>assert.equal(value,[clear.absorption,clear.scattering,clear.scatterColor,clear.deepColor,clear.foamColor][i]));
 assert(Object.values(clear).flat().every(Number.isFinite));
 updateDetroitRiverProfile(clear,{night:1});assert.equal(clear.sunlight,0);
});

test('real sky lighting controls the shared river sunlight without cross-scene state',()=>{
 const a=new T.Scene(),b=new T.Scene(),env=getDetroitRiverEnvironment(a);
 assert.equal(env.profile.sunlight,0);assert.notEqual(env,getDetroitRiverEnvironment(b));
 setDetroitRiverLighting(a,.8,new T.Vector3(.4,.8,.2),.7);updateDetroitRiverEnvironment(a,{rain:0,night:0});
 assert.equal(env.profile.sunlight,.7);assert.equal(env.light,.8);
 updateDetroitRiverEnvironment(a,{rain:1});assert(env.profile.sunlight<.13);
 setDetroitRiverLighting(a,.2,new T.Vector3(0,-1,0),1);updateDetroitRiverEnvironment(a);assert.equal(env.profile.sunlight,0);
 assert.equal(getDetroitRiverEnvironment(b).directSun,0);
});

test('nearest bridge support is mapped and bounded without scanning all piers',()=>{
 const a=nearestDetroitPier({bridge},0,700*3/19);assert(a);assert.equal(a.index,3);assert.equal(a.x,0);assert.equal(a.z,700*3/19);
 assert.equal(nearestDetroitPier({bridge},100,350),null);assert.equal(nearestDetroitPier({bridge},0,-20),null);
 assert.equal(nearestDetroitPier({bridge},0,750),null);assert.equal(nearestDetroitPier({bridge},NaN,20),null);
 assert.equal(nearestDetroitPier({bridge:{...bridge,arches:1}},0,350),null);
});

test('feature off retains the original water shader, IOR and material cache identity',()=>{
 const f=fixture(false),before=f.compile(f.near.material),key=f.near.material.customProgramCacheKey(),ior=f.near.material.ior;
 attachDetroitRiverSurface(f.scene,f.near.material,f.map,false);
 const after=f.compile(f.near.material);assert.equal(after.vertexShader,before.vertexShader);assert.equal(after.fragmentShader,before.fragmentShader);
 assert.equal(f.near.material.customProgramCacheKey(),key);assert.equal(f.near.material.ior,ior);
 assert(!after.fragmentShader.includes('detroitPierBoil'));
});

test('near/far share one composed program and uniforms with original vertices, masks and reflection hooks',()=>{
 for(const optics of [false,true])for(const weather of [false,true]){
  const f=fixture(true,optics,weather),baseline=fixture(false,optics,weather),near=f.compile(f.near.material),far=f.compile(f.far.material);
  assert.equal(near.vertexShader,baseline.compile(baseline.near.material).vertexShader,'displayed surface and boat displacement stay identical');
  assert.equal(near.vertexShader,far.vertexShader);assert.equal(near.fragmentShader,far.fragmentShader);
  assert.equal(f.near.material.customProgramCacheKey(),f.far.material.customProgramCacheKey());
  assert.equal(f.near.material.ior,1.333);assert.equal(f.near.material.metalness,0);
  assert.equal(near.uniforms.detroitCurrent.value,far.uniforms.detroitCurrent.value);
  assert.deepEqual(near.uniforms.detroitBridgeSpan.value.toArray(),[700/19,19]);
  assert.equal(near.uniforms.detroitAbsorption.value,getDetroitRiverEnvironment(f.scene).profile.absorption);
  assert(near.fragmentShader.includes('detroitLocalBoil.xy'));assert(near.fragmentShader.includes('fwidth(detroitCapA)'));
  assert(near.fragmentShader.includes('detroitDry'));assert(near.fragmentShader.includes('acrossLamp'));
  if(optics){assert(near.fragmentShader.includes('biMirror'));assert(near.fragmentShader.includes('env*.56,f'));assert(near.fragmentShader.includes('glint*detroitDirectSun'));}
  if(weather)assert(near.fragmentShader.includes('belleRainRipple'));
  const samplers=(text:string)=>(text.match(/uniform sampler2D/g)??[]).length;
  assert.equal(samplers(near.fragmentShader),samplers(baseline.compile(baseline.near.material).fragmentShader));
  assert.deepEqual(f.near.geometry.attributes.position.array,baseline.near.geometry.attributes.position.array);
  assert.equal(f.scene.children.length,baseline.scene.children.length,'no additional scene submissions');
  const key=f.near.material.customProgramCacheKey();attachDetroitRiverSurface(f.scene,f.near.material,f.map,true);assert.equal(f.near.material.customProgramCacheKey(),key);
 }
});

test('river positions use one interpolator only for the identical unbatched transforms',()=>{
 const declarations=['varying vec2 detroitXZ;','varying vec3 biP;','varying vec3 riverWorld;'];
 for(const weather of [false,true])for(const preview of [false,true]){
  const f=fixture(true,true,weather,preview);
  const atmosphere=new WorldAtmosphere(f.scene,new T.Texture());atmosphere.flush();
  for(const mesh of [f.near,f.far]){
   const compile=(instancing:boolean,batching:boolean,custom=false)=>{
    const shader={vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader,
     uniforms:{},instancing,batching} as Parameters<T.Material['onBeforeCompile']>[0];
    if(custom)shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','transformed.x+=1.;\n#include <worldpos_vertex>');
    mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);return shader;
   };
   const original=f.compile(mesh.material),plain=compile(false,false);
   for(const token of declarations){
    for(const pass of [original,compile(true,false),compile(false,true),compile(false,false,true)]){
     assert(pass.vertexShader.includes(token));assert(pass.fragmentShader.includes(token));
    }
    assert(!plain.vertexShader.includes(token));assert(!plain.fragmentShader.includes(token));
   }
   assert.equal(plain.vertexShader.split('belleAtmosphereWorld=(modelMatrix*belleWorld).xyz;').length,2);
   const aliases='#define detroitXZ belleAtmosphereWorld.xz\n#define biP belleAtmosphereWorld\n#define riverWorld belleAtmosphereWorld\n';
   assert(plain.fragmentShader.includes(aliases));
   assert.equal(plain.fragmentShader.replace(aliases,''),declarations.reduce((s,d)=>s.replace(d,''),original.fragmentShader),
    'all mask, cabin, lighting, weather, reflection and wave expressions remain identical');
   assert.deepEqual(Object.keys(plain.uniforms),Object.keys(original.uniforms));
   assert.equal(plain.vertexShader.slice(plain.vertexShader.indexOf('#define STANDARD'),plain.vertexShader.indexOf('#include <project_vertex>')),
    original.vertexShader.slice(original.vertexShader.indexOf('#define STANDARD'),original.vertexShader.indexOf('#include <project_vertex>')));
  }
  atmosphere.dispose();
 }
});

test('river optics share bank and range inputs and keep both bridge rays',()=>{
 for(const preview of [false,true])for(const weather of [false,true]){
  const water=fixture(true,true,weather,preview);
  for(const mesh of [water.near,water.far]){
   const f=water.compile(mesh.material).fragmentShader;
   const once=(part:string)=>{
    assert.equal(f.split(part).length,2,part);
    return f.indexOf(part);
   };
   once('bankBI(biP.xz)');
   const bank=once('float bankMixBI=bankBI(biP.xz);');
   assert(bank<once('vec3(.035,.111,.072),bankMixBI)'));
   const range=once('float rangeBI=distance(cameraPosition,biP);');
   assert(range<once('smoothstep(1200.,5200.,rangeBI)'));
   assert(range<once('smoothstep(380.,970.,rangeBI)'));
   const outward=once('if(p.y<=1.&&((y>13.&&dy>=0.)||(y< -13.&&dy<=0.)))return 0.;');
   assert(outward<once('if(abs(dy)>.0001)'));
    const gap=once('vec2 gap=vec2(abs(x-350.)-351.,abs(y)-14.);');
    const reject=once('if(any(greaterThan(gap*v.y,abs(vec2(dx,dy))*(11.-p.y))))return 0.;');
    assert(outward<gap&&gap<reject&&reject<f.indexOf('if(abs(dy)>.0001)'));
   once('float reflection=covered(biP,reflect(toPixel,nBridge));');
   once('float shadow=covered(biP,biSun);');
   once('texture2D(biMirror,clamp(st,.001,.999))');
  }
 }
});

test('the padded span test retains all rays into a face or the iterated underside',()=>{
 // Aim from both banks and beyond both ends. Include the exact footprint
 // edges, parallel lanes and grazing hits on the highest part of a rail.
 for(const h of [-2,0,1])for(const x of [-650,-1,0,350,699.831,701,1350])
 for(const y of [-650,-14,-12.2,0,12.2,14,650])for(const u of [0,350,699.831])
 for(const v of [-12.7,-12.2,0,12.2,12.7])for(const top of [1.66,7.9,9.66,10.58]){
  const dx=u-x,dy=v-y,rise=top-h;
  assert((Math.abs(x-350)-351)*rise<=Math.abs(dx)*(11-h));
  assert((Math.abs(y)-14)*rise<=Math.abs(dy)*(11-h));
 }
});

test('preview river combines rolling sky and bridge reflections with current and pier ripples',()=>{
 const f=fixture(true,false,false,true),base=fixture(false,false,false,true);
 const near=f.compile(f.near.material),far=f.compile(f.far.material);
 for(const marker of ['vec2 swellSlope','swellBI','biMirror','tintBI(bankMixBI)','detroitPierBoil','glint*detroitDirectSun']){
  assert(near.fragmentShader.includes(marker),marker);
  assert(far.fragmentShader.includes(marker),marker);
 }
 assert(!base.compile(base.near.material).fragmentShader.includes('swellBI'));
 assert.deepEqual(f.near.geometry.attributes.position.array,base.near.geometry.attributes.position.array);
});

test('preview open-water bed uses the authored depth and only draws below the river surface',()=>{
 const f=fixture(true,false,false,true),camera=new T.PerspectiveCamera();
 const floor=f.scene.getObjectByName('Swimming riverbed')!;
 assert(floor&&!floor.visible);
 assert(!fixture(false,false,false,true).scene.getObjectByName('Swimming riverbed'));
 camera.position.set(10,-1,37);f.water.update(1,camera);
 assert(floor.visible);assert.deepEqual(floor.position.toArray(),[10,-5.52,37]);
 camera.position.y=.5;f.water.update(2,camera);
 assert(!floor.visible);
});

test('weather and quality updates reuse uniforms and preserve existing wave clocks',()=>{
 const f=fixture(true),shader=f.compile(f.near.material),camera=new T.PerspectiveCamera();camera.position.set(10,2,10);
 const current=shader.uniforms.detroitCurrent.value,absorption=shader.uniforms.detroitAbsorption.value;
 setDetroitRiverLighting(f.scene,.9,new T.Vector3(0,1,0),.8);f.water.setLighting(new T.Color(1,1,1),.9,new T.Vector3(0,1,0),.8);f.water.update(3,camera);
 assert.equal(shader.uniforms.detroitDirectSun.value,.8);assert.equal(shader.uniforms.riverTime.value,3);
 f.water.setQuality('smooth');assert.equal(f.near.material,f.far.material);
 f.water.setQuality('high');f.water.update(8,camera);
 assert.equal(f.compile(f.near.material).uniforms.detroitCurrent.value,current);assert.equal(shader.uniforms.detroitAbsorption.value,absorption);
 assert.equal(shader.uniforms.riverTime.value,8);
});

test('both live water entry points freeze shared detail under reduced motion without weather installed',()=>{
 for(const preview of [false,true]){
  const f=fixture(true,false,false,preview),camera=new T.PerspectiveCamera();camera.position.set(8,2,0);
  const shader=f.compile(f.near.material),far=f.compile(f.far.material);
  assert.equal(shader.fragmentShader,far.fragmentShader);assert(shader.fragmentShader.includes('detroitPierBoil'));
  updateDetroitRiverPresentation(f.scene,3,false,true);f.water.update(3,camera);assert.equal(shader.uniforms.riverTime.value,3);
  updateDetroitRiverPresentation(f.scene,4,true,true);f.water.update(4,camera);assert.equal(shader.uniforms.riverTime.value,3);
  camera.position.x=10;updateDetroitRiverPresentation(f.scene,5,true,true);f.water.update(5,camera);assert.equal(shader.uniforms.riverTime.value,3);
  updateDetroitRiverPresentation(f.scene,6,false,false);f.water.update(6,camera);assert.equal(shader.uniforms.riverTime.value,3);
  updateDetroitRiverPresentation(f.scene,6.05,false,true);f.water.update(6.05,camera);assert(Math.abs(shader.uniforms.riverTime.value-3.05)<1e-8);
  const foam=f.scene.getObjectByName('Moving shoreline foam') as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  assert(foam.material.fragmentShader.includes('detroitFoamColor'));
  assert.equal(foam.material.uniforms.detroitFoamTint.value,getDetroitRiverEnvironment(f.scene).profile.foamColor);
 }
});

test('post preparation cannot extend the original hard deadline or accept expired work',()=>{
 assert.equal(riverPreparationBudget(100,100),45_000);
 assert.equal(riverPreparationBudget(100,40_100),25_000);
 assert.equal(riverPreparationBudget(100,89_100),500);
 assert.throws(()=>riverPreparationBudget(100,90_100),/deadline expired/);
 assert.throws(()=>riverPreparationBudget(100,Infinity),/deadline expired/);
});

test('Detroit wake normals stop after the final powered slot and preserve the four-slot body',()=>{
 for(const preview of [false,true])for(const weather of [false,true]){
  const f=fixture(true,true,weather,preview),base=fixture(false,true,weather,preview);
  const near=f.compile(f.near.material),far=f.compile(f.far.material),source=base.compile(base.near.material);
  const block=(text:string)=>text.slice(text.indexOf('vec4 origin=shipWake[j]'),text.indexOf('envelope*.10;}}')+'envelope*.10;}}'.length);
  assert(block(source.fragmentShader).includes('shape.z>0.'));
  for(const pass of [near,far]){
   assert.equal(pass.uniforms.detroitShipSlots.value,0);
   assert(pass.fragmentShader.includes('uniform int detroitShipSlots;'));
   assert(pass.fragmentShader.includes('for(int j=0;j<detroitShipSlots;j++)'));
   assert.equal(block(pass.fragmentShader),block(source.fragmentShader));
  }
  assert.equal(source.uniforms.detroitShipSlots,undefined);
  const slots=Array.from({length:5},(_,i)=>({x:i,z:7-i,dx:.6,dz:.8,length:5+i,width:2+i,power:1}));
  for(let mask=15;mask>=0;mask--){
   const live=slots.map((w,i)=>({...w,power:(mask&(1<<i)) ? .25 : 0}));
   f.water.setShipWakes(live);
   const count=32-Math.clz32(mask);
   for(const pass of [near,far]){
    assert.equal(pass.uniforms.detroitShipSlots.value,count);
    for(let i=0;i<4;i++){
     const w=live[i];
     assert.deepEqual(pass.uniforms.shipWake.value[i].toArray(),[w.x,w.z,w.dx,w.dz]);
     assert.deepEqual(pass.uniforms.shipShape.value[i].toArray(),[w.length,w.width,w.power,0]);
    }
   }
  }
  f.water.setShipWakes(slots);
  assert.equal(near.uniforms.detroitShipSlots.value,4);
  f.water.setShipWakes(slots.slice(0,1));
  assert.equal(far.uniforms.detroitShipSlots.value,1);
  f.water.setShipWakes([]);
  assert.equal(near.uniforms.detroitShipSlots.value,0);
  assert.equal(far.uniforms.detroitShipSlots.value,0);
 }
});
