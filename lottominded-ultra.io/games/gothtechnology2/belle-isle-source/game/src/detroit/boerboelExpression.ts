import * as T from 'three';

const {clamp,smoothstep}=T.MathUtils;
type Position={x:number;z:number};
type Manner={speed:number;lookYaw?:number;excitement?:number;barking?:number;lie?:number;sit?:number};

/** A handler behind the shoulders is out of view. Recenter without snapping
 * between the two yaw limits as the bearing crosses the +/- pi seam. */
export function dogAttention(dog:Position&{heading:number;speed:number},target:Position,alert=false){
 const x=target.x-dog.x,z=target.z-dog.z;
 if(x*x+z*z<.04)return 0;
 const bearing=Math.atan2(x,z)-dog.heading;
 const yaw=Math.atan2(Math.sin(bearing),Math.cos(bearing));
 return clamp(yaw,-.82,.82)*(1-smoothstep(Math.abs(yaw),1.8,2.85))*(alert?1:1-smoothstep(dog.speed,.3,1.9));
}

// This layer owns no feet or root transforms. Save the exact post-stride
// pose before adding reactions so that pausing or changing gaits cannot
// feed a previous offset back into the clip mixer.
export class BoerboelExpression{
 private readonly neck?:T.Object3D;
 private readonly head?:T.Object3D;
 private readonly jaw?:T.Object3D;
 private readonly tail?:T.Object3D;
 private readonly ears?:number[];
 private readonly saved:{node:T.Object3D;rotation:T.Quaternion}[]=[];
 private left=0;private right=0;
 private time=0;private wag=0;private yaw=0;private effort=0;private pace=0;
 private active=false;
 constructor(root:T.Object3D){
  this.neck=root.getObjectByName('neck');this.head=root.getObjectByName('head');
  this.jaw=root.getObjectByName('jaw');this.tail=root.getObjectByName('tail');
  const tips=(root.getObjectByName('Boerboel_Body') as T.SkinnedMesh|undefined)?.morphTargetInfluences;
  if(tips?.length===2)this.ears=tips;
  for(const node of [this.neck,this.head,this.jaw,this.tail])if(node)this.saved.push({node,rotation:new T.Quaternion()});
 }
 restore(){
  if(!this.active)return;
  for(const b of this.saved)b.node.quaternion.copy(b.rotation);
  if(this.ears){this.ears[0]=this.left;this.ears[1]=this.right;}
  this.active=false;
 }
 apply(dog:Manner,dt:number,phase:number,water:number,reduced:boolean){
  const excitement=clamp(dog.excitement??.15,0,1),speed=dog.speed;
  const gaze=clamp(dog.lookYaw??0,-.82,.82);
  if(dt>0){
   this.time+=dt;
   this.wag=(this.wag+dt*(6+10*excitement))%(Math.PI*2);
   this.yaw+=(gaze-this.yaw)*(1-Math.exp(-9*dt));
   this.pace+=(speed-this.pace)*(1-Math.exp(-6*dt));
   const load=smoothstep(speed,.8,4.2);
   this.effort+=(load-this.effort)*(1-Math.exp(-(load>this.effort?1.4:.39)*dt));
  }
  // Full gallop has its own stride-locked neck, ear tips, tail and jaw.
  const amount=(1-smoothstep(water,0,.7))*(1-smoothstep(speed,2.3,4.5));
  if(amount===0||reduced)return;
  this.active=true;
  for(const b of this.saved)b.rotation.copy(b.node.quaternion);
  const t=this.time,idle=1-smoothstep(speed,.08,1.2),lie=dog.lie??0;
  const calm=idle*(1-this.effort)*(1-excitement)*(1-lie)*(1-(dog.sit??0));
  const sniff=dog.barking?0:calm*Math.max(0,Math.sin(t*.92-1.95))**6;
  const breath=Math.sin(2.42*t+.18*Math.sin(t*1.61));
  const tilt=idle*Math.sin(1.85*t)*Math.abs(this.yaw);
  const look=this.yaw*(1-.62*sniff)*(1-.38*lie);
  const lift=clamp(speed-this.pace,-1,1);
  const step=Math.sin(phase*4*Math.PI-.45)*(1-idle);
  // The neck follows the weight transfer. The muzzle stabilizes a little
  // later, then dips twice to investigate a scent during a quiet pause.
  this.neck?.rotateZ(-.37*look*amount);
  this.neck?.rotateX((.023*breath+.31*sniff+.047*step+.116*lift-.055*Math.abs(look))*amount);
  this.head?.rotateZ(-.63*look*amount);
  this.head?.rotateX((-.012*breath+sniff*(.13+.055*Math.sin(15*t))-.032*step-.044*lift)*amount);
  this.head?.rotateY((.121*tilt+.03*look)*amount);
  if(!dog.barking)this.jaw?.rotateX(this.effort*(.092+.032*Math.sin(13.4*t))*amount);
  this.tail?.rotateZ(Math.sin(this.wag)*(.075+.55*excitement+.11*this.effort)*(1-.8*lie)*amount);
  this.tail?.rotateX((-.11*excitement+.042*Math.sin(this.wag*2-.55))*amount);
  if(this.ears){
   this.left=this.ears[0];this.right=this.ears[1];
   const bounce=.15*Math.max(0,-step);
   const listen=.36*idle*amount;
   this.ears[0]=clamp(this.left+bounce*amount+listen*Math.max(0,Math.sin(2.66*t+.9))**36,0,1);
   this.ears[1]=clamp(this.right+bounce*amount+listen*Math.max(0,Math.sin(2.11*t-.7))**36,0,1);
  }
 }
}
