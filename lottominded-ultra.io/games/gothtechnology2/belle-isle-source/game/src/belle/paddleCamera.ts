import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import type {PaddlePhysics} from './paddlePhysics.ts';

const views=['Chase','Seat','Wide','Overhead'] as const;
const clamp=T.MathUtils.clamp;
type Touch={x:number; y:number};

/** One camera controller for the two paddle craft. The HUD owns its own
 * pointers so steering and looking can happen at the same time. */
export class PaddleCamera{
 private index=0;
 private yaw=0;
 private pitch=0;
 private zoom=1;
 private snap=true;
 private wasLow=false;
 private points=new Map<number,Touch>();
 private eye=new T.Vector3();
 private aim=new T.Vector3();
 private ray=new T.Vector3();
 private canvas:HTMLElement|null;
 private terrain:ParkTerrain;
 constructor(terrain:ParkTerrain,allowed:()=>boolean){
  this.terrain=terrain;
  const canvas=this.canvas=typeof document==='undefined'?null:document.getElementById('game');
  if(!canvas)return;
  canvas.addEventListener('pointerdown',e=>{
   if(!allowed()||e.button!==0||this.points.size>=2)return;
   this.points.set(e.pointerId,{x:e.clientX,y:e.clientY});
   canvas.setPointerCapture(e.pointerId);
   e.preventDefault();e.stopImmediatePropagation();
  },true);
  canvas.addEventListener('pointermove',e=>{
   const p=this.points.get(e.pointerId);
   if(!p)return;
   if(!allowed()){this.clear();return;}
   e.preventDefault();e.stopImmediatePropagation();
   const x=e.clientX,y=e.clientY;
   if(this.points.size===2){
    for(const q of this.points.values())if(q!==p){
     const before=Math.hypot(q.x-p.x,q.y-p.y),after=Math.hypot(q.x-x,q.y-y);
     if(before>12&&after>12)this.scale(before/after);
    }
   }else{
    const k=4.5/Math.max(320,Math.min(canvas.clientWidth,canvas.clientHeight));
    this.rotate((x-p.x)*k,(y-p.y)*k);
   }
   p.x=x;p.y=y;
  },true);
  const release=(e:PointerEvent)=>{this.points.delete(e.pointerId);};
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(name,release,true);
  canvas.addEventListener('wheel',e=>{
   if(!allowed()||e.ctrlKey||e.metaKey)return;
   e.preventDefault();e.stopImmediatePropagation();
   this.scale(Math.exp(clamp(e.deltaY*(e.deltaMode?.04:.0015),-.35,.35)));
  },{passive:false,capture:true});
 }
 clear(){
  for(const id of this.points.keys())if(this.canvas?.hasPointerCapture(id))this.canvas.releasePointerCapture(id);
  this.points.clear();
 }
 get underDeck(){return this.wasLow;}
 get name(){return views[this.index];}
 rotate(dx:number,dy:number){
  this.yaw=(this.yaw+dx)%(2*Math.PI);
  this.pitch=clamp(this.pitch+dy,-1.4,1.4);
 }
 scale(ratio:number){this.zoom=clamp(this.zoom*ratio,.5,2.45);}
 reset(index=this.index){
  this.clear();this.index=index;this.yaw=this.pitch=0;this.zoom=1;this.snap=true;
 }
 cycle(){this.reset((this.index+1)%views.length);}
 apply(camera:T.PerspectiveCamera,sim:PaddlePhysics,dt:number,snap:boolean,dog:boolean,progress?:number){
  const p=sim.pose,at=this.eye,aim=this.aim,rod=progress!==undefined;
  const cover=sim.overhead,low=cover>(this.wasLow?.02:.07);
  const first=this.index===1||low;
  const yaw=p.heading+(low?0:this.yaw);
  const s=Math.sin(p.heading),c=Math.cos(p.heading),sx=Math.sin(yaw),cz=Math.cos(yaw);
  const fov=low?76:first?clamp((rod?56:68)*this.zoom,35,84):this.index===2?61:51;
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  if(first){
   // Under a low span, sight along the bow until the stern clears. Keep the
   // chosen orbit and zoom untouched so the previous view comes right back.
   const forward=low?sim.profile.length*.5:.04,side=rod&&!low?.18*Math.min(1,camera.aspect):0;
   at.set(p.x+s*forward-c*side,p.y+(low?.27:1.13),p.z+c*forward+s*side);
   const tilt=low?-.028:clamp(this.pitch-(rod?.116+.15*progress!:.195),-1.14,.89);
   aim.set(at.x+sx*10,at.y+Math.tan(tilt)*10,at.z+cz*10);
  }else{
   const aerial=this.index===3;
   const distance=(aerial?13:this.index===2?9.7:sim.kind==='canoe'?5.82:5.18)*this.zoom*clamp(.85/camera.aspect,1,1.38);
   const pitch=clamp((aerial?1.46:rod?.28:.353)+this.pitch,.04,1.53);
   const back=distance*Math.cos(pitch),side=aerial?0:(dog?2.12:rod?1.85:.96)*Math.min(this.zoom,1);
   const lead=aerial?0:rod?1.4:.75;
   aim.set(p.x+s*lead,p.y+.36,p.z+c*lead);
   at.set(p.x-sx*back+cz*side,p.y+.36+distance*Math.sin(pitch),p.z-cz*back-sx*side);
  }
  camera.position.lerp(at,first||snap||this.snap||this.wasLow!==low?1:1-Math.exp(-dt*15));
  this.snap=false;this.wasLow=low;
  if(!first){
   const dir=this.ray.subVectors(camera.position,aim),length=dir.length();
   const hit=this.terrain.raycastCamera(aim,dir.normalize(),length,.18);
   if(hit!=null)camera.position.copy(aim).addScaledVector(dir,Math.max(.22,hit-.22));
  }
  camera.lookAt(aim);
  return first||camera.position.distanceToSquared(aim)<1.35;
 }
}
