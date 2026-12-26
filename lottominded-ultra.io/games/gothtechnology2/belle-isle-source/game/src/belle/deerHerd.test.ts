import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeHerd} from './deerHerd.mjs';

import {FlightSolids} from './flightCollision.ts';
import {perchPose,livingPose} from './livingIslandPlan.ts';
import {addLivingFauna} from './livingIsland.ts';
import type {ParkMap,ParkTerrain} from './terrain.ts';

test('meadow herd has six independently skinned deer and culls near-detail meshes at distance',()=>{
 const scene=new T.Scene();
 const {group,pose}=makeHerd({T,mergeGeometries,scene,terrain:{height:()=>2}});
 assert.deepEqual(group.position.toArray(),[3078,2,13]);
 let draws=0;
 group.traverseVisible(o=>{if(o instanceof T.Mesh){
  assert.ok(o.geometry.attributes.position.count>0);draws++;
 }});
 assert.equal(draws,14);
 for(const name of ['Albino buck','Doe','Albino fawn']){
  const neck=group.getObjectByName(name)!.children[0];
  pose(0);const angle=neck.rotation.z;
  pose(4);assert.notEqual(neck.rotation.z,angle);
 }
});

test('six deer alert, sprint away, stay inside every boundary and settle after recall',()=>{
 const scene=new T.Scene(),flightSolids=new FlightSolids();
 const {group,pose}=makeHerd({T,mergeGeometries,scene,terrain:{height:()=>2,flightSolids}});
 const animals=group.children.filter(a=>a instanceof T.SkinnedMesh);
 assert.equal(animals.length,6);
 const {minX,maxX,minZ,maxZ}=scene.userData.preserveBounds;
 assert.notEqual(flightSolids.ray({x:3078,y:2.5,z:9},{x:0,y:0,z:1},3,.25),null);
 pose(0);const start=animals[0].position.clone();
 scene.userData.chasingDog={x:3078,z:9.1};
 pose(.15);assert.equal(animals[0].userData.state,'alert');
 pose(.45);assert.equal(animals[0].userData.state,'flee');
 for(let i=1;i<=180;i++)pose(.45+i/60);
 assert(start.distanceTo(animals[0].position)>2);
 for(let i=0;i<=900;i++){
  scene.userData.chasingDog={x:3078+8*Math.cos(i/85),z:15+7*Math.sin(i/85)};
  pose(4+i/60);
  for(const t of scene.userData.herdTargets){
   assert(t.x>=minX+1&&t.x<=maxX-1&&t.z>=minZ+1&&t.z<=maxZ-1);
  }
 }
 scene.userData.chasingDog=null;
 for(let i=0;i<=1800;i++)pose(20+i/60);
 for(const a of animals)assert.equal(a.userData.state,'graze');
 pose(51,77);
 assert(!scene.userData.herdTargets&&animals.every(a=>!a.visible));
});

test('native perching pair rests on posts and flies between them',()=>{
 const b={x:0,z:1,endX:8,endZ:7,phase:0};
 assert.deepEqual(perchPose(b,1),perchPose(b,6));
 assert.equal(perchPose(b,12).x,8);
 for(const t of [8.5,18.5])assert(perchPose(b,t).up>4&&perchPose(b,t).x===4);
});

test('chase flushes a perched cardinal and publishes its moving coordinates with a stable ID',()=>{
 const scene=new T.Scene();
 const map={roads:[],areas:[],island:[]} as unknown as ParkMap;
 const terrain={height:()=>2} as unknown as ParkTerrain;
 const fauna=addLivingFauna(scene,map,terrain,[]);
 scene.userData.preserveBounds={minX:3071.5,maxX:3084.5,minZ:10.65,maxZ:19};
 fauna.update(0,3078,9);
 const perch=scene.userData.birdTargets[0];
 scene.userData.chasingDog={x:3078,z:9};
 for(let i=1;i<=105;i++)fauna.update(i/60,3078,9);
 const flight=scene.userData.birdTargets[0];
 assert.equal(flight.id,perch.id);
 assert(flight.z>perch.z+3);
 fauna.update(2,2000,100);
 assert.equal(scene.userData.birdTargets.length,0);
});

test('independent ear pivots preserve the hoof palette and hold still when paused',()=>{
 const scene=new T.Scene(),{group,pose}=makeHerd({T,mergeGeometries,scene,terrain:{height:()=>2}});
 const deer=group.children.find(o=>o instanceof T.SkinnedMesh) as T.SkinnedMesh;
 const bones=deer.skeleton.bones;
 assert.deepEqual(bones.slice(11).map(b=>b.name),['earL','earR']);
 const ears=()=>bones.slice(11).map(b=>b.rotation.x);
 pose(0);const first=ears();pose(1.3);const second=ears();
 assert.notDeepEqual(first,second);pose(1.3);assert.deepEqual(ears(),second);
});

test('cottontails and squirrels plant on the ground between bounds',()=>{
 for(const species of ['cottontail','squirrel'] as const){
  const site={x:0,z:0,phase:0,radius:2.4,species};
  const hold=livingPose(site,species==='cottontail'?.55:.39);
  const wait=livingPose(site,species==='cottontail'?.76:.51);
  assert.equal(hold.up,0);assert.deepEqual(hold,wait);
  assert(livingPose(site,.22).up>0);
  assert(Math.hypot(hold.x-livingPose(site,0).x,hold.z-livingPose(site,0).z)>.2);
 }
});

import {forestClearings} from './forestDeer.ts';
test('the deer watches a visitor that alerted it even when a distant dog is chasing elsewhere',()=>{
 function bearing(distantDog:boolean){
  const scene=new T.Scene();
  const {group,targets,pose}=makeHerd({T,mergeGeometries,scene,terrain:{height:()=>2},clearing:forestClearings[0]});
  const {x,z}=targets[0],visitor={x,z:z+2};
  if(distantDog)scene.userData.chasingDog={x,z:z-40};
  for(let i=0;i<=12;i++)pose(i/60,2,visitor);
  const deer=group.children.find(o=>o instanceof T.SkinnedMesh) as T.SkinnedMesh;
  assert.equal(deer.userData.state,'alert');
  return deer.skeleton.bones[2].rotation.y;
 }
 const alone=bearing(false);
 assert(alone<-.25);assert.equal(bearing(true),alone);
});
