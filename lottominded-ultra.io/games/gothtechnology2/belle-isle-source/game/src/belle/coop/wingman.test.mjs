import test from 'node:test';
import assert from 'node:assert/strict';
import {PairSimulation} from './simulation.ts';
import {assignPlayer,defaultPair} from './coop.ts';
const command=(extra={})=>({throttle:1,steer:0,lift:0,hop:false,recover:false,interact:false,brake:false,wingman:false,...extra});
const ground=()=>({sampleGround(_x,_z,out){Object.assign(out,{height:2,surface:'pavement',offCourse:false});out.normal={x:0,y:1,z:0};return out;},raycast:()=>null,raycastObstacle:()=>null,raycastFlight:()=>null,map:{water:[]},land:()=>true,height:()=>2,obstructed:()=>false});
function setup(terrain=ground()){
 const sim=new PairSimulation(terrain,defaultPair().map((p,i)=>assignPlayer(i,p)),{x:0,y:2,z:0,heading:0});
 sim.hovers.forEach((h,i)=>assert(h.startFlight({x:0,y:10,z:i*12,heading:0})));
 return sim;
}
function advance(sim,seconds,inputs=[command(),command()],hz=120){for(let i=0;i<Math.round(seconds*hz);i++)sim.advance(1/hz,inputs);}

test('two real hover controllers earn charge and accelerate together only on coordinated input',()=>{
 const sim=setup(),baseline=setup();advance(sim,5);advance(baseline,5);
 const charged=sim.wingman.snapshot();assert(charged.energy>.25);assert.equal(charged.drafting,'coop-p1');assert.equal(charged.leader,'coop-p2');
 const before=sim.hovers.map(h=>h.pose.speed);sim.advance(1/120,[command({wingman:true}),command({wingman:true})]);baseline.advance(1/120,[command(),command()]);
 for(let i=0;i<2;i++){assert(sim.hovers[i].pose.speed>baseline.hovers[i].pose.speed);assert(sim.hovers[i].pose.speed-before[i]<18/120);}
 advance(sim,.5,[command({wingman:true}),command({wingman:true})]);advance(baseline,.5);
 for(let i=0;i<2;i++)assert(sim.hovers[i].pose.speed>baseline.hovers[i].pose.speed+2);
 assert(Math.abs(sim.hovers[1].pose.z-sim.hovers[0].pose.z-12)<1e-7,'shared acceleration must not pull or teleport teammates');
 assert(sim.wingman.snapshot().energy<charged.energy);
});

test('one local pilot braking cancels shared thrust immediately and recovery clears the reserve',()=>{
 const sim=setup();advance(sim,5);advance(sim,.3,[command({wingman:true}),command({wingman:true})]);const speed=sim.hovers[0].pose.speed;
 sim.advance(1/120,[command({brake:true,wingman:true}),command({wingman:true})]);
 assert(sim.hovers[0].pose.speed<=speed-.14999);assert.equal(sim.wingman.snapshot().boost,0);assert(sim.hovers.every(h=>h.wingmanBoost===0));
 sim.recover(0);assert.equal(sim.wingman.snapshot().energy,0);assert.equal(sim.wingman.snapshot().boost,0);
});

test('local pause freezes charge and cannot resume a held combined boost',()=>{
 const sim=setup();advance(sim,5);const charge=sim.wingman.snapshot().energy;
 sim.advance(10,[command({wingman:true}),command({wingman:true})],true);assert.equal(sim.wingman.snapshot().energy,charge);assert.equal(sim.wingman.snapshot().boost,0);
 advance(sim,2,[command({wingman:true}),command({wingman:true})]);assert.equal(sim.wingman.snapshot().boost,0);
});

test('boosted local partners retain swept world and peer collision protection',()=>{
 const terrain=ground(),sim=setup(terrain);advance(sim,5);const wall=sim.hovers[1].pose.z+8;
 terrain.raycastFlight=(o,d,max)=>d.z>0&&o.z+max>=wall?Math.max(0,wall-o.z):null;
 for(let i=0;i<240;i++){
  sim.advance(1/120,[command({wingman:true}),command({wingman:true})]);
  assert(sim.hovers.every(h=>h.pose.z+1.3<=wall+.001));assert(sim.hovers[1].pose.z-sim.hovers[0].pose.z>2.79,'partners cannot pass through each other');
 }
 assert(sim.hovers[1].collision);assert.equal(sim.hovers[1].pose.speed,0);assert.equal(sim.wingman.snapshot().boost,0);
});

test('mixed wheel and hover crews cannot create a flight energy pool',()=>{
 const choices=defaultPair();choices[1]={...choices[1],vehicleId:'euc'};
 const sim=new PairSimulation(ground(),choices.map((p,i)=>assignPlayer(i,p)),{x:0,y:2,z:0,heading:0});
 sim.hovers[0].startFlight({x:0,y:10,z:0,heading:0});advance(sim,5,[command({wingman:true}),command({wingman:true})]);
 assert.equal(sim.wingman.snapshot().energy,0);assert.equal(sim.wingman.snapshot().pair,null);
});

test('real tandem flight and pool consumption agree at30,60 and120 render Hz',()=>{
 const output=[];for(const hz of [30,60,120]){const sim=setup();advance(sim,5,undefined,hz);advance(sim,.5,[command({wingman:true}),command({wingman:true})],hz);output.push({state:sim.wingman.snapshot(),poses:sim.hovers.map(h=>({...h.pose}))});}
 assert.deepEqual(output[1],output[0]);assert.deepEqual(output[2],output[0]);
});
