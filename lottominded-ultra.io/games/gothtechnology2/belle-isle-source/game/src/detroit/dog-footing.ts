import * as T from 'three';

// Solve the hip, knee and paw triangle in world space, preserving leg lengths
// and the bend side from the authored gait. Unreachable steps are clamped.
class Leg {
  hip:T.Object3D;knee:T.Object3D;paw:T.Object3D;
  saved=[new T.Quaternion(),new T.Quaternion(),new T.Quaternion()];
  solved=false;
  constructor(paw:T.Object3D){
    this.paw=paw;this.knee=paw.parent!;this.hip=this.knee.parent!;
  }
  restore(){
    if(!this.solved)return;
    this.hip.quaternion.copy(this.saved[0]);this.knee.quaternion.copy(this.saved[1]);
    this.paw.quaternion.copy(this.saved[2]);this.solved=false;
  }
}

export class DogFooting {
 private legs:Leg[]=[];
 private hip=new T.Vector3();private knee=new T.Vector3();private paw=new T.Vector3();
 private axis=new T.Vector3();private bend=new T.Vector3();private goal=new T.Vector3();
 private from=new T.Vector3();private to=new T.Vector3();private forward=new T.Vector3();
 private before=new T.Quaternion();private rotate=new T.Quaternion();private parent=new T.Quaternion();
 constructor(model:T.Object3D){
  for(const pair of ['front','hind'])for(const side of ['L','R']){
   const paw=model.getObjectByName(pair+'_paw_'+side);
   if(paw?.parent?.parent)this.legs.push(new Leg(paw));
  }
 }
 restore(){for(const leg of this.legs)leg.restore();}
 private point(joint:T.Object3D,origin:T.Vector3,end:T.Vector3,goal:T.Vector3){
  joint.parent!.getWorldQuaternion(this.parent).invert();
  this.from.subVectors(end,origin).normalize().applyQuaternion(this.parent);
  this.to.subVectors(goal,origin).normalize().applyQuaternion(this.parent);
  joint.quaternion.premultiply(this.rotate.setFromUnitVectors(this.from,this.to));
 }
 update(root:T.Group,pitch:number,roll:number,paddle:number,phase:number,floor:(x:number,z:number)=>number){
  const {hip,knee,paw,axis,bend,goal}=this;
  const h=root.rotation.y,s=Math.sin(h),c=Math.cos(h);
  this.forward.set(s,0,c);
  for(const leg of this.legs){
   leg.hip.getWorldPosition(hip);leg.knee.getWorldPosition(knee);leg.paw.getWorldPosition(paw);
   const dx=paw.x-root.position.x,dz=paw.z-root.position.z;
   // Keep swing clearance from the authored pose on top of the local rock.
   const plane=root.position.y-.018-Math.tan(pitch)*(dx*s+dz*c)+Math.tan(roll)*(dx*c-dz*s)/Math.cos(pitch);
   const lift=paddle>.999?0:T.MathUtils.clamp(floor(paw.x,paw.z)-plane,-.24,.27);
   if(Math.abs(lift)<.003&&paddle<.001)continue;
   const a=hip.distanceTo(knee),b=knee.distanceTo(paw);
   const front=leg.paw.name.startsWith('front');
   const t=phase*Math.PI*2+(leg.paw.name.endsWith('L')?Math.PI:0)+(front?0:2.15);
   // Elliptical pull and tucked recovery. Opposite paws alternate.
   goal.copy(hip).addScaledVector(this.forward,(front?.06:-.06)+.18*Math.cos(t));
   goal.y-=.365+.085*Math.sin(t);
   goal.lerp(this.to.copy(paw).setY(paw.y+lift),1-paddle);
   axis.subVectors(goal,hip);
   const length=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.0001,a+b-.0001);
   axis.normalize();goal.copy(hip).addScaledVector(axis,length);
   bend.subVectors(knee,hip).addScaledVector(axis,-bend.dot(axis));
   if(paddle>.01||bend.lengthSq()<1e-7){
    bend.copy(this.forward).multiplyScalar(front?-1:1);
    bend.addScaledVector(axis,-bend.dot(axis));
   }
   const along=(a*a-b*b+length*length)/(2*length);
   bend.normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along).add(hip);
   leg.saved[0].copy(leg.hip.quaternion);leg.saved[1].copy(leg.knee.quaternion);leg.saved[2].copy(leg.paw.quaternion);
   leg.solved=true;leg.paw.getWorldQuaternion(this.before);
   this.point(leg.hip,hip,knee,bend);leg.knee.getWorldPosition(knee);leg.paw.getWorldPosition(paw);
   this.point(leg.knee,knee,paw,goal);
   leg.knee.getWorldQuaternion(this.parent).invert();
   leg.paw.quaternion.multiplyQuaternions(this.parent,this.before);
  }
 }
}
