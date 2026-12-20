import * as T from 'three';
import type {CompanionAnchor} from './companionSafety.ts';
import type {ParkTerrain} from './terrain.ts';
import type {ElmwoodCompanion} from '../detroit/elmwood-companion.ts';

type Ground=Pick<ParkTerrain,'height'|'land'|'raycastObstacle'|'obstructed'>;
type Point={x:number;z:number};
type Phase='idle'|'outbound'|'pickup'|'return'|'offer'|'drop';
const R=.079;
const {smoothstep,clamp}=T.MathUtils;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

function tennisBall(){
 const geometry=new T.SphereGeometry(R,30,22);
 const p=geometry.attributes.position,colors=new Float32Array(3*p.count);
 const orange=new T.Color(0xff660d),stripe=new T.Color(0xffffc8);
 for(let i=0;i<p.count;i++){
  const seam=p.getY(i)/R-.41*Math.cos(2*Math.atan2(p.getX(i),p.getZ(i)));
  (Math.abs(seam)<.11?stripe:orange).toArray(colors,3*i);
 }
 geometry.setAttribute('color',new T.BufferAttribute(colors,3));
 const ball=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.82}));
 ball.name='Boerboel fetch ball';ball.visible=false;ball.castShadow=ball.receiveShadow=true;
 return ball;
}

/** One reusable toy. The existing controller owns every step and collision.
 * The only input is the command. The rider's simulated pose defines the throw. */
export class DogFetch {
 private ball=tennisBall();
 private from=new T.Vector3();private landing=new T.Vector3();private mouth=new T.Vector3();
 private target={x:0,z:0};
 private time=0;private age=0;private flight=0;
 private dropFloor=0;
 private tip?:T.Object3D;private neck?:T.Object3D;private head?:T.Object3D;
 private phase:Phase='idle';
 private notice='';
 get active(){return this.phase!=='idle';}
 get goal(){return this.active?this.target:undefined;}
 get label(){
  switch(this.phase){
   case 'outbound':return 'Fetching the ball';
   case 'pickup':return 'Picking it up';
   case 'return':case 'offer':return 'Bringing it back';
   case 'drop':return 'Good dog!';
   default:return this.notice;
  }
 }
 private readonly terrain:Ground;
 constructor(scene:T.Scene,terrain:Ground,model:T.Object3D){
  this.terrain=terrain;
  this.tip=model.getObjectByName('jaw');this.head=model.getObjectByName('head');this.neck=model.getObjectByName('neck');
  scene.add(this.ball);
 }
 private clear(p:Point,to:Point,y:number){
  const n=distance(p,to);
  if(n<.001)return true;
  const hit=this.terrain.raycastObstacle({x:p.x,y:y+.46,z:p.z},{x:(to.x-p.x)/n,y:0,z:(to.z-p.z)/n},n+.35,.32);
  return hit===null||hit>n+.3;
 }
 start(dog:ElmwoodCompanion,rider:CompanionAnchor,dry=true){
  if(this.active)return false;
  const {x,z,headingY}=rider;
  this.notice='Choose open ground for Fetch';
  if(!dry||![x,z,headingY,dog.x,dog.z,dog.y].every(Number.isFinite)||distance(dog,rider)>18||
   !this.terrain.land(x,z,dog.y)||!this.terrain.land(dog.x,dog.z,dog.y))return false;
  const h=this.terrain.height(x,z,dog.y),fx=Math.sin(headingY),fz=Math.cos(headingY);
  this.from.set(x+.43*fx+.29*fz,h+1.22,z+.43*fz-.29*fx);
  for(const range of [12,8,5]){
   const end=this.landing.set(x+fx*range,0,z+fz*range);
   const y=this.terrain.height(end.x,end.z,h);
   if(!Number.isFinite(y)||Math.abs(y-h)>1||!this.terrain.land(end.x,end.z,h)||this.terrain.obstructed(end.x,end.z,.42)||
    !this.clear(rider,end,h)||!this.clear(dog,end,dog.y))continue;
   end.y=y+R;
   const n=distance(dog,end);
   if(n<1.6)continue;
   // Stop with the ball just in front of the paws, below the folded neck.
   this.target.x=end.x+.32*(dog.x-end.x)/n;this.target.z=end.z+.32*(dog.z-end.z)/n;
   this.flight=.6+.044*range;this.time=this.age=0;this.phase='outbound';this.notice='';
   this.ball.visible=true;this.ball.position.copy(this.from);return true;
  }
  return false;
 }
 cancel(){this.phase='idle';this.ball.visible=false;this.notice='';}
 advance(dog:ElmwoodCompanion,rider:CompanionAnchor,dt:number){
  if(!this.active||!Number.isFinite(dt)||dt<=0)return;
  this.age+=dt;this.time+=dt;
  if(this.age>15||distance(dog,rider)>32){
   this.cancel();this.notice='Fetch stopped · Try a clear route';return;
  }
  switch(this.phase){
   case 'outbound':
    if(this.time>=this.flight+.32&&distance(dog,this.landing)<.52){
     this.phase='pickup';this.time=0;this.target.x=dog.x;this.target.z=dog.z;dog.speed=0;
    }
    break;
   case 'pickup':{
    const focus=this.time<.55?this.landing:rider;
    const a=Math.atan2(focus.x-dog.x,focus.z-dog.z)-dog.heading;
    dog.heading+=Math.atan2(Math.sin(a),Math.cos(a))*(1-Math.exp(-dt*9));
    if(this.time>=1.02){this.phase='return';this.time=0;}
    break;
   }
   case 'return':{
    const n=distance(dog,rider);
    if(n<1.34){
     this.phase='offer';this.time=0;this.target.x=dog.x;this.target.z=dog.z;dog.speed=0;
    }else{
     this.target.x=rider.x+.77*(dog.x-rider.x)/n;
     this.target.z=rider.z+.77*(dog.z-rider.z)/n;
    }
    break;
   }
   case 'offer':
    // Hold at the jaw while the interpolated presentation catches the
    // stopped body. Releasing at the first 15 Hz stop drops behind the paws.
    if(this.time>=.24){
     this.phase='drop';this.time=0;this.from.copy(this.ball.position);
     this.dropFloor=this.terrain.height(this.from.x,this.from.z,dog.y)+R;
    }
    break;
   case 'drop':if(this.time>1.8)this.cancel();break;
  }
 }
 // Temporary presentation only. Collision, command anchors and swim state
 // never see the lowered retrieval pose.
 get crouch(){return this.phase==='pickup'?smoothstep(this.time,0,.38)*(1-smoothstep(this.time,.5,.87)):0;}
 draw(){
  if(!this.active)return;
  const ball=this.ball,t=this.time;
  if(this.phase==='outbound'){
   const flight=Math.min(t,this.flight),bounce=clamp(t-this.flight,0,.32);
   ball.position.lerpVectors(this.from,this.landing,.93*flight/this.flight+.07*bounce/.32);
   ball.position.y=T.MathUtils.lerp(this.from.y,this.landing.y,flight/this.flight)+4.905*(flight*(this.flight-flight)+bounce*(.32-bounce));
   ball.rotation.x=flight*13+bounce*6;
  }else if(this.phase==='drop'){
   const h=Math.max(0,this.from.y-this.dropFloor),fall=Math.sqrt(2*h/9.81);
   const bounce=clamp(t-fall,0,.22);
   ball.position.copy(this.from);ball.position.y=this.dropFloor+Math.max(0,h-4.905*t*t)+4.905*bounce*(.22-bounce);
  }else{
   // DogView restores the base head and neck before each mixer step.
   const dip=this.crouch;
   this.neck?.rotateX(1.04*dip);this.head?.rotateX(.16*dip);
   this.tip?.rotateX(.05);
   if(this.tip)this.tip.localToWorld(this.mouth.set(0,.162,.062));
   else this.mouth.copy(this.landing);
   const grip=this.phase==='pickup'?smoothstep(t,.31,.46):1;
   ball.position.lerpVectors(this.landing,this.mouth,grip);
  }
 }
 dispose(){this.cancel();this.ball.removeFromParent();this.ball.geometry.dispose();this.ball.material.dispose();}
}
