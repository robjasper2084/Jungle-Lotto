import test from 'node:test';import assert from 'node:assert/strict';import * as T from 'three';
import {WorldAtmosphere} from './worldAtmosphere.ts';import {SkyReflections} from './skyReflections.ts';import {SkyAircraft} from './skyAircraft.ts';
import {physicalLighting} from './physicalLighting.ts';
import {installRiderPresentation,presentRider} from '../../runtime/elmwood-source/src/detroit/riding/riderPresentation.ts';
import type {RiderMotionTarget} from '../../runtime/elmwood-source/src/detroit/riding/riderMotion.ts';
import type {RidePose} from '@digital-static/ridecore';
function materialShader(){return {vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];}
test('base scattering shares one view sample while clearcoat, anisotropy and mixed metals retain their paths',()=>{
 const fragment=physicalLighting(T.ShaderLib.physical.fragmentShader);
 assert.equal(physicalLighting(fragment),fragment);
 assert.equal(physicalLighting(T.ShaderLib.basic.fragmentShader),T.ShaderLib.basic.fragmentShader);
 assert.equal((fragment.match(/belleViewDFG=textureLod/g)||[]).length,1);
 assert.match(fragment,/vec2 dfgV = belleViewDFG/);
 assert.match(fragment,/vec2 fab = belleViewDFG/);
 assert.match(fragment,/EnvironmentBRDF\([^}]+texture2D\( dfgLUT/);
 assert.equal((fragment.match(/if \(material.metalness != 0.0\) computeMultiscattering/g)||[]).length,2);
 assert.match(fragment,/#ifndef USE_CLEARCOAT\s+if \(dotNL == 0.0\) return;/);
 assert.match(fragment,/if \(material.roughness == 1.0\) radiance \+= iblIrradiance/);
 assert.match(fragment,/radiance \+= getIBLAnisotropyRadiance/);
 assert.match(fragment,/clearcoatRadiance \+= getIBLRadiance/);
});
test('actual Three standard shader composition preserves earlier material work',()=>{
 const scene=new T.Scene(),m=new T.MeshStandardMaterial();m.onBeforeCompile=s=>{s.fragmentShader='// earlier material\n'+s.fragmentShader;};m.customProgramCacheKey=()=> 'original';
 scene.add(new T.Mesh(new T.BoxGeometry(),m));const a=new WorldAtmosphere(scene,new T.Texture());a.flush();const s=materialShader();m.onBeforeCompile(s,{} as T.WebGLRenderer);
 assert.match(s.fragmentShader,/earlier material/);assert.match(s.fragmentShader,/directLight.color\*=belleCloudShade/);assert.match(s.fragmentShader,/belleDensity/);assert.ok(m.customProgramCacheKey().startsWith('original'));
 a.flush();const t=materialShader();m.onBeforeCompile(t,{} as T.WebGLRenderer);assert.equal((t.vertexShader.match(/varying vec3 belleAtmosphereWorld;/g)||[]).length,1);
 a.dispose();assert.equal(m.customProgramCacheKey(),'original');
});
test('added actors acquire local wind materials and matching shadow deformation',async()=>{
 const scene=new T.Scene(),a=new WorldAtmosphere(scene,new T.Texture()),original=new T.MeshStandardMaterial({name:'cloth'}),mesh=new T.Mesh(new T.BoxGeometry(),original);mesh.name='Hero_Dreadlocks';scene.add(mesh);await Promise.resolve();
 assert.notEqual(mesh.material,original);assert.equal(a.stats.windMeshes,1);assert.ok(mesh.customDepthMaterial&&mesh.customDistanceMaterial);
 const s=materialShader();(mesh.material as T.Material).onBeforeCompile(s,{} as T.WebGLRenderer);assert.match(s.vertexShader,/belleWindRange/);
 const depth={vertexShader:T.ShaderLib.depth.vertexShader,fragmentShader:T.ShaderLib.depth.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];mesh.customDepthMaterial!.onBeforeCompile(depth,{} as T.WebGLRenderer);assert.match(depth.vertexShader,/belleWindRange/);
 a.update(2,new T.Vector3(0,1,0),.6,1,.1,'high',true,false);assert.equal(s.uniforms.belleWindAmount.value,0);
 a.dispose();assert.equal(mesh.material,original);assert.equal(mesh.customDepthMaterial,undefined);
});
test('rigid meshes and pre-existing custom shadow contracts are not replaced',()=>{
 const scene=new T.Scene(),m=new T.MeshStandardMaterial(),mesh=new T.Mesh(new T.BoxGeometry(),m);mesh.name='Hero_Body';mesh.customDepthMaterial=new T.MeshDepthMaterial();scene.add(mesh);const a=new WorldAtmosphere(scene,new T.Texture());a.flush();assert.equal(mesh.material,m);assert.equal(a.stats.windMeshes,0);a.dispose();
});
test('rider presentation cleanup supports nested applications and out-of-order disposal',()=>{
 const t={pitch:1} as RiderMotionTarget,p={} as RidePose;const a=installRiderPresentation(m=>m.pitch=2),b=installRiderPresentation(m=>m.pitch=3);a();presentRider(t,p);assert.equal(t.pitch,3);b();t.pitch=1;presentRider(t,p);assert.equal(t.pitch,1);b();
});
test('aircraft uses bounded geometry and hides with its quality/comfort switch',()=>{
 const scene=new T.Scene(),aircraft=new SkyAircraft(scene);aircraft.update(80,1,true);assert.equal(scene.children[0].visible,true);aircraft.update(80,1,false);assert.equal(scene.children[0].visible,false);aircraft.dispose();assert.equal(scene.children.length,0);
});
test('reflection source is isolated and restores render state even on a failure',()=>{
 const listeners=new Map<string,unknown>(),scene=new T.Scene(),fallback=new T.Texture();scene.environment=fallback;const target=new T.WebGLRenderTarget();let actual:T.WebGLRenderTarget|null=target,restored=false;
 const renderer={xr:{enabled:true,isPresenting:false},toneMapping:T.ACESFilmicToneMapping,autoClear:false,
  domElement:{addEventListener:(n:string,f:unknown)=>listeners.set(n,f),removeEventListener:(n:string)=>listeners.delete(n)},getContext:()=>({isContextLost:()=>false}),getRenderTarget:()=>actual,getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>0,
  getViewport:(v:T.Vector4)=>v.set(0,0,640,480),getScissor:(v:T.Vector4)=>v.set(1,2,3,4),getScissorTest:()=>true,getClearColor:(c:T.Color)=>c.set('#123456'),getClearAlpha:()=>.5,
  setRenderTarget:(t:T.WebGLRenderTarget|null)=>{actual=t;restored=t===target;},setViewport:()=>{},setScissor:()=>{},setScissorTest:()=>{},setClearColor:()=>{}} as unknown as T.WebGLRenderer;
 const sky=new T.ShaderMaterial({vertexShader:'void main(){}',fragmentShader:'void main(){}'}),r=new SkyReflections(scene,renderer,sky);
 const internals=r as unknown as {generator:{fromScene:()=>T.WebGLRenderTarget;dispose:()=>void}};internals.generator.fromScene=()=>{actual=null;throw Error('simulated renderer failure');};internals.generator.dispose=()=>{};
 const warn=console.warn;console.warn=()=>{};try{r.prepare(3,12,.6,'automatic');}finally{console.warn=warn;}
 assert.ok(restored);assert.equal(scene.environment,fallback);assert.equal(renderer.xr.enabled,true);assert.equal(r.stats.disabled,true);r.dispose();assert.equal(listeners.size,0);
});

test('real reflection controller primes once, protects startup and rejects unstable refreshes',(t)=>{
 let now=0;t.mock.method(performance,'now',()=>now);
 const listeners=new Map<string,unknown>(),scene=new T.Scene(),fallback=new T.Texture();scene.environment=fallback;
 const target=new T.WebGLRenderTarget();let actual:T.WebGLRenderTarget|null=target,restores=0,captures=0,disposed=0;
 const renderer={xr:{enabled:true,isPresenting:false},toneMapping:T.ACESFilmicToneMapping,autoClear:false,
  domElement:{addEventListener:(n:string,f:unknown)=>listeners.set(n,f),removeEventListener:(n:string)=>listeners.delete(n)},getContext:()=>({isContextLost:()=>false}),getRenderTarget:()=>actual,getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>0,
  getViewport:(v:T.Vector4)=>v.set(0,0,640,480),getScissor:(v:T.Vector4)=>v.set(1,2,3,4),getScissorTest:()=>true,getClearColor:(c:T.Color)=>c.set('#123456'),getClearAlpha:()=>.5,
  setRenderTarget:(v:T.WebGLRenderTarget|null)=>{actual=v;if(v===target)restores++;},setViewport:()=>{},setScissor:()=>{},setScissorTest:()=>{},setClearColor:()=>{}} as unknown as T.WebGLRenderer;
 const sky=new T.ShaderMaterial({vertexShader:'void main(){}',fragmentShader:'void main(){}'}),r=new SkyReflections(scene,renderer,sky);
 const internals=r as unknown as {generator:{fromScene:(source:T.Scene,sigma:number,near:number,far:number,options:{size:number})=>T.WebGLRenderTarget;dispose:()=>void}};
 const sizes:number[]=[];
 internals.generator.fromScene=(source,_sigma,_near,_far,{size})=>{assert.notEqual(source,scene);assert.equal(source.children.length,1);sizes.push(size);captures++;actual=null;const probe=new T.WebGLRenderTarget(3*size,4*size);probe.texture.mapping=T.CubeUVReflectionMapping;probe.addEventListener('dispose',()=>disposed++);return probe;};internals.generator.dispose=()=>{};
 try{
  r.prepare(0,12,.6,'automatic');assert.equal(captures,1);assert.equal(restores,1);assert.notEqual(scene.environment,fallback);
  r.prepare(0,12,.6,'automatic');assert.equal(captures,1,'repeated preparation reuses its valid probe');
  for(let i=0;i<60;i++)r.observe(16,true);
  now=29999;r.update(90,18,.9,'automatic',true);assert.equal(captures,1,'protection cannot expire a millisecond early');
  now=30000;r.update(180,18,.9,'smooth',true);assert.deepEqual(sizes,[64,64],'Smooth refresh reuses the prepared material layout');assert.equal(captures,2);assert.equal(disposed,1);assert.equal(restores,2);
  r.observe(250,true);now=70000;r.update(180,20,.3,'automatic',true);assert.equal(captures,2,'slow frame breaks eligibility');
  for(let i=0;i<30;i++)r.observe(16,true);
  r.update(180,20,.3,'automatic',false);assert.equal(captures,2,'paused session cannot refresh');
  r.protect();now=99999;r.update(180,20,.3,'automatic',true);assert.equal(captures,2,'new session renews protection');
 }finally{r.dispose();target.dispose();fallback.dispose();sky.dispose();}
 assert.equal(listeners.size,0);assert.equal(scene.environment,fallback);assert.equal(disposed,2);
});

test('instanced near foliage sways only in high quality, with matching depth and distance passes',async()=>{
 const scene=new T.Scene(),a=new WorldAtmosphere(scene,new T.Texture()),material=new T.MeshStandardMaterial({alphaTest:.3});
 const mesh=new T.InstancedMesh(new T.BoxGeometry(2,6,2),material,2);
 mesh.name='Nearby oak leaves';scene.add(mesh);await Promise.resolve();
 assert.equal(a.stats.windMeshes,1);assert.equal(mesh.isInstancedMesh,true);
 assert.notEqual(mesh.material,material);
 assert(mesh.customDepthMaterial&&mesh.customDistanceMaterial);
 const s=materialShader();(mesh.material as T.Material).onBeforeCompile(s,{} as T.WebGLRenderer);
 assert.match(s.vertexShader,/dot\(belleMapleWindBasis/);
 assert.match(s.vertexShader,/dot\(belleMapleWindSlope/);
 const depth={vertexShader:T.ShaderLib.depth.vertexShader,fragmentShader:T.ShaderLib.depth.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 mesh.customDepthMaterial!.onBeforeCompile(depth,{} as T.WebGLRenderer);
 assert.match(depth.vertexShader,/dot\(belleMapleWindBasis/);
 a.update(2,new T.Vector3(0,.5,1),.6,1,.1,'high',false,false);
 assert(s.uniforms.belleWindAmount.value>0);
 assert(s.uniforms.belleAirStrength.value>0);
 a.update(3,new T.Vector3(0,.5,1),.6,1,.1,'smooth',false,false);
 assert.equal(s.uniforms.belleWindAmount.value,0);assert.equal(s.uniforms.belleAirStrength.value,0);
 a.update(4,new T.Vector3(0,.5,1),.6,1,.1,'high',true,false);
 assert.equal(s.uniforms.belleWindAmount.value,0);
 a.dispose();assert.equal(mesh.material,material);assert.equal(mesh.customDepthMaterial,undefined);
});

test('sun shading guards only physical PCF work with no lighting contribution',()=>{
 const scene=new T.Scene(),material=new T.MeshPhysicalMaterial();
 scene.add(new T.Mesh(new T.BoxGeometry(),material));
 const air=new WorldAtmosphere(scene,new T.Texture());air.flush();
 try{
  const shader=materialShader();material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  const f=shader.fragmentShader;
  assert.equal((f.match(/textureLod\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample/g)||[]).length,5);
  for(let i=0;i<5;i++)assert.ok(f.includes('vogelDiskSample( '+i+', 5, phi ) * radius, shadowCoord.z ), 0.0 )'));
  assert.ok(T.ShaderChunk.shadowmap_pars_fragment.includes('texture( shadowMap, vec3( shadowCoord.xy'));
  assert.ok(!physicalLighting(T.ShaderLib.physical.fragmentShader.replace('#include <shadowmap_pars_fragment>','// custom')).includes('#define BELLE_FIXED_PCF_LEVEL'));
  assert.match(f,/if \(directLight\.color == vec3\(0\.0\)\) return;/);
  assert.match(f,/directLight\.color\*=belleCloudShade\(\);[\s\S]*?#if defined\( SHADOWMAP_TYPE_PCF \) && !defined\( USE_CLEARCOAT \)\s+if \(directionalLightShadow\.shadowIntensity != 0\.0 && saturate\( dot\( geometryNormal, directLight\.direction \) \) != 0\.0\)/);
  assert.equal((f.match(/getShadow\( directionalShadowMap/g)||[]).length,1);
  assert.match(f,/directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap/);
  assert.ok(f.includes('RE_Direct( directLight, geometryPosition'));
 }finally{air.dispose();}
});

test('physical materials reuse the cube face without moving taps or changing the mip blend',()=>{
 const source=T.ShaderChunk.cube_uv_reflection_fragment;
 for(const material of [T.ShaderLib.standard,T.ShaderLib.physical]){
  const fragment=physicalLighting(material.fragmentShader);
  assert.equal(physicalLighting(fragment),fragment);
  assert.equal(fragment.split('vec3 tile = belleCubeAddress( sampleDir );').length,2);
  assert.match(fragment,/color0 = belleCubeMip\( envMap, tile, mipInt \);/);
  assert.match(fragment,/color1 = belleCubeMip\( envMap, tile, mipInt \+ 1.0 \);/);
  // The original per-mip atlas offsets, sampling gradients and blend are
  // evaluated in the same order. Only the shared face and UV move earlier.
  for(const [start,end] of [
   ['float filterInt = max(', 'highp vec2 uv ='],
   ['* ( faceSize - 2.0 )', '#define cubeUV_r0'],
   ['#define cubeUV_r0', 'vec4 textureCubeUV('],
   ['float mip = clamp(', 'vec3 color0 ='],
   ['if ( mipF == 0.0 )', 'vec3 color1 ='],
   ['return vec4( mix( color0, color1, mipF )', '#endif'],
  ]){
   const a=source.indexOf(start),b=source.indexOf(end,a);
   assert.ok(a>=0&&b>a);
   assert.ok(fragment.includes(source.slice(a,b)),start);
  }
 }
 assert.equal(T.ShaderChunk.cube_uv_reflection_fragment,source);
});

test('custom cubemap lookups, basic and depth programs remain independent',()=>{
 const changed=T.ShaderLib.physical.fragmentShader.replace('#include <cube_uv_reflection_fragment>','// external cubemap lookup');
 const out=physicalLighting(changed);
 assert.match(out,/external cubemap lookup/);
 assert.doesNotMatch(out,/belleCubeAddress/);
 for(const lib of [T.ShaderLib.basic,T.ShaderLib.depth])assert.equal(physicalLighting(lib.fragmentShader),lib.fragmentShader);
});
