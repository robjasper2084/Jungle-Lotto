/** Local candidate for the exterior verification driver; not a gameplay change.
 * onFoot.ts: neutral turn *= exp(-16 * dt), heading -= turn * dt.
 * RideCore: 120 Hz fixed steps, then linearly interpolated renderPose.
 * main.ts: dt capped at .05 seconds per rendered frame.
 * The projection is a preflight estimate for uninterrupted neutral on-foot
 * updates. The actual post-toggle heading assertion is still authoritative.
 */
import assert from 'node:assert/strict';
export const wrapAngle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const decay=16, step=1/120, cap=.05;
const k=decay*step, q=Math.exp(-k);
// Max ratio of a linearly interpolated exponential to the exact exponential
// over one fixed step. This accounts for unknown render accumulator phase.
const f=1/(1-q)-1/k;
const interpolationMax=(1-f*(1-q))*Math.exp(k*f);

export function projectSettledHeading(target,current,tolerance){
 const s=current.headingSettlement,h=current.actor.headingY;
 assert([target,h,tolerance,s?.maximumHeadingDifference].every(Number.isFinite)&&tolerance>=0&&s.maximumHeadingDifference>=0&&s.maximumHeadingDifference<.002,'Invalid projected heading evidence');
 assert(Array.isArray(s.intervals)&&s.intervals.length>=3,'Missing projected heading cadence');
 let lowerSeconds=0,upperSeconds=0;
 for(const row of s.intervals){
  assert(Number.isSafeInteger(row.frames)&&row.frames>0&&Number.isFinite(row.seconds)&&row.seconds>0,'Invalid projected heading interval');
  // For an unobserved group of frames, at least min(cap,total) and at
  // most min(cap*count,total) simulation seconds were advanced (if unblocked).
  lowerSeconds+=Math.min(cap,row.seconds);
  upperSeconds+=Math.min(cap*row.frames,row.seconds);
 }
 const lowerRatio=Math.exp(decay*lowerSeconds)/interpolationMax;
 const upperRatio=Math.exp(decay*upperSeconds)*interpolationMax;
 assert(lowerRatio>1,'Insufficient neutral cadence to project heading');
 const maximumResidual=s.maximumHeadingDifference/(lowerRatio-1);
 const minimumResidual=s.maximumHeadingDifference/(upperRatio-1);
 let signedObserved=null;
 if(Object.hasOwn(s,'headingStartY')){
  assert(Number.isFinite(s.headingStartY),'Invalid signed heading start');
  signedObserved=wrapAngle(h-s.headingStartY);
  // Receipt consistency only; this epsilon never changes a heading gate.
  assert(Math.abs(Math.abs(signedObserved)-s.maximumHeadingDifference)<=1e-10,'Heading tail is not a monotone neutral decay observation');
 }
 const residuals=signedObserved===null?[-maximumResidual,maximumResidual]:
  signedObserved<0?[-maximumResidual,-minimumResidual]:[minimumResidual,maximumResidual];
 // The present heading is included, so prediction never licenses an actual
 // preliminary heading outside the existing gate. No error is rounded.
 const actualDelta=wrapAngle(target-h);
 const projectedHeading=h+(residuals[0]+residuals[1])/2;
 const worstErrorRadians=Math.max(Math.abs(actualDelta),...residuals.map(d=>Math.abs(wrapAngle(target-(h+d)))));
 return {version:1,headingStartY:s.headingStartY??null,signedObservedRadians:signedObserved,
  lowerSeconds,upperSeconds,minimumResidualRadians:minimumResidual,maximumResidualRadians:maximumResidual,
  projectedHeading,projectedErrorRadians:Math.abs(wrapAngle(target-projectedHeading)),
  worstErrorRadians,actualErrorRadians:Math.abs(actualDelta),tolerance,
  within:worstErrorRadians<=tolerance,
  correctionDeltaRadians:Math.abs(actualDelta)>tolerance||signedObserved===null?actualDelta:wrapAngle(target-projectedHeading)};
}

/** Reconstruct the preliminary settling window from the live native trace.
 * Numeric agreement for redundant measurements is a receipt-integrity check
 * only; both the recorded and recomputed projections must pass the exact gate.
 * The existing final actual-heading and collision assertions remain separate.
 */
export function assertProjectedHeadingReceipt(turn,traces){
 const cadence=turn.acceptanceCadence;
 const expectedPhase=turn.alignedTurn?turn.name+'-aligned-initial-settled':
  turn.pulses.length?turn.pulses.at(-1).name+'-settled':turn.name+'-initial-settled';
 assert(cadence?.phase===expectedPhase,'Projection is not bound to the final preliminary turn phase');
 const rows=traces?.[expectedPhase];
 assert(Array.isArray(rows)&&rows.length>=4,'Missing native heading projection trace');
 const last=rows.at(-1);
 assert(rows.every((r,i)=>Number.isSafeInteger(r.frames)&&Number.isFinite(r.time)&&r.actor?.onFoot&&Number.isFinite(r.actor.headingY)&&Number.isFinite(r.actor.x)&&Number.isFinite(r.actor.z)&&(!i||(r.frames>rows[i-1].frames&&r.time>rows[i-1].time))),'Invalid native heading trace rows');
 const tail=rows.filter(r=>last.time-r.time<=.22),first=tail[0];
 assert(tail.length>=4&&last.time-first.time>=.18,'Incomplete native heading settling window');
 assert.equal(cadence.firstFrame,first.frames,'Native projection start frame mismatch');
 assert.equal(cadence.lastFrame,last.frames,'Native projection end frame mismatch');
 assert.equal(cadence.headingStartY,first.actor.headingY,'Native projection start heading mismatch');
 assert.equal(cadence.timeSpan,last.time-first.time,'Native projection duration mismatch');
 const intervals=tail.slice(1).map((r,i)=>({frames:r.frames-tail[i].frames,seconds:r.time-tail[i].time}));
 assert.deepEqual(cadence.intervals,intervals,'Native projection interval mismatch');
 const meanFrameSeconds=(last.time-first.time)/(last.frames-first.frames);
 assert.equal(cadence.meanFrameSeconds,meanFrameSeconds,'Native projection mean cadence mismatch');
 assert(tail.every(r=>r.actor.firstPerson===!!turn.alignedTurn&&Math.hypot(last.actor.x-r.actor.x,last.actor.z-r.actor.z)<.015),'Native projection was not stationary in the required camera mode');
 const maximumHeadingDifference=Math.max(...tail.map(r=>Math.abs(wrapAngle(last.actor.headingY-r.actor.headingY))));
 assert(maximumHeadingDifference<.002&&Math.abs(maximumHeadingDifference-cadence.maximumHeadingDifference)<=1e-12,'Native projection heading drift mismatch');
 const drift=wrapAngle(last.actor.headingY-first.actor.headingY);
 assert(tail.slice(1).every((r,i)=>Math.sign(drift)*wrapAngle(r.actor.headingY-tail[i].actor.headingY)>=-1e-12),'Native projection trace is not monotone');
 const preliminary=turn.alignedTurn?.initial??turn.pulses.at(-1)?.after;
 if(preliminary){assert.deepEqual(preliminary.actor,last.actor,'Native projection preliminary actor mismatch');assert.equal(preliminary.frames,last.frames);assert.equal(preliminary.time,last.time);assert.deepEqual(preliminary.headingSettlement,cadence);}
 const tolerance=turn.alignedTurn?Math.min(.04,turn.tolerance):turn.tolerance;
 const recorded=projectSettledHeading(turn.heading,{...last,headingSettlement:cadence},tolerance);
 const independentlyComputed=projectSettledHeading(turn.heading,{...last,headingSettlement:{...cadence,intervals,meanFrameSeconds,maximumHeadingDifference}},tolerance);
 assert(recorded.within&&independentlyComputed.within,'Projected settled exterior heading failed');
 assert.deepEqual(turn.headingProjection,recorded,'Native heading projection receipt differs from actual trace');
 return independentlyComputed;
}
