import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {installWorldWeather} from './worldWeather.ts';
import {getWorldWeather,installWaterWeather} from './weatherRegistry.ts';
import {WorldAtmosphere} from './worldAtmosphere.ts';
import {finishAsphalt} from './surfaceFinish.ts';
import {StartupContextError} from './startupWork.ts';
import type {ParkTerrain} from './terrain.ts';
const live={running:true,reducedMotion:false,quality:'high' as const,night:0};
const terrain=(covered=false)=>({height:()=>2,land:()=>true,raycastFlight:()=>covered?3:null}) as unknown as ParkTerrain;
const camera=(x=170,y=4,z=80)=>{const c=new T.PerspectiveCamera();c.position.set(x,y,z);c.updateMatrixWorld();return c;};
// Record actual Three effect/material ownership with a structural native driver;
// these deterministic tests make no GPU or rendered-image claims.
function preparationDriver(ready=true){
 type Handle={generation:number;freed:boolean};
 type Job={root:T.Object3D;view:T.Camera;scene:T.Scene;materials:T.Material[];ready:boolean;linked:boolean;handles:Handle[]};
 const canvas=new EventTarget(),jobs:Job[]=[],reflected:Handle[]=[],queries:Handle[]=[];
 const properties=new Map<T.Material,{programs:Map<string,{program:Handle;getUniforms():void}>}>();
 let generation=0,lost=false,autoReady=ready,linked=true,staleCalls=0,onCompile:((job:Job)=>void)|undefined;
 let polled=()=>{};const firstPoll=new Promise<void>(resolve=>{polled=resolve;});
 const valid=(handle:Handle)=>{if(handle.generation!==generation||handle.freed){staleCalls++;throw Error('Fixture accessed stale weather program');}};
 const gl={LINK_STATUS:2,getExtension:()=>({COMPLETION_STATUS_KHR:1}),isContextLost:()=>lost,flush(){},
  getProgramParameter(handle:Handle,key:number){valid(handle);queries.push(handle);const job=jobs.find(item=>item.handles.includes(handle))!;
   if(key===2)return job.linked;polled();return job.ready;
  }};
 const renderer={domElement:canvas,getContext:()=>gl,properties:{get:(material:T.Material)=>properties.get(material)},
  compile(root:T.Object3D,view:T.Camera,scene:T.Scene){
   const materials:T.Material[]=[];
   root.traverse(object=>{if(object instanceof T.Mesh)materials.push(...(Array.isArray(object.material)?object.material:[object.material]));});
   const job:Job={root,view,scene,materials:[...new Set(materials)],ready:autoReady,linked,handles:[]};jobs.push(job);
   for(const material of job.materials){
    const handle={generation,freed:false};job.handles.push(handle);
    material.addEventListener('dispose',()=>{handle.freed=true;});
    properties.set(material,{programs:new Map([['weather',{program:handle,getUniforms(){valid(handle);reflected.push(handle);}}]])});
   }
   onCompile?.(job);return new Set(materials);
  },compileAsync(){throw Error('Weather must not start uncancellable Three compileAsync polling');}};
 return {renderer:renderer as unknown as T.WebGLRenderer,jobs,queries,reflected,firstPoll,
  lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost'));},
  restore(){generation++;lost=false;properties.clear();canvas.dispatchEvent(new Event('webglcontextrestored'));},
  autoReady(value:boolean){autoReady=value;},linked(value:boolean){linked=value;},onCompile(value:typeof onCompile){onCompile=value;},
  get staleCalls(){return staleCalls;}};
}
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
test('overhead shelter suppresses near precipitation and airborne particles',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain(true));weather.configure({mode:'rain'});weather.update(.1,live);weather.prepareView(camera());assert.equal(weather.getDiagnostics().draws,0);assert.equal(weather.getDiagnostics().coverageChecks,1);weather.prepareView(camera());assert.equal(weather.getDiagnostics().coverageChecks,1);weather.dispose();
});
test('startup warms only three weather programs and preserves scene ownership and live effect counts',async()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),c=camera();
 weather.configure({mode:'rain',rain:1,particles:true});weather.update(.1,live);weather.prepareView(c);
 const scenery=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());scene.add(scenery);
 const children=scene.children.slice(),before=weather.getDiagnostics(),driver=preparationDriver();
 driver.onCompile(({root,view,scene:target})=>{
  assert.notEqual(root,scene);assert.equal(view,c);assert.equal(target,scene);assert.equal(root.children.length,3);
  assert(!root.children.includes(scenery));for(const clone of root.children){assert(clone.visible);const original=scene.getObjectByName(clone.name) as T.Mesh;assert(original);assert.equal((clone as T.Mesh).material,original.material);assert.equal((clone as T.Mesh).geometry,original.geometry);assert.equal(original.parent,scene);}
 });
 await weather.prepare(driver.renderer,c);await weather.prepare(driver.renderer,c);assert.equal(driver.jobs.length,1);assert.equal(driver.reflected.length,3);assert.deepEqual(scene.children,children);
 const after=weather.getDiagnostics();assert.equal(after.prepared,true);assert.equal(after.rain.active,before.rain.active);assert.equal(after.air.active,before.air.active);assert.equal(after.reflectionTargets,0);
 weather.dispose();scenery.geometry.dispose();(scenery.material as T.Material).dispose();
});
test('weather completion is context-bound and all three effect programs warm after each restoration',async t=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),driver=preparationDriver(),c=camera();t.after(()=>weather.dispose());
 weather.configure({mode:'rain',rain:1,particles:true});weather.update(.1,live);weather.prepareView(c);
 const pools=scene.children.map(object=>{const mesh=object as T.Mesh;return {mesh,geometry:mesh.geometry,material:mesh.material,visible:mesh.visible,count:(mesh.geometry as T.InstancedBufferGeometry).instanceCount};});
 await weather.prepare(driver.renderer,c);
 for(let generation=1;generation<=2;generation++){
  driver.lose();assert.equal(weather.getDiagnostics().prepared,false);
  await assert.rejects(weather.prepare(driver.renderer,c),StartupContextError);
  driver.restore();assert.equal(weather.getDiagnostics().prepared,false);
  await weather.prepare(driver.renderer,c);assert.equal(weather.getDiagnostics().prepared,true);
  assert.equal(driver.jobs.length,generation+1);assert.equal(driver.reflected.length,3*(generation+1));
 }
 for(const {mesh,geometry,material,visible,count}of pools){assert.equal(mesh.parent,scene);assert.equal(mesh.geometry,geometry);assert.equal(mesh.material,material);assert.equal(mesh.visible,visible);assert.equal((mesh.geometry as T.InstancedBufferGeometry).instanceCount,count);}
 assert.equal(scene.children.length,3);assert.equal(driver.staleCalls,0);
});
test('concurrent weather requests await one preparation without premature readiness',async t=>{
 const weather=installWorldWeather(new T.Scene(),terrain()),driver=preparationDriver(false),c=camera();t.after(()=>weather.dispose());
 const first=weather.prepare(driver.renderer,c),second=weather.prepare(driver.renderer,c);
 assert.equal(first,second);assert.equal(weather.getDiagnostics().prepared,false);
 await driver.firstPoll;assert.equal(driver.jobs.length,1);assert.equal(weather.getDiagnostics().prepared,false);
 driver.jobs[0].ready=true;await Promise.all([first,second]);
 assert.equal(weather.getDiagnostics().prepared,true);assert.equal(driver.reflected.length,3);
});
test('a failed pending weather preparation stays unready and permits a fresh same-context attempt',async t=>{
 const weather=installWorldWeather(new T.Scene(),terrain()),driver=preparationDriver(false),c=camera();t.after(()=>weather.dispose());
 const first=weather.prepare(driver.renderer,c);await driver.firstPoll;
 driver.jobs[0].linked=false;driver.jobs[0].ready=true;
 await assert.rejects(first,/Landmark shader failed to link/);assert.equal(weather.getDiagnostics().prepared,false);
 driver.autoReady(true);await weather.prepare(driver.renderer,c);
 assert.equal(driver.jobs.length,2);assert.equal(weather.getDiagnostics().prepared,true);assert.equal(driver.staleCalls,0);
});
test('old pending weather failure cannot erase successfully prepared replacement-context programs',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),driver=preparationDriver(false),c=camera();t.after(()=>weather.dispose());
 const first=weather.prepare(driver.renderer,c),oldFailure=assert.rejects(first,StartupContextError);await driver.firstPoll;
 driver.lose();driver.restore();driver.autoReady(true);
 let completed=false;const replacement=weather.prepare(driver.renderer,c).then(()=>{completed=true;});
 // Drain microtasks/zero-delay task yields but leave the old 10ms poll pending.
 for(let i=0;i<4;i++){for(let j=0;j<20;j++)await Promise.resolve();t.mock.timers.tick(0);}
 assert.equal(completed,true);assert.equal(weather.getDiagnostics().prepared,true);await replacement;
 t.mock.timers.tick(10);await oldFailure;
 assert.equal(weather.getDiagnostics().prepared,true);assert.equal(driver.staleCalls,0);
 await weather.prepare(driver.renderer,c);assert.equal(driver.jobs.length,2);assert.equal(scene.children.length,3);
});
test('disposing a pending weather owner cancels before polling its freed programs',async()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain()),driver=preparationDriver(false),c=camera();
 const pending=weather.prepare(driver.renderer,c);await driver.firstPoll;const queries=driver.queries.length;
 weather.dispose();driver.jobs[0].ready=true;
 await assert.rejects(pending,(error:unknown)=>error instanceof DOMException&&error.name==='AbortError');
 assert.equal(driver.queries.length,queries);assert.equal(driver.staleCalls,0);assert.equal(driver.reflected.length,0);
 assert.equal(scene.children.length,0);assert.equal(weather.getDiagnostics().prepared,false);
 await weather.prepare(driver.renderer,c);assert.equal(driver.jobs.length,1);
});
test('high-altitude particulates replace ground leaves within the same fixed pool',()=>{
 const scene=new T.Scene(),weather=installWorldWeather(scene,terrain());weather.update(.1,live);weather.prepareView(camera(170,250,80));const d=weather.getDiagnostics();assert.equal(d.air.leaves,0);assert.equal(d.air.aerosols,64);assert.equal(d.air.maxDraws,1);weather.dispose();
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
