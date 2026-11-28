import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createExteriorPlanner,checkExteriorProspectivePath} from './staged-landmark-exterior-proof.mjs';
import {createCornerSafeExteriorPlanner} from './staged-landmark-exterior-corner-planner.mjs';
import {originalExteriorTerrain} from './staged-landmark-original-solids.test-support.mjs';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
import {alignScottMap} from '../src/belle/fountainLayout.ts';
import {prepareCoastGuardMap} from '../src/belle/coastGuard.ts';
import {activityLandmarks} from '../src/belle/activitiesPlan.ts';
import {playgroundLandmarks} from '../src/belle/playgrounds.ts';

test('the new constructor differs from the frozen original only by its name and conservative corner rule',async()=>{
 const original=await readFile(new URL('./staged-landmark-exterior-proof.mjs',import.meta.url),'utf8'),candidate=await readFile(new URL('./staged-landmark-exterior-corner-planner.mjs',import.meta.url),'utf8');
 const from=original.indexOf('export async function createExteriorPlanner'),to=original.indexOf('\n/** The original entrance turn helper',from);
 const oldNeighbours='    const neighbours=[];for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width)neighbours.push(current+ox+oz*width);';
 const newNeighbours=`    const neighbours=[];for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width){
     // A diagonal must not cut a corner already rejected by original terrain.
     // Keep the unchanged edge, body and stopping checks for every offered path.
     if(ox&&oz&&(!ground[current+ox].walkable||!ground[current+oz*width].walkable))continue;
     neighbours.push(current+ox+oz*width);
    }`;
 assert.equal(candidate.split(newNeighbours).length,2);
 const normalized=candidate.slice(candidate.indexOf('export async function createCornerSafeExteriorPlanner')).trimEnd().replace('createCornerSafeExteriorPlanner','createExteriorPlanner').replace(newNeighbours,oldNeighbours);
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

test('sub-grid body obstacles still fail closed after adding the conservative topology guard',async()=>{
 const receipt={},planner=await createCornerSafeExteriorPlanner({bounds:{min:[-1,0,-1],max:[1,2,1],center:[0,1,0]},camera:{fov:60,aspect:1.6},layout:'desktop',receipt,
  queryGround:points=>points.map(p=>({...p,height:2,walkable:Math.abs(p.x-2.17)>.3,planningClearance:Math.abs(p.x-2.17)>.3?.7:0})),querySweeps:segments=>segments.map(()=>({clear:true,samples:[]}))});
 await assert.rejects(planner.route({x:-5,z:0},Math.PI/2),/No connected|could not pass/);
 assert.equal(receipt.maximumSearchAttempts,64);assert(receipt.plans[0].attempts.length<=64);assert.equal(receipt.plans[0].selected,null);
 assert(receipt.plans[0].attempts.some(a=>a.failedGround.length>0),'The retained sub-grid obstruction must be recorded');
});

test('incomplete original observations and body-query failures propagate without substituted results',async()=>{
 const options={bounds:{min:[-1,0,-1],max:[1,2,1],center:[0,1,0]},camera:{fov:60,aspect:1.6},layout:'desktop'};
 const ground=points=>points.map(p=>({...p,height:2,walkable:true,planningClearance:2.25}));
 await assert.rejects(createCornerSafeExteriorPlanner({...options,queryGround:()=>[],querySweeps:()=>[]}),/Incomplete original terrain receipt/);
 const failure=new Error('retained native body-query failure'),planner=await createCornerSafeExteriorPlanner({...options,queryGround:ground,querySweeps:()=>{throw failure;}});
 await assert.rejects(planner.route({x:-5,z:0},Math.PI/2),e=>e===failure);
});
