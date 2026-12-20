import * as T from 'three';
import {fitCadillacUnderbody} from './cadillacUnderbody.ts';
import {addSubframe,armHeight,armPivot,CadillacSubframe,fitCadillacTunnels,frontStations,rearSeat} from './cadillacSubframe.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const seatFraction=.58;
export const ramWidth=(front:boolean)=>front ? .87 : 1;
export function fitStrutMount(chassis:T.Object3D,hub:T.Object3D,front:boolean){
  const side=Math.sign(hub.position.x);
  chassis.position.set(side*(front?.444:rearSeat),front?.702:.740,hub.position.z);
}

const up=new T.Vector3(0,1,0),upper=.041,lower=.032;
const down=new T.Vector3(0,-1,0),flip=new T.Quaternion(1,0,0,0);
const chrome=0xeff5ff,gold=0xffcd62,shadow=0x38363d;
class Winding extends T.Curve<T.Vector3>{
  constructor(){super();}
  turns=4;
  radius=.0375;
  getPoint(t:number,out=new T.Vector3()){
    const a=t*Math.PI*2*this.turns;
    return out.set(this.radius*Math.cos(a),.24*t,this.radius*Math.sin(a));
  }
}

type Span={begin:number;end:number;from:T.Vector3;to:T.Vector3};
function hardware(){
  const parts:T.BufferGeometry[]=[],weights:number[]=[],colors:number[]=[],spans:Span[]=[];
  const tint=new T.Color();
  function add(part:T.BufferGeometry,prepare:(p:T.BufferAttribute,i:number)=>[number,number]){
    part.deleteAttribute('uv');
    const p=part.getAttribute('position') as T.BufferAttribute;
    for(let i=0;i<p.count;i++){
      const [weight,color]=prepare(p,i);
      weights.push(weight);tint.setHex(color).toArray(colors,colors.length);
    }
    parts.push(part);
  }
  let begin=0;
  function endSpan(){
    spans.push({begin,end:weights.length,from:new T.Vector3(Infinity,0,0),to:new T.Vector3()});
    begin=weights.length;
  }
  const firstSpan:number[]=[];
  for(let i=0;i<4;i++){
    firstSpan.push(spans.length);
    const curve=new Winding();curve.turns=i<2?6:4;
    const steps=curve.turns*12;
    const radial=ramWidth(i<2),wire=i<2 ? .007 : .0078;
    curve.radius*=radial;
    add(new T.TubeGeometry(curve,steps,wire,6,false),(p,j)=>{
      // Apply extension at the centre of each turn, preserving wire gauge.
      const t=Math.floor(j/7)/steps;
      p.setY(j,p.getY(j)-t*.24+upper*(1-t)-lower*t);
      return [t,gold];
    });
    for(const end of [0,1]){
      const bore=end ? .013 : .028;
      const depth=(end?lower:upper)-wire+.002;
      const profile=[[bore,0],[.046,0],[.049,.004],[.049,.014],[.046,.019],[.031,.019],[bore,.017],[bore,0]];
      const cup=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),12);
      cup.scale(radial,1,radial);
      if(end)cup.rotateX(Math.PI);
      cup.translate(0,end?-depth+.019:depth-.019,0);
      add(cup,(_,j)=>[end,[shadow,chrome,chrome,gold,chrome,shadow,shadow,shadow][j%profile.length]]);
      // Bosses overlap both the cup and its supporting crossbar or tower.
      const boss=new T.CylinderGeometry(.029*radial,.029*radial,end?.033:.038,10);
      boss.translate(0,end?-.002:.001,0);
      add(boss,()=>[end,0xb67b2e]);
    }
    endSpan();
    // Steered bearing, upright and spring bridge; one axle saddle at the rear.
    const links=i<2 ? [[.037,.035,chrome],[.035,.029,shadow],[.027,.027,gold]]
      : [[.041,.049,chrome]];
    for(const [r1,r2,color] of links){
      add(new T.CylinderGeometry(r1,r2,1,10),(p,k)=>{
        const t=p.getY(k)+.5;p.setY(k,0);
        return [t,color];
      });
      endSpan();
    }
  }
  const springTriangles=parts.reduce((n,p)=>n+p.index!.count/3,0),frameStart=spans.length;
  addSubframe(add,endSpan);
  const geometry=mergeGeometries(parts)!;
  geometry.userData.springTriangles=springTriangles;
  parts.forEach(p=>p.dispose());
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return {spans,geometry,firstSpan,frameStart,weights:new Float32Array(weights)};
}

/** Four independently loaded springs, seats and control arms in one draw. */
export class CadillacCoils{
  private readonly data=hardware();
  private readonly mesh=new T.Mesh(this.data.geometry,new T.MeshStandardMaterial({
    name:'Gold coils and polished cups',vertexColors:true,metalness:.54,roughness:.24,
  }));
  private readonly positions=this.mesh.geometry.getAttribute('position') as T.BufferAttribute;
  private readonly normals=this.mesh.geometry.getAttribute('normal') as T.BufferAttribute;
  private readonly rest=this.positions.clone();
  private readonly restNormals=this.normals.clone();
  private readonly knuckle=new T.Vector3();
  private readonly bearing=new T.Vector3();
  private readonly pinA=new T.Vector3();
  private readonly pinB=new T.Vector3();
  private readonly axis=new T.Vector3();
  private readonly rotation=new T.Quaternion();
  private readonly v=new T.Vector3();
  private dirty=false;
  private readonly chassis:T.Object3D;
  private readonly restorePan?:()=>void;
  private readonly removeUnderbody:()=>void;
  private readonly frame=new CadillacSubframe();
  private readonly placeFrame=this.place.bind(this);

  constructor(root:T.Object3D){
    this.chassis=root.getObjectByName('ChassisGeometry')!;
    this.restorePan=fitCadillacTunnels(this.chassis);
    this.removeUnderbody=fitCadillacUnderbody(this.chassis);
    this.mesh.name='Hydraulic_SpringAssemblies';
    this.positions.setUsage(T.DynamicDrawUsage);this.normals.setUsage(T.DynamicDrawUsage);
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(0,.6,0),2.6);
    root.add(this.mesh);
  }

  pose(i:number,top:T.Vector3,bottom:T.Vector3,hub:T.Object3D,rearLeft:T.Vector3,rearRight:T.Vector3){
    const {position,quaternion}=hub;
    const side=Math.sign(position.x),first=this.data.firstSpan[i];
    if(i<2){
      this.bearing.set(-side*.117,0,0).applyQuaternion(quaternion).add(position);
      this.knuckle.set(-side*.150,-.10,0).add(position);
      this.frame.retain(i,this.knuckle);
      this.place(first+1,position,this.bearing);
      this.place(first+2,this.bearing,this.knuckle);
      // The lower shock eye is carried between the two wishbone rails.
      // Reuse the same outboard joint as both rails, never the spinning tire.
      this.pinA.set(side*armPivot,armHeight,frontStations[0]).applyMatrix4(this.chassis.matrix).lerp(this.knuckle,seatFraction);
      this.pinB.set(side*armPivot,armHeight,frontStations[1]).applyMatrix4(this.chassis.matrix).lerp(this.knuckle,seatFraction);
      this.place(first+3,this.pinA,this.pinB);
      bottom.copy(this.pinA).lerp(this.pinB,.5);bottom.y+=.023;
    }else{
      this.frame.retain(i,position);
      const u=(side*rearSeat-rearRight.x)/(rearLeft.x-rearRight.x);
      this.pinA.copy(rearRight).lerp(rearLeft,u);
      bottom.copy(this.pinA);bottom.y+=.047;
      this.place(first+1,this.pinA,bottom);
    }
    this.place(first,top,bottom);
  }

  private place(index:number,start:T.Vector3,end:T.Vector3){
    const span=this.data.spans[index];
    if(span.from.distanceToSquared(start)<1e-12&&span.to.distanceToSquared(end)<1e-12)return;
    span.from.copy(start);span.to.copy(end);this.dirty=true;
    this.axis.subVectors(end,start);
    // Align the helix from below to avoid a half-turn when the axle levels.
    this.v.copy(this.axis).normalize();
    if(this.data.firstSpan.includes(index))this.rotation.setFromUnitVectors(down,this.v).multiply(flip);
    else this.rotation.setFromUnitVectors(up,this.v);
    for(let j=span.begin;j<span.end;j++){
      const v=this.v.fromBufferAttribute(this.rest,j).applyQuaternion(this.rotation);
      v.add(start).addScaledVector(this.axis,this.data.weights[j]);
      this.positions.setXYZ(j,v.x,v.y,v.z);
      v.fromBufferAttribute(this.restNormals,j).applyQuaternion(this.rotation);
      this.normals.setXYZ(j,v.x,v.y,v.z);
    }
  }

  upload(){
    this.frame.pose(this.data.frameStart,this.chassis.matrix,this.placeFrame);
    if(!this.dirty)return;
    this.positions.needsUpdate=this.normals.needsUpdate=true;
    this.dirty=false;
  }
  dispose(){
    this.removeUnderbody();
    this.restorePan?.();
    this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();
  }
}
