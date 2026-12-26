import * as T from 'three';
import {CAST_SECONDS,type FishingSession} from './fishingPlan.ts';
const smooth=T.MathUtils.smoothstep;
type State=Pick<FishingSession,'phase'|'age'|'progress'|'tension'>;
export function lineLoad(s:State){
 if(s.phase==='bite')return smooth(s.age,0,.14)*(.26+.08*Math.sin(s.age*16));
 if(s.phase==='lost'&&s.tension>=1)return 1-smooth(s.age,0,.24);
 if(s.phase!=='reeling')return 0;
 const strike=smooth(s.age,0,.12)*(1-smooth(s.age,.12,.49));
 return Math.min(1,(.13+.87*s.tension+.48*strike)*(1-smooth(s.progress,.94,1)));
}

export function bendAngle(s:State,reduced:boolean){
 if(reduced)return 0;
 if(s.phase!=='casting')return -1.37*lineLoad(s);
 const t=s.age/CAST_SECONDS;
 // The blank lags the forward sweep then springs past its rest position.
 return -.27*smooth(t,0,.21)*(1-smooth(t,.21,.36))
  +.76*smooth(t,.31,.45)*(1-smooth(t,.45,.59))
  -.41*smooth(t,.48,.61)*(1-smooth(t,.61,.74))
  +.105*smooth(t,.63,.76)*(1-smooth(t,.76,.98));
}

// Integrate a tapered flexible blank at constant arc length. All guides and
// the line use the same centreline. No replacement geometries while fishing.
const sections=24,sides=10,length=1.56;
export class RodBlank{
 private shaft=new T.CylinderGeometry(.0045,.009,length,sides,sections, true).rotateX(-Math.PI/2);
 private rest=this.shaft.attributes.position.clone();
 private normals=this.shaft.attributes.normal.clone();
 private guides:T.Mesh[]=[];
 private last=NaN;
 private end=new T.Vector3();
 constructor(rod:T.Group,carbon:T.Material,metal:T.Material){
  for(const a of [this.shaft.attributes.position,this.shaft.attributes.normal])if(a instanceof T.BufferAttribute)a.setUsage(T.DynamicDrawUsage);
  this.shaft.boundingSphere=new T.Sphere(new T.Vector3(0,0,-1),1.4);
  rod.add(new T.Mesh(this.shaft,carbon));
  for(let i=0;i<6;i++){
   const guide=new T.Mesh(new T.TorusGeometry(.017-i*.002,.0025,5,12),metal);
   this.guides.push(guide);rod.add(guide);
  }
  this.bend(0);
 }
 bend(angle:number){
  if(this.last===angle)return this.end;
  this.last=angle;
  let y=0,z=-.30;
  const {position,normal}=this.shaft.attributes;
  for(let i=0;i<=sections;i++){
   const u=i/sections,theta=angle*u*u,cos=Math.cos(theta),sin=Math.sin(theta);
   if(i){
    const mid=angle*((i-.5)/sections)**2;
    y+=Math.sin(mid)*length/sections;z-=Math.cos(mid)*length/sections;
   }
   for(let j=0;j<=sides;j++){
    const k=(sections-i)*(sides+1)+j,v=this.rest.getY(k);
    position.setXYZ(k,this.rest.getX(k),y+v*cos,z+v*sin);
    const ny=this.normals.getY(k),nz=this.normals.getZ(k);
    normal.setXYZ(k,this.normals.getX(k),ny*cos-nz*sin,ny*sin+nz*cos);
   }
   if(i%4===0&&i>0){
    const g=this.guides[i/4-1],radius=.023-.002*i/4;
    g.position.set(0,y-radius*cos,z-radius*sin);g.rotation.x=theta;
   }
  }
  position.needsUpdate=normal.needsUpdate=true;
  return this.end.copy(this.guides[5].position);
 }
}

export class FloatWake{
 readonly root=new T.Group();
 private rings=[0,1,2].map(()=>new T.Mesh(new T.RingGeometry(.961,1,42),
  new T.MeshBasicMaterial({transparent:true,depthWrite:false,color:0xfff0cf,side:T.DoubleSide})));
 private drops=new T.Points(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(3*18),3)),
  new T.PointsMaterial({size:.024,color:0xfff2cc,transparent:true,depthWrite:false}));
 constructor(){
  for(const r of this.rings){r.rotation.x=-Math.PI/2;this.root.add(r);}
  this.root.add(this.drops);this.root.visible=false;
 }
 show(s:State,bob:T.Vector3,level:number,reduced:boolean){
  const landing=s.phase==='waiting',bite=s.phase==='bite',fight=s.phase==='reeling';
  this.root.visible=!reduced&&(fight||((landing||bite)&&s.age<1.35));
  if(!this.root.visible)return;
  this.root.position.set(bob.x,level+.015,bob.z);
  const age=fight?s.age%.87:s.age;
  for(let i=0;i<this.rings.length;i++){
   const r=this.rings[i],t=fight?(age/.87+i/3)%1:(age-.16*i);
   r.visible=t>=0&&t<=1;
   if(!r.visible)continue;
   r.scale.setScalar(.04+(.84-.24*Number(fight))*Math.pow(t,.7));
   r.material.opacity=(1-t)*(.7-.06*i);
  }
  this.drops.visible=s.age<.39;
  if(!this.drops.visible)return;
  const a=this.drops.geometry.attributes.position;
  for(let i=0;i<a.count;i++){
   const r=s.age*(.25+.16*(i%5)),t=i*2.4;
   a.setXYZ(i,r*Math.cos(t),s.age*(1.1+.13*(i%7)-4.91*s.age),r*Math.sin(t));
  }
  a.needsUpdate=true;this.drops.material.opacity=.94*(1-smooth(s.age,.18,.39));
 }
}
