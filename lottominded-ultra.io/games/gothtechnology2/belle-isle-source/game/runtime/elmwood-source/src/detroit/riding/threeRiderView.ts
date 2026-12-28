import {FallenSupport,settledContactMargin} from '../../../../ride-core/src/fallenSupport.ts';
import {crashLimb} from '../../../../ride-core/src/kimodoCrash.ts';
import {recoveryHand,recoveryFoot,recoveryWheel} from '../../../../ride-core/src/kimodoRecovery.ts';
import {createGroundSample} from '@digital-static/ridecore';
import {RiderWardrobe,baseRiderId} from '../../../../ride-core/src/riderWardrobe.ts';
import {HeroDetail} from '../../../../ride-core/src/heroDetail.ts';
import {applyOnFootRider,applyKimodoRiding} from '../../../../ride-core/src/onFootRider.ts';
import {invalidateAnimatedShadow} from '../../../../ride-core/src/shadowBudget.ts';
import {wheelPickupTiming} from '../../../../ride-core/src/wheelPickupTiming.ts';
import {FingerPose} from '../../../../ride-core/src/fingerPose.ts';
import {solveLimb as solve} from '../../../../ride-core/src/limbIK.ts';
import {ArmorKeychain} from '../armorKeychain.ts';
import {HelmetSkinDecal} from '../helmetSkin.ts';
import * as T from 'three';
import type { GLTF } from '../compressedGLTFLoader.ts';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { RidePose } from '@digital-static/ridecore';
import {clamp} from './rideDynamics.ts';
import {HUMAN_PROFILE,type RiderProfile} from '@digital-static/ridecore';
import { riderMotion } from './riderMotion.ts';
import {CrashContact} from './crashContact.ts';
import type {TerrainSampler} from '@digital-static/ridecore';
import {WheelLights} from '../wheelLights.ts';

type Limb={upper:T.Object3D;knee:T.Object3D;foot:T.Object3D;target:T.Vector3;rotation:T.Quaternion;};
const v=()=>new T.Vector3(),q=()=>new T.Quaternion();
function rotateWorld(bone:T.Object3D|undefined,axis:T.Vector3,angle:number){
  if(!bone)return;
  const w=bone.getWorldQuaternion(q()).premultiply(q().setFromAxisAngle(axis,angle));
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(q()).invert().multiply(w));
  // Following world queries refresh their own ancestor paths. Publish all
  // descendants in the completed pose's root update instead of traversing
  // both legs and every finger after each small torso rotation.
  bone.updateWorldMatrix(false,false);
}
function prepare(o:T.Object3D){o.traverse(n=>{const m=n as T.Mesh;if(m.isMesh){m.castShadow=true;m.receiveShadow=true;m.frustumCulled=!(m as T.SkinnedMesh).isSkinnedMesh;}});}
export class ThreeRiderView {
  private readonly reducedMotionQuery=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):undefined;
  private reducedMotion=this.reducedMotionQuery?.matches??false;
  private readonly onMotionChange=(event:MediaQueryListEvent)=>{this.reducedMotion=event.matches;};
  private fallenSupport:FallenSupport;
  private readonly armored:boolean;
  private readonly legReach:number[]=[];
  private detail:HeroDetail;private wardrobe:RiderWardrobe;
  readonly walkStyle='kimodo' as const;
  readonly fingers:FingerPose;
  readonly lights:WheelLights;
  root=new T.Group();ground=new T.Group();lean=new T.Group();vehicle:T.Object3D;rider:T.Object3D;
  wheel?:T.Object3D;body?:T.Object3D;bodyRestY=0;hips?:T.Object3D;head?:T.Object3D;chest?:T.Object3D;
  spine:T.Object3D[]=[];neck?:T.Object3D;shoulders:T.Object3D[]=[];
  private fallPivot=new T.Vector3();private axle=new T.Vector3();private tyreRadius=.255;private tyreHalfWidth=.07;
  bones:{o:T.Object3D;p:T.Vector3;q:T.Quaternion}[]=[];legs:Limb[]=[];arms:Limb[]=[];
  private armorKeychain?:ArmorKeychain;private helmetSkin?:HelmetSkinDecal;private riderContact:CrashContact;private wheelContact:CrashContact;private terrain?:TerrainSampler;
  readonly profile:RiderProfile;
  readonly wheelScale:number;readonly motionScale:number;readonly mountHeight:number;
  constructor(riderAsset:GLTF,wheelAsset:GLTF,terrain?:TerrainSampler,profile:RiderProfile=HUMAN_PROFILE){
    this.reducedMotionQuery?.addEventListener('change',this.onMotionChange);
    this.terrain=terrain;this.profile=profile;
    this.wheelScale=profile.wheelScale;this.motionScale=profile.motionScale;this.mountHeight=profile.pedalHeight*this.wheelScale;
    this.root.add(this.ground);this.ground.add(this.lean);
    this.vehicle=wheelAsset.scene.clone(true);this.rider=clone(riderAsset.scene);
    this.vehicle.scale.setScalar(this.wheelScale);this.rider.position.y=this.mountHeight;this.lean.add(this.vehicle,this.rider);
    const clip=riderAsset.animations[0];if(clip){const m=new T.AnimationMixer(this.rider);m.clipAction(clip).play();m.setTime(0);}
    prepare(this.root);this.root.updateMatrixWorld(true);this.lights=new WheelLights(this.vehicle);
    this.wheel=this.vehicle.getObjectByName('Wheel_Pivot');this.body=this.vehicle.getObjectByName('Body_Suspension');this.bodyRestY=this.body?.position.y??0;this.hips=this.rider.getObjectByName('Hips');this.head=this.rider.getObjectByName('Head');
    // This asset names the spine from the chest DOWN. Bind in anatomical parent order.
    this.spine=['Spine02','Spine01','Spine'].map(name=>this.rider.getObjectByName(name)).filter((bone):bone is T.Object3D=>!!bone);
    this.chest=this.spine.at(-1)??this.rider.getObjectByName('Chest');
    this.neck=this.rider.getObjectByName('neck')??this.rider.getObjectByName('Neck');
    this.shoulders=['LeftShoulder','RightShoulder'].map(name=>this.rider.getObjectByName(name)).filter((bone):bone is T.Object3D=>!!bone);
    if(this.wheel){const bounds=new T.Box3().setFromObject(this.wheel),size=bounds.getSize(v());this.axle.copy(this.lean.worldToLocal(bounds.getCenter(v())));this.tyreRadius=(size.y+size.z)/4;this.tyreHalfWidth=size.x/2;}
    this.rider.traverse(o=>{if((o as T.Bone).isBone)this.bones.push({o,p:o.position.clone(),q:o.quaternion.clone()});});
    this.fingers=new FingerPose(this.rider,riderAsset.animations);
    for(const side of ['Left','Right'])for(const arm of [false,true]){
      const upper=this.rider.getObjectByName(side+(arm?'Arm':'UpLeg')),knee=this.rider.getObjectByName(side+(arm?'ForeArm':'Leg')),foot=this.rider.getObjectByName(side+(arm?'Hand':'Foot'));
      if(upper&&knee&&foot)(arm?this.arms:this.legs).push({upper,knee,foot,target:this.lean.worldToLocal(foot.getWorldPosition(v())),rotation:this.lean.getWorldQuaternion(q()).invert().multiply(foot.getWorldQuaternion(q()))});
    }
    for(const l of this.legs){l.target.divideScalar(this.wheelScale);l.target.x=Math.sign(l.target.x)*profile.pedalHalfSpacing;}
    this.root.name='Digital Static RideCore • '+profile.id;
    if(this.hips)this.fallPivot.copy(this.rider.worldToLocal(this.hips.getWorldPosition(v())));
    this.detail=new HeroDetail(this.rider);this.wardrobe=new RiderWardrobe(this.rider,profile.id);
    // HeroDetail fits the same articulated gloves as the seated paddler.
    this.armored=!!this.rider.getObjectByName('Armored_Rider_Surface');
    if(this.armored){
      for(const l of this.legs){
        const knee=l.knee.getWorldPosition(v());
        this.legReach.push((l.upper.getWorldPosition(v()).distanceTo(knee)+l.foot.getWorldPosition(v()).distanceTo(knee))*.997);
      }
      this.rider.updateWorldMatrix(true,true);
    }
    this.riderContact=new CrashContact(this.rider);this.wheelContact=new CrashContact(this.vehicle);
    this.fallenSupport=new FallenSupport(this.riderContact.probes,this);
    if(baseRiderId(profile.id)===profile.id&&this.rider.getObjectByName('Armored_Rider_Surface')){this.armorKeychain=new ArmorKeychain(this.rider);this.helmetSkin=new HelmetSkinDecal(this.rider);}
  }
  dispose(){this.reducedMotionQuery?.removeEventListener('change',this.onMotionChange);this.wardrobe.dispose();this.detail.dispose();this.lights.dispose();this.armorKeychain?.dispose();this.helmetSkin?.dispose();this.root.removeFromParent();this.rider.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)(o as T.SkinnedMesh).skeleton.dispose();});}
  pedalTarget(l:Limb,suspensionOffset:number){return this.vehicle.localToWorld(l.target.clone().add(new T.Vector3(0,suspensionOffset,0)));}
  footTarget(index:number,p:RidePose){
    const target=this.pedalTarget(this.legs[index],p.suspensionOffset);
    if(index===0&&this.profile.footDownStop&&p.stopFoot>0&&p.crashBlend<.01){
      const ankle=this.legs[0].target.y*this.wheelScale-this.mountHeight;
      const planted=this.root.localToWorld(new T.Vector3(this.motionScale<1?.30:.39,ankle,.035));
      if(this.terrain){const g=this.terrain.sampleGround(planted.x,planted.z,{height:p.y,normal:{x:0,y:1,z:0},surface:'pavement',offCourse:false},p.y);planted.y=g.height+ankle;}
      target.lerp(planted,p.stopFoot);
      if(this.armored){
        // Step over the pedal lip before bringing the sole down flat.
        const clearance=4*p.stopFoot*(1-p.stopFoot);
        target.addScaledVector(new T.Vector3(1,0,0).transformDirection(this.root.matrixWorld),.064*clearance);
        target.y+=.057*clearance;
      }
    }
    if(index===0&&p.crashBlend<.01&&p.trickFoot>0){
      const g=clamp(p.trickFoot,0,1);
      // Unweight, lift past the pads and extend the free boot ahead of the hub.
      const offset=this.armored?new T.Vector3(.10*g,.21*g+.045*Math.sin(g*Math.PI),.44*g*g)
        :new T.Vector3(.08*g,.24*g,-.20*g);
      target.add(offset.applyQuaternion(this.lean.getWorldQuaternion(q())));
    }
    return target;
  }
  private updatePoseOrigin(){
    // Only the body reference frames are queried directly while solving.
    // Joint queries resolve their own paths, and the complete pose is
    // published once after the limb solver.
    this.root.updateWorldMatrix(false,false,true);
    this.ground.updateWorldMatrix(false,false,true);
    this.lean.updateWorldMatrix(false,false,true);
    this.rider.updateWorldMatrix(false,false,true);
  }
  apply(p:RidePose){
    invalidateAnimatedShadow(this.root);
    const reduced=this.reducedMotion||(typeof document!=='undefined'&&document.documentElement.dataset.reducedMotion==='true');
    this.lights.update(p,reduced);
    this.armorKeychain?.update(p,this.reducedMotion);
    // A recovered/mounted pose must not inherit a previous fall's body or wheel
    // displacement, including when a paused preview supplies a partial pose.
    if(p.crashBlend<=0){
      const keys=(Object.keys(p) as (keyof RidePose)[]).filter(k=>k.startsWith('crash')||k.startsWith('wheelCrash'));
      if(keys.some(k=>p[k]!==0)){p={...p};for(const key of keys)p[key]=0;}
    }
    this.root.position.set(p.x,p.y,p.z);this.root.rotation.set(0,p.headingY,0);
    // Self-balancing pedals stay level fore/aft on a grade; the body provides the climbing lean.
    this.ground.rotation.set(0,0,p.groundRoll*.25);this.ground.position.y=0;this.lean.rotation.set(p.wheelPitch,0,-p.rollAngle);
    // Ground contact under a bank changes all local axes. Reset the full transform
    // so those corrections cannot accumulate sideways over repeated fallen frames.
    this.vehicle.position.set(p.wheelCrashLateral,p.wheelCrashPop,p.wheelCrashForward);this.vehicle.rotation.set(0,p.wobbleYaw+p.wheelCrashSpin,-p.wobbleRoll-p.wheelCrashLean);
    if(this.wheel)this.wheel.rotation.x=p.wheelSpin;
    if(this.body)this.body.position.y=this.bodyRestY+p.suspensionOffset;
    this.rider.position.set(p.crashLateral,this.mountHeight+p.suspensionOffset*this.wheelScale-p.crashDrop*(p.crashKind?this.motionScale:1),p.crashForward);
    this.rider.rotation.set(p.crashTumble,0,p.crashRoll);
    if(p.crashMotion&&p.crashAxial)this.rider.rotateY(p.crashAxial*(reduced?.25:1));
    if(p.crashMotion){const pivot=this.fallPivot.clone().multiply(this.rider.scale);this.rider.position.add(pivot.clone().sub(pivot.applyEuler(this.rider.rotation)));}
    for(const b of this.bones){b.o.position.copy(b.p);b.o.quaternion.copy(b.q);}
    this.updatePoseOrigin();
    if(p.crashBlend<.01){
      // Rounded tyre support about the real axle prevents floating during a bank.
      const axisY=new T.Vector3(1,0,0).transformDirection(this.lean.matrixWorld).y;
      const support=(this.tyreRadius-this.tyreHalfWidth)*Math.sqrt(Math.max(0,1-axisY*axisY))+this.tyreHalfWidth;
      this.ground.position.y=support-(this.lean.localToWorld(this.axle.clone()).y-p.y);this.updatePoseOrigin();
    }
    const hips=this.hips;if(!hips){this.root.updateMatrixWorld(true);return;}
    // Once released, posture belongs to the falling body, not the upright wheel.
    const bodyFrame=p.crashMotion?this.rider.matrixWorld:this.lean.matrixWorld;
    const forward=new T.Vector3(0,0,1).transformDirection(bodyFrame),right=new T.Vector3(1,0,0).transformDirection(bodyFrame),up=new T.Vector3(0,1,0).transformDirection(bodyFrame);
    const motion=riderMotion(p);
    const tuck=p.crashMotion?p.crashContact*p.crashCurl*(1-p.crashSettle)*(1-T.MathUtils.smoothstep(p.crashRecovery,0,.22)):0;
    motion.drop*=this.motionScale;motion.shift*=this.motionScale;motion.lateral*=this.motionScale;
    for(const hand of motion.hands){hand.x*=this.motionScale;hand.y*=this.motionScale;hand.z*=this.motionScale;}
    if(this.profile.footDownStop&&p.stopFoot>0&&p.crashBlend<.01){motion.drop+=p.stopFoot*(this.mountHeight-.045);motion.lateral+=p.stopFoot*.075;motion.shift*=1-p.stopFoot;motion.pitch*=1-p.stopFoot*.75;}
    const riding=this.armored&&p.crashBlend<=0&&!p.crashMotion;
    if(riding){
      // Place the pelvis over the loaded leg, not halfway between the two
      // boots when the rider supports the wheel at a light.
      const plant=this.profile.footDownStop?p.stopFoot:0,glide=p.trickFoot;
      motion.shift-=.116*plant+.088*glide;
      motion.drop+=.022*plant+.037*glide;
      motion.pitch+=.16*plant-.135*glide;
      motion.neck-=.13*plant-.12*glide;
      motion.lateral+=.025*plant-.034*glide;
      // The glide already has a fixed-step reach. Spread it laterally rather
      // than folding the forearms against the chest.
      for(let i=0;i<motion.hands.length;i++){
        const side=i===0?1:-1,h=motion.hands[i];
        const inside=clamp(p.rollAngle*side/.45,0,1);
        h.x+=side*(.045*plant+.242*glide+.088*inside+.012);
        h.y+=.031*inside+.012*p.attack;
        h.y+=(.018*plant)+(.236-h.y)*glide;
        h.z+=.036*plant+(i===0?.052:.17)*glide+.072*inside+.043*p.attack;
      }
    }
    // Shift the centre of mass before solving planted boots. Phase alone has no displacement.
    const hipWorld=hips.getWorldPosition(v()).addScaledVector(up,-motion.drop+p.bodyBob)
      .addScaledVector(forward,motion.shift).addScaledVector(right,motion.lateral+.025*p.wobble*p.wobbleSway);
    hips.position.copy(hips.parent!.worldToLocal(hipWorld.clone()));
    // Spread the hinge across the pelvis and spine instead of tipping one rigid figure.
    rotateWorld(hips,right,motion.pitch*.55);
    rotateWorld(hips,forward,(p.crashMotion?0:p.rollAngle-p.riderRoll)+motion.hipTilt);
    rotateWorld(hips,up,motion.hipYaw);
    for(let i=0;i<this.spine.length;i++)rotateWorld(this.spine[i],right,motion.pitch*[.20,.15,.10][i]);
    if(!this.spine.length)rotateWorld(this.chest,right,motion.pitch*.45);
    rotateWorld(this.chest,forward,-motion.hipTilt+motion.chestRoll);
    rotateWorld(this.chest,up,motion.chestYaw-motion.hipYaw);
    // Neck and head share the correction: no single-joint swivel at the base of the skull.
    const neckShare=this.neck?.65:0;
    const neckPitch=p.crashMotion?Math.min(.54,.34*p.crashHeadTuck+.19*tuck):motion.neck;
    rotateWorld(this.neck,right,neckPitch*neckShare);
    rotateWorld(this.neck,up,(motion.headYaw-motion.chestYaw)*.4);
    rotateWorld(this.neck,forward,motion.headRoll*neckShare);
    rotateWorld(this.head,right,neckPitch*(1-neckShare));
    rotateWorld(this.head,up,(motion.headYaw-motion.chestYaw)*(this.neck?.6:1));
    rotateWorld(this.head,forward,motion.headRoll*(1-neckShare));
    for(let i=0;i<this.shoulders.length;i++){
      const side=i===0?1:-1;
      rotateWorld(this.shoulders[i],forward,side*motion.shoulders[i]);
      rotateWorld(this.shoulders[i],up,-side*(p.crouch*.045+p.airBlend*.035));
    }
    // Bank, ankle spacing and grade can put one target beyond the imported
    // leg length. Yield along the suspension axis before IK clamps either boot.
    const pedals=riding?this.legs.map((_,i)=>this.footTarget(i,p)):undefined;
    if(pedals){
      let yieldBy=0;
      for(let i=0;i<pedals.length;i++){
        const delta=this.legs[i].upper.getWorldPosition(v()).sub(pedals[i]),along=delta.dot(up);
        const lateral2=Math.max(0,delta.lengthSq()-along*along);
        yieldBy=Math.max(yieldBy,along-Math.sqrt(Math.max(0,this.legReach[i]**2-lateral2)));
      }
      if(yieldBy>0)hips.position.copy(hips.parent!.worldToLocal(hipWorld.addScaledVector(up,-yieldBy)));
    }
    for(let i=0;i<this.legs.length;i++){
      const l=this.legs[i],target=pedals?.[i]??this.footTarget(i,p),rotation=this.vehicle.getWorldQuaternion(q()).multiply(l.rotation);
      const side=i===0?1:-1,inside=side===Math.sign(p.rollAngle);
      const pole=forward.clone().applyAxisAngle(up,motion.hipYaw*.5).addScaledVector(right,inside?side*.45*motion.carve*(1-motion.technical):0);
      if(riding){
        // Knees track just outside the chassis. The inside knee opens farther
        // while the opposite leg stays against its pad.
        pole.copy(forward).addScaledVector(right,side*(.195+.075*motion.carve+
          (inside?.21*motion.carve:0)+(i===0?.18*p.stopFoot:0)));
        if(i===0){
          if(p.stopFoot>0)rotation.slerp(this.root.getWorldQuaternion(q()).multiply(l.rotation),p.stopFoot);
          if(p.trickFoot>0)rotation.premultiply(q().setFromAxisAngle(right,-.245*p.trickFoot));
        }
      }
      // Release the pedals progressively as the rider falls away from the machine.
      const fallSide=p.crashSide||Math.sign(p.crashLateral)||1,lowerSide=side===fallSide;
      let release=p.crashMotion?clamp((p.crashRelease-(lowerSide?0:.07))/(lowerSide?.88:.93),0,1):clamp(p.crashBlend*3,0,1);
      if(p.crashMotion){
        const bodyUp=new T.Vector3(0,1,0).transformDirection(this.rider.matrixWorld),bodyForward=new T.Vector3(0,0,1).transformDirection(this.rider.matrixWorld),bodyRight=new T.Vector3(1,0,0).transformDirection(this.rider.matrixWorld);
        const hip=l.upper.getWorldPosition(v()),length=hip.distanceTo(l.knee.getWorldPosition(v()))+l.knee.getWorldPosition(v()).distanceTo(l.foot.getWorldPosition(v()));
        const bend=p.crashLegTuck*(lowerSide?.72:1.12);
        const free=hip.clone().addScaledVector(bodyUp,-length*(.92-.40*bend))
          .addScaledVector(bodyForward,length*(lowerSide?.18:.34)*bend*(p.crashDirection||1))
          .addScaledVector(bodyRight,side*length*.12*bend);
        if(p.crashKind>0){const captured=crashLimb(p.crashKind,p.crashTime,i,p.crashSide||1,true),weight=p.crashRelease*(1-T.MathUtils.smoothstep(p.crashRecovery,0,.25));
          const captureTarget=hip.clone().addScaledVector(bodyRight,captured.x*length).addScaledVector(bodyUp,captured.y*length).addScaledVector(bodyForward,captured.z*length);free.lerp(captureTarget,weight);}
        // Keep the captured bend plane, then bring the trailing knee in
        // tighter than the supporting knee as the shoulder takes the load.
        if(tuck>0)free.lerp(hip.clone().addScaledVector(bodyUp,-.38*length)
          .addScaledVector(bodyForward,.31*length).addScaledVector(bodyRight,side*.15*length),tuck*(lowerSide?.36:.62));
        // Slide prone legs out behind the hips before letting them rest.
        // A flexed knee facing down otherwise props the whole torso off the floor.
        if(p.crashKind===1||p.crashKind===4){
          const settle=T.MathUtils.smoothstep(p.crashSettle,.07,.78)*(1-T.MathUtils.smoothstep(p.crashRecovery,.04,.28));
          const extended=hip.clone().addScaledVector(bodyUp,-.97*length).addScaledVector(bodyRight,side*.12*length);
          free.lerp(extended,settle);
        }
        // Fit the first ground step once, after the pelvis is supported. A
        // second fit here would drag the heel through the still-low hip.
        if(p.crashRecovery>0)release=1-recoveryFoot(p.crashRecovery,i,p.crashSide||1).pedal;
        // Let both boots relax onto the ground after the roll, rather than leaving
        // the upper leg suspended in the sideways body frame.
        const footFloor=this.terrain?this.terrain.sampleGround(free.x,free.z,createGroundSample(),p.y-p.airHeight).height:p.y-p.airHeight;
        free.y=T.MathUtils.lerp(free.y,footFloor+.075*this.motionScale,p.crashSettle);
        // Staggered knee recovery keeps the thighs apart and clears the departing wheel.
        target.lerp(free,release);
        this.fallenSupport.solveLeg(this,l,target,rotation,1-release);
      }else if(release<1)solve(l,target.lerp(l.foot.getWorldPosition(v()),release),pole,rotation);
    }
    for(let i=0;i<this.arms.length;i++){
      const l=this.arms[i],offset=motion.hands[i];
      // Apparent gravity and arm inertia own the hang, independently of the torso hinge.
      const shoulder=l.upper.getWorldPosition(v()),elbow=l.knee.getWorldPosition(v()),hand=l.foot.getWorldPosition(v());
      const length=shoulder.distanceTo(elbow)+elbow.distanceTo(hand),worldUp=new T.Vector3(0,1,0);
      const down=new T.Vector3(Math.sin(motion.armBank),-1,Math.sin(motion.armSwing)).normalize().transformDirection(this.root.matrixWorld);
      const target=shoulder.clone().addScaledVector(down,length*.98).addScaledVector(worldUp,offset.y)
        .addScaledVector(right,offset.x).addScaledVector(forward,offset.z);
      // Elbows open sideways as the hands rise, rather than remaining pinned behind
      // the torso during a hop or low-speed balance turn.
      const elbowOpen=clamp(offset.y/this.motionScale,0,.4);
      const armPole=forward.clone().multiplyScalar(-1).addScaledVector(right,(i===0?1:-1)*(.70+elbowOpen*1.3));
      if(p.crashMotion){
        const bodyUp=new T.Vector3(0,1,0).transformDirection(this.rider.matrixWorld),bodyForward=new T.Vector3(0,0,1).transformDirection(this.rider.matrixWorld),bodyRight=new T.Vector3(1,0,0).transformDirection(this.rider.matrixWorld),side=i===0?1:-1;
        const lower=side===(p.crashSide||1);
        const protective=shoulder.clone().addScaledVector(bodyUp,-length*(.25+.20*p.crashAbsorb)).addScaledVector(bodyForward,length*(.34+.36*p.crashReach-.16*p.crashAbsorb)).addScaledVector(bodyRight,side*length*(lower?.34:.24));
        protective.y=Math.max(p.y-p.airHeight+.055,protective.y);
        // After contact, fold the lower arm inward instead of balancing the whole body on fingertips.
        const rest=shoulder.clone().addScaledVector(bodyUp,-length*.30).addScaledVector(bodyForward,length*.25).addScaledVector(bodyRight,-side*length*.22);
        protective.lerp(rest,p.crashSettle);
        if(p.crashKind>0){const captured=crashLimb(p.crashKind,p.crashTime,i,p.crashSide||1),weight=Math.min(1,p.crashRelease+.3)*(1-T.MathUtils.smoothstep(p.crashRecovery,0,.25));
          const captureTarget=shoulder.clone().addScaledVector(bodyRight,captured.x*length).addScaledVector(bodyUp,captured.y*length).addScaledVector(bodyForward,captured.z*length);captureTarget.y=Math.max(p.y-p.airHeight+.045*this.motionScale,captureTarget.y);protective.lerp(captureTarget,weight);}
        if(tuck>0){
          const guard=shoulder.clone().addScaledVector(bodyForward,.44*length)
            .addScaledVector(bodyRight,-side*.24*length).addScaledVector(bodyUp,(lower?-.18:.09)*length);
          guard.y=Math.max(guard.y,p.y-p.airHeight+.08*this.motionScale);
          protective.lerp(guard,tuck*(lower?.54:.81));
        }
        target.lerp(protective,Math.min(1,p.crashBrace*1.7+p.crashRelease));
        if(p.crashRecovery>0){
          const recovered=recoveryHand(p.crashRecovery,i,p.crashSide||1);
          const push=shoulder.clone().addScaledVector(right,recovered.x*length).addScaledVector(worldUp,recovered.y*length).addScaledVector(forward,recovered.z*length);
          const plant=this.root.localToWorld(new T.Vector3(p.crashLateral+side*.30*this.motionScale,-p.airHeight,p.crashForward+.25*this.motionScale));
          if(this.terrain)plant.y=this.terrain.sampleGround(plant.x,plant.z,createGroundSample(),plant.y).height;
          plant.y+=.065*this.motionScale;push.lerp(plant,recovered.plant);
          push.y=Math.max(p.y-p.airHeight+.06*this.motionScale,push.y);
          target.lerp(push,recovered.weight);
        }
      }
      if(riding){
        // The wrist direction sets the gesture. Bound extension separately
        // from elevation, so a balance reach does not fold the elbow in half.
        const direction=target.clone().sub(shoulder).normalize();
        const flex=clamp(.43+1.8*offset.y+.38*p.crouch+.17*p.landingCompression-.31*p.trickFoot,.34,1.29);
        target.copy(shoulder).addScaledVector(direction,length*Math.cos(flex*.5));
        armPole.set(i===0?.58:-.58,0,-1).transformDirection(this.root.matrixWorld);
        armPole.applyQuaternion(q().setFromUnitVectors(worldUp.negate(),direction));
      }
      if(p.crashMotion)this.fallenSupport.solveCrashArm(this,p,l,target);
      else solve(l,target,armPole,undefined,riding?.988:.975);
      // Bone reset preserved the authored hand-to-forearm orientation. Follow that
      // frame completely, then add a small passive flex about its own lateral axis.
      // A world-down blend was still pulling against the elbow's balance movement.
      const rotation=l.foot.getWorldQuaternion(q());
      if(riding){
        // The authored palms face back. Roll them inward for relaxed
        // balance, opening them out as the arms rise for a one-foot glide.
        const axis=l.foot.getWorldPosition(v()).sub(l.knee.getWorldPosition(v())).normalize();
        const roll=(i===0?-1:1)*1.16*(1-.68*p.trickFoot);
        rotateWorld(l.knee,axis,roll*.62);
        rotation.premultiply(q().setFromAxisAngle(axis,roll));
      }
      const wristAxis=right.clone().addScaledVector(up,-(i===0?1:-1)*.22).normalize();
      rotation.premultiply(q().setFromAxisAngle(wristAxis,p.crashMotion?-.18*p.crashAbsorb+.12*p.crashCurl:offset.wrist));
      l.foot.quaternion.copy(l.foot.parent!.getWorldQuaternion(q()).invert().multiply(rotation));
    }
    this.root.updateMatrixWorld(true);
    if(p.crashBlend>0){
      const floor=p.crashMotion?p.y-p.airHeight:p.y;
      this.fingers.apply('Relaxed','Relaxed');
      this.fallenSupport.apply(this,p,this.terrain);
      this.wheelContact.settle(this.vehicle,floor,this.terrain,.018,p.crashContact);
      this.riderContact.settle(this.rider,floor,this.terrain,settledContactMargin(p,this.motionScale),p.crashMotion?p.crashContact:0);
      this.fallenSupport.recover(this,p,this.terrain);
      this.root.updateMatrixWorld(true);
    }
    // The armored rig already has calibrated live contact and reach. Keep
    // the static capture fallback for rigs without its proportions.
    if(!this.armored)applyKimodoRiding(this,p);
    applyOnFootRider(this,p,reduced);
    this.fingers.apply('Relaxed');
    if(riding&&!p.footMode){
      const curl=.23+.12*p.brakeAmount+.09*p.landingCompression+.09*p.crouch-.19*p.trickFoot;
      const spread=clamp(p.rollAngle*.21,-.11,.11);
      this.fingers.ride(curl+spread,curl-spread);
    }
    if(p.footMode===3)this.fingers.holdHandle(false,wheelPickupTiming(p.footMountTime||0).grip);
    else if(p.crashRecovery>0&&!p.footMode)this.fingers.holdHandle(p.crashSide<0,recoveryWheel(p.crashRecovery).grip);
    if(p.footMode===2){
      if(this.armored&&!p.footProne&&!p.crashMotion)this.fingers.ride(.11,.11);
      this.fingers.softenRun(p.speed);
    }
    if(p.crashMotion&&p.crashBlend>0&&p.footMode===2&&p.crashRecovery>.55)this.fallenSupport.alignLegs(this,1-T.MathUtils.smoothstep(p.crashRecovery,.80,1));
  }
}
