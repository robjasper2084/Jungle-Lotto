import test from 'node:test';
import assert from 'node:assert/strict';
import {projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {ParkTerrain} from '../src/belle/terrain.ts';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
import {alignScottMap} from '../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../src/belle/coastGuard.ts';
import {activityLandmarks} from '../src/belle/activitiesPlan.ts';
import {playgroundLandmarks} from '../src/belle/playgrounds.ts';
import {historicalExteriorTerrain} from './staged-landmark-historical-terrain.test-support.mjs';
import {prepareExteriorLegs} from './staged-landmark-exterior-stop-checks.mjs';
import {readEncodedStagedRoute,decodeStagedRoute,readStagedRoute} from './staged-landmark-route-transport.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),plain=value=>JSON.parse(JSON.stringify(value));
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
function exact(actual,expected){
 assert.deepEqual(actual,expected,'Complete original fields, array order or scalar changed');
 const forward=new WeakMap(),reverse=new WeakMap(),pending=[[expected,actual]];
 while(pending.length){
  const [before,after]=pending.pop();if(before===null||typeof before!=='object')continue;
  if(forward.has(before)){assert.equal(forward.get(before),after,'Original shared ownership changed');continue;}
  assert(!reverse.has(after),'Independent original objects became aliased');forward.set(before,after);reverse.set(after,before);
  const keys=Object.keys(before);assert.deepEqual(Object.keys(after),keys,'Original property order changed');for(const key of keys)pending.push([before[key],after[key]]);
 }
}
const serializedEncoder=Function('return ('+readEncodedStagedRoute.toString()+');')();
function withApi(api,fn){const previous=Object.getOwnPropertyDescriptor(globalThis,'__stagedLandmarkProof');globalThis.__stagedLandmarkProof=api;try{return fn();}finally{if(previous)Object.defineProperty(globalThis,'__stagedLandmarkProof',previous);else delete globalThis.__stagedLandmarkProof;}}
function encode(api,method,values){return withApi(api,()=>serializedEncoder({method,values}));}
let sourcePromise;
function source(){return sourcePromise??=(async()=>{
 const compressed=await readFile(new URL('./fixtures/staged-landmark-route-transport-c4.json.gz',import.meta.url));assert.equal(hash(compressed),'887aa0422ac718e753e571ab5e98ea465c1217ca0c2f76b7ca722f3d8c0f6d76');
 const fixture=JSON.parse(gunzipSync(compressed));assert.equal(fixture.source,'f2bbbe6945b0a3cdb8f6d68d7cf490cc1bc45576');assert.equal(fixture.sourceTree,'a5cfdf89e7f061b18b7f457f61f58e3896e9f81b');assert.equal(fixture.originalReportSha256,'0ec62f7b69cc50b82b4ca1cfd0ca3b47bb6f7410ead4b0668b856f14dc9c1c4a');assert.equal(fixture.originalPassed,false);
 const map=JSON.parse(await read('../public/belle/map.json'));alignScottMap(map);prepareCoastGuardMap(map);for(const point of[...activityLandmarks(),...playgroundLandmarks])if(!map.landmarks.some(landmark=>landmark.id===point.id))map.landmarks.push(point);
 const world=await historicalExteriorTerrain(map);assert.equal(world.solids.length,6085);assert.equal(world.boulderCount,90);
 const producers={routeGround:values=>readStagedRouteGround(world.terrain,values),routeSweeps:values=>readStagedRouteSweeps(world.terrain,values)},workloads=[];
 const segments=fixture.preW.sweeps.map(row=>({from:row.from,to:row.to,maxLateral:row.maxLateral,maxForward:row.maxForward})),native=producers.routeSweeps(segments);assert.deepEqual(plain(native),fixture.preW.sweeps,'Current original sampler changed retained native body/stop receipts');
 workloads.push({name:'native-pre-W-body-and-both-stopping-lanes',method:'routeSweeps',values:segments,expected:native});
 const captured=[],points=fixture.selectedGrid.waypoints;
 await prepareExteriorLegs(points.slice(1).map((to,i)=>({from:points[i],to})),{queryGround:values=>{const expected=producers.routeGround(values);captured.push({method:'routeGround',values,expected});return expected;},querySweeps:values=>{const expected=producers.routeSweeps(values);captured.push({method:'routeSweeps',values,expected});return expected;}});
 for(const method of ['routeGround','routeSweeps']){const largest=captured.filter(row=>row.method===method).sort((a,b)=>b.expected.length-a.expected.length)[0];assert(largest);workloads.push({name:'original-selected-grid-'+method,...largest});}
 const {bounds,camera}=fixture.initialGrid,center={x:bounds.center[0],z:bounds.center[2]},radius=Math.hypot(...bounds.max.map((value,i)=>value-bounds.min[i]))/2,halfV=camera.fov*Math.PI/360,halfH=Math.atan(Math.tan(halfV)*camera.aspect),range=radius/Math.sin(Math.min(halfV,halfH))*1.22+60,width=Math.ceil(range)+1;
 assert.equal(fixture.initialGrid.spacing,2);assert.equal(fixture.initialGrid.chunkSize,10000);
 const initial=Array.from({length:10000},(_,i)=>({x:center.x-range+i%width*2,z:center.z-range+Math.floor(i/width)*2}));workloads.push({name:'original-first10000-ground-grid',method:'routeGround',values:initial,expected:producers.routeGround(initial)});
 return{fixture,map,world,producers,workloads};
})();}

test('production codec is the exact independently measured native diagnostic source',async()=>{
 assert.equal(hash(await readFile(new URL('./staged-landmark-route-transport.mjs',import.meta.url))),'d58f94fc66e9ac9e7340a56c313b0bcc7381fac9984de28f3a356ac35daabed2');
});

test('caller changes only the two query transports and the separately reviewed view-planner import',async()=>{
 let projected=projectExteriorAimSource(await read('./staged-landmark-exterior-proof.mjs'));
 const changes=[
  ["import {readStagedRoute} from './staged-landmark-route-transport.mjs';\n",''],
  [" const queryGround=points=>readStagedRoute(page,'routeGround',points);\n"," const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\n"],
  [" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\n"," const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\n"],
  ["import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\n","import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\n"],
 ];
 for(const [addition,original]of changes){assert.equal(projected.split(addition).length,2,'Missing or repeated declared caller change');projected=projected.replace(addition,original);}
 assert.equal(hash(projected),'05a6704b271cdada4b94195a3614fda0a407c1aa99a4e36ff8e13e0e950701da','Every other original C4 proof-driver byte, including controls/deadlines/assertions, is retained');
});

test('serialized browser callback invokes each actual original producer once with full arguments and complete source/native output',async()=>{
 const {producers,workloads}=await source();assert.equal(workloads.length,4);assert.equal(workloads.at(-1).values.length,10000);
 for(const workload of workloads){
  let calls=0,last;const api=Object.freeze({[workload.method]:values=>{calls++;last=values;return producers[workload.method](values);}}),wire=encode(api,workload.method,workload.values);
  assert.equal(typeof wire,'string');exact(decodeStagedRoute(wire),workload.expected);assert.equal(calls,1);assert.equal(last,workload.values);
 }
});

test('driver helper performs one unchanged evaluate and preserves original producer errors',async()=>{
 for(const method of ['routeGround','routeSweeps']){
  const values=[{x:-0,z:2}],expected=[{first:undefined,second:-0,nested:{'':NaN},infinities:[Infinity,-Infinity]}];let evaluations=0,calls=0,last;
  const page={evaluate:async(callback,request)=>{evaluations++;assert.equal(callback,readEncodedStagedRoute);assert.equal(request.method,method);assert.equal(request.values,values);return encode({[method]:input=>{calls++;last=input;return expected;}},request.method,request.values);}};
  exact(await readStagedRoute(page,method,values),expected);assert.equal(evaluations,1);assert.equal(calls,1);assert.equal(last,values);
  const originalError=Error('Original sampler failed'),badPage={evaluate:(callback,request)=>encode({[method]:()=>{throw originalError;}},request.method,request.values)};
  await assert.rejects(readStagedRoute(badPage,method,values),error=>error===originalError);
 }
});

test('exceptional scalars retain signed zero, NaN, infinities and every own undefined field including empty keys',()=>{
 const cases=[undefined,null,[],[{a:-0,b:NaN,c:Infinity,d:-Infinity,e:undefined,nested:{'':undefined}}],{'':undefined,value:5},{nested:{'':undefined},value:8},[undefined,NaN,-0]];
 for(const expected of cases)exact(decodeStagedRoute(encode({routeGround:()=>expected},'routeGround',[])),expected);
});

test('marker collisions, aliases, cycles and non-plain values use the original protocol value without repeating the producer',()=>{
 const marker={__belleRouteScalar_v1__:'-0'},shared={value:1},cycle={};cycle.self=cycle;
 for(const expected of[[marker],[shared,shared],[cycle],new Date(123),Object.assign(Object.create(null),{x:1})]){let calls=0;const wire=encode({routeGround:()=>{calls++;return expected;}},'routeGround',[]);assert.equal(wire,expected);assert.equal(decodeStagedRoute(wire),expected);assert.equal(calls,1);}
});

test('all original argument limits and malformed-input errors remain the actual sampler errors',async()=>{
 const {producers}=await source(),inputs=[['routeGround',Array.from({length:20001},()=>({x:1,z:1}))],['routeGround',[{x:NaN,z:1}]],['routeGround',[null]],['routeSweeps',Array.from({length:2001},()=>({from:{x:1,z:1},to:{x:2,z:2},maxLateral:.41}))],['routeSweeps',[{from:{x:1,z:1},to:{x:1,z:1},maxLateral:.41}]]];
 const failure=fn=>{let caught;try{fn();}catch(error){caught=error;}assert(caught);return caught;};
 for(const [method,values]of inputs){let calls=0,last;const before=failure(()=>producers[method](values)),after=failure(()=>encode({[method]:input=>{calls++;last=input;return producers[method](input);}},method,values));assert.equal(after.constructor,before.constructor);assert.equal(after.message,before.message);assert.equal(calls,1);assert.equal(last,values);}
 let calls=0;assert.throws(()=>encode({routeGround:()=>{calls++;}},'unknown',[]),/Unknown original route query/);assert.equal(calls,0);
});

test('a real original terrain mutation is observed immediately on the next query without a cross-request cache',async()=>{
 const {fixture,map}=await source(),terrain=new ParkTerrain(structuredClone(map)),point={...fixture.selectedGrid.waypoints[0]},values=[point];let calls=0;
 const api={routeGround:input=>{calls++;return readStagedRouteGround(terrain,input);}};
 const before=decodeStagedRoute(encode(api,'routeGround',values));assert(before[0].walkable);
 const height=terrain.height(point.x,point.z);terrain.flightSolids.add({x:point.x,z:point.z,bottom:height,top:height+4,radius:.15,kind:'lamp'});
 const after=decodeStagedRoute(encode(api,'routeGround',values));assert.equal(after[0].walkable,false);exact(after,readStagedRouteGround(terrain,values));assert.equal(calls,2);
});

test('malformed, truncated and inconsistent scalar envelopes fail closed',()=>{
 for(const value of['wrong','BELLE_ROUTE_V1:x:[]','BELLE_ROUTE_V1:1:[]','BELLE_ROUTE_V1:1:{"__belleRouteScalar_v1__":"bad"}','BELLE_ROUTE_V1:1:{"__belleRouteScalar_v1__":"-0","other":1}','BELLE_ROUTE_V1:1:['])assert.throws(()=>decodeStagedRoute(value));
});

test('independent negative controls detect sign loss, omitted fields, changed order and aliasing',()=>{
 const expected=[{x:-0,missing:undefined}],naive=JSON.parse(JSON.stringify(expected));assert.throws(()=>exact(naive,expected));assert.throws(()=>exact([{x:0}],[{x:-0}]));assert.throws(()=>exact([{}],[{missing:undefined}]));assert.throws(()=>exact([{b:2,a:1}],[{a:1,b:2}]));
 const shared={x:1};assert.throws(()=>exact([shared,shared],[{x:1},{x:1}]));assert.throws(()=>exact([{x:1},{x:1}],[shared,shared]));
});
