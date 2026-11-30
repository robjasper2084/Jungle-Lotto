import test from 'node:test';
import assert from 'node:assert/strict';
import {projectStopTest,projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {searchFewTurnExteriorGrid} from './staged-landmark-exterior-grid-search.mjs';
import * as checks from './staged-landmark-exterior-stop-checks.mjs';
import {createExteriorViewScorer} from './staged-landmark-exterior-view-advice.mjs';
import {historicalExteriorTerrain} from './staged-landmark-historical-terrain.test-support.mjs';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
import {alignScottMap} from '../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../src/belle/coastGuard.ts';
import {activityLandmarks} from '../src/belle/activitiesPlan.ts';
import {playgroundLandmarks} from '../src/belle/playgrounds.ts';

const hash=value=>createHash('sha256').update(value).digest('hex');
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const original=await read('./staged-landmark-exterior-stop-planner.mjs');
assert.equal(hash(original),'92355c60b0fa7f118d82863d0695f2b6a93b173303cdff9d0dc89ca538e08b46');
const bfsStart=original.indexOf('   const parent=new Int32Array(points.length).fill(-1),queue=[first];parent[first]=first;');
const bfsEnd=original.indexOf('   pathReceipt.connectedCells=queue.length;',bfsStart);
const originalBfs=original.slice(bfsStart,bfsEnd);
const originalGrid=Function('points','width','first','ground','blocked','conservativeCorners',"const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;\n"+originalBfs+'return {parent,queue};');
const beforeImport="import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-stop-planner.mjs';\n";
const afterImport=beforeImport.replace('exterior-stop-planner','exterior-few-turn-planner');
const replaceOnce=(text,from,to)=>{assert.equal(text.split(from).length,2,'Only one declared source transformation is permitted');return text.replace(from,to);};

test('phone planner projects exactly to C3; desktop delegates unchanged and candidate/body/stop gates are conserved',async()=>{
 let selected=await read('./staged-landmark-exterior-few-turn-planner.mjs');
 selected=replaceOnce(selected,'/** Phone route search: preserve C3 checks while preferring fewer equal-depth turns. */\n','/** Supplemental stop-planning variant; constructor text remains exact C2. */\n');
 selected=replaceOnce(selected,"import {searchFewTurnExteriorGrid} from './staged-landmark-exterior-grid-search.mjs';\n",'');
 selected=replaceOnce(selected,"import {createCornerSafeExteriorPlanner as originalStopPlanner} from './staged-landmark-exterior-stop-planner.mjs';\n",'');
 selected=replaceOnce(selected," if(layout!=='phone')return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});\n",'');
 selected=replaceOnce(selected,'   const {parent,queue}=searchFewTurnExteriorGrid({points,width,first,ground,blocked,conservativeCorners});\n',originalBfs);
 assert.equal(selected,original,'Every other selected planner byte remains C3');
 let driver=projectExteriorAimSource(await read('./staged-landmark-exterior-proof.mjs'));
 const transportChanges=[["import {readStagedRoute} from './staged-landmark-route-transport.mjs';\n",""],[" const queryGround=points=>readStagedRoute(page,'routeGround',points);\n"," const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\n"],[" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\n"," const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\n"]];
 for(const [from,to]of transportChanges)driver=replaceOnce(driver,from,to);
 const viewImport=afterImport.replace('exterior-few-turn-planner','exterior-view-planner');
 driver=replaceOnce(driver,viewImport,afterImport);
 assert.equal(hash(replaceOnce(driver,afterImport,beforeImport)),'90d08d8c557a5c176b403f050663d96882c5e75748929ab143f42d2da70f50a3','Only the explicit planner import changes in the executor');
 let stopTests=projectStopTest(await read('./staged-landmark-exterior-stop-planning.test.mjs'));
 const transportProjection=" const transportChanges=[[\"import {readStagedRoute} from './staged-landmark-route-transport.mjs';\\n\",\"\"],[\" const queryGround=points=>readStagedRoute(page,'routeGround',points);\\n\",\" const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\\n\"],[\" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\\n\",\" const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\\n\"]];\n for(const [from,to]of transportChanges){assert.equal(projected.split(from).length,2);projected=projected.replace(from,to);}\n";
 const transportFooter="\n// Register the independently lossless original-producer transport contracts.\nawait import('./staged-landmark-route-transport.test.mjs');\n";
 stopTests=replaceOnce(replaceOnce(stopTests,transportFooter,''),transportProjection,'');
 const viewProjection=" const viewPlannerImport=\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\\n\";assert.equal(projected.split(viewPlannerImport).length,2);\n projected=projected.replace(viewPlannerImport,\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\\n\");\n";
 const viewFooter="\n// Register the separate reviewed-view contracts in the unchanged CI runner.\nawait import('./staged-landmark-exterior-view-preference.test.mjs');\n";
 stopTests=replaceOnce(replaceOnce(stopTests,viewFooter,''),viewProjection,'');
 const addition=' const fewTurnImport='+JSON.stringify(afterImport)+';assert.equal(projected.split(fewTurnImport).length,2);\n projected=projected.replace(fewTurnImport,'+JSON.stringify(beforeImport)+');\n';
 const footer="\n// Register the additive phone-search contracts in the unchanged CI runner.\nawait import('./staged-landmark-exterior-few-turn-planner.test.mjs');\n";
 assert.equal(hash(replaceOnce(replaceOnce(stopTests,footer,''),addition,'')),'34a06e37786edd121cd7dce71b60cb919c5f204c11eb99645d9930d29aeeb7b0','All previous test bodies/assertions remain after only the explicit projection and test-registration footer');
});

test('equal-depth turn preference retains exact BFS reachability, discovery order and shortest edge depth on all 3x3 masks',()=>{
 const points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)}));
 let cases=0;
 for(let mask=0;mask<256;mask++)for(const conservativeCorners of [false,true])for(const reject of [false,true]){
  const first=4,ground=points.map((_,i)=>({walkable:i===first||Boolean(mask&(1<<(i<first?i:i-1)))})),blocked=new Set(reject?['0:1','1:4','4:8']:[]);
  const actual=searchFewTurnExteriorGrid({points,width:3,first,ground,blocked,conservativeCorners});
  const baseline=originalGrid(points,3,first,ground,blocked,conservativeCorners);
  assert.deepEqual(actual.queue,baseline.queue,'Equal-depth reparenting cannot change discovery/connectivity');
  assert.equal(new Set(actual.queue).size,actual.queue.length);
  for(let goal=0;goal<9;goal++){
   assert.equal(actual.parent[goal]>=0,baseline.parent[goal]>=0);
   if(actual.parent[goal]<0){assert.equal(actual.depth[goal],-1);continue;}
   const chain=(parent)=>{const path=[goal];while(path.at(-1)!==first){assert(path.length<=9,'Parent cycle');path.push(parent[path.at(-1)]);}return path.reverse();};
   const path=chain(actual.parent),old=chain(baseline.parent);
   assert.equal(path.length,old.length,'Original shortest grid edge depth remains');assert.equal(actual.depth[goal],path.length-1);
   let changes=0;
   for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],key=a<b?a+':'+b:b+':'+a;
    assert(!blocked.has(key));assert(ground[b].walkable);assert.equal(actual.depth[a]+1,actual.depth[b]);
    const dx=points[b].x-points[a].x,dz=points[b].z-points[a].z;assert(Math.abs(dx)<=1&&Math.abs(dz)<=1&&(dx||dz));
    if(conservativeCorners&&dx&&dz){assert(ground[a+dx].walkable);assert(ground[a+dz*3].walkable);}
    if(i>1&&b-a!==a-path[i-2])changes++;
   }
   assert.equal(actual.turns[goal],changes,'Retained prefix turn counts match finalized parents');
  }
  cases++;
 }
 assert.equal(cases,1024);
});

test('equal-depth preference reduces an open-grid zigzag without removing reachable cells',()=>{
 const width=13,points=Array.from({length:width*width},(_,i)=>({x:i%width,z:Math.floor(i/width)})),ground=points.map(()=>({walkable:true})),first=84,blocked=new Set();
 const actual=searchFewTurnExteriorGrid({points,width,first,ground,blocked,conservativeCorners:true}),baseline=originalGrid(points,width,first,ground,blocked,true);
 const changes=(parent,goal)=>{const steps=[];while(goal!==first){const prior=parent[goal];steps.push(goal-prior);goal=prior;}return steps.slice(1).filter((d,i)=>d!==steps[i]).length;};
 let improved=0;
 for(const goal of baseline.queue)if(changes(actual.parent,goal)<changes(baseline.parent,goal))improved++;
 assert(improved>0,'The tie preference must remove a demonstrated gratuitous turn');assert.deepEqual(actual.queue,baseline.queue);
});

let loaded,world;
const fixture=()=>loaded??=(async()=>{
 const bytes=await readFile(new URL('./staged-landmark-exterior-c3-phone-native-fixture.json.gz',import.meta.url));assert.equal(hash(bytes),'30ba5293479e4f222b68cab0732aa0e37066fbb8cd9d16679e3d1951897526a4');
 const f=JSON.parse(gunzipSync(bytes));assert.equal(f.source,'6449eaa35a1dca826447dfe7d18e55427b51e5a3');assert.equal(f.originalReportSha256,'df190a621ac9953a7bb8683a84557d013253a8b60dab84d7ec0b86110a4843d1');return f;
})();
const terrain=()=>world??=(async()=>{
 const map=JSON.parse(await read('../public/belle/map.json'));alignScottMap(map);prepareCoastGuardMap(map);
 for(const p of [...activityLandmarks(),...playgroundLandmarks])if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 const result=await historicalExteriorTerrain(map);assert.equal(result.solids.length,6085);assert.equal(result.boulderCount,90);return result.terrain;
})();

test('C3 native geometry reconstruction exactly reproduces all 256 retained pre-W raw sweeps',async()=>{
 const f=await fixture(),t=await terrain();assert.equal(f.legs.length,256);
 for(const leg of f.legs){const s=leg.sweep,actual=readStagedRouteSweeps(t,[{from:s.from,to:s.to,maxLateral:s.maxLateral,maxForward:s.maxForward}])[0];assert.deepEqual(JSON.parse(JSON.stringify(actual)),s,leg.name);}
});

test('retained C3 Conservatory front endpoint uses fewer prospective legs while all original gates pass',async()=>{
 const f=await fixture(),t=await terrain(),c=f.cases.find(c=>c.label==='conservatory-complete-front-side');
 assert.equal(c.nativeSelectedLegs,145);assert.equal(c.nativeSelectedWaypoints,81);assert.equal(c.nativeAttempts,54);assert.deepEqual(c.priorBlockedEdges,[]);
 const queries={queryGround:p=>readStagedRouteGround(t,p),querySweeps:p=>readStagedRouteSweeps(t,p)};
 const selected=await read('./staged-landmark-exterior-few-turn-planner.mjs');
 const helpers=selected.slice(selected.indexOf('const angle='),selected.indexOf('\n\n',selected.indexOf('const angle=')));
 // Explicit analysis-only endpoint priority: full C3 loaded-view matrices were
 // not recorded. No production endpoint override or candidate filter exists.
 let constructor=selected.slice(selected.indexOf('export async function createCornerSafeExteriorPlanner')).trimEnd();
 constructor=replaceOnce(constructor,"assert(candidates.length,'No dry exterior viewpoint exists in the required direction');","assert(candidates.length,'No dry exterior viewpoint exists in the required direction');const nativeGoal=candidates.find(c=>distance(points[c.i],nativeEndpoint)<1e-8);assert(nativeGoal);candidates.sort((a,b)=>Number(b===nativeGoal)-Number(a===nativeGoal));");
 const factory=Function('assert','prepareExteriorLegs','checkExteriorProspectivePath','partiallyCoalesceExteriorPath','createExteriorViewScorer','searchFewTurnExteriorGrid','originalStopPlanner','nativeEndpoint',helpers+'\nreturn ('+constructor.replace('export async function','async function')+');')(assert,checks.prepareExteriorLegs,checks.checkExteriorProspectivePath,checks.partiallyCoalesceExteriorPath,createExteriorViewScorer,searchFewTurnExteriorGrid,()=>{throw Error('Phone fixture must not bypass to original planner');},c.endpoint);
 const receipt={},planner=await factory({bounds:c.bounds,camera:c.camera,layout:'phone',...queries,receipt}),route=await planner.route(c.from,c.bearing,c.oppositeBearing);
 const verified=await checks.checkExteriorProspectivePath(c.from,route.waypoints,queries);
 assert(verified.clear);assert.deepEqual(route.endpoint,c.endpoint);assert.equal(route.waypoints.length,34);assert.equal(verified.checkedLegs,90);assert.equal(receipt.plans[0].attempts.length,54);assert(receipt.plans[0].attempts.length<=64);
 assert(!isDeepStrictEqual(route.waypoints,c.nativeWaypoints),'Counterfactual path is separately identified, never substituted for native C3');
});
