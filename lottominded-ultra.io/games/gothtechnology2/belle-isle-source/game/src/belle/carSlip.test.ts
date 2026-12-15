import {strict as assert} from 'node:assert';
import test from 'node:test';
import * as T from 'three';
import {CarController,type CarInput} from './carController.ts';
import type {ParkTerrain} from './terrain.ts';
import {TireTrails} from './tireTrails.ts';
import {TireAudio} from './tireAudio.ts';

const floor={height:()=>0,land:()=>true,obstructed:()=>false,
 bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null};
const pedals={gas:1,brake:0,steer:0,handbrake:true};
function drive(speed=0,hz=60){
 const car=new CarController(floor,{x:0,z:0,heading:0});
 car.engine=true;car.selectGear('D');car.pose.speed=speed;
 function run(input:Partial<CarInput>,seconds:number){
  for(let i=0;i<Math.round(seconds*hz);i++)car.advance(1/hz,{...pedals,...input});
 }
 return {car,run};
}
test('burnout holds still, spins only the driven axle, then launches and hooks up',()=>{
 const {car,run}=drive();
 run({},2);
 assert.equal(car.pose.distance,0);assert.equal(car.pose.speed,0);
 assert.equal(car.wheelspin,1);assert.ok(car.rearSpeed>20&&car.braking);
 run({handbrake:false},.25);assert.ok(car.pose.speed>0&&car.wheelspin>0);
 run({handbrake:false},1);assert.equal(car.rearSpeed,car.pose.speed);assert.equal(car.skid,0);
});
test('drift carries momentum across the nose, responds to countersteer and matches across frame rates',()=>{
 const slides=[30,60,120].map(hz=>{
  const {car,run}=drive(14,hz);
  run({steer:1},.5);
  const {x,heading,z}=car.pose;
  assert.ok(car.driftAngle<-.5&&heading<-.4&&Math.abs(Math.atan2(x,z))<Math.abs(heading));
  assert.ok(car.pose.speed>10);
  run({steer:-1,handbrake:false},.25);
  assert.equal(car.driftAngle,0);assert.equal(car.skid,0);
  return [x,z,heading];
 });
 assert.deepEqual(slides[0],slides[1]);assert.deepEqual(slides[1],slides[2]);
});
test('no spinning in park, neutral, reverse or engine off, and no slip after reset or impact',()=>{
 const {car,run}=drive();
 for(const gear of ['R','N','P'] as const){car.selectGear(gear);run({},.4);assert.equal(car.skid,0);}
 car.selectGear('D');car.toggleEngine();run({},.5);assert.equal(car.skid,0);
 car.toggleEngine();run({},.5);car.reset(0,0,0);assert.equal(car.skid,0);
 car.selectGear('D');car.pose.speed=12;run({steer:-1},.3);
 car.terrain.raycastObstacle=()=>.5;car.advance(1/30,{...pedals,steer:-1});
 assert.ok(car.collided);assert.equal(car.pose.speed,0);assert.equal(car.skid,0);
});
test('brake rub, tire squeal and a single stop chirp follow motion, effects volume and mute',()=>{
 const gains:number[][]=[];
 const param=(values:number[]=[])=>({value:0,setTargetAtTime:(v:number)=>values.push(v),cancelScheduledValues(){},setValueAtTime:(v:number)=>values.push(v)});
 const context={currentTime:0,destination:{},createBiquadFilter:()=>({Q:param(),frequency:param(),connect(){}}),
  createGain(){const trace:number[]=[];gains.push(trace);return {gain:param(trace),connect(){}};}};
 const tires=new TireAudio({context,connect(){}} as unknown as AudioBufferSourceNode);
 const car={speed:10,braking:true,skid:0,cadillac:true,engine:true,throttle:0,signal:0};
 tires.update(car,1);assert.ok(gains[0].some(v=>v>0));
 car.speed=0;for(let i=0;i<20;i++)tires.update(car,1);
 assert.equal(gains[3].filter(v=>v>0).length,1);
 car.skid=1;tires.update(car,.5);assert.equal(gains[2].at(-2),.62);
 tires.update(car,0);assert.ok(gains.every(g=>g.at(-1)===0));
});
test('reduced motion keeps rubber tracks without smoke, with bounded batches and clean teardown',()=>{
 const scene=new T.Group(),fx=new TireTrails(scene),{car}=drive();
 const ground=floor as unknown as ParkTerrain;
 for(let i=0;i<300;i++){car.pose.z+=.2;fx.update(.02,car.pose,ground,.82,-1.4,1,true);}
 const [marks,smoke]=scene.children as T.Mesh<T.InstancedBufferGeometry>[];
 assert.ok(marks.visible&&!smoke.visible);assert.equal(marks.geometry.instanceCount,240);
 fx.update(.1,car.pose,ground,.82,-1.4,1,false);assert.ok(smoke.visible);
 fx.update(2,car.pose,ground,.82,-1.4,0,false);assert.ok(!smoke.visible&&marks.visible);
 fx.update(10,car.pose,ground,.82,-1.4,0,false);assert.ok(!marks.visible);
 fx.dispose();assert.equal(scene.children.length,0);
});
