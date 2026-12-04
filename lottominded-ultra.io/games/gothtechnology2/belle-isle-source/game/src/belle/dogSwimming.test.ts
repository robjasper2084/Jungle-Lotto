import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DogView} from '../detroit/dog-view.ts';
import type {DogCompanion} from '../detroit/companion.ts';
import {DogSwimming,DOG_WATER_LIMITS,dogEntryPoint,dogWaterPathClear,inDogSwimLane,nearestDogSwimEntry,type DogWaterEnvironment,type DogSwimEntry,type SwimmingDog} from './dogSwimming.ts';
import {createDogSwimmingNavigation} from './dogSwimmingNavigation.ts';
import {installDogWetCoat} from './dogSwimmingCoat.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';

const entry:DogSwimEntry={id:'test-beach',x:0,z:0,nx:1,nz:0,distance:11};
const env:DogWaterEnvironment={
 sample(x,z){if(x>36||Math.abs(z)>8)return null;return{floor:x<0?.12-x*.03:-.12-x*.085-x*x*.0015,surface:0,wet:x>=0,dx:0,dz:0};},clear:()=>true
};
const dog=():SwimmingDog=>({x:-3,y:.21,z:0,heading:Math.PI/2,speed:0,groundPitch:0,groundRoll:0,sit:0,lie:0});
function advance(swim:DogSwimming,d:SwimmingDog,seconds:number,hz=60,reduced=false){for(let i=0;i<seconds*hz;i++)swim.update(d,1/hz,reduced);}

test('a commanded excursion walks into shallow water, swims in deep water, and returns through its original entry',()=>{
 const d=dog(),swim=new DogSwimming(env),seen=new Set<string>();assert(swim.start(entry,d));
 for(let i=0;i<1200;i++){swim.update(d,1/60);seen.add(swim.mode);assert(inDogSwimLane(entry,d.x,d.z));if(swim.trip==='treading')break;}
 assert.deepEqual(seen,new Set(['land','wading','swimming']));assert.equal(swim.trip,'treading');assert(d.x>10.7);assert(d.y>=-.56&&d.y<-.44);assert((d.swimBlend??0)>.98);assert(swim.wetness>.98);
 swim.returnToShore();advance(swim,d,14);assert.equal(swim.trip,'idle');assert.equal(swim.mode,'land');assert(Math.abs(d.x+3)<.2);assert(d.y>.12);assert.equal(d.sit,0);
 const wet=swim.wetness;advance(swim,d,10);assert(swim.wetness<wet-.2&&swim.wetness>0,'Coat dries gradually after reaching the beach');
});

test('buoyancy and swimming displacement agree at 30, 60, and 120 Hz; pauses and reduced motion do not advance paddling',()=>{
 const states=[30,60,120].map(hz=>{const d=dog(),swim=new DogSwimming(env);swim.start(entry,d);advance(swim,d,10,hz);return{d,swim};});
 for(const {d}of states.slice(1))for(const key of ['x','y','z','wetness','swimBlend'] as const)assert(Math.abs((d[key]??0)-(states[0].d[key]??0))<1e-8,key);
 const {d,swim}=states[0],before={...d};swim.update(d,0);assert.deepEqual(d,{...before,reducedMotion:false});
 const phase=d.paddlePhase;advance(swim,d,1,60,true);assert.equal(d.paddlePhase,phase);assert.equal(d.reducedMotion,true);
 swim.update(d,60,true);assert(Math.abs(d.x-before.x)<1,'Stalled frames are clamped; no catch-up teleport');
});

test('physical-solid capsule checks stop water travel without tunnelling and permit the clear reverse path',()=>{
 let wall=false;
 const blocked={...env,clear:(a:{x:number},b:{x:number},radius:number)=>!wall||!(Math.max(a.x,b.x)+radius>=5&&Math.min(a.x,b.x)-radius<=5)};
 const d=dog(),swim=new DogSwimming(blocked);assert(swim.start(entry,d));advance(swim,d,2);wall=true;advance(swim,d,10);
 assert(swim.blocked);assert(d.x<5-DOG_WATER_LIMITS.radius);assert.equal(d.speed,0);
 swim.returnToShore();advance(swim,d,12);assert.equal(swim.trip,'idle');assert(d.x<0);
 assert(!dogWaterPathClear(blocked,{x:0,z:0},{x:11,z:0}), 'Long sweep cannot skip a thin obstacle');
});

test('ungraded water, dry gaps, too-distant launches and invalid values never authorize a swim',()=>{
 const gap={...env,sample:(x:number,z:number)=>x>4.2&&x<4.5?null:env.sample(x,z)};
 assert(!new DogSwimming(gap).start(entry,dog()));assert(!new DogSwimming(env).start({...entry,distance:40},dog()));
 assert.equal(nearestDogSwimEntry([entry],env,{x:-100,z:0}),undefined);
 assert(!dogWaterPathClear(env,{x:-2,z:0},{x:2,z:0},true));assert(!inDogSwimLane(entry,4,3));
 const d=dog(),swim=new DogSwimming(env);swim.update(d,NaN);assert.equal(d.x,-3);assert.equal(d.wetness,0);
});

test('Sit/Stay/Down in deep water hold a buoyant paddle pose until recalled',()=>{
 const d=dog(),swim=new DogSwimming(env);swim.start(entry,d);advance(swim,d,10);swim.hold();d.sit=d.lie=1;
 const x=d.x,phase=d.paddlePhase;advance(swim,d,1);assert.equal(swim.trip,'treading');assert.equal(d.x,x);assert.equal(d.sit,0);assert.equal(d.lie,0);assert.notEqual(d.paddlePhase,phase);assert(d.y>-.56);
 advance(swim,d,40);assert.equal(swim.trip,'treading');assert.equal(d.x,x);swim.returnToShore();advance(swim,d,14);assert.equal(swim.trip,'idle');assert(d.x<0);
});

test('actual Belle Isle mapped beach lanes retain land-only rider collision and use the visible beach bed',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap,terrain=new ParkTerrain(map),water=new DisplayedWaterSurface(map,terrain);
 water.setQuality('smooth');const nav=createDogSwimmingNavigation(terrain,water);assert(nav.entries.length>0);
 const e=nav.entries.slice().sort((a,b)=>Math.hypot(a.x-1949,a.z-184)-Math.hypot(b.x-1949,b.z-184))[0];
 const land=dogEntryPoint(e,-3),d={...dog(),...land,y:terrain.height(land.x,land.z)},swim=new DogSwimming(nav.environment);assert(swim.start(e,d));
 const modes=new Set<string>();for(let i=0;i<1500;i++){swim.update(d,1/60);modes.add(swim.mode);if(swim.trip==='treading')break;}
 assert(modes.has('wading')&&modes.has('swimming'));assert.equal(swim.trip,'treading');assert(water.isWater(d.x,d.z));assert(!terrain.land(d.x,d.z));
 const sample=nav.environment.sample(d.x,d.z)!;assert(sample.floor<-.9&&sample.surface===0);assert(d.y>sample.floor);
 const length=Math.hypot(d.x-land.x,d.z-land.z),blocked=terrain.raycastObstacle({x:land.x,y:.6,z:land.z},{x:(d.x-land.x)/length,y:0,z:(d.z-land.z)/length},length,.28);
 assert.notEqual(blocked,null,'Rider water boundary remains in the original obstacle sampler');
 swim.returnToShore();advance(swim,d,16);assert.equal(swim.trip,'idle');assert(terrain.land(d.x,d.z));
});

test('wet-coat material copies isolate the cabin asset, share texture storage, and restore owned resources',()=>{
 const texture=new T.Texture(),original=new T.MeshStandardMaterial({color:0xad8a69,roughness:.8,map:texture}),mesh=new T.Mesh(new T.BoxGeometry(),original),root=new T.Group();root.add(mesh);
 const coat=installDogWetCoat(root),copy=mesh.material as T.MeshStandardMaterial;assert.notEqual(copy,original);assert.equal(copy.map,texture);
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];copy.onBeforeCompile(shader,{} as T.WebGLRenderer);coat.update(.8);
 assert.equal(shader.uniforms.dogWetness.value,.8);assert.match(shader.fragmentShader,/roughnessFactor = mix/);assert.equal(original.roughness,.8);assert.equal(original.color.getHex(),0xad8a69);
 let disposed=0;copy.addEventListener('dispose',()=>disposed++);coat.dispose();coat.dispose();assert.equal(mesh.material,original);assert.equal(disposed,1);original.dispose();mesh.geometry.dispose();texture.dispose();
});

test('actual Boerboel skeleton receives opposed paddle strokes, keeps its head above water, and freezes with reduced motion',async()=>{
 const bytes=readFileSync(new URL('../../public/exports/glb/DS_Boerboel_01/DS_Boerboel_Elmwood.glb',import.meta.url));
 const loader=new GLTFLoader();loader.register(()=>({name:'CPU_ONLY_DOG_TEXTURES',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const asset=await loader.parseAsync(Uint8Array.from(bytes).buffer,''),view=new DogView(asset),d={...dog(),y:-.48,swimBlend:1,paddlePhase:.25,waterMode:'swimming',reducedMotion:false};
 view.update(d as unknown as DogCompanion,1/60);assert.equal(view.gait,'swim');
 const fore=view.model.getObjectByName('front_upper_L')!,first=fore.quaternion.clone();d.paddlePhase=.75;view.update(d as unknown as DogCompanion,0);assert(first.angleTo(fore.quaternion)>.5);
 d.reducedMotion=true;view.update(d as unknown as DogCompanion,0);const held=fore.quaternion.clone();d.paddlePhase=.1;view.update(d as unknown as DogCompanion,0);assert(held.angleTo(fore.quaternion)<1e-6);
 view.root.updateMatrixWorld(true);const head=view.model.getObjectByName('head')!.getWorldPosition(new T.Vector3());assert(head.y>.12,`Breathing pose stays above displayed water: ${head.y}`);
 const originalFore=asset.scene.getObjectByName('front_upper_L')!;assert.notEqual(originalFore,fore,'Other dog instances have independent skeletons');view.mixer.stopAllAction();view.mixer.uncacheRoot(view.model);
});
