import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ROCK_OBSERVATION_LIMIT,createRockTraversalReceipt,checkpointRockTraversal,observeRockTraversal,finishRockTraversal} from './wildlife-rock-observations.mjs';

// Synthetic states exercise retention and the shipped stage. They are never
// exported as native evidence or substituted into either real browser run.
function state(){
 return {version:1,reducedMotion:false,quality:'high',cap:60,player:{x:5,y:2,z:5,heading:0,speed:0},
  dog:{enabled:true,loaded:true,mode:'land',position:{x:0,y:2,z:0},heading:0,wetness:0,gait:'idle',behavior:'come',locked:false,lock:null,
   blocked:false,routeState:'idle',entryAllowed:false,chasing:false,targetId:null,behaviorTicks:10,chaseRequests:0,workerStatus:'idle',
   worker:{started:true,requests:0,replies:0,completed:0,staleRejected:0,cancellations:1,status:'idle',generation:1,requestId:1,navRevision:null,error:null},
   navigationCells:625,navigationSamplesLastTick:0,recallCoordinate:{x:5,y:2,z:5},rockSupport:null,rockNormal:null,rockTraction:1,clambering:false,clamberPhase:0,
   pawIK:{enabled:true,chains:4,queries:24,queryLimit:68,solves:4,feet:['front_L','front_R','hind_L','hind_R'].map(name=>({name,planted:true,support:'ground',normal:{x:0,y:1,z:0},traction:1,sole:{x:0,y:2.012,z:0},contactY:2,error:0,reachError:0}))}},
  deer:{total:6,insideCount:6,escapes:0,animals:Array(6).fill({irrelevant:true})},gateClosed:true,render:{calls:300,triangles:2000000,width:2560,height:1440},
  fish:{irrelevantLargePayload:Array(200).fill(1)}};
}

test('recorder detaches existing observations without changing acceptance state or retaining unrelated world payloads',()=>{
 const receipt=createRockTraversalReceipt(10),s=state();assert.strictEqual(observeRockTraversal(receipt,'climb',s,20),s);
 assert.equal(receipt.observed,1);assert.equal(receipt.retained,1);assert.equal(receipt.dropped,0);
 const saved=receipt.samples[0];assert.strictEqual(receipt.latest,saved);assert.equal(saved.phase,'climb');assert.equal(saved.observedAtMs,20);
 assert.equal(saved.state.fish,undefined);assert.equal(saved.state.deer.animals,undefined);
 s.player.x=900;s.dog.position.y=-100;s.dog.worker.requests=9;s.dog.pawIK.feet[0].normal.y=0;s.dog.pawIK.feet[0].sole.y=-2;
 assert.equal(saved.state.player.x,5);assert.equal(saved.state.dog.position.y,2);assert.equal(saved.state.dog.worker.requests,0);
 assert.equal(saved.state.dog.pawIK.feet[0].normal.y,1);assert.equal(saved.state.dog.pawIK.feet[0].sole.y,2.012);
 assert.equal(receipt.status,'pending');assert.equal(receipt.finishedAtMs,null);
});

test('recorder bounds history and malformed paw arrays while retaining the latest dropped observation explicitly',()=>{
 const receipt=createRockTraversalReceipt(0),s=state();s.dog.pawIK.feet.push({...s.dog.pawIK.feet[0],name:'unexpected'});
 for(let i=0;i<ROCK_OBSERVATION_LIMIT+7;i++){s.dog.behaviorTicks=i;observeRockTraversal(receipt,i%2?'exit':'climb',s,i);}
 assert.equal(receipt.limit,512);assert.equal(receipt.samples.length,512);assert.equal(receipt.retained,512);assert.equal(receipt.observed,519);assert.equal(receipt.dropped,7);
 assert.equal(receipt.samples[0].state.dog.behaviorTicks,0);assert.equal(receipt.samples.at(-1).state.dog.behaviorTicks,511);
 assert.equal(receipt.latest.index,519);assert.equal(receipt.latest.state.dog.behaviorTicks,518);
 assert.equal(receipt.latest.state.dog.pawIK.observedFeet,5);assert.equal(receipt.latest.state.dog.pawIK.truncatedFeet,1);assert.equal(receipt.latest.state.dog.pawIK.feet.length,4);
});

test('recorder preserves detached checkpoints and the original failure without acquiring another observation',()=>{
 const receipt=createRockTraversalReceipt(3),s=state(),error=Error('Original image acquisition failed');
 assert.strictEqual(checkpointRockTraversal(receipt,'held',s),s);s.dog.position.y=9;assert.equal(receipt.checkpoints.held.dog.position.y,2);
 assert.throws(()=>checkpointRockTraversal(receipt,'unbounded-key',s),/Unknown rock-observation checkpoint/);
 assert.throws(()=>observeRockTraversal(receipt,'retry',s),/Unknown rock-observation phase/);
 finishRockTraversal(receipt,error,5);assert.equal(receipt.status,'failed');assert.equal(receipt.error,error.stack);assert.equal(receipt.finishedAtMs,5);
 assert.equal(receipt.observed,0);assert.equal(receipt.latest,null);assert.equal(receipt.checkpoints.exited,null);
 const successful=createRockTraversalReceipt(0);finishRockTraversal(successful,null,1);assert.equal(successful.status,'passed');assert.equal(successful.error,null);
});

const source=await readFile(new URL('./wildlife-evidence.mjs',import.meta.url),'utf8');
const stageSource=source.slice(source.indexOf(" await stage('dog-high-detail-rock-traversal'"),source.indexOf(" await stage('hero-swim-dive-and-validated-exit'"));
assert(stageSource.startsWith(" await stage('dog-high-detail-rock-traversal'"),'Actual rock stage missing');
function stageFixture({failure=null,budgetFailure=null}={}){
 const report={rockTraversalObservations:[]},events=[],route={contactProfile:'review',requiredQuality:null,rockId:'boulder:31',recall:{x:5,z:5}},held=state();
 held.dog.locked=true;held.dog.behavior='stay';held.dog.lock={x:0,y:2,z:0,heading:0};
 const far=structuredClone(held),approach=state(),climbing=state(),exited=state();
 climbing.dog.position={x:1,y:2.4,z:1};climbing.dog.rockSupport=route.rockId;climbing.dog.rockTraction=1.45;climbing.dog.clambering=true;
 climbing.dog.pawIK.feet[0].support=route.rockId;exited.dog.position={x:4.5,y:2,z:5};
 if(budgetFailure)Object.assign(climbing.dog.pawIK,budgetFailure);
 const nativeError=Error(failure==='timeout'?'Original 60-second climb timeout':'Original PNG dimensions failed');
 const climbMutations=[s=>{s.dog.locked=true;},s=>{s.dog.rockSupport='other-rock';},s=>{s.dog.rockTraction=1;},s=>{s.dog.position.y=2.15;},s=>{s.dog.pawIK.feet.forEach(f=>f.support='ground');}];
 const exitMutations=[s=>{s.dog.mode='swim';},s=>{s.dog.clambering=true;},s=>{s.dog.rockSupport=route.rockId;},s=>{s.dog.position.x=2;},s=>{s.dog.pawIK.feet.pop();},s=>{s.dog.pawIK.feet[0].support=route.rockId;},s=>{s.dog.pawIK.feet[0].planted=false;},s=>{s.dog.pawIK.feet[0].error=.003;}];
 const observed={climb:[],exit:[]};let result;
 const dependencies={report,assert,createRockTraversalReceipt,checkpointRockTraversal,observeRockTraversal,finishRockTraversal,
  page:{locator:selector=>{assert.equal(selector,'#wildlife-rock-visit');return{getAttribute:async name=>{assert.equal(name,'data-rock-inspection');events.push('read-route');return JSON.stringify(route);}};}},
  visit:async id=>events.push('visit:'+id),dogCommand:async command=>events.push('command:'+command),
  snapshot:async()=>{events.push('snapshot');return far;},anchored:(s,lock)=>{events.push('anchor');assert.deepEqual(s.dog.lock,lock);},
  distance:(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),
  waitState:async(label,predicate,timeout)=>{
   events.push(['wait',label,timeout]);
   if(label==='Dog holds the near-side rock approach'){assert(predicate(held));return held;}
   const phase=label.startsWith('Normal Come')?'climb':'exit';assert.equal(timeout,60000);
   const accepted=phase==='climb'?climbing:exited,mutations=phase==='climb'?climbMutations:exitMutations;
   for(const mutate of mutations){const invalid=structuredClone(accepted);mutate(invalid);observed[phase].push(invalid);assert.equal(predicate(invalid),false,'Original '+phase+' guard must reject the changed state');}
   if(phase==='climb'&&failure==='timeout')throw nativeError;
   observed[phase].push(accepted);assert.equal(predicate(accepted),true);return accepted;
  },
  capture:async(name,predicate)=>{events.push('capture:'+name);if(predicate)assert(predicate(climbing));if(name.startsWith('20')&&failure==='capture')throw nativeError;return {name:name+'.png',passed:true,write:{sha256:'native-fixture-only'}};},
  stage:async(name,run)=>{assert.equal(name,'dog-high-detail-rock-traversal');result=await run();},
 };
 const run=new Function(...Object.keys(dependencies),'return(async()=>{'+stageSource+'})();');
 return {report,events,observed,held,far,climbing,exited,nativeError,run:()=>run(...Object.values(dependencies)),result:()=>result};
}

test('actual rock stage retains acquired climb evidence when the original PNG fails, without retries or extra reads',async()=>{
 const f=stageFixture({failure:'capture'});await assert.rejects(f.run(),error=>error===f.nativeError);
 assert.equal(f.report.rockTraversalObservations.length,1);const receipt=f.report.rockTraversalObservations[0];
 assert.equal(receipt.status,'failed');assert.equal(receipt.error,f.nativeError.stack);assert.deepEqual(receipt.checkpoints.held,f.held);assert.deepEqual(receipt.checkpoints.farSide,f.far);
 assert.deepEqual(receipt.checkpoints.climbing,f.climbing);assert.equal(receipt.checkpoints.exited,null);assert.equal(receipt.checkpoints.contact,null);
 assert.equal(receipt.observed,f.observed.climb.length);assert.equal(receipt.latest.phase,'climb');assert.equal(receipt.latest.state.dog.position.y,2.4);
 assert.deepEqual(f.events.filter(x=>typeof x==='string'),['visit:wildlife-rock-visit','read-route','command:stay','visit:wildlife-rock-recall-visit','snapshot','anchor','command:come','capture:20-dog-high-detail-rock-contact']);
 assert.equal(f.events.filter(x=>Array.isArray(x)&&x[0]==='wait').length,2);
});

test('actual rock stage retains rejected climb samples and its original timeout without fabricating a contact',async()=>{
 const f=stageFixture({failure:'timeout'});await assert.rejects(f.run(),error=>error===f.nativeError);
 const receipt=f.report.rockTraversalObservations[0];assert.equal(receipt.status,'failed');assert.equal(receipt.error,f.nativeError.stack);
 assert.equal(receipt.observed,f.observed.climb.length);assert.equal(receipt.checkpoints.climbing,null);assert.equal(receipt.checkpoints.contact,null);assert.equal(receipt.checkpoints.exited,null);
 assert.equal(receipt.latest.state.dog.pawIK.feet.every(foot=>foot.support==='ground'),true);
 assert.equal(f.events.some(x=>typeof x==='string'&&x.startsWith('capture:')),false);
});

test('actual rock stage preserves every original climb/exit guard and both 60-second waits on success',async()=>{
 const f=stageFixture();await f.run();const receipt=f.report.rockTraversalObservations[0];
 assert.equal(receipt.status,'passed');assert.equal(receipt.error,null);assert.deepEqual(receipt.checkpoints.exited,f.exited);
 assert.equal(receipt.observed,f.observed.climb.length+f.observed.exit.length);assert.equal(receipt.dropped,0);
 assert.deepEqual(f.events.filter(x=>typeof x==='string'&&x.startsWith('command:')),['command:stay','command:come']);
 assert.deepEqual(f.events.filter(x=>typeof x==='string'&&x.startsWith('capture:')),['capture:20-dog-high-detail-rock-contact','capture:21-dog-ground-after-rock']);
 assert.deepEqual(f.events.filter(x=>Array.isArray(x)&&x[2]!==undefined).map(x=>x[2]),[60000,60000]);
 assert.deepEqual(f.result().climbing,f.climbing);assert.deepEqual(f.result().exited,f.exited);
});

test('actual rock stage still rejects changed contact budgets and chain counts before any image',async()=>{
 for(const budgetFailure of [{queryLimit:67},{queries:69},{chains:3}]){
  const f=stageFixture({budgetFailure});await assert.rejects(f.run(),/published contact budget|bounded four-chain correction budget/);
  const receipt=f.report.rockTraversalObservations[0];assert.equal(receipt.status,'failed');assert.equal(receipt.checkpoints.exited,null);
  assert.equal(f.events.some(x=>typeof x==='string'&&x.startsWith('capture:')),false);
 }
});
