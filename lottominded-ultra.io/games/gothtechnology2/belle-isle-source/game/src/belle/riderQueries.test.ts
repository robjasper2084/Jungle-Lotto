import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain} from './terrain.ts';
import {riderQueries} from './riderQueries.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';

test('scoped probes match the original route, long casts and newly added walls',()=>{
 const map=JSON.parse(readFileSync('public/belle/map.json','utf8'));
 const t=new ParkTerrain(map,true),q=riderQueries(t);
 const opts={spawn:{position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading}};
 // Compare with the full terrain, outside the candidate window.
 const a=new RideCore({sampleGround:t.sampleGround.bind(t),raycast:t.raycast.bind(t),raycastObstacle:t.raycastObstacle.bind(t)},opts),b=new RideCore(q.sampler,opts);
 for(let i=0;i<2400;i++){
  const input={throttle:1,hop:i===1700};
  a.advance(.05,input);q.advance(()=>b.advance(.05,input));
  assert.deepEqual(b.current,a.current);
 }
 const p={x:10,y:102,z:10},dir={x:1,y:0,z:0};
 function check(){
  for(const x of [10,800])for(const length of [1,250]){
   const args=[{...p,x},dir,length,.2] as const;
   assert.equal(q.sampler.raycastObstacle(...args),t.raycastObstacle(...args));
  }
 }
 q.advance(check);
 const release=q.sampler.beginRideFrame(10,10);
 try{check();}finally{release();}
 assert.throws(()=>q.advance(()=>{check();throw Error('interrupted');}),/interrupted/);
 t.boxes.push({minX:10.5,maxX:11,minZ:9,maxZ:11,base:100,height:4});
 check();q.advance(check);
});
