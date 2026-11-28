import assert from 'node:assert/strict';

/** Undo only the recovery edits before applying the historical byte checks. */
function project(source,edits){
 for(const [before,after] of edits){
  assert.equal(source.split(before).length,2,'Expected exactly one declared recovery edit');
  source=source.replace(before,()=>after);
 }
 return source;
}

export function projectWalkDriver(source){
 return project(source,[
  ["const nominalEntranceTurnRate=2.7/1000;\nconst entrancePulseRate=(rate,index)=>index===3?Math.max(nominalEntranceTurnRate/2,rate):rate;\n\n",
   ""],
  ["  // An unusually slow third pulse cannot trigger a long final correction.\n  const rate=entrancePulseRate(radiansPerRequestedMs,attempt);\n  const key=delta>0?'a':'d',milliseconds=Math.min(900,Math.max(8,Math.abs(delta)/rate*.75));\n  const correction={name:name+'-pulse-'+attempt,key,milliseconds,radiansPerRequestedMs:rate,before:current,after:null};receipt.pulses.push(correction);\n",
   "  const key=delta>0?'a':'d',milliseconds=Math.min(900,Math.max(8,Math.abs(delta)/radiansPerRequestedMs*.75));\n  const correction={name:name+'-pulse-'+attempt,key,milliseconds,radiansPerRequestedMs,before:current,after:null};receipt.pulses.push(correction);\n"],
  ["  for(const [index,correction] of turn.pulses.entries()){\n",
   "  for(const correction of turn.pulses){\n"],
  ["   const rate=entrancePulseRate(radiansPerRequestedMs,index);\n   assert.equal(correction.key,delta>0?'a':'d');assert.equal(correction.radiansPerRequestedMs,rate);\n   assert.equal(correction.milliseconds,Math.min(900,Math.max(8,Math.abs(delta)/rate*.75)));\n",
   "   assert.equal(correction.key,delta>0?'a':'d');assert.equal(correction.radiansPerRequestedMs,radiansPerRequestedMs);\n   assert.equal(correction.milliseconds,Math.min(900,Math.max(8,Math.abs(delta)/radiansPerRequestedMs*.75)));\n"],
 ]);
}

export function projectStopIterator(source){
 return project(source,[
  [" const recoverFromStop=label.startsWith('conservatory-complete-');\n if(recoverFromStop)receipt.stopRecovery=[];\n",
   ""],
  ["    if(recoverFromStop){\n     const alternate=await prepareExteriorStopRecovery(proposal,waypoint,{queryGround,querySweeps},shortcutBudget,receipt.stopRecovery,name);\n     if(alternate){\n      receipt.offeredLegs++;yield{...alternate,name:name+'-recovery'};\n      if(segment===79)throw Error('Native exterior waypoint exceeded its bounded leg count');\n      continue;\n     }\n    }\n",
   ""],
 ]);
}

export function projectStopTest(source){
 return project(source,[
  ["import {projectStopIterator} from './staged-landmark-recovery-projection.mjs';\n",
   ""],
  [" const iterator=projectStopIterator(strengthened.exteriorLegProposals.toString()).replace(' receipt.stoppingPlanning=[];\\n','').replace('   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});\\n','');\n",
   " const iterator=strengthened.exteriorLegProposals.toString().replace(' receipt.stoppingPlanning=[];\\n','').replace('   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});\\n','');\n"],
 ]);
}

export function projectFewTurnTest(source){
 return project(source,[
  ["import {projectStopTest} from './staged-landmark-recovery-projection.mjs';\n",
   ""],
  [" let stopTests=projectStopTest(await read('./staged-landmark-exterior-stop-planning.test.mjs'));\n",
   " let stopTests=await read('./staged-landmark-exterior-stop-planning.test.mjs');\n"],
 ]);
}

export function projectRecoveryRunner(source){
 return project(source,[
  ["'src/belle/sharedGeometryBuffers.test.mjs','src/belle/shadowMatrixCache.test.mjs',",
   "'src/belle/sharedGeometryBuffers.test.mjs',"],
  ["'scripts/staged-landmark-walk-proof.test.mjs','scripts/staged-landmark-recovery.test.mjs',",
   "'scripts/staged-landmark-walk-proof.test.mjs',"],
 ]);
}
