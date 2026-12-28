import {fitSuitedHands} from '../../runtime/ride-core/src/armoredGloves.ts';
import {shareWristRoll} from './handGrip.ts';
import {fitBoerboelBelly,fitBoerboelClip} from '../detroit/dog-motion.ts';
import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {solveLimb,type LimbChain} from '../../runtime/ride-core/src/limbIK.ts';
import {FingerPose} from '../../runtime/ride-core/src/fingerPose.ts';
import {invalidateAnimatedShadow} from '../../runtime/ride-core/src/shadowBudget.ts';

/** Measured against the shipped silver-cadillac.glb upholstery, in SprungBody
 * metres. That asset has no exported seat nodes or vertex groups; these are
 * explicit runtime fittings, not purported Blender vertex-group bindings. */
export const CADILLAC_CABIN_FIT={
 // The original DS_Man_01 suited rig includes its long hair and fitted aviators.
 driverScale:.77,driverRecline:-.28,
 driverHip:[.43,.712,.35] as const,
 leftFoot:[.55,.487,.84] as const,rightFoot:[.31,.487,.84] as const,
 steeringWheelLift:.08,
 dogScale:.70,dogYaw:-Math.PI/2,dogRoll:.07,dogPosition:[-.38,.58025,-.60] as const,
 rearCushionY:.566903,dogSupportClearance:.0065,
 // The conservative rear-seat envelope includes the complete tail. Turning
 // the seated dog toward its window keeps its tail on the bench, toward the
 // centre of the car, instead of projecting through the seat back.
 rearEnvelope:{min:[-.63,.562,-.80] as const,max:[.03,1.29,-.40] as const},
} as const;

type BonePose={bone:T.Object3D;position:T.Vector3;quaternion:T.Quaternion;scale:T.Vector3};
type Arm=LimbChain&{release?:(weight:number)=>void;sign:number;target:T.Object3D;palm:T.Vector3;tangent:T.Vector3;rotation:T.Quaternion};
type Bounds={min:number[];max:number[]};
const vector=()=>new T.Vector3(),quaternion=()=>new T.Quaternion();
const steeringAxis=new T.Vector3(0,.42,-.91).normalize();

function required(root:T.Object3D,name:string){
 const object=root.getObjectByName(name);
 if(!object)throw new Error('Cadillac cabin is missing '+name);
 return object;
}
function anchor(name:string,parent:T.Object3D,position:readonly number[]=[0,0,0]){
 const object=new T.Group();object.name=name;object.position.fromArray(position);parent.add(object);return object;
}
function snapshots(root:T.Object3D){
 const poses:BonePose[]=[];
 root.traverse(bone=>{if((bone as T.Bone).isBone)poses.push({bone,position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone()});});
 return poses;
}
function restore(poses:BonePose[]){for(const p of poses){p.bone.position.copy(p.position);p.bone.quaternion.copy(p.quaternion);p.bone.scale.copy(p.scale);}}
export function independentRig(source:T.Object3D){
 const rig=clone(source),skeletons=new Set<T.Skeleton>();
 rig.position.set(0,0,0);rig.quaternion.identity();rig.scale.setScalar(1);rig.visible=true;
 rig.traverse(object=>{const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;skeletons.add(mesh.skeleton);mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true;});
 // A clone can be requested while the solo hero is walking, falling or riding.
 // Restore its independent bind skeleton, not that transient source pose.
 const restored=new Set<T.Bone>();
 for(const skeleton of skeletons){
  if(skeleton.bones.every(bone=>restored.has(bone)))continue;
  // Runtime tailoring has its own bind matrices from the mounted hero, while
  // sharing the original body bones. It must not overwrite the authored rest
  // pose already restored by the primary skin.
  const shared=skeleton.bones.filter(bone=>restored.has(bone)).map(bone=>({bone,position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone()}));
  skeleton.pose();restore(shared);for(const bone of skeleton.bones)restored.add(bone);
 }
 rig.updateMatrixWorld(true);return rig;
}
/** A cold fit only. Never called by update() or diagnostics(). */
function skinBounds(root:T.Object3D,space:T.Object3D){
 // updateMatrixWorld must reach SkinnedMesh's override so attached skins
 // refresh bindMatrixInverse after their newly fitted root transform.
 root.updateWorldMatrix(true,false);root.updateMatrixWorld(true);space.updateWorldMatrix(true,false);
 const inverse=space.matrixWorld.clone().invert(),point=vector(),box=new T.Box3();
 root.traverse(object=>{const mesh=object as T.Mesh;if(!mesh.isMesh||!mesh.visible)return;
  const transform=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
  for(let i=0;i<mesh.geometry.attributes.position.count;i++)box.expandByPoint(mesh.getVertexPosition(i,point).applyMatrix4(transform));
 });
 return box;
}
const bounds=(box:T.Box3):Bounds=>({min:box.min.toArray(),max:box.max.toArray()});

/** The 300C rear bench tops out at y=.612 between z=-.98 and -.72.
 * Turn the seated rig across the bench so its tail clears the backrest. */
export function chryslerPassenger(parent:T.Object3D,asset:GLTF){
 const sit=asset.animations.find(clip=>clip.name==='Dog_Sit');
 if(!sit)throw Error('Missing Boerboel Dog_Sit animation');
 const dog=independentRig(asset.scene),head=required(dog,'head');
 fitBoerboelBelly(dog);
 dog.name='Chrysler_Boerboel';dog.userData.animationSource=sit.name;
 dog.scale.setScalar(.69);dog.rotation.set(0,1.37,-.04,'ZYX');
 dog.position.set(-.31,.62,-.834);parent.add(dog);
 const mixer=new T.AnimationMixer(dog);
 mixer.clipAction(sit).play();mixer.setTime(0);
 dog.position.y+=.617-skinBounds(dog,parent).min.y;
 const tail=required(dog,'tail'),neck=required(dog,'neck');
 const tailRest=tail.quaternion.clone(),neckRest=neck.quaternion.clone();
 const base=head.quaternion.clone(),turn=quaternion(),up=vector(),worldQ=quaternion();
 let t=0,attention=0;
 return {
  dog,
  bounds:()=>bounds(skinBounds(dog,parent)),
  update(dt:number,steer:number,reduced:boolean,rearLeft=0,rearRight=0){
   const step=Number.isFinite(dt)?T.MathUtils.clamp(dt,0,.1):0;
   head.quaternion.copy(base);neck.quaternion.copy(neckRest);tail.quaternion.copy(tailRest);
   if(reduced){t=0;mixer.setTime(0);}else{t+=step;mixer.update(step);}
   base.copy(head.quaternion);neckRest.copy(neck.quaternion);tailRest.copy(tail.quaternion);
   const alert=Math.max(rearLeft,rearRight);
   attention=reduced?0:T.MathUtils.lerp(attention,.58*rearRight-.30*rearLeft,1-Math.exp(-step*4));
   if(!reduced){
    // Transform cabin up to the authored neck joint's coordinate system.
    up.set(0,1,0).applyQuaternion(parent.getWorldQuaternion(worldQ));
    up.applyQuaternion(head.parent!.getWorldQuaternion(worldQ).invert());
    const glance=attention-.27*(1-Math.cos(t*.72))+.09*T.MathUtils.clamp(steer,-1,1);
    head.quaternion.premultiply(turn.setFromAxisAngle(up,glance));
    head.rotateX(.042*Math.sin(t*1.62)-.085*alert);
    neck.rotateX(.027*Math.sin(t*2.64));
    tail.rotateZ((.12+.23*alert)*Math.sin(6.35*t));
   }
   invalidateAnimatedShadow(dog);
  },
  dispose(){
   mixer.stopAllAction();mixer.uncacheRoot(dog);dog.removeFromParent();
   const skins=new Set<T.Skeleton>();
   dog.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)skins.add((o as T.SkinnedMesh).skeleton);});
   skins.forEach(skin=>skin.dispose());
  }
 };
}

/** Raise the adjustable wheel to clear the suited driver's thighs. The source
 * GLB merges its open-ended column into the upholstery mesh. Its measured
 * 32-sided shaft is exactly vertices 9387..9450: move only the hub ring, keeping
 * the dashboard ring fixed. A private geometry preserves every shared asset;
 * the same affine shear updates only the shaft normals, once at construction. */
function fitSteeringColumn(model:T.Object3D,wheel:T.Object3D){
 const mesh=required(model,'Coachwork_3') as T.Mesh;
 const source=mesh.geometry,first=9387,last=9450;
 const position=source?.getAttribute('position');
 if(!mesh.isMesh||!position||position.count<=last)throw new Error('Cadillac steering-column geometry is missing');
 const dashboard=vector(),hub=vector();let dashboardCount=0,hubCount=0;
 const point=vector();
 for(let i=first;i<=last;i++){
  point.fromBufferAttribute(position,i);
  if(point.x<.37||point.x>.49||point.y<.74||point.y>.95||point.z<.56||point.z>.87)throw new Error('Cadillac steering-column geometry changed');
  if(point.z<.7){hub.add(point);hubCount++;}else{dashboard.add(point);dashboardCount++;}
 }
 if(hubCount!==32||dashboardCount!==32)throw new Error('Cadillac steering-column rings changed');
 dashboard.divideScalar(dashboardCount);hub.divideScalar(hubCount);
 const shaft=hub.sub(dashboard),lift=CADILLAC_CABIN_FIT.steeringWheelLift;
 const gradient=shaft.clone().divideScalar(shaft.lengthSq());
 const shear=new T.Matrix4().set(1,0,0,0,lift*gradient.x,1+lift*gradient.y,lift*gradient.z,0,0,0,1,0,0,0,0,1);
 const normalMatrix=new T.Matrix3().getNormalMatrix(shear);
 const fitted=source.clone(),fittedPosition=fitted.getAttribute('position'),normal=fitted.getAttribute('normal'),tangent=fitted.getAttribute('tangent');
 for(let i=first;i<=last;i++){
  if(position.getZ(i)<.7)fittedPosition.setY(i,position.getY(i)+lift);
  if(normal){point.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);normal.setXYZ(i,point.x,point.y,point.z);}
  if(tangent){point.fromBufferAttribute(tangent,i).transformDirection(shear);tangent.setXYZ(i,point.x,point.y,point.z);}
 }
 fittedPosition.needsUpdate=true;if(normal)normal.needsUpdate=true;if(tangent)tangent.needsUpdate=true;
 fitted.computeBoundingBox();fitted.computeBoundingSphere();mesh.geometry=fitted;
 const wheelPosition=wheel.position.clone();wheel.position.y+=lift;
 return()=>{wheel.position.copy(wheelPosition);mesh.geometry=source;fitted.dispose();};
}

// Fittings are in each vehicle's local frame. The 300C's WheelRim is
// already tilted at the hub. The Cadillac's tilt is baked into its mesh.
const silverFit={...CADILLAC_CABIN_FIT,radius:.212,offset:.011,normal:steeringAxis,turn:5.5,open:0,grip:{roll:-.17,cant:.67,feed:.88,out:.26,swing:-.04,forward:.04}};
const chryslerFit={
 driverScale:.81,driverRecline:-.105,driverHip:[.39,.688,-.067] as const,
 leftFoot:[.52,.51,.37] as const,rightFoot:[.26,.51,.37] as const,
 radius:.179,offset:.006,normal:new T.Vector3(0,0,-1),turn:7,open:.35,grip:{roll:-.06,cant:.25,feed:.17,out:.28,swing:.07,forward:-.065},
};
type DriverAnchors={driverSeat:T.Object3D;leftFoot:T.Object3D;rightFoot:T.Object3D;leftGrip:T.Object3D;rightGrip:T.Object3D};

// Both hands follow the column through small turns. During a deep turn,
// alternate a loaded pull with a sliding return. The upper hand reaches the
// top of its stroke first. Offset the two transfers so at least one palm
// always turns with the wheel. Use column travel for reversible animation.
const restHeight=.13;
function steeringStroke(arm:Arm,turn:number){
 const travel=Math.abs(turn),up=arm.sign*turn<0;
 const period=1.12,first=up?.17:.58;
 if(travel<=first){arm.release?.(0);return turn;}
 // The first upper-hand transfer starts near the neutral position, so its
 // stroke is shorter than a complete cycle. All values are column radians.
 const initial=up&&travel<1.17;
 const start=initial?first:up?1.17:first;
 const cycle=Math.floor((travel-start)/period);
 const phase=travel-start-cycle*period;
 const duration=initial?.37:.52;
 const t=Math.min(1,phase/duration);
 arm.release?.(16*t*t*(1-t)*(1-t));
 const previous=initial?0:(up?.80:0)+period*cycle;
 const slide=(initial?.80:period)*t*t*(3-2*t);
 return Math.sign(turn)*(travel-previous-slide);
}

// Measured against each wheel's rim. The first three angles curl the
// phalanges. The final two splay and turn the knuckle around the tilted rim.
const silverCurl=[
 [-.635,-.16,.14,-.245,.09],[-.02,.24,-.06,-.06,.14],[.035,.08,-.32,.11,-.02],
 [.38,.06,-.09,.06,-.04],[-.33,-.35,-.66,-.13,.07]
];
const chryslerCurl=[
 [-.17,.075,.02,.11,.15],[.11,.24,.02,.04,.09],[.12,.16,-.26,-.04,.08],
 [.12,.23,-.15,-.02,.05],[-.46,.37,-.22,-.03,-.05]
];
// Pinstripe has asymmetric glove bind poses.
const pinstripeCurl=[
 [[-.70,-.39,.01,-.17,.13],[-.42,.16,-.06,-.10,.08],[-.11,.11,-.31,0,0],[.08,.16,.24,0,-.02],[-.36,-.49,-.26,-.22,.16]],
 [[-.89,-.5,-.14,-.11,.06],[-.56,-.01,0,-.1,.09],[-.21,-.16,.04,0,-.03],[-.01,.11,.30,.01,-.03],[-.54,-.37,-.35,-.18,.01]]
];
function fitFingers(driver:T.Object3D,side:string,curls:number[][]){
 const x=new T.Vector3(1,0,0),sign=side==='Left'?1:-1,delta=quaternion(),joint=new T.Euler();
 const tips:{bone:T.Object3D;closed:T.Quaternion}[]=[];
 for(const [i,name] of ['Index','Middle','Ring','Pinky','Thumb'].entries()){
  for(let j=0;j<3;j++){
   const bone=driver.getObjectByName(side+'Hand'+name+(j+1));
   if(!bone)continue;
   const curl=curls[i];
   joint.set(curl[j],j===0?sign*curl[4]:0,j===0?sign*curl[3]:0,'YZX');
   bone.quaternion.premultiply(delta.setFromEuler(joint));
   if(j===2&&i<4)tips.push({bone,closed:bone.quaternion.clone()});
  }
 }
 return (relax:number)=>{
  delta.setFromAxisAngle(x,-.19*relax);
  for(const t of tips)t.bone.quaternion.copy(t.closed).multiply(delta);
 };
}

// The mascot's open sleeves inherit the enlarged hand scale. Fit the cloth
// to the forearm instead, and tuck the glove heel underneath the lining.
// Work once in bind space. Other uses of the shared GLB keep their own fit.
const pinstripeFits=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
function fitPinstripeSleeves(driver:T.Object3D){
 const body=driver.getObjectByName('DS_Mascot_Suit_01_Surface_0');
 if(!(body instanceof T.SkinnedMesh))return;
 const fit=(mesh:T.SkinnedMesh,sides:string[])=>{
  const cached=pinstripeFits.get(mesh.geometry);
  if(cached){mesh.geometry=cached;return;}
  const geometry=mesh.geometry.clone();
  const {position,skinIndex,skinWeight}=geometry.attributes;
  const {bones,boneInverses}=mesh.skeleton;
  const frame=(i:number)=>mesh.bindMatrix.clone().invert().multiply(boneInverses[i].clone().invert());
  const point=vector();
  for(const side of sides){
   const arm=bones.findIndex(b=>b.name===side+'ForeArm'),hand=bones.findIndex(b=>b.name===side+'Hand');
   const upper=bones.findIndex(b=>b.name===side+'Arm');
   if(arm<0||hand<0||upper<0)continue;
   const palm=frame(hand),wrist=vector().setFromMatrixPosition(palm);
   const elbow=vector().setFromMatrixPosition(frame(arm));
   const axis=wrist.clone().sub(elbow).normalize();
   const bend=elbow.clone().sub(vector().setFromMatrixPosition(frame(upper))).normalize().add(axis).normalize();
   const radial=vector(),normal=vector(),smooth=T.MathUtils.smoothstep;
   const along=vector().set(0,1,0).transformDirection(palm);
   const adjust=quaternion().setFromUnitVectors(along,axis);
   for(let i=0;i<position.count;i++){
    const main=skinIndex.getX(i);
    // The loose jacket has hip and leg weights in the sleeve. Follow the
    // bisector of the two bind bones across the elbow, fading out before
    // the torso, shoulder seam and cuff. Retain the cloth's local relief.
    if(mesh===body&&(main===upper||main===arm)){
     point.fromBufferAttribute(position,i);
     radial.subVectors(point,elbow);
     const d=radial.dot(bend),r=radial.addScaledVector(bend,-d).length();
     const strength=smooth(d,-.125,-.059)*(1-smooth(d,.055,.100))*
      smooth(Math.abs(point.x),.184,.231)*(1-smooth(r,.087,.111));
     if(strength&&r>1e-6){
      const radius=.042+.017*(1-smooth(d,-.060,.072))+.20*(r-.061);
      radial.divideScalar(r);
      point.addScaledVector(radial,strength*(radius-r));
      position.setXYZ(i,point.x,point.y,point.z);
      normal.fromBufferAttribute(geometry.attributes.normal,i);
      if(normal.dot(radial)>0){
       normal.lerp(radial,.68*strength).normalize();
       geometry.attributes.normal.setXYZ(i,normal.x,normal.y,normal.z);
      }
      // Keep the four skin weights normalized as the two segments blend.
      const other=main===arm?upper:arm;
      const fore=smooth(d,-.129,.121);
      let slot=-1;
      for(let k=1;k<4;k++)if(skinIndex.getComponent(i,k)===other)slot=k;
      const target=main===arm?1-fore:fore;
      // If the other segment has no slot, fold the weakest influence
      // into the main bone before introducing the new one.
      if(slot<0){
       slot=3;
       skinWeight.setX(i,skinWeight.getX(i)+skinWeight.getW(i));
       skinWeight.setW(i,0);
      }
      for(let k=0;k<4;k++){
       const w=k===0?1-target:k===slot?target:0;
       skinWeight.setComponent(i,k,T.MathUtils.lerp(skinWeight.getComponent(i,k),w,strength));
      }
      skinIndex.setComponent(i,slot,other);
     }
    }
    if(main!==arm&&main!==hand)continue;
    point.fromBufferAttribute(position,i).sub(wrist);
    if(mesh===body){
     const y=point.dot(axis);
     const taper=T.MathUtils.smoothstep(y,-.155,-.026);
     if(!taper)continue;
     point.addScaledVector(axis,-y);
     const radius=.032+.42*(point.length()-.060);
     point.setLength(T.MathUtils.lerp(point.length(),radius,taper));
     point.addScaledVector(axis,y-taper*(.014+.53*Math.max(-.020,y)));
     if(y>-.075){
      skinIndex.setXYZW(i,arm,0,0,0);
      skinWeight.setXYZW(i,1,0,0,0);
     }
    }else{
     // Only the two rigid palm rings behind the base of the thumb.
     const y=point.dot(along);
     if(y>.010||skinWeight.getX(i)<.999)continue;
     point.addScaledVector(along,-y);
     if(y<0){
      point.applyQuaternion(adjust).setLength(.030).addScaledVector(axis,-.032);
      skinIndex.setXYZW(i,arm,0,0,0);
     }else point.setLength(.019).addScaledVector(along,.005);
    }
    point.add(wrist);
    position.setXYZ(i,point.x,point.y,point.z);
   }
  }
  if(mesh!==body)geometry.computeVertexNormals();
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  pinstripeFits.set(mesh.geometry,geometry);pinstripeFits.set(geometry,geometry);
  mesh.geometry=geometry;
 };
 fit(body,['Left','Right']);
 for(const side of ['Left','Right']){
  const glove=driver.getObjectByName(side+'ArticulatedGlove');
  if(glove instanceof T.SkinnedMesh)fit(glove,[side]);
 }
}

/** Bind once to an independent actor. Solve in the wheel's moving frame so
 * body roll, the steering animation and the camera share one contact pose. */
function seatDriver(root:T.Object3D,driver:T.Object3D,wheel:T.Object3D,gripFrame:T.Object3D,
                    anchors:DriverAnchors,fit:typeof silverFit|typeof chryslerFit,heroClips:T.AnimationClip[],mascot=false){
  // A seated upper arm hangs beside the rib cage. Bend the elbow down
  // in cabin space, allowing the forearm to swing forward on the upstroke.
  // The shorter pinstripe rig sits nearer the rim.
  const grip=mascot?{roll:-.08,cant:.74,feed:.90,out:.25,swing:.07,forward:.28}:fit.grip;
  const normal=fit.normal,wheelRest=wheel.quaternion.clone(),hips=required(driver,'Hips'),arms:Arm[]=[];
  const axis=vector(),point=vector(),pole=vector(),frameScale=vector();
  const rotation=quaternion(),frameQuaternion=quaternion(),deltaRotation=quaternion();
  // Preserve the imported sole orientation while fitting the knees. Reclining
  // the whole rig must not recline the shoes through the footwell floor.
  root.getWorldQuaternion(frameQuaternion).invert();
  const feet=(['Left','Right'] as const).map(side=>({
   upper:required(driver,side+'UpLeg'),knee:required(driver,side+'Leg'),foot:required(driver,side+'Foot'),
   rotation:required(driver,side+'Foot').getWorldQuaternion(quaternion()).premultiply(frameQuaternion),
   target:side==='Left'?anchors.leftFoot:anchors.rightFoot,
  }));
  driver.scale.setScalar(mascot?1.10:fit.driverScale);
  // Fit the mascot's oversized cap inside the original metal roof while
  // retaining the torso and arm lengths needed to reach the wheel.
  if(mascot){
   required(driver,'Head').scale.multiplyScalar(.48);
   fitPinstripeSleeves(driver);
  }
  driver.rotation.x=fit.driverRecline;
  root.updateWorldMatrix(true,true);
  anchors.driverSeat.getWorldPosition(point);hips.parent!.worldToLocal(point);hips.position.copy(point);
  root.updateWorldMatrix(true,true);
  root.getWorldQuaternion(frameQuaternion);
  for(const leg of feet){
   leg.target.getWorldPosition(point);pole.set(0,1,.2).transformDirection(root.matrixWorld);
   solveLimb(leg,point,pole,rotation.copy(frameQuaternion).multiply(leg.rotation),.98);
  }
  // Reuse the suited hero's authored hand curls. Its EUC_Ride_Idle clip is for
  // a different vehicle, so Driving_Idle is the fitted procedural cabin state.
  const fitted=mascot||fitSuitedHands(driver),fingers=new FingerPose(driver,heroClips);
  if(fitted){fingers.holdShaft(true,fit.open);fingers.holdShaft(false,fit.open);}
  else fingers.apply('WeaponGrip');
  for(const [side,sign]of [['Left',1],['Right',-1]] as const){
   const hand=required(driver,side+'Hand');
   const target=sign===1?anchors.leftGrip:anchors.rightGrip;
   const palm=required(driver,side+'HandMiddle1').position.clone().multiplyScalar(.72);
   if(mascot){
    // The pinstripe rig has shorter phalanges and a smaller palm.
    hand.scale.setScalar(1.33);
    palm.set(0,.046,.016);
   }else if(fitted)palm.set(0,.076,.024);
   palm.multiply(hand.scale);
   // Keep a copy of the rim tangent before rotating the knuckles across it.
   const tangent=new T.Vector3(0,sign*normal.z,-sign*normal.y).applyAxisAngle(normal,-sign*restHeight);
   const y=normal.clone().negate().applyAxisAngle(tangent,grip.roll);
   const z=vector().crossVectors(tangent,y);
   const x=tangent.clone().applyAxisAngle(z,sign*grip.cant);
   y.applyAxisAngle(z,sign*grip.cant);
   const orientation=quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
   const curl=mascot?pinstripeCurl[sign===1?0:1]:fit===chryslerFit?chryslerCurl:silverCurl;
   const release=fitted?fitFingers(driver,side,curl):undefined;
   arms.push({release,upper:required(driver,side+'Arm'),knee:required(driver,side+'ForeArm'),foot:hand,sign,target,palm,tangent,rotation:orientation});
  }
  function poseHands(steering:number){
   const turn=steering*fit.turn;
   root.updateWorldMatrix(true,false);
   gripFrame.quaternion.copy(wheel.quaternion).invert().multiply(wheelRest);
   wheel.updateWorldMatrix(true,false);
   gripFrame.updateWorldMatrix(false,false);
   gripFrame.matrixWorld.decompose(point,frameQuaternion,frameScale);
   for(const arm of arms){
    const handTurn=steeringStroke(arm,turn);
    const lift=restHeight-arm.sign*handTurn;
    arm.target.position.set(arm.sign*fit.radius,0,0).applyAxisAngle(normal,-arm.sign*lift).addScaledVector(normal,-fit.offset);
    arm.target.updateWorldMatrix(false,false);
    rotation.copy(frameQuaternion).multiply(deltaRotation.setFromAxisAngle(normal,handTurn));
    // Roll around the local rim tangent as the hand changes height.
    // This keeps the palm seated while the wrist follows the tucked elbow.
    rotation.multiply(deltaRotation.setFromAxisAngle(arm.tangent,-grip.feed*lift));
    rotation.multiply(arm.rotation);
    point.setFromMatrixPosition(arm.target.matrixWorld);
    axis.copy(arm.palm).multiplyScalar(driver.scale.x).applyQuaternion(rotation);
    point.sub(axis);
    pole.set(arm.sign*(grip.out+grip.swing*lift),-1,grip.forward).transformDirection(root.matrixWorld);
    solveLimb(arm,point,pole,rotation,.98);
    shareWristRoll(arm,deltaRotation,axis);
   }
  }
  poseHands(0);
  return {poseHands,arms};
}

/** Player cars only. The five 300 trims share the same seat and wheel. */
export function chryslerDriver(parent:T.Object3D,hero:T.Object3D,clips:T.AnimationClip[]=[]){
 const wheel=required(parent,'WheelRim'),root=anchor('Chrysler_Driver_Rig',parent);
 const driver=independentRig(hero);
 driver.name='Chrysler_Main_Hero';root.add(driver);
 const frame=anchor('Chrysler_Wheel_Grip_Frame',wheel);
 const anchors={
  driverSeat:anchor('Chrysler_Driver_Seat',root,chryslerFit.driverHip),
  leftFoot:anchor('Chrysler_Left_Foot',root,chryslerFit.leftFoot),
  rightFoot:anchor('Chrysler_Right_Foot',root,chryslerFit.rightFoot),
  leftGrip:anchor('Chrysler_Left_Grip',frame),rightGrip:anchor('Chrysler_Right_Grip',frame),
 };
 const {poseHands,arms}=seatDriver(root,driver,wheel,frame,anchors,chryslerFit,clips);
 const head=required(driver,'Head'),spine=required(driver,'Spine');
 const animated=new Set([head,spine,...arms.flatMap(arm=>[arm.upper,arm.knee,arm.foot])]);
 const pose=snapshots(driver).filter(p=>animated.has(p.bone));
 let time=0;
 return {
  driver,anchors,
  update(dt:number,steer:number,reduced:boolean){
   const turn=Number.isFinite(steer)?T.MathUtils.clamp(steer,-1,1):0;
   restore(pose);
   if(!reduced){
    time=(time+(Number.isFinite(dt)?T.MathUtils.clamp(dt,0,.1):0))%3600;
    head.rotateY(turn*.08+Math.sin(time*.42)*.018);
    spine.rotateX(.003*Math.sin(time*1.35));
   }
   poseHands(turn);invalidateAnimatedShadow(root);
  },
  dispose(){
   frame.removeFromParent();root.removeFromParent();
   const skeletons=new Set<T.Skeleton>();
   driver.traverse(o=>{if(o instanceof T.SkinnedMesh)skeletons.add(o.skeleton);});
   for(const skin of skeletons)skin.dispose();
  }
 };
}

/** The long-haired suited hero and Boerboel, seated as one cabin-local assembly.
 * There are no independent occupant rigid bodies to drift during a turn.
 * Geometry/materials stay shared; bones, skeletons and animation state do not. */
export class CadillacCabin{
 readonly root=new T.Group();
 readonly driver:T.Object3D;
 readonly dog:T.Object3D;
 readonly driverAsset:string;
 readonly anchors:{driverSeat:T.Object3D;rearSeat:T.Object3D;driverHead:T.Object3D;dogHead:T.Object3D;leftGrip:T.Object3D;rightGrip:T.Object3D;leftFoot:T.Object3D;rightFoot:T.Object3D};
 private readonly wheel:T.Object3D;
 private readonly gripFrame:T.Object3D;
 private readonly restoreSteeringFit:()=>void;
 private readonly driverHead:T.Object3D;
 private readonly driverSpine:T.Object3D;
 private readonly dogHead:T.Object3D;
 private readonly mixer:T.AnimationMixer;
 private readonly sit:T.AnimationAction;
 private readonly poseHands:(steering:number)=>void;
 private driverPose:BonePose[]=[];
 private motionPose:BonePose[]=[];
 private readonly dogHeadBase=new T.Quaternion();
 private readonly driverBounds:T.Box3;
 private readonly dogBounds:T.Box3;
 private time=0;
 private steering=0;
 private reduced=false;
 private disposed=false;
 private dogState:'Sit_Idle'|'Look_Out_Window'='Sit_Idle';
 private readonly point=vector();
 private readonly axis=vector();
 private readonly cabinInverse=new T.Matrix4();
 private readonly parentRotation=quaternion();
 private readonly deltaRotation=quaternion();

 constructor(model:T.Object3D,hero:T.Object3D,dogAsset:GLTF,heroClips:T.AnimationClip[]=[],mascot=false){
  const body=required(model,'SprungBody');this.wheel=required(model,'SteeringWheel');
  const clip=dogAsset.animations.find(animation=>animation.name==='Dog_Sit');
  if(!clip)throw new Error('Cadillac rear passenger requires the authored Dog_Sit clip');
  this.restoreSteeringFit=fitSteeringColumn(model,this.wheel);
  this.root.name='Cadillac_Cabin_Occupants';body.add(this.root);
  this.driver=independentRig(hero);this.driver.name=mascot?'Cadillac_Pinstripe_Driver':'Cadillac_Main_Hero';
  this.driverAsset=mascot?'DS_Mascot_Suit_01':hero.getObjectByName('DS_Man_01_Dressed_Surface')?'DS_Man_01':hero.getObjectByName('Armored_Rider_Surface')?'DS_Armored_Rider_01':hero.name||'custom';
  this.driver.userData.sourceAsset=this.driverAsset;
  if(this.driverAsset==='DS_Man_01')this.driver.userData.characterLabel='Main Hero · long hair, black suit';
  this.dog=independentRig(dogAsset.scene);this.dog.name='Cadillac_Boerboel';
  fitBoerboelBelly(this.dog);
  this.root.add(this.driver,this.dog);
  this.driverHead=required(this.driver,'Head');
  this.driverSpine=this.driver.getObjectByName('Spine')??required(this.driver,'Chest');
  this.dogHead=required(this.dog,'head');
  this.gripFrame=anchor('Cadillac_Wheel_Grip_Frame',this.wheel);
  this.anchors={
   driverSeat:anchor('Cadillac_Driver_Seat',this.root,CADILLAC_CABIN_FIT.driverHip),
   rearSeat:anchor('Cadillac_Rear_Passenger_Seat',this.root,[CADILLAC_CABIN_FIT.dogPosition[0],CADILLAC_CABIN_FIT.rearCushionY,-.60]),
   driverHead:anchor('Cadillac_Driver_Profile_Target',this.root),
   dogHead:anchor('Cadillac_Boerboel_Head_Target',this.root),
   leftGrip:anchor('Cadillac_Left_Wheel_Grip',this.gripFrame,[.205,0,0]),
   rightGrip:anchor('Cadillac_Right_Wheel_Grip',this.gripFrame,[-.205,0,0]),
   leftFoot:anchor('Cadillac_Left_Footwell',this.root,CADILLAC_CABIN_FIT.leftFoot),
   rightFoot:anchor('Cadillac_Right_Footwell',this.root,CADILLAC_CABIN_FIT.rightFoot),
  };
  this.driver.userData.animationState='Driving_Idle';
  this.driver.userData.animationSource='Procedural seated pose and contact IK';
  this.dog.userData.animationSource='Dog_Sit';
  const seat=seatDriver(this.root,this.driver,this.wheel,this.gripFrame,this.anchors,silverFit,heroClips,mascot);
  this.poseHands=seat.poseHands;
  this.driverPose=snapshots(this.driver);
  const animated=new Set<T.Object3D>([this.driverSpine,this.driverHead,...seat.arms.flatMap(arm=>[arm.upper,arm.knee,arm.foot])]);
  this.motionPose=this.driverPose.filter(pose=>animated.has(pose.bone));
  this.dog.scale.setScalar(CADILLAC_CABIN_FIT.dogScale);
  // A four-degree cabin-space tilt fits the haunch and front paws to the
  // sculpted cushion. The measured bolster is higher than its centre plateau.
  this.dog.rotation.set(0,CADILLAC_CABIN_FIT.dogYaw,CADILLAC_CABIN_FIT.dogRoll,'ZYX');
  this.dog.position.fromArray(CADILLAC_CABIN_FIT.dogPosition);
  this.mixer=new T.AnimationMixer(this.dog);this.sit=this.mixer.clipAction(fitBoerboelClip(clip));this.sit.play();this.mixer.setTime(0);
  this.dogHeadBase.copy(this.dogHead.quaternion);
  // Scan the full posed skin once, including the tail, and ground it to the
  // measured bench. Continuous motion is bounded at the head; no frame scans.
  const dogBox=skinBounds(this.dog,this.root);
  this.dog.position.y+=CADILLAC_CABIN_FIT.rearCushionY+CADILLAC_CABIN_FIT.dogSupportClearance-dogBox.min.y;
  this.driverBounds=skinBounds(this.driver,this.root);
  this.dogBounds=skinBounds(this.dog,this.root);
  this.reset();
 }

 private turnInCabin(bone:T.Object3D,x:number,y:number,z:number,angle:number){
  if(!angle)return;
  // Compose rotations inside the cabin rather than decomposing world skin
  // matrices. Imported breathing scales can shear those matrices slightly;
  // this keeps the same local pose at every vehicle heading and bank angle.
  this.parentRotation.identity();
  for(let parent=bone.parent;parent&&parent!==this.root;parent=parent.parent)this.parentRotation.premultiply(parent.quaternion);
  this.axis.set(x,y,z).applyQuaternion(this.parentRotation.normalize().invert());
  this.deltaRotation.setFromAxisAngle(this.axis,angle);
  bone.quaternion.premultiply(this.deltaRotation);
 }
 private updateTargets(){
  this.root.updateWorldMatrix(true,false);
  this.cabinInverse.copy(this.root.matrixWorld).invert();
  this.driverHead.getWorldPosition(this.point);
  this.anchors.driverHead.position.copy(this.point).applyMatrix4(this.cabinInverse);
  this.dogHead.getWorldPosition(this.point);
  this.anchors.dogHead.position.copy(this.point).applyMatrix4(this.cabinInverse);
 }
 update(dt:number,steering:number,reduced=false){
  if(this.disposed)return;
  const step=Number.isFinite(dt)?T.MathUtils.clamp(dt,0,.1):0;
  this.steering=Number.isFinite(steering)?T.MathUtils.clamp(steering,-1,1):0;this.reduced=reduced;
  if(!reduced)this.time=(this.time+step)%3600;
  restore(this.motionPose);
  if(!reduced){
   this.turnInCabin(this.driverSpine,1,0,0,Math.sin(this.time*1.35)*.003);
   this.turnInCabin(this.driverHead,0,1,0,Math.sin(this.time*.42)*.018+this.steering*.055);
  }
  this.poseHands(this.steering);
  this.dogHead.quaternion.copy(this.dogHeadBase);
  if(reduced)this.mixer.setTime(0);else this.mixer.update(step);
  this.dogHeadBase.copy(this.dogHead.quaternion);
  const glance=reduced?0:Math.sin(this.time*.48)*.08;
  this.turnInCabin(this.dogHead,0,1,0,glance);
  if(!reduced)this.turnInCabin(this.dogHead,1,0,0,Math.sin(this.time*.71)*.012);
  this.dogState=Math.abs(glance)>.025?'Look_Out_Window':'Sit_Idle';this.dog.userData.animationState=this.dogState;
  this.updateTargets();invalidateAnimatedShadow(this.root);
 }
 reset(){
  if(this.disposed)return;
  this.time=0;this.steering=0;restore(this.driverPose);
  this.dogHead.quaternion.copy(this.dogHeadBase);this.sit.reset().play();this.mixer.setTime(0);
  this.dogHeadBase.copy(this.dogHead.quaternion);this.update(0,0,this.reduced);
 }
 diagnostics(){
  return{
   parent:this.root.parent?.name??null,driverAsset:this.driverAsset,driverState:'Driving_Idle',driverAnimation:'procedural seated IK',
   dogState:this.dogState,dogSourceClip:'Dog_Sit',seatBinding:'measured runtime anchors',
   driverScale:this.driver.scale.x,dogScale:CADILLAC_CABIN_FIT.dogScale,
   steeringWheelLift:CADILLAC_CABIN_FIT.steeringWheelLift,
   driverSeat:this.anchors.driverSeat.position.toArray(),rearSeat:this.anchors.rearSeat.position.toArray(),
   driverHead:this.anchors.driverHead.position.toArray(),dogHead:this.anchors.dogHead.position.toArray(),
   driverPoseBounds:bounds(this.driverBounds),dogPoseBounds:bounds(this.dogBounds),
   reducedMotion:this.reduced,disposed:this.disposed,
  };
 }
 dispose(){
  if(this.disposed)return;
  this.disposed=true;this.mixer.stopAllAction();this.mixer.uncacheRoot(this.dog);
  const skeletons=new Set<T.Skeleton>();
  this.root.traverse(object=>{if((object as T.SkinnedMesh).isSkinnedMesh)skeletons.add((object as T.SkinnedMesh).skeleton);});
  for(const skeleton of skeletons)skeleton.dispose();
  this.restoreSteeringFit();
  this.gripFrame.removeFromParent();this.root.removeFromParent();
 }
}
