import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const repository=resolve(import.meta.dirname,'../../..');
export const gamePrefix='lottominded-ultra.io/games/gothtechnology2/belle-isle-source/game';
export const game=resolve(repository,gamePrefix);
export const baseSource='f2bbbe6945b0a3cdb8f6d68d7cf490cc1bc45576';
export const baseTree='a5cfdf89e7f061b18b7f457f61f58e3896e9f81b';
export const fixtureSha256='887aa0422ac718e753e571ab5e98ea465c1217ca0c2f76b7ca722f3d8c0f6d76';
export const reportSha256='0ec62f7b69cc50b82b4ca1cfd0ca3b47bb6f7410ead4b0668b856f14dc9c1c4a';
export const sha256=value=>createHash('sha256').update(value).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:repository,encoding:'utf8'}).trim();
const load=path=>import(pathToFileURL(resolve(game,path)));
export const originalPins=Object.freeze({
 '.github/workflows/belle-staged-architecture-native.yml':'34ff5c3175aafdff5d1eb7d28e9612f26766d283',
 [gamePrefix+'/src']:'5d77dd6da044dcfb3bf9cc6f0a0feb34c67261d3',
 [gamePrefix+'/public']:'b2c4bee8839956ffe2148ccca560d33051dc8cf1',
 'lottominded-ultra.io/games/gothtechnology2/package-lock.json':'ec14f2b0c173dc030eda273c4e206b2649712552',
 [gamePrefix+'/package-lock.json']:'5ef4effc86aaa257620ab2c8d60d47b6c85965e4',
 [gamePrefix+'/scripts/staged-landmark-walk-proof.mjs']:'e207b22c27ea5dfd9a37fecc31caa3b22430ab04',
 [gamePrefix+'/scripts/staged-landmark-exterior-proof.mjs']:'83244e31deb28c17e5eb3b0f39f2de86e70aaa53',
 [gamePrefix+'/scripts/staged-landmark-exterior-stop-checks.mjs']:'5f655c7a4d90c135dea0d2f9a7c909639aa8c320',
 [gamePrefix+'/scripts/staged-landmark-original-solids.test-support.mjs']:'da7b0b836f845c347290d5086427f1ac077f53c1',
});

export function verifyOriginalSource(expectedHead){
 const head=git('rev-parse','HEAD');if(expectedHead)assert.equal(head,expectedHead,'Diagnostic checkout is not the requested source');
 const pins=Object.entries(originalPins).map(([path,expected])=>{const actual=git('rev-parse',head+':'+path);assert.equal(actual,expected,'Original source changed: '+path);return{path,gitObject:actual};});
 assert.equal(git('diff','--name-only','HEAD','--',...Object.keys(originalPins)),'','Original tracked source has working changes');
 return{head,tree:git('rev-parse','HEAD^{tree}'),baseSource,baseTree,pins};
}

export function assertExactResult(actual,expected){
 assert.deepEqual(actual,expected,'Complete original field, array order or scalar changed');
 const forward=new WeakMap(),reverse=new WeakMap(),pending=[[expected,actual]];
 while(pending.length){
  const [before,after]=pending.pop();if(before===null||typeof before!=='object')continue;
  if(forward.has(before)){assert.equal(forward.get(before),after,'Original shared ownership changed');continue;}
  assert(!reverse.has(after),'Independent original result objects became aliased');forward.set(before,after);reverse.set(after,before);
  const keys=Object.keys(before);assert.deepEqual(Object.keys(after),keys,'Original property order changed');for(const key of keys)pending.push([before[key],after[key]]);
 }
}

export async function readFixture(){
 const bytes=await readFile(new URL('./c4-phone-route-fixture.json.gz',import.meta.url));assert.equal(sha256(bytes),fixtureSha256);
 const fixture=JSON.parse(gunzipSync(bytes));assert.equal(fixture.source,baseSource);assert.equal(fixture.sourceTree,baseTree);assert.equal(fixture.originalReportSha256,reportSha256);assert.equal(fixture.originalPassed,false);
 return fixture;
}

export async function createWorkloads(){
 const fixture=await readFixture();
 const [{originalExteriorTerrain},{readStagedRouteGround,readStagedRouteSweeps},{alignScottMap},{prepareCoastGuardMap},{activityLandmarks},{playgroundLandmarks},checks]=await Promise.all([
  load('scripts/staged-landmark-original-solids.test-support.mjs'),load('src/belle/stagedLandmarkGroundFit.ts'),load('src/belle/fountainLayout.ts'),load('src/belle/coastGuard.ts'),load('src/belle/activitiesPlan.ts'),load('src/belle/playgrounds.ts'),load('scripts/staged-landmark-exterior-stop-checks.mjs')]);
 const map=JSON.parse(await readFile(resolve(game,'public/belle/map.json'),'utf8'));alignScottMap(map);prepareCoastGuardMap(map);
 for(const point of [...activityLandmarks(),...playgroundLandmarks])if(!map.landmarks.some(landmark=>landmark.id===point.id))map.landmarks.push(point);
 const world=await originalExteriorTerrain(map);assert.equal(world.solids.length,6085);assert.equal(world.boulderCount,90);
 // The original source also has rock-shaped flight solids that were never
 // registered in the terrain's separate boulder occupancy map. Read the actual
 // reconstructed map rather than treating every `kind: rock` as a boulder.
 const registeredBoulders=[...world.terrain.boulderCells.values()].flat();assert.equal(registeredBoulders.length,world.boulderCount);
 const registeredBoulderIndices=registeredBoulders.map(boulder=>{
  const indices=world.solids.flatMap((solid,i)=>solid.kind==='rock'&&['x','z','bottom','top','radius'].every(key=>Object.is(solid[key],boulder[key]))?[i]:[]);
  assert.equal(indices.length,1,'Original registered boulder has no unique exact ordered solid');return indices[0];
 }).sort((a,b)=>a-b);assert.equal(new Set(registeredBoulderIndices).size,90);
 const workloads=[],segments=fixture.preW.sweeps.map(s=>({from:s.from,to:s.to,maxLateral:s.maxLateral,maxForward:s.maxForward}));
 const nativeRows=readStagedRouteSweeps(world.terrain,segments);assert.deepEqual(JSON.parse(JSON.stringify(nativeRows)),fixture.preW.sweeps,'Reconstruction changed retained native body/stopping receipts');
 workloads.push({name:'native-pre-W-body-and-stop-lanes',method:'routeSweeps',values:segments,result:nativeRows,provenance:{kind:'complete-native-raw-parity',leg:fixture.preW.name}});
 const queries={queryGround:values=>readStagedRouteGround(world.terrain,values),querySweeps:values=>readStagedRouteSweeps(world.terrain,values)},captured=[];
 const points=fixture.selectedGrid.waypoints;
 await checks.prepareExteriorLegs(points.slice(1).map((to,i)=>({from:points[i],to})),{
  queryGround:values=>{const result=queries.queryGround(values);captured.push({method:'routeGround',values,result});return result;},
  querySweeps:values=>{const result=queries.querySweeps(values);captured.push({method:'routeSweeps',values,result});return result;},
 });
 for(const method of ['routeGround','routeSweeps']){
  const selected=captured.filter(w=>w.method===method).sort((a,b)=>b.result.length-a.result.length)[0];assert(selected);
  workloads.push({name:method==='routeGround'?'selected-grid-preparation-ground':'selected-grid-preparation-body-and-stops',...selected,
   provenance:{kind:'original-source-preparation-of-retained-grid',attempts:fixture.selectedGrid.attempts,gridWaypoints:points.length}});
 }
 const {bounds,camera}=fixture.initialGrid,center={x:bounds.center[0],z:bounds.center[2]},radius=Math.hypot(...bounds.max.map((n,i)=>n-bounds.min[i]))/2;
 const halfV=camera.fov*Math.PI/360,halfH=Math.atan(Math.tan(halfV)*camera.aspect),range=radius/Math.sin(Math.min(halfV,halfH))*1.22+60,width=Math.ceil(range)+1;
 assert.equal(fixture.initialGrid.spacing,2);assert.equal(fixture.initialGrid.chunkSize,10000);
 const grid=Array.from({length:Math.min(10000,width*width)},(_,i)=>({x:center.x-range+i%width*2,z:center.z-range+Math.floor(i/width)*2}));
 workloads.push({name:'initial-grid-10000-ground-points',method:'routeGround',values:grid,result:queries.queryGround(grid),provenance:{kind:'original-source-initial-grid-formula',width,spacing:2}});
 return{fixture,world:{solids:world.solids.length,boulders:world.boulderCount},browserState:{map,solids:world.solids,registeredBoulderIndices},workloads,readStagedRouteGround,readStagedRouteSweeps,terrain:world.terrain};
}
