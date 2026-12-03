import test from 'node:test';
import assert from 'node:assert/strict';
import {outputMode,outputChannelCount,surroundWeights,resolveCameraFov,CameraMotion} from './mediaPresentationPolicy.ts';
const listener={x:0,y:0,z:0,forward:{x:0,y:0,z:-1},up:{x:0,y:1,z:0}};
test('eight channels only when requested and reported, otherwise stereo',()=>{
 assert.equal(outputChannelCount('surround',8),8);assert.equal(outputChannelCount('surround',6),2);assert.equal(outputChannelCount('surround',NaN),2);assert.equal(outputChannelCount('stereo',8),2);assert.equal(outputMode('invalid'),'stereo');
});
test('discrete speaker weights track direction, conserve power, and never feed LFE',()=>{
 for(let angle=-180;angle<=180;angle++){
  const a=angle*Math.PI/180,w=surroundWeights(listener,{x:Math.sin(a),y:0,z:-Math.cos(a)});
  assert.equal(w.length,8);assert.equal(w[3],0);assert.ok(Math.abs(w.reduce((sum,v)=>sum+v*v,0)-1)<1e-10);
 }
 assert.equal(surroundWeights(listener,{x:0,y:0,z:-1})[2],1);
 assert.equal(surroundWeights(listener,{x:1,y:0,z:0})[7],1);
 assert.equal(surroundWeights({...listener,forward:{x:1,y:0,z:0}},{x:1,y:0,z:0})[2],1);
});
test('FOV preserves default and portrait cockpit coverage, clamps unsafe input',()=>{
 assert.equal(resolveCameraFov(63,undefined),63);assert.equal(resolveCameraFov(60,500),100);assert.equal(resolveCameraFov(60,-30),45);assert.equal(resolveCameraFov(110,45,true),110);assert.equal(resolveCameraFov(60,NaN),60);
});
const frame={mode:'orbit' as const,allowed:true,running:true,first:false,reduced:false,auto:true,dt:.1,speed:0,site:'4894381950',distance:10};
test('orbit advances only while running and never overrides protected or reduced-motion views',()=>{
 const c=new CameraMotion(),first=c.sample(frame);assert.ok(first.yaw>0);assert.equal(c.sample({...frame,running:false}).yaw,first.yaw);assert.equal(c.sample({...frame,first:true}).yaw,0);assert.equal(c.sample({...frame,reduced:true}).yaw,0);assert.equal(c.sample({...frame,allowed:false}).yaw,0);
});
test('scenic tracking requires a mapped site and low speed; no repeated trigger at the same arrival',()=>{
 const c=new CameraMotion(),f={...frame,mode:'follow' as const};assert.ok(c.sample(f).yaw>0);
 for(let i=0;i<100;i++)c.sample(f);assert.ok(c.sample(f).yaw<.001);
 c.reset();assert.equal(c.sample({...f,speed:8}).yaw,0);assert.equal(c.sample({...f,site:'unreviewed'}).yaw,0);
});

test('scenic trigger uses separate entry and re-arm radii',()=>{
 const c=new CameraMotion(),f={...frame,mode:'follow' as const};assert.equal(c.sample(f).shot,'scenic');
 for(let i=0;i<100;i++)c.sample(f);
 for(let i=0;i<30;i++){
  assert.equal(c.sample({...f,distance:23}).shot,'');assert.equal(c.sample({...f,distance:21}).shot,'');
 }
 c.sample({...f,distance:36});assert.equal(c.sample({...f,distance:21}).shot,'scenic');
});
test('landing shots require actual airborne sequence and compression at slow speed',()=>{
 const c=new CameraMotion(),f={...frame,mode:'follow' as const,site:'',distance:Infinity,auto:false,terrainShots:true,speed:2,dt:.05};
 const at=(x:number,airHeight:number,compression=0,discontinuity=false)=>c.sample({...f,landing:{x,z:0,airHeight,compression,discontinuity}});
 assert.equal(at(0,0,.9).shot,'');assert.equal(at(.1,.25).shot,'');assert.equal(at(.2,.30).shot,'');
 assert.equal(at(.3,0,.45).shot,'landing');assert.ok(at(.4,0,.4).pitch!<0);
 for(let i=0;i<100;i++)at(.5+i*.05,0,.2);
 assert.equal(at(6,0,.8).shot,'');
 c.reset();at(0,.3);at(.1,.3);assert.equal(at(200,0,.6).shot,'');
 c.reset();at(0,0);at(.1,.3);at(.2,.4);assert.equal(at(.3,0,.8,true).shot,'');
 c.reset();at(0,0);at(.1,.3);at(.2,.4);assert.equal(c.sample({...f,running:false,landing:{x:.3,z:0,airHeight:0,compression:.9,discontinuity:false}}).shot,'');
 c.reset();at(0,0);at(.1,.3);at(.2,.4);assert.equal(c.sample({...f,speed:8,landing:{x:.3,z:0,airHeight:0,compression:.9,discontinuity:false}}).shot,'');
});
test('camera offsets return continuously toward zero after a shot',()=>{
 const c=new CameraMotion(),f={...frame,mode:'follow' as const};let p=c.sample(f).pitch??0;
 assert.ok(p<0);
 for(let i=0;i<100;i++){const next=c.sample({...f,auto:false}).pitch??0;assert.ok(next>=p-1e-12);p=next;}
 assert.equal(p,0);
});
