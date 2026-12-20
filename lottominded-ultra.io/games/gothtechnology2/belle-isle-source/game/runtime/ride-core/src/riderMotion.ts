import type {RidePose} from './controller.ts';
const unit=(n:number)=>Math.max(0,Math.min(1,n));
/** Joint-space stance authored for the custom suit mesh and its measured leg reach. */
export function stanceTargets(p:RidePose){
  const live=1-unit(p.crashBlend);
  const landing=unit(p.landingCompression)*live,anticipate=unit(p.landingAnticipation)*live;
  const extension=unit(p.takeoffExtension)*live;
  const preload=unit(p.hopPreload)*(1-unit(p.airBlend))*live;
  const crouch=unit(Math.max(p.crouch,p.tuck)-extension*.65)*live;
  const forward=unit(p.riderPitch/.5)*live,back=unit(-p.riderPitch/.5)*live;
  const carve=unit(Math.abs(p.rollAngle)/.58)*live,air=unit(p.airBlend)*live;
  const technical=unit(1-Math.abs(p.speed)/5)*unit(Math.abs(p.turnIntent))*live;
  // The P6 cruise stance is tall, with relaxed hands and just enough knee
  // flex for a bump. A fast straight does not automatically imply a deep tuck.
  const compact=unit((p.speed-6)/12)*(1-back)*live;
  const load=unit(Math.max(landing,anticipate*.55,p.terrainBend/.065))*(1-air*.5)*live;
  const reachPulse=unit(p.balanceReach)*live;
  // Over stairs and rough ground the knees yield before the shoulders.
  // On the brakes the hips sit behind the axle while the eyes stay level.
  const pitch=Math.max(-.22,Math.min(.90,.066+.56*p.riderPitch-p.wheelPitch+.57*crouch
    +.16*load+.055*p.attack+.082*compact+.07*carve+.16*back));
  const drop=Math.max(.012,Math.min(.314,.020+.236*crouch+.028*forward+.098*back
    +.045*carve+.008*p.tractionUsage+.035*air+.146*landing+.042*anticipate
    -.045*extension+p.terrainBend+.028*compact));
  const hands=[1,-1].map(side=>{
    // Fade through neutral on a steering reversal. Choosing the outside arm
    // by sign alone used to swap the raised hand instantly at low speed.
    const outer=.5-.5*side*Math.max(-1,Math.min(1,p.rollAngle/.12-p.turnIntent*technical));
    const reach=carve*(.25+.75*outer);
    return {
      x:side*(.046+.023*(forward+back)+.16*air+.109*reach+.043*load+.055*reachPulse+technical*(.10+.15*outer)),
      y:.005+.042*reach+.11*air+.085*crouch+.023*compact+.051*load+.10*extension+.039*reachPulse+technical*(.048+.135*outer),
      z:.052+.118*back-.032*forward+.075*crouch+.035*compact+.072*reach+.06*load
        +technical*(.21*outer-.045)-.082*preload+.152*extension,
      wrist:Math.max(-.18,Math.min(.18,-.025-p.riderPitch*.13+side*p.rollVelocity*.025-.09*air-.06*extension))};
  });
  return {drop,shift:.082*forward-.166*back-.143*crouch-.074*load-.023*compact-.017*carve,
    pitch,neck:-pitch*.82,
    lateral:(-p.turnIntent*.025*technical+p.weightShift*.8-p.hipSway)*live,
    hipTilt:Math.sign(p.rollAngle)*carve*.075,hipYaw:-p.turnIntent*(.055+.08*technical)*live,
    chestRoll:p.rollAngle*.20*live,headRoll:(p.riderRoll-p.rollAngle*.32)*live,
    armBank:0,armSwing:0,shoulders:[0,0],
    chestYaw:p.riderTurnTwist+.22*p.reverseBlend,headYaw:p.riderLookYaw+.55*p.reverseBlend,carve,technical,hands};
}

/** The render adapter reads fixed-step body motion; hand-authored and crash poses still work. */
export function riderMotion(p:RidePose){
  const target=stanceTargets(p),mix=unit(p.naturalMotion)*(p.crashMotion?1:1-unit(p.crashBlend));
  const blend=(a:number,b:number)=>a+(b-a)*mix;
  const pitch=blend(target.pitch,p.bodyPitch);
  return {...target,drop:blend(target.drop,p.bodyDrop),shift:blend(target.shift,p.bodyShift),pitch,neck:-pitch*.82,
    lateral:blend(target.lateral,p.bodyLateral),hipTilt:blend(target.hipTilt,p.bodyHipTilt),hipYaw:blend(target.hipYaw,p.bodyHipYaw),
    armBank:blend(0,p.armBank),armSwing:blend(0,p.armSwing),shoulders:[blend(0,p.shoulderL),blend(0,p.shoulderR)],
    chestRoll:blend(target.chestRoll,p.bodyChestRoll),headRoll:blend(target.headRoll,p.bodyHeadRoll),
    chestYaw:blend(target.chestYaw,p.bodyTwist),headYaw:blend(target.headYaw,p.bodyLook),
    hands:target.hands.map((hand,i)=>({x:blend(hand.x,i===0?p.handLX:p.handRX),y:blend(hand.y,i===0?p.handLY:p.handRY),
      z:blend(hand.z,i===0?p.handLZ:p.handRZ),wrist:blend(hand.wrist,i===0?p.wristL:p.wristR)}))};
}
