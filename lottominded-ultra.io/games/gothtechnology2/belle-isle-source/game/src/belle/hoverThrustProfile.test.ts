import test from 'node:test';
import assert from 'node:assert/strict';
import {HoverController,type HoverInput} from './hoverController.ts';
import type {ParkTerrain} from './terrain.ts';
import {HOVER_TOP_SPEED} from './speedUnits.ts';
import {THRUST_PROFILES,CANDIDATE_BANK_LIMIT,thrustBank,thrustAcceleration,groundWindScale,hoverV3Preview,hoverProfileForVehicle,previewWeatherWind,thrustCameraVibration} from './hoverThrustProfile.ts';
import {WeatherState} from './weatherState.ts';
const flat={land:()=>true,height:()=>2,raycastFlight:()=>null,obstructed:()=>false} as unknown as ParkTerrain;
const idle:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false};
const start={x:0,y:12,z:0,heading:0};
function run(c:HoverController,seconds:number,input=idle,hz=120){for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input);}
function flight(profile:'legacy'|'hoverbike'|'jetson',terrain=flat){const c=new HoverController(terrain,start,undefined,profile);assert(c.startFlight(start));return c;}
test('candidate profile keeps old bank envelope and zero bank produces zero yaw',()=>{
 for(const p of Object.values(THRUST_PROFILES)){
  assert.equal(thrustBank(p,0,0,1,25,1/120).yaw,0);
  let bank=0;
  for(let i=0;i<240;i++)bank=thrustBank(p,bank,1,1,25,1/120).bank;
  assert(bank>0&&bank<=CANDIDATE_BANK_LIMIT);
  assert(thrustBank(p,bank,0,1,25,1/120).yaw>0);
  assert(groundWindScale(p,.15)<groundWindScale(p,5.15));
  assert.equal(groundWindScale(p,5.15),1);
  assert.equal(thrustAcceleration(p,1,100,20,1,0),0);
 }
});
test('default construction remains exactly the explicit legacy profile in both modes',()=>{
 for(const mode of ['classic','drone'] as const){
  const a=new HoverController(flat,start),b=flight('legacy');a.setMode(mode);b.setMode(mode);assert(a.startFlight(start));assert(b.startFlight(start));
  for(const input of [{...idle,throttle:1},{...idle,steer:.5,lift:.2},{...idle,boost:true,throttle:.8,wind:{x:.3,z:.1}},{...idle,brake:true},idle]){
   for(let i=0;i<120;i++){a.advance(1/120,input);b.advance(1/120,input);assert.deepEqual(a.pose,b.pose);assert.equal(a.boostEnergy,b.boostEnergy);}
  }
 }
});
test('candidate bike accelerates faster; Jetson coasts longer at matched speed',()=>{
 const a=flight('hoverbike'),b=flight('jetson');
 run(a,1,{...idle,throttle:1});run(b,1,{...idle,throttle:1});
 assert(a.pose.speed>b.pose.speed);
 for(const c of [a,b]){c.stop();run(c,40,{...idle,throttle:1});assert(c.pose.speed<=HOVER_TOP_SPEED+1e-8);}
 const a0=a.pose.speed,b0=b.pose.speed;run(a,2);run(b,2);assert(b.pose.speed/b0>a.pose.speed/a0);
});
test('Jetson Standard reproduces original steering at matched speed and Sport tightens the turn',()=>{
 const original=flight('legacy'),standard=flight('jetson'),sport=flight('jetson');
 sport.jetsonSportSteering=true;
 for(const c of [original,standard,sport]){
  c.cruiseSpeed=20;
  run(c,10,{...idle,reducedMotion:true});
 }
 for(let i=0;i<120;i++){
  for(const c of [original,standard,sport])c.advance(1/120,{...idle,reducedMotion:true,steer:.8});
  assert.equal(standard.pose.heading,original.pose.heading);
  assert.equal(standard.pose.roll,original.pose.roll);
  assert.equal(standard.pose.z,original.pose.z);
 }
 assert(Math.abs(sport.pose.heading)>Math.abs(standard.pose.heading)*1.45);
 assert(Math.abs(sport.pose.x)>Math.abs(standard.pose.x)*1.3);
 assert.equal(sport.pose.y,standard.pose.y);
});
test('free-flight hover has bounded vertical motion that fades near the ground and with reduced motion',()=>{
 const heights:Record<'hoverbike'|'jetson',number>={hoverbike:0,jetson:0};
 for(const profile of ['hoverbike','jetson'] as const){
  const high=flight(profile),low=flight(profile),reduced=flight(profile);
  assert(low.startFlight({...start,y:3.4}));
  let peak=0,nearGroundPeak=0;
  for(let i=0;i<1200;i++){
   high.advance(1/120,idle);low.advance(1/120,idle);
   reduced.advance(1/120,{...idle,reducedMotion:true});
   peak=Math.max(peak,Math.abs(high.pose.y-start.y));
   nearGroundPeak=Math.max(nearGroundPeak,Math.abs(low.pose.y-3.4));
  }
  assert(peak>.06&&peak<.25);
  assert(nearGroundPeak<.04);
  assert.equal(reduced.pose.y,start.y);
  heights[profile]=peak;
  high.land();run(high,5);
  assert(high.landed);
 }
 assert(heights.jetson>heights.hoverbike*1.4);
});
test('releasing lift carries upward momentum and then settles at the commanded altitude',()=>{
 const a=flight('hoverbike'),b=flight('jetson'),quiet={...idle,reducedMotion:true};
 for(const c of [a,b]){
  run(c,1,{...quiet,lift:1});
  const y=c.pose.y;
  run(c,.25,quiet);
  assert(c.pose.y>y+.65);
  run(c,6,quiet);
  assert(Math.abs(c.pose.y-2-c.clearance)<.001);
  assert(Math.abs(c.pose.lift)<.001);
 }
});
test('high flight rides over terrain changes with inertia and low flight keeps skid clearance',()=>{
 let floor=2;
 const terrain={...flat,height:()=>floor} as unknown as ParkTerrain;
 const legacy=flight('legacy',terrain),jetson=flight('jetson',terrain),low=flight('hoverbike',terrain);
 assert(low.startFlight({...start,y:3.4}));
 const quiet={...idle,reducedMotion:true};
 for(const c of [legacy,jetson,low])run(c,.1,quiet);
 floor=3;
 for(const c of [legacy,jetson,low])run(c,.35,quiet);
 assert(jetson.pose.y-start.y<(legacy.pose.y-start.y)*.5);
 assert(low.pose.y>=floor+.15);
 run(jetson,7,quiet);
 assert(Math.abs(jetson.pose.y-floor-jetson.clearance)<.001);
});
test('candidate profiles use existing swept wall and gear ceiling',()=>{
 for(const profile of ['hoverbike','jetson'] as const){
  const wall={...flat,raycastFlight:(o:{z:number},d:{z:number},max:number)=>d.z>0&&o.z+max>=12?Math.max(0,12-o.z):null} as unknown as ParkTerrain;
  const c=flight(profile,wall);run(c,10,{...idle,throttle:1});
  assert(c.collision);assert(c.pose.z+1.3<=12.001);assert.equal(c.pose.speed,0);
  const d=flight(profile);run(d,45,{...idle,throttle:1,boost:true});assert(d.pose.speed<=HOVER_TOP_SPEED+1e-8);
  run(d,12,{...idle,lift:1});assert(d.clearance<=36);
 }
});
test('candidate mixed flight has matching 30/120 Hz paths',()=>{
 for(const profile of ['hoverbike','jetson'] as const){
  const a=flight(profile),b=flight(profile);
  for(const input of [{...idle,throttle:1},{...idle,throttle:.7,steer:.4,lift:.4},{...idle,steer:-.3},{...idle,brake:true},idle]){run(a,3,input,30);run(b,3,input,120);}
  assert(Math.hypot(a.pose.x-b.pose.x,a.pose.y-b.pose.y,a.pose.z-b.pose.z)<.02);
  assert(Math.abs(a.pose.roll)<=CANDIDATE_BANK_LIMIT+1e-9);
 }
});

test('normal rides select vehicle thrust and explicit legacy or ambiguous URLs keep legacy',()=>{
 assert(hoverV3Preview(''));assert(hoverV3Preview('?profile=1'));assert(!hoverV3Preview('?hoverPhysics=legacy'));assert(!hoverV3Preview('?hoverPhysics=v3&hoverPhysics=legacy'));
 assert(hoverV3Preview('?hoverPhysics=v3'));assert.equal(hoverProfileForVehicle('hoverbike',true),'hoverbike');assert.equal(hoverProfileForVehicle('jetson:maverick',true),'jetson');
 assert.equal(hoverProfileForVehicle('jetson',false),'legacy');assert.equal(hoverProfileForVehicle('corleo',true),'legacy');
});
test('Sky Circuit lock and drone mode preserve legacy trajectories in a preview vehicle',()=>{
 for(const mode of ['classic','drone'] as const){
  const a=flight('hoverbike'),b=flight('legacy');a.setMode(mode);b.setMode(mode);
  a.setRaceThrustLock(true);assert(a.startFlight(start));assert(b.startFlight(start));
  assert.equal(a.activeThrustProfile,'legacy');
  for(const input of [{...idle,throttle:1},{...idle,steer:.35,lift:.3,wind:{x:.3,z:.2}},{...idle,boost:true,throttle:.8},idle]){
   for(let i=0;i<120;i++){a.advance(1/120,input);b.advance(1/120,input);assert.deepEqual(a.pose,b.pose);assert.equal(a.engineVibration,0);}
  }
  a.setRaceThrustLock(false);assert.equal(a.activeThrustProfile,mode==='classic'?'hoverbike':'legacy');
 }
});
test('camera-only vibration is bounded, gated by actual throttle and reset on stop',()=>{
 for(const mode of ['hoverbike','jetson'] as const){
  assert.equal(thrustCameraVibration(mode,.7,.31),0);
  assert.equal(thrustCameraVibration(mode,NaN,.31),0);
  for(let i=0;i<1000;i++)assert(Math.abs(thrustCameraVibration(mode,1,i/120))<=.0025);
  const c=flight(mode);run(c,1,{...idle,throttle:1});let seen=false;
  for(let i=0;i<120;i++){c.advance(1/120,{...idle,throttle:1});seen ||= c.engineVibration!==0;}
  assert(seen);c.stop();assert.equal(c.engineVibration,0);
  c.setRaceThrustLock(true);assert.equal(c.engineVibration,0);
 }
});
test('shared weather wind is bounded, altitude-aware and weaker for Jetson',()=>{
 const state=new WeatherState({windSpeed:20,windDirection:1.2,mode:'storm'});
 const frame=state.update(1/30,{running:true,reducedMotion:false,quality:'high'});
 const a=previewWeatherWind('hoverbike',frame,0,0,0)!,b=previewWeatherWind('jetson',frame,0,0,0)!;
 assert(Math.hypot(a.x,a.z)<=.8+1e-10);assert(Math.hypot(b.x,b.z)<Math.hypot(a.x,a.z));
 assert.equal(previewWeatherWind('legacy',frame,0,0,0),undefined);
 assert.equal(previewWeatherWind('hoverbike',{...frame,windX:NaN},0,0,0),undefined);
 const high=previewWeatherWind('jetson',frame,0,100,0)!;assert(Math.hypot(high.x,high.z)>Math.hypot(b.x,b.z));
});
