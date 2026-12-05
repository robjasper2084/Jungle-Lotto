import * as T from 'three';
import {solveLimb,type LimbChain} from '../../runtime/ride-core/src/limbIK.ts';
import {invalidateAnimatedShadow} from '../../runtime/ride-core/src/shadowBudget.ts';
import type {HeroSwimmingController} from './heroSwimming.ts';

export type HeroSwimmingRig={root:T.Object3D;ground:T.Object3D;lean:T.Object3D;rider:T.Object3D;vehicle:T.Object3D;hips?:T.Object3D;head?:T.Object3D;neck?:T.Object3D;arms:LimbChain[];legs:LimbChain[];bones:{o:T.Object3D;p:T.Vector3;q:T.Quaternion}[]};
const point=new T.Vector3(),hip=new T.Vector3(),desired=new T.Vector3(),right=new T.Vector3(),forward=new T.Vector3(),up=new T.Vector3(0,1,0),rotation=new T.Quaternion();

/** Pose-only layer applied after ThreeRiderView.apply. It uses the actual cloned
 * rig, restores no game coordinates, and never advances movement or water time. */
export class HeroSwimmingView{
 private rig:HeroSwimmingRig;private saved:{o:T.Object3D;p:T.Vector3;q:T.Quaternion;restP:T.Vector3;restQ:T.Quaternion}[];
 private scene:T.Scene;private spray:T.Points;private positions=new Float32Array(28*3);private velocity=new Float32Array(28*3);private ages=new Float32Array(28).fill(2);
 private material:T.ShaderMaterial;private phase=0;private priorSplash=0;private disposed=false;
 private riderPosition=new T.Vector3();private riderRotation=new T.Quaternion();
 constructor(scene:T.Scene,rig:HeroSwimmingRig){
  this.rig=rig;this.scene=scene;this.saved=rig.bones.map(b=>({o:b.o,p:new T.Vector3(),q:new T.Quaternion(),restP:b.p,restQ:b.q}));
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('age',new T.BufferAttribute(this.ages,1).setUsage(T.DynamicDrawUsage));
  this.material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{pixelScale:{value:100}},vertexShader:'attribute float age; varying float fade; uniform float pixelScale; void main(){fade=max(0.,1.-age);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(pixelScale*(.022+.016*fade)/max(.1,-p.z),1.,7.);}',fragmentShader:'varying float fade;void main(){float d=length(gl_PointCoord-.5);float a=(1.-smoothstep(.14,.5,d))*fade*.58;if(a<.006)discard;gl_FragColor=vec4(.72,.89,.88,a);#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
  // Keep shader chunks on their own preprocessor lines.
  this.material.fragmentShader=this.material.fragmentShader.replace(';#include',';\n#include');
  this.spray=new T.Points(geometry,this.material);this.spray.name='Player water entry splash';this.spray.visible=false;this.spray.frustumCulled=false;scene.add(this.spray);
 }
 apply(state:HeroSwimmingController,dt:number,reduced=false){
  if(this.disposed)return;this.splash(state,dt,reduced);
  if(!state.active||state.blend<.001)return;
  const h=this.rig,weight=Math.min(1,state.blend),moving=state.mode==='swimming'||state.mode==='diving'||state.mode==='surfacing';
  this.phase=reduced?.2:state.phase;const phase=this.phase*Math.PI*2,pitch=moving?.74:.12;
  this.riderPosition.copy(h.rider.position);this.riderRotation.copy(h.rider.quaternion);
  for(const b of this.saved){b.p.copy(b.o.position);b.q.copy(b.o.quaternion);b.o.position.copy(b.restP);b.o.quaternion.copy(b.restQ);}
  h.ground.position.y=0;h.ground.quaternion.identity();h.lean.quaternion.identity();h.rider.position.set(0,0,0);h.rider.rotation.set(pitch,0,reduced?0:Math.sin(phase)*.025);h.root.updateMatrixWorld(true);
  if(h.hips){
   h.hips.getWorldPosition(hip);h.root.localToWorld(desired.set(0,moving?.78:.95,0));
   h.rider.position.add(h.rider.parent!.worldToLocal(desired).sub(h.rider.parent!.worldToLocal(hip)));h.root.updateMatrixWorld(true);
  }
  right.set(1,0,0).transformDirection(h.root.matrixWorld);forward.set(0,0,1).transformDirection(h.root.matrixWorld);
  // The head follows the travel direction while the torso leans into the stroke.
  if(h.head){rotation.setFromAxisAngle(right,-pitch*.62).multiply(h.head.getWorldQuaternion(new T.Quaternion()));h.head.quaternion.copy(h.head.parent!.getWorldQuaternion(new T.Quaternion()).invert().multiply(rotation));}
  for(let i=0;i<h.arms.length;i++){
   const limb=h.arms[i],side=i===0?1:-1,a=phase+i*Math.PI;
   point.set(side*(moving?.34+.12*Math.sin(a):.42+.07*Math.sin(a)),moving?.98+.13*Math.sin(a):1.13+.05*Math.cos(a),moving?.20+.53*Math.cos(a):.13+.22*Math.cos(a));
   h.root.localToWorld(point);solveLimb(limb,point,forward.clone().multiplyScalar(-.4).addScaledVector(right,side*.8).addScaledVector(up,-.3),undefined,.96);
  }
  for(let i=0;i<h.legs.length;i++){
   const limb=h.legs[i],side=i===0?1:-1,a=phase*2+i*Math.PI;
   point.set(side*(moving?.14:.23),moving?.29+.07*Math.sin(a):.08+.06*Math.sin(a),moving?-.63+.08*Math.cos(a):-.05+.12*Math.cos(a));
   h.root.localToWorld(point);solveLimb(limb,point,forward.clone().addScaledVector(right,side*.15),undefined,.97);
  }
  if(weight<.999){for(const b of this.saved){b.o.position.lerpVectors(b.p,b.o.position,weight);b.o.quaternion.slerpQuaternions(b.q,b.o.quaternion,weight);}h.rider.position.lerpVectors(this.riderPosition,h.rider.position,weight);h.rider.quaternion.slerpQuaternions(this.riderRotation,h.rider.quaternion,weight);}
  h.root.updateMatrixWorld(true);invalidateAnimatedShadow(h.root);
 }
 private splash(state:HeroSwimmingController,dt:number,reduced:boolean){
  const entry=state.splash>this.priorSplash+.05;this.priorSplash=state.splash;
  if(entry){const p=state.position;
   for(let i=0;i<this.ages.length;i++){
    const a=i*2.399963229728653,r=.18+(i%4)*.06;
    this.positions[i*3]=p.x+Math.cos(a)*r;this.positions[i*3+1]=state.surface+.015;this.positions[i*3+2]=p.z+Math.sin(a)*r;
    this.velocity[i*3]=reduced?0:Math.cos(a)*(.22+(i%5)*.08);this.velocity[i*3+1]=reduced?0:.38+(i%7)*.07;this.velocity[i*3+2]=reduced?0:Math.sin(a)*(.22+(i%5)*.08);this.ages[i]=0;
   }
  }
  const elapsed=Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;let live=false;
  for(let i=0;i<this.ages.length;i++)if(this.ages[i]<1){
   this.ages[i]+=elapsed*1.6;live||=this.ages[i]<1;
   if(!reduced){this.velocity[i*3+1]-=elapsed*2.8;for(let axis=0;axis<3;axis++)this.positions[i*3+axis]+=this.velocity[i*3+axis]*elapsed;}
  }
  this.spray.visible=live;this.spray.geometry.attributes.position.needsUpdate=true;this.spray.geometry.attributes.age.needsUpdate=true;
 }
 setViewportHeight(height:number){this.material.uniforms.pixelScale.value=Math.max(1,Math.min(4320,height));}
 dispose(){if(this.disposed)return;this.disposed=true;this.scene.remove(this.spray);this.spray.geometry.dispose();this.material.dispose();}
}
