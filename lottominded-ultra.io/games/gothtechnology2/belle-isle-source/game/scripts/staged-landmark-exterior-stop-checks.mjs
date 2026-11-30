/** Supplemental planning-space obstacle evidence for the original stopping
 * envelope. Original body/terrain receipts and all movement limits remain
 * unchanged. These read-only sweeps are additional rejection evidence; their
 * finite ground samples do not prove arbitrary unsampled terrain continuity. */
import assert from 'node:assert/strict';
import {prepareExteriorLegs as originalPrepareExteriorLegs} from './staged-landmark-exterior-proof.mjs';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const planningRadius=.7,bodyRadius=.27,maximumQueryLateral=1.96;
const receipts=new WeakMap(),batchedQueries=new WeakSet();

/** Partition the original terminal rectangle into two equal lateral strips.
 * Each strip is within halfWidth of its centerline, so adding the original .7m
 * planning radius covers every possible stopping center in that strip. Each
 * centerline runs from goal-.1 through goal+.75. The wider read-only query is
 * NOT an increase to the actual actor's maxLateral or its .27m body radius.
 * Wide c=1.96 uses centers +/- .98 and query radius 1.68, inside the unchanged
 * routeSweeps API's maximum radius 2.23. Narrow c=.41 uses centers +/- .205 and query radius .905.
 * This covers original swept obstacle predicates at their sampled body heights;
 * original land/height/obstructed point checks retain their separate limits. */
export function exteriorStopPlanningSpecification(segment){
 const {from,to,maxLateral,maxForward}=segment,length=distance(from,to);
 assert([from.x,from.z,to.x,to.z,length,maxLateral,maxForward].every(Number.isFinite)&&length>0&&maxLateral>0&&maxLateral<=maximumQueryLateral&&maxForward===.75,'Invalid original stopping-planning geometry');
 const direction={x:(to.x-from.x)/length,z:(to.z-from.z)/length},perpendicular={x:direction.z,z:-direction.x};
 const laneCount=2,halfWidth=maxLateral/laneCount;
 const queryMaxLateral=planningRadius+halfWidth-bodyRadius,corridorRadius=bodyRadius+queryMaxLateral;
 assert(laneCount<=2&&queryMaxLateral<=maximumQueryLateral&&corridorRadius>=planningRadius+halfWidth,'Stopping-planning cover exceeds the original query geometry');
 const lanes=Array.from({length:laneCount},(_,i)=>{
  const lateralOffset=i===0?-halfWidth:halfWidth;
  return{lateralOffset,lateralInterval:i===0?[-maxLateral,0]:[0,maxLateral],
   segment:{from:{x:to.x-direction.x*.1+perpendicular.x*lateralOffset,z:to.z-direction.z*.1+perpendicular.z*lateralOffset},
    to:{x:to.x+direction.x*maxForward+perpendicular.x*lateralOffset,z:to.z+direction.z*maxForward+perpendicular.z*lateralOffset},maxLateral:queryMaxLateral,maxForward:0}};
 });
 return{version:1,from:{...from},goal:{...to},length,maxLateral,maxForward,releaseBeforeGoal:.1,planningRadius,bodyRadius,direction,perpendicular,
  terminalAlong:[length-.1,length+maxForward],terminalLateral:[-maxLateral,maxLateral],laneCount,halfWidth,corridorRadius,lanes,
  scope:'Supplemental original obstacle sweeps over the allowed terminal rectangle, expanded by original .7m planning occupancy. Original sampled land, height and obstructed checks remain; this is not a proof of arbitrary unsampled ground continuity or native/visual acceptance.'};
}

function bindOriginalSweep(segment,sweep){
 assert(sweep&&typeof sweep==='object','Missing stopping-planning sweep receipt');
 for(const key of ['x','z']){
  assert.equal(sweep.from?.[key],segment.from[key],'Stopping-planning origin changed');
  assert.equal(sweep.to?.[key],segment.to[key],'Stopping-planning endpoint changed');
 }
 assert.equal(sweep.maxLateral,segment.maxLateral,'Stopping-planning query width changed');
 assert.equal(sweep.maxForward,segment.maxForward,'Stopping-planning query forward allowance changed');
 assert.equal(sweep.bodyRadius,bodyRadius,'Original stopping-planning body radius changed');
 assert.deepEqual(sweep.bodyHeights,[.62,1.1,1.58],'Original stopping-planning body heights changed');
 assert(Number.isFinite(sweep.length)&&sweep.length>0&&sweep.length<=32,'Invalid original stopping-planning length');
}

function bindLaneReceipt(lane,sweep){
 bindOriginalSweep(lane.segment,sweep);
 assert(Array.isArray(sweep.samples)&&sweep.samples.length===4,'Incomplete stopping-planning samples');
 assert.equal(typeof sweep.clear,'boolean','Missing stopping-planning verdict');
 // Exact echoed inputs and internal row continuity bind the original query.
 // Its byte-pinned browser producer constructs length and direction; do not
 // recreate browser Math.hypot in a different host math library. These are
 // trusted-source execution receipts, not proof against coherent fabrication.
 let previous=lane.segment.from;const direction=sweep.samples[0].direction;
 assert(direction&&Number.isFinite(direction.x)&&Number.isFinite(direction.z)&&direction.y===0&&(direction.x!==0||direction.z!==0),'Invalid stopping-planning direction');
 for(const sample of sweep.samples){
  assert.deepEqual(sample.direction,direction,'Stopping-planning sample direction changed');
  for(const key of ['x','z']){assert.equal(sample.from?.[key],previous[key],'Stopping-planning sample continuity changed');assert(Number.isFinite(sample.to?.[key]),'Invalid stopping-planning sample endpoint');}
  assert(Number.isFinite(sample.from.y)&&Number.isFinite(sample.to.y),'Invalid stopping-planning sample height');previous=sample.to;
  assert.equal(sample.corridorRadius,bodyRadius+lane.segment.maxLateral,'Stopping-planning corridor radius changed');
  assert(Number.isFinite(sample.step)&&sample.step>0&&Number.isFinite(sample.acceptedBeyond)&&Number.isFinite(sample.rayLength),'Invalid stopping-planning raw distances');
  assert.equal(sample.acceptedBeyond,sample.step+.27,'Original stopping-planning acceptance changed');
  assert.equal(sample.rayLength,sample.step+.3,'Original stopping-planning ray length changed');
  for(const hits of [sample.bodyHits,sample.corridorHits])assert(Array.isArray(hits)&&hits.length===3&&hits.every(hit=>hit===null||Number.isFinite(hit)&&hit>=0),'Missing stopping-planning raw hits');
  const clear=sample.groundClear===true&&sample.bodyHits.every(hit=>hit===null||hit>sample.acceptedBeyond)&&sample.corridorHits.every(hit=>hit===null||hit>sample.acceptedBeyond)&&sample.headHit===null&&sample.corridorHeadHit===null;
  assert.equal(sample.clear,clear,'Stopping-planning raw hits disagree with verdict');
 }
 assert.equal(sweep.clear,sweep.samples.every(sample=>sample.clear),'Stopping-planning samples disagree with verdict');
 return{...lane,sweep};
}

/** Batch each original leg sweep with its terminal lanes in the same browser
 * request, packing complete groups below the original 2,000-segment cap. Return the
 * original sweep objects unchanged. A module-private association binds their
 * additional evidence; no raw clear field, phase name or input is rewritten. */
export function createExteriorStopSweeps(querySweeps){
 assert.equal(typeof querySweeps,'function','Original body sweep query is required');
 if(batchedQueries.has(querySweeps))return querySweeps;
 const combined=async segments=>{
  const specifications=segments.map(exteriorStopPlanningSpecification),original=[];
  for(let first=0;first<segments.length;){
   const batch=[];let end=first;
   while(end<segments.length&&batch.length+1+specifications[end].lanes.length<=2000){batch.push(segments[end],...specifications[end].lanes.map(lane=>lane.segment));end++;}
   const rows=await querySweeps(batch);assert(Array.isArray(rows)&&rows.length===batch.length,'Incomplete batched original stopping receipt');let index=0;
   for(let i=first;i<end;i++){
    const sweep=rows[index++];bindOriginalSweep(segments[i],sweep);
    const specification=specifications[i],lanes=specification.lanes.map(lane=>bindLaneReceipt(lane,rows[index++]));
    receipts.set(sweep,{...specification,lanes,clear:lanes.every(lane=>lane.sweep.clear),querySegments:lanes.length,querySamples:lanes.reduce((n,lane)=>n+lane.sweep.samples.length,0)});original.push(sweep);
   }
   assert.equal(index,rows.length);first=end;
  }
  return original;
 };
 batchedQueries.add(combined);return combined;
}

function boundStopPlanning(sweep,from,goal,maxLateral){
 const receipt=receipts.get(sweep);assert(receipt,'Missing bound supplemental stopping-planning receipt');
 for(const key of ['x','z']){assert.equal(receipt.from[key],from[key],'Stopping-planning receipt does not describe actual start');assert.equal(receipt.goal[key],goal[key],'Stopping-planning receipt does not describe actual goal');}
 assert.equal(receipt.maxLateral,maxLateral,'Stopping-planning receipt does not describe actual lateral allowance');
 assert.equal(sweep.maxForward,receipt.maxForward,'Stopping-planning receipt does not describe actual stopping allowance');
 return receipt;
}

/** An explicit post-turn guard. Save the raw supplementary receipt before
 * rejecting; the original walkRoute catch records failure and never presses W
 * or retries a failed actual post-turn leg. No additional browser RPC occurs. */
export function assertExteriorStopPlanning(leg){
 leg.stoppingPlanning=boundStopPlanning(leg.sweep,leg.before.actor,leg.goal,leg.maxLateral);
 assert(leg.stoppingPlanning.clear,'The allowed exterior stopping region intersects original planning-radius obstacle occupancy');
}

/** Preserve the original leg preparation and all its raw receipts. Supplemental
 * failure can only reject an originally clear proposal; it cannot approve one.
 * The helpers below are exact original helpers, with these checks bound through
 * their lexical prepareExteriorLegs and additive supplementary receipt logging. */
export async function prepareExteriorLegs(segments,queries){
 const rows=await originalPrepareExteriorLegs(segments,{...queries,querySweeps:createExteriorStopSweeps(queries.querySweeps)});
 for(const row of rows)if(!row.complete&&row.sweep){
  row.stoppingPlanning=boundStopPlanning(row.sweep,row.from,row.goal,row.maxLateral);
  if(row.clear&&!row.stoppingPlanning.clear){row.clear=false;row.reason='original-stopping-planning-obstacle';}
 }
 return rows;
}

export async function checkExteriorProspectivePath(start,waypoints,queries){
 let current=start,checkedLegs=0;
 for(const [waypointIndex,waypoint]of waypoints.entries())for(let legIndex=0;legIndex<80;legIndex++){
  const [leg]=await prepareExteriorLegs([{from:current,to:waypoint}],queries);
  if(leg.complete)break;checkedLegs++;
  if(!leg.clear)return{clear:false,checkedLegs,waypointIndex,legIndex,leg};
  current=leg.goal;
  if(legIndex===79)return{clear:false,checkedLegs,waypointIndex,legIndex,leg,reason:'Original 80-leg waypoint bound'};
 }
 return{clear:true,checkedLegs,end:current};
}

/** Keep safe portions of a collinear grid run compressed. Every selected
 * waypoint is checked through the same complete 12m/2.5m executor chunks.
 * A rejected long proposal is shortened by grid index, never by weakening
 * clearance. Geometric halving bounds failed queries; even the final one-edge
 * proposal must pass independently. Nominal endpoints retain the original
 * .4m arrival policy instead of pretending every grid point was reached. */
export async function partiallyCoalesceExteriorPath(start,waypoints,queries){
 const selected=[],accepted=[],rejected=[];let current=start,checkedLegs=0;
 for(let first=0;first<waypoints.length;){
  let last=first;
  if(first>0){
   const dx=waypoints[first].x-waypoints[first-1].x,dz=waypoints[first].z-waypoints[first-1].z;
   while(last+1<waypoints.length&&Math.abs(waypoints[last+1].x-waypoints[last].x-dx)<1e-8&&Math.abs(waypoints[last+1].z-waypoints[last].z-dz)<1e-8)last++;
  }
  let target=last;
  for(;;){
   const from={...current},checked=await checkExteriorProspectivePath(from,[waypoints[target]],queries);
   if(checked.clear){
    selected.push(waypoints[target]);accepted.push({from,to:waypoints[target],firstGridIndex:first,lastGridIndex:target,checkedLegs:checked.checkedLegs,end:checked.end});
    checkedLegs+=checked.checkedLegs;current=checked.end;first=target+1;break;
   }
   rejected.push({from,to:waypoints[target],firstGridIndex:first,lastGridIndex:target,...checked});
   if(target===first)return{clear:false,selected,accepted,rejected,checkedLegs,waypointIndex:first,leg:checked.leg,reason:checked.reason};
   target=first+Math.floor((target-first)/2);
  }
 }
 return{clear:true,waypoints:selected,accepted,rejected,checkedLegs,end:current};
}

const exteriorShortcutLimits=Object.freeze({maximumAttempts:32,maximumLegChecks:128,maximumLookaheadWaypoints:16,maximumDistance:48});
export const createExteriorShortcutBudget=()=>({...exteriorShortcutLimits,attempts:0,checkedLegs:0,trials:[]});

/** Optional forward jumps retain the original route and total movement allowance.
 * Every proposed direct path uses the complete unchanged executor preparation.
 * Reserve its entire conservative 2.5m-chunk cost before starting: exhausting
 * this additional read-only work budget can never approve an unchecked suffix.
 * Rejected shortcuts leave the original waypoint available; query errors abort.
 * The caller shares one budget across every actual-start replan for this view. */
export async function prepareExteriorShortcut(from,waypoints,first,queries,budget){
 const limits=exteriorShortcutLimits;
 for(let span=Math.min(limits.maximumLookaheadWaypoints,waypoints.length-1-first);span>=1;span=Math.floor(span/2)){
  if(budget.attempts>=limits.maximumAttempts)return first;
  const target=first+span,length=distance(from,waypoints[target]),maximumLegs=Math.ceil(length/2.5);
  if(length<=.4||length>limits.maximumDistance||budget.checkedLegs+maximumLegs>limits.maximumLegChecks)continue;
  const trial={from:{...from},firstGridIndex:first,lastGridIndex:target,to:waypoints[target],maximumLegs,clear:null,checkedLegs:0};
  budget.attempts++;budget.trials.push(trial);
  try{
   await queries.beforeShortcutAttempt?.(trial);
   const checked=await checkExteriorProspectivePath(from,[waypoints[target]],queries);
   assert(checked.checkedLegs<=maximumLegs,'Shortcut exceeded its conservative complete-path work reservation');
   budget.checkedLegs+=checked.checkedLegs;Object.assign(trial,checked);
   if(checked.clear)return target;
  }catch(error){trial.error=String(error);throw error;}
 }
 return first;
}


/** Try nearby progress from the actual coast position before spending a replan.
 * Each alternative spends the existing read-only shortcut budget and must pass
 * the same complete leg preparation, followed by the normal post-turn checks. */
async function prepareExteriorStopRecovery(failed,waypoint,queries,budget,receipts,name){
 if(!['original-stopping-planning-obstacle','original-stopping-corridor'].includes(failed.reason))return;
 const {from,length}=failed;
 const step=Math.min(1.75,length*.65),heading=Math.atan2(waypoint.x-from.x,waypoint.z-from.z);
 if(step<=.55)return;
 for(const offset of [0,Math.PI/6,-Math.PI/6]){
  if(budget.attempts>=budget.maximumAttempts||budget.checkedLegs>=budget.maximumLegChecks)return;
  const to={x:from.x+step*Math.sin(heading+offset),z:from.z+step*Math.cos(heading+offset)};
  if(distance(to,waypoint)>distance(from,waypoint)-.5)continue;
  budget.attempts++;budget.checkedLegs++;
  const [proposal]=await prepareExteriorLegs([{from,to}],queries);
  receipts.push({name,offset,proposal});
  if(proposal.clear&&!proposal.complete)return proposal;
 }
}

/** Only yields independently clear proposals. Four actual-start replans are
 * shared across route replacements. A consumer failure closes this iterator,
 * so a real turn or post-keydown failure cannot initiate another plan. */
export async function* exteriorLegProposals({route,label,motion,phase,queryGround,querySweeps,replan,receipt}){
 const originalWaypointCount=route.originalWaypointCount??route.waypoints.length;
 assert(Number.isSafeInteger(originalWaypointCount)&&originalWaypointCount>0&&originalWaypointCount<=route.waypoints.length,'Invalid original waypoint allowance');
 Object.assign(receipt,{label,originalWaypointCount,maximumLegs:originalWaypointCount*80,maximumReplans:4,offeredLegs:0,replans:[],rejected:[]});
 receipt.stoppingPlanning=[];
 const shortcutBudget=receipt.shortcutPlanning={...createExteriorShortcutBudget(),enabled:route.layout==='phone'};
 const recoverFromStop=label.startsWith('conservatory-complete-');
 if(recoverFromStop)receipt.stopRecovery=[];
 let active=route,generation=0;
 for(;;){
  let replaced=false;
  waypoints:for(let index=0;index<active.waypoints.length;index++){
   let waypoint=active.waypoints[index];
   for(let segment=0;segment<80;segment++){
   const current=(await motion()).actor;if(distance(current,waypoint)<=.4)break;
   const routeLabel=generation?label+'-replan-'+generation:label;
   if(shortcutBudget.enabled&&segment===0){
    index=await prepareExteriorShortcut(current,active.waypoints,index,{queryGround,querySweeps,
     beforeShortcutAttempt:trial=>phase(routeLabel+'-shortcut-'+trial.firstGridIndex+'-'+trial.lastGridIndex)},shortcutBudget);
    waypoint=active.waypoints[index];
   }
   assert(receipt.offeredLegs<receipt.maximumLegs,'Native exterior route exceeded its original total leg allowance');
   const name=routeLabel+'-walk-'+index+'-'+segment;
   await phase(name+'-prospective');
   const [proposal]=await prepareExteriorLegs([{from:current,to:waypoint}],{queryGround,querySweeps});
   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});
   if(!proposal.clear){
    receipt.rejected.push({name,stage:'prospective',generation,nativeWIssued:false,proposal});
    if(recoverFromStop){
     const alternate=await prepareExteriorStopRecovery(proposal,waypoint,{queryGround,querySweeps},shortcutBudget,receipt.stopRecovery,name);
     if(alternate){
      receipt.offeredLegs++;yield{...alternate,name:name+'-recovery'};
      if(segment===79)throw Error('Native exterior waypoint exceeded its bounded leg count');
      continue;
     }
    }
    assert(generation<receipt.maximumReplans,'Native exterior prospective replanning exceeded its bounded attempts');
    generation++;const planName=label+'-replan-'+generation+'-plan';await phase(planName);
    const replacementReceipt={name:planName,from:current,route:null,error:null};receipt.replans.push(replacementReceipt);
    try{
     const replacement=await replan(current);assert(replacement?.waypoints?.length>0,'Missing actual-start exterior replacement');
     replacementReceipt.route=replacement;active=replacement;replaced=true;break waypoints;
    }catch(error){replacementReceipt.error=String(error);throw error;}
   }
   receipt.offeredLegs++;yield{...proposal,name};
   if(segment===79)throw Error('Native exterior waypoint exceeded its bounded leg count');
   }
  }
  if(!replaced)return;
 }
}
