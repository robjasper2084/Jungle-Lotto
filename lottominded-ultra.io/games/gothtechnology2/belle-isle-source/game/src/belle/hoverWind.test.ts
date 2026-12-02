import test from 'node:test';
import assert from 'node:assert/strict';
import {HoverController,type FlightMode,type HoverInput} from './hoverController.ts';
import {HOVER_TOP_SPEED} from './speedUnits.ts';
import type {ParkTerrain} from './terrain.ts';

const terrain={height:()=>0,land:()=>true,obstructed:()=>false,raycastFlight:()=>null} as unknown as ParkTerrain;
const idle:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false};
const gust={...idle,wind:{x:.8,z:0}},start={x:0,y:12,z:0,heading:0};
function flight(mode:FlightMode,ground=terrain){const c=new HoverController(ground,start);c.setMode(mode);assert(c.startFlight(start));return c;}
function advance(c:HoverController,seconds:number,input:HoverInput=idle,hz=120){for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input);}

test('omitted, zero and invalid wind preserve the exact ordinary controller path',()=>{
 for(const mode of ['classic','drone'] as const){
  const normal=flight(mode),zero=flight(mode),invalid=flight(mode);
  for(const input of [{...idle,throttle:1},{...idle,throttle:.4,steer:.4,strafe:.3},{...idle,throttle:.6,steer:-.6,wingmanBoost:1},{...idle,throttle:1,boost:true},{...idle,brake:true},idle]){
   for(let i=0;i<120;i++){
    normal.advance(1/60,input);zero.advance(1/60,{...input,wind:{x:0,z:0}});invalid.advance(1/60,{...input,wind:{x:NaN,z:1}});
    assert.deepEqual(zero.pose,normal.pose);assert.deepEqual(invalid.pose,normal.pose);assert.equal(zero.boostEnergy,normal.boostEnergy);
   }
  }
 }
});

test('wind enters, reverses and releases smoothly within acceleration and drift bounds',()=>{
 for(const mode of ['classic','drone'] as const){
  const c=flight(mode);let previous={x:0,z:0};
  for(const input of [gust,{...gust,wind:{x:-1e6,z:0}},idle]){
   for(let frame=0;frame<12*120;frame++){
    const before={...c.pose};c.advance(1/120,input);const velocity={x:(c.pose.x-before.x)*120,z:(c.pose.z-before.z)*120};
    assert(Math.hypot(velocity.x,velocity.z)<=.65+1e-9);
    assert(Math.hypot(velocity.x-previous.x,velocity.z-previous.z)<=.8/120+1e-8,'the gust vector cannot snap at onset or reversal');previous=velocity;
   }
  }
  assert.equal(c.pose.speed,0);const x=c.pose.x;advance(c,1);assert.equal(c.pose.x,x,'neutral settles completely after release');
 }
});

test('brake, clutch, neutral, landing, stop and recovery clear the gust immediately',()=>{
 for(const mode of ['classic','drone'] as const){
  for(const unsafe of [{brake:true},{clutch:.1},{clutch:1}]){
   const c=flight(mode);advance(c,3,gust);const x=c.pose.x;advance(c,.5,{...gust,...unsafe});assert.equal(c.pose.x,x);assert.equal(c.pose.speed,0);
  }
  const neutral=flight(mode);advance(neutral,3,gust);neutral.advance(1/120,{...gust,clutch:1});assert(neutral.drive.select(0,false));const neutralX=neutral.pose.x;advance(neutral,.5,gust);assert.equal(neutral.pose.x,neutralX);
  for(const action of ['land','stop','reset'] as const){const c=flight(mode);advance(c,3,gust);c[action]();const x=c.pose.x,z=c.pose.z;advance(c,.5,action==='land'?gust:idle);assert.equal(c.pose.x,x);assert.equal(c.pose.z,z);assert.equal(c.pose.speed,0);}
  const c=flight(mode);advance(c,3,gust);assert(c.startFlight(start));advance(c,.5);assert.equal(c.pose.x,0);assert.equal(c.pose.z,0);
 }
});

test('gust displacement uses every existing terrain and moving-obstacle sweep',()=>{
 const wall=(origin:{x:number},direction:{x:number},maximum:number)=>direction.x>0&&origin.x+direction.x*maximum>=2?Math.max(0,(2-origin.x)/direction.x):null;
 for(const mode of ['classic','drone'] as const){
  const c=flight(mode,{...terrain,raycastFlight:wall} as unknown as ParkTerrain);advance(c,8,gust);
  assert(c.collision);assert(c.pose.x>0);assert(c.pose.x+1.3<=2.001);assert.equal(c.pose.speed,0);
  const moving=new HoverController(terrain,start,wall);moving.setMode(mode);assert(moving.startFlight(start));advance(moving,8,gust);assert(moving.collision);assert.equal(moving.pose.speed,0);assert(moving.pose.x+1.3<=2.001);
  const stationary=c.pose.x;advance(c,.5,idle);assert.equal(c.pose.x,stationary,'collision does not leave hidden drift');
 }
});

test('wind and shared boost keep the existing speed ceiling and cruise handoff continuous',()=>{
 for(const mode of ['classic','drone'] as const){
  const c=flight(mode);for(let i=0;i<120*30;i++){
   c.advance(1/120,{...idle,throttle:1,strafe:.5,wingmanBoost:1,wind:{x:100,z:100}});assert(Math.abs(c.pose.speed)<=HOVER_TOP_SPEED+1e-9);
  }
  const speed=c.pose.speed;c.advance(.1,{...gust,brake:true});assert(c.pose.speed<speed);if(mode==='drone')assert.equal(c.pose.speed,0);
 }
 const c=flight('drone');advance(c,3,{...gust,throttle:1});assert(c.toggleCruise());c.adjustCruise(40);advance(c,7.5,gust);const speed=c.pose.speed;
 c.cancelCruise();c.advance(1/120,{...gust,throttle:.5});assert(Math.abs(c.pose.speed-speed)<.2,'the drift cannot be doubled or absorbed into dormant drone speed');
});

test('wind trajectories agree at 30, 60 and 120 Hz and zero time leaves all state still',()=>{
 for(const mode of ['classic','drone'] as const){
  const simulate=(hz:number)=>{const c=flight(mode);advance(c,3,{...gust,throttle:.6,steer:.2},hz);advance(c,2,{...gust,throttle:.6,steer:-.3,wind:{x:-.4,z:.5}},hz);advance(c,1,idle,hz);return c;};
  const expected=simulate(120);for(const hz of [30,60]){const c=simulate(hz);assert(Math.hypot(c.pose.x-expected.pose.x,c.pose.z-expected.pose.z)<.01);assert(Math.abs(c.pose.speed-expected.pose.speed)<1e-8);}
  const before={...expected.pose};expected.advance(0,gust);assert.deepEqual(expected.pose,before);
 }
});
