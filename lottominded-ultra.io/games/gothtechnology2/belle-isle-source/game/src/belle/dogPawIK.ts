import * as T from 'three';
import type {DogPawSurface,DogPawContact} from './dogGroundContacts.ts';

type Leg={name:string;upper:T.Object3D;lower:T.Object3D;paw:T.Object3D;base:T.Quaternion[];sole:T.Vector3;up:T.Vector3;corners:T.Vector3[];lock:T.Vector3|null;planted:boolean;contact:DogPawContact|null;error:number};
export type DogPawPose={speed:number;phase:number;run:number;swim:number;sit:number;lie:number;reducedMotion:boolean;clamber:number};
const UP=new T.Vector3(0,1,0),CLEARANCE=.012;

/** Four independent two-bone chains are solved after the baked animation.
 * Sole offsets come from the shipped skinned mesh, not guessed bone pivots.
 * A stance foot retains its world contact (high traction); a swinging foot
 * keeps the authored stride unless its sole would penetrate the support.
 * This is opt-in so the cabin/legacy dog keeps its existing animation path. */
export class DogPawIK {
 private legs:Leg[]=[];private lastRoot=new T.Vector3(Infinity,Infinity,Infinity);
 private position=new T.Vector3();private a=new T.Vector3();private b=new T.Vector3();private c=new T.Vector3();private direction=new T.Vector3();private bend=new T.Vector3();private knee=new T.Vector3();private target=new T.Vector3();private soleWorld=new T.Vector3();private offset=new T.Vector3();
 private v0=new T.Vector3();private v1=new T.Vector3();private normal=new T.Vector3();private supportNormal=new T.Vector3();private q0=new T.Quaternion();private q1=new T.Quaternion();private q2=new T.Quaternion();private pawRotation=new T.Quaternion();
 private samples=0;private solved=0;private model:T.Object3D;private surface:DogPawSurface;
 constructor(model:T.Object3D,surface:DogPawSurface){
  this.model=model;this.surface=surface;
  model.updateWorldMatrix(true,true);
  for(const kind of ['front','hind'])for(const side of ['L','R']){
   const upper=model.getObjectByName(kind+'_upper_'+side),lower=model.getObjectByName(kind+'_lower_'+side),paw=model.getObjectByName(kind+'_paw_'+side);if(!upper||!lower||!paw)continue;
   const points:T.Vector3[]=[];
   model.traverse(object=>{
    const mesh=object as T.SkinnedMesh;if(!mesh.isSkinnedMesh)return;
    const id=mesh.skeleton.bones.indexOf(paw as T.Bone);if(id<0)return;
    mesh.skeleton.update();const vertices=mesh.geometry.getAttribute('position'),indices=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
    for(let i=0;i<vertices.count;i++){
     let weight=0;for(let k=0;k<4;k++)if(indices.getComponent(i,k)===id)weight+=weights.getComponent(i,k);if(weight<.95)continue;
     const p=new T.Vector3().fromBufferAttribute(vertices,i);mesh.applyBoneTransform(i,p);p.applyMatrix4(mesh.matrixWorld);points.push(p);
    }
   });
   if(!points.length)continue;
   const minY=Math.min(...points.map(p=>p.y)),solePoints=points.filter(p=>p.y<minY+.025),sole=new T.Vector3();for(const p of solePoints)sole.add(p);sole.multiplyScalar(1/solePoints.length);sole.y=minY;
   // Four actual sole vertices retain toe, heel and transverse extent for the
   // post-solve penetration check, with no full skin scan in the render loop.
   const corners=[solePoints.reduce((a,b)=>a.x<b.x?a:b),solePoints.reduce((a,b)=>a.x>b.x?a:b),solePoints.reduce((a,b)=>a.z<b.z?a:b),solePoints.reduce((a,b)=>a.z>b.z?a:b)].map(p=>paw.worldToLocal(p.clone()));
   const up=UP.clone().applyQuaternion(paw.getWorldQuaternion(new T.Quaternion()).invert());
   this.legs.push({name:kind+'_'+side,upper,lower,paw,base:[upper.quaternion.clone(),lower.quaternion.clone(),paw.quaternion.clone()],sole:paw.worldToLocal(sole),up,corners,lock:null,planted:false,contact:null,error:0});
  }
 }
 restore(){for(const leg of this.legs){leg.upper.quaternion.copy(leg.base[0]);leg.lower.quaternion.copy(leg.base[1]);leg.paw.quaternion.copy(leg.base[2]);}}
 reset(){for(const leg of this.legs){leg.lock=null;leg.planted=false;leg.contact=null;leg.error=0;}this.lastRoot.set(Infinity,Infinity,Infinity);}
 private contact(x:number,z:number,originY:number,drop=.7){this.samples++;return this.surface(x,z,originY,drop);}
 private rotate(node:T.Object3D,from:T.Vector3,to:T.Vector3){
  this.q0.setFromUnitVectors(this.v0.copy(from).normalize(),this.v1.copy(to).normalize());
  node.getWorldQuaternion(this.q1);this.q1.premultiply(this.q0);node.parent!.getWorldQuaternion(this.q2).invert();node.quaternion.copy(this.q2.multiply(this.q1));node.updateWorldMatrix(false,true);
 }
 private solve(leg:Leg,sole:T.Vector3,normal:T.Vector3){
  this.supportNormal.copy(normal);
  leg.upper.getWorldPosition(this.a);leg.lower.getWorldPosition(this.b);leg.paw.getWorldPosition(this.c);
  const first=this.a.distanceTo(this.b),second=this.b.distanceTo(this.c);if(first<1e-6||second<1e-6)return;
  // Preserve the animated paw's heading while aligning its calibrated sole
  // normal with the exact support triangle.
  leg.paw.getWorldQuaternion(this.pawRotation);this.normal.copy(leg.up).applyQuaternion(this.pawRotation).normalize();
  this.q0.setFromUnitVectors(this.normal,this.supportNormal);this.pawRotation.premultiply(this.q0);
  this.offset.copy(leg.sole).applyQuaternion(this.pawRotation);this.target.copy(sole).sub(this.offset);
  this.direction.copy(this.target).sub(this.a);let distance=this.direction.length();if(distance<1e-8)return;this.direction.multiplyScalar(1/distance);
  distance=T.MathUtils.clamp(distance,Math.abs(first-second)+.001,first+second-.0002);this.target.copy(this.a).addScaledVector(this.direction,distance);
  const along=(first*first-second*second+distance*distance)/(2*distance),height=Math.sqrt(Math.max(0,first*first-along*along));
  this.bend.copy(this.b).sub(this.a);this.bend.addScaledVector(this.direction,-this.bend.dot(this.direction));
  if(this.bend.lengthSq()<1e-9){this.bend.set(0,0,1);this.bend.addScaledVector(this.direction,-this.bend.dot(this.direction));}
  this.bend.normalize();this.knee.copy(this.a).addScaledVector(this.direction,along).addScaledVector(this.bend,height);
  this.v0.copy(this.b).sub(this.a);this.v1.copy(this.knee).sub(this.a);this.rotate(leg.upper,this.v0,this.v1);
  leg.lower.getWorldPosition(this.b);leg.paw.getWorldPosition(this.c);this.v0.copy(this.c).sub(this.b);this.v1.copy(this.target).sub(this.b);this.rotate(leg.lower,this.v0,this.v1);
  leg.paw.parent!.getWorldQuaternion(this.q2).invert();leg.paw.quaternion.copy(this.q2.multiply(this.pawRotation));leg.paw.updateWorldMatrix(false,true);this.solved++;
 }
 update(pose:DogPawPose){
  this.samples=this.solved=0;this.model.updateWorldMatrix(true,true);this.model.getWorldPosition(this.position);
  if(this.position.distanceToSquared(this.lastRoot)>.64)this.reset();this.lastRoot.copy(this.position);
  for(const leg of this.legs){leg.base[0].copy(leg.upper.quaternion);leg.base[1].copy(leg.lower.quaternion);leg.base[2].copy(leg.paw.quaternion);leg.contact=null;leg.error=0;}
  if(pose.swim>.08||pose.sit+pose.lie>.12){for(const leg of this.legs){leg.lock=null;leg.planted=false;}return;}
  for(const leg of this.legs){
   leg.paw.localToWorld(this.soleWorld.copy(leg.sole));
   if(pose.clamber>0)leg.lock=null;
   const stationary=pose.speed<.12||pose.reducedMotion||pose.clamber>0,diagonal=(leg.name==='front_R'||leg.name==='hind_L')?.5:0,phase=(pose.phase+diagonal)%1;
   const stance=stationary||phase<T.MathUtils.lerp(.55,.24,pose.run);
   if(!stance){leg.lock=null;leg.planted=false;}
   if(leg.lock&&leg.lock.distanceToSquared(this.soleWorld)>.26*.26)leg.lock=null;
   const targetX=leg.lock?.x??this.soleWorld.x,targetZ=leg.lock?.z??this.soleWorld.z;
   let contact=this.contact(targetX,targetZ,this.soleWorld.y+(pose.clamber>0?.5:.30),pose.clamber>0?.9:.7);
   if(!contact){leg.lock=null;leg.planted=false;continue;}
   leg.contact=contact;
   const penetration=contact.y+CLEARANCE-this.soleWorld.y;if(!stance&&penetration<=0)continue;
   // A stance can reach a neighbouring lower triangle, but never invent
   // support across a cliff. The two-bone solver also clamps to real lengths.
   if(Math.abs(contact.y-this.soleWorld.y)>(pose.clamber>0?.5:.30)){leg.lock=null;leg.planted=false;continue;}
   if(stance&&!leg.lock)leg.lock=new T.Vector3(targetX,contact.y,targetZ);
   this.position.set(targetX,contact.y+CLEARANCE,targetZ);this.normal.set(contact.normal.x,contact.normal.y,contact.normal.z).normalize();
   this.solve(leg,this.position,this.normal);leg.planted=stance&&contact.normal.y>=Math.cos(55*Math.PI/180);
   // Check the real sole footprint after alignment; a convex or fractured
   // triangle boundary can lift the contact by a few millimetres.
   let lift=0;
   for(const corner of leg.corners){
    leg.paw.localToWorld(this.offset.copy(corner));const footprint=this.contact(this.offset.x,this.offset.z,this.offset.y+.12,.24);
    if(footprint)lift=Math.max(lift,footprint.y+CLEARANCE-this.offset.y);
   }
   if(lift>.001&&lift<.12){this.position.y+=lift;this.normal.set(leg.contact.normal.x,leg.contact.normal.y,leg.contact.normal.z).normalize();this.solve(leg,this.position,this.normal);}
   leg.paw.localToWorld(this.soleWorld.copy(leg.sole));leg.error=this.soleWorld.y-this.position.y;
   // Replant from the next authored pose if a locked contact has left the
   // anatomical reach. Never label a stretched, floating paw as planted.
   if(Math.abs(leg.error)>.0025){leg.planted=false;leg.lock=null;}
  }
 }
 snapshot(){return Object.freeze({enabled:true,chains:this.legs.length,queries:this.samples,solves:this.solved,feet:Object.freeze(this.legs.map(leg=>{leg.paw.localToWorld(this.soleWorld.copy(leg.sole));return Object.freeze({name:leg.name,planted:leg.planted,support:leg.contact?.id??null,normal:leg.contact?Object.freeze({...leg.contact.normal}):null,traction:leg.contact?.traction??0,sole:Object.freeze({x:this.soleWorld.x,y:this.soleWorld.y,z:this.soleWorld.z}),contactY:leg.contact?.y??null,error:leg.error});}))});}
}
