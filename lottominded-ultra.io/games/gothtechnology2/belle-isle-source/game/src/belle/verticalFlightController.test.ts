import test from 'node:test';
import assert from 'node:assert/strict';
import {HoverController,type HoverInput} from './hoverController.ts';
import type {ParkTerrain} from './terrain.ts';
import {VerticalFlightController,flightDensity,verticalFlightPreview,verticalPrefetchRadius,MAX_ASCENT_SPEED,MAX_DESCENT_SPEED,EXPLORATION_FLIGHT_CEILING} from './verticalFlightController.ts';
const flat={land:()=>true,height:()=>2,raycastFlight:()=>null,obstructed:()=>false} as unknown as ParkTerrain;
const idle:HoverInput={throttle:0,steer:0,lift:0,brake:false,boost:false,reducedMotion:true};
const spawn={x:0,z:0,heading:0},start={...spawn,y:12};
const run=(c:HoverController,seconds:number,input=idle,hz=120)=>{for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input);};
function flight(profile:'hoverbike'|'jetson',enabled=true,obstacle?:ConstructorParameters<typeof HoverController>[2]){
 const c=new HoverController(flat,spawn,obstacle,profile);c.setVerticalExploration(enabled);assert(c.startFlight(start));return c;
}
test('Flight V2 envelope and atmospheric scaling are bounded and preserve the low-flight curve',()=>{
 const policy=new VerticalFlightController();assert.equal(EXPLORATION_FLIGHT_CEILING,399);assert.equal(flightDensity(36),1);assert(flightDensity(399)<.97&&flightDensity(399)>.95);assert.equal(flightDensity(800),flightDensity(399));assert.equal(flightDensity(Infinity),1);
 assert.equal(policy.command(20,1,5,1/120),20+5/120);assert.equal(policy.command(399,1,5,1/120),399);assert.equal(policy.command(800,1,5,1/120),399);
 assert.equal(policy.velocity(10,10000,1/120,399),0);assert.equal(policy.velocity(10,10000,1/120,800),0);
 assert(policy.velocity(-10,-10000,1/120,300)>=-MAX_DESCENT_SPEED);
 assert.equal(verticalPrefetchRadius(60),0);assert(verticalPrefetchRadius(399)>verticalPrefetchRadius(100));assert(Math.abs(verticalPrefetchRadius(399)-621.2)<1e-8);assert.equal(verticalPrefetchRadius(100000),verticalPrefetchRadius(399));
 for(const s of ['', '?flightV2=0','?flightV2=1&flightV2=1','?flightV2=1&flightV2=0'])assert(!verticalFlightPreview(s));
 assert(verticalFlightPreview('?flightV2=1'));
});
test('opt-in low flight is exactly equal to the existing profile on an unobstructed route',()=>{
 for(const profile of ['hoverbike','jetson'] as const){
  const a=flight(profile,false),b=flight(profile,true);
  for(const input of [{...idle,throttle:1},{...idle,lift:.2,steer:.5},idle,{...idle,brake:true}]){
   for(let i=0;i<120;i++){a.advance(1/120,input);b.advance(1/120,input);assert.deepEqual(a.pose,b.pose);assert.equal(a.clearance,b.clearance);}
  }
 }
});
for(const profile of ['hoverbike','jetson'] as const)test(profile+' completes full 399m climb, holds ceiling, and descends safely',()=>{
 const c=flight(profile);assert.equal(c.flightCeiling,399);
 const ascent={...idle,lift:1};let peak=0;
 for(let i=0;i<240*120;i++){
  const p=c.advance(1/120,ascent);peak=Math.max(peak,p.y-2);
  assert(Number.isFinite(p.y+p.lift));assert(p.y<=401+1e-7);assert(p.lift<=MAX_ASCENT_SPEED+1e-7);assert(!c.collision);
 }
 assert(peak>=398.5);for(let i=0;i<10*120;i++){const p=c.advance(1/120,idle);assert(Math.abs(p.y-401)<.01);assert(Math.abs(p.lift)<.01);}
 c.land();
 for(let i=0;i<240*120&&!c.landed;i++){const p=c.advance(1/120,idle);assert(p.y>=2.15);assert(p.lift>=-MAX_DESCENT_SPEED-1e-7);assert(Number.isFinite(p.y+p.lift));}
 assert(c.landed);assert(c.exitPoint());
});
test('30/120 Hz runs agree at an expanded clearance and explicit mode boundaries keep authored limits',()=>{
 const a=flight('jetson'),b=flight('jetson');
 run(a,65,{...idle,lift:1},30);run(b,65,{...idle,lift:1},120);
 assert(a.pose.y>300&&b.pose.y>300);assert(Math.abs(a.pose.y-b.pose.y)<.001);
 a.setRaceThrustLock(true);assert.equal(a.flightCeiling,36);assert(a.pose.y<=38);
 assert(!a.startFlight({...start,y:100}));
 b.setMode('drone');assert.equal(b.flightCeiling,36);assert(b.pose.y<=38);
});
test('expanded flight vertical sweeps include the original dynamic obstacle callback',()=>{
 let checks=0;const roof=({y}:{y:number},d:{y:number},max:number)=>{if(d.y<=0)return null;checks++;const distance=22-y;return distance>=0&&distance<=max?distance:null;};
 const c=flight('hoverbike',true,roof);let collisions=0;
 for(let i=0;i<10*120;i++){c.advance(1/120,{...idle,lift:1});if(c.collision)collisions++;assert(c.pose.y+1.95<=22+.08);}
 assert(checks>0&&collisions>0);
});
test('legacy and unselected mode never accept high-altitude course spawns',()=>{
 const c=new HoverController(flat,spawn);c.setVerticalExploration(true);assert.equal(c.flightCeiling,36);assert(!c.startFlight({...start,y:100}));
 const a=flight('hoverbike');assert(!a.startFlight({...start,y:100}));a.setVerticalExploration(false);assert.equal(a.flightCeiling,36);
});
