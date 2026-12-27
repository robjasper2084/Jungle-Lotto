import {Quaternion,type Object3D,type AnimationClip} from 'three';
import {templateFinger} from './templateActions.ts';
export type HandPose='Relaxed'|'WeaponGrip'|'SupportGrip'|'MeleeFist'|'ReloadRelease';
/** Play only finger rotations from the Blender-authored additive hand clips.
 * Body/arm IK owns every other joint, so holding a gun never freezes footwork. */
export class FingerPose {
 private joints:{bone:Object3D;side:string;shaft:number;handle:number;rest:Quaternion;poses:Partial<Record<HandPose,Quaternion>>}[]=[];
 constructor(root:Object3D,clips:AnimationClip[]){
  root.traverse(bone=>{const match=/^(Left|Right)Hand(?:Index|Middle|Ring|Pinky|Thumb)[123]$/.exec(bone.name);if(!match)return;
   const poses:Partial<Record<HandPose,Quaternion>>={};
   for(const clip of clips){if(!clip.name.startsWith('Hand_'))continue;const track=clip.tracks.find(t=>t.name===bone.name+'.quaternion');if(track)poses[clip.name.slice(5) as HandPose]=new Quaternion().fromArray(track.values,track.values.length-4).normalize();}
   // The pinky has a shorter reach and the opposed thumb curls on a
   // different axis. Match both authored hands to 30 and 48 mm grips.
   const pinky=bone.name.includes('Pinky'),thumb=bone.name.includes('Thumb');
   const shaft=thumb?.26:pinky?(match[1]==='Left'?.57:.64):.13;
   const handle=thumb?0:pinky?.96:bone.name.includes('Middle')?.46:.60;
   this.joints.push({bone,side:match[1],shaft,handle,rest:bone.quaternion.clone(),poses});
  });
 }
 get jointCount(){return this.joints.length;}
  /** Relaxed runner hands: curl along each glove's authored finger axes. */
  softenRun(speed:number){
   const weight=Math.max(0,Math.min(1,(Math.abs(speed)-3.2)/2.2))*.72;
   for(const j of this.joints)if(j.poses.MeleeFist)j.bone.quaternion.slerp(j.poses.MeleeFist,weight);
  }
 /** Soft curl at rest, firmer under load and open for counterbalance. */
 ride(left:number,right:number){
  for(const j of this.joints)if(j.poses.MeleeFist)
   j.bone.quaternion.slerp(j.poses.MeleeFist,Math.max(0,Math.min(.52,j.side==='Left'?left:right)));
 }
 /** Ramp the authored curl with the actual handle contact. */
 holdHandle(left:boolean,weight:number){
  if(weight<=0)return;
  for(const j of this.joints)if((j.side==='Left')===left&&j.poses.SupportGrip)
   j.bone.quaternion.slerp(j.poses.SupportGrip,Math.min(1,weight));
 }
 /** Curl around a round tool, from a slim shaft to a wide T-handle.
  * Blend to a relaxed pose while changing tools or resting. */
 holdShaft(left:boolean,wide=0,release=0){
  for(const j of this.joints){
   if((j.side==='Left')!==left)continue;
   const {MeleeFist,SupportGrip,Relaxed}=j.poses;
   const q=j.bone.quaternion.copy(MeleeFist??j.rest);
   if(SupportGrip)q.slerp(SupportGrip,j.shaft+(j.handle-j.shaft)*wide);
   if(release>0)q.slerp(Relaxed??j.rest,release);
  }
 }
 /** Retarget the template's grip muscles to each glove's authored curl axis. */
 applyTemplateGrip(){
  for(const j of this.joints){if(j.side!=='Right'||!j.poses.WeaponGrip)continue;
   const match=/Hand(Index|Middle|Ring|Pinky|Thumb)([123])$/.exec(j.bone.name);if(!match)continue;
   const stretch=templateFinger(match[1],Number(match[2]));
   const curl=Math.max(.25,Math.min(1.15,(1-stretch)*.68));
   j.bone.quaternion.copy(j.poses.Relaxed??j.rest).slerp(j.poses.WeaponGrip,curl);
  }
 }
 apply(left:HandPose='Relaxed',right:HandPose=left,release=0){
  for(const j of this.joints){const pose=j.side==='Left'?left:right;j.bone.quaternion.copy(j.poses[pose]??j.rest);
   if(j.side==='Left'&&release>0&&j.poses.ReloadRelease)j.bone.quaternion.slerp(j.poses.ReloadRelease,Math.max(0,Math.min(1,release)));
  }
 }
}
