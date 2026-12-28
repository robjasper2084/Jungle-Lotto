import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {PaddleCamera} from './paddleCamera.ts';
import {PaddlePhysics} from './paddlePhysics.ts';
import {PaddleWake} from './paddleWake.ts';
import {PaddleFishingSession} from './paddleFishing.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {DisplayedWaterSurface} from './displayedWater.ts';

const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
const terrain=new ParkTerrain(map,true),water=new DisplayedWaterSurface(map,terrain);
for(const kind of ['kayak','canoe'] as const){
 test(kind+' camera orbits independently and restores the previous orbit and zoom after low cover',()=>{
  const sim=new PaddlePhysics(kind,terrain,water),camera=new T.PerspectiveCamera(60,4/3,.08,22000);
  const lens=new PaddleCamera(terrain,()=>true);
  assert(sim.reset(3931,-193,-1.72,true));
  const draw=()=>lens.apply(camera,sim,1/60,true,true);
  assert.equal(draw(),false);
  const start=camera.position.clone();
  lens.rotate(1.8,.42);lens.scale(1.5);draw();
  assert(camera.position.distanceTo(start)>4);
  assert.equal(sim.pose.heading,-1.72);
  const desired=camera.position.clone();
  assert(sim.reset(577.70,1420.35,1.78,true));
  assert(draw()&&lens.underDeck);
  assert(camera.position.y>1.1&&camera.position.y<1.4);
  assert(sim.reset(3931,-193,-1.72,true));draw();
  assert(!lens.underDeck&&camera.position.distanceTo(desired)<1e-6);
  lens.reset();draw();assert(camera.position.distanceTo(start)<1e-6);
  for(const view of ['Seat','Wide','Overhead','Chase']){
   lens.cycle();draw();assert.equal(lens.name,view);
   assert(camera.position.toArray().every(Number.isFinite));
   if(view==='Overhead')assert(camera.position.y>11);
  }
 });
 test(kind+' leaves a curved wake, then loses its trail at anchor without reallocating geometry',()=>{
  const sim=new PaddlePhysics(kind,terrain,water),wake=new PaddleWake(),blade=new T.Vector3();
  assert(sim.reset(3931,-193,-1.72));
  const [ribbon,eddies,spray]=wake.mesh.children as [T.Mesh,T.InstancedMesh,T.Points];
  const points=ribbon.geometry.getAttribute('position'),flow=ribbon.geometry.getAttribute('flow');
  const draw=(i:number,anchor=false,wet=false)=>{
   const p=sim.pose;
   water.prepare(i,p.x,p.z,i/60);
   sim.advance(1/60,1,i>120?.48:0,anchor);
   blade.set(p.x+.74,wet?.9:1.61,p.z);
   return wake.tick(1/60,sim,blade,water,false,12);
  };
  draw(0,true);const rim=ribbon.geometry.drawRange.count;
  assert(rim>0);assert(draw(1,false,true));assert(!draw(2,false,true));
  assert.equal(eddies.count,1);
  for(let i=3;i<240;i++)draw(i);
  assert(ribbon.geometry.drawRange.count>rim*2);
  assert(points.array.every(Number.isFinite)&&flow.array.every(Number.isFinite));
  const head=sim.pose.heading;
  let crossed=false;
  for(let i=0;i<flow.count;i++)if(flow.getY(i)>1.8&&flow.getW(i)===1){
   const side=(points.getX(i)-sim.pose.x)*Math.cos(head)-(points.getZ(i)-sim.pose.z)*Math.sin(head);
   if(Math.abs(side)>1.5)crossed=true;
  }
  assert(crossed);
  for(let i=240;i<490;i++)draw(i,true);
  assert.equal(ribbon.geometry.drawRange.count,rim);
  assert.equal(eddies.count,0);assert.equal(spray.geometry.drawRange.count,0);
  assert.equal(points,ribbon.geometry.getAttribute('position'));
  wake.clear();assert(!wake.mesh.visible);
 });
}

test('twitch timing draws earlier bites only in the paddle session, with one outcome per run',()=>{
 const onboard=new PaddleFishingSession(),bank=new PaddleFishingSession();
 onboard.paddlePlay=true;
 for(const s of [onboard,bank])s.cast(.84,.82);
 for(let i=0;i<110&&!onboard.attackWindow;i++){onboard.tick(.025,false);bank.tick(.025,false);}
 assert(onboard.attackWindow&&!bank.attackWindow);
 const oldWait=onboard.wait,bankWait=bank.wait;
 for(const s of [onboard,bank]){s.twitch();s.twitch();}
 assert.equal(onboard.twitchCount,1);assert(onboard.wait<oldWait);
 assert.equal(bank.twitchCount,0);assert.equal(bank.wait,bankWait);
 for(let i=0;i<240&&onboard.phase!=='bite';i++)onboard.tick(.025,false);
 assert(onboard.hook()&&onboard.perfectStrike);
 for(let i=0;i<100&&!onboard.running;i++)onboard.tick(.025,true);
 const pull=onboard.rodDirection,before=onboard.tension,range=onboard.lineOut;
 assert(pull);
 onboard.counter(pull);onboard.counter(pull);
 assert.equal(onboard.counters,1);assert(onboard.tension<before&&onboard.lineOut<range);
 assert.equal(onboard.rodDirection,0);
});

test('all four species stay catchable with active fishing and missed strikes break the streak',()=>{
 for(const waterKind of ['lake','river'] as const){
  const s=new PaddleFishingSession({waterKind,hour:17,windSpeed:4}),ids=new Set<number>();
  s.paddlePlay=true;
  for(const seed of [.01,.25,.45,.58,.72,.99]){
   s.phase='ready';s.cast(seed,.95);ids.add(s.catchIndex);
   let reel=false;
   for(let i=0;i<800;i++){
    if(s.attackWindow)s.twitch();
    if(s.hook())reel=true;
    if(s.rodDirection)s.counter(s.rodDirection);
    if(s.tension>.65)reel=false;
    if(s.tension<.31)reel=true;
    s.tick(.05,reel);
    if(s.progress>=1)break;
   }
   assert.equal(s.phase,'caught');assert(s.points>60&&s.perfectStrike&&s.twitchCount>0);
  }
  assert.equal(ids.size,4);assert.equal(s.streak,6);
  s.phase='ready';s.cast(.35,.5);
  for(let i=0;i<320;i++)s.tick(.05,false);
  assert.equal(s.phase,'lost');assert.equal(s.streak,0);
 }
});
