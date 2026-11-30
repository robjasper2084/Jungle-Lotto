import test from 'node:test';
import assert from 'node:assert/strict';
import {projectStopIterator,projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {FlightSolids} from '../src/belle/flightCollision.ts';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
import * as original from './staged-landmark-exterior-proof.mjs';
import * as strengthened from './staged-landmark-exterior-stop-checks.mjs';
import {createCornerSafeExteriorPlanner as originalCornerPlanner} from './staged-landmark-exterior-corner-planner.mjs';
import {createCornerSafeExteriorPlanner as stopPlanner} from './staged-landmark-exterior-stop-planner.mjs';
import {historicalExteriorTerrain} from './staged-landmark-historical-terrain.test-support.mjs';
import {alignScottMap} from '../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../src/belle/coastGuard.ts';
import {activityLandmarks} from '../src/belle/activitiesPlan.ts';
import {playgroundLandmarks} from '../src/belle/playgrounds.ts';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),plain=x=>JSON.parse(JSON.stringify(x));
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const head='9f1cc2c71552a123ced255516aa311f6cdb5a2eb';
const queryFor=terrain=>({queryGround:points=>readStagedRouteGround(terrain,points),querySweeps:segments=>readStagedRouteSweeps(terrain,segments)});
function plane(solids=[]){
 const field=new FlightSolids();for(const solid of solids)field.add({bottom:2,top:9.8,kind:'lamp',...solid});
 return{height:()=>2,land:()=>true,obstructed:()=>false,raycastObstacle:field.ray.bind(field)};
}
let worldPromise;
function world(){return worldPromise??=(async()=>{
 const map=JSON.parse(await read('../public/belle/map.json'));alignScottMap(map);prepareCoastGuardMap(map);
 for(const p of activityLandmarks())if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 for(const p of playgroundLandmarks)if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 const result=await historicalExteriorTerrain(map);assert.equal(result.solids.length,6085);assert.equal(result.boulderCount,90);return result;
})();}
let fixturePromise;
function fixture(){return fixturePromise??=(async()=>{
 const compressed=await readFile(new URL('./staged-landmark-exterior-stop-native-fixture.json.gz',import.meta.url));
 assert.equal(hash(compressed),'2ed59351aec101df1c0ed775a9a093a72c011c21b16371f267f70e139047588d');
 const expanded=gunzipSync(compressed);assert.equal(hash(expanded),'ada4f619c2641f11596c742194d76add7fa53dc0f93eb6abf93461f52c702b72');
 const data=JSON.parse(expanded);assert.equal(data.native.source,head);assert.equal(data.native.checkout,head);
 assert.equal(data.native.reportSha256,'d49f7db913603a6e5beeda9ffa46c9c0d2b371aa4e459afa3e79c09bf7140fdd');return data;
})();}

test('the selected planner preserves the complete C2 constructor and only adds explicit preparation and pre-W evidence',async()=>{
 const source=await read('./staged-landmark-exterior-proof.mjs');let projected=projectExteriorAimSource(source);
 const transportChanges=[["import {readStagedRoute} from './staged-landmark-route-transport.mjs';\n",""],[" const queryGround=points=>readStagedRoute(page,'routeGround',points);\n"," const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\n"],[" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\n"," const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\n"]];
 for(const [from,to]of transportChanges){assert.equal(projected.split(from).length,2);projected=projected.replace(from,to);}
 const viewPlannerImport="import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\n";assert.equal(projected.split(viewPlannerImport).length,2);
 projected=projected.replace(viewPlannerImport,"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\n");
 const fewTurnImport="import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\n";assert.equal(projected.split(fewTurnImport).length,2);
 projected=projected.replace(fewTurnImport,"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-stop-planner.mjs';\n");
 const remove=[
  "import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-stop-planner.mjs';\n",
  "import {createExteriorStopSweeps,assertExteriorStopPlanning,exteriorLegProposals as stopSafeExteriorLegProposals} from './staged-landmark-exterior-stop-checks.mjs';\n",
  ' const exteriorLegProposals=stopSafeExteriorLegProposals;\n',
  ' const originalExteriorSweeps=querySweeps;\n',
  '  const querySweeps=createExteriorStopSweeps(originalExteriorSweeps);\n',
  '   assertExteriorStopPlanning(leg);\n'
 ];
 for(const addition of remove){assert.equal(projected.split(addition).length,2);projected=projected.replace(addition,'');}
 const binding=' const createExteriorPlanner=createStopSafeExteriorPlanner;';assert.equal(projected.split(binding).length,2);
 projected=projected.replace(binding,' const createExteriorPlanner=createCornerSafeExteriorPlanner;');
 assert.equal(hash(projected),'dcb7fbdbce56950ee24c8addf9aafdd09cca11cdb651e901d5d63add4b83d0e0','Any other original driver delta is forbidden');
 const baseline=await read('./staged-landmark-exterior-walk-route-c2.txt');assert.equal(hash(baseline),'152d243986fe52d9caec51a3d6d0fab922c9084155d965a6e9fff04c19b47fe3');
 const body=source.slice(source.indexOf(' async function walkRoute('),source.indexOf('\n async function aim('));
 assert.equal(body.replace(remove[4],'').replace(remove[5],''),baseline,'Every original walkRoute line and predicate remains');
 assert(body.indexOf(remove[5].trim())>body.indexOf("assert(sweep.clear,"));assert(body.indexOf(remove[5].trim())<body.indexOf("await keyDown('w')"));
 const corner=await read('./staged-landmark-exterior-corner-planner.mjs');assert.equal(hash(corner),'e2f9abb9234f699f20e08aaac94a2abf49b6800995c0805172ca581ba84a5397');
 const selected=await read('./staged-landmark-exterior-stop-planner.mjs');
 assert.equal(selected.replace('/** Supplemental stop-planning variant; constructor text remains exact C2. */\n','').replace("from './staged-landmark-exterior-stop-checks.mjs'","from './staged-landmark-exterior-proof.mjs'"),corner);
 assert.equal(stopPlanner.toString(),originalCornerPlanner.toString());
 for(const name of ['checkExteriorProspectivePath','partiallyCoalesceExteriorPath','prepareExteriorShortcut','createExteriorShortcutBudget'])assert.equal(strengthened[name].toString(),original[name].toString(),name);
 const iterator=projectStopIterator(strengthened.exteriorLegProposals.toString()).replace(' receipt.stoppingPlanning=[];\n','').replace('   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});\n','');
 assert.equal(iterator,original.exteriorLegProposals.toString());
});

test('two original-query capsules cover both closed lateral half-strips over the full original terminal interval',()=>{
 for(const maxLateral of [.41,1.96])for(const [from,to]of [[{x:0,z:0},{x:2.5,z:0}],[{x:14,z:-8},{x:8,z:1}]]){
  const specification=strengthened.exteriorStopPlanningSpecification({from,to,maxLateral,maxForward:.75});
  assert.equal(specification.laneCount,2);assert(specification.laneCount<=2);
  assert.equal(specification.terminalAlong[0],distance(from,to)-.1);assert.equal(specification.terminalAlong[1],distance(from,to)+.75);
  assert.equal(specification.lanes[0].lateralInterval[0],-maxLateral);assert.equal(specification.lanes.at(-1).lateralInterval[1],maxLateral);
  for(const [i,lane]of specification.lanes.entries()){
   if(i)assert.equal(specification.lanes[i-1].lateralInterval[1],lane.lateralInterval[0]);
   assert.equal(Math.abs(lane.lateralInterval[0]-lane.lateralOffset),specification.halfWidth);
   assert.equal(Math.abs(lane.lateralInterval[1]-lane.lateralOffset),specification.halfWidth);
   assert(specification.halfWidth+specification.planningRadius<=.27+lane.segment.maxLateral);
   assert(lane.segment.maxLateral<=1.96);assert.equal(lane.segment.maxForward,0);
  }
 }
});

test('interior and off-axis lamp pockets fail although original body sweeps and endpoint-only planning checks pass',async()=>{
 for(const maxLateral of [.41,1.96])for(const side of [-1,1]){
  const z=maxLateral===.41?.79:2.56,terrain=plane([{x:2.85,z:z*side,radius:.05}]),queries=queryFor(terrain);
  const segment={from:{x:0,z:0},to:{x:2.5,z:0},maxLateral,maxForward:.75},originalSweep=queries.querySweeps([segment])[0];
  assert(originalSweep.clear);assert(queries.queryGround([segment.to,{x:3.25,z:0}]).every(row=>row.walkable));
  const actualStop={x:2.85,z:(maxLateral===.41?.05:1.96)*side};assert(!queries.queryGround([actualStop])[0].walkable);
  let calls=0;const batched=strengthened.createExteriorStopSweeps(segments=>{calls++;return queries.querySweeps(segments);});
  const [sweep]=await batched([segment]);assert.deepEqual(sweep,originalSweep);assert(sweep.clear);
  const leg={before:{actor:segment.from},goal:segment.to,maxLateral,sweep};
  assert.throws(()=>strengthened.assertExteriorStopPlanning(leg),/stopping region intersects/);assert.equal(calls,1);
  assert.equal(leg.stoppingPlanning.clear,false);assert(leg.stoppingPlanning.lanes.some(lane=>lane.sweep.samples.some(sample=>sample.corridorHits.some(hit=>hit!==null))));
  assert.equal(leg.stoppingPlanning.querySegments,2);assert.equal(leg.stoppingPlanning.querySamples,8);
 }
});

test('batched responses fail closed on missing, reordered, mismatched or internally inconsistent receipts',async()=>{
 const queries=queryFor(plane()),segments=[{from:{x:0,z:0},to:{x:2.5,z:0},maxLateral:.41,maxForward:.75},{from:{x:4,z:0},to:{x:6.5,z:0},maxLateral:1.96,maxForward:.75}];
 const mutations=[
  rows=>rows.pop(),rows=>[rows[0],rows[3]]=[rows[3],rows[0]],rows=>[rows[1],rows[4]]=[rows[4],rows[1]],
  rows=>rows[0].maxLateral=1.96,rows=>rows[0].maxForward=0,rows=>rows[0].bodyRadius=.7,
  rows=>rows[1].from.x+=1,rows=>rows[1].to.z+=1,rows=>rows[1].samples.pop(),
  rows=>rows[1].samples[1].direction.x=-1,rows=>rows[1].samples[1].from.x+=1,
  rows=>rows[1].samples[0].corridorHits[0]=0,rows=>rows[1].samples[0].acceptedBeyond+=1,
  rows=>rows[1].clear=false
 ];
 for(const mutate of mutations){const batched=strengthened.createExteriorStopSweeps(request=>{const rows=plain(queries.querySweeps(request));mutate(rows);return rows;});await assert.rejects(batched(segments));}
 const error=new Error('original query failed'),query=strengthened.createExteriorStopSweeps(()=>{throw error;});await assert.rejects(query(segments),e=>e===error);
 const [unbound]=queries.querySweeps([segments[0]]);assert.throws(()=>strengthened.assertExteriorStopPlanning({before:{actor:segments[0].from},goal:segments[0].to,maxLateral:.41,sweep:unbound}),/Missing bound/);
 const batched=strengthened.createExteriorStopSweeps(queries.querySweeps);assert.equal(strengthened.createExteriorStopSweeps(batched),batched);
 const [sweep]=await batched([segments[0]]);for(const mutation of [leg=>leg.before.actor={x:1,z:0},leg=>leg.goal={x:2.6,z:0},leg=>leg.maxLateral=1.96]){
  const leg={before:{actor:segments[0].from},goal:segments[0].to,maxLateral:.41,sweep};mutation(leg);assert.throws(()=>strengthened.assertExteriorStopPlanning(leg));
 }
});

test('a large batched preparation keeps every original sweep unchanged and respects the 2000-segment cap',async()=>{
 const queries=queryFor(plane()),segments=Array.from({length:701},(_,i)=>({from:{x:i*20,z:0},to:{x:i*20+12,z:0},maxLateral:1.96,maxForward:.75}));
 const calls=[],batched=strengthened.createExteriorStopSweeps(request=>{calls.push(request.length);return queries.querySweeps(request);}),sweeps=await batched(segments);
 assert.deepEqual(calls,[1998,105]);assert.deepEqual(sweeps,queries.querySweeps(segments));
 for(let i=0;i<sweeps.length;i++){const leg={before:{actor:segments[i].from},goal:segments[i].to,maxLateral:1.96,sweep:sweeps[i]};strengthened.assertExteriorStopPlanning(leg);assert.equal(leg.stoppingPlanning.querySamples,8);}
});

test('the exact native C2 interior lamp failure remains reproducible and is rejected by supplemental obstacle evidence',async t=>{
 const retained=await fixture(),{terrain,solids}=await world(),queries=queryFor(terrain),leg=retained.lastLeg,start=retained.failedPlan.from;
 assert.equal(retained.failedPlan.attempts.length,0);assert.equal(retained.failedPlan.connectors.length,113);assert.deepEqual(start,leg.after.actor);
 const unique=new Map();for(const connector of retained.failedPlan.connectors){assert.equal(connector.groundClear,false);for(const row of connector.failedGround)unique.set(JSON.stringify(row),row);}
 assert.equal(unique.size,102);for(const row of unique.values())assert.deepEqual(plain(queries.queryGround([row])[0]),row);
 const segment={from:leg.sweep.from,to:leg.sweep.to,maxLateral:leg.maxLateral,maxForward:leg.sweep.maxForward};
 assert.deepEqual(plain(queries.queryGround(leg.ground)),leg.ground);assert.deepEqual(plain(queries.querySweeps([segment])[0]),leg.sweep);assert(leg.sweep.clear);
 const dx=leg.goal.x-leg.before.actor.x,dz=leg.goal.z-leg.before.actor.z,length=Math.hypot(dx,dz),direction={x:dx/length,z:dz/length};
 const endpoint={x:leg.goal.x+direction.x*.75,z:leg.goal.z+direction.z*.75};assert(queries.queryGround([leg.goal,endpoint]).every(row=>row.walkable));
 assert(!queries.queryGround([start])[0].walkable);
 const lamp=solids.find(s=>s.x===1404.309344320202&&s.z===1168.029712998653);assert(lamp);assert.equal(lamp.radius,.15);
 const actualGap=distance(lamp,start)-lamp.radius;assert(actualGap>.27&&actualGap<.7);
 const originalRows=await original.prepareExteriorLegs([{from:leg.before.actor,to:leg.goal}],queries);assert(originalRows[0].clear);
 const [proposal]=await strengthened.prepareExteriorLegs([{from:leg.before.actor,to:leg.goal}],queries);
 assert.equal(proposal.clear,false);assert.equal(proposal.reason,'original-stopping-planning-obstacle');assert(proposal.sweep.clear);
 assert.deepEqual(proposal.sweep,originalRows[0].sweep);assert.deepEqual(proposal.ground,originalRows[0].ground);
 const batched=strengthened.createExteriorStopSweeps(queries.querySweeps),[sweep]=await batched([segment]),actual={...leg,sweep};
 assert.throws(()=>strengthened.assertExteriorStopPlanning(actual),/stopping region intersects/);assert.equal(actual.stoppingPlanning.clear,false);
 let passing=0,rejected=0;for(const recorded of retained.legs){
  const request={from:recorded.sweep.from,to:recorded.sweep.to,maxLateral:recorded.maxLateral,maxForward:recorded.sweep.maxForward};
  assert.deepEqual(plain(queries.querySweeps([request])[0]),recorded.sweep,'Retained raw native leg '+recorded.name);
  const [raw]=await batched([request]),candidate={...recorded,sweep:raw};try{strengthened.assertExteriorStopPlanning(candidate);passing++;}catch{assert.equal(candidate.stoppingPlanning?.clear,false);rejected++;}
 }
 assert(passing>0);assert(rejected>0);
 t.diagnostic(JSON.stringify({nativeFailureRetained:true,exactRejectedGroundRows:unique.size,exactOriginalNativeLegSweeps:retained.legs.length,supplementPass:passing,supplementReject:rejected,interiorLampGap:actualGap,originalBodyRadius:.27,planningRadius:.7,maximumSupplementalSegments:2,maximumSupplementalSamples:8,nativeExecution:false,visualAcceptance:null}));
});

test('prospective failure replans before input and retains the original shared four-replan limit',async()=>{
 const queries=queryFor(plane([{x:2.85,z:.79,radius:.05}])),narrow=points=>queries.queryGround(points).map(row=>({...row,planningClearance:row.walkable?.7:0}));
 const route={layout:'desktop',waypoints:[{x:2.5,z:0}],originalWaypointCount:1},receipt={},motions=async()=>({actor:{x:0,z:0}});let replans=0;
 const iterator=strengthened.exteriorLegProposals({route,label:'fixture',motion:motions,phase:async()=>{},queryGround:narrow,querySweeps:queries.querySweeps,receipt,replan:async()=>{replans++;return{...route,waypoints:[{x:0,z:3}]};}});
 const offered=await iterator.next();assert(!offered.done&&offered.value.clear);assert.equal(replans,1);assert.equal(receipt.rejected.length,1);assert.equal(receipt.rejected[0].nativeWIssued,false);
 assert.equal(receipt.rejected[0].proposal.sweep.clear,true);assert.equal(receipt.rejected[0].proposal.stoppingPlanning.clear,false);assert.equal(receipt.stoppingPlanning.length,2);await iterator.return();
 const blockedReceipt={};let failures=0;const blocked=strengthened.exteriorLegProposals({route,label:'blocked',motion:motions,phase:async()=>{},queryGround:narrow,querySweeps:queries.querySweeps,receipt:blockedReceipt,replan:async()=>{failures++;return route;}});
 await assert.rejects(blocked.next(),/bounded attempts/);assert.equal(failures,4);assert.equal(blockedReceipt.rejected.length,5);assert.equal(blockedReceipt.offeredLegs,0);assert.equal(blockedReceipt.maximumLegs,80);assert.equal(blockedReceipt.maximumReplans,4);
});

test('the actual additive post-turn guard records the native failing raw sweep and aborts before W without retry',async()=>{
 const retained=await fixture(),{terrain}=await world(),queries=queryFor(terrain),leg=retained.lastLeg,source=await read('./staged-landmark-exterior-proof.mjs');
 const body=source.slice(source.indexOf(' async function walkRoute('),source.indexOf('\n async function aim(')),report={exteriorProspectiveRoutes:[],exteriorTurns:[],exteriorLegs:[]},keys=[];let replans=0;
 const proposals=async function*({receipt}){receipt.rejected=[];yield{name:leg.name,from:leg.before.actor,length:distance(leg.before.actor,leg.goal),goal:leg.goal,ground:leg.ground,maxLateral:leg.maxLateral};};
 const values={assert,report,createExteriorStopSweeps:strengthened.createExteriorStopSweeps,originalExteriorSweeps:queries.querySweeps,assertExteriorStopPlanning:strengthened.assertExteriorStopPlanning,
  exteriorLegProposals:proposals,motion:async()=>leg.before,phase:async()=>{},queryGround:queries.queryGround,turnExteriorHeading:async({receipt})=>{receipt.complete=true;},
  setFirstPerson:async()=>{},focusCanvas:async()=>{},pulse:async()=>{},settleHeading:async()=>{},angle,distance,keyDown:async key=>keys.push(['down',key]),keyUp:async key=>keys.push(['up',key]),
  waitMotion:async()=>{throw Error('Unexpected movement');},settle:async()=>{},trace:async()=>[]};
 const walk=Function(...Object.keys(values),'return ('+body.trim()+');')(...Object.values(values));
 await assert.rejects(walk({waypoints:[leg.goal]},'native',async()=>{replans++;}),/stopping region intersects/);
 assert.deepEqual(keys,[]);assert.equal(replans,0);assert.equal(report.exteriorLegs.length,1);const saved=report.exteriorLegs[0];
 assert.equal(saved.after,null);assert.deepEqual(plain(saved.sweep),leg.sweep);assert(saved.sweep.clear);assert.equal(saved.stoppingPlanning.clear,false);
 const failed=report.exteriorProspectiveRoutes[0].rejected[0];assert.equal(failed.stage,'post-turn');assert.equal(failed.nativeWIssued,false);assert.deepEqual(failed.sweep,saved.sweep);
 assert(JSON.stringify(report).includes('corridorHits'),'Supplementary raw lane evidence must survive serialization');
});

test('safe original routes remain selectable within 64 attempts, and original terrain or body failures cannot become passes',async t=>{
 const queries=queryFor(plane()),receipt={},planner=await stopPlanner({bounds:{min:[-1,0,-1],max:[1,2,1],center:[0,1,0]},camera:{fov:60,aspect:1.6},layout:'desktop',...queries,receipt});
 const route=await planner.route({x:-5,z:0},Math.PI/2),checked=await strengthened.checkExteriorProspectivePath({x:-5,z:0},route.waypoints,queries);
 assert(checked.clear);assert.equal(receipt.maximumSearchAttempts,64);assert(receipt.plans[0].attempts.length<=64);assert.equal(route.prospective.maxForward,.75);
 const water=plane();water.land=()=>false;const blocked=await strengthened.prepareExteriorLegs([{from:{x:0,z:0},to:{x:2.5,z:0}}],queryFor(water));assert.equal(blocked[0].clear,false);assert.equal(blocked[0].reason,'original-ground');
 const solid=plane([{x:2,z:0,radius:.05}]),solidQueries=queryFor(solid),fakeClearPoints=points=>points.map(p=>({...p,height:2,walkable:true,planningClearance:.7}));
 const originalFailed=await original.prepareExteriorLegs([{from:{x:0,z:0},to:{x:2.5,z:0}}],{queryGround:fakeClearPoints,querySweeps:solidQueries.querySweeps});
 const stillFailed=await strengthened.prepareExteriorLegs([{from:{x:0,z:0},to:{x:2.5,z:0}}],{queryGround:fakeClearPoints,querySweeps:solidQueries.querySweeps});
 assert.equal(originalFailed[0].clear,false);assert.equal(stillFailed[0].clear,false);assert.equal(stillFailed[0].reason,originalFailed[0].reason);assert.deepEqual(stillFailed[0].sweep,originalFailed[0].sweep);
 // An unsampled off-axis land hole remains outside this obstacle-only proof.
 // Retain that API limitation explicitly instead of calling these continuous
 // ground/collider coverage or a native acceptance result.
 const hole=plane();hole.land=(x,z)=>!(x===2.55&&z===.2);const holeQueries=queryFor(hole),segment={from:{x:0,z:0},to:{x:2.5,z:0},maxLateral:.41,maxForward:.75};
 const [sweep]=await strengthened.createExteriorStopSweeps(holeQueries.querySweeps)([segment]),leg={before:{actor:segment.from},goal:segment.to,maxLateral:.41,sweep};
 strengthened.assertExteriorStopPlanning(leg);assert.equal(holeQueries.queryGround([{x:2.55,z:.2}])[0].walkable,false);
 t.diagnostic(JSON.stringify({safeRouteAttempts:receipt.plans[0].attempts.length,safeProspectiveLegs:checked.checkedLegs,maximumSearchAttempts:64,originalTerrainAndBodyFailuresRetained:true,arbitraryGroundContinuityClaim:false,nativeAcceptance:false}));
});

// Register the additive phone-search contracts in the unchanged CI runner.
await import('./staged-landmark-exterior-few-turn-planner.test.mjs');

// Register the separate reviewed-view contracts in the unchanged CI runner.
await import('./staged-landmark-exterior-view-preference.test.mjs');

// Register the independently lossless original-producer transport contracts.
await import('./staged-landmark-route-transport.test.mjs');
