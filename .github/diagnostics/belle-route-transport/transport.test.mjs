import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {game,repository,verifyOriginalSource,createWorkloads,assertExactResult} from './workloads.mjs';
import {readEncodedStagedRoute,decodeStagedRoute} from './codec.mjs';
import {retainProducerEvidence,finishDiagnostic} from './benchmark.mjs';

function use(api,method,values){const descriptor=Object.getOwnPropertyDescriptor(globalThis,'__stagedLandmarkProof');globalThis.__stagedLandmarkProof=api;try{return readEncodedStagedRoute({method,values});}finally{if(descriptor)Object.defineProperty(globalThis,'__stagedLandmarkProof',descriptor);else delete globalThis.__stagedLandmarkProof;}}
let sourceWorld;const original=()=>sourceWorld??=createWorkloads();

test('all application, assets, original native workflows/drivers, samplers and locks retain exact C4 source',async()=>{
 const identity=verifyOriginalSource();assert.equal(identity.baseSource,'f2bbbe6945b0a3cdb8f6d68d7cf490cc1bc45576');
 const driver=await readFile(resolve(game,'scripts/staged-landmark-exterior-proof.mjs'),'utf8');assert(!driver.includes('route-transport'),'Prototype must remain unwired until actual protocol measurement');
 const workflow=await readFile(resolve(repository,'.github/workflows/belle-route-transport-diagnostic.yml'),'utf8');
 for(const required of ['runs-on: macos-15','node-version: 24','npx playwright install chrome','contents: read','diagnostic'])assert(workflow.includes(required));
 assert(!workflow.includes('workflow_run:'));assert(!workflow.includes('sustained-ride-profile.mjs'));assert(!workflow.includes('staged-landmark-walk-proof.mjs'));
});

test('same source-generated frozen requests preserve all original output values/order/ownership and one producer call',async()=>{
 const {workloads}=await original();assert.equal(workloads.length,4);assert.equal(workloads.at(-1).values.length,10000);
 for(const w of workloads){let calls=0,last;const api=Object.freeze({[w.method]:values=>{calls++;last=values;return w.result;}}),encoded=use(api,w.method,w.values);assert.equal(typeof encoded,'string');assertExactResult(decodeStagedRoute(encoded),w.result);assert.equal(calls,1);assert.equal(last,w.values);}
});

test('the actual browser bootstrap recreates original ordered solids/boulders and invokes the pinned producer unchanged',async()=>{
 const {browserState,terrain,workloads,readStagedRouteGround,readStagedRouteSweeps}=await original();
 const {ParkTerrain}=await import(pathToFileURL(resolve(game,'src/belle/terrain.ts'))),source=await readFile(new URL('./browser-producer.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('export function installOriginalRouteProducer')).trimEnd();
 const install=Function('ParkTerrain','readStagedRouteGround','readStagedRouteSweeps','return ('+body.replace('export function','function')+');')(ParkTerrain,readStagedRouteGround,readStagedRouteSweeps);
 const names=['__stagedLandmarkProof','__routeProducerCalls','__routeProducerRecords','__lastRouteInput'],prior=names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]);
 try{
  const receipt=install(structuredClone(browserState));assert.equal(receipt.solids,6085);assert.equal(receipt.boulders,90);
  for(const workload of workloads)assertExactResult(globalThis.__stagedLandmarkProof[workload.method](workload.values),workload.result);
  const probes=browserState.solids.map(({x,z})=>({x,z}));assertExactResult(globalThis.__stagedLandmarkProof.routeGround(probes),readStagedRouteGround(terrain,probes));
  assert.equal(globalThis.__routeProducerCalls,workloads.length+1);assert.equal(globalThis.__routeProducerRecords.length,workloads.length+1);assert(globalThis.__routeProducerRecords.every(record=>record.error===null&&record.elapsedMs>=0));
 }finally{for(const [name,descriptor]of prior){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});

test('exceptional scalars preserve signed zero, NaN, infinities and own undefined fields including empty keys',()=>{
 const values=[undefined,null,[],[{a:-0,b:NaN,c:Infinity,d:-Infinity,e:undefined,nested:{'':undefined}}],{'':undefined,value:5},{nested:{'':undefined},value:8},[undefined,NaN,-0]];
 for(const expected of values){const encoded=use({routeGround:()=>expected},'routeGround',[]);assertExactResult(decodeStagedRoute(encoded),expected);}
});

test('marker collisions, shared objects, cycles and non-plain objects keep original value transport without another producer call',()=>{
 const marker={__belleRouteScalar_v1__:'-0'},shared={value:1},cycle={};cycle.self=cycle;
 for(const expected of [[marker],[shared,shared],[cycle],new Date(123),Object.assign(Object.create(null),{x:1})]){let calls=0;const encoded=use({routeGround:()=>{calls++;return expected;}},'routeGround',[]);assert.equal(encoded,expected);assert.equal(decodeStagedRoute(encoded),expected);assert.equal(calls,1);}
});

test('original bounds, malformed-input errors and producer error identity remain unchanged',async()=>{
 const {terrain,readStagedRouteGround,readStagedRouteSweeps}=await original(),apis={routeGround:p=>readStagedRouteGround(terrain,p),routeSweeps:p=>readStagedRouteSweeps(terrain,p)};
 const inputs=[['routeGround',Array.from({length:20001},()=>({x:1,z:1}))],['routeGround',[{x:NaN,z:1}]],['routeGround',[null]],['routeSweeps',Array.from({length:2001},()=>({from:{x:1,z:1},to:{x:2,z:2},maxLateral:.41}))],['routeSweeps',[{from:{x:1,z:1},to:{x:1,z:1},maxLateral:.41}]]];
 const failure=fn=>{let caught;try{fn();}catch(error){caught=error;}assert(caught);return caught;};
 for(const [method,values]of inputs){const before=failure(()=>apis[method](values)),after=failure(()=>use(apis,method,values));assert.equal(after.constructor,before.constructor);assert.equal(after.message,before.message);}
 const exact=Error('Unchanged source error');assert.throws(()=>use({routeGround:()=>{throw exact;}},'routeGround',[]),error=>error===exact);
});

test('each request observes a changed source response immediately',()=>{
 let generation=0,calls=0;const api={routeGround:()=>{calls++;return[{generation,x:-0}];}};
 const before=decodeStagedRoute(use(api,'routeGround',[]));generation++;const after=decodeStagedRoute(use(api,'routeGround',[]));assert.equal(before[0].generation,0);assert.equal(after[0].generation,1);assert.equal(calls,2);
});

test('malformed/truncated/unknown scalar envelopes are rejected',()=>{
 for(const value of ['wrong','BELLE_ROUTE_V1:x:[]','BELLE_ROUTE_V1:1:[]','BELLE_ROUTE_V1:1:{"__belleRouteScalar_v1__":"bad"}','BELLE_ROUTE_V1:1:{"__belleRouteScalar_v1__":"-0","other":1}','BELLE_ROUTE_V1:1:['])assert.throws(()=>decodeStagedRoute(value));
});

test('independent negative controls detect dropped sign, undefined field loss, and changed ownership',()=>{
 const expected=[{x:-0,missing:undefined}],naive=JSON.parse(JSON.stringify(expected));assert.throws(()=>assertExactResult(naive,expected));
 assert.throws(()=>assertExactResult([{x:0}],[{x:-0}]));
 const shared={x:1};assert.throws(()=>assertExactResult([shared,shared],[{x:1},{x:1}]));assert.throws(()=>assertExactResult([{x:1},{x:1}],[shared,shared]));
 const withField=[{missing:undefined}],withoutField=[{}];assert.throws(()=>assertExactResult(withoutField,withField));
 assert.throws(()=>assertExactResult([{b:2,a:1}],[{a:1,b:2}]));
});

test('a failed transfer retains all completed and failing producer records without calling the producer again',async()=>{
 const records=[{ordinal:1,elapsedMs:2,error:null},{ordinal:2,elapsedMs:3,error:null},{ordinal:3,elapsedMs:4,error:'Original producer error'}],evidence={calls:3,records,lastInput:[{x:-0,z:2}]},snapshots=[];
 const row={producerInstrumentationReset:true,originalBrowserPreflight:{},trials:[{error:null},{error:'Transfer failed'}],errors:['Transfer failed']};let reads=0;
 const retained=await retainProducerEvidence({evaluate:async()=>{reads++;return evidence;}},row,{save:async bytes=>({bytes:bytes.length}),persist:async()=>snapshots.push(structuredClone(row)),deadlineMs:20});
 assert.equal(reads,1);assert.equal(retained,evidence);assert.equal(row.originalProducerRecords,records);assert.equal(row.originalProducerCalls,3);assert.equal(row.trials[0].producer,records[1]);assert.equal(row.trials[1].producer,records[2]);assert(row.producerEvidence.complete);assert(row.producerEvidence.boundToCurrentWorkload);assert.equal(snapshots.at(-1).trials[1].producer.error,'Original producer error');
});

test('an unresponsive evidence read is explicitly incomplete and persisted within the diagnostic bound',async()=>{
 const row={producerInstrumentationReset:true,trials:[],errors:[]},snapshots=[];let reads=0;
 const retained=await retainProducerEvidence({evaluate:()=>{reads++;return new Promise(()=>{});}},row,{save:async()=>assert.fail('No invented evidence'),persist:async()=>snapshots.push(structuredClone(row)),deadlineMs:20});
 assert.equal(reads,1);assert.equal(retained,null);assert.equal(row.producerEvidence.complete,false);assert.match(row.producerEvidence.error,/20 ms deadline/);assert.equal(snapshots.at(-1).producerEvidence.complete,false);assert.equal(snapshots.at(-1).errors.length,1);
});

test('original failure is persisted before cleanup and both stalled/failed closes are bounded and retained',async()=>{
 const report={passed:false,errors:['Original transfer failed']},snapshots=[],order=[];
 const persist=async()=>{order.push('persist');snapshots.push(structuredClone(report));};
 await finishDiagnostic(report,persist,{browser:{close:()=>{order.push('browser');assert.equal(snapshots.at(-1).errors[0],'Original transfer failed');return new Promise(()=>{});}},server:{close:()=>{order.push('server');throw Error('Server cleanup failed');}}},20);
 assert.equal(order[0],'persist');assert(order.indexOf('browser')<order.indexOf('server'));assert.equal(report.passed,false);assert.equal(report.cleanup.operations.length,2);assert(report.cleanup.operations.every(operation=>!operation.complete));assert.equal(report.errors.length,3);assert(report.finishedAt);assert(snapshots.at(-1).finishedAt);assert.match(report.cleanup.operations[0].error,/20 ms deadline/);assert.match(report.cleanup.operations[1].error,/Server cleanup failed/);
});
