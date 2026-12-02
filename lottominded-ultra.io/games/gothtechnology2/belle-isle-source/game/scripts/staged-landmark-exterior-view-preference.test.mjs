import test from 'node:test';
import assert from 'node:assert/strict';
import {projectStopTest,projectFewTurnTest,projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {matchesConservatoryViewBounds,conservatoryViewPreference,preferConservatoryViewCandidates} from './staged-landmark-exterior-view-preference.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=name=>readFile(new URL(name,import.meta.url),'utf8');
const once=(text,from,to='')=>{assert.equal(text.split(from).length,2,'Exactly one declared change');return text.replace(from,to);};
const projection={"basePlannerSha256":"92d3a3c56f5e0918cd1867b03deaad1734daaea7e0af9af15420955996094e09","candidatePlannerSha256":"5e72fe0fb8e65ae99cdf6baa10d2537b29c36642c9e4228897698511b2f63fc1","addition":"import {matchesConservatoryViewBounds,preferConservatoryViewCandidates} from './staged-landmark-exterior-view-preference.mjs';\n","dispatchBefore":" if(layout!=='phone')return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});\n","dispatchAfter":" if(layout!=='phone'&&(!queryViewBounds||!matchesConservatoryViewBounds(bounds)))return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});\n","hook":"  const viewPreference=preferConservatoryViewCandidates(candidates,points,observation,layout,bearing);\n  if(viewPreference)planReceipt.viewPreference=viewPreference;\n","fallback":"","driverBefore":"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\n","driverAfter":"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\n","stopTestProjection":" const viewPlannerImport=\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\\n\";assert.equal(projected.split(viewPlannerImport).length,2);\n projected=projected.replace(viewPlannerImport,\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\\n\");\n","stopTestFooter":"\n// Register the separate reviewed-view contracts in the unchanged CI runner.\nawait import('./staged-landmark-exterior-view-preference.test.mjs');\n","stopTestBaseSha256":"0da5113a6649d35232a48db7f00b362a016f885c3cd660e5669e4cf5d8ca8393","fewTestBaseSha256":"fa65c48e8bc8f8b61f10767d189df8bb3e00205218f6c633d7fa014af5e2a92a","fewTestBefore1":" const driver=await read('./staged-landmark-exterior-proof.mjs');\n","fewTestAfter1":" let driver=await read('./staged-landmark-exterior-proof.mjs');\n const viewImport=afterImport.replace('exterior-few-turn-planner','exterior-view-planner');\n driver=replaceOnce(driver,viewImport,afterImport);\n","fewTestBefore2":" const stopTests=await read('./staged-landmark-exterior-stop-planning.test.mjs');\n","fewTestAfter2":" let stopTests=await read('./staged-landmark-exterior-stop-planning.test.mjs');\n const viewProjection=\" const viewPlannerImport=\\\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-view-planner.mjs';\\\\n\\\";assert.equal(projected.split(viewPlannerImport).length,2);\\n projected=projected.replace(viewPlannerImport,\\\"import {createCornerSafeExteriorPlanner as createStopSafeExteriorPlanner} from './staged-landmark-exterior-few-turn-planner.mjs';\\\\n\\\");\\n\";\n const viewFooter=\"\\n// Register the separate reviewed-view contracts in the unchanged CI runner.\\nawait import('./staged-landmark-exterior-view-preference.test.mjs');\\n\";\n stopTests=replaceOnce(replaceOnce(stopTests,viewFooter,''),viewProjection,'');\n","searchImport":"import {searchNonpruningFewTurnExteriorGrid} from './staged-landmark-exterior-view-grid-search.mjs';\n","searchBefore":"   const {parent,queue}=searchFewTurnExteriorGrid({points,width,first,ground,blocked,conservativeCorners});\n","searchAfter":"   const search=viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;\n   const {parent,queue}=search({points,width,first,ground,blocked,conservativeCorners});\n","objectiveImports":"import {searchObjectiveExteriorGrid} from './staged-landmark-exterior-route-objective.mjs';\nimport {phoneExteriorRouteObjective} from './staged-landmark-exterior-route-policy.mjs';\n","objectiveHook":"  const routeObjective=phoneExteriorRouteObjective(observation,layout,bearing);\n  if(routeObjective)planReceipt.routeObjective={priority:routeObjective,scope:'Path ordering only within the original shortest-depth graph; all physical and native gates retained'};\n","objectiveSearchBefore":"   const search=viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;\n   const {parent,queue}=search({points,width,first,ground,blocked,conservativeCorners});\n","objectiveSearchAfter":"   const options={points,width,first,ground,blocked,conservativeCorners};\n   const search=viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;\n   const result=routeObjective?searchObjectiveExteriorGrid(options,routeObjective):search(options);\n   const {parent,queue,pathTo}=result;\n","objectivePathBefore":"   const indices=[goal.i];while(indices.at(-1)!==first)indices.push(parent[indices.at(-1)]);indices.reverse();\n","objectivePathAfter":"   const indices=pathTo?pathTo(goal.i):[goal.i];\n   if(!pathTo){while(indices.at(-1)!==first)indices.push(parent[indices.at(-1)]);indices.reverse();}\n   if(routeObjective)pathReceipt.routeObjective={...result.stats,selectedTurns:result.minTurns(goal.i),selectedDiagonals:result.minDiagonals(goal.i)};\n","transportPairs":[["import {readStagedRoute} from './staged-landmark-route-transport.mjs';\n",""],[" const queryGround=points=>readStagedRoute(page,'routeGround',points);\n"," const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\n"],[" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\n"," const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\n"]],"stopTransportProjection":" const transportChanges=[[\"import {readStagedRoute} from './staged-landmark-route-transport.mjs';\\n\",\"\"],[\" const queryGround=points=>readStagedRoute(page,'routeGround',points);\\n\",\" const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\\n\"],[\" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\\n\",\" const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\\n\"]];\n for(const [from,to]of transportChanges){assert.equal(projected.split(from).length,2);projected=projected.replace(from,to);}\n","stopTransportFooter":"\n// Register the independently lossless original-producer transport contracts.\nawait import('./staged-landmark-route-transport.test.mjs');\n","fewTransportDriver":" const transportChanges=[[\"import {readStagedRoute} from './staged-landmark-route-transport.mjs';\\n\",\"\"],[\" const queryGround=points=>readStagedRoute(page,'routeGround',points);\\n\",\" const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\\n\"],[\" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\\n\",\" const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\\n\"]];\n for(const [from,to]of transportChanges)driver=replaceOnce(driver,from,to);\n","fewTransportStop":" const transportProjection=\" const transportChanges=[[\\\"import {readStagedRoute} from './staged-landmark-route-transport.mjs';\\\\n\\\",\\\"\\\"],[\\\" const queryGround=points=>readStagedRoute(page,'routeGround',points);\\\\n\\\",\\\" const queryGround=points=>page.evaluate(points=>window.__stagedLandmarkProof.routeGround(points),points);\\\\n\\\"],[\\\" const querySweeps=segments=>readStagedRoute(page,'routeSweeps',segments);\\\\n\\\",\\\" const querySweeps=segments=>page.evaluate(segments=>window.__stagedLandmarkProof.routeSweeps(segments),segments);\\\\n\\\"]];\\n for(const [from,to]of transportChanges){assert.equal(projected.split(from).length,2);projected=projected.replace(from,to);}\\n\";\n const transportFooter=\"\\n// Register the independently lossless original-producer transport contracts.\\nawait import('./staged-landmark-route-transport.test.mjs');\\n\";\n stopTests=replaceOnce(replaceOnce(stopTests,transportFooter,''),transportProjection,'');\n"};

test('selected view planner and executor retain every original C4 byte after only declared ranking, path ordering and transport additions',async()=>{
 const original=await read('./staged-landmark-exterior-few-turn-planner.mjs');assert.equal(hash(original),projection.basePlannerSha256);
 let selected=await read('./staged-landmark-exterior-view-planner.mjs');
 // Reverse only the exact declared framing, dispatch and ranking additions before the unchanged historical C4 projection.
 for(const [before,after] of [["   const search=viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;\n","   const search=desktopAquarium?searchOriginalExteriorGrid:viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;\n"],["  if(viewPreference)planReceipt.viewPreference=viewPreference;\n","  if(viewPreference)planReceipt.viewPreference=viewPreference;\n  if(projected)candidates.sort((a,b)=>(a.view?.blockedSamples??0)-(b.view?.blockedSamples??0)||a.score-b.score);\n"],["   return ground[i].walkable&&d>=viewDistance&&d<=viewDistance+48&&delta<=Math.PI/9&&opposite?[{i,score:d-viewDistance+delta*viewDistance,view:scoreView?scoreView([p.x,ground[i].height+1.55,p.z]):null}]:[];\n","   const origin=[p.x,ground[i].height+1.55,p.z];\n   const distanceOK=projected?d>=viewDistance*.65&&fitsCompleteExteriorBounds(bounds,camera,origin):d>=viewDistance;\n   return ground[i].walkable&&distanceOK&&d<=viewDistance+48&&delta<=Math.PI/9&&opposite?[{i,score:d-viewDistance+delta*viewDistance,view:scoreView?scoreView(origin):null}]:[];\n"],["  const scoreView=observation?createExteriorViewScorer(observation):null;\n","  const scoreView=observation?createExteriorViewScorer(observation):null;\n  const projected=useProjectedExteriorFraming(bounds,observation,layout);\n  if(projected)planReceipt.projectedFraming={minimumDistanceFactor:.65,margin:.90,ranking:'obstruction count, then original distance/angle score; archived preference breaks exact ties only',visualAcceptance:null};\n"],[" if(layout!=='phone'&&(!queryViewBounds||!matchesConservatoryViewBounds(bounds)))return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});\n"," const desktopAquarium=layout==='desktop'&&Boolean(queryViewBounds)&&projectedExteriorSite(bounds)==='107227742';\n if(layout!=='phone'&&(!queryViewBounds||!matchesConservatoryViewBounds(bounds))&&!desktopAquarium)return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});\n"],["import {createExteriorViewScorer} from './staged-landmark-exterior-view-advice.mjs';\n","import {createExteriorViewScorer,fitsCompleteExteriorBounds} from './staged-landmark-exterior-view-advice.mjs';\nimport {projectedExteriorSite,useProjectedExteriorFraming,searchOriginalExteriorGrid} from './staged-landmark-exterior-projected-policy.mjs';\n"]])selected=once(selected,after,before);
 for(const addition of [projection.objectiveImports,projection.objectiveHook])selected=once(selected,addition);
 selected=once(selected,projection.objectiveSearchAfter,projection.objectiveSearchBefore);
 selected=once(selected,projection.objectivePathAfter,projection.objectivePathBefore);
 for(const addition of [projection.addition,projection.hook,projection.searchImport])selected=once(selected,addition);
 selected=once(selected,projection.searchAfter,projection.searchBefore);
 selected=once(selected,projection.dispatchAfter,projection.dispatchBefore);assert.equal(selected,original);
 let driver=projectExteriorAimSource(await read('./staged-landmark-exterior-proof.mjs'));
 for(const [from,to]of projection.transportPairs)driver=once(driver,from,to);
 assert.equal(hash(once(driver,projection.driverAfter,projection.driverBefore)),'05a6704b271cdada4b94195a3614fda0a407c1aa99a4e36ff8e13e0e950701da');
 for(const forbidden of ['attempt<64','maxLateral:.41','d>=viewDistance&&d<=viewDistance+48','delta<=Math.PI/9','Math.PI*.8+Math.atan2(.4,viewDistance)'])assert(original.includes(forbidden));
});
test('the prior stop and few-turn test statements/assertions remain exact after explicit integration lines',async()=>{
 let stop=projectStopTest(await read('./staged-landmark-exterior-stop-planning.test.mjs'));
 stop=once(once(stop,projection.stopTransportProjection),projection.stopTransportFooter);
 stop=once(once(stop,projection.stopTestProjection),projection.stopTestFooter);assert.equal(hash(stop),projection.stopTestBaseSha256);
 let few=projectFewTurnTest(await read('./staged-landmark-exterior-few-turn-planner.test.mjs'));
 few=once(once(few,projection.fewTransportDriver),projection.fewTransportStop);
 few=once(once(few,projection.fewTestAfter1,projection.fewTestBefore1),projection.fewTestAfter2,projection.fewTestBefore2);assert.equal(hash(few),projection.fewTestBaseSha256);
});
const target={min:[1309.7413963424447,2,1134.1169007121584],max:[1355.2156806327953,27.875,1215.9966598702301],center:[1332.47853848762,14.9375,1175.0567802911942]},observation={id:'107310050',target};
const frontBearing=Math.atan2(-Math.cos(.313),Math.sin(.313))+Math.PI/4,angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
test('reviewed phone and desktop pairs remain inside the original distance rings, sectors and opposite buffer',()=>{
 const radius=Math.hypot(...target.max.map((n,i)=>n-target.min[i]))/2;
 for(const [layout,aspect]of [['phone',390/844],['desktop',1280/800]]){
  const viewDistance=radius/Math.sin(Math.min(Math.PI/6,Math.atan(Math.tan(Math.PI/6)*aspect)))*1.22,bearings=[];
  for(const [side,bearing]of [['front',frontBearing],['rear',frontBearing+Math.PI]]){
   const p=conservatoryViewPreference(observation,layout,bearing);assert.equal(p.side,side);assert.equal(p.rankingOnly,true);assert.equal(p.visualAcceptance,null);
   const dx=p.point.x-target.center[0],dz=p.point.z-target.center[2],d=Math.hypot(dx,dz),a=Math.atan2(dx,dz);bearings.push(a);
   assert(d>=viewDistance&&d<=viewDistance+48);assert(Math.abs(angle(a-bearing))<=Math.PI/9);
  }
  assert(Math.abs(angle(bearings[0]-bearings[1]))>=Math.PI*.8+Math.atan2(.4,viewDistance));
 }
});
test('preferences only permute existing legal candidates and retain original scores, ties, points and objects',()=>{
 const desired=conservatoryViewPreference(observation,'phone',frontBearing).point;
 const points=[{x:desired.x-2,z:desired.z},{...desired},{x:desired.x+2,z:desired.z},{x:desired.x+10,z:desired.z}];
 const candidates=[{i:2,view:{blockedSamples:9},score:1},{i:0,view:{blockedSamples:1},score:3},{i:3,view:{blockedSamples:0},score:0},{i:1,view:{blockedSamples:11},score:8}];
 const original=[...candidates],before=structuredClone({points,candidates}),receipt=preferConservatoryViewCandidates(candidates,points,observation,'phone',frontBearing);
 assert.deepEqual(candidates.map(c=>c.i),[1,2,0,3]);assert.equal(receipt.nearestLegalCandidate.distance,0);
 assert.deepEqual(new Set(candidates),new Set(original));for(const row of candidates)assert.equal(row,original.find(c=>c.i===row.i));assert.deepEqual(points,before.points);
 for(const row of candidates)assert.deepEqual(row,before.candidates.find(c=>c.i===row.i));
 receipt.point.x=0;assert.equal(conservatoryViewPreference(observation,'phone',frontBearing).point.x,desired.x);
});
test('an absent preferred point is never inserted or forced and unrelated/changed geometry retains original order',()=>{
 const desired=conservatoryViewPreference(observation,'phone',frontBearing).point,points=[{x:desired.x-4,z:desired.z},{x:desired.x+8,z:desired.z}],candidates=[{i:1},{i:0}];
 const receipt=preferConservatoryViewCandidates(candidates,points,observation,'phone',frontBearing);assert.deepEqual(candidates.map(c=>c.i),[0,1]);assert.equal(receipt.candidateCount,2);assert.equal(receipt.nearestLegalCandidate.distance,4);
 for(const [obs,layout,bearing]of [[{...observation,id:'107227742'},'phone',frontBearing],[{...observation,target:{...target,center:[0,0,0]}},'phone',frontBearing],[observation,'unknown',frontBearing],[observation,'phone',frontBearing+.1],[observation,'phone',NaN]]){
  const values=[{i:1},{i:0}],before=[...values];assert.equal(preferConservatoryViewCandidates(values,points,obs,layout,bearing),null);assert.deepEqual(values,before);
 }
 assert.equal(matchesConservatoryViewBounds(target),true);assert.equal(matchesConservatoryViewBounds({...target,min:target.min.map(n=>n+Number.EPSILON*Math.abs(n))}),false);
});
test('malformed or duplicated camera candidates fail before any selection can replace a legal point',()=>{
 const points=[{x:1,z:2}];for(const candidates of [[{i:0},{i:0}],[{i:-1}],[{i:1}],[{i:NaN}]])assert.throws(()=>preferConservatoryViewCandidates(candidates,points,observation,'phone',frontBearing));
 assert.throws(()=>preferConservatoryViewCandidates([{i:0}],[{x:Infinity,z:0}],observation,'phone',frontBearing));
});

// Independently verify preferred-desktop ordering without changing physical checks.
await import('./staged-landmark-exterior-view-grid-search.test.mjs');

// Qualify the separate shortest-depth objectives and explicit observed-site policy.
await import('./staged-landmark-exterior-route-objective.test.mjs');
await import('./staged-landmark-exterior-route-policy.test.mjs');

test('missing own coordinates in sparse or inherited bound arrays never qualify a reviewed view',()=>{
 for(const key of ['min','max','center'])for(const inherited of [false,true]){
  const changed=structuredClone(observation),values=new Array(3);
  if(inherited)Object.setPrototypeOf(values,Object.assign(Object.create(Array.prototype),{0:target[key][0],1:target[key][1],2:target[key][2]}));
  changed.target[key]=values;
  assert.equal(matchesConservatoryViewBounds(changed.target),false);
  assert.equal(conservatoryViewPreference(changed,'phone',frontBearing),null);
 }
});

// Exercise the actual selected planner, not just its projection predicate.
import {createCornerSafeExteriorPlanner as selectedPlanner} from './staged-landmark-exterior-view-planner.mjs';
import {projectedExteriorSite,useProjectedExteriorFraming,searchOriginalExteriorGrid} from './staged-landmark-exterior-projected-policy.mjs';
import {fitsCompleteExteriorBounds} from './staged-landmark-exterior-view-advice.mjs';
import {readStagedRouteGround,readStagedRouteSweeps} from '../src/belle/stagedLandmarkGroundFit.ts';
const framingAquarium={"min":[1345.4098449882,2,1127.7273441438022],"max":[1382.1501550118,11.822516441345215,1205.8886281462787],"center":[1363.78,6.911258220672607,1166.8079861450406]};
const framingConservatory={"min":[1309.7413963424447,2,1134.1169007121584],"max":[1355.2156806327953,27.875,1215.9966598702301],"center":[1332.47853848762,14.9375,1175.0567802911942]};
const framingRestoredConservatory={min:[1309.7413963424447,2,1133.611130351419],max:[1356.4806396512674,27.899999618530273,1215.1227850131181],center:[1333.111017996856,14.949999809265137,1174.3669576822685]};
const framingSites=[
 ['107227742',framingAquarium,-2.828592653589793+Math.PI/4],
 ['107310050',framingConservatory,frontBearing],
 ['107310050',framingRestoredConservatory,frontBearing,' restored curved model'],
];
test('original desktop Aquarium BFS body and every parent/discovery result remain exact',async()=>{
 const original=await read('./staged-landmark-exterior-stop-planner.mjs');
 const begin=original.indexOf("   const parent=new Int32Array(points.length).fill(-1),queue=[first];parent[first]=first;"),end=original.indexOf("   pathReceipt.connectedCells=queue.length;",begin);
 assert(begin>=0&&end>begin);
 const body=original.slice(begin,end),helper=await read('./staged-landmark-exterior-projected-policy.mjs');
 assert(helper.includes(body+' return {parent,queue};\n}'),'Exact frozen original BFS body');
 const baseline=Function('points','width','first','ground','blocked','conservativeCorners',"const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;\n"+body+'return {parent,queue};');
 const points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)}));
 for(let mask=0;mask<256;mask++)for(const conservativeCorners of [false,true])for(const reject of [false,true]){
  const first=4,ground=points.map((_,i)=>({walkable:i===first||Boolean(mask&(1<<(i<first?i:i-1)))})),blocked=new Set(reject?['0:1','1:4','4:8']:[]);
  const options={points,width:3,first,ground,blocked,conservativeCorners};
  const a=searchOriginalExteriorGrid(options),b=baseline(points,3,first,ground,blocked,conservativeCorners);
  assert.deepEqual(a.parent,b.parent);assert.deepEqual(a.queue,b.queue);
 }
});
for(const [id,bounds,front,variant=''] of framingSites)for(const [layout,aspect] of [['desktop',1.6],['phone',390/844]])for(const [side,bearing] of [['front',front],['rear',front+Math.PI]]){
 test('selected '+id+variant+' '+layout+' '+side+' chooses closer framed viewpoint without changing native planning safeguards',async()=>{
  const camera={fov:60,aspect},observation={id,target:bounds,boxes:[],unsupported:[],selectedLevels:[],scope:'synthetic flat-terrain planner test, not native evidence'};
  const radius=Math.hypot(...bounds.max.map((n,i)=>n-bounds.min[i]))/2,viewDistance=radius/Math.sin(Math.min(Math.PI/6,Math.atan(Math.tan(Math.PI/6)*aspect)))*1.22;
  const center={x:bounds.center[0],z:bounds.center[2]},dx=Math.sin(bearing),dz=Math.cos(bearing);
  // Both old and nearer candidate rings are reachable on a bounded, obstacle-free strip.
  const terrain={height:()=>2,land:(x,z)=>{const u=x-center.x,v=z-center.z,along=u*dx+v*dz;return along>=viewDistance*.58-6&&along<=viewDistance+55&&Math.abs(u*dz-v*dx)<=viewDistance*.4+8;},obstructed:()=>false,raycastObstacle:()=>null};
  const requests=[],queryGround=points=>readStagedRouteGround(terrain,points),querySweeps=segments=>{requests.push(...segments);return readStagedRouteSweeps(terrain,segments);};
  const receipt={},start={x:center.x+dx*(viewDistance+4),z:center.z+dz*(viewDistance+4)};
  const plan=await selectedPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds:async()=>observation,receipt});
  const opposite=side==='rear'?front:null,route=await plan.route(start,bearing,opposite);
  const d=Math.hypot(route.endpoint.x-center.x,route.endpoint.z-center.z),actual=Math.atan2(route.endpoint.x-center.x,route.endpoint.z-center.z);
  assert(receipt.plans[0].projectedFraming,'Actual selected planner must enable the reviewed projection policy');
  assert(d>=viewDistance*.65&&d<viewDistance,'A genuinely nearer candidate must win on clear synthetic terrain');
  assert(fitsCompleteExteriorBounds(bounds,camera,[route.endpoint.x,3.55,route.endpoint.z]));
  assert(Math.abs(angle(actual-bearing))<=Math.PI/9);
  if(opposite!==null)assert(Math.abs(angle(actual-opposite))>=Math.PI*.8+Math.atan2(.4,viewDistance));
  assert.equal(receipt.maximumSearchAttempts,64);assert(receipt.plans[0].attempts.length<=64);
  assert(route.prospective.clear);assert.equal(route.prospective.maxForward,.75);
  assert.equal(route.viewAdvice.selected.visualAcceptance,null);assert(requests.some(s=>s.maxForward===.75));assert(requests.some(s=>s.maxForward===0));
  if(layout==='desktop'&&id==='107227742')assert.equal(receipt.plans[0].routeObjective,undefined);
 });
}
test('projected distance is fail-closed for unknown/mismatched observations and layouts',()=>{
 for(const [id,bounds] of framingSites){
  const observation={id,target:bounds};
  assert.equal(projectedExteriorSite(bounds),id);
  assert.equal(useProjectedExteriorFraming(bounds,observation,'desktop'),true);
  assert.equal(useProjectedExteriorFraming(bounds,observation,'phone'),true);
  assert.equal(useProjectedExteriorFraming(bounds,{...observation,id:'other'},'desktop'),false);
  assert.equal(useProjectedExteriorFraming(bounds,{...observation,target:{...bounds,center:[0,0,0]}},'phone'),false);
  assert.equal(useProjectedExteriorFraming(bounds,null,'desktop'),false);
  assert.equal(useProjectedExteriorFraming(bounds,observation,'unknown'),false);
 }
});
test('actual selected desktop Aquarium planner rejects every obstructed original connector',async()=>{
 const bounds=framingAquarium,id='107227742',camera={fov:60,aspect:1.6},terrain={height:()=>2,land:()=>true,obstructed:()=>false,raycastObstacle:(origin,direction,length)=>length===0?null:0};
 const receipt={},plan=await selectedPlanner({bounds,camera,layout:'desktop',queryGround:points=>readStagedRouteGround(terrain,points),querySweeps:segments=>readStagedRouteSweeps(terrain,segments),queryViewBounds:async()=>({id,target:bounds,boxes:[]}),receipt});
 await assert.rejects(()=>plan.route({x:bounds.center[0]-100,z:bounds.center[2]},-Math.PI/2),/no walkable original-terrain connector/);
 assert.equal(receipt.plans[0].status,'failed');assert(receipt.plans[0].connectors.some(c=>c.originalSweep?.clear===false));assert.equal(receipt.plans[0].selected,null);
});
