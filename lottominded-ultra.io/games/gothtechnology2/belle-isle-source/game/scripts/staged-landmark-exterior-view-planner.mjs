import {searchObjectiveExteriorGrid} from './staged-landmark-exterior-route-objective.mjs';
import {phoneExteriorRouteObjective} from './staged-landmark-exterior-route-policy.mjs';
import {searchNonpruningFewTurnExteriorGrid} from './staged-landmark-exterior-view-grid-search.mjs';
import {matchesConservatoryViewBounds,preferConservatoryViewCandidates} from './staged-landmark-exterior-view-preference.mjs';
/** Phone route search: preserve C3 checks while preferring fewer equal-depth turns. */
/** Conservative route-search variant. The original constructor is retained as
 * a frozen reference. All original terrain, body, stopping, connector, view and
 * 64-attempt gates are identical. Known corner cuts are avoided first; only a
 * disconnected search can restore original adjacency on the next attempt. */
import assert from 'node:assert/strict';
import {searchFewTurnExteriorGrid} from './staged-landmark-exterior-grid-search.mjs';
import {createCornerSafeExteriorPlanner as originalStopPlanner} from './staged-landmark-exterior-stop-planner.mjs';
import {prepareExteriorLegs,checkExteriorProspectivePath,partiallyCoalesceExteriorPath} from './staged-landmark-exterior-stop-checks.mjs';
import {createExteriorViewScorer,fitsCompleteExteriorBounds} from './staged-landmark-exterior-view-advice.mjs';
import {projectedExteriorSite,useProjectedExteriorFraming,searchOriginalExteriorGrid} from './staged-landmark-exterior-projected-policy.mjs';

const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
const linePoints=(a,b)=>{const count=Math.max(1,Math.ceil(distance(a,b)/.5));return Array.from({length:count+1},(_,i)=>({x:a.x+(b.x-a.x)*i/count,z:a.z+(b.z-a.z)*i/count}));};

export async function createCornerSafeExteriorPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt={}}){
 const desktopAquarium=layout==='desktop'&&Boolean(queryViewBounds)&&projectedExteriorSite(bounds)==='107227742';
 if(layout!=='phone'&&(!queryViewBounds||!matchesConservatoryViewBounds(bounds))&&!desktopAquarium)return originalStopPlanner({bounds,camera,layout,queryGround,querySweeps,queryViewBounds,receipt});
 const center={x:bounds.center[0],z:bounds.center[2]},radius=Math.hypot(...bounds.max.map((n,i)=>n-bounds.min[i]))/2;
 const halfV=camera.fov*Math.PI/360,halfH=Math.atan(Math.tan(halfV)*camera.aspect);
 const viewDistance=radius/Math.sin(Math.min(halfV,halfH))*1.22,range=viewDistance+60,spacing=2,width=Math.ceil(range*2/spacing)+1;
 assert(width*width<=200000,'Exterior terrain query exceeds its bounded area');
 const points=Array.from({length:width*width},(_,i)=>({x:center.x-range+i%width*spacing,z:center.z-range+Math.floor(i/width)*spacing}));
 async function query(values){const rows=[];for(let i=0;i<values.length;i+=10000)rows.push(...await queryGround(values.slice(i,i+10000)));assert.equal(rows.length,values.length,'Incomplete original terrain receipt');return rows;}
 assert.equal(typeof querySweeps,'function','Original native body sweeps are required');
 const blocked=new Set(),rejectedSweeps=[],rejectedProspectivePaths=[];let checkedEdges=0;
 Object.assign(receipt,{layout,viewDistance,spacing,maximumSearchAttempts:64,plans:[],rejectedSweeps,rejectedProspectivePaths});
 const ground=await query(points);
 async function sweeps(segments){const rows=[];for(let i=0;i<segments.length;i+=2000)rows.push(...await querySweeps(segments.slice(i,i+2000)));assert.equal(rows.length,segments.length,'Incomplete original body-sweep receipt');return rows;}
 async function route(start,bearing,oppositeBearing=null){
  let conservativeCorners=true;
  const planReceipt={from:{...start},bearing,status:'planning',connectors:[],connectorChanges:[],attempts:[],selected:null,error:null};receipt.plans.push(planReceipt);
  try{
  const starts=points.map((p,i)=>({i,d:distance(start,p)})).filter(v=>ground[v.i].walkable&&v.d<=12).sort((a,b)=>a.d-b.d);
  let nextStart=0,lastDisconnection;
  async function nextConnector(){
  for(;nextStart<starts.length;){
   const candidate=starts[nextStart++];
   const connectorGround=await query(linePoints(start,points[candidate.i]));
   const connector={from:start,to:points[candidate.i],groundClear:connectorGround.every(p=>p.walkable),failedGround:connectorGround.filter(p=>!p.walkable),originalSweep:null,prospective:null};planReceipt.connectors.push(connector);
   if(!connector.groundClear)continue;
   if(candidate.d>=1e-6){connector.originalSweep=(await sweeps([{from:start,to:points[candidate.i],maxLateral:.41}]))[0];if(!connector.originalSweep.clear)continue;}
   const checked=await checkExteriorProspectivePath(start,[points[candidate.i]],{queryGround:query,querySweeps:sweeps});
   connector.prospective=checked;
   if(checked.clear)return candidate.i;
   rejectedProspectivePaths.push({kind:'connector',from:start,waypoints:[points[candidate.i]],...checked});
  }
  return -1;
  }
  let first=await nextConnector();
  assert(first>=0,'The actual actor has no walkable original-terrain connector');
  const observation=queryViewBounds?await queryViewBounds():null;
  if(queryViewBounds)assert(observation,'Missing actual loaded view bounds');
  const scoreView=observation?createExteriorViewScorer(observation):null;
  const projected=useProjectedExteriorFraming(bounds,observation,layout);
  if(projected)planReceipt.projectedFraming={minimumDistanceFactor:.65,margin:.90,ranking:'obstruction count, then original distance/angle score; archived preference breaks exact ties only',visualAcceptance:null};
  const candidates=points.flatMap((p,i)=>{
   const d=distance(p,center),delta=Math.abs(angle(Math.atan2(p.x-center.x,p.z-center.z)-bearing));
   const opposite=oppositeBearing===null||Math.abs(angle(Math.atan2(p.x-center.x,p.z-center.z)-oppositeBearing))>=Math.PI*.8+Math.atan2(.4,viewDistance);
   const origin=[p.x,ground[i].height+1.55,p.z];
   const distanceOK=projected?d>=viewDistance*.65&&fitsCompleteExteriorBounds(bounds,camera,origin):d>=viewDistance;
   return ground[i].walkable&&distanceOK&&d<=viewDistance+48&&delta<=Math.PI/9&&opposite?[{i,score:d-viewDistance+delta*viewDistance,view:scoreView?scoreView(origin):null}]:[];
  }).sort((a,b)=>(a.view?.blockedSamples??0)-(b.view?.blockedSamples??0)||a.score-b.score);
  const viewPreference=preferConservatoryViewCandidates(candidates,points,observation,layout,bearing);
  if(viewPreference)planReceipt.viewPreference=viewPreference;
  if(projected)candidates.sort((a,b)=>(a.view?.blockedSamples??0)-(b.view?.blockedSamples??0)||a.score-b.score);
  const routeObjective=phoneExteriorRouteObjective(observation,layout,bearing);
  if(routeObjective)planReceipt.routeObjective={priority:routeObjective,scope:'Path ordering only within the original shortest-depth graph; all physical and native gates retained'};
  assert(candidates.length,'No dry exterior viewpoint exists in the required direction');
  for(let attempt=0;attempt<64;attempt++){
   const pathReceipt={attempt,connectedCells:0,waypoints:[],failedGround:[],failedSweeps:[],failedProspective:[],coalesced:null,uncoalesced:null};planReceipt.attempts.push(pathReceipt);
   const options={points,width,first,ground,blocked,conservativeCorners};
   const search=desktopAquarium?searchOriginalExteriorGrid:viewPreference&&layout==='desktop'?searchNonpruningFewTurnExteriorGrid:searchFewTurnExteriorGrid;
   const result=routeObjective?searchObjectiveExteriorGrid(options,routeObjective):search(options);
   const {parent,queue,pathTo}=result;
   pathReceipt.connectedCells=queue.length;
   const goal=candidates.find(c=>parent[c.i]>=0);
   if(!goal){
    const reason=`No connected original-terrain route reaches the required exterior direction (${queue.length} connected cells, ${candidates.length} candidate cells, ${blocked.size} rejected edges)`;
    pathReceipt.disconnected=reason;lastDisconnection=reason;
    if(conservativeCorners&&attempt<63){
     conservativeCorners=false;
     pathReceipt.cornerFallback={nextAttempt:attempt+1,blockedEdges:blocked.size};
     continue;
    }
    // Retain the first successful plan unchanged. Only a disconnected search
    // component permits another nearby connector, in the same original order.
    // Its ground, body and complete stopping corridor are checked independently;
    // blocked edges and the single 64-attempt allowance are never reset.
    if(attempt===63)break;
    const next=await nextConnector();assert(next>=0,reason);
    planReceipt.connectorChanges.push({afterAttempt:attempt,from:points[first],to:points[next],reason});
    first=next;continue;
   }
   const indices=pathTo?pathTo(goal.i):[goal.i];
   if(!pathTo){while(indices.at(-1)!==first)indices.push(parent[indices.at(-1)]);indices.reverse();}
   if(routeObjective)pathReceipt.routeObjective={...result.stats,selectedTurns:result.minTurns(goal.i),selectedDiagonals:result.minDiagonals(goal.i)};
   pathReceipt.waypoints=indices.map(i=>points[i]);
   const samples=[],owners=[];
   for(let i=1;i<indices.length;i++)for(const p of linePoints(points[indices[i-1]],points[indices[i]])){samples.push(p);owners.push(edgeKey(indices[i-1],indices[i]));}
   const checked=await query(samples),edgeSweeps=await sweeps(indices.slice(1).map((next,i)=>({from:points[indices[i]],to:points[next],maxLateral:.41})));
   checkedEdges+=indices.length-1;let failed=false;
   for(let i=0;i<checked.length;i++)if(!checked[i].walkable){blocked.add(owners[i]);failed=true;pathReceipt.failedGround.push({edge:owners[i],sample:checked[i]});}
   for(let i=0;i<edgeSweeps.length;i++)if(!edgeSweeps[i].clear){blocked.add(edgeKey(indices[i],indices[i+1]));failed=true;
    const rejected={...edgeSweeps[i],samples:edgeSweeps[i].samples.filter(sample=>!sample.clear)};rejectedSweeps.push(rejected);pathReceipt.failedSweeps.push(rejected);}
   if(failed)continue;
   const prospectiveEdges=await prepareExteriorLegs(indices.slice(1).map((next,i)=>({from:points[indices[i]],to:points[next]})),{queryGround:query,querySweeps:sweeps});
   for(let i=0;i<prospectiveEdges.length;i++)if(!prospectiveEdges[i].clear){
    blocked.add(edgeKey(indices[i],indices[i+1]));failed=true;const rejected={kind:'grid-edge',leg:prospectiveEdges[i]};rejectedProspectivePaths.push(rejected);pathReceipt.failedProspective.push(rejected);
   }
   if(failed)continue;
   const waypoints=[points[first]];
   for(let i=1;i<indices.length-1;i++)if(indices[i]-indices[i-1]!==indices[i+1]-indices[i])waypoints.push(points[indices[i]]);
   waypoints.push(points[indices.at(-1)]);
   let selected=waypoints,prospective=await checkExteriorProspectivePath(start,selected,{queryGround:query,querySweeps:sweeps}),coalesced=true;
   pathReceipt.coalesced={waypoints:selected,...prospective};
   if(!prospective.clear){
    rejectedProspectivePaths.push({kind:'coalesced',from:start,waypoints:selected,...prospective});
    const partial=await partiallyCoalesceExteriorPath(start,indices.map(i=>points[i]),{queryGround:query,querySweeps:sweeps});
    pathReceipt.partial=partial;
    for(const rejected of partial.rejected)rejectedProspectivePaths.push({kind:'partial-coalescing',...rejected});
    if(partial.clear&&partial.waypoints.length<indices.length){selected=partial.waypoints;prospective=partial;coalesced=true;}
    else{
     selected=indices.map(i=>points[i]);coalesced=false;
     prospective=await checkExteriorProspectivePath(start,selected,{queryGround:query,querySweeps:sweeps});
     pathReceipt.uncoalesced={waypoints:selected,...prospective};
     if(!prospective.clear){
      rejectedProspectivePaths.push({kind:'uncoalesced',from:start,waypoints:selected,...prospective});
      assert(prospective.waypointIndex>0,'The checked original-terrain connector changed during path validation');
      blocked.add(edgeKey(indices[prospective.waypointIndex-1],indices[prospective.waypointIndex]));continue;
     }
    }
   }
   planReceipt.status='passed';planReceipt.selected={waypoints:selected,coalesced,checkedLegs:prospective.checkedLegs};
   return{bearing,viewDistance,spacing,layout,waypoints:selected,originalWaypointCount:waypoints.length,endpoint:selected.at(-1),checkedEdges,halfMetreSamples:checked.length,rejectedSweeps,rejectedProspectivePaths:rejectedProspectivePaths.slice(),
    viewAdvice:goal.view?{selected:goal.view,oppositeBearing,candidateCount:candidates.length,loadedBoxCount:observation.boxes.length,selectedLevels:observation.selectedLevels}:null,
    prospective:{clear:true,checkedLegs:prospective.checkedLegs,coalesced,maxForward:.75},
    source:'Read-only original terrain land/obstruction and loaded native body-sweep queries; independently recorded actual native walking'};
  }
  throw Error('Exterior route could not pass all original-terrain edge checks (64-attempt shared connector/edge search budget exhausted)',lastDisconnection?{cause:Error(lastDisconnection)}:undefined);
  }catch(error){planReceipt.status='failed';planReceipt.error=String(error);throw error;}
 }
 return{route,query,viewDistance,center,receipt};
}
