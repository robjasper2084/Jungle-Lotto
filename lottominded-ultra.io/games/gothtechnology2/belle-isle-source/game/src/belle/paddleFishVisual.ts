import * as T from 'three';
import {caughtFish} from './fishingModels.ts';

const smooth=T.MathUtils.smoothstep;
const sprayCount=22;

/** Short, line-anchored rolls during a burst and once on the final approach.
 * The session clock drives the animation, including pause and replay. */
export class FishRunVisual{
 readonly root=new T.Group();
 private readonly model:ReturnType<typeof caughtFish>;
 private readonly jaw=new T.Group();
 private readonly fish=new T.Group();
 private readonly crest=new T.Mesh(
  new T.RingGeometry(.941,1,32,1,.34,5.06).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({color:0xe7f8ef,transparent:true,depthWrite:false}));
 private readonly spray=new T.Points(
  new T.BufferGeometry().setAttribute('position',
   new T.BufferAttribute(new Float32Array(3*sprayCount),3).setUsage(T.DynamicDrawUsage)),
  new T.PointsMaterial({color:0xe9f9fc,size:.019,transparent:true,depthWrite:false}));
 private source?:T.Object3D;
 private lastAge=-1;
 private start=-Infinity;
 private wasRunning=false;
 private closeRoll=false;
 private side=1;

 constructor(model=caughtFish()){
  this.model=model;
  this.root.name='Fishing · run and tail splash';
  this.root.visible=false;
  this.jaw.add(this.fish);
  this.root.add(this.jaw,this.crest,this.spray);
  this.spray.geometry.boundingSphere=new T.Sphere(new T.Vector3(),.55);
 }

 // The trophy and fighting fish are never shown simultaneously. Share
 // their geometry, textures, clock and materials, including the asynchronous
 // Blender upgrade. Only the local transforms belong to this presentation.
 private bind(species:number){
  const shape=this.model.group.children[species];
  if(this.source===shape.children[0])return;
  this.source=shape.children[0];
  this.fish.clear();
  for(const part of shape.children){
   if(part===this.source||part instanceof T.Mesh&&part.material.name==='Fish translucent fin membrane'){
    this.fish.add(part.clone(false));
   }
  }
  // The procedural head ends at +.50. The swim clip is normalized to
  // half its full length (+.605 in the catch model's coordinates).
  this.fish.position.x=shape.children.length===1?-.605:-.5;
 }

 update(bob:T.Vector3,waterY:number,heading:number,age:number,species:number,cm:number,running:boolean,progress:number,afloat=false){
  if(age<this.lastAge){
   this.wasRunning=this.closeRoll=false;
   this.start=-Infinity;
  }
  // Start streaming at hook set, before the first visible burst.
  this.model.show(species);
  const near=progress>=.78;
  if((running&&!this.wasRunning||near&&!this.closeRoll)&&age-this.start>1.05){
   this.start=age;
   this.closeRoll=near;
   this.side=Math.sin(age*2.4+species)>0?1:-1;
  }
  this.wasRunning=running;
  this.lastAge=age;
  const t=age-this.start;
  this.root.visible=t<1.05;
  if(!this.root.visible)return;

  const length=cm*.01,side=this.side;
  this.root.position.set(bob.x,waterY,bob.z);
  this.root.rotation.y=heading;
  this.jaw.visible=t<.78;
  if(this.jaw.visible){
   this.bind(species);
   this.model.update(age*2.45);
   const rise=smooth(t,0,.31)*(1-smooth(t,.41,.78));
   const turn=Math.sin(t*21),roll=Math.sin(t*6.3-.78);
   this.jaw.scale.setScalar(cm/121);
   this.jaw.position.set(0,length*(-.35+rise*(afloat?1.05:.45))+.25*(bob.y-waterY),0);
   this.jaw.rotation.set(side*(.12+roll*.98),side*(.29+turn*.19)+(side<0?Math.PI:0),
    .29*Math.cos(t*6.2)+.044*turn,'YZX');
  }

  // A tail slap sends a crescent across the existing float wake. Its
  // short spray follows gravity and disappears as the drops re-enter.
  const dt=t-.34;
  this.crest.visible=dt>0;
  this.spray.visible=dt>0&&dt<.45;
  if(dt<=0)return;
  const radius=.044+.51*dt;
  this.crest.position.set(-side*length*.71,.012,length*.16);
  this.crest.rotation.y=side>0?0:Math.PI;
  this.crest.scale.set(radius,1,radius*.72);
  this.crest.material.opacity=.67*(1-smooth(dt,.08,.71));
  if(!this.spray.visible)return;
  this.spray.position.copy(this.crest.position);
  const points=this.spray.geometry.attributes.position;
  for(let i=0;i<sprayCount;i++){
   const flight=Math.max(0,dt-.016*(i%4)),a=i*2.4;
   const r=flight*(.34+.11*(i%6)),y=flight*((afloat?1.65:1.04)+.145*(i%7)-4.905*flight);
   points.setXYZ(i,r*Math.cos(a),y>0?y:-.05,r*Math.sin(a));
  }
  points.needsUpdate=true;
  this.spray.material.opacity=.91*(1-smooth(dt,.18,.45));
 }
}
