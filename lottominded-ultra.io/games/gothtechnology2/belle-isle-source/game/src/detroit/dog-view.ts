import * as T from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import type {DogCompanion} from './companion.ts';
import {DogPawIK} from '../belle/dogPawIK.ts';
import type {DogPawSurface} from '../belle/dogGroundContacts.ts';

import {DogFooting} from './dog-footing.ts';

export type WaterFooting={paddle:number;wet:number;rock:boolean;floor:(x:number,z:number)=>number;reduced?:boolean;
  last?:{x:number;y:number;z:number;heading:number};alpha?:number};

export class DogView {
  root=new T.Group();model:T.Object3D;mixer:T.AnimationMixer;
  private ground=new T.Group();private actions:T.AnimationAction[];private weights=[1,0,0];
  private phase=0;private seated?:T.AnimationAction;private lying?:T.AnimationAction;
  private accents:{node:T.Object3D;base:T.Quaternion;kind:string}[]=[];
  private paddles:{node:T.Object3D;base:T.Quaternion;kind:string;side:number}[]=[];
  private supports:{mesh:T.SkinnedMesh;indices:number[]}[]=[];
  private supportPoint=new T.Vector3();private supportMatrix=new T.Matrix4();private groundInverse=new T.Matrix4();
  private supportAge=1;private supportSit=-1;private supportLie=-1;private supportLift=0;
  private pawIK?:DogPawIK;
  gait='idle';
  private footing?:DogFooting;
  private wetCoats:{m:T.MeshStandardMaterial;color:T.Color;rough:number}[]=[];
  private lastWet=0;
  private paddling=0;
  private swimPhase=0;
  private setWet(wet:number){
    if(this.lastWet===wet)return;
    // The cabin dog shares the source. Never darken the shared materials.
    if(!this.wetCoats.length)this.model.traverse(o=>{
      const mesh=o as T.Mesh;if(!mesh.isMesh)return;
      const copy=(src:T.Material)=>{
        if(!(src instanceof T.MeshStandardMaterial))return src;
        const m=src.clone();m.onBeforeCompile=src.onBeforeCompile;m.customProgramCacheKey=src.customProgramCacheKey;
        this.wetCoats.push({m,color:m.color.clone(),rough:m.roughness});return m;
      };
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(copy):copy(mesh.material);
    });
    for(const {m,color,rough} of this.wetCoats){
      m.color.copy(color).multiplyScalar(1-.32*wet);
      m.roughness=T.MathUtils.lerp(rough,.31,wet);
    }
    this.lastWet=wet;
  }
  constructor(asset:GLTF,coat:'fawn'|'chestnut'='fawn'){
    this.model=clone(asset.scene);this.root.name='Digital Static Boerboel companion';
    this.root.add(this.ground);this.ground.add(this.model);
    this.model.traverse(o=>{const m=o as T.Mesh;if(m.isMesh){m.castShadow=m.receiveShadow=true;m.frustumCulled=false;if(coat==='chestnut'){const tint=(original:T.Material)=>{const material=original.clone() as T.MeshStandardMaterial;if(material.color)material.color.multiply(new T.Color('#cfa17c'));return material;};m.material=Array.isArray(m.material)?m.material.map(tint):tint(m.material);}}});
    this.mixer=new T.AnimationMixer(this.model);
    this.actions=['Dog_Idle','Dog_Trot','Dog_Run'].map(name=>{
      const clip=asset.animations.find(c=>c.name===name);if(!clip)throw new Error('Missing companion animation: '+name);
      const fixed=clip.clone();fixed.tracks=fixed.tracks.filter(t=>!t.name.startsWith('tail.'));
      return this.mixer.clipAction(fixed).setEffectiveWeight(name==='Dog_Idle'?1:0).play();
    });
    this.mixer.update(0);
    for(const [name,key]of [['Dog_Sit','seated'],['Dog_Down','lying']] as const){const clip=asset.animations.find(c=>c.name===name);if(clip){const fixed=clip.clone();fixed.tracks=fixed.tracks.filter(t=>!t.name.startsWith('tail.'));this[key]=this.mixer.clipAction(fixed).setEffectiveWeight(0).play();}}
    for(const kind of ['head','jaw']){const node=this.model.getObjectByName(kind);if(node)this.accents.push({node,base:node.quaternion.clone(),kind});}
    for(const kind of ['front_upper','front_lower','front_paw','hind_upper','hind_lower','hind_paw'])for(const side of [-1,1]){
      const node=this.model.getObjectByName(kind+(side<0?'_L':'_R'));if(node)this.paddles.push({node,base:node.quaternion.clone(),kind,side});
    }
    const neck=this.model.getObjectByName('neck');if(neck)this.paddles.push({node:neck,base:neck.quaternion.clone(),kind:'neck',side:0});
    this.model.traverse(o=>{const mesh=o as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;const p=mesh.geometry.getAttribute('position');this.supports.push({mesh,indices:Array.from({length:p.count},(_,i)=>i).filter(i=>p.getY(i)<.7)});});
  }
  setPawSurface(surface:DogPawSurface|null){this.pawIK?.restore();this.pawIK=surface?new DogPawIK(this.model,surface):undefined;}
  resetPaws(){this.pawIK?.reset();}
  pawSnapshot(){return this.pawIK?.snapshot()??null;}
  update(dog:DogCompanion,dt:number,surface?:WaterFooting){
    if(surface){this.pawIK?.restore();this.updateWaterFooting(dog,dt,surface);return;}
    this.footing?.restore();
    this.root.position.set(dog.x,dog.y+.018,dog.z);this.root.rotation.y=dog.heading;
    this.ground.rotation.set(dog.groundPitch,0,dog.groundRoll);
    const move=T.MathUtils.smoothstep(dog.speed,.05,.55),run=T.MathUtils.smoothstep(dog.speed,2.2,4.5);
    const pose=dog as DogCompanion&{sit?:number;lie?:number;excitement?:number;barking?:number;lookYaw?:number;swimBlend?:number;paddlePhase?:number;waterMode?:string;reducedMotion?:boolean;clamberBlend?:number};
    const swim=T.MathUtils.clamp(pose.swimBlend??0,0,1),goals=[1-move*(1-swim),move*(1-run)*(1-swim),move*run*(1-swim)],blend=1-Math.exp(-dt*9);
    const supportPose=swim<.08&&(pose.sit??0)+(pose.lie??0)<.12?this.pawIK?.bodyPose(dog.x,dog.y,dog.z,dog.heading):null;
    if(supportPose)this.ground.rotation.set(supportPose.pitch,0,supportPose.roll);
    const lie=this.lying?Math.max(0,Math.min(1,pose.lie??0))*(1-swim):0,sit=this.seated?Math.max(0,Math.min(1-lie,pose.sit??0))*(1-swim):0;
    this.seated?.setEffectiveWeight(sit);this.lying?.setEffectiveWeight(lie);
    for(let i=0;i<3;i++){this.weights[i]+=(goals[i]-this.weights[i])*blend;this.actions[i].setEffectiveWeight(this.weights[i]*(1-sit-lie));}
    // Share a stride phase so switching gaits cannot randomly cross the legs.
    // Cycle travel is stride length / stance fraction from the baked Blender clips.
    const cycleTravel=T.MathUtils.lerp(.38/.55,.46/.24,run);
    this.phase=(this.phase+dog.speed*dt/cycleTravel)%1;
    for(const action of this.actions.slice(1)){
      action.setEffectiveTimeScale(0);
      action.time=this.phase*action.getClip().duration;
    }
    this.gait=swim>.5?'swim':pose.waterMode==='wading'?'wade':(pose.clamberBlend??0)>.1?'clamber':lie>.5?'down':sit>.5?'sit':dog.speed<.15?'idle':dog.speed<3.2?'trot':'run';
    // Remove last frame's additive pose before the mixer (also when paused).
    this.pawIK?.restore();
    for(const accent of this.accents)accent.node.quaternion.copy(accent.base);
    for(const limb of this.paddles)limb.node.quaternion.copy(limb.base);
    this.mixer.update(dt);
    // Water propulsion has a recovery fold followed by a backward power
    // stroke. Opposed forelegs and delayed hind legs keep a steady body;
    // this is a dedicated additive paddle, not an accelerated ground trot.
    for(const limb of this.paddles){
      limb.base.copy(limb.node.quaternion);if(swim<=.001)continue;
      const phase=(pose.reducedMotion?0:(pose.paddlePhase??0))*Math.PI*2+(limb.side>0?Math.PI:0)+(limb.kind.startsWith('hind')?.65:0);
      const stroke=Math.sin(phase),recovery=Math.max(0,Math.cos(phase));
      const bend=limb.kind==='neck'?-.14:limb.kind.endsWith('upper')?.34+stroke*.52:limb.kind.endsWith('lower')?-.22-recovery*.55:.14+recovery*.24;
      limb.node.rotateX(bend*swim);
    }
    for(const accent of this.accents){
      accent.base.copy(accent.node.quaternion);
      if(pose.excitement===undefined)continue;
      if(accent.kind==='head')accent.node.rotateZ(pose.lookYaw??0);
      if(accent.kind==='jaw'&&pose.barking)accent.node.rotateX(Math.max(0,Math.sin((1.3-pose.barking)*Math.PI*5))*.16);
    }
    // Ground the visible skin, including the seated haunch, not only the rig origin.
    this.supportAge+=dt;this.ground.position.y=0;
    if(sit+lie>.001&&(this.supportAge>.2||Math.abs(sit-this.supportSit)>.02||Math.abs(lie-this.supportLie)>.02)){
      this.root.updateMatrixWorld(true);this.groundInverse.copy(this.ground.matrixWorld).invert();let floor=Infinity;
      for(const {mesh,indices}of this.supports){mesh.skeleton.update();this.supportMatrix.multiplyMatrices(this.groundInverse,mesh.matrixWorld);const p=mesh.geometry.getAttribute('position');for(const index of indices){this.supportPoint.fromBufferAttribute(p,index);mesh.applyBoneTransform(index,this.supportPoint);this.supportPoint.applyMatrix4(this.supportMatrix);floor=Math.min(floor,this.supportPoint.y);}}
      if(Number.isFinite(floor))this.supportLift=Math.max(0,.02-floor);
      this.supportSit=sit;this.supportLie=lie;this.supportAge=0;
    }
    if(sit+lie>.001)this.ground.position.y=this.supportLift;else this.supportLift=0;
    this.pawIK?.update({speed:dog.speed,phase:this.phase,run,swim,sit,lie,reducedMotion:pose.reducedMotion??false,clamber:pose.clamberBlend??0});
  }
  private updateWaterFooting(dog:DogCompanion,dt:number,surface:WaterFooting){
    this.footing?.restore();
    this.setWet(surface?.wet??0);
    this.paddling+=((surface?.paddle??0)-this.paddling)*(1-Math.exp(-dt*14));
    this.swimPhase=(this.swimPhase+dt*(1.04+.22*dog.speed))%1;
    const oldY=this.root.position.y,near=Math.hypot(dog.x-this.root.position.x,dog.z-this.root.position.z)<1;
    this.root.position.set(dog.x,dog.y+.018,dog.z);this.root.rotation.y=dog.heading;
    const last=surface?.last;
    if(last&&Math.hypot(dog.x-last.x,dog.z-last.z)<2){
      const weight=1-(surface?.alpha??1),angle=last.heading-dog.heading;
      this.root.position.x+=(last.x-dog.x)*weight;this.root.position.z+=(last.z-dog.z)*weight;
      this.root.position.y+=(last.y-dog.y)*weight;
      this.root.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*weight;
    }
    if(!surface?.reduced)this.root.position.y+=this.paddling*.018*Math.sin(this.swimPhase*4*Math.PI);
    if(surface&&near)this.root.position.y=T.MathUtils.clamp(this.root.position.y,oldY-6*dt,oldY+8*dt);
    this.ground.rotation.set(T.MathUtils.lerp(dog.groundPitch,-.14,this.paddling),0,dog.groundRoll*(1-this.paddling));
    const move=T.MathUtils.smoothstep(dog.speed,.05,.55)*(1-this.paddling),run=T.MathUtils.smoothstep(dog.speed,2.2,4.5);
    const goals=[1-move,move*(1-run),move*run],blend=1-Math.exp(-dt*9);
    const pose=dog as DogCompanion&{sit?:number;lie?:number;excitement?:number;barking?:number;lookYaw?:number},lie=this.lying?Math.max(0,Math.min(1,pose.lie??0)):0,sit=this.seated?Math.max(0,Math.min(1-lie,pose.sit??0)):0;
    this.seated?.setEffectiveWeight(sit);this.lying?.setEffectiveWeight(lie);
    for(let i=0;i<3;i++){this.weights[i]+=(goals[i]-this.weights[i])*blend;this.actions[i].setEffectiveWeight(this.weights[i]*(1-sit-lie));}
    // Share a stride phase so switching gaits cannot randomly cross the legs.
    // Cycle travel is stride length / stance fraction from the baked Blender clips.
    const cycleTravel=T.MathUtils.lerp(.38/.55,.46/.24,run);
    this.phase=(this.phase+dog.speed*dt/cycleTravel)%1;
    for(const action of this.actions.slice(1)){
      action.setEffectiveTimeScale(0);
      action.time=this.phase*action.getClip().duration;
    }
    this.gait=lie>.5?'down':sit>.5?'sit':dog.speed<.15?'idle':dog.speed<3.2?'trot':'run';
    // Remove last frame's additive pose before the mixer (also when paused).
    for(const accent of this.accents)accent.node.quaternion.copy(accent.base);
    this.mixer.update(dt);
    for(const accent of this.accents){
      accent.base.copy(accent.node.quaternion);
      if(pose.excitement===undefined)continue;
      if(accent.kind==='head')accent.node.rotateZ(pose.lookYaw??0);
      if(accent.kind==='jaw'&&pose.barking)accent.node.rotateX(Math.max(0,Math.sin((1.3-pose.barking)*Math.PI*5))*.16);
    }
    // Ground the visible skin, including the seated haunch, not only the rig origin.
    this.supportAge+=dt;this.ground.position.y=0;
    if(sit+lie>.001&&(this.supportAge>.2||Math.abs(sit-this.supportSit)>.02||Math.abs(lie-this.supportLie)>.02)){
      this.root.updateMatrixWorld(true);this.groundInverse.copy(this.ground.matrixWorld).invert();let floor=Infinity;
      for(const {mesh,indices}of this.supports){mesh.skeleton.update();this.supportMatrix.multiplyMatrices(this.groundInverse,mesh.matrixWorld);const p=mesh.geometry.getAttribute('position');for(const index of indices){this.supportPoint.fromBufferAttribute(p,index);mesh.applyBoneTransform(index,this.supportPoint);this.supportPoint.applyMatrix4(this.supportMatrix);floor=Math.min(floor,this.supportPoint.y);}}
      if(Number.isFinite(floor))this.supportLift=Math.max(0,.02-floor);
      this.supportSit=sit;this.supportLie=lie;this.supportAge=0;
    }
    if(sit+lie>.001)this.ground.position.y=this.supportLift;else this.supportLift=0;
    if(surface&&(surface.rock||this.paddling>.002)){
      this.footing??=new DogFooting(this.model);
      this.footing.update(this.root,this.ground.rotation.x,this.ground.rotation.z,this.paddling,this.swimPhase,surface.floor);
    }
    if(this.paddling>.5)this.gait='swim';
  }
}
