import * as T from 'three';
import type {RidePose} from '../../runtime/ride-core/src/controller.ts';
import type {ThreeRiderView} from '../../runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';

type Rig=Pick<ThreeRiderView,'root'|'rider'|'vehicle'|'neck'|'head'|'lean'>;
export const LOOK_START=.54, LOOK_FULL=1.10;
export function unicycleLookWeight(active:boolean,p:RidePose,pitch:number){
 return active && !p.footMode && !p.footBlend && !p.crashMotion && !p.crashBlend && Number.isFinite(pitch)
  ? T.MathUtils.smoothstep(pitch,LOOK_START,LOOK_FULL) : 0;
}

// The armor is one connected skin. Reuse its bind matrices, live palette,
// attributes and materials. Only the index lists for the legs are new.
function firstPersonLegs(rider:T.Object3D){
 const legs=new T.Group();
 legs.name='First-person EUC legs';
 legs.visible=false;
 rider.getObjectByName('Armored_Rider_Surface')?.traverse(source=>{
  if(!(source instanceof T.SkinnedMesh)||source.userData.referenceInk)return;
  const {geometry,skeleton}=source;
  const {skinIndex,skinWeight}=geometry.attributes;
  if(!skinIndex||!skinWeight||!geometry.index)return;
  const joints=skeleton.bones.map((bone:T.Bone)=>/^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase))$/.test(bone.name));
  const mask=new Uint8Array(skinIndex.count);
  for(let i=0;i<mask.length;i++){
   let weight=0;
   for(let k=0;k<4;k++)if(joints[skinIndex.getComponent(i,k)])weight+=skinWeight.getComponent(i,k);
   mask[i]=Number(weight>=.5);
  }
  const indices:number[]=[],triangles=geometry.index.array;
  for(let i=0;i<triangles.length;i+=3){
   const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
   if(mask[a]&&mask[b]&&mask[c])indices.push(a,b,c);
  }
  if(!indices.length)return;
  const part=new T.BufferGeometry();
  for(const name of Object.keys(geometry.attributes))part.setAttribute(name,geometry.getAttribute(name));
  part.setIndex(indices);
  const mesh=new T.SkinnedMesh(part,source.material);
  mesh.bindMode=source.bindMode;
  mesh.bind(skeleton,source.bindMatrix);
  mesh.frustumCulled=false;
  mesh.receiveShadow=source.receiveShadow;
  mesh.userData.presentationOnly=true;
  mesh.raycast=()=>{};
  legs.add(mesh);
 });
 return legs;
}

/** Applied once after the normal pose and before camera placement. Rotation
 * lives for this frame only. ThreeRiderView restores the bind pose on apply. */
export class UnicycleLook {
 readonly legs:T.Group;
 private readonly palettes=new Set<T.Skeleton>();
 private showing=false;
 private readonly target=new T.Vector3();
 private readonly delta=new T.Vector3();
 private readonly axis=new T.Vector3();
 private readonly inverse=new T.Quaternion();
 private readonly rotation=new T.Quaternion();
 private readonly chassis:T.Object3D;
 private readonly center=new T.Vector3();
 constructor(hero:Rig){
  this.legs=firstPersonLegs(hero.rider);
  for(const mesh of this.legs.children)if(mesh instanceof T.SkinnedMesh)this.palettes.add(mesh.skeleton);
  hero.root.add(this.legs);
  this.chassis=hero.vehicle.getObjectByName('Upper_Chassis')??hero.vehicle;
  if(this.chassis instanceof T.Mesh){
   const geometry=this.chassis.geometry;
   if(!geometry.boundingBox)geometry.computeBoundingBox();
   geometry.boundingBox.getCenter(this.center);
  }else this.center.y=.42;
 }
 private bend(bone:T.Object3D|undefined,angle:number){
  if(!bone?.parent)return;
  bone.parent.getWorldQuaternion(this.inverse).invert();
  this.delta.copy(this.axis).applyQuaternion(this.inverse);
  bone.quaternion.premultiply(this.rotation.setFromAxisAngle(this.delta,angle));
  bone.updateWorldMatrix(false,false);
 }
 aim(hero:Rig,weight:number,first:boolean){
  this.legs.visible=first&&weight>0;
  const entering=this.legs.visible&&!this.showing;
  this.showing=this.legs.visible;
  if(weight<=0)return;
  this.chassis.localToWorld(this.target.copy(this.center));
  if(!hero.head)return;
  hero.head.getWorldPosition(this.delta);
  this.delta.subVectors(this.target,this.delta);
  this.axis.set(1,0,0).transformDirection(hero.lean.matrixWorld);
  const angle=Math.atan2(-this.delta.y,Math.hypot(this.delta.x,this.delta.z));
  const bend=T.MathUtils.clamp(angle,0,.96)*weight;
  this.bend(hero.neck,bend*.58);
  this.bend(hero.head,bend*.42);
  hero.head.updateWorldMatrix(true,true);
  // Three's previous shadow pass can mark this shared skeleton current for
  // the next color pass. Refresh once when switching to the legs-only skin.
  if(entering)for(const skeleton of this.palettes)skeleton.update();
 }
 // At vertical, world up is parallel to the sightline. Turn the up vector
 // toward the road ahead to avoid a 180-degree flip through the nadir.
 orient(camera:T.PerspectiveCamera,aim:T.Vector3,forward:T.Vector3,weight:number){
  const up=this.delta.copy(camera.up);
  camera.up.lerp(forward,weight);
  camera.lookAt(aim);
  camera.up.copy(up);
 }
 // Replace chase lag progressively. At riding speed a lagging eye can be
 // over a metre behind the pedals even when the controller is looking down.
 frame(eye:T.Vector3,aim:T.Vector3,forward:T.Vector3,weight:number){
  if(weight<=0)return;
  // Keep the handle between the knees and the toes just beyond it. Aim
  // nearer the contact patch than the eye, including at maximum bank.
  this.delta.copy(this.target).addScaledVector(forward,.59);
  this.delta.y=eye.y-.34;
  eye.lerp(this.delta,weight);
  this.delta.copy(this.target).addScaledVector(forward,.27).sub(eye).normalize();
  aim.sub(eye).normalize().lerp(this.delta,weight).normalize().multiplyScalar(15).add(eye);
 }
}
