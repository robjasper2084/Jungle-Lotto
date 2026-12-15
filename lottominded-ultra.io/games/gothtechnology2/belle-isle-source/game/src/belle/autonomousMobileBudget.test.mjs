/** 160 seconds of deterministic island traffic at 30 Hz.
 * This is a CPU, allocation and event-loop regression, NOT actual mobile
 * thermal/battery measurement or a real WebGL FPS benchmark.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {performance,monitorEventLoopDelay} from 'node:perf_hooks';
import {setImmediate as nextTick,setTimeout as wait} from 'node:timers/promises';
import {Scene} from 'three';
import {routes,patrolCircuit} from './carRoutes.mjs';
import {traffic} from './roadFlow.mjs';
import {makeParkingBayScene} from './parkingBayScene.mjs';
import {insideIsland} from './autonomousRoadFleet.mjs';
import map from '../../public/belle/map.json' with {type:'json'};
import street from '../../public/belle/street-details.json' with {type:'json'};

const MB=1024*1024;
const terrain={map,height:()=>2,land:()=>true,obstructed:()=>false};
const allocatedGeometryBytes=mesh=>{
 const g=mesh.geometry;
 return Object.values(g.attributes).reduce((n,a)=>n+(a.array?.byteLength??0),0)+(g.index?.array?.byteLength??0);
};
test('160s island traffic: four cars, safe parking phases, bounded static parking assets',async()=>{
 const warm=performance.now();
 const generated=routes(map,[],street,[],()=>2);
 const sim=traffic(generated,terrain,map,patrolCircuit(map,street,()=>2));
 const scene=new Scene(),parking=makeParkingBayScene(scene,terrain);
 for(const car of sim.vehicles)if(car.parkBay)parking.ensure(car.parkBay);
 assert.deepEqual(sim.vehicles.map(v=>v.kind),['cadillac','chrysler-black','dpd-utility','dpd-charger']);
 assert.equal(sim.diagnostics().cadillacs,1);
 assert.equal(sim.diagnostics().chryslers,1);
 assert.equal(sim.diagnostics().patrols,2);
 assert.ok(sim.fleet.bays.length>=2);
 const geometryBytes=parking.group.children.reduce((sum,mesh)=>sum+allocatedGeometryBytes(mesh),0);
 const parkingDraws=parking.group.children.length;
 assert.ok(parkingDraws<=2,'parking asphalt and painted markings must share two static draws');
 assert.ok(geometryBytes<=1.5*MB,'parking geometry must remain under the explicit 1.5 MiB CPU buffer cap');
 global.gc?.();
 const initialHeap=process.memoryUsage().heapUsed;
 const initialCpu=process.cpuUsage();
 const lag=monitorEventLoopDelay({resolution:10});lag.enable();
 const seen=new Map(),counts=new Set(),routed=new Set();
 let maxStepMs=0,last=performance.now(),minSeparation=Infinity,collisionProximity=0;
 const stopped=new Map(),longestStopSeconds=new Map();
 const initialTravel=new Map(sim.vehicles.map(v=>[v,v.spin]));

 for(let step=0;step<4800;step++){
  const before=performance.now();
  sim.step(1/30,step/30,[],[{x:-5000,z:-5000}]);
  const elapsed=performance.now()-before;
  if(elapsed>maxStepMs)maxStepMs=elapsed;
  counts.add(sim.vehicles.length);
  for(const v of sim.vehicles){
   assert.ok(Number.isFinite(v.pose.x)&&Number.isFinite(v.pose.z)&&Number.isFinite(v.pose.y),
    'car position must remain finite for every simulation frame');
   const transitions=seen.get(v.kind)??new Set();transitions.add(v.mode);seen.set(v.kind,transitions);
   routed.add(v.pose.road);
   if(v.mode!=='parked'&&v.mode!=='predepart'&&v.speed<.15){
    const elapsed=(stopped.get(v)??0)+1/30;
    stopped.set(v,elapsed);
    longestStopSeconds.set(v,Math.max(longestStopSeconds.get(v)??0,elapsed));
   }else stopped.set(v,0);

   // Full polygon containment checks are intentionally sampled and independent
   // from the route's path-classification cache.
   if(step%30===0)assert.ok(insideIsland(v.pose.x,v.pose.z,map.island),
    v.kind+' must remain inside Belle Isle');
   if(v.parkBay&&step%300===0)parking.ensure(v.parkBay);
  }
  if(step%30===0)for(let i=0;i<sim.vehicles.length;i++)for(let j=i+1;j<sim.vehicles.length;j++){
   const a=sim.vehicles[i].pose,b=sim.vehicles[j].pose;
   const gap=Math.hypot(a.x-b.x,a.z-b.z);
   minSeparation=Math.min(minSeparation,gap);
   if(gap<1.5&&Math.abs(a.y-b.y)<1)collisionProximity++;
  }
  // Give the event loop genuine turns for its 10 ms lag sampler. The 4,800
  // physics steps still advance exactly 160 simulation seconds.
  if(step%100===99)await nextTick();
 }
 await wait(25);
 lag.disable();
 global.gc?.();
 const endHeap=process.memoryUsage().heapUsed,cpu=process.cpuUsage(initialCpu);
 const report={kind:'emulated-mobile-cpu-memory-regression',simulationSeconds:160,
  physicsHz:30,physicsSteps:4800,
  elapsedWallMs:Math.round(performance.now()-warm),
  peakStepMs:Math.round(maxStepMs*1000)/1000,
  heapBeforeMiB:Math.round(initialHeap/MB*100)/100,
  heapAfterMiB:Math.round(endHeap/MB*100)/100,
  heapDeltaMiB:Math.round((endHeap-initialHeap)/MB*100)/100,
  eventLoopDelayP99Ms:Number.isFinite(lag.percentile(99))?Math.round(lag.percentile(99)/1e6*100)/100:null,
  eventLoopDelayMaxMs:Number.isFinite(lag.max)?Math.round(lag.max/1e6*100)/100:null,
  userCpuMs:Math.round(cpu.user/1000),
  systemCpuMs:Math.round(cpu.system/1000),
  parkingDraws,parkingVertices:parking.group.children.reduce((n,m)=>n+m.geometry.attributes.position.count,0),
  parkingGeometryBytes:geometryBytes,
  uniqueVehicleCounts:[...counts],collisionProximity,minSeparationM:Math.round(minSeparation*100)/100,
  maxMovingLaneStopSeconds:Math.round(Math.max(0,...longestStopSeconds.values())*10)/10,
  minimumVehicleTravelMeters:Math.round(Math.min(...sim.vehicles.map(v=>v.spin-(initialTravel.get(v)??0)))),

  modes:Object.fromEntries([...seen].map(([kind,states])=>[kind,[...states]])),
  roadsVisited:[...routed].length,
  note:'Node host CPU, V8 heap and event-loop proxy; not thermal, battery, physical iPhone, or GPU memory evidence.'};
 console.log('AUTONOMOUS_MOBILE_BUDGET='+JSON.stringify(report));
 assert.deepEqual([...counts],[4]);
 assert.equal(collisionProximity,0,'ambient cars must not overlap closer than 1.5m');
 assert.ok(Math.max(0,...longestStopSeconds.values())<20,
  'no autonomous car may stay clogged in the moving lane for 20 seconds');
 assert.ok(sim.vehicles.every(v=>v.spin-(initialTravel.get(v)??0)>150),
  'all four autonomous cars must continue traveling, not become permanently stationary');

 assert.ok(seen.get('cadillac')?.has('parked'),'gray Cadillac must autonomously park');
 assert.ok(seen.get('cadillac')?.has('predepart'),'gray Cadillac must prepare to leave');
 assert.equal(seen.has('hydraulic-cadillac'),false,'the red hydraulic Cadillac stays out of the ambient fleet');
 assert.ok(maxStepMs<1000,'no single unthrottled physics step may stall for one whole second');
 assert.ok(endHeap-initialHeap<256*MB,'160s traffic heap growth must stay below 256 MiB');
 parking.dispose();
 assert.equal(scene.children.length,0,'parking rendering resources must be released');
});
