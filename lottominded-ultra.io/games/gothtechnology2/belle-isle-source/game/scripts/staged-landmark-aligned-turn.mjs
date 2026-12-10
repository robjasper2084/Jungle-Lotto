/** Phone route optimization derived anew from the retained #266 native turns.
 * It is not the missing unpublished aligned-turn patch. Only an already aligned
 * walking camera can avoid the original two V toggles. Both real stationary
 * observations and the original cadence/corridor calculation remain required. */
import assert from 'node:assert/strict';
import {projectSettledHeading} from './staged-landmark-heading-projection.mjs';

const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export function selectExteriorTurn(layout,originalTurn,headingAllowance){
 if(layout==='desktop'){
  return function turnSampledDesktop(options){
   const {receipt,pulse}=options;
   return originalTurn({...options,pulse(key,milliseconds){
    const previous=receipt.pulses.at(-2),correction=receipt.pulses.at(-1);
    if(previous?.key===key&&previous.noObservedHeadingChange){
     // A short press can land between two rendered frames. After a missed
     // pulse, hold the same key for at least the measured mean frame interval.
     const frameMilliseconds=Math.ceil(correction.before.headingSettlement.meanFrameSeconds*1000);
     const heldMilliseconds=Math.min(240,Math.max(milliseconds,frameMilliseconds));
     if(heldMilliseconds>milliseconds){
      correction.requestedMilliseconds=milliseconds;
      correction.milliseconds=heldMilliseconds;
     }
    }
    return pulse(key,correction.milliseconds);
   }});
  };
 }
 if(layout!=='phone')return originalTurn;
 return async function turnAlignedPhone(options){
  const {heading,name,receipt,legLength,maxLateral,maxForward,motion,phase,focusCanvas,settleHeading}=options;
  assert([heading,legLength,maxLateral,maxForward].every(Number.isFinite)&&legLength>.4&&maxLateral>.015&&maxForward>=0,'Invalid native turn geometry');
  const geometry={legLength,maxLateral,maxForward,stationaryReserve:.015};
  const strictLimit=Math.min(.04,Math.atan2(maxLateral-.015,legLength+maxForward));
  const before=await motion();
  if(!before.actor.onFoot||!before.actor.firstPerson||Math.abs(angle(heading-before.actor.headingY))>strictLimit)return originalTurn(options);
  await phase(name+'-aligned-probe');await focusCanvas();
  // A fallback must collect a new original TPP trace under its own phase name.
  const initial=await settleHeading(name+'-aligned-initial-settled');
  assert(distance(before.actor,initial.actor)<.015,'A stationary exterior turn moved the actual actor');
  const tolerance=headingAllowance(geometry,initial.headingSettlement);
  if(!initial.actor.onFoot||!initial.actor.firstPerson||Math.abs(angle(heading-initial.actor.headingY))>Math.min(.04,tolerance))return originalTurn(options);
  const projection=projectSettledHeading(heading,initial,Math.min(.04,tolerance));
  if(!projection.within)return originalTurn(options);
  Object.assign(receipt,{name,heading,desiredTolerance:.04,tolerance,geometry,acceptanceCadence:initial.headingSettlement,headingProjection:projection,
   before,pulses:[],after:null,complete:false,alignedTurn:{version:1,initial,strictLimit}});
  receipt.toleranceDerivation={desiredRadians:.04,originalLimitRadians:.15,turnRateRadiansPerSecond:2.7,originalMainStepLimitSeconds:.05,
   halfFrameQuantumRadians:Math.min(.05,initial.headingSettlement.meanFrameSeconds)*2.7/2,
   settlingBoundRadians:.002,corridorLimitRadians:Math.atan2(maxLateral-.015,legLength+maxForward)};
  await phase(name+'-fpp');
  const current=await settleHeading(name+'-final-settled');receipt.after=current;
  receipt.finalErrorRadians=Math.abs(angle(heading-current.actor.headingY));receipt.cadenceAllowanceUsed=receipt.finalErrorRadians>.04;
  assert(current.actor.onFoot&&current.actor.firstPerson,'Exterior turning changed out of the real walking camera');
  assert(receipt.finalErrorRadians<=Math.min(.04,tolerance),'The actual heading changed after the fresh alignment observation');
  assert(distance(before.actor,current.actor)<.015,'A stationary exterior turn moved the actual actor');
  receipt.complete=true;return receipt;
 };
}
