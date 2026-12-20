import * as T from 'three';
import {addSubframe,CadillacSubframe,fitCadillacTunnels} from './cadillacSubframe.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// The short rear arch is closed above the axle. Put the two shocks on the
// leading edge of the front wells and trailing edge of the rear wells.
// The lower cup follows the upright, never the wheel's spin or steering yaw.
const reach=(front:boolean)=>front ? .330 : -.340;
export const ramWidth=(front:boolean)=>front ? .70 : 1;
export function seatHubMount(wheel:T.Object3D,hub:T.Object3D,front:boolean){
  const z=reach(front),angle=hub.rotation.y;
  wheel.position.set(-Math.sin(angle)*z,-.105,Math.cos(angle)*z);
}
export function fitStrutMount(chassis:T.Object3D,wheel:T.Object3D,hub:T.Object3D,front:boolean){
  chassis.position.set(hub.position.x,front ? .684 : .550,hub.position.z+(front ? .36 : reach(front)));
  seatHubMount(wheel,hub,front);
}

const up=new T.Vector3(0,1,0),upper=.077,lower=.032;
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
  for(let i=0;i<4;i++){
    const curve=new Winding();curve.turns=i<2?6:4;
    const steps=curve.turns*14;
    const radial=ramWidth(i<2),wire=i<2 ? .006 : .0078;
    curve.radius*=radial;
    add(new T.TubeGeometry(curve,steps,wire,6,false),(p,j)=>{
      // Apply extension at the centre of each turn, preserving wire gauge.
      const t=Math.floor(j/7)/steps;
      p.setY(j,p.getY(j)-t*.24+upper*(1-t)-lower*t);
      return [t,gold];
    });
    for(const end of [0,1]){
      const bore=end ? .013 : .028;
      const profile=[[bore,0],[.046,0],[.049,.004],[.049,.014],[.046,.019],[.031,.019],[bore,.017]];
      const cup=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),14);
      cup.scale(radial,1,radial);
      if(end)cup.rotateX(Math.PI);
      cup.translate(0,end?-lower+wire+.019:upper-wire-.019,0);
      add(cup,(_,j)=>[end,[shadow,chrome,chrome,gold,chrome,shadow,shadow][j%profile.length]]);
    }
    endSpan();
    // Three segments reach around the inside of the tire to the spindle.
    for(let j=0;j<3;j++){
      const r=j===0 ? .010 : .007;
      add(new T.CylinderGeometry(r,r,1,8),(p,k)=>{
        const t=p.getY(k)+.5;p.setY(k,0);
        return [t,j===0?shadow:chrome];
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
  return {spans,geometry,frameStart,weights:new Float32Array(weights)};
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
  private readonly knee=new T.Vector3();
  private readonly axis=new T.Vector3();
  private readonly rotation=new T.Quaternion();
  private readonly v=new T.Vector3();
  private dirty=false;
  private readonly chassis:T.Object3D;
  private readonly restorePan?:()=>void;
  private readonly frame=new CadillacSubframe();
  private readonly placeFrame=this.place.bind(this);

  constructor(root:T.Object3D){
    this.chassis=root.getObjectByName('ChassisGeometry')!;
    this.restorePan=fitCadillacTunnels(this.chassis);
    this.mesh.name='Hydraulic_SpringAssemblies';
    this.positions.setUsage(T.DynamicDrawUsage);this.normals.setUsage(T.DynamicDrawUsage);
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(0,.6,0),2.6);
    root.add(this.mesh);
  }

  pose(i:number,top:T.Vector3,bottom:T.Vector3,hub:T.Object3D){
    const {position,quaternion}=hub;
    const inward=-Math.sign(position.x)*.114;
    this.knuckle.set(.88*inward,-.105,0).applyQuaternion(quaternion).add(position);
    this.knee.set(inward,-.212,i<2 ? .242 : -.242).applyQuaternion(quaternion).add(position);
    this.frame.retain(i,i<2?this.knuckle:position);
    this.place(4*i,top,bottom);
    this.place(4*i+1,position,this.knuckle);
    this.place(4*i+2,this.knuckle,this.knee);
    this.place(4*i+3,this.knee,bottom);
  }

  private place(index:number,start:T.Vector3,end:T.Vector3){
    const span=this.data.spans[index];
    if(span.from.distanceToSquared(start)<1e-12&&span.to.distanceToSquared(end)<1e-12)return;
    span.from.copy(start);span.to.copy(end);this.dirty=true;
    this.axis.subVectors(end,start);
    this.rotation.setFromUnitVectors(up,this.v.copy(this.axis).normalize());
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
    this.restorePan?.();
    this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();
  }
}
