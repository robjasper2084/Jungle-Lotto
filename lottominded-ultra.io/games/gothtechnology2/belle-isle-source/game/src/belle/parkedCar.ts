import {CAR,type CarPose,type CarGround} from './carController.ts';
import type {ParkTerrain,Point} from './terrain.ts';

type Position={x:number;y:number;z:number};
type Walker=Position&{footMode:number;speed:number;airHeight:number};
type Box=ParkTerrain['boxes'][number];
export type Gear='rod'|'camera'|'wheel';

/** One stationary footprint and one set of items for the current solo outing.
 * The real car, the hero's bag and the deployed wheel never own duplicate items. */
export class ParkedCar {
 readonly gear=new Set<Gear>();
 private readonly boxes:Box[];
 private readonly box:Box;
 private readonly cos:number;
 private readonly sin:number;
 private readonly terrain:CarGround;
 readonly pose:Readonly<CarPose>;
 readonly exit:Position;
 constructor(terrain:CarGround&{boxes:Box[]},pose:Readonly<CarPose>,exit:Position){
  this.terrain=terrain;this.pose=pose;this.exit=exit;
  this.cos=Math.cos(pose.heading);this.sin=Math.sin(pose.heading);
  const w=CAR.halfWidth,l=CAR.halfLength;
  const points:Point[]=[[w,l],[-w,l],[-w,-l],[w,-l],[w,l]].map(([x,z])=>
   [pose.x+this.cos*x+this.sin*z,pose.z-this.sin*x+this.cos*z]);
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  this.box={points,minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs),base:pose.y-.2,height:1.85};
  this.boxes=terrain.boxes;this.boxes.push(this.box);
 }
 dispose(){
  const index=this.boxes.indexOf(this.box);
  if(index!==-1)this.boxes.splice(index,1);
 }
 /** Trunk clearance must see the surroundings, excluding its own chassis. */
 sweep<T>(check:()=>T):T{
  const index=this.boxes.indexOf(this.box);
  if(index<0)throw Error('Detached car');
  this.boxes.splice(index,1);
  try{return check();}finally{this.boxes.splice(index,0,this.box);}
 }
 private local(p:Position){
  const x=p.x-this.pose.x,z=p.z-this.pose.z;
  return {side:this.cos*x-this.sin*z,along:this.sin*x+this.cos*z};
 }
 atRear(p:Position){
  const {side,along}=this.local(p);
  return Math.abs(p.y-this.pose.y)<.75&&Math.abs(side)<=1.65&&along<=-CAR.halfLength&&along>=-CAR.halfLength-1.8;
 }
 atDoor(p:Position){
  const {side,along}=this.local(p);
  // Keep a return point even if exitPoint had to use a different side.
  return Math.abs(p.y-this.pose.y)<.75&&((side>=CAR.halfWidth&&side<=2.55&&Math.abs(along+.35)<=1.35)
    ||Math.hypot(p.x-this.exit.x,p.z-this.exit.z)<.85);
 }
 ready(p:Walker){
  return p.footMode===2&&Math.abs(p.speed)<.45&&p.airHeight<.04;
 }
 /** Check the short path toward the accessible side at interaction time. */
 reachable(p:Position,rear:boolean){
  const {side,along}=this.local(p);
  const fromRear=rear||Math.abs(along)>CAR.halfLength;
  const distance=fromRear?Math.abs(along)-CAR.halfLength:Math.abs(side)-CAR.halfWidth;
  if(distance<=.08)return true;
  const sign=-Math.sign(fromRear?along:side);
  return this.terrain.raycastObstacle({x:p.x,y:p.y+1,z:p.z},
   {x:sign*(fromRear?this.sin:this.cos),y:0,z:sign*(fromRear?this.cos:-this.sin)},distance-.08,.05)===null;
 }
 canStow(p:Position,wheel:Position){
  return this.atRear(wheel)&&Math.hypot(wheel.x-p.x,wheel.z-p.z)<=1.45&&Math.abs(wheel.y-p.y)<.35;
 }
 /** Place the wheel alongside the hero, aligned away from the bumper. */
 wheelSpot(p:Position){
  for(const offset of [.68,-.68]){
   const x=p.x+offset*this.cos,z=p.z-offset*this.sin;
   const y=this.terrain.height(x,z,p.y);
   if(!this.atRear({x,y,z})||!Number.isFinite(y)||Math.abs(y-p.y)>.25||!this.terrain.land(x,z,p.y)||this.terrain.obstructed(x,z,.4))continue;
   const direction={x:Math.sign(offset)*this.cos,y:0,z:-Math.sign(offset)*this.sin};
   if(this.terrain.raycastObstacle({x:p.x,y:p.y+.7,z:p.z},direction,.9,.28)!==null)continue;
   return {x,y,z,headingY:this.pose.heading+Math.PI};
  }
 }
}
