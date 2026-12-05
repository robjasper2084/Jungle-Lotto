import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ParkTerrain} from '../src/belle/terrain.ts';
import {addIslandWildlife} from '../src/belle/islandWildlife.ts';
import {createDogGroundContacts} from '../src/belle/dogGroundContacts.ts';
import {DogChaseNavigation} from '../src/belle/dogChaseNavigation.ts';
import {DogBehavior,dogDirectSteering,moveDogNavigation} from '../src/belle/dogBehavior.ts';
import {planDogChase} from '../src/belle/dogChasePlan.ts';
import {RideCore} from '../runtime/ride-core/src/ridecore.ts';
import {ElmwoodCompanion} from '../src/detroit/elmwood-companion.ts';
import {planPreserveApproach,preserveChaseAccess,wildlifeNavigationInput} from './wildlife-evidence-navigation.mjs';

const map=JSON.parse(readFileSync(new URL('../public/belle/map.json',import.meta.url),'utf8'));
const trees=JSON.parse(readFileSync(new URL('../public/belle/nature/placements.json',import.meta.url),'utf8')).trees;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('exterior guidance reaches naturally aged deer using only coarse-polled normal movement',{timeout:180000},()=>{
 const results=[];
 for(const age of [40,60,80,100,140,180])for(const hz of [20,60])for(const pollMs of [100,200]){
  const terrain=new ParkTerrain(map),scene=new T.Scene();
  // Preserve the real tree positions/radii. All recorded trees exceed a
  // standing capsule's height; the four-metre minimum is sufficient here.
  for(const tree of trees)terrain.flightSolids.add({x:tree.x,z:tree.z,bottom:tree.y,top:tree.y+4,radius:.28*tree.scale,kind:'tree'});
  const wildlife=addIslandWildlife(scene,map,terrain,trees),environment=createDogGroundContacts(terrain),navigation=new DogChaseNavigation(terrain,environment);
  const camera=new T.PerspectiveCamera(60,16/9,.1,1000),step=1/hz,framesPerPoll=Math.round(pollMs/1000*hz);let time=0;
  camera.position.set(-10000,10,-10000);camera.lookAt(-10000,10,-11000);
  for(let i=0;i<=age*hz;i++){time=i*step;wildlife.update(time,-10000,-10000,camera,{threats:[]});}
  const guide=wildlife.inspection;assert(guide);
  const core=new RideCore(terrain,{spawn:{position:{x:guide.x,y:terrain.height(guide.x,guide.z),z:guide.z},headingY:guide.heading}}),dog=new ElmwoodCompanion(terrain);
  dog.reset(core.current);core.advance(1/60,{dismount:true,instantDismount:true});
  const behavior=new DogBehavior();behavior.observePlayer(core.current);behavior.issue('come',dog);
  let steering=null,requests=0,state;
  const receipt=()=>({...wildlife.snapshot(),player:{x:core.current.x,y:core.current.y,z:core.current.z,heading:core.current.headingY,speed:core.current.speed}});
  const frame=(key=null)=>{
   core.advance(step,{throttle:key==='w'?1:0,steer:key==='a'?-1:key==='d'?1:0});time+=step;const p=core.current;
   behavior.observePlayer(p);
   if(behavior.tick(step)){
    if(behavior.mode==='chase'){
     navigation.update(dog);assert(navigation.lastSamples<=64);
     if(navigation.grid&&behavior.chaseDue()){
      // Replay the same pure planner; the dedicated-thread execution is
      // independently exercised by islandWildlife.test.ts and the native UI.
      assert.equal(navigation.grid.cellSize,2);
      const result=planDogChase({generation:behavior.generation,dog:{x:dog.x,z:dog.z,speed:Math.max(3,dog.speed)},targets:wildlife.getTargets(),nav:navigation.grid},++requests);
      behavior.acceptRoute(result.generation,result.targetId,result.path,result.status==='blocked');
     }
     behavior.advanceWaypoint(dog);steering=behavior.waypoint;
    }else steering=dogDirectSteering(environment,dog,core.current);
   }
   moveDogNavigation(dog,steering,step,environment,behavior.mode==='chase'?6.2:4.4);
   camera.position.set(p.x-Math.sin(p.headingY)*4.8,p.y+2.7,p.z-Math.cos(p.headingY)*4.8);camera.lookAt(p.x,p.y+1.15,p.z);camera.updateMatrixWorld();
   wildlife.update(time,p.x,p.z,camera,{threats:[p,...(behavior.chasing?[dog]:[])]});state=receipt();
   assert.equal(state.deer.insideCount,6);assert.equal(state.deer.escapes,0);assert(state.gateClosed);
   const b=state.deer.bounds;
   for(const actor of [dog,p])assert(!(actor.x>b.minX&&actor.x<b.maxX&&actor.z>b.minZ&&actor.z<b.maxZ),'No actor may cross the closed preserve boundary');
   assert(state.deer.animals.every(animal=>distance(animal,p)>state.deer.awareness.flee),'Player movement must never substitute for a dog startle');
   return state;
  };
  const poll=(key=null)=>{for(let i=0;i<framesPerPoll;i++)frame(key);return state;};
  const walk=(point,faceOnly=false)=>{
   const initial={...state.player},start=time;
   while(true){const input=wildlifeNavigationInput(state.player,initial,point,{faceOnly});if(input.done)break;poll(input.key);assert(time-start<90,`Navigation stalled at age ${age}/${hz}Hz/${pollMs}ms: ${JSON.stringify({player:state.player,point,input})}`);}
  };
  try{
   frame();const grazeStart=time;
   while(!state.deer.states.grazing){poll();assert(time-grazeStart<15,'Natural grazing must be visible at the Guide view');}
   for(let i=0;i<hz;i++)frame();
   const alertStart=time;while(!state.deer.states.alert){poll('w');assert(time-alertStart<20,'The ordinary Guide approach must raise alert');}
   for(let i=0;i<hz;i++)frame();
   behavior.issue('come',dog);steering=null;dog.speed=0;
   let route=planPreserveApproach(state);const side=route.side,start=time;
   for(const point of route.waypoints)walk(point);
   const travelSeconds=time-start;let waitingSeconds=0,alignment=0;
   // Grazing may change during the walk. Observe the same selected face until
   // a real animal enters reach; keep Come active so it can continue grazing.
   while(true){
    const waitStart=time;
    while(!preserveChaseAccess(state,side).ready){poll();assert(time-waitStart<90,`No natural reachable deer at age ${age}/${side}`);}
    waitingSeconds+=time-waitStart;
    route=planPreserveApproach(state,side);for(const point of route.waypoints)walk(point);walk(route.lookAt,true);
    if(preserveChaseAccess(state,side).ready)break;
    assert(++alignment<4,'Natural grazing repeatedly invalidated the exterior approach');
   }
   // The original alert capture is complete. Keep the player at the exterior
   // observation point while only the commanded dog closes on the herd.
   assert(state.deer.animals.every(animal=>distance(animal,state.player)>state.deer.awareness.flee));
   const heldPlayer={...state.player};behavior.issue('chase',dog);steering=null;dog.speed=0;const chaseStart=time;
   while(!(state.deer.visible&&state.deer.states.fleeing&&behavior.chasing&&behavior.targetId?.startsWith('deer:'))){
    poll();assert(time-chaseStart<30,`No dog-induced flee at age ${age}/${hz}Hz/${pollMs}ms/${side}: ${JSON.stringify({dog:{x:dog.x,z:dog.z},target:behavior.targetId,animals:state.deer.animals,access:preserveChaseAccess(state,side)})}`);
   }
   assert(distance(state.player,heldPlayer)<1e-5);assert(requests>0);
   assert(state.deer.animals.every(animal=>distance(animal,state.player)>state.deer.awareness.flee));
   results.push({age,hz,pollMs,side,travelSeconds,waitingSeconds,approachSeconds:chaseStart-start,chaseSeconds:time-chaseStart,alignment});
  }finally{wildlife.dispose();}
 }
 console.log('Preserve exterior coverage',JSON.stringify({cases:results.length,maxTravelSeconds:Math.max(...results.map(r=>r.travelSeconds)),maxWaitingSeconds:Math.max(...results.map(r=>r.waitingSeconds)),maxApproachSeconds:Math.max(...results.map(r=>r.approachSeconds)),maxChaseSeconds:Math.max(...results.map(r=>r.chaseSeconds)),maxRealignments:Math.max(...results.map(r=>r.alignment))}));
});
