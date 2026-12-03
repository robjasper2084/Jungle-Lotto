import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {DisplayedWaterSurface,prepareDisplayedWaterFrame,registerDisplayedWater,sampleWaterPose,fixedWaterPose,newWaterPose,observeDisplayedWaterView,withDisplayedWaterView} from './displayedWater.ts';
import {RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS,flatRiverPatchIndex} from './riverPatch.ts';
import {riverWaveHeight} from './riverWaves.ts';
import {createWater} from './water.ts';
import {BoatController} from './boatController.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {registerWorldWeather} from './weatherRegistry.ts';
import type {WorldWeather} from './worldWeather.ts';
import {WeatherState} from './weatherState.ts';

const empty={water:[],island:[],mainland:[]} as unknown as ParkMap;
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
function riverMesh(surface:DisplayedWaterSurface){
 const frame=surface.snapshot(),geometry=new T.PlaneGeometry(RIVER_PATCH_SIZE,RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS,RIVER_PATCH_SEGMENTS).rotateX(-Math.PI/2),p=geometry.getAttribute('position');
 for(let i=0;i<p.count;i++){const x=p.getX(i)+frame.centreX,z=p.getZ(i)+frame.centreZ,edge=1-T.MathUtils.smoothstep(Math.max(Math.abs(x-frame.centreX),Math.abs(z-frame.centreZ)),165,195);p.setY(i,frame.flat?0:riverWaveHeight(x,z,frame.time)*edge);}
 if(frame.flat)geometry.setIndex(new T.BufferAttribute(flatRiverPatchIndex(),1));
 geometry.computeBoundingSphere();const material=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geometry,material);mesh.position.set(frame.centreX,0,frame.centreZ);mesh.updateMatrixWorld(true);
 return{mesh,dispose(){geometry.dispose();material.dispose();}};
}

test('water contact matches ray intersections with actual Three grid triangles, both diagonals and faded edges',()=>{
 const surface=new DisplayedWaterSurface(empty),ray=new T.Raycaster(),up=new T.Vector3(0,-1,0);let hits=0;
 for(const [x,z,time]of [[0,0,0],[712,650,12.75],[-3798,846,51.37],[12,-28,7200]]){
  surface.prepare(time,x,z,time);const actual=riverMesh(surface);
  try{for(const [ox,oz]of [[.3,.7],[1.9,2.7],[-.7,-2.1],[165.8,13.2],[180.1,-182.7],[194.1,1.8],[-197.4,19.9],[-101.1,17.7],[77.77,143.19]]){
   const px=x+ox,pz=z+oz;ray.set(new T.Vector3(px,3,pz),up);const hit=ray.intersectObject(actual.mesh)[0];assert(hit,'Actual rendered triangle exists');
   const sampled=surface.sample(px,pz);assert(Math.abs(hit.point.y-sampled.height)<1e-7,JSON.stringify({px,pz,time,rendered:hit.point.y,sampled:sampled.height}));
   assert(hit.face);const n=hit.face.normal;assert(n.distanceTo(new T.Vector3(sampled.normalX,sampled.normalY,sampled.normalZ))<1e-7);hits++;
  }}finally{actual.dispose();}
 }
 assert.equal(hits,36);
 surface.setQuality('smooth');surface.prepare(1,712,650,123.4);const flat=riverMesh(surface);try{ray.set(new T.Vector3(712.3,3,650.7),up);assert.equal(ray.intersectObject(flat.mesh)[0].point.y,0);assert.equal(surface.sample(712.3,650.7).height,0);}finally{flat.dispose();}
});

test('mapped inland water has the displayed 1.05 m datum, including holes and all three audited canals',()=>{
 const fixture={...empty,water:[{id:'fixture',name:'Fixture',points:[[10,10],[30,10],[30,30],[10,30]],holes:[[[18,18],[22,18],[22,22],[18,22]]]}]} as ParkMap;
 const surface=new DisplayedWaterSurface(fixture);surface.prepare(5,20,20,5);
 assert.equal(surface.sample(15,15).height,1.05);assert.equal(surface.sample(20,20).datum,0);assert.equal(surface.sample(40,40).datum,0);
 for(const q of ['high','automatic','smooth']){surface.setQuality(q);assert.deepEqual(surface.sample(15,15),{height:1.05,dx:0,dz:0,normalX:0,normalY:1,normalZ:0,datum:1.05,inland:true});}
 const terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);
 for(const [x,z,heading]of [[345.104,949.869,Math.PI/2],[2004.547,707.255,Math.PI/2],[2084.127,340.223,2.74889357189]]){
  water.prepare(0,x,z,0);assert(water.isWater(x,z));const boat=new BoatController(terrain,undefined,'offshore',water);boat.reset(x,z,heading);
  for(let i=1;i<=600;i++){water.prepare(i,x,z,i/60);boat.advance(1/60,0,0,false,i/60);}
  assert.equal(boat.pose.y,1.05);assert.equal(boat.pose.pitch,0);assert.equal(boat.pose.roll,0);assert(boat.diagnostics().contact.points.every(p=>p.wet&&p.datum===1.05));
 }
});

test('one prepared water frame is shared by simulation and every view without advancing paused or reduced-motion clocks',()=>{
 const scene=new T.Scene(),surface=registerDisplayedWater(scene,empty),camera=new T.PerspectiveCamera(),state=new WeatherState();
 const weather={getSnapshot:()=>state.getSnapshot()} as unknown as WorldWeather;registerWorldWeather(scene,weather);
 camera.position.set(13.37,5,-27.23);state.update(.1,{running:true,reducedMotion:false,quality:'high'});
 const frame=prepareDisplayedWaterFrame(scene,camera,80)!;assert(Object.isFrozen(frame));assert.equal(frame.time,.1);assert.deepEqual([frame.centreX,frame.centreZ],[14,-28]);
 for(const [x,z]of [[8000,-8000],[2,4],[-1,20]])assert.equal(surface.forView(80,x,z,900),frame,'Additional views cannot mutate the prepared surface');
 for(let i=0;i<5;i++){state.update(.1,{running:false,reducedMotion:false,quality:'high'});prepareDisplayedWaterFrame(scene,camera,81+i);assert.equal(surface.snapshot().time,.1);}
 for(let i=0;i<5;i++){state.update(.1,{running:true,reducedMotion:true,quality:'high'});prepareDisplayedWaterFrame(scene,camera,90+i);assert.equal(surface.snapshot().time,.1);}
 state.update(.1,{running:true,reducedMotion:false,quality:'high'});prepareDisplayedWaterFrame(scene,camera,100);assert.equal(surface.snapshot().time,.2);
});

test('the actual water renderer consumes the prepared grid and time, then retains its unprepared warmup fallback',()=>{
 const scene=new T.Scene(),fixture={...empty,waterSources:[],bridge:{a:[0,0],b:[0,0],width:0,length:0}} as ParkMap;
 const water=createWater(scene,{} as T.WebGLRenderer,fixture,{land:()=>false} as unknown as ParkTerrain,()=>new T.BufferGeometry()),camera=new T.PerspectiveCamera();
 const mesh=scene.getObjectByName('Detroit River rolling waves') as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
 const shader={vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
 camera.position.set(10.2,7,12.1);prepareDisplayedWaterFrame(scene,camera,4);camera.position.set(5000,20,-5000);water.update(4,camera);
 assert.deepEqual(mesh.position.toArray(),[10,0,12]);assert.equal(shader.uniforms.riverTime.value,4);assert.deepEqual(shader.uniforms.riverCentre.value.toArray(),[10,12]);
 water.update(5,camera);assert.deepEqual(mesh.position.toArray(),[5000,0,-5000]);assert.equal(shader.uniforms.riverTime.value,5);
});

test('separate race/co-op cameras prepare matching contacts and rendered grids without advancing the shared clock',()=>{
 const scene=new T.Scene(),fixture={...empty,waterSources:[],bridge:{a:[0,0],b:[0,0],width:0,length:0}} as ParkMap;
 const water=createWater(scene,{} as T.WebGLRenderer,fixture,{land:()=>false} as unknown as ParkTerrain,()=>new T.BufferGeometry());
 const surface=registerDisplayedWater(scene,fixture),state=new WeatherState();
 state.update(.1,{running:true,reducedMotion:false,quality:'high'});
 registerWorldWeather(scene,{getSnapshot:()=>state.getSnapshot()} as unknown as WorldWeather);
 const dormant=new T.PerspectiveCamera();dormant.position.set(-5000,10,-5000);prepareDisplayedWaterFrame(scene,dormant,42);
 const sequence=state.getSnapshot().sequence,clock=state.getSnapshot().visualTime,events:string[]=[],contacts:{x:number;z:number;height:number}[]=[];
 const stop=observeDisplayedWaterView(scene,()=>{const f=surface.snapshot();events.push('contact');contacts.push({x:f.centreX,z:f.centreZ,height:surface.height(f.centreX+.7,f.centreZ+1.3)});});
 const viewWorld=withDisplayedWaterView(scene,{update(t:number,_x:number,_z:number,camera:T.Camera){
  events.push('world');water.update(t,camera);
  const mesh=scene.getObjectByName('Detroit River rolling waves') as T.Mesh;
  const f=surface.snapshot();assert.deepEqual(mesh.position.toArray(),[f.centreX,0,f.centreZ]);
  const actual=riverMesh(surface),ray=new T.Raycaster(new T.Vector3(f.centreX+.7,3,f.centreZ+1.3),new T.Vector3(0,-1,0));
  try{assert(Math.abs(ray.intersectObject(actual.mesh)[0].point.y-contacts.at(-1)!.height)<1e-7);}finally{actual.dispose();}
 }});
 for(const [x,z]of [[712,650],[3378,784]]){const camera=new T.PerspectiveCamera();camera.position.set(x,8,z);viewWorld.update(42,x,z,camera);assert.equal(surface.snapshot().time,clock);}
 assert.deepEqual(events,['contact','world','contact','world']);assert.deepEqual(contacts.map(p=>[p.x,p.z]),[[712,650],[3378,784]]);
 assert(contacts.some(p=>Math.abs(p.height)>.001),'Water cannot remain flat around the dormant main camera');
 assert.equal(state.getSnapshot().sequence,sequence);assert.equal(state.getSnapshot().visualTime,clock);
 stop();prepareDisplayedWaterFrame(scene,dormant,43);assert.equal(contacts.length,2,'Disposed contacts are no longer refreshed');
});

test('boat suspension uses measured bow/stern and side slope while flat water preserves original neutral trim at rest',()=>{
 const terrain={land:()=>false,raycastFlight:()=>null,map:empty} as unknown as ParkTerrain,surface=new DisplayedWaterSurface(empty),boat=new BoatController(terrain,undefined,'hydroplane',surface);
 surface.prepare(1,700,660,17.3);boat.reset(700.29,660.37,.7);const fit=sampleWaterPose(surface,boat.pose.x,boat.pose.z,boat.pose.heading,boat.profile.length,boat.profile.beam);
 assert(Math.abs(fit.pitch)+Math.abs(fit.roll)>.001);assert.equal(boat.pose.pitch,fit.pitch);assert.equal(boat.pose.roll,fit.roll);assert.equal(boat.pose.y,fit.height);
 for(let i=0;i<180;i++)boat.advance(1/60,0,0,false);assert(Math.abs(boat.pose.y-fit.height)<1e-12);assert(Math.abs(boat.pose.pitch-fit.pitch)<1e-12);
 const frozen={...boat.pose};boat.advance(0,1,1,false);assert.deepEqual(boat.pose,frozen);
 surface.setQuality('smooth');boat.reset(700.29,660.37,.7);assert.equal(boat.pose.y,0);assert.equal(boat.pose.pitch,0);assert.equal(boat.pose.roll,0);
});

test('contact-only Photo updates follow animated water without propelling or steering the stopped boat',()=>{
 const terrain={land:()=>false,raycastFlight:()=>null,map:empty} as unknown as ParkTerrain,surface=new DisplayedWaterSurface(empty),boat=new BoatController(terrain,undefined,'hydroplane',surface);
 surface.prepare(0,700,660,0);boat.reset(700.29,660.37,.7);boat.pose.speed=12;
 const before={...boat.pose},engine={rpm:boat.telemetry.rpm,throttle:boat.telemetry.throttle,powerPercent:boat.telemetry.powerPercent};
 for(let i=1;i<=180;i++){surface.prepare(i,700,660,i/60);boat.settleWater(1/60);}
 assert.equal(boat.pose.x,before.x);assert.equal(boat.pose.z,before.z);assert.equal(boat.pose.heading,before.heading);assert.equal(boat.pose.speed,before.speed);assert.notEqual(boat.pose.y,before.y);
 assert.deepEqual({rpm:boat.telemetry.rpm,throttle:boat.telemetry.throttle,powerPercent:boat.telemetry.powerPercent},engine);assert(Math.abs(boat.diagnostics().contact.suspensionError)<.08);
});

test('moored probes keep exact animated hull contact at river and inland boundaries',()=>{
 const data=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const water=new DisplayedWaterSurface(data);
 const shore=data.water[0].points[0];
 for(const [x,z] of [[0,0],[shore[0],shore[1]],[shore[0]+.45,shore[1]-.3]]){
  const fixed=fixedWaterPose(water,x,z,1.3,14,4);
  for(const quality of ['smooth','high'])for(const offset of [0,168,194,400]){
   water.setQuality(quality);
   const frame=water.prepare(offset+7,x+offset,z,offset*.27);
   assert.deepEqual(fixed(frame,newWaterPose()),sampleWaterPose(water,x,z,1.3,14,4));
  }
 }
});
