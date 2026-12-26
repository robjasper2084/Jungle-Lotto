import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
test('indexed park retains fixed-step results through Shelter #1 and restart',()=>{
 const a=new ParkTerrain(map,true),b=new ParkTerrain(map,true);
 b.indexMapBuildings();
 const spawn={position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading};
 const ref=new RideCore(a,{spawn}),fast=new RideCore(b,{spawn});
 for(let leg=0;leg<2;leg++){
  for(let frame=0;frame<1600;frame++){
   const input={throttle:1};
   assert.deepEqual(fast.advance(1/17,input),ref.advance(1/17,input));
  }
  assert.deepEqual(fast.snapshot(),ref.snapshot());
  ref.reset(spawn);fast.reset(spawn);
 }
});
test('short, long and cell-edge queries keep building order and see moved and removed additions',()=>{
 const a=new ParkTerrain(map,true),b=new ParkTerrain(map,true);
 const fixed=b.boxes.slice();b.indexMapBuildings();
 assert.deepEqual(b.boxes,fixed);
 let narrow=0;
 for(let i=0;i<a.boxes.length;i++){
  const box=a.boxes[i],x=i%2?box.minX:96*Math.round(box.maxX/96),z=box.minZ;
  const origin={x,y:(box.base??2)+1,z},dir={x:1,y:0,z:0};
  const radius=[.4,8,32,42][i%4];
  assert.equal(b.obstructed(x,z,radius),a.obstructed(x,z,radius));
  assert.equal(b.raycastCamera(origin,dir,radius,.25),a.raycastCamera(origin,dir,radius,.25));
  assert.equal(b.footprintClearance(x,z,6)(x,z,origin.y,1.6),a.footprintClearance(x,z,6)(x,z,origin.y,1.6));
  if(b['nearbyBoxes'](x,z,24).length<fixed.length/4)narrow++;
 }
 assert(narrow>fixed.length*.9);
 const start={x:1e5,y:3,z:1e5},dir={x:1,y:0,z:0};
 const wall={minX:start.x+1,maxX:start.x+2,minZ:start.z-2,maxZ:start.z+2,height:5};
 b.boxes.push(wall);
 for(const d of [1,15,45]){
  wall.minX=start.x+d;wall.maxX=wall.minX+1;
  assert.equal(b.raycastCamera(start,dir,24,0),d<=24?d:null);
  assert(b.obstructed(start.x+d+.5,start.z,0));
 }
 b.boxes.pop();
 assert(!b.obstructed(wall.minX+.5,start.z,0));
});
