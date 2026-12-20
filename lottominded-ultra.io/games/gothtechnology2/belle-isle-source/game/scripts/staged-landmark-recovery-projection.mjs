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
  // Reverse the exact V2 heading edits before checking the archived driver.
  ["  if(scope==='exterior'){assert.equal(report.headingProjectionVersion,1,'Missing required native heading projection version');assertExteriorEvidence(report);}\n",
   "  if(scope==='exterior')assertExteriorEvidence(report);\n"],
  ["  // A completed proof already validated this native record after the final\n  // capture. Avoid serializing it again immediately before Chromium exits.\n  if(page&&!report.passed){\n",
   "  if(page){\n"],
  ["await bounded(browser?.close(),30_000,'Browser cleanup')",
   "await bounded(browser?.close(),10_000,'Browser cleanup')"],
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
 source=project(source,[
  ["import {projectStopIterator,projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';",
   "import {projectStopIterator} from './staged-landmark-recovery-projection.mjs';"],
  ["let projected=projectExteriorAimSource(source);\n",
   "let projected=source;\n"],
 ]);
 return project(source,[
  ["import {projectStopIterator} from './staged-landmark-recovery-projection.mjs';\n",
   ""],
  [" const iterator=projectStopIterator(strengthened.exteriorLegProposals.toString()).replace(' receipt.stoppingPlanning=[];\\n','').replace('   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});\\n','');\n",
   " const iterator=strengthened.exteriorLegProposals.toString().replace(' receipt.stoppingPlanning=[];\\n','').replace('   if(proposal.stoppingPlanning)receipt.stoppingPlanning.push({name,generation,...proposal.stoppingPlanning});\\n','');\n"],
 ]);
}

export function projectFewTurnTest(source){
 source=project(source,[
  ["import {projectStopTest,projectExteriorAimSource} from './staged-landmark-recovery-projection.mjs';",
   "import {projectStopTest} from './staged-landmark-recovery-projection.mjs';"],
  ["\n let driver=projectExteriorAimSource(await read('./staged-landmark-exterior-proof.mjs'));\n",
   "\n let driver=await read('./staged-landmark-exterior-proof.mjs');\n"],
 ]);
 return project(source,[
  ["import {projectStopTest} from './staged-landmark-recovery-projection.mjs';\n",
   ""],
  [" let stopTests=projectStopTest(await read('./staged-landmark-exterior-stop-planning.test.mjs'));\n",
   " let stopTests=await read('./staged-landmark-exterior-stop-planning.test.mjs');\n"],
 ]);
}

export function projectRecoveryRunner(source){
 return project(source,[
  // The LAN-preview UUID regression adds one build entry and its compiled
  // test. Remove only these exact registrations for the historical hash;
  // every original test, deadline and collision assertion stays protected.
  ["entryPoints:['src/belle/secureRandomUuid.test.ts',", "entryPoints:["],
  ["'--test','.test/secureRandomUuid.test.mjs',", "'--test',"],
  ["'src/belle/openDialogState.test.ts','src/belle/staticLocalTransform.test.ts','src/belle/staticSceneryTransforms.test.ts',", "'src/belle/openDialogState.test.ts',"],
  ["'src/belle/sharedGeometryBuffers.test.mjs','src/belle/shadowMatrixCache.test.mjs',",
   "'src/belle/sharedGeometryBuffers.test.mjs',"],
  ["'scripts/staged-landmark-walk-proof.test.mjs','scripts/staged-landmark-recovery.test.mjs',",
   "'scripts/staged-landmark-walk-proof.test.mjs',"],
 ]);
}

export function projectExteriorAimSource(source){
 return project(source,[
  // Reverse the exact V2 heading edits before checking the archived driver.
  ["import {projectSettledHeading,assertProjectedHeadingReceipt} from './staged-landmark-heading-projection.mjs';\n",
   ""],
  ["  const projection=projectSettledHeading(heading,current,headingAllowance(geometry,current.headingSettlement));\n  if(projection.within)break;\n  const delta=projection.correctionDeltaRadians;\n  assert(delta!==0,'No signed corrective direction for projected exterior heading');\n",
   "  const delta=angle(heading-current.actor.headingY);if(Math.abs(delta)<=headingAllowance(geometry,current.headingSettlement))break;\n"],
  ["  const correction={name:name+'-pulse-'+attempt,key,milliseconds,before:current,beforeProjection:projection,after:null};receipt.pulses.push(correction);\n",
   "  const correction={name:name+'-pulse-'+attempt,key,milliseconds,before:current,after:null};receipt.pulses.push(correction);\n"],
  [" receipt.headingProjection=projectSettledHeading(heading,current,receipt.tolerance);\n assert(receipt.headingProjection.within,'Native exterior pulse turn did not reach its projected settled heading');\n",
   ""],
  ["  if(report.headingProjectionVersion===1)assertProjectedHeadingReceipt(turn,report.nativeEvidence.traces);\n",
   ""],
  [" report.headingProjectionVersion=1;\n",
   ""],
  ["   return{...row,headingSettlement:{phase:name,headingStartY:tail[0].actor.headingY,firstFrame:tail[0].frames,lastFrame:row.frames,timeSpan:row.time-tail[0].time,\n",
   "   return{...row,headingSettlement:{phase:name,firstFrame:tail[0].frames,lastFrame:row.frames,timeSpan:row.time-tail[0].time,\n"],
  ["  await phase(name+'-aim');\n  let initiallyAlignedYaw=null;\n  for(let attempt=0;attempt<24;attempt++){",
   "  await phase(name+'-aim');\n  for(let attempt=0;attempt<24;attempt++){"],
  ["   let yawDelta=angle(desiredYaw-yaw);\n   const pitchDelta=desiredPitch-pitch;\n   if(initiallyAlignedYaw!==null){\n    assert(Math.abs(angle(yaw-initiallyAlignedYaw))>=.012,'The native aiming drag did not move the camera');\n    initiallyAlignedYaw=null;\n   }\n   if(Math.abs(yawDelta)<.012&&Math.abs(pitchDelta)<.012){\n    assert(read.completeBoundsInFrame,'Aimed camera still crops the actual full-model bounds');\n    if(attempt>0)return read;\n    // An already-aligned pose still needs real drag evidence. Nudge off target\n    // and let the original loop aim back before capturing.\n    initiallyAlignedYaw=yaw;\n    yawDelta=.045;\n   }",
   "   const yawDelta=angle(desiredYaw-yaw),pitchDelta=desiredPitch-pitch;\n   if(Math.abs(yawDelta)<.012&&Math.abs(pitchDelta)<.012){assert(read.completeBoundsInFrame,'Aimed camera still crops the actual full-model bounds');return read;}"],
 ]);
}
