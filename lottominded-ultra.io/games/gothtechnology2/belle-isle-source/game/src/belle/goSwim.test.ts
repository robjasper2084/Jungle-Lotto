import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {CompanionSurface} from './companionSurface.ts';
import {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';
import {GoSwim} from './goSwim.ts';
const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const terrain=new ParkTerrain(map);

function trip(){
 const surface=new CompanionSurface(terrain,()=>0),dog=new ElmwoodCompanion(surface);
 const anchor={x:1948,z:142,speed:0,headingY:0};
 dog.reset(anchor);dog.stepHeight=2.6;
 const swim=new GoSwim(surface);
 function step(){
  swim.advance(dog,anchor,1/15);
  dog.update(anchor,1/15,undefined,swim.goal);
  dog.y=surface.floor(dog.x,dog.z);
  dog.maxSpeed=surface.depth>=.46?2.65:Infinity;
 }
 return {surface,dog,anchor,step,swim};
}

test('Go swim follows a mapped beach into paddle depth, holds and recalls via dry sand',()=>{
 const {surface,dog,anchor,step,swim}=trip();
 assert.equal(surface.depth,0);
 assert(swim.start(dog,anchor));
 assert.equal(surface.depth,0,'route checks preserve the live contact');
 dog.order('follow');
 const entry=swim.goal;
 const position=[dog.x,dog.z];
 swim.advance(dog,anchor,0);
 assert.deepEqual([dog.x,dog.z],position);
 let waded=false;
 for(let i=0;i<180;i++){
  step();
  waded||=surface.depth>0&&surface.depth<.46;
 }
 assert(waded);
 assert(surface.depth>.60);
 assert.match(swim.label,/Paddling/);
 assert.equal(dog.speed,0);
 swim.returnToShore();dog.order('come');
 assert.deepEqual(swim.goal,entry);
 for(let i=0;i<180;i++)step();
 assert(!swim.active);assert.equal(swim.goal,undefined);
 assert.equal(surface.depth,0);
 assert(Math.hypot(dog.x-anchor.x,dog.z-anchor.z)<2);
 assert.equal(dog.recoveries,0);
});

test('live swim cancels immediately, returns automatically and gives up on a blocked approach',()=>{
 const {surface,dog,anchor,step,swim}=trip();
 assert(swim.start(dog,anchor));swim.cancel();
 assert(!swim.active);assert.equal(swim.goal,undefined);
 assert(swim.start(dog,anchor));for(let i=0;i<40;i++)swim.advance(dog,anchor,1/15);
 assert(!swim.active);
 assert(swim.start(dog,anchor));for(let i=0;i<660;i++)step();
 assert(!swim.active);assert.equal(surface.depth,0);assert.equal(dog.recoveries,0);
});

test('Go swim refuses remote, invalid or obstructed locations without altering rider collision',()=>{
 const {surface,dog,anchor,swim}=trip();
 assert(!swim.start(dog,{x:0,z:0}));
 assert(!swim.start({x:NaN,z:1},anchor));
 assert(!swim.start({x:0,z:0},anchor));
 surface.raycastObstacle=()=>.25;
 assert(!swim.start(dog,anchor));assert(!swim.goal);
 assert.match(swim.label,/beach/);
 swim.cancel();assert.equal(swim.label,'');
});

test('Go swim from ankle-deep water continues offshore instead of retracing the approach',()=>{
 const {surface,dog,anchor,step,swim}=trip();
 Object.assign(dog,{x:1942.61,z:138.14});
 dog.y=surface.floor(dog.x,dog.z);
 assert(surface.depth>0&&surface.depth<.46);
 const depth=surface.depth;
 assert(swim.start(dog,anchor));
 assert.equal(surface.depth,depth);
 for(let i=0;i<12;i++)step();
 assert(surface.depth>.46);
 swim.returnToShore();dog.order('come');
 for(let i=0;i<150;i++)step();
 assert(!swim.active);assert.equal(surface.depth,0);assert.equal(dog.recoveries,0);
});
