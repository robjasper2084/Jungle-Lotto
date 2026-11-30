import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createExteriorPlanner,prepareExteriorLegs,checkExteriorProspectivePath,partiallyCoalesceExteriorPath} from './staged-landmark-exterior-proof.mjs';
import {createCornerSafeExteriorPlanner} from './staged-landmark-exterior-corner-planner.mjs';
import {createExteriorViewScorer} from './staged-landmark-exterior-view-advice.mjs';
import {originalExteriorTerrain} from './staged-landmark-original-solids.test-support.mjs';
import {originalExteriorTerrain as buildExteriorTerrain} from './staged-landmark-terrain.test-support.mjs';
import {createCornerSafeExteriorPlanner as createIntegratedExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';
import {checkExteriorProspectivePath as checkIntegratedProspectivePath} from './staged-landmark-exterior-stop-checks.mjs';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
import {alignScottMap} from '../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../src/belle/coastGuard.ts';
import {activityLandmarks} from '../src/belle/activitiesPlan.ts';
import {playgroundLandmarks} from '../src/belle/playgrounds.ts';

const cornerFallback=`    if(conservativeCorners&&attempt<63){
     conservativeCorners=false;
     pathReceipt.cornerFallback={nextAttempt:attempt+1,blockedEdges:blocked.size};
     continue;
    }
`;
const cornerState='  let conservativeCorners=true;\n';

test('integrated Conservatory routes clear current collisions within the original search and stopping limits', async () => {
 const map = JSON.parse(await readFile(new URL('../public/belle/map.json', import.meta.url), 'utf8'));
 alignScottMap(map);
 prepareCoastGuardMap(map);
 for (const landmark of [...activityLandmarks(), ...playgroundLandmarks]) {
  if (!map.landmarks.some(existing => existing.id === landmark.id)) map.landmarks.push(landmark);
 }
 const {terrain} = await buildExteriorTerrain(map);
 const queries = {
  queryGround: points => readStagedRouteGround(terrain, points),
  querySweeps: segments => readStagedRouteSweeps(terrain, segments),
 };
 const cases = [
  {layout:'desktop', fixture:'corner', sha:'e07e3b2db047db2daf6ee03e921ab9c3d2c81245b5836de3a84129fb52a2c595'},
  {layout:'phone', fixture:'phone', sha:'4d306087d59dceff3337d70a958c9aac5626d017bc766ed3d2696b93e0382779'},
 ];
 // Reuse the retained starts and observed view bounds with the current terrain.
 for (const {layout, fixture, sha} of cases) {
  const compressed = await readFile(new URL('./staged-landmark-exterior-'+fixture+'-native-fixture.json.gz', import.meta.url));
  assert.equal(createHash('sha256').update(compressed).digest('hex'), sha);
  const retained = JSON.parse(gunzipSync(compressed));
  const {from, bearing} = layout === 'desktop' ? retained.plan : retained.plans[2];
  const receipt = {};
  const planner = await createIntegratedExteriorPlanner({
   bounds: retained.bounds, camera: retained.camera, layout, ...queries,
   queryViewBounds: () => retained.viewObstructions, receipt,
  });
  const route = await planner.route(from, bearing, retained.oppositeBearing);
  const verified = await checkIntegratedProspectivePath(from, route.waypoints, queries);
  assert.equal(receipt.maximumSearchAttempts, 64);
  assert(receipt.plans[0].attempts.length <= 64, layout+' search budget');
  assert(verified.clear && verified.checkedLegs > 0, layout+' complete prospective path');
  assert.equal(route.prospective.maxForward, .75);
 }
});

test('the new constructor differs from the frozen original only by its explicit corner hint and budgeted fallback',async()=>{
 const original=await readFile(new URL('./staged-landmark-exterior-proof.mjs',import.meta.url),'utf8'),candidate=await readFile(new URL('./staged-landmark-exterior-corner-planner.mjs',import.meta.url),'utf8');
 const from=original.indexOf('export async function createExteriorPlanner'),to=original.indexOf('\n/** The original entrance turn helper',from);
 const oldNeighbours='    const neighbours=[];for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width)neighbours.push(current+ox+oz*width);';
 const newNeighbours=`    const neighbours=[];for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width){
     // A diagonal must not cut a corner already rejected by original terrain.
     // Keep the unchanged edge, body and stopping checks for every offered path.
     if(conservativeCorners&&ox&&oz&&(!ground[current+ox].walkable||!ground[current+oz*width].walkable))continue;
     neighbours.push(current+ox+oz*width);
    }`;
 assert.equal(candidate.split(newNeighbours).length,2);
 assert.equal(candidate.split(cornerState).length,2);assert.equal(candidate.split(cornerFallback).length,2);
 const normalized=candidate.slice(candidate.indexOf('export async function createCornerSafeExteriorPlanner')).trimEnd().replace('createCornerSafeExteriorPlanner','createExteriorPlanner').replace(newNeighbours,oldNeighbours).replace(cornerState,'').replace(cornerFallback,'');
 assert.equal(normalized,original.slice(from,to).trimEnd());
 const helpers=source=>source.slice(source.indexOf('const angle='),source.indexOf('\n\n',source.indexOf('const angle=')));
 assert.equal(helpers(candidate),helpers(original));
});

test('exact native266 desktop Conservatory failure is retained while the corner-safe route passes unchanged stopping checks',async t=>{
 const compressed=await readFile(new URL('./staged-landmark-exterior-corner-native-fixture.json.gz',import.meta.url));
 assert.equal(createHash('sha256').update(compressed).digest('hex'),'e07e3b2db047db2daf6ee03e921ab9c3d2c81245b5836de3a84129fb52a2c595');
 const expanded=gunzipSync(compressed);assert.equal(createHash('sha256').update(expanded).digest('hex'),'60d673c06294a93d18dd10e7d239585244aa649f44891d47979c685f17bd7a3c');
 const retained=JSON.parse(expanded),map=JSON.parse(await readFile(new URL('../public/belle/map.json',import.meta.url),'utf8'));
 assert.equal(retained.nativeSource,'28ca0a857cc114a976c86fd0bd6fc86c93747e62');assert.equal(retained.preflightSource,'bb3ba89f02b553d9d1065eed2fc087f0e22e013f');
 // Match main.ts boot before the original scene-owned collision additions.
 alignScottMap(map);prepareCoastGuardMap(map);
 for(const p of activityLandmarks())if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 for(const p of playgroundLandmarks)if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 const {terrain,solids,boulderCount}=await originalExteriorTerrain(map);assert.equal(solids.length,6085);assert.equal(boulderCount,90);
 const queries={queryGround:points=>readStagedRouteGround(terrain,points),querySweeps:segments=>readStagedRouteSweeps(terrain,segments)};
 const options={bounds:retained.bounds,camera:retained.camera,layout:'desktop',...queries,queryViewBounds:()=>retained.viewObstructions};
 const baselineReceipt={},baseline=await createExteriorPlanner({...options,receipt:baselineReceipt});
 await assert.rejects(baseline.route(retained.plan.from,retained.plan.bearing),/64-attempt shared connector\/edge search budget exhausted/);
 const failed=baselineReceipt.plans[0];assert.equal(failed.attempts.length,64);
 for(let i=0;i<64;i++)for(const key of ['waypoints','failedGround','failedSweeps'])assert.deepEqual(failed.attempts[i][key],retained.plan.attempts[i][key],`Native attempt ${i}: ${key}`);
 const receipt={},planner=await createCornerSafeExteriorPlanner({...options,receipt}),route=await planner.route(retained.plan.from,retained.plan.bearing);
 assert.equal(receipt.maximumSearchAttempts,64);assert.equal(receipt.plans[0].attempts.length,23);assert.equal(receipt.plans[0].status,'passed');
 const checked=await checkExteriorProspectivePath(retained.plan.from,route.waypoints,queries);assert(checked.clear);assert.equal(checked.checkedLegs,12);
 assert.deepEqual(route.prospective,{clear:true,checkedLegs:12,coalesced:true,maxForward:.75});
 assert.equal(route.viewAdvice.selected.visualAcceptance,null,'A safe route must not manufacture visual acceptance');
 assert.equal(route.viewAdvice.selected.blockedSamples,18,'The unresolved original visibility warning remains explicit');
 t.diagnostic(JSON.stringify({originalNativeAttempts:64,originalFailureRetained:true,allOriginalNativePathsAndFailuresMatch:true,newAttempts:23,prospectiveLegs:12,bodyRadius:.27,stoppingEnvelope:.75,blockedViewSamples:18,nativeExecutionAccepted:false,visualAcceptance:null}));
});

test('the exact PR285 phone rear failure survives as a negative control and original adjacency restores a fully checked route within the same budget',async t=>{
 const compressed=await readFile(new URL('./staged-landmark-exterior-phone-native-fixture.json.gz',import.meta.url));
 assert.equal(createHash('sha256').update(compressed).digest('hex'),'4d306087d59dceff3337d70a958c9aac5626d017bc766ed3d2696b93e0382779');
 const expanded=gunzipSync(compressed);assert.equal(createHash('sha256').update(expanded).digest('hex'),'1c6c4e44851da5aa1b22c0724720d5374c8a19fff81e052d4956d5ce5ac09c6d');
 const retained=JSON.parse(expanded);
 assert.equal(retained.native.source,'bbb13ec512cb2d1739c3211b474fcdde13eb0b74');
 assert.equal(retained.native.archiveSha256,'fb073e192084b41d6c74b513110d55638c47cba8f44e38b69ced6ee98d39fe9c');
 assert.equal(retained.native.reportSha256,'f109926bfa6f2251629eca7c4609644557c1c5a30a18c9a7f600814a601e91af');
 assert.equal(retained.historicalView.source,'bb3ba89f02b553d9d1065eed2fc087f0e22e013f');
 assert.equal(retained.historicalView.newNativeObservationRetained,false);
 const source=await readFile(new URL('./staged-landmark-exterior-corner-planner.mjs',import.meta.url),'utf8');
 const old=source.slice(source.indexOf('export async function createCornerSafeExteriorPlanner')).trimEnd().replace(cornerState,'').replace(cornerFallback,'').replace('if(conservativeCorners&&ox','if(ox');
 // Removing only the new fallback must recover the exact published C constructor.
 assert.equal(createHash('sha256').update(old).digest('hex'),'90ed708dc8e713de1e52b761df31c4c6310f4a4e743aa844a2a5ddbcc07d60c8');
 const helpers=source.slice(source.indexOf('const angle='),source.indexOf('\n\n',source.indexOf('const angle=')));
 // Reconstruct the actual cached edge state before rear planning. The original
 // report did not retain the changing full observations for both earlier views,
 // so this test does not pretend that one historical observation replays them.
 const {bounds,camera}=retained,center={x:bounds.center[0],z:bounds.center[2]};
 const radius=Math.hypot(...bounds.max.map((n,i)=>n-bounds.min[i]))/2,halfV=camera.fov*Math.PI/360,halfH=Math.atan(Math.tan(halfV)*camera.aspect);
 const range=radius/Math.sin(Math.min(halfV,halfH))*1.22+60,width=Math.ceil(range)+1;
 const index=p=>{const x=(p.x-center.x+range)/2,z=(p.z-center.z+range)/2;assert(Math.abs(x-Math.round(x))<1e-8&&Math.abs(z-Math.round(z))<1e-8);return Math.round(x)+Math.round(z)*width;};
 const edge=(a,b)=>a<b?a+':'+b:b+':'+a,priorBlocked=new Set();
 for(const plan of retained.plans.slice(0,2))for(const attempt of plan.attempts){
  for(const g of attempt.failedGround)priorBlocked.add(g.edge);
  for(const sweep of attempt.failedSweeps)priorBlocked.add(edge(index(sweep.from),index(sweep.to)));
  for(const p of attempt.failedProspective)priorBlocked.add(edge(index(p.leg.from),index(p.leg.waypoint)));
  if(attempt.uncoalesced&&!attempt.uncoalesced.clear){const n=attempt.uncoalesced.waypointIndex;assert(n>0);priorBlocked.add(edge(index(attempt.waypoints[n-1]),index(attempt.waypoints[n])));}
 }
 assert.equal(priorBlocked.size,6);
 const withNativeState=constructor=>{
  assert.equal(constructor.split('const blocked=new Set(),').length,2);
  // Only the private Set's initial state is injected for this regression. All
  // query results, neighbor operations, budgets and acceptance checks execute.
  const seeded=constructor.replace('const blocked=new Set(),','const blocked=new Set(nativeBlockedEdges),').replace('export async function','async function');
  return Function('assert','prepareExteriorLegs','checkExteriorProspectivePath','partiallyCoalesceExteriorPath','createExteriorViewScorer','nativeBlockedEdges',helpers+'\nreturn ('+seeded+');')(assert,prepareExteriorLegs,checkExteriorProspectivePath,partiallyCoalesceExteriorPath,createExteriorViewScorer,[...priorBlocked]);
 };
 const previous=withNativeState(old),current=withNativeState(source.slice(source.indexOf('export async function createCornerSafeExteriorPlanner')).trimEnd());
 const map=JSON.parse(await readFile(new URL('../public/belle/map.json',import.meta.url),'utf8'));
 alignScottMap(map);prepareCoastGuardMap(map);
 for(const p of activityLandmarks())if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 for(const p of playgroundLandmarks)if(!map.landmarks.some(l=>l.id===p.id))map.landmarks.push(p);
 const {terrain,solids,boulderCount}=await originalExteriorTerrain(map);assert.equal(solids.length,6085);assert.equal(boulderCount,90);
 const queries={queryGround:points=>readStagedRouteGround(terrain,points),querySweeps:segments=>readStagedRouteSweeps(terrain,segments)};
 const options={bounds:retained.bounds,camera:retained.camera,layout:'phone',...queries,queryViewBounds:()=>retained.viewObstructions};
 const normalized=value=>JSON.parse(JSON.stringify(value));
 const oldReceipt={},oldPlanner=await previous({...options,receipt:oldReceipt});
 const failed=retained.plans[2];await assert.rejects(oldPlanner.route(failed.from,failed.bearing,retained.oppositeBearing),/64-attempt shared connector\/edge search budget exhausted/);
 assert.deepEqual(normalized(oldReceipt.plans[0]),failed,'The entire failed native rear plan must remain reproducible');
 const receipt={},planner=await current({...options,receipt});
 const route=await planner.route(failed.from,failed.bearing,retained.oppositeBearing),repaired=receipt.plans[0];
 assert.equal(receipt.maximumSearchAttempts,64);assert.equal(repaired.attempts.length,37);assert.equal(repaired.status,'passed');
 for(let i=0;i<14;i++){
  const {cornerFallback:ignored,...attempt}=repaired.attempts[i];
  assert.deepEqual(normalized(attempt),failed.attempts[i],'Native rejected attempt '+i+' changed');
 }
 const fallbacks=repaired.attempts.filter(a=>a.cornerFallback);assert.equal(fallbacks.length,1);assert.equal(fallbacks[0].attempt,13);
 assert.deepEqual(fallbacks[0].cornerFallback,{nextAttempt:14,blockedEdges:55});
 assert.deepEqual(repaired.attempts.map(a=>a.attempt),Array.from({length:37},(_,i)=>i),'The fallback must not reset or extend the shared budget');
 assert.equal(repaired.connectorChanges.length,0,'The fallback must reuse the actual checked connector');
 const checked=await checkExteriorProspectivePath(failed.from,route.waypoints,queries);assert(checked.clear);assert.equal(checked.checkedLegs,106);
 assert.deepEqual(route.prospective,{clear:true,checkedLegs:106,coalesced:true,maxForward:.75});
 assert.equal(route.viewAdvice.selected.visualAcceptance,null);assert.equal(route.viewAdvice.oppositeBearing,retained.oppositeBearing);
 t.diagnostic(JSON.stringify({entireNativeRearFailureReproduced:true,nativeAttempts:64,priorNativeRejectedEdges:6,priorViewSequencesReplayed:false,fallbackAfterAttempt:13,blockedEdgesPreserved:55,repairedAttempts:37,maximumAttempts:64,prospectiveLegs:106,bodyRadius:.27,maxForward:.75,newNativeViewObservationRetained:false,nativeExecutionAccepted:false,visualAcceptance:null}));
});

test('sub-grid body obstacles still fail closed after adding the conservative topology guard',async()=>{
 const receipt={},planner=await createCornerSafeExteriorPlanner({bounds:{min:[-1,0,-1],max:[1,2,1],center:[0,1,0]},camera:{fov:60,aspect:1.6},layout:'desktop',receipt,
  queryGround:points=>points.map(p=>({...p,height:2,walkable:Math.abs(p.x-2.17)>.3,planningClearance:Math.abs(p.x-2.17)>.3?.7:0})),querySweeps:segments=>segments.map(()=>({clear:true,samples:[]}))});
 await assert.rejects(planner.route({x:-5,z:0},Math.PI/2),/No connected|could not pass/);
 assert.equal(receipt.maximumSearchAttempts,64);assert(receipt.plans[0].attempts.length<=64);assert.equal(receipt.plans[0].selected,null);
 assert(receipt.plans[0].attempts.filter(a=>a.cornerFallback).length<=1,'Only one adjacency fallback is permitted per route');
 assert(receipt.plans[0].attempts.some(a=>a.failedGround.length>0),'The retained sub-grid obstruction must be recorded');
});

test('incomplete original observations and body-query failures propagate without substituted results',async()=>{
 const options={bounds:{min:[-1,0,-1],max:[1,2,1],center:[0,1,0]},camera:{fov:60,aspect:1.6},layout:'desktop'};
 const ground=points=>points.map(p=>({...p,height:2,walkable:true,planningClearance:2.25}));
 await assert.rejects(createCornerSafeExteriorPlanner({...options,queryGround:()=>[],querySweeps:()=>[]}),/Incomplete original terrain receipt/);
 const failure=new Error('retained native body-query failure'),planner=await createCornerSafeExteriorPlanner({...options,queryGround:ground,querySweeps:()=>{throw failure;}});
 await assert.rejects(planner.route({x:-5,z:0},Math.PI/2),e=>e===failure);
});
