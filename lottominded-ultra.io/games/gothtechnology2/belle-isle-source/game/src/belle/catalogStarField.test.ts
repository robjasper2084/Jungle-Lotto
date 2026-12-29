import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {CatalogStarField,MAX_STAR_POINT_SIZE,STAR_PROBE_ZERO_MAG_ENERGY,starProbeTexelSolidAngle,type CatalogStarSkyUniforms,type CatalogStarRow} from './catalogStarField.ts';
import {SkyReflections} from './skyReflections.ts';

const rows:readonly CatalogStarRow[]=[
 [1,0,0,0,0,0,0,1,1,1],
 [2,6,0,5,1,1000,0,1,.6,.3],
 [3,12,90,2,null,1000,2000,.6,.7,1]
];
const stamp=Date.parse('2026-12-12T05:00:00Z');
function fixture(catalog=rows){
 const scene=new T.Scene(),canvas=new EventTarget();let queries=0,cap=64,ratio=2,target:T.WebGLRenderTarget|null=null;
 const gl={ALIASED_POINT_SIZE_RANGE:0x846d,getParameter:(parameter:number)=>{assert.equal(parameter,0x846d);queries++;return new Float32Array([1,cap]);}};
 const renderer={domElement:canvas,getContext:()=>gl,getPixelRatio:()=>ratio,getRenderTarget:()=>target} as unknown as T.WebGLRenderer;
 const shared:CatalogStarSkyUniforms={liveCloudOffset:{value:new T.Vector2()},cloudNoise:{value:new T.Texture()},cloudTime:{value:0},coverage:{value:.5},density:{value:1},
  stretch:{value:1},cloudScale:{value:1},overcast:{value:0},volumeRadiance:{value:new T.Texture()},volumeReady:{value:0},
  night:{value:1},moonDirection:{value:new T.Vector3(0,-1,0)},islandPhoto:{value:0}};
 const field=new CatalogStarField(scene,renderer,shared,catalog);
 const render=()=>field.points.onBeforeRender(renderer,scene,new T.PerspectiveCamera(),field.points.geometry,field.points.material,null as any);
 return{scene,renderer,canvas,field,shared,render,get queries(){return queries;},set cap(value:number){cap=value;},set ratio(value:number){ratio=value;},set target(value:T.WebGLRenderTarget|null){target=value;}};
}

test('one catalog draw preserves depth occlusion and never becomes a shadow caster',()=>{
 const f=fixture(),p=f.field.points,m=p.material;
 assert.equal(f.scene.children.length,1);assert.equal(p.geometry.getAttribute('position').count,rows.length);
 assert.equal(p.geometry.drawRange.count,rows.length);assert.equal(p.renderOrder,-99);
 assert.equal(m.depthTest,true);assert.equal(m.depthWrite,false);assert.equal(m.depthFunc,T.LessEqualDepth);
 assert.equal(m.blending,T.AdditiveBlending);assert.equal(m.lights,false);assert.equal(m.fog,false);
 assert.equal(p.castShadow,false);assert.equal(p.receiveShadow,false);assert.equal(p.frustumCulled,false);
 f.shared.night.value=0;f.field.update(stamp,42.34,-82.985,0,false);
 assert.equal(p.visible,true,'Daytime still exposes the same program to scene preparation');
 assert.equal(p.geometry.getAttribute('position').count,rows.length);
 f.field.dispose();
});

test('catalog coordinates, polar proper motion and photometric ratios retain their units',()=>{
 const f=fixture(),g=f.field.points.geometry;
 const p=g.getAttribute('position'),pm=g.getAttribute('properMotion'),flux=g.getAttribute('starFlux'),color=g.getAttribute('starColor');
 assert.deepEqual([p.getX(0),p.getY(0),p.getZ(0)],[1,0,0]);
 assert(Math.abs(p.getX(1))<1e-7&&Math.abs(p.getY(1)-1)<1e-7);
 assert(Math.abs(p.getZ(2)-1)<1e-7);
 const mas=Math.PI/(180*3600*1000);
 assert(Math.abs(pm.getX(1)+1000*mas)<1e-11);
 assert(Math.abs(Math.hypot(pm.getX(2),pm.getY(2),pm.getZ(2))-Math.hypot(1000,2000)*mas)<1e-10);
 for(let i=0;i<rows.length;i++)assert(Math.abs(p.getX(i)*pm.getX(i)+p.getY(i)*pm.getY(i)+p.getZ(i)*pm.getZ(i))<1e-10);
 assert(Math.abs(flux.getX(0)/flux.getX(1)-100)<.00001,'Five magnitudes retain the 100:1 physical flux ratio');
 assert(Math.abs(color.getY(1)-.6)<1e-7,'Offline linear color is not gamma-decoded twice');
 f.field.dispose();
});

test('time, observer, motion and cloud changes reuse all GPU storage and shader versions',()=>{
 const f=fixture(),p=f.field.points,m=p.material,version=m.version;
 const attributes=Object.entries(p.geometry.attributes).map(([name,a])=>({name,attribute:a,array:a.array,copy:Array.from(a.array),version:(a as T.BufferAttribute).version}));
 const elements=f.field.uniforms.equatorialToWorld.value.elements;
 for(let i=0;i<500;i++){
  f.shared.cloudTime.value=i/60;f.shared.volumeReady.value=i%2;
  f.field.update(stamp+i*1000,42.34+i*.000001,-82.985,i/60,i%3===0);
 }
 assert.equal(m.version,version);assert.equal(f.queries,1);assert.equal(f.scene.children.length,1);
 assert.equal(f.field.uniforms.equatorialToWorld.value.elements,elements);
 for(const a of attributes){const current=p.geometry.getAttribute(a.name) as T.BufferAttribute;
  assert.equal(current,a.attribute);assert.equal(current.array,a.array);assert.equal(current.version,a.version);assert.deepEqual(Array.from(current.array),a.copy);
 }
 assert(elements.every(Number.isFinite));f.field.dispose();
});

test('the same finished cloud panorama and lunar position drive the star mask',()=>{
 const f=fixture();
 for(const name of Object.keys(f.shared) as (keyof CatalogStarSkyUniforms)[])assert.equal(f.field.uniforms[name],f.shared[name],name);
 const replacement=new T.Texture();f.shared.volumeRadiance.value=replacement;f.shared.volumeReady.value=1;
 f.shared.moonDirection.value.set(0,1,0);
 assert.equal(f.field.uniforms.volumeRadiance.value,replacement);
 assert.equal(f.field.uniforms.volumeReady.value,1);
 assert.equal(f.field.uniforms.moonDirection.value.y,1);
 f.field.dispose();
});

test('point size is bounded on construction and refreshed only after graphics restoration',()=>{
 const f=fixture();assert.equal(f.field.uniforms.maxStarPointSize.value,MAX_STAR_POINT_SIZE);
 for(let i=0;i<40;i++){f.render();f.field.update(stamp+i*1000,42,-83,i,false);}
 assert.equal(f.queries,1);assert.equal(f.field.uniforms.starPixelRatio.value,2);
 f.ratio=1.25;f.render();assert.equal(f.field.uniforms.starPixelRatio.value,1.25);
 const target=new T.WebGLRenderTarget(32,32);f.target=target;f.render();assert.equal(f.field.uniforms.starPixelRatio.value,1,'Render targets use their physical viewport pixels');
 f.cap=4;f.canvas.dispatchEvent(new Event('webglcontextrestored'));
 assert.equal(f.queries,2);assert.equal(f.field.uniforms.maxStarPointSize.value,4);
 f.cap=NaN;f.canvas.dispatchEvent(new Event('webglcontextrestored'));
 assert.equal(f.field.uniforms.maxStarPointSize.value,1,'Unavailable capabilities have a valid minimum fallback');
 f.field.dispose();target.dispose();
});

test('reduced motion disables scintillation without freezing celestial orientation',()=>{
 const f=fixture();f.field.update(stamp,42.34,-82.985,20,true);
 const before=[...f.field.uniforms.equatorialToWorld.value.elements];
 assert.equal(f.field.uniforms.twinkleEnabled.value,0);
 f.field.update(stamp+3600000,42.34,-82.985,900,true);
 assert.equal(f.field.uniforms.twinkleEnabled.value,0);
 assert.notDeepEqual(f.field.uniforms.equatorialToWorld.value.elements,before);
 f.field.update(stamp+3600000,42.34,-82.985,900,false);
 assert.equal(f.field.uniforms.twinkleEnabled.value,1);f.field.dispose();
});

test('invalid observer data suppresses stars without poisoning cached matrices',()=>{
 const f=fixture();f.field.update(stamp,42,-83,0,false);const before=[...f.field.uniforms.equatorialToWorld.value.elements];
 for(const [time,lat,lon] of [[NaN,42,-83],[stamp,91,-83],[stamp,42,-181],[Infinity,42,-83]]){
  f.field.update(time,lat,lon,NaN,false);assert.equal(f.field.uniforms.starEnabled.value,0);
  assert.deepEqual(f.field.uniforms.equatorialToWorld.value.elements,before);
 }
 f.field.update(stamp,42,-83,0,true,false);assert.equal(f.field.uniforms.starEnabled.value,0);
 f.field.update(stamp,42,-83,0,true);assert.equal(f.field.uniforms.starEnabled.value,1);f.field.dispose();
});

test('dispose removes owned resources once and never releases shared cloud textures',()=>{
 const f=fixture();let geometries=0,materials=0,textures=0;
 f.field.points.geometry.addEventListener('dispose',()=>geometries++);
 f.field.points.material.addEventListener('dispose',()=>materials++);
 f.shared.cloudNoise.value!.addEventListener('dispose',()=>textures++);f.shared.volumeRadiance.value!.addEventListener('dispose',()=>textures++);
 f.field.dispose();f.field.dispose();f.field.update(stamp,42,-83,1,false);
 const queries=f.queries;f.canvas.dispatchEvent(new Event('webglcontextrestored'));
 assert.equal(f.scene.children.length,0);assert.equal(geometries,1);assert.equal(materials,1);assert.equal(textures,0);assert.equal(f.queries,queries);
});

test('malformed or duplicated catalog entries are rejected before scene allocation',()=>{
 const invalid:CatalogStarRow[][]=[[],[rows[0],rows[0]],[[1,24,0,0,0,0,0,1,1,1]],[[1,0,0,7,0,0,0,1,1,1]],[[1,0,0,0,0,0,0,NaN,1,1]],[[1,0,0,0,0,0,0,-1,1,1]]];
 for(const catalog of invalid)assert.throws(()=>fixture(catalog));
});

test('cubemap texel solid angles cover exactly 4pi and account for face-edge distortion',()=>{
 for(const size of [1,32,64,128]){
  let sphere=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)sphere+=6*starProbeTexelSolidAngle(size,x,y);
  assert(Math.abs(sphere-4*Math.PI)<1e-10,`Complete ${size}px sphere has area 4pi`);
 }
 assert(Math.abs(starProbeTexelSolidAngle(1,0,0)-2*Math.PI/3)<1e-12);
 assert(starProbeTexelSolidAngle(64,32,32)>4.5*starProbeTexelSolidAngle(64,0,0),'A face-centre texel subtends more solid angle than a corner');
 assert.throws(()=>starProbeTexelSolidAngle(64,64,0),RangeError);
});

test('fixed angular star energy remains identical across probe resolution and placement',()=>{
 const fluxes=[10**(.4*1.44),1,.1,.01,10**(-.4*6.5)];
 const expected=fluxes.reduce((sum,flux)=>sum+flux*STAR_PROBE_ZERO_MAG_ENERGY,0);
 for(const size of [32,64,128]){
  let integrated=0;
  for(let i=0;i<fluxes.length;i++){
   // Deliberately move between face centre, boundary and corner texels.
   const x=[0,size-1,size/2,1,size/4][i],y=[0,size/2,size-1,size-2,size/4][i];
   const area=starProbeTexelSolidAngle(size,x,y),radiance=fluxes[i]*STAR_PROBE_ZERO_MAG_ENERGY/area;
   integrated+=radiance*area;
  }
  assert(Math.abs(integrated-expected)<1e-15);
 }
 // Negative control: retaining screen flux per texel changes sphere energy with size.
 const old32=60*starProbeTexelSolidAngle(32,16,16),old64=60*starProbeTexelSolidAngle(64,32,32);
 assert(old32/old64>3.9&&old32/old64<4.1);
});

test('probe material owns sizing, shares astrometry and releases no main-view resources',()=>{
 const f=fixture(),skyMaterial=new T.ShaderMaterial({vertexShader:'void main(){}',fragmentShader:'void main(){}'});
 const viewport=new T.Vector4(64,32,32,32);
 f.renderer.getCurrentViewport=(out:T.Vector4)=>out.copy(viewport);
 const reflection=new SkyReflections(f.scene,f.renderer,skyMaterial,f.field.points);
 const probe=(reflection as unknown as {probeStars:T.Points<T.BufferGeometry,T.ShaderMaterial>}).probeStars;
 assert.equal(probe.geometry,f.field.points.geometry);
 for(const key of ['equatorialToWorld','elapsedYears','elapsedSeconds','night','cloudNoise','volumeRadiance','moonDirection'])assert.equal(probe.material.uniforms[key],f.field.uniforms[key as keyof typeof f.field.uniforms]);
 for(const key of ['starProbe','starProbeEnergy','starProbeViewport','starPixelRatio','maxStarPointSize'])assert.notEqual(probe.material.uniforms[key],f.field.uniforms[key as keyof typeof f.field.uniforms]);
 f.field.uniforms.starPixelRatio.value=2.5;const mainViewport=f.field.uniforms.starProbeViewport.value.clone();let mainCallbacks=0;
 f.field.points.onBeforeRender=()=>{mainCallbacks++;};
 probe.onBeforeRender(f.renderer,f.scene,new T.PerspectiveCamera(),probe.geometry,probe.material,null as any);
 assert.equal(mainCallbacks,0);assert.equal(f.field.uniforms.starPixelRatio.value,2.5);assert.equal(f.field.uniforms.starProbe.value,0);
 assert(f.field.uniforms.starProbeViewport.value.equals(mainViewport));assert(probe.material.uniforms.starProbeViewport.value.equals(viewport));
 assert.equal(probe.material.uniforms.starProbe.value,1);assert.equal(probe.material.toneMapped,false);
 let mainGeometry=0,mainMaterial=0,probeMaterial=0;
 f.field.points.geometry.addEventListener('dispose',()=>mainGeometry++);f.field.points.material.addEventListener('dispose',()=>mainMaterial++);probe.material.addEventListener('dispose',()=>probeMaterial++);
 reflection.dispose();reflection.dispose();assert.equal(probeMaterial,1);assert.equal(mainGeometry,0);assert.equal(mainMaterial,0);
 assert.equal(f.field.points.parent,f.scene);f.field.dispose();skyMaterial.dispose();assert.equal(mainGeometry,1);assert.equal(mainMaterial,1);
});

test('station-driven drift feeds the same cloud mask in the catalog and layered sky',async()=>{
 const {livingSkyFragment}=await import('./skyAtmosphere.ts');
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('./islandSky.ts',import.meta.url),'utf8');
 const fragment=source.split('const fragment=`')[1].split('`;')[0];
 const drift='vec2 drift=vec2(cloudTime*.00028,cloudTime*.00011)+liveCloudOffset;';
 const f=fixture();
 assert.ok(livingSkyFragment(fragment).includes(drift));assert.ok(f.field.points.material.fragmentShader.includes(drift));
 f.shared.liveCloudOffset!.value.set(.01,-.01);
 assert.equal(f.field.uniforms.liveCloudOffset.value,f.shared.liveCloudOffset!.value);
 f.field.dispose();
});
