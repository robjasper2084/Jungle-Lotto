import test from 'node:test';
import assert from 'node:assert/strict';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {setWheelProfile,SPEED_22} from './wheelProfile.ts';
import {speedMph} from './speedUnits.ts';
import {BalanceEngine} from '../../runtime/ride-core/src/balanceEngine.ts';
import {gentleSteering} from '../../runtime/ride-core/src/rideComfort.ts';
import {advanceDrive,RIDE_TUNING,spring} from '../../runtime/ride-core/src/rideDynamics.ts';
import type {RideActions} from '../../runtime/ride-core/src/controller.ts';
import type {TerrainSampler} from '../../runtime/ride-core/src/terrain.ts';

const flat:TerrainSampler={
 sampleGround(_x,_z,out){out.height=0;out.normal={x:0,y:1,z:0};out.surface='pavement';out.offCourse=false;return out;},
 raycast:()=>null,raycastObstacle:()=>null,
};
const create=(terrain:TerrainSampler=flat)=>new RideCore(terrain,{spawn:{position:{x:0,y:0,z:0},headingY:0}});
function run(core:RideCore,seconds:number,input:Partial<RideActions>={},hz=120){for(let i=0;i<Math.round(seconds*hz);i++)core.advance(1/hz,input);}

test('solo Speed 22 reaches 70 mph and switching to Classic restores the original handling',()=>{
 const core=create(),classic=create();
 run(classic,15,{throttle:1});
 for(const model of [SPEED_22,undefined,SPEED_22]){
  setWheelProfile(core,model);
  core.reset({position:{x:0,y:0,z:0},headingY:0});
  run(core,15,{throttle:1});
  if(model){
   assert.equal(speedMph(core.current.speed),70);
   assert(core.current.speed<=70*.44704+1e-9);
  }else assert.equal(core.current.speed,classic.current.speed);
 }
});

test('wheel center response is gentle, continuous and symmetric while full lock remains available',()=>{
 for(const eye of [false,true]){
  let last=0;
  for(let i=0;i<=1000;i++){
   const x=i/1000,y=gentleSteering(x,eye);
   assert(y>=last&&y<=1);assert.equal(gentleSteering(-x,eye),-y);last=y;
  }
  assert.equal(gentleSteering(.045,eye),0);
  assert(gentleSteering(.045001,eye)<.000001);
  assert.equal(gentleSteering(1,eye),1);assert.equal(gentleSteering(-2,eye),-1);
  assert.equal(gentleSteering(NaN,eye),0);
 }
 assert(gentleSteering(.25)<.10,'small stick input should remain precise');
});

test('wheel motor has a rounded launch and reaches useful torque within half a second',()=>{
 const response=spring(),forces:number[]=[];let previous=0;
 for(let i=0;i<120;i++){
  const force=advanceDrive(response,RIDE_TUNING.driveAcceleration,false,1/120);
  assert(force>=previous&&force<=RIDE_TUNING.driveAcceleration);
  assert((force-previous)*120<=RIDE_TUNING.launchJerk+1e-9);
  forces.push(force);previous=force;
 }
 assert(forces[0]<.05,'launch must begin softly rather than stepping to the jerk cap');
 assert(forces[1]-forces[0]>forces[0],'acceleration onset should ease in');
 assert(forces[59]>RIDE_TUNING.driveAcceleration*.90,'response must not become sluggish');
 assert(forces[119]>RIDE_TUNING.driveAcceleration*.99);
});

test('wheel release never increases the previous motor force and settles without oscillation',()=>{
 for(const launchSteps of [3,12,60]){
  const response=spring();
  for(let i=0;i<launchSteps;i++)advanceDrive(response,7.6,false,1/120);
  let previous=response.value;
  for(let i=0;i<120;i++){
   const value=advanceDrive(response,0,false,1/120);
   assert(value>=0&&value<=previous,'release cannot add thrust or overshoot into reverse');
   assert((previous-value)*120<=RIDE_TUNING.releaseJerk+1e-9);previous=value;
  }
  assert(response.value<.0001);
 }
});

test('wheel release removes useful thrust within 300 ms without extending the coasting impulse',()=>{
 const response=spring();response.value=RIDE_TUNING.driveAcceleration;
 let original=response.value,impulse=0,originalImpulse=0;
 for(let i=1;i<=120;i++){
  impulse+=advanceDrive(response,0,false,1/120)/120;
  original=Math.max(0,original-RIDE_TUNING.releaseJerk/120);originalImpulse+=original/120;
  if(i===36)assert(response.value<.05,'release must not retain useful propulsion');
  if(i===48)assert(response.value<.001,'release tail must settle promptly');
 }
 assert(impulse<=originalImpulse*1.025,'smoothing must not materially extend powered coasting');
});

test('wheel braking changes torque immediately and retains the deliberate braking jerk limit',()=>{
 const response=spring();for(let i=0;i<120;i++)advanceDrive(response,7.6,false,1/120);
 let previous=response.value,original=response.value;
 for(let i=0;i<72;i++){
  const value=advanceDrive(response,-RIDE_TUNING.brakeAcceleration,true,1/120);
  original+=Math.max(-RIDE_TUNING.brakeJerk/120,Math.min(RIDE_TUNING.brakeJerk/120,-RIDE_TUNING.brakeAcceleration-original));
  assert.equal(value,original,'deliberate braking must retain the original torque sequence');
  assert(value<previous||value===-RIDE_TUNING.brakeAcceleration);
  assert((previous-value)*120<=RIDE_TUNING.brakeJerk+1e-9);
  if(i===17)assert(value<0,'full brake must oppose motion within 150 ms');
  previous=value;
 }
 assert(response.value<-.99*RIDE_TUNING.brakeAcceleration);
});

test('keyboard steering reversals are gradual and releasing steering settles without oscillation',()=>{
 const balance=new BalanceEngine();const input={steer:1,speed:4,grounded:true,crouch:false,grip:.9};
 let previous=0,maxStep=0;
 for(let i=0;i<120;i++){const p=balance.step(1/120,input);maxStep=Math.max(maxStep,Math.abs(p.yawRate-previous));previous=p.yawRate;}
 assert(previous<-.5);assert(maxStep<.08);
 const reversed=balance.step(1/120,{...input,steer:-1});
 assert(reversed.yawRate<0,'a direction press must not instantly snap yaw to the other side');
 assert(Math.abs(reversed.yawRate-previous)<.08);
 for(let i=0;i<120;i++)balance.step(1/120,{...input,steer:-1});
 let sign=0;
 for(let i=0;i<240;i++){const p=balance.step(1/120,{...input,steer:0});if(i>60){assert(p.yawRate>=-1e-9);sign=p.yawRate;}}
 assert(sign<.0001);
});

test('wheel braking stops without reversing until a deliberate neutral release',()=>{
 const core=create();run(core,2,{throttle:1});const start=core.current.speed;assert(start>8);
 run(core,.2,{throttle:-1});assert(core.current.speed<start);
 for(let i=0;i<480;i++){core.advance(1/120,{throttle:-1});assert(core.current.speed>=0);}
 assert.equal(core.current.speed,0);
 run(core,.1);run(core,1,{throttle:-1});assert(core.current.speed<-.5);
 assert(!core.controller.crashed);
});

test('wheel response is independent of rendering cadence and other player input',()=>{
 const simulate=(hz:number)=>{const c=create();run(c,1,{throttle:.6},hz);run(c,.5,{throttle:.6,steer:.4},hz);run(c,.5,{throttle:.6,steer:-.4},hz);run(c,.5,{},hz);return c;};
 const reference=simulate(120);
 for(const hz of [30,60,90,144]){
  const c=simulate(hz);for(const key of ['x','z','speed','headingY','yawRate','rollAngle'] as const)assert(Math.abs(c.current[key]-reference.current[key])<1e-8,`${key} differs at ${hz} Hz`);
 }
 const idle=create();run(idle,2);assert.equal(idle.current.speed,0);assert.equal(idle.current.headingY,0);
});

test('wheel reset and focus clearing discard stored commands while preserving physical momentum',()=>{
 const core=create();run(core,.3,{throttle:1,steer:1});
 const before={...core.current};core.clearPendingActions();
 assert.equal(core.controller.poseValue.speed,before.speed);assert.equal(core.controller.poseValue.headingY,before.headingY);
 for(let i=0;i<60;i++){const speed=core.current.speed;core.advance(1/120);assert(core.current.speed<=speed+1e-9,'cleared throttle cannot propel the wheel');}
 core.reset();run(core,.5);assert.equal(core.current.speed,0);assert.equal(core.current.headingY,0);assert.equal(core.current.yawRate,0);
});

test('wheel motor state survives authoritative replay and accepts an older snapshot',()=>{
 const a=create(),b=create();run(a,.1,{throttle:.8,steer:.2});b.controller.restoreState(a.controller.captureState());
 for(let i=0;i<90;i++){const input={throttle:i<30?.7:-.6,steer:.25};a.advance(1/120,input);b.advance(1/120,input);}
 assert.deepEqual(a.current,b.current);
 const old=a.controller.captureState();delete old.fields.driveResponse;
 const c=create();c.controller.restoreState(old);run(c,.2);for(const value of Object.values(c.current))assert(Number.isFinite(value));
});

test('wheel smoothing cannot carry residual propulsion through a swept obstacle stop',()=>{
 const wall:TerrainSampler={...flat,raycastObstacle(origin,direction,maxDistance){
  const length=Math.hypot(direction.x,direction.y,direction.z);if(length<1e-9||direction.z<=0)return null;
  const distance=(2-origin.z)/(direction.z/length);return distance>=0&&distance<=maxDistance?distance:null;
 }};
 const c=create(wall);
 for(let i=0;i<600;i++){c.advance(1/120,{throttle:.15});assert(c.current.z<=1.68);assert(!c.controller.crashed);}
 assert(c.current.z>1.5);assert.equal(c.current.speed,0);const stopped=c.current.z;
 run(c,.5);assert.equal(c.current.z,stopped);assert.equal(c.current.speed,0);
 run(c,1,{throttle:-.5});assert(c.current.z<stopped-.1,'reverse must still escape a wall');
});

test('dismounting clears propulsion before the parked wheel is mounted again',()=>{
 const c=create();run(c,.15,{throttle:1});c.advance(1/120,{dismount:true});run(c,2);
 assert.equal(c.current.footMode,2);run(c,2,{recover:true});run(c,2);
 assert.equal(c.current.footMode,0);run(c,.3);assert.equal(c.current.speed,0);assert(!c.controller.crashed);
});
