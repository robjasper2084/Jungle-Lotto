import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;

test('fixed steps preserve every ride pose and event against unrestricted terrain queries',()=>{
 const reference=new ParkTerrain(map,true),windowed=new ParkTerrain(map,true);
 Object.defineProperty(reference,'beginRideFrame',{value:undefined});
 const spawn={position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading};
 const actual=new RideCore(windowed,{spawn}),expected=new RideCore(reference,{spawn});
 for(let frame=0;frame<1600;frame++){
  const seconds=1/17,input={throttle:1};
  assert.deepEqual(actual.advance(seconds,input),expected.advance(seconds,input),'frame '+frame);
 }
 assert.deepEqual(actual.snapshot(),expected.snapshot());
});

test('sweeps leaving the window use all colliders and each advance sees moved boxes',()=>{
 const terrain=new ParkTerrain(map,true),o={x:100000,y:3,z:100000},direction={x:1,y:0,z:0};
 const wall={minX:o.x+25,maxX:o.x+26,minZ:o.z-1,maxZ:o.z+1,height:4};
 terrain.boxes.push(wall);
 const close=terrain.beginRideFrame(o.x,o.z);
 assert.equal(terrain.raycastCamera(o,direction,8,0),null);
 assert.equal(terrain.raycastCamera(o,direction,24,1),24);
 assert.equal(terrain.raycastCamera(o,direction,30,0),25);
 close();
 wall.minX=o.x+3;wall.maxX=o.x+4;
 assert.equal(terrain.raycastCamera(o,direction,8,0),3);
 const finish=terrain.beginRideFrame(o.x,o.z);
 assert.equal(terrain.raycastCamera(o,direction,8,0),3);
 finish();
});

test('distant buildings are considered once per synchronous sweep window',()=>{
 const terrain=new ParkTerrain(map,true),o={x:100000,y:3,z:100000},direction={x:1,y:0,z:0};
 let reads=0;
 terrain.boxes.push({get minX(){reads++;return o.x+50;},maxX:o.x+51,minZ:o.z-1,maxZ:o.z+1,height:4});
 const done=terrain.beginRideFrame(o.x,o.z);
 for(let i=0;i<40;i++)terrain.raycastCamera(o,direction,3,.4);
 assert.equal(reads,1);
 done();
 terrain.raycastCamera(o,direction,3,.4);
 assert.equal(reads,2);
});

test('failed ride steps release their temporary spatial query window',()=>{
 const terrain=new ParkTerrain(map,true),core=new RideCore(terrain);
 let active=false;
 terrain.beginRideFrame=()=>{active=true;return ()=>{active=false;};};
 core.controller.step=()=>{assert.equal(active,true);throw Error('failed step');};
 assert.throws(()=>core.advance(1/30),/failed step/);
 assert.equal(active,false);
});
