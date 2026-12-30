import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ParkTerrain} from './terrain.ts';
import {riderQueries} from './riderQueries.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {HUMAN_PROFILE,MASCOT_PROFILE} from '../../runtime/ride-core/src/profiles.ts';

test('scoped probes match the original route, long casts and newly added walls',()=>{
 const map=JSON.parse(readFileSync('public/belle/map.json','utf8'));
 const t=new ParkTerrain(map,true),q=riderQueries(t);
 const opts={spawn:{position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading}};
 const a=new RideCore(t,opts),b=new RideCore(q.sampler,opts);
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
 assert.throws(()=>q.advance(()=>{check();throw Error('interrupted');}),/interrupted/);
 t.boxes.push({minX:10.5,maxX:11,minZ:9,maxZ:11,base:100,height:4});
 check();q.advance(check);
});

test('publishing the final pair keeps every controller step, event and both endpoints across ride transitions',()=>{
 const map=JSON.parse(readFileSync('public/belle/map.json','utf8'));
 const t=new ParkTerrain(map,true),q=riderQueries(t);
 const spawn={position:{x:map.spawn.x,y:2,z:map.spawn.z},headingY:map.spawn.heading};
 const a=new RideCore(q.sampler,{spawn}),b=new RideCore(q.sampler,{spawn,framePosesOnly:true});
 const current=b.current,previous=b.previous,render=b.renderPose;
 const durations=[0,1/240,1/240,1/120-1e-11,.05,.088,.083,.016,.12,.0002,.25,.28];
 let writes=0,steps=0;
 const write=b.controller.writePose.bind(b.controller);
 b.controller.writePose=out=>{writes++;write(out);};
 for(let i=0;i<630;i++){
  if(i===230||i===465){
   const profile=i===230?MASCOT_PROFILE:HUMAN_PROFILE;
   a.setProfile(profile);b.setProfile(profile);
   a.reset(spawn);b.reset(spawn);
  }
  const input={throttle:i%150>115?0:1,steer:i<80?0:.35*Math.sin(i*.043),hop:i%57===5,
   dismount:i%181===120||i%181===160,instantDismount:i%181===120,reset:i%233===221,
   recover:i%41===18,trick:i%125===100?1:0,run:i%181>130};
  const dt=durations[i%durations.length];
  const result=q.advance(()=>a.advance(dt,input));writes=0;
  const actual=q.advance(()=>b.advance(dt,input));
  assert.deepEqual(actual,result);
  assert.deepEqual(b.current,a.current);assert.deepEqual(b.previous,a.previous);
  assert.deepEqual(b.snapshot(),a.snapshot());
  assert.equal(b.previous,previous);assert.equal(b.current,current);assert.equal(b.renderPose,render);
  assert.equal(writes,Math.min(2,result.steps));steps+=actual.steps;
 }
 assert.ok(steps>4000);
});
