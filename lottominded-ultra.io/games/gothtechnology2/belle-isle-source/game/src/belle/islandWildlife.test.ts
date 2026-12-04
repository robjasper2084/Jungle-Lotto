import {createNativeBirdMotion,nativeBirdMotionPose,startleNativeBird} from './islandWildlifePlan.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Worker as NodeWorker} from 'node:worker_threads';
import * as T from 'three';
import fs from 'node:fs';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {createNativeBirdGeometry,createWhiteTailedDeerGeometry,addIslandWildlife} from './islandWildlife.ts';
import {NATIVE_BIRD_SPECIES,nativeBirdPose,wildlifeLod,type BirdRoute} from './islandWildlifePlan.ts';
import {surfaceKind} from './realisticMaterialRules.ts';
import {insideDeerPreserve,DEER_BODY_RADIUS,DEER_GRAZE_ANGLE,DEER_TAIL_ANGLE} from './deerPreserve.ts';
import {createDogGroundContacts} from './dogGroundContacts.ts';
import {DogChaseNavigation} from './dogChaseNavigation.ts';
import {DogBehavior,dogDirectSteering,moveDogNavigation} from './dogBehavior.ts';
import type {DogChaseResult} from './dogChasePlan.ts';
import type {SwimmingDog} from './dogSwimming.ts';
import {RideCore} from '../../runtime/ride-core/src/ridecore.ts';
import {keepOriginalTree} from './surveyVegetation.ts';
const map=JSON.parse(fs.readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
const route:BirdRoute={id:1,species:'red-winged-blackbird',a:{x:0,y:3,z:0},b:{x:30,y:4,z:10},clearance:6,phase:0};

test('native bird routes include grounded perches, continuous flights and wrist-delayed wing strokes',()=>{
 for(const species of NATIVE_BIRD_SPECIES){const r={...route,species};let perched=0,flying=0;for(let i=0;i<900;i++){const p=nativeBirdPose(r,i/20);assert(Object.values(p).filter(v=>typeof v==='number').every(Number.isFinite));if(p.state==='perched')perched++;else flying++;}assert(perched>0&&flying>0);}
 const start=nativeBirdPose(route,0),launch=nativeBirdPose(route,7.8),land=nativeBirdPose(route,15);assert.equal(start.y,3);assert(Math.hypot(start.x-launch.x,start.y-launch.y,start.z-launch.z)<1e-6);assert.equal(land.y,4);
 const before=nativeBirdPose(route,15-1e-5);assert(Math.hypot(before.x-land.x,before.y-land.y,before.z-land.z)<.0001);
 const flight=nativeBirdPose(route,10),glide=nativeBirdPose(route,10,true);assert.equal(flight.x,glide.x);assert.equal(glide.wing,.08);assert.equal(glide.wrist,.03);assert.notEqual(flight.wing,flight.wrist);
});
test('actual bird Guide frames both mapped perches and the full live flight with the unchanged native camera',()=>{
 const trees=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')).trees.filter(keepOriginalTree);
 for(const [hz,reduced] of [[60,false],[20,true]] as const){
  const terrain=new ParkTerrain(map),scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,trees),view=wildlife.birdInspection!;
  assert(view);assert(terrain.land(view.x,view.z));assert.equal(terrain.obstructed(view.x,view.z,1.35),false);
  const core=new RideCore(terrain,{spawn:{position:{x:view.x,y:terrain.height(view.x,view.z),z:view.z},headingY:view.heading}});
  core.advance(1/60,{dismount:true,instantDismount:true});const player=core.current;
  assert.equal(player.footMode,2);assert.equal(player.footBlend,1);assert.equal(terrain.obstructed(player.x,player.z,.6),false);
  const first=wildlife.getTargets().find(t=>t.kind==='bird')!;
  assert.equal(first.id,'bird:97');assert(Math.hypot(first.x-3101.555,first.z-43.324)<1e-6,'Use the observed native route, not a synthetic flight');
  // The actual main.ts on-foot TPP branch: 60° FOV, 16:9 native viewport,
  // 4.8 m follow distance, Guide pitch -.10 and ordinary camera collision.
  const cameraFor=(p:{x:number;y:number;z:number;headingY:number})=>{
   const camera=new T.PerspectiveCamera(60,2560/1440,.1,8000),target=new T.Vector3(p.x,p.y+1.15,p.z);
   const desired=target.clone().add(new T.Vector3(-Math.sin(p.headingY)*4.8,1.4-.10*3,-Math.cos(p.headingY)*4.8));
   const direction=desired.clone().sub(target),distance=direction.length();direction.normalize();
   const hit=terrain.raycastCamera(target,direction,distance,.16);if(hit!==null)desired.copy(target).addScaledVector(direction,Math.max(.15,hit-.2));
   camera.position.copy(desired);camera.lookAt(target);camera.updateMatrixWorld();return camera;
  };
  const camera=cameraFor(player),legacyPlayer={x:3094.063238336705,y:2,z:33.872232589595654,headingY:.7266423406817256};
  const legacy=cameraFor(legacyPlayer);let oldMissing=0,flight=0,perched=0,otherPerch=false,longestWait=0,run=0,last='';
  try{
   for(let frame=0;frame<=30*hz;frame++){
    const time=frame/hz;
    wildlife.update(time,legacyPlayer.x,legacyPlayer.z,legacy,{reduced,threats:[]});if(wildlife.snapshot().birds.visible===0)oldMissing++;
    wildlife.update(time,player.x,player.z,camera,{reduced,threats:[]});
    const pose=wildlife.getTargets().find(t=>t.id===first.id)!;assert(pose.kind==='bird');
    const ndc=new T.Vector3(pose.x,pose.y+.45,pose.z).project(camera);
    assert(Math.abs(ndc.x)<.9&&Math.abs(ndc.y)<.9&&ndc.z>-1&&ndc.z<1,'The whole route has visible framing margin');
    const state=wildlife.snapshot().birds;assert(state.visible>0);
    if(pose.state==='flying'){assert(state.flying>0);flight++;}else{assert(state.perched>0);perched++;if(Math.hypot(pose.x-first.x,pose.z-first.z)>20)otherPerch=true;}
    run=pose.state===last?run+1:1;longestWait=Math.max(longestWait,run/hz);last=pose.state;
   }
   assert(oldMissing>hz*10,'Reproduce the observed old view losing the route');
   assert(flight>hz*14&&perched>hz*15&&otherPerch);assert(longestWait<8,'Neither normal phase needs a longer stage timeout');
   assert.equal(wildlife.snapshot().birds.startles,0,'Inspection must not force the ordinary route or startle state');
   // Ordinary proximity still interrupts a stationary perch through the real
   // 15 Hz behavior step; the Guide did not replace the animation controller.
   for(let frame=1;frame<=hz;frame++)wildlife.update(30+frame/hz,player.x,player.z,camera,{reduced,threats:[{x:first.x,z:first.z}]});
   const startled=wildlife.getTargets().find(t=>t.id===first.id)!;assert(startled.kind==='bird');
   assert(wildlife.snapshot().birds.startles>0);assert.equal(startled.state,'flying');
  }finally{wildlife.dispose();}
 }
});
test('species geometry has distinct silhouettes, articulated parts and bounded real LOD reductions',()=>{
 const signatures=new Set<number>();for(const species of NATIVE_BIRD_SPECIES){const near=createNativeBirdGeometry(species),far=createNativeBirdGeometry(species,true);assert(far.attributes.position.count<near.attributes.position.count*.45);signatures.add(near.attributes.position.count);
  for(const g of [near,far]){for(const attr of ['position','normal','color','faJoint','faPivot'])assert(Array.from(g.attributes[attr].array).every(Number.isFinite));assert(g.boundingSphere!.radius<1.6);g.dispose();}}
 assert(signatures.size>1);const deer=createWhiteTailedDeerGeometry(),far=createWhiteTailedDeerGeometry(true);assert(far.attributes.position.count<deer.attributes.position.count*.5);assert(deer.boundingSphere!.radius<1.7);const joints=new Set(Array.from(deer.attributes.faJoint.array));for(let i=10;i<=15;i++)assert(joints.has(i));deer.dispose();far.dispose();
 assert.equal(wildlifeLod(50,0),0);assert.equal(wildlifeLod(50,1),1);assert.equal(wildlifeLod(300),2);
});
test('actual mapped preserve registers physical fences and removes only its own collision objects',()=>{
 const terrain=new ParkTerrain(map),before=terrain.boxes.length,scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,[]);assert(wildlife.preserve);assert.equal(wildlife.stats.deer,6);assert.equal(terrain.boxes.length,before+4);
 const p=wildlife.preserve!;assert(terrain.obstructed(p.gate.x,p.gate.z,.3));assert.equal(terrain.raycastCamera({x:p.center.x,y:3,z:p.minZ-3},{x:0,y:0,z:1},10,.3)!<3,true);
 const foreign={minX:0,maxX:1,minZ:0,maxZ:1,height:1};terrain.boxes.push(foreign);wildlife.dispose();wildlife.dispose();assert.equal(terrain.boxes.length,before+1);assert(terrain.boxes.includes(foreign));assert.equal(scene.children.length,0);
});

test('a commanded dog uses its worker route to startle deer behind the closed fence and then recalls',{timeout:30000},async()=>{
 // Positions from the native High capture that stalled directly in front of
 // the closed gate. The player stays still; only the commanded dog approaches.
 const observed=[[3109.874,79.707],[3119.751,81.101],[3101.393,84.406],[3121.221,78.502],[3101.249,73.948],[3111.868,82.712]];
 const trees=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')).trees;
 for(const hz of [20,60])for(const reduced of [false,true]){
  const terrain=new ParkTerrain(map),scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,trees),preserve=wildlife.preserve!;
  const player=Object.freeze({x:3110.68,y:2,z:62.701,headingY:0,speed:0});
  const dog:SwimmingDog={x:3112.0296,y:2,z:61.8797,heading:0,speed:0,groundPitch:0,groundRoll:0,sit:0,lie:0};
  const environment=createDogGroundContacts(terrain),navigation=new DogChaseNavigation(terrain,environment),behavior=new DogBehavior();
  behavior.observePlayer(player);behavior.issue('chase',dog);
  wildlife.stats.states.forEach((deer,i)=>Object.assign(deer,{x:observed[i][0],z:observed[i][1],speed:0,mode:i===4?'alert':i<2?'grazing':'idle',head:i<2?1:0}));
  const camera=new T.PerspectiveCamera(60,16/9,.1,1000);camera.position.set(player.x,player.y+2.7,player.z-4.8);camera.lookAt(player.x,player.y+1.15,player.z);camera.updateMatrixWorld();
  const entry=new URL('./dogChase.worker.ts',import.meta.url).href;
  const worker=new NodeWorker(`const {parentPort,threadId}=require('node:worker_threads');
   globalThis.self={onmessage:null,postMessage:value=>parentPort.postMessage({threadId,value})};
   import(${JSON.stringify(entry)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({threadId,ready:true});});`,{eval:true});
  let time=0,fled=false,requests=0,steering:ReturnType<typeof dogDirectSteering>=null;
  try{
   const [ready]=await once(worker,'message');assert(ready.ready&&ready.threadId>0);
   const frame=async()=>{
    time+=1/hz;
    if(behavior.tick(1/hz)){
     if(behavior.mode==='chase'){
      navigation.update(dog);assert(navigation.lastSamples<=64);
      if(navigation.grid&&behavior.chaseDue()){
       const reply=once(worker,'message');worker.postMessage({type:'plan',requestId:++requests,generation:behavior.generation,dog:{x:dog.x,z:dog.z,speed:Math.max(3,dog.speed)},targets:wildlife.getTargets(),nav:navigation.grid});
       const [message]=await reply;assert(message.threadId>0);const result=message.value as DogChaseResult;
       assert.equal(result.requestId,requests);assert(behavior.acceptRoute(result.generation,result.targetId,result.path,result.status==='blocked'));
      }
      behavior.advanceWaypoint(dog);steering=behavior.waypoint;
     }else steering=dogDirectSteering(environment,dog,player);
    }
    moveDogNavigation(dog,steering,1/hz,environment);
    wildlife.update(time,player.x,player.z,camera,{reduced,threats:[player,...(behavior.chasing?[dog]:[])]});
    const evidence=wildlife.snapshot();assert.equal(evidence.deer.total,6);assert.equal(evidence.deer.insideCount,6);assert(evidence.gateClosed);
    assert(!(dog.x>preserve.minX-.28&&dog.x<preserve.maxX+.28&&dog.z>preserve.minZ-.28&&dog.z<preserve.maxZ+.28),'Dog must remain outside the closed preserve');
    if(!fled&&evidence.deer.states.fleeing>0&&evidence.deer.visible>0){
     assert(behavior.chasing);assert.match(behavior.targetId!,/^deer:/);assert(requests>0);
     assert(wildlife.stats.states.every(deer=>Math.hypot(deer.x-player.x,deer.z-player.z)>evidence.deer.awareness.flee),'Stationary player must stay outside every flee radius');
     fled=true;
    }
   };
   await frame();const evidence=wildlife.snapshot();
   assert.deepEqual(evidence.deer.bounds,{minX:3095,maxX:3125,minZ:70,maxZ:90});assert.deepEqual(evidence.deer.awareness,{alert:15,flee:7});
   evidence.deer.bounds!.minZ=-100;const mutableAwareness:{alert:number;flee:number}=evidence.deer.awareness;mutableAwareness.flee=100;
   assert.equal(wildlife.snapshot().deer.bounds!.minZ,70);assert.equal(wildlife.snapshot().deer.awareness.flee,7,'Read-only receipts must not mutate behavior');
   for(let i=0;i<hz*8;i++)await frame();assert(fled,'The unchanged seven-metre awareness radius must trigger a visible flee');
   behavior.issue('come',dog);steering=null;worker.postMessage({type:'cancel',generation:behavior.generation,requestId:requests});
   const beforeRecall=requests;
   for(let i=0;i<hz*10;i++)await frame();
   assert.equal(requests,beforeRecall);assert.equal(behavior.chasing,false);assert.equal(behavior.targetId,null);
   assert(Math.hypot(dog.x-player.x,dog.z-player.z)<1.5,'Come must recall the dog from the reachable fence boundary');
  }finally{
   wildlife.dispose();await worker.terminate();
  }
 }
});
test('frustum rejection and LOD do not disable 90-second deer boundary simulation',()=>{
 const terrain=new ParkTerrain(map),scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,[]),p=wildlife.preserve!,camera=new T.PerspectiveCamera(60,16/9,.1,1000);
 camera.position.set(p.center.x,4,p.minZ-8);camera.lookAt(p.center.x,3,p.center.z);camera.updateMatrixWorld();wildlife.update(0,camera.position.x,camera.position.z,camera);assert(wildlife.stats.visibleDeer>0);assert(wildlife.stats.draws<=wildlife.stats.maxDraws);
 let disposed=0;scene.traverse(o=>{const m=o as T.Mesh;if(m.geometry)m.geometry.addEventListener('dispose',()=>disposed++);});
 camera.lookAt(p.center.x,4,p.minZ-100);camera.updateMatrixWorld();for(let i=1;i<=2700;i++){wildlife.update(i/30,p.center.x,p.minZ-1,camera,{running:true,threats:[{x:p.center.x,z:p.minZ-1}]});for(const deer of wildlife.stats.states)assert(insideDeerPreserve(p,deer.x,deer.z));}assert.equal(wildlife.stats.visibleDeer,0);
 const snapshot=JSON.stringify(wildlife.stats.states);wildlife.update(200,p.center.x,p.minZ-1,camera,{running:false});assert.equal(JSON.stringify(wildlife.stats.states),snapshot);
 scene.traverse(o=>{if((o as T.InstancedMesh).isInstancedMesh)assert.equal(o.frustumCulled,true);});wildlife.dispose();assert(disposed>5);
});

test('white-tailed fur retains the photographic animal surface without treating its fence as fur',()=>{
 assert.equal(surfaceKind('White-tailed deer fur coat','White-tailed deer near LOD'),'fur');
 assert.equal(surfaceKind('Weathered timber wildlife fence','Nature Center authored deer preserve closed gate'),'wood');
 assert.equal(surfaceKind('Native bird feather surfaces','great-blue-heron near LOD'),'feather');
});

test('articulated grazing geometry reaches grass, preserves the head shape and raises the white tail',()=>{
 const g=createWhiteTailedDeerGeometry(),position=g.attributes.position,pivot=g.attributes.faPivot,joint=g.attributes.faJoint;
 const posed=(index:number,head:number,tail:number)=>{const angle=joint.getX(index)===14?head*DEER_GRAZE_ANGLE:joint.getX(index)===15?tail*DEER_TAIL_ANGLE:0,c=Math.cos(angle),s=Math.sin(angle),y=position.getY(index)-pivot.getY(index),z=position.getZ(index)-pivot.getZ(index);return new T.Vector3(position.getX(index),pivot.getY(index)+y*c-z*s,pivot.getZ(index)+y*s+z*c);};
 const muzzle:number[]=[],whiteTail:number[]=[],head:number[]=[];
 for(let i=0;i<position.count;i++){
  if(joint.getX(i)===14){head.push(i);if(position.getZ(i)>.995&&position.getY(i)>1.48&&position.getY(i)<1.62)muzzle.push(i);}
  if(joint.getX(i)===15&&position.getZ(i)<-.84)whiteTail.push(i);
 }
 assert(muzzle.length>10&&whiteTail.length>10);
 const muzzleHeights=muzzle.map(i=>posed(i,1,0).y);assert(Math.min(...muzzleHeights)>=0);assert(Math.max(...muzzleHeights)<.18);assert(Math.min(...muzzleHeights)<.09);
 for(let i=0;i<head.length-37;i+=83){const a=head[i],b=head[i+37];assert(Math.abs(posed(a,0,0).distanceTo(posed(b,0,0))-posed(a,1,0).distanceTo(posed(b,1,0)))<1e-7);}
 const rest=whiteTail.reduce((sum,i)=>sum+posed(i,0,0).y,0)/whiteTail.length,raised=whiteTail.reduce((sum,i)=>sum+posed(i,0,1).y,0)/whiteTail.length;assert(raised>rest+.20);assert(raised>1.25);
 // The collision inset contains every intermediate grazing/tail blend, not
 // only the standing torso and the two animation endpoints.
 for(let blend=0;blend<=20;blend++)for(let i=0;i<position.count;i++){const p=posed(i,blend/20,blend/20);assert(Math.hypot(p.x,p.z)<=DEER_BODY_RADIUS);assert(p.y>=-.001);}
 g.dispose();
});
test('birds face the curved flight tangent and pitch their beak up during ascent',()=>{
 for(const time of [8.4,10,12.2,23.8,26,28.2]){
  const p=nativeBirdPose(route,time),a=nativeBirdPose(route,time-.0001),b=nativeBirdPose(route,time+.0001),vx=b.x-a.x,vz=b.z-a.z,vy=b.y-a.y;
  const expected=Math.atan2(vx,vz),error=Math.atan2(Math.sin(p.yaw-expected),Math.cos(p.yaw-expected));assert(Math.abs(error)<.0001);
  if(vy>1e-7)assert(p.pitch<0);else if(vy< -1e-7)assert(p.pitch>0);
 }
});
test('deer decisions run at 15 Hz and chase targets are detached readonly world poses',()=>{
 const terrain=new ParkTerrain(map),scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,[]),p=wildlife.preserve!,camera=new T.PerspectiveCamera();camera.position.set(p.center.x,4,p.minZ-15);camera.lookAt(p.center.x,3,p.center.z);
 wildlife.update(0,p.center.x,p.minZ-15,camera);const initial=wildlife.stats.states.map(d=>d.age);wildlife.update(1/30,p.center.x,p.minZ-15,camera);assert.deepEqual(wildlife.stats.states.map(d=>d.age),initial);
 wildlife.update(2/30,p.center.x,p.minZ-15,camera);assert(wildlife.stats.states[0].age>initial[0]);assert.equal(wildlife.stats.simulationHz,15);
 const targets=wildlife.getTargets();assert.equal(targets.length,6);assert(Object.isFrozen(targets));assert(targets.every(t=>Object.isFrozen(t)&&t.kind==='deer'&&Number.isFinite(t.x)&&Number.isFinite(t.y)&&Number.isFinite(t.z)));
 const x=wildlife.stats.states[0].x;assert.throws(()=>{(targets[0] as {x:number}).x=0;},TypeError);assert.equal(wildlife.stats.states[0].x,x);wildlife.dispose();
});

test('bird interception velocities match the actual curved motion in metres per second and stay bounded',()=>{
 for(const species of NATIVE_BIRD_SPECIES){const r={...route,species,b:{x:40,y:4,z:10},clearance:species==='great-blue-heron'?10:6};
  for(let t=.05;t<84;t+=.05){const p=nativeBirdPose(r,t),a=nativeBirdPose(r,t-.00001),b=nativeBirdPose(r,t+.00001),glide=nativeBirdPose(r,t,true);assert([p.vx,p.vy,p.vz].every(Number.isFinite));assert(Math.hypot(p.vx,p.vz)<13);assert(Math.abs(p.vy)<4);
   assert(Math.abs(p.vx-(b.x-a.x)/.00002)<.0002);assert(Math.abs(p.vz-(b.z-a.z)/.00002)<.0002);assert(Math.abs(p.vy-(b.y-a.y)/.00002)<.0002);assert.equal(p.vx,glide.vx);assert.equal(p.vz,glide.vz);
   if(p.state==='perched')assert.equal(Math.hypot(p.vx,p.vy,p.vz),0);
  }
 }
});
test('target velocities freeze on pause and fauna respects the actor .05-second integration cap',()=>{
 const terrain=new ParkTerrain(map),scene=new T.Scene(),trees=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')).trees;
 const wildlife=addIslandWildlife(scene,map,terrain,trees),p=wildlife.preserve!,camera=new T.PerspectiveCamera();camera.position.set(p.center.x,4,p.minZ-15);camera.lookAt(p.center.x,3,p.center.z);
 wildlife.update(0,p.center.x,p.minZ-15,camera);const initial=wildlife.stats.states[0].age;wildlife.update(.1,p.center.x,p.minZ-15,camera);assert.equal(wildlife.stats.states[0].age,initial);wildlife.update(.2,p.center.x,p.minZ-15,camera);assert(wildlife.stats.states[0].age-initial<.067);
 let flight=false;for(let i=1;i<=600;i++){wildlife.update(.2+i/30,p.center.x,p.minZ-15,camera,{running:true,reduced:true});const birds=wildlife.getTargets().filter(t=>t.kind==='bird');assert(birds.every(t=>Number.isFinite(t.vx)&&Number.isFinite(t.vz)&&Math.hypot(t.vx,t.vz)<13));if(birds.some(t=>Math.hypot(t.vx,t.vz)>.2))flight=true;}assert(flight);
 wildlife.update(25,p.center.x,p.minZ-15,camera,{running:false});const paused=wildlife.getTargets();assert(paused.every(t=>t.vx===0&&t.vz===0));wildlife.update(40,p.center.x,p.minZ-15,camera,{running:false});assert.deepEqual(wildlife.getTargets(),paused);wildlife.dispose();
});


test('close threats launch perched birds continuously and target velocity follows the same flight',()=>{
 for(const time of [1,17]){
  const motion=createNativeBirdMotion(),before=nativeBirdMotionPose(route,motion,time);assert.equal(before.state,'perched');
  assert.equal(startleNativeBird(route,motion,time,[{x:before.x+20,z:before.z}]),false);
  assert.equal(startleNativeBird(route,motion,time,[{x:before.x+1,z:before.z}]),true);
  const launch=nativeBirdMotionPose(route,motion,time);assert(Math.hypot(launch.x-before.x,launch.y-before.y,launch.z-before.z)<1e-10);assert(Math.hypot(launch.vx,launch.vy,launch.vz)<1e-10);assert(Math.abs(launch.yaw-before.yaw)<1e-10);
  const flight=nativeBirdMotionPose(route,motion,time+.1),a=nativeBirdMotionPose(route,motion,time+.1-.00001),b=nativeBirdMotionPose(route,motion,time+.1+.00001),reduced=nativeBirdMotionPose(route,motion,time+.1,true);
  assert.equal(flight.state,'flying');assert(flight.y>before.y);assert(Math.abs(flight.vx-(b.x-a.x)/.00002)<.0001);assert(Math.abs(flight.vz-(b.z-a.z)/.00002)<.0001);assert.equal(flight.x,reduced.x);assert.equal(flight.y,reduced.y);assert.equal(flight.vz,reduced.vz);
  assert.equal(startleNativeBird(route,motion,time+.1,[{x:flight.x,z:flight.z}]),false);assert.equal(motion.startles,1);
 }
});
test('a nearby commanded threat starts a real bird flight, with high birds excluded from ground pursuit',()=>{
 const terrain=new ParkTerrain(map),scene=new T.Scene(),trees=JSON.parse(fs.readFileSync(new URL('../../public/belle/nature/placements.json',import.meta.url),'utf8')).trees,wildlife=addIslandWildlife(scene,map,terrain,trees),guide=wildlife.birdInspection!,camera=new T.PerspectiveCamera();camera.position.set(guide.x,5,guide.z);camera.lookAt(guide.look.x,guide.look.y,guide.look.z);
 wildlife.update(0,guide.x,guide.z,camera,{threats:[]});const before=wildlife.getTargets().find(t=>t.kind==='bird'&&t.state==='perched')!;assert(before&&before.kind==='bird'&&before.eligible);
 for(let i=1;i<=90;i++)wildlife.update(i/30,guide.x,guide.z,camera,{threats:[{x:before.x,z:before.z}],reduced:true});
 const after=wildlife.getTargets().find(t=>t.id===before.id)!;assert(after.kind==='bird'&&after.state==='flying');assert.equal(after.eligible,false);assert(Math.hypot(after.vx,after.vz)>.1);assert(wildlife.snapshot().birds.startles>0);
 wildlife.update(4,guide.x,guide.z,camera,{running:false,threats:[{x:after.x,z:after.z}]});const paused=wildlife.getTargets();wildlife.update(20,guide.x,guide.z,camera,{running:false,threats:[{x:after.x,z:after.z}]});assert.deepEqual(wildlife.getTargets(),paused);wildlife.dispose();
});
