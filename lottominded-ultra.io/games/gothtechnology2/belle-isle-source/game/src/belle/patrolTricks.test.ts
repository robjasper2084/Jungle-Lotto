import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {HoverController,type FlightObstacle} from './hoverController.ts';
import {applyTrick} from './patrolTricks.ts';
import {trickDuration} from './patrolMoves.ts';
import type {ParkTerrain} from './terrain.ts';

const terrain={land:()=>true,height:()=>0,raycastFlight:()=>null,obstructed:()=>false} as unknown as ParkTerrain;
const spawn={x:0,y:12,z:0,heading:0};
const idle={throttle:0,steer:0,lift:0,brake:false,boost:false};
function rig(jet:boolean,obstacle?:FlightObstacle){
 const c=new HoverController(terrain,spawn,obstacle,'legacy',jet);
 if(jet)c.togglePerformance();else c.setPatrolBike(true);
 assert.ok(c.startFlight(spawn));return c;
}
for(const jet of [false,true]){
 const name=jet?'Jetson ONE':'DPD 517';
 test(name+' blocks unsafe maneuvers, clears an interrupted roll and resets on recovery',()=>{
  let blocked=true;
  const c=rig(jet,(_o,d)=>blocked&&d.y>0?1:null);
  assert.equal(c.startTrick('left'),false);blocked=false;
  assert.ok(c.startFlight({...spawn,y:jet?7.9:5.9}));assert.equal(c.startTrick('front'),false);
  assert.ok(c.startFlight(spawn));assert.ok(c.startTrick('back'));
  assert.equal(c.startTrick('right'),false);
  blocked=true;c.advance(.1,idle);assert.equal(c.patrolMoves.active,false);
  blocked=false;assert.ok(c.startTrick('right'));c.reset();assert.equal(c.patrolMoves.active,false);
 });
 test(name+' completes opposite rolls and flips at 30, 60 and 120 Hz with no residual rotation or drift',()=>{
  for(const move of ['left','right','front','back'] as const)for(const hz of [30,60,120]){
   const c=rig(jet),root=new T.Group(),seat=new T.Object3D();seat.position.set(.3,1.02,-.2);root.add(seat);
   const up=new T.Vector3(0,1,0);
   assert.ok(c.startTrick(move));
   let inverted=false,checked=false;
   for(let i=0;i<=Math.ceil(hz*trickDuration(move));i++){
    c.advance(1/hz,idle);const p=c.pose;
    root.position.set(p.x,p.y,p.z);root.rotation.set(p.pitch,p.heading,p.roll,'YXZ');
    const state=c.patrolMoves.pose;
    applyTrick(root,state,jet);
    const vertical=up.clone().applyQuaternion(root.quaternion);
    if(state&&state.progress>.26&&state.progress<.30){
     assert.ok((move==='left'?vertical.x:move==='right'?-vertical.x:move==='front'?vertical.z:-vertical.z)>.4);
     checked=true;
    }
    if(vertical.y<-.93)inverted=true;
    const distance=seat.getWorldPosition(new T.Vector3()).distanceTo(root.position);
    assert.ok(Math.abs(distance-seat.position.length())<1e-10);
   }
   assert.ok(checked&&inverted);assert.ok(!c.patrolMoves.active);
   assert.ok(root.position.distanceTo(new T.Vector3(0,12,0))<1e-6);
   assert.ok(root.quaternion.angleTo(new T.Quaternion())<1e-6);
  }
 });
}
