import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as NodeWorker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import * as T from 'three';
import {DOG_CHASE_LIMITS,dogChaseIntercept,dogChaseTargetEligible,planDogChase,type DogChaseGrid,type DogChaseRequest,type DogChaseMessage,type DogChaseCancel,type DogChaseResult,type DogChaseTarget} from './dogChasePlan.ts';
import {createDogChasePlanner,type DogChaseWorkerPort} from './dogChaseClient.ts';
import {DogBehavior,dogDirectSteering,moveDogNavigation,type PetCommand} from './dogBehavior.ts';
import {dogIsClambering} from './dogRockLocomotion.ts';
import {DogChaseNavigation} from './dogChaseNavigation.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {createDogGroundContacts} from './dogGroundContacts.ts';
import {addIslandWildlife} from './islandWildlife.ts';
import {dogWaterPathClear,type SwimmingDog,type DogWaterPoint} from './dogSwimming.ts';

function grid():DogChaseGrid{return {originX:-24,originZ:-24,cellSize:2,width:25,height:25,walkable:new Uint8Array(625).fill(1),revision:1};}
function request():DogChaseRequest{return{generation:1,dog:{x:0,z:0,speed:4},targets:[{id:'deer:1',kind:'deer',x:10,z:0,vx:0,vz:0,radius:1.16}],nav:grid()};}

test('worker planner chooses the nearest eligible native animal and respects stand-off distance',()=>{
 const input=request();input.targets=[{id:'ineligible',kind:'bird',x:1,z:0,eligible:false},{id:'far-deer',kind:'deer',x:15,z:0,radius:1.16},{id:'near-bird',kind:'bird',x:6,z:0,radius:.3},{id:'outside-radius',kind:'bird',x:41,z:0},{id:'invalid',kind:'deer',x:NaN,z:0}];
 const result=planDogChase(input,8);assert.equal(result.targetId,'near-bird');assert.equal(result.status,'route');assert.equal(result.generation,1);assert.equal(result.requestId,8);assert.equal(result.navRevision,1);
 const end=result.path.at(-1)!;assert(Math.hypot(end.x-6,end.z)>=result.standOff-1e-8);assert(result.path.every(p=>Number.isFinite(p.x+p.z)));assert(result.visited<=DOG_CHASE_LIMITS.maxVisited);
 input.dog={x:5,z:0,speed:4};assert.equal(planDogChase(input).status,'stand-off','Never send a path through an animal already within personal space');
});

test('velocity interception leads a moving target but bounds horizon, velocity and local chase radius',()=>{
 const lead=dogChaseIntercept({x:0,z:0,speed:4},{id:'bird',kind:'bird',x:10,z:0,vx:0,vz:2});
 assert.equal(lead.seconds,2);assert.equal(lead.x,10);assert.equal(lead.z,4);
 const fast=dogChaseIntercept({x:0,z:0,speed:4},{id:'bird',kind:'bird',x:39,z:0,vx:2000,vz:1000});
 assert(Math.hypot(fast.x,fast.z)<=40+1e-9);assert(fast.seconds<=2);
 const invalidVelocity=dogChaseIntercept({x:0,z:0,speed:4},{id:'deer',kind:'deer',x:10,z:0,vx:NaN,vz:Infinity});assert.equal(invalidVelocity.z,0);assert.equal(invalidVelocity.x,10);
});

test('closed preserve fence keeps pursuit on its reachable side with no gate jump',()=>{
 const input=request();input.dog={x:-10,z:0,speed:4};input.targets=[{id:'enclosed-deer',kind:'deer',x:5,z:0,radius:1.16}];
 for(let z=0;z<input.nav.height;z++)input.nav.walkable[z*input.nav.width+12]=0;
 const result=planDogChase(input);assert.equal(result.status,'route');assert.equal(result.partial,true);assert.equal(result.targetId,'enclosed-deer');assert(result.path.length>0);
 assert(result.path.every(p=>p.x<=-2),'A* must stop at the walkable side of a fully closed enclosure fence');
 assert.match(result.reason!,/boundary/);
});

test('A* routes around a solid barrier and never cuts a blocked diagonal corner',()=>{
 const input=request();input.dog={x:-8,z:0,speed:4};input.targets=[{id:'bird',kind:'bird',x:8,z:0,radius:.3}];
 for(let z=0;z<17;z++)input.nav.walkable[z*25+12]=0;
 const result=planDogChase(input);assert.equal(result.status,'route');assert.equal(result.partial,false);assert(result.path.some(p=>p.z>=10),'Route must use the real opening beyond the barrier');
 const corner=request();corner.nav={originX:0,originZ:0,cellSize:1,width:3,height:3,revision:2,walkable:Uint8Array.from([1,0,1,0,1,1,1,1,1])};corner.targets=[{id:'bird',kind:'bird',x:2,z:2}];
 const blocked=planDogChase(corner);assert.equal(blocked.status,'blocked');assert.deepEqual(blocked.path,[]);
});

test('unknown cells, malformed grids and missing nearby targets fail closed',()=>{
 const input=request();input.nav.walkable.fill(0);assert.equal(planDogChase(input).status,'blocked');
 input.nav=grid();input.nav.width=66;assert.equal(planDogChase(input).status,'invalid-grid');
 input.nav=grid();input.nav.walkable[4]=2;assert.equal(planDogChase(input).status,'invalid-grid');
 input.nav=grid();input.targets=[];assert.equal(planDogChase(input).status,'no-target');
 input.targets=[{id:'far',kind:'deer',x:100,z:100}];assert.equal(planDogChase(input).status,'no-target');
 input.dog.x=NaN;assert.equal(planDogChase(input).status,'invalid-grid');
});

test('MacArthur chase routes climb all four banks, preserve the trails and distinguish deck from pier',()=>{
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const terrain=new ParkTerrain(map,true),contacts=createDogGroundContacts(terrain);
 const nav=new DogChaseNavigation(terrain,contacts);
 function prepare(point:DogWaterPoint){
  for(let i=0;i<10;i++){nav.update(point);assert(nav.lastSamples<=64);}
  assert(nav.grid);return nav.grid;
 }
 // Real two-metre cells, ordered Jefferson left/right then island left/right.
 for(const [x,z,tx,tz,bx,bz,wx,wz] of [[82,174,76,164,80,170,84,170],[112,158,108,148,112,152,108,158],
                                     [416,778,420,788,418,782,420,778],[446,760,452,770,450,764,444,764]]){
  const dog={x,z,y:terrain.height(x,z),speed:4},grid=prepare(dog);
  const cell=(x:number,z:number)=>grid.walkable[(z-grid.originZ)/2*grid.width+(x-grid.originX)/2];
  assert.equal(cell(wx,wz),0,'solid inner wall at '+wx+','+wz);
  assert.equal(cell(bx,bz),1,'rounded shoulder at '+bx+','+bz);
  const crest={x:bx,z:bz,y:terrain.height(bx,bz)};
  assert(dog.y>2&&dog.y<4&&crest.y>4&&crest.y<6);
  nav.update(crest);
  assert.equal(nav.grid,grid,'crossing y=4 on continuous grass must not stall the chase');
  const result=planDogChase({generation:1,dog,targets:[{id:'bird',kind:'bird',x:tx,z:tz}],nav:grid});
  assert.equal(result.status,'route');assert.equal(result.partial,false);
  let from={x,z,y:dog.y};
  for(const p of result.path){
   const to={...p,y:terrain.height(p.x,p.z,from.y)};
   assert(contacts.clear(from,to,.28),'planned segment clears the actual masonry and fence');
   assert(dogWaterPathClear(contacts,from,to,true),'the dog can walk each step up the hill');
   from=to;
  }
 }
 for(const [x,z] of [[94,162],[432,774]]){
  for(const y of [2,6,2]){
   const g=prepare({x,z,y});
   assert.equal(g.walkable[(z-g.originZ)/2*g.width+(x-g.originX)/2],Number(y===6),'same cell, different bridge level');
  }
 }
});

class FakeWorker implements DogChaseWorkerPort{
 messages:(DogChaseMessage|DogChaseCancel)[]=[];terminated=0;
 onmessage:DogChaseWorkerPort['onmessage']=null;onerror:DogChaseWorkerPort['onerror']=null;onmessageerror:DogChaseWorkerPort['onmessageerror']=null;
 postMessage(message:DogChaseMessage|DogChaseCancel){this.messages.push(message);}
 terminate(){this.terminated++;}
 reply(message:DogChaseMessage){this.onmessage?.({data:planDogChase(message,message.requestId)} as MessageEvent<DogChaseResult>);}
}

// Execute the shipped controller/command methods, rather than a test rewrite.
// Its DOM/asset-loading constructor is irrelevant to these navigation decisions.
const companionSource=readFileSync(new URL('./parkCompanion.ts',import.meta.url),'utf8');
const decideBegin=companionSource.indexOf(' private decide(){'),orderBegin=companionSource.indexOf(' private order(command:PetCommand){');
assert(decideBegin>=0&&orderBegin>=0);
const methods=transformSync('class ChaseController {'+
 companionSource.slice(orderBegin,companionSource.indexOf('\n private async setEnabled',orderBegin))+
 companionSource.slice(decideBegin,companionSource.indexOf('\n update(',decideBegin))+'}',{loader:'ts'}).code;
const controller=new Function('dogDirectSteering','dogIsClambering','dogChaseTargetEligible',methods+'\nreturn ChaseController.prototype;')(dogDirectSteering,dogIsClambering,dogChaseTargetEligible);

function nativeChaseFixture(){
 const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
 const terrain=new ParkTerrain(map),scene=new T.Scene(),wildlife=addIslandWildlife(scene,map,terrain,[]),env=createDogGroundContacts(terrain);
 const navigation=new DogChaseNavigation(terrain,env);
 // Native run8's existing window and observed pre-capture dog/animal positions.
 // Only the fixture starts here; the dog crosses the window seam through the
 // real movement sweeps, and the assertions never freeze native game state.
 for(let i=0;i<10;i++)navigation.update({x:3111,y:2,z:66.4});assert(navigation.grid);
 const points=[[3111.985615560373,81.50103863506375],[3120.0715661401973,80.59000005003028],
  [3110.9451197831463,77.89200982732126],[3121.113736178249,78.54844940019574],
  [3101.069481256362,73.29226714308808],[3111.2253097700755,84.98877058927731]];
 let targets:DogChaseTarget[]=points.map(([x,z],id)=>({id:'deer:'+id,kind:'deer',x,z,radius:1.16})),time=0;
 const port=new FakeWorker(),planner=createDogChasePlanner({workerFactory:()=>port,now:()=>time*1000});
 const dog:SwimmingDog&{order:(command:string)=>void;command:string}={x:3106.7628828669085,y:2,z:67.98248368380682,
  heading:-1.5424766126012217,speed:5,groundPitch:0,groundRoll:0,sit:0,lie:0,command:'follow',order(command){this.command=command;}};
 const behavior=new DogBehavior();behavior.observePlayer({x:3110.68,y:2,z:66.40517331437036,headingY:0,speed:0});
 const subject={dog,behavior,chaseNavigation:navigation,chasePlanner:planner,swimNavigation:{environment:env},
  targetProvider:()=>targets,navRevision:-1,acceptedRequest:-1,steering:null as DogWaterPoint|null,
  enabled:true,view:{},inVehicle:false,report(){},status:{textContent:''},anchor:{x:3110.68,z:66.40517331437036}};
 controller.order.call(subject,'chase');
 return {subject,terrain,wildlife,env,port,planner,behavior,navigation,dog,
  targets:()=>targets,replaceTargets:(value:DogChaseTarget[])=>{targets=value;},
  decide(dt=1/15){time+=dt;if(behavior.tick(dt))controller.decide.call(subject);},
  order(command:PetCommand){controller.order.call(subject,command);},
  dispose(){planner.dispose();wildlife.dispose();}};
}
function acquireNativeTarget(f:ReturnType<typeof nativeChaseFixture>){
 f.decide();const message=f.port.messages.at(-1) as DogChaseMessage;assert.equal(message.type,'plan');f.port.reply(message);f.decide();
 assert.equal(f.behavior.targetId,'deer:4');assert(f.behavior.waypoint);return message;
}

test('actual controller keeps an eligible chase target across the native nav-window seam while discarding every stale waypoint',()=>{
 for(const hz of [20,60]){
  const f=nativeChaseFixture();
  try{
   const first=acquireNativeTarget(f),revision=f.navigation.grid!.revision,pending=new Map<DogChaseMessage,number>();
   let messageCount=f.port.messages.length,paused=0,resumed=false,rejected=false;
   for(let frame=0;frame<hz*3;frame++){
    f.decide(1/hz);assert(f.navigation.lastSamples<=64);assert(f.behavior.chasing,'Window preparation cannot drop a still-eligible selected animal');
    const awaiting=f.navigation.preparing||f.subject.navRevision>revision&&f.planner.latest?.navRevision!==f.subject.navRevision;
    if(awaiting){
     assert.equal(f.behavior.waypoint,null,'No old-revision route may execute while its replacement is prepared');assert.equal(f.subject.steering,null);paused++;
     if(!rejected){const previous=f.planner.snapshot().staleRejected;f.port.reply(first);assert.equal(f.planner.snapshot().staleRejected,previous+1);rejected=true;}
    }
    const before={x:f.dog.x,z:f.dog.z};moveDogNavigation(f.dog,f.behavior.waypoint,1/hz,f.env,6.2);
    if(awaiting)assert.deepEqual({x:f.dog.x,z:f.dog.z},before,'Retained intent must never grant movement on a stale route');
    assert(f.dog.z<70-.28,'The actual fence remains impassable');assert.equal(f.wildlife.snapshot().deer.insideCount,6);
    for(const message of f.port.messages.slice(messageCount))if(message.type==='plan')pending.set(message,frame+(message.nav.revision>revision?Math.ceil(hz*.16):1));
    messageCount=f.port.messages.length;
    for(const [message,due]of pending)if(frame>=due){f.port.reply(message);pending.delete(message);}
    if(paused&&f.subject.navRevision>revision&&f.behavior.waypoint&&f.planner.latest?.navRevision===f.subject.navRevision){resumed=true;break;}
   }
   assert(paused>0&&resumed&&rejected,'Exercise real recenter, asynchronous replacement, and stale-result rejection');
   assert(f.planner.snapshot().completed>=2);assert.equal(f.behavior.targetId,'deer:4');
  }finally{f.dispose();}
 }
});

test('actual controller drops departed, out-of-range or newly ineligible targets and rejects an otherwise matching late route',()=>{
 for(const change of ['disappeared','airborne','out-of-range'] as const){
  const f=nativeChaseFixture();
  try{
   acquireNativeTarget(f);f.decide(.2);const late=f.port.messages.at(-1) as DogChaseMessage;
   assert.equal(late.type,'plan');assert(late.targets.some(t=>t.id==='deer:4'));
   f.replaceTargets(f.targets().flatMap(t=>t.id!=='deer:4'?[t]:change==='disappeared'?[]:
    [{...t,...(change==='airborne'?{kind:'bird' as const,eligible:false}:{x:f.dog.x+41,z:f.dog.z})}]));
   f.port.reply(late);f.decide();assert.equal(f.behavior.targetId,null);assert.equal(f.behavior.chasing,false);
   assert.equal(f.behavior.waypoint,null);assert.equal(f.subject.steering,null);
  }finally{f.dispose();}
 }
});

test('actual Come and hold commands cancel retained chase intent and late worker replies cannot restore it',()=>{
 for(const command of ['come','sit','stay','lay'] as const){
  const f=nativeChaseFixture();
  try{
   acquireNativeTarget(f);f.decide(.2);const late=f.port.messages.at(-1) as DogChaseMessage,generation=f.behavior.generation;
   f.order(command);assert(f.behavior.generation>generation);const requests=f.planner.snapshot().requests;
   f.port.reply(late);f.decide();assert.equal(f.behavior.mode,command);assert.equal(f.behavior.chasing,false);assert.equal(f.behavior.targetId,null);
   assert.equal(f.behavior.waypoint,null);assert.equal(f.planner.snapshot().requests,requests);assert(f.planner.snapshot().staleRejected>0);
   assert.equal(f.behavior.locked,command!=='come');
  }finally{f.dispose();}
 }
 const f=nativeChaseFixture();
 try{acquireNativeTarget(f);
  // A collider-set change invalidates the old route immediately. Even while
  // its new grid is still incomplete, a worker failure must clear the target.
  f.terrain.boxes.push({minX:10000,maxX:10001,minZ:10000,maxZ:10001,height:2});f.decide();
  assert(f.navigation.preparing);assert.equal(f.navigation.grid,null);assert(f.behavior.chasing);assert.equal(f.behavior.waypoint,null);
  f.port.onerror?.({message:'Worker failed',preventDefault(){}} as ErrorEvent);f.decide();assert(f.navigation.preparing);
  assert.equal(f.behavior.chasing,false);assert.equal(f.behavior.targetId,null);assert.equal(f.behavior.waypoint,null);assert.equal(f.subject.steering,null);
 }finally{f.dispose();}
});

test('client enforces 200 ms replanning and rejects replaced requests and cancelled generations',()=>{
 let time=0;const port=new FakeWorker(),planner=createDogChasePlanner({workerFactory:()=>port,now:()=>time});
 const input=request();assert(planner.request(input));const first=port.messages.at(-1) as DogChaseMessage;
 time=199;assert.equal(planner.request(input),false);time=200;assert(planner.request(input));const second=port.messages.at(-1) as DogChaseMessage;
 port.reply(first);assert.equal(planner.latest,null);assert.equal(planner.snapshot().staleRejected,1);
 port.reply(second);assert.equal(planner.status,'ready');assert.equal((planner.latest as DogChaseResult|null)?.requestId,second.requestId);
 planner.cancel(2);assert.equal(planner.latest,null);assert.equal(planner.status,'idle');assert.equal(planner.snapshot().generation,2);
 port.reply(second);assert.equal(planner.latest,null);assert.equal(planner.snapshot().staleRejected,2);
 time=400;assert.equal(planner.request(input),false);assert(planner.request({...input,generation:2}));port.reply(port.messages.at(-1) as DogChaseMessage);assert.equal((planner.latest as DogChaseResult|null)?.generation,2);
 assert.equal(planner.snapshot().requests,3);assert.equal(planner.snapshot().completed,2);planner.dispose();planner.dispose();assert.equal(port.terminated,1);
});

test('worker errors and timeout hold pursuit with no main-thread planning fallback or late-result resurrection',async()=>{
 const missing=createDogChasePlanner({workerFactory:()=>{throw Error('blocked worker');}});assert.equal(missing.status,'unavailable');assert.equal(missing.request(request()),false);assert.equal(missing.snapshot().requests,0);missing.dispose();
 const port=new FakeWorker(),planner=createDogChasePlanner({workerFactory:()=>port,timeoutMs:5});assert(planner.request(request()));const pending=port.messages.at(-1) as DogChaseMessage;
 await new Promise(ok=>setTimeout(ok,20));assert.equal(planner.status,'unavailable');assert.match(planner.error!,/timed out/);assert.equal(planner.latest,null);assert.equal(port.terminated,1);
 port.reply(pending);assert.equal(planner.latest,null);assert.equal(planner.status,'unavailable');assert.equal(planner.snapshot().staleRejected,1);planner.dispose();
});

test('actual worker entry processes a serialized navigation snapshot on a separate Node worker thread',async()=>{
 // This is a worker-thread execution test, not browser/Metal certification.
 // The shim supplies only the standard message API; it does not run the
 // planner on the test thread or replace movement/collision functions.
 const url=new URL('./dogChase.worker.ts',import.meta.url).href;
 const worker=new NodeWorker(`const {parentPort,threadId}=require('node:worker_threads');
 globalThis.self={onmessage:null,postMessage:value=>parentPort.postMessage({kind:'result',threadId,value})};
 import(${JSON.stringify(url)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({kind:'ready',threadId});});`,{eval:true});
 try{
  const reply=await new Promise<{threadId:number;value:DogChaseResult}>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Worker did not complete in 5 seconds')),5000);
   worker.on('error',error=>{clearTimeout(timer);reject(error);});
   worker.on('message',message=>{if(message.kind==='ready'){assert(message.threadId>0);worker.postMessage({...request(),type:'plan',requestId:42});}else{clearTimeout(timer);resolve(message);}});
  });
  assert(reply.threadId>0);assert.equal(reply.value.requestId,42);assert.equal(reply.value.targetId,'deer:1');assert.equal(reply.value.status,'route');assert(reply.value.path.length>0);
 }finally{await worker.terminate();}
});
