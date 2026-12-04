import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as NodeWorker} from 'node:worker_threads';
import {DOG_CHASE_LIMITS,dogChaseIntercept,planDogChase,type DogChaseGrid,type DogChaseRequest,type DogChaseMessage,type DogChaseCancel,type DogChaseResult} from './dogChasePlan.ts';
import {createDogChasePlanner,type DogChaseWorkerPort} from './dogChaseClient.ts';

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

class FakeWorker implements DogChaseWorkerPort{
 messages:(DogChaseMessage|DogChaseCancel)[]=[];terminated=0;
 onmessage:DogChaseWorkerPort['onmessage']=null;onerror:DogChaseWorkerPort['onerror']=null;onmessageerror:DogChaseWorkerPort['onmessageerror']=null;
 postMessage(message:DogChaseMessage|DogChaseCancel){this.messages.push(message);}
 terminate(){this.terminated++;}
 reply(message:DogChaseMessage){this.onmessage?.({data:planDogChase(message,message.requestId)} as MessageEvent<DogChaseResult>);}
}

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
