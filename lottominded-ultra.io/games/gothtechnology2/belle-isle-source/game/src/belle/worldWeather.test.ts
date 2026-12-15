import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installWorldWeather} from './worldWeather.ts';
import {parseObservedWeather} from './detroitObservedWeather.ts';
import {getWorldWeather,installWaterWeather} from './weatherRegistry.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {finishAsphalt} from './surfaceFinish.ts';
import type {ParkTerrain} from './terrain.ts';
const live={running:true,reducedMotion:false,quality:'high' as const,night:0};
const terrain=(covered=false)=>({height:()=>2,land:()=>true,raycastFlight:()=>covered?3:null}) as unknown as ParkTerrain;
const camera=(x=170,y=4,z=80)=>{const c=new T.PerspectiveCamera();c.position.set(x,y,z);c.updateMatrixWorld();return c;};
test('weather registry is scene-local, installation is idempotent, and disposal removes its pools',()=>{
 const a=new T.Scene(),b=new T.Scene(),wa=installWorldWeather(a,terrain()),wb=installWorldWeather(b,terrain());
 assert.equal(installWorldWeather(a,terrain()),wa);wa.configure({mode:'storm'});assert.equal(wb.getSettings().mode,'clear');
 wa.dispose();wa.dispose();assert.equal(a.children.length,0);assert.equal(getWorldWeather(a),undefined);assert.equal(getWorldWeather(b),wb);wb.dispose();
});
test('render pools obey quality caps, use one clock across views and hide for reduced motion',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain());weather.configure({mode:'rain',rain:1,particles:true});weather.update(.1,live);
 const c=camera();weather.prepareView(c,'high');const high=weather.getDiagnostics();assert.equal(high.rain.active,720);assert.equal(high.air.active,32);assert.equal(high.air.leaves,0);assert.equal(high.air.aerosols,32);assert.equal(high.draws,2);
 const time=weather.getSnapshot().visualTime;weather.prepareView(camera(2200,5,500),'smooth');assert.equal(weather.getSnapshot().visualTime,time);assert(weather.getDiagnostics().rain.active<=180);assert.equal(weather.getDiagnostics().air.active,9);
 weather.update(.1,{...live,reducedMotion:true});weather.prepareView(c);assert.equal(weather.getDiagnostics().draws,0);assert.equal(weather.getSnapshot().visualTime,time);weather.dispose();
});
test('mist follows sustained wind and rough weather, clearing on the first calm view',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),c=camera();
 const air=scene.getObjectByName('Windborne mist particles') as T.Mesh<T.InstancedBufferGeometry>;
 const check=(count:number)=>{
  weather.update(.1,live);weather.prepareView(c);
  assert.equal(air.visible,count>0);assert.equal(air.geometry.instanceCount,count);
  assert.equal(weather.getDiagnostics().air.draws,count?1:0);
 };
 check(0);
 weather.configure({windSpeed:5.5,rain:1});check(0);
 weather.configure({windSpeed:6});check(32);
 weather.configure({windSpeed:0,mode:'fog'});check(0);
 weather.configure({mode:'rain',rain:.35});check(0);assert(weather.getDiagnostics().rain.active>0);
 weather.configure({rain:.8});check(32);
 weather.configure({mode:'storm',rain:0});check(32);
 weather.configure({windSpeed:15,particles:false});check(0);
 weather.dispose();
});
test('calm views skip particle terrain queries over water, including after wind dies down',()=>{
 let queries=0;
 const water={height:()=>{queries++;return 0;},land:()=>{queries++;return false;},raycastFlight:()=>{queries++;return null;}} as unknown as ParkTerrain;
 const weather=installWorldWeather(new T.Scene(),water);
 weather.update(.1,live);weather.prepareView(camera());
 assert.equal(queries,0);assert.equal(weather.getDiagnostics().air.active,0);
 weather.configure({windSpeed:8});weather.prepareView(camera());
 assert.equal(queries,3);assert.equal(weather.getDiagnostics().air.active,64);
 weather.configure({windSpeed:2});weather.prepareView(camera(350,4,80));
 assert.equal(queries,3);assert.equal(weather.getDiagnostics().air.active,0);
 weather.dispose();
});
test('live weather can suppress or restore mist without changing the manual preference',()=>{
 const weather=installWorldWeather(new T.Scene(),terrain(),true),c=camera();
 const count=()=>{weather.update(.1,live);weather.prepareView(c);return weather.getDiagnostics().air.active;};
 weather.configure({windSpeed:8});assert.equal(count(),32);
 const calm=parseObservedWeather({textDescription:'Clear',windSpeed:{value:0,unitCode:'wmoUnit:m_s-1'}});
 weather.setLiveObservation(calm);assert.equal(count(),0);
 weather.setLiveObservation({...calm,windSpeed:7,windFrom:90});assert.equal(count(),32);
 weather.setLiveObservation({...calm,precipitation:'snow',intensity:1});assert.equal(count(),32);
 weather.setLiveObservation(calm);assert.equal(count(),0);
 weather.clearLiveObservation();assert.equal(count(),32);weather.dispose();
});
test('overhead shelter suppresses near precipitation and airborne particles',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain(true));weather.configure({mode:'rain',windSpeed:8});weather.update(.1,live);weather.prepareView(camera());assert.equal(weather.getDiagnostics().draws,0);assert.equal(weather.getDiagnostics().coverageChecks,1);weather.prepareView(camera());assert.equal(weather.getDiagnostics().coverageChecks,1);weather.dispose();
});
test('startup warms only three weather programs and preserves scene ownership and live effect counts',async()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),c=camera();
 weather.configure({mode:'rain',rain:1,particles:true});weather.update(.1,live);weather.prepareView(c);
 const scenery=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());scene.add(scenery);
 const children=scene.children.slice(),before=weather.getDiagnostics();let calls=0;
 const renderer={compileAsync:async(root:T.Object3D,view:T.Camera,target:T.Scene)=>{
  calls++;assert.notEqual(root,scene);assert.equal(view,c);assert.equal(target,scene);assert.equal(root.children.length,3);
  assert(!root.children.includes(scenery));for(const clone of root.children){assert(clone.visible);const original=scene.getObjectByName(clone.name) as T.Mesh;assert(original);assert.equal((clone as T.Mesh).material,original.material);assert.equal((clone as T.Mesh).geometry,original.geometry);assert.equal(original.parent,scene);}
 }} as unknown as T.WebGLRenderer;
 await weather.prepare(renderer,c);await weather.prepare(renderer,c);assert.equal(calls,1);assert.deepEqual(scene.children,children);
 const after=weather.getDiagnostics();assert.equal(after.prepared,true);assert.equal(after.rain.active,before.rain.active);assert.equal(after.air.active,before.air.active);assert.equal(after.reflectionTargets,0);
 weather.dispose();scenery.geometry.dispose();(scenery.material as T.Material).dispose();
});
test('high-altitude mist stays off on calm days and uses the full fixed pool in wind',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),c=camera(170,250,80);
 weather.update(.1,live);weather.prepareView(c);assert.equal(weather.getDiagnostics().air.active,0);
 weather.configure({windSpeed:8});weather.prepareView(c);
 const d=weather.getDiagnostics();assert.equal(d.air.leaves,0);assert.equal(d.air.aerosols,64);assert.equal(d.air.maxDraws,1);weather.dispose();
});
test('lightning is a fixed tapered 3D mesh with no new light or render target',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain());weather.configure({mode:'storm'});
 while(weather.getSnapshot().lightningEventId===0)weather.update(.1,live);weather.update(.1,live);weather.prepareView(camera());
 const bolt=scene.getObjectByName('Distant weather lightning') as T.Mesh;assert(bolt.isMesh);assert.equal(bolt.geometry.getIndex()!.count/3,96);
 const p=bolt.geometry.getAttribute('position');assert.notEqual(p.getX(0),p.getX(2));assert(Array.from(p.array).every(Number.isFinite));assert.equal(weather.getDiagnostics().reflectionTargets,0);
 assert(scene.children.every(child=>!(child as T.Light).isLight));weather.update(.1,{...live,reducedMotion:true});weather.prepareView(camera());assert.equal(bolt.visible,false);weather.dispose();
});
test('weather composes scene-local fog and road uniforms through existing atmosphere owner',async()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),owner=new WorldAtmosphere(scene,new T.Texture());
 const material=new T.MeshStandardMaterial();finishAsphalt(material);scene.add(new T.Mesh(new T.BoxGeometry(),material));await Promise.resolve();
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 material.onBeforeCompile(shader,{} as T.WebGLRenderer);assert.equal(shader.uniforms.belleRainRoadWetness,weather.uniforms.belleRainRoadWetness);
 assert.match(shader.fragmentShader,/max\(fogDensity,belleWeatherFog\)/);assert.equal(shader.fragmentShader.split('float belleLowMist=').length-1,1);assert.match(shader.fragmentShader,/max\(clamp\(belleArtRoadWetness/);
 assert.match(shader.fragmentShader,/uniform vec2 belleWeatherWind;/);assert.match(shader.fragmentShader,/belleAtmosphereWorld.xz\*\.007-belleWeatherWind\*belleWeatherTime\*\.0005/);assert.equal(shader.uniforms.belleWeatherWind,weather.uniforms.belleWeatherWind);
 owner.dispose();weather.dispose();material.dispose();
});
test('rendered mist wind follows controls and freezes independently of physical gusts',()=>{
 const weather=installWorldWeather(new T.Scene(),terrain());weather.configure({mode:'fog',windSpeed:10,windDirection:Math.PI/2});weather.update(.1,live);const rendered=weather.uniforms.belleWeatherWind.value.clone(),time=weather.getSnapshot().visualTime;assert(rendered.x>0&&Math.abs(rendered.y)<1e-8);
 weather.configure({windDirection:Math.PI*1.5});weather.update(.1,live);assert(weather.uniforms.belleWeatherWind.value.x<0);const frozen=weather.uniforms.belleWeatherWind.value.clone();for(let i=0;i<30;i++)weather.update(.1,{...live,reducedMotion:true});assert.deepEqual(weather.uniforms.belleWeatherWind.value,frozen);assert.notEqual(weather.getSnapshot().windX,frozen.x);assert.equal(weather.getSnapshot().visualTime,time+.1);
 weather.update(.1,{...live,running:false});assert.deepEqual(weather.uniforms.belleWeatherWind.value,frozen);weather.update(.1,live);assert.notDeepEqual(weather.uniforms.belleWeatherWind.value,frozen);weather.dispose();
});
test('conditional water hook is absent without an owner and composes once without new displacement',()=>{
 const scene=new T.Scene(),material=new T.MeshPhysicalMaterial();const original=material.onBeforeCompile,key=material.customProgramCacheKey();installWaterWeather(scene,material,'river');assert.equal(material.onBeforeCompile,original);assert.equal(material.customProgramCacheKey(),key);
 const weather=installWorldWeather(scene,terrain());material.onBeforeCompile=shader=>{shader.fragmentShader+='\nnormal=normalize(mat3(viewMatrix)*vec3(wave.x,1.,wave.y));';};const base=material.onBeforeCompile;
 installWaterWeather(scene,material,'river');installWaterWeather(scene,material,'river');const shader={vertexShader:'unchanged vertex',fragmentShader:'base',uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];material.onBeforeCompile(shader,{} as T.WebGLRenderer);
 assert.equal(shader.vertexShader,'unchanged vertex');assert.equal(shader.fragmentShader.split('vec2 belleRainRipple(').length-1,1);assert.match(shader.fragmentShader,/wave\+=belleRainRipple/);assert.equal(weather.getDiagnostics().waterMaterials,1);
 weather.dispose();assert.equal(material.onBeforeCompile,base);material.dispose();
});
test('Smooth water retains weather fog and inherited water hooks bind the new scene owner',()=>{
 const a=new T.Scene(),b=new T.Scene(),wa=installWorldWeather(a,terrain()),wb=installWorldWeather(b,terrain());
 const original=new T.MeshBasicMaterial();installWaterWeather(a,original,'calm');
 const clone=original.clone();clone.onBeforeCompile=original.onBeforeCompile;clone.customProgramCacheKey=original.customProgramCacheKey;installWaterWeather(b,clone,'calm');
 const shader={vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];clone.onBeforeCompile(shader,{} as T.WebGLRenderer);
 assert.equal(shader.uniforms.belleWeatherFog,wb.uniforms.belleWeatherFog);assert.notEqual(shader.uniforms.belleWeatherFog,wa.uniforms.belleWeatherFog);
 assert.match(shader.fragmentShader,/max\(fogDensity,belleWeatherFog\)\*weatherWaterDistance/);assert.equal(shader.fragmentShader.split('vec2 belleRainRipple(').length-1,1);
 wa.dispose();wb.dispose();original.dispose();clone.dispose();
});
test('browser visibility, focus and open dialogs pause the actual controller without catch-up',()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'document');let hidden=false,focused=true,modal=false;
 Object.defineProperty(globalThis,'document',{configurable:true,value:{get hidden(){return hidden;},hasFocus:()=>focused,querySelector:()=>modal?{}:null}});
 try{
  const scene=new T.Scene(),weather=installWorldWeather(scene,terrain());weather.update(.1,live);const time=weather.getSnapshot().simulationTime;
  hidden=true;weather.update(20,live);hidden=false;focused=false;weather.update(20,live);focused=true;modal=true;weather.update(20,live);assert.equal(weather.getSnapshot().simulationTime,time);
  modal=false;weather.update(.1,live);assert.equal(weather.getSnapshot().simulationTime,time+.1);weather.dispose();
 }finally{if(prior)Object.defineProperty(globalThis,'document',prior);else Reflect.deleteProperty(globalThis,'document');}
});
