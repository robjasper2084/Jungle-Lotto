import * as T from 'three';
import {boerboelRun} from './boerboelRun.ts';
import {boerboelTrot} from './boerboelTrot.ts';

// Timing is shared by the mixer and terrain contacts. A trot lands in
// diagonal pairs. In the gallop each pair has a trailing and a leading paw.
export const strideTravel=(run:number)=>T.MathUtils.lerp(boerboelTrot.travel,boerboelRun.travel,run);
export function pawInStance(name:string,phase:number,run:number){
 const foot=name as keyof typeof boerboelRun.landings;
 const landing=T.MathUtils.lerp(boerboelTrot.landings[foot],boerboelRun.landings[foot],run);
 // Unlock before heel lift so the terrain solver preserves the toe roll.
 return (phase-landing+1)%1<T.MathUtils.lerp(boerboelTrot.planted,boerboelRun.planted,run);
}

// A blend of two planted rotations can extend a leg below both source
// poses. Sample the contact edge of each paw at several pitch angles in
// the bind pose so the mixer only needs a few skinned points per frame.
export function pawSupportIndices(mesh:T.SkinnedMesh){
 const {position,skinWeight,skinIndex}=mesh.geometry.attributes;
 const indices=new Set<number>();
 mesh.skeleton.bones.forEach((bone,id)=>{
  if(!/^(front|hind)_paw_[LR]$/.test(bone.name))return;
  const pad:number[]=[];
  for(let i=0;i<position.count;i++){
   if(position.getY(i)<.04&&skinIndex.getX(i)===id&&skinWeight.getX(i)>.95)pad.push(i);
  }
  if(!pad.length)return;
  for(const pitch of [-.6,-.3,0,.3,.6,.9,1.2]){
   const c=Math.cos(pitch),s=Math.sin(pitch);
   const y=(i:number)=>position.getY(i)*c-position.getZ(i)*s;
   indices.add(pad.reduce((a,b)=>y(a)<y(b)?a:b));
  }
 });
 return [...indices];
}

const turn=(pitch:number,spread=0)=>new T.Quaternion().setFromEuler(new T.Euler(pitch,0,spread));

// The front pads rise slightly as the chest arcs back between the idle and
// seated poses. Fold the rear legs so the hocks follow that same support
// plane. Merely interpolating the end rotations drives them below the floor.
export function seatedHindPose(sit:number,sign:number){
 const pelvis=turn(1.359703-.82*sit);
 const hip=new T.Vector3(-sign*(.115+.012*sit),-.092891+.032891*sit,-.091495-.015505*sit);
 const height=.58-.39*sit+hip.clone().applyQuaternion(pelvis).y;
 const hockY=.16+.014*Math.sin(Math.PI*sit);
 const spread=sign*.208*sit,lean=-sign*.118*sit;
 // Fold each hock slightly farther forward to support the lower flank.
 // The equations below keep the pads level as the stifles move.
 const shinPitch=T.MathUtils.lerp(3.60524,2.856,sit);
 const kneeY=hockY-.223607*Math.cos(shinPitch)*Math.cos(lean);
 const thighPitch=Math.acos(T.MathUtils.clamp((kneeY-height)/(.291548*Math.cos(spread)),-1,1));
 const thigh=turn(thighPitch,spread),shin=turn(shinPitch,lean);
 return {hip,upper:pelvis.invert().multiply(thigh),lower:thigh.invert().multiply(shin),paw:shin.invert().multiply(turn(3.22833))};
}

// Fit the shipped DS_Boerboel_Elmwood rig in its +Z forward frame. Author
// private clip keys once, leaving the GLB and all other actions untouched.
export function fitBoerboelClip(source:T.AnimationClip){
 const clip=source.clone();
 if((source.name!=='Dog_Sit'&&source.name!=='Dog_Run'&&source.name!=='Dog_Trot')||!clip.tracks.some(t=>t.name==='hind_upper_L.quaternion'))return clip;
 const keys=new Map<string,number[]>(),times:number[]=[];
 function key(name:string,value:T.Vector3|T.Quaternion){
  let track=keys.get(name);
  if(!track){track=[];keys.set(name,track);}
  track.push(...value.toArray());
 }
 if(clip.name==='Dog_Sit'){
  // Let the broad thighs clear the ribs, with the hocks tucked inside
  // the stifles and the paw pads level. Both legs retain their bone lengths.
  for(const side of ['L','R']){
   const pose=seatedHindPose(1,side==='L'?1:-1);
   key('hind_upper_'+side+'.position',pose.hip);
   key('hind_upper_'+side+'.quaternion',pose.upper);
   key('hind_lower_'+side+'.quaternion',pose.lower);
   key('hind_paw_'+side+'.quaternion',pose.paw);

   // In the seated chest frame the elbows were behind the shoulders,
   // leaving the wrists angled out in front. Stack the forearms over the
   // pads with a little clearance on each side of the broad chest.
   const sign=side==='L'?1:-1;
   const shoulder=turn(3.10,-sign*.018),forearm=turn(2.90,sign*.035);
   key('front_upper_'+side+'.position',new T.Vector3(-sign*.125,.219698,.083848));
   key('front_upper_'+side+'.quaternion',turn(-.553401).multiply(shoulder));
   key('front_lower_'+side+'.quaternion',shoulder.invert().multiply(forearm));
   key('front_paw_'+side+'.quaternion',forearm.invert().multiply(turn(2.083186)));
  }
  times.push(0);
 }else{
  const action=clip.name==='Dog_Run'?boerboelRun:boerboelTrot;
  // Restore the Blender action in the shared distance-based stride cycle.
  for(let i=0;i<=action.samples;i++)times.push(i/action.samples*clip.duration);
  for(const [name,values] of Object.entries(action.tracks)){
   if(name.endsWith('.position'))keys.set(name,values.map(v=>v/100000));
   else for(const angle of values)key(name,turn(angle/100000));
  }
 }
 for(const track of clip.tracks){
  const values=keys.get(track.name);if(!values)continue;
  track.times=new Float32Array(times);track.values=new Float32Array(values);
  track.setInterpolation(T.InterpolateLinear);
 }
 return clip;
}

const fittedBodies=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
/** The exported abdomen follows both hind shins. When those rotate into
 * a sit, the skin is pulled up into the pelvis. Return medial belly weight
 * to the trunk, feathered at the flanks and hips in the original bind pose. */
export function fitBoerboelBelly(root:T.Object3D){
 const body=root.getObjectByName('Boerboel_Body');
 if(!(body instanceof T.SkinnedMesh))return;
 const source:T.BufferGeometry=body.geometry;
 const cached=fittedBodies.get(source);
 if(cached){body.geometry=cached;return;}
 const {position,skinIndex,skinWeight}=source.attributes;
 const pelvis=body.skeleton.bones.findIndex(b=>b.name==='pelvis');
 if(pelvis<0||!position||!skinIndex||!skinWeight)return;
 const hind=body.skeleton.bones.map(b=>/^hind_upper_[LR]$/.test(b.name)?1:/^hind_lower_[LR]$/.test(b.name)?2:0);
 const weights=skinWeight.clone(),smooth=T.MathUtils.smoothstep;
 for(let i=0;i<position.count;i++){
  const x=Math.abs(position.getX(i)),y=position.getY(i),z=position.getZ(i);
  if(x>=.147||y<=.315||y>=.59||z<=-.565||z>=-.10)continue;
  const front=.405+.43*smooth(y,.35,.418),rear=.55-.22*smooth(y,.36,.45);
  const mix=(1-smooth(x,.08,.147))*smooth(y,.315,.358)*(1-smooth(y,.438,.59))
   *T.MathUtils.lerp(rear,front,smooth(z,-.46,-.31))*smooth(z,-.565,-.465)*(1-smooth(z,-.18,-.10));
  let slot=-1;
  for(let k=0;k<4;k++)if(skinIndex.getComponent(i,k)===pelvis)slot=k;
  if(slot<0)continue;
  let shift=0;
  for(let k=0;k<4;k++)if(hind[skinIndex.getComponent(i,k)]){
   const w=skinWeight.getComponent(i,k);
   weights.setComponent(i,k,w*(1-mix));shift+=w*mix;
  }
  // The UV seam on each thigh duplicates vertices with different joint
  // weights. Fade both sides to one continuous pelvis/leg blend.
  const seam=smooth(x,.063,.092)*(1-smooth(x,.114,.15))*smooth(y,.36,.41)
   *(1-smooth(y,.49,.55))*(1-smooth(z,-.51,-.47));
  if(seam>0){
   const leg=.46+2*(x-.10)-1.8*(y-.47);
   for(let k=0;k<4;k++)if(hind[skinIndex.getComponent(i,k)]){
    const w=weights.getComponent(i,k);
    const target=hind[skinIndex.getComponent(i,k)]===1?leg:0;
    const delta=(target-w)*seam;
    weights.setComponent(i,k,w+delta);shift-=delta;
   }
  }
  weights.setComponent(i,slot,skinWeight.getComponent(i,slot)+shift);
 }
 // Match the gallop ear fitter. The skeleton and mixer stay per dog, and
 // only the corrected skin weights need a new immutable vertex buffer.
 const geometry=new T.BufferGeometry();
 for(const [name,attribute] of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
 geometry.setIndex(source.index);
 geometry.groups=source.groups.slice();
 geometry.morphAttributes={...source.morphAttributes};
 geometry.morphTargetsRelative=source.morphTargetsRelative;
 geometry.setAttribute('skinWeight',weights);
 fittedBodies.set(source,geometry);fittedBodies.set(geometry,geometry);
 body.geometry=geometry;
}
