import test from 'node:test';
import assert from 'node:assert/strict';
import {HydroZ} from './zHydro.mjs';
import {springFollow} from './zCameraSpring.mjs';

const tank={
 sample:()=>({wet:true,bottomDepth:14,surfaceClear:true}),
 sweep:()=>true
};
function at(depth=0,speed=0,options={}){
 const c=new HydroZ(0,0,0,options);
 c.pose.depth=depth;c.speed=speed;c.drive=speed/4;
 return c;
}
function run(c,seconds,input={},hz=60,env=tank){
 for(let i=0;i<Math.round(seconds*hz);i++)c.advance(1/hz,input,env);
 return c;
}
test('surface skimming transitions into porpoising and submerged modes',()=>{
 const c=at(0,3.3);
 assert.equal(c.advance(1/60,{},tank).hydroPhase,'skimming');
 c.pose.depth=.6;c.targetDepth=.6;
 assert.equal(c.advance(1/60,{},tank).hydroPhase,'porpoise');
 c.pose.depth=3;c.targetDepth=3;
 assert.equal(c.advance(1/60,{},tank).hydroPhase,'submerged');
});
test('surface carve banks further and turns faster than a deep-water turn',()=>{
 const surface=run(at(0,4),.25,{throttle:1,steer:1});
 const submerged=run(at(8,4),.25,{throttle:1,steer:1});
 assert(surface.yawRate>submerged.yawRate*1.5);
 assert(surface.roll<submerged.roll);
 assert(surface.roll<-.1);
 assert(surface.sprayIntensity>.45);
});
test('the river profile permits faster planing but not deeper speed bypasses',()=>{
 const river=run(at(0,0,{surfaceSpeedLimit:8}),5,{throttle:1});
 const basin=run(at(0,0),5,{throttle:1});
 assert(river.speed>7&&river.speed<=8);
 assert(basin.speed<=4);
 river.pose.depth=5;river.speed=0;river.drive=0;
 run(river,5,{throttle:1});
 assert(river.speed<=4.01);
});
test('powered breach returns through water without negative depth at 30, 60, 120 Hz',()=>{
 for(const hz of [30,60,120]){
  const c=at(4,4),modes=new Set();let peak=0;
  for(let i=0;i<6*hz;i++){
   const s=c.advance(1/hz,{throttle:1,dive:-1},tank);
   modes.add(s.mode);peak=Math.max(peak,s.alt);
   assert(s.pose.depth>=0);
  }
  assert(peak>3&&peak<4);
  for(const phase of ['breaching','airborne','impact'])assert(modes.has(phase));
  assert.equal(c.alt,0);
 }
});
test('swept hull rejection still vetoes sharp turn movement',()=>{
 const blocked={...tank,sweep:()=>false},c=at(0,4);
 const before={...c.pose},s=c.advance(1/60,{throttle:1,steer:1},blocked);
 assert(s.collision);
 assert.deepEqual(s.pose,before);
 assert.equal(s.speed,0);
});
test('chase spring converges smoothly and snaps cleanly on camera discontinuities',()=>{
 const pos={x:0,y:0,z:0},velocity={x:0,y:0,z:0},target={x:10,y:0,z:0};
 springFollow(pos,target,velocity,1/60);
 assert(pos.x>0&&pos.x<10);
 for(let i=0;i<90;i++)springFollow(pos,target,velocity,1/60);
 assert(Math.abs(pos.x-10)<.01);
 target.x=100;
 springFollow(pos,target,velocity,1/60,.18,24);
 assert.equal(pos.x,100);
 assert.equal(velocity.x,0);
});
