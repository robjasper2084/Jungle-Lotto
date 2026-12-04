import * as T from 'three';
import type {RidePose} from '../../runtime/ride-core/src/controller.ts';
import type {ThreeRiderView} from '../../runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';
import {waterBurst} from './waterBurst.mjs';
import {swimOptics} from './swimOptics.ts';
import {SwimMotion} from './swimMotion.ts';
import {getDisplayedWater} from './displayedWater.ts';
import type {ParkTerrain} from './terrain.ts';
import './swimmer.css';

const from=new T.Vector3(),to=new T.Vector3(),up=new T.Vector3(0,1,0);
const q=new T.Quaternion(),world=new T.Quaternion(),inv=new T.Quaternion();
// Solve each limb toward a stroke direction in the swimmer's heading frame.
function aim(bone:T.Object3D,end:T.Object3D,yaw:number,x:number,y:number,z:number,weight:number){
 end.getWorldPosition(from).sub(bone.getWorldPosition(to)).normalize();
 to.set(x,y,z).applyAxisAngle(up,yaw).normalize();
 q.setFromUnitVectors(from,to).multiply(bone.getWorldQuaternion(world));
 bone.quaternion.slerp(q.premultiply(bone.parent!.getWorldQuaternion(inv).invert()),weight);
}
export class Swimmer extends SwimMotion{
 readonly tray=document.createElement('div');
 readonly dive=document.createElement('button');
 readonly board=document.createElement('button');
 readonly state=document.createElement('output');
 private burst:ReturnType<typeof waterBurst>;
 wet=false;
 readonly submerged:ReturnType<typeof swimOptics>;
 private weight=0;
 private phase=0;
 private accepted=false;
 private message='';
 private until=0;
 constructor(scene:T.Scene,terrain:ParkTerrain){
  super(terrain);this.submerged=swimOptics(scene);
  this.datum=(x,z)=>getDisplayedWater(scene)?.datum(x,z)??0;
  this.burst=waterBurst(scene);
  this.tray.id='swimmer';this.tray.hidden=true;
  this.board.textContent='Board Z';this.board.setAttribute('aria-label','Call and board the Seabreacher Z');
  this.tray.append(this.state,this.dive,this.board);document.body.append(this.tray);
  this.dive.onclick=()=>this.diving=!this.diving;
 }
 report(message:string){this.message=message;this.until=performance.now()+3500}
 update(p:RidePose,dt:number,enabled:boolean,show:boolean){
  const wet=enabled&&p.footMode===2&&!this.terrain.land(p.x,p.z,p.y);
  const level=wet?this.datum(p.x,p.z):0, entered=wet&&p.y<level+.08;
  this.burst(p,dt,entered&&!this.accepted,0,0,level);this.accepted=entered;
  this.wet=wet;
  const hidden=!entered||!show;
  if(this.tray.hidden!==hidden)this.tray.hidden=hidden;
  if(!wet){this.weight=0;this.message='';return}
  const moving=Math.min(1,Math.abs(p.speed)/1.6);
  this.weight=T.MathUtils.smoothstep(level-p.y,.86,1.25);
  this.phase+=dt*(3.7+moving*1.7);
  const depth=this.swimmingDepth(p.x,p.z);
  this.dive.hidden=depth<1.6;this.board.hidden=this.diving||p.y< -1.4||depth<1.6;
  const label=this.diving?'Surface':'Dive';
  if(this.dive.textContent!==label){this.dive.textContent=label;this.dive.title=label+' (Space or Jump)'}
  const mode=this.weight<.6?'Wading':this.diving?'Diving':moving<.08?'Treading':'Swimming';
  const status=this.message&&performance.now()<this.until?this.message:mode+' · '+depth.toFixed(1)+' m';
  if(this.state.textContent!==status){this.state.textContent=status;this.tray.dataset.mode=mode}
 }
 animate(hero:ThreeRiderView,p:RidePose){
  const w=this.weight;
  if(!this.wet||!w)return;
  const speed=Math.min(1,Math.abs(p.speed)/1.65),wave=Math.sin(this.phase),reach=(wave+1)*.5;
  const pitch=w*speed*.83;
  // Pivot the torso about the waterline so the face stays above water.
  hero.rider.rotation.x+=pitch;
  hero.rider.position.y+=1.38*(1-Math.cos(pitch))+.045*w*wave;
  hero.rider.position.z-=1.38*Math.sin(pitch);
  hero.root.updateMatrixWorld(true);
  for(const l of hero.arms){
   const side=l.upper.name.startsWith('Left')?1:-1;
   aim(l.upper,l.knee,p.headingY,side*(.8-.66*reach*speed),-.5+.29*speed,reach-.1,w);
   aim(l.knee,l.foot,p.headingY,side*(.24-.48*reach),-.16,1,w);
  }
  for(const l of hero.legs){
   const side=l.upper.name.startsWith('Left')?1:-1;
   aim(l.upper,l.knee,p.headingY,side*.15,-1+.55*speed,-speed+.25*side*wave,w);
   aim(l.knee,l.foot,p.headingY,side*.1,-.65+.49*speed,-.85+.22*side*wave,w);
  }
 }
 cameraFloor(x:number,z:number,y:number){
  return this.wet&&!this.terrain.land(x,z,y)?this.datum(x,z)-this.swimmingDepth(x,z)+.25:this.terrain.height(x,z,y)+.65;
 }
 optics(camera:T.PerspectiveCamera,reduced:boolean){
  const below=this.wet&&camera.position.y<-.03&&!this.terrain.land(camera.position.x,camera.position.z,camera.position.y);
  if(document.body.classList.contains('submerged')!==below)document.body.classList.toggle('submerged',below);
  if(below){
   this.submerged.begin(camera.position,reduced?0:this.phase);
   const depth=Math.min(1,-camera.position.y/.38);
   camera.fov=60-depth*(12+(reduced?0:Math.sin(this.phase)*.48));
   camera.updateProjectionMatrix();
  }
 }
}
