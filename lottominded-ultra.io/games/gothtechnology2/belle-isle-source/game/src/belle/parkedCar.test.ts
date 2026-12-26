import test from 'node:test';
import assert from 'node:assert/strict';
import {ParkedCar} from './parkedCar.ts';
import type {ParkTerrain} from './terrain.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';

function fixture(heading=0){
 const boxes:ParkTerrain['boxes']=[];
 const terrain={boxes,height:()=>5,land:()=>true,obstructed:()=>false,
  bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null};
 const pose={x:10,y:5,z:15,heading,steering:0,speed:0,pitch:0,roll:0,distance:40};
 const exit={x:10+1.8*Math.cos(heading),y:5,z:15-1.8*Math.sin(heading)};
 return {terrain,exit,parked:new ParkedCar(terrain,pose,exit)};
}

test('driver and rear access rotate with the car and reject other levels',()=>{
 for(const heading of [0,Math.PI/4,Math.PI/2,Math.PI,-2.2]){
  const {parked,exit}=fixture(heading);
  const rear={x:10-3.8*Math.sin(heading),y:5,z:15-3.8*Math.cos(heading)};
  assert(parked.atDoor(exit));assert(!parked.atRear(exit));
  assert(!parked.atDoor(rear));assert(parked.atRear(rear));
  assert(!parked.atDoor({...exit,y:1}));assert(!parked.atRear({...rear,y:1}));
  const spot=parked.wheelSpot(rear);assert(spot);assert(parked.canStow(rear,spot));
  assert(!parked.canStow(rear,exit));assert(!parked.canStow(rear,{...spot,y:7}));
 }
});

test('lid sweeps ignore only their own footprint and cleanup is idempotent',()=>{
 const {terrain,parked}=fixture();
 const other={minX:0,minZ:0,maxX:1,maxZ:1,height:1};
 terrain.boxes.push(other);
 assert.throws(()=>parked.sweep(()=>{assert.deepEqual(terrain.boxes,[other]);throw Error('blocked');}),/blocked/);
 assert.equal(terrain.boxes.length,2);
 terrain.obstructed=()=>true;
 assert.equal(parked.wheelSpot({x:10,y:5,z:11.2}),undefined);
 parked.dispose();parked.dispose();assert.deepEqual(terrain.boxes,[other]);
});

test('walking handoff has no lateral jump and a stored EUC stays locked until placed',()=>{
 const core=new RideCore({sampleGround:(_x,_z,out)=>{out.height=5;return out;},raycast:()=>null,raycastObstacle:()=>null});
 const spawn={position:{x:9,y:5,z:11},headingY:.2};
 core.reset(spawn,true);
 for(const p of [core.current,core.previous,core.renderPose]){
  assert.equal(p.footMode,2);assert.equal(p.x,9);assert.equal(p.z,11);assert.equal(p.y,5);
 }
 core.advance(1/60,{dismount:true,mountBlocked:true});assert.equal(core.current.footMode,2);
 assert(!core.placeWheel({position:{x:100,y:5,z:11},headingY:0}));
 assert(core.placeWheel({position:{x:9.68,y:5,z:11},headingY:0}));
 for(const p of [core.current,core.previous,core.renderPose])assert.equal(p.parkX,9.68);
 core.advance(1/60,{dismount:true});assert.equal(core.current.footMode,3);
 for(let i=0;i<300;i++)core.advance(1/60,{});
 assert.equal(core.current.footMode,0);
 core.advance(1/60,{dismount:true});for(let i=0;i<90;i++)core.advance(1/60,{});
 assert.equal(core.current.footMode,2);
 core.reset(spawn);assert.equal(core.current.footMode,0);
});


test('deployment at the edge of the trunk stays within return reach',()=>{
 const {parked}=fixture();
 for(const x of [8.45,11.55]){
  const walker={x,y:5,z:11.2};
  const wheel=parked.wheelSpot(walker);
  assert(wheel);assert(parked.canStow(walker,wheel));
 }
});
