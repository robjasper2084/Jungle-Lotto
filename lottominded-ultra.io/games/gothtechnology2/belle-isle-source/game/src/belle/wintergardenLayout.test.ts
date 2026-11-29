import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {ATRIUM,CABIN,COLUMNS,ENTRY,LEVELS,canWalk,moveWintergarden,nearWintergardenDoor,
 wintergardenArrival,wintergardenExteriorCollision,wintergardenLocal,wintergardenWorld} from './wintergardenLayout.ts';

test('the Riverwalk approach has walkable terrain and the closed facade has collision',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const terrain=new ParkTerrain(map,true);
 terrain.boxes.push(...wintergardenExteriorCollision(terrain.height(wintergardenArrival.x,wintergardenArrival.z)));
 for(let v=2;v<=30;v+=.5){
  const {x,z}=wintergardenWorld(0,v);
  assert(terrain.land(x,z));
  assert(!terrain.obstructed(x,z,.7));
  assert.equal(nearWintergardenDoor(x,z),v<10);
 }
 const {x,z}=wintergardenWorld(0,-2);
 assert(terrain.obstructed(x,z));
 const local=wintergardenLocal(wintergardenArrival.x,wintergardenArrival.z);
 assert(Math.abs(local.u)<1e-8&&Math.abs(local.v-7)<1e-8);
});

test('movement stays in the atrium and cannot tunnel through pillars or the river glass',()=>{
 const column=COLUMNS[0];
 const stopped=moveWintergarden({x:column.x-4,z:column.z},10,0,0,true);
 assert(stopped.x<column.x-column.radius);
 const wall=moveWintergarden(ENTRY,0,18,0,true);
 assert(wall.z<ATRIUM.d/2);
 const cross=moveWintergarden(ENTRY,0,-40,0,true);
 assert(cross.z>-ATRIUM.d/2&&cross.z<-15);
});

test('both upper decks reach the elevator and river gallery with collision at the open center',()=>{
 for(let level=1;level<LEVELS.length;level++){
  assert(canWalk(0,15,level,true));
  assert(!canWalk(0,0,level,true));
  assert(!canWalk(CABIN.x,CABIN.z,level,false));
  const boarding=moveWintergarden({x:-24,z:CABIN.z},6,0,level,true);
  assert(Math.abs(boarding.x-CABIN.x)<1e-8);
  const closed=moveWintergarden({x:-24,z:CABIN.z},6,0,level,false);
  assert(closed.x<CABIN.x-CABIN.w/2);
  const gallery=moveWintergarden({x:-24,z:CABIN.z},0,25.5,level,true);
  assert(gallery.z>14.9);
  const ledge=moveWintergarden({x:0,z:15},0,-20,level,true);
  assert(ledge.z>=13);
 }
});
