import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {SkyCircuitAtmosphere,SKY_CIRCUIT_ATMOSPHERE_BUDGET as B} from './skyCircuitAtmosphere.ts';
import {createSkyCircuitSignPixels,skyCircuitSignRect,SKY_CIRCUIT_AD_LABELS} from './skyCircuitAtmosphereModel.ts';
import type {SkyCircuitAtmosphereFrame,SkyCircuitRacer,SkyCircuitStart} from './skyCircuitAtmosphere.ts';

const start:SkyCircuitStart={x:0,y:30,z:0,heading:0,radius:9};
const route=Array.from({length:40},(_,i)=>({x:(i%8)*10-35,y:30,z:Math.floor(i/8)*15-30,heading:i*.07,radius:9}));
const racer=(id='local',place=1):SkyCircuitRacer=>({id,x:0,y:30,z:-2,heading:0,speed:18,place});
const frame=(racers:SkyCircuitRacer[]=[]):SkyCircuitAtmosphereFrame=>({clock:0,active:true,paused:false,reducedMotion:false,camera:{x:0,y:32,z:0,heading:0},racers,audio:{enabled:false,unlocked:false,volume:0}});
const meshes=(a:SkyCircuitAtmosphere)=>a.root.children as T.InstancedMesh[];
const byName=(a:SkyCircuitAtmosphere,name:string)=>a.root.getObjectByName(name) as T.InstancedMesh;

test('atmosphere allocations and worst-case geometry stay within declared hard ceilings',()=>{
 const scene=new T.Scene(),a=new SkyCircuitAtmosphere(scene,start,{route});
 assert.equal(scene.children.length,1);assert.equal(a.root.visible,false);
 const all=meshes(a);assert.equal(all.length,B.drawCalls);
 assert.equal(new Set(all.map(m=>m.geometry)).size,B.geometries);
 assert.equal(new Set(all.map(m=>m.material)).size,B.materials);
 assert(all.every(m=>!m.castShadow&&!m.receiveShadow));
 const capacities=[B.spectators,B.platforms,B.engineInstances,B.engineInstances,B.debris,B.beacons,B.beacons,B.advertisements];
 const maxTriangles=all.reduce((sum,m,i)=>sum+m.geometry.index!.count/3*capacities[i],0);
 assert.equal(maxTriangles,B.triangles);assert.equal(a.snapshot.textureBytes,512*256*4);
 assert.equal(a.snapshot.textures,1);assert.equal(a.snapshot.shadowCasters,0);
 a.dispose();
});

test('real lead-pack wake fills only the fixed particle pool and never allocates new scene resources',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start,{route,measureUpdates:true});
 const players=Array.from({length:6},(_,i)=>({...racer('rider-'+i,i+1),x:i*.4})),f=frame(players);
 const all=meshes(a),geometries=all.map(m=>m.geometry),materials=all.map(m=>m.material),matrices=all.map(m=>m.instanceMatrix);
 let maxDebris=0;for(let i=0;i<720;i++){f.clock=i/60;for(const p of players)p.z=Math.sin(i*.03)*3;a.update(f);maxDebris=Math.max(maxDebris,a.snapshot.debris);}
 assert(maxDebris>0&&maxDebris<=B.debris);assert.equal(a.snapshot.engines,12);
 assert(a.snapshot.visibleMeshes<=B.drawCalls);assert(a.snapshot.visibleTriangles<=B.triangles);
 assert(a.snapshot.lastUpdateCpuMs!==null&&Number.isFinite(a.snapshot.lastUpdateCpuMs));
 all.forEach((m,i)=>{assert.equal(m.geometry,geometries[i]);assert.equal(m.material,materials[i]);assert.equal(m.instanceMatrix,matrices[i]);});
 assert.equal(a.root.children.length,8);a.dispose();
});

test('stationary racers and trailing places do not invent wake debris',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start),p=racer('trailing',4),f=frame([p]);
 for(let i=0;i<120;i++){f.clock=i/60;a.update(f);}assert.equal(a.snapshot.debris,0);
 p.place=1;p.speed=0;for(let i=120;i<240;i++){f.clock=i/60;a.update(f);}assert.equal(a.snapshot.debris,0);assert.equal(a.snapshot.engines,0);
 p.speed=18;for(let i=240;i<265;i++){f.clock=i/60;a.update(f);}assert(a.snapshot.debris>0);
 a.dispose();
});

test('distance culling hides every local effect and drops expired offscreen particles',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start,{route}),f=frame([racer()]);
 for(let i=0;i<25;i++){f.clock=i/60;a.update(f);}assert(a.snapshot.spectators>0);assert(a.snapshot.beacons>0);
 f.camera={x:5000,y:32,z:5000};f.clock+=1/60;a.update(f);
 assert.equal(a.snapshot.visibleMeshes,0);assert.equal(a.snapshot.debris,0);assert.equal(a.snapshot.engines,0);assert.equal(a.snapshot.beacons,0);
 assert.equal(a.snapshot.advertisements,0);assert.equal(a.snapshot.spectators,0);a.dispose();
});

test('reduced motion leaves crowd and signs static and suppresses all flying debris',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start,{route}),f=frame([racer()]);
 for(let i=0;i<30;i++){f.clock=i/60;a.update(f);}assert(a.snapshot.debris>0);
 f.reducedMotion=true;f.clock+=1/60;a.update(f);assert.equal(a.snapshot.debris,0);assert(a.snapshot.spectators>0);
 const crowd=byName(a,'Holographic grandstand crowd'),copy=Array.from(crowd.instanceMatrix.array);
 for(let i=0;i<60;i++){f.clock+=1/60;a.update(f);assert.equal(a.snapshot.debris,0);}
 assert.deepEqual(Array.from(crowd.instanceMatrix.array),copy);
 for(const m of meshes(a))if(m.material instanceof T.ShaderMaterial)assert.equal(m.material.uniforms.animate.value,0);
 a.dispose();
});

test('pause freezes visuals, mutes audio controls and discards pending cheering crossings',()=>{
 const cheers:number[]=[],a=new SkyCircuitAtmosphere(new T.Scene(),start,{onCheer:g=>cheers.push(g)}),p=racer(),f=frame([p]);
 f.audio={enabled:true,unlocked:true,volume:1};a.update(f);for(let i=1;i<=12;i++){f.clock=i/60;a.update(f);}assert(a.snapshot.debris>0);
 const before=meshes(a).map(m=>Array.from(m.instanceMatrix.array));f.paused=true;p.z=2;f.clock=10;
 const audio=a.update(f);assert.deepEqual(audio,{engineWash:0,enginePan:0,cheer:0});
 meshes(a).forEach((m,i)=>assert.deepEqual(Array.from(m.instanceMatrix.array),before[i]));
 f.paused=false;f.clock=10.02;a.update(f);assert.deepEqual(cheers,[],'a crossing during pause cannot replay a cheer');a.dispose();
});

test('cheers require an actual lead crossing, proximity, explicit opt-in and unlocked audio',()=>{
 for(const allowed of [false,true]){
  const cheers:number[]=[],a=new SkyCircuitAtmosphere(new T.Scene(),start,{onCheer:g=>cheers.push(g)}),p=racer(),f=frame([p]);
  f.audio={enabled:true,unlocked:allowed,volume:.5};a.update(f);p.z=2;f.clock=.02;const audio=a.update(f);
  assert.equal(cheers.length,allowed?1:0);assert.equal(audio.cheer>0,allowed);assert.equal(audio.engineWash>0,allowed);
  p.z=-2;f.clock=.04;a.update(f);p.z=2;f.clock=.06;a.update(f);assert.equal(cheers.length,allowed?1:0,'nearby racers cannot accumulate cheering voices');
  f.audio.enabled=false;f.clock=.08;assert.deepEqual(a.update(f),{engineWash:0,enginePan:0,cheer:0});a.dispose();
 }
 const a=new SkyCircuitAtmosphere(new T.Scene(),start),p=racer(),f=frame([p]);f.audio={enabled:true,unlocked:true,volume:1};f.camera={x:1000,y:30,z:0};a.update(f);p.z=2;f.clock=.02;assert.deepEqual(a.update(f),{engineWash:0,enginePan:0,cheer:0});a.dispose();
});

test('numbered beacons use the nearest bounded route set and original in-world ads',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start,{route}),f=frame();a.update(f);
 assert.equal(a.snapshot.beacons,12);assert(a.snapshot.advertisements>0&&a.snapshot.advertisements<=4);
 const labels=byName(a,'Unique beacon labels'),rect=labels.geometry.getAttribute('aRect');
 const unique=new Set();for(let i=0;i<labels.count;i++)unique.add([rect.getX(i),rect.getY(i)].join(','));assert.equal(unique.size,labels.count);
 assert.deepEqual(SKY_CIRCUIT_AD_LABELS,['DIGITAL STATIC','SKY CIRCUIT','DETROIT 2084']);
 const oldGeometry=labels.geometry;a.setStart({...start,x:1000},[{...start,x:1000}]);f.camera={x:1000,y:32,z:0};f.clock=1;a.update(f);
 assert.equal(a.snapshot.routeGates,1);assert.equal(a.snapshot.beacons,1);assert.equal(labels.geometry,oldGeometry);a.dispose();
});

test('functional sign atlas has bounded memory, unique numbers and valid UV rectangles',()=>{
 const pixels=createSkyCircuitSignPixels();assert.equal(pixels.data.length,B.textureBytes);assert(pixels.data.some(v=>v===255));
 const rect=new Float32Array(4),unique=new Set();for(let i=0;i<131;i++){skyCircuitSignRect(i,rect);assert(rect[0]>=0&&rect[1]>=0&&rect[0]+rect[2]<=1&&rect[1]+rect[3]<=1);unique.add(Array.from(rect).join(','));}
 assert.equal(unique.size,131);assert.throws(()=>skyCircuitSignRect(131,rect),RangeError);assert.throws(()=>skyCircuitSignRect(-1,rect),RangeError);
});

test('holographic ad panels remain outside the flight corridor at any start heading and do not overlap on a short route',()=>{
 const rotated={...start,heading:Math.PI/2},a=new SkyCircuitAtmosphere(new T.Scene(),rotated),f=frame();a.update(f);
 const ads=byName(a,'Digital Static holographic panels'),matrix=new T.Matrix4(),point=new T.Vector3();
 for(let i=0;i<ads.count;i++){ads.getMatrixAt(i,matrix);point.setFromMatrixPosition(matrix);const across=(point.x-start.x)*Math.cos(rotated.heading)-(point.z-start.z)*Math.sin(rotated.heading);assert(Math.abs(across)>start.radius!+10);}
 a.setStart(rotated,[rotated]);f.clock=.1;a.update(f);assert.equal(ads.count,2);const positions=new Set();
 for(let i=0;i<ads.count;i++){ads.getMatrixAt(i,matrix);point.setFromMatrixPosition(matrix);positions.add(point.toArray().join(','));}assert.equal(positions.size,ads.count);a.dispose();
});

test('invalid participants, duplicate identities and malformed clocks cannot leak unsafe matrices',()=>{
 const a=new SkyCircuitAtmosphere(new T.Scene(),start,{route:Array.from({length:200},()=>start)});assert.equal(a.snapshot.routeGates,128);
 const p=racer(),f=frame([p,p,{...p,id:'bad',x:NaN},{...p,id:'rank',place:0},{...p,id:'speed',speed:Infinity}]);a.update(f);assert.equal(a.snapshot.engines,2);
 for(const m of meshes(a))for(const value of m.instanceMatrix.array)assert(Number.isFinite(value));
 f.clock=NaN;assert.deepEqual(a.update(f),{engineWash:0,enginePan:0,cheer:0});assert.equal(a.snapshot.active,false);a.dispose();
 assert.throws(()=>new SkyCircuitAtmosphere(new T.Scene(),{...start,y:NaN}),RangeError);
});

test('dispose removes the scene branch and releases each instanced buffer, geometry, material and owned texture exactly once',()=>{
 const scene=new T.Scene(),a=new SkyCircuitAtmosphere(scene,start,{route});
 let instanceDisposals=0,geometryDisposals=0,materialDisposals=0,textureDisposals=0;
 const materials=new Set<T.Material>();
 for(const m of meshes(a)){m.addEventListener('dispose',()=>instanceDisposals++);m.geometry.addEventListener('dispose',()=>geometryDisposals++);materials.add(m.material as T.Material);}
 for(const m of materials){m.addEventListener('dispose',()=>materialDisposals++);if(m instanceof T.ShaderMaterial&&m.uniforms.atlas)(m.uniforms.atlas.value as T.Texture).addEventListener('dispose',()=>textureDisposals++);}
 a.dispose();a.dispose();assert.equal(scene.children.length,0);assert.equal(instanceDisposals,8);assert.equal(geometryDisposals,8);assert.equal(materialDisposals,7);assert.equal(textureDisposals,1);
 assert.equal(a.snapshot.geometries,0);assert.equal(a.snapshot.materials,0);assert.equal(a.snapshot.textures,0);assert.equal(a.snapshot.active,false);
 assert.deepEqual(a.update(frame([racer()])),{engineWash:0,enginePan:0,cheer:0});assert.equal(scene.children.length,0);
});
