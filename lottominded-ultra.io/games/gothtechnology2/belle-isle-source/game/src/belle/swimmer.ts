import * as T from 'three';
import type {RidePose} from '../../runtime/ride-core/src/controller.ts';
import type {ThreeRiderView} from '../../runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';
import {waterBurst} from './waterBurst.mjs';
import {swimOptics} from './swimOptics.ts';
import {SwimMotion} from './swimMotion.ts';
import {getDisplayedWater} from './displayedWater.ts';
import {DETROIT_RIVER_REALISM_ENABLED} from './detroitRiverEnvironment.ts';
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
 readonly down=document.createElement('button');
 readonly up=document.createElement('button');
 private verticalHeld=new Set<number>();
 get vertical(){return Number(this.verticalHeld.has(1))-Number(this.verticalHeld.has(-1));}
 clearVertical(){this.verticalHeld.clear();}
 readonly state=document.createElement('output');
 private burst:ReturnType<typeof waterBurst>;
 wet=false;
 private headSubmerged=false;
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
  this.board.textContent='Board Sea Creature';this.board.setAttribute('aria-label','Call and board the Sea Creature');
  for(const [b,axis,label] of [[this.down,1,'↓ Depth'],[this.up,-1,'↑ Depth']] as const){
   b.type='button';b.textContent=label;b.hidden=true;b.style.minHeight='44px';b.setAttribute('aria-label',axis>0?'Hold to descend':'Hold to ascend');
   b.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);this.verticalHeld.add(axis);};
   b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{this.verticalHeld.delete(axis);};
   b.onkeydown=e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();this.verticalHeld.add(axis);}};
   b.onkeyup=b.onblur=()=>{this.verticalHeld.delete(axis);};
  }
  this.tray.append(this.state,this.dive,this.down,this.up,this.board);document.body.append(this.tray);
  this.dive.onclick=()=>this.diving=!this.diving;
 }
 report(message:string){this.message=message;this.until=performance.now()+3500}
 update(p:RidePose,dt:number,enabled:boolean,show:boolean){
  const wet=enabled&&p.footMode===2&&!this.terrain.land(p.x,p.z,p.y);
  const level=wet?this.datum(p.x,p.z):0, entered=wet&&p.y<level+.08;
  this.burst(p,dt,entered&&!this.accepted,0,0,level);this.accepted=entered;
  this.wet=wet;
  this.headSubmerged=wet&&p.y+1.55<level;
  const hidden=!entered||!show;
  if(this.tray.hidden!==hidden)this.tray.hidden=hidden;
  if(!wet){this.weight=0;this.message='';this.clearVertical();return}
  const moving=Math.min(1,Math.abs(p.speed)/1.6);
  this.weight=T.MathUtils.smoothstep(level-p.y,.86,1.25);
  this.phase+=dt*(3.7+moving*1.7);
  const depth=this.swimmingDepth(p.x,p.z);
  this.dive.hidden=depth<1.6;this.down.hidden=this.up.hidden=depth<1.6;if(hidden||depth<1.6)this.clearVertical();this.board.hidden=this.diving||p.y< -1.4||depth<1.6;
  const label=this.diving?'Surface':'Dive';
  if(this.dive.textContent!==label){this.dive.textContent=label;this.dive.title=label+' (Space or Jump)'}
  const mode=this.weight<.6?'Wading':this.diving?'Diving':moving<.08?'Treading':'Swimming';
  const actualDepth=Math.max(0,level-(p.y+1.55));const status=this.message&&performance.now()<this.until?this.message:mode+' · '+actualDepth.toFixed(1)+' m below surface · '+depth.toFixed(1)+' m bed';
  if(this.state.textContent!==status){this.state.textContent=status;this.tray.dataset.mode=mode}
 }
 animate(hero:ThreeRiderView,p:RidePose){
  const w=this.weight;
  if(!this.wet||!w)return;
  const speed=Math.min(1,Math.abs(p.speed)/1.65),wave=Math.sin(this.phase);
  const pitch=w*(this.diving?Math.max(.44,speed*.87):speed*.83);
  // Pivot the torso about the waterline so the face stays above water.
  hero.rider.rotation.x+=pitch;
  hero.rider.position.y+=1.38*(1-Math.cos(pitch))+.045*w*wave;
  hero.rider.position.z-=1.38*Math.sin(pitch);
  hero.root.updateMatrixWorld(true);
  for(const l of hero.arms){
   const side=l.upper.name.startsWith('Left')?1:-1;
   const stroke=(Math.sin(this.phase+(side>0?0:Math.PI))+1)*.5;
   aim(l.upper,l.knee,p.headingY,side*(.8-.66*stroke*speed),-.5+.29*speed,stroke-.1,w);
   aim(l.knee,l.foot,p.headingY,side*(.24-.48*stroke),this.diving?-.08:-.16,1,w);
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
 optics(camera:T.PerspectiveCamera,reduced:boolean,riverRealism=DETROIT_RIVER_REALISM_ENABLED){
  const surface=this.datum(camera.position.x,camera.position.z);const below=this.wet&&camera.position.y<surface-.03&&!this.terrain.land(camera.position.x,camera.position.z,camera.position.y);
  // The exterior camera's refraction pass owns river color and depth.
  const legacyVisuals=below&&(!riverRealism||surface!==0);
  if(document.body.classList.contains('submerged')!==legacyVisuals)document.body.classList.toggle('submerged',legacyVisuals);
  if(legacyVisuals)this.submerged.begin(camera.position,reduced?0:this.phase,surface);
  if(below){
   const depth=Math.min(1,(surface-camera.position.y)/.38);
   camera.fov=60-depth*(12+(reduced?0:Math.sin(this.phase)*.48));
   camera.updateProjectionMatrix();
  }
  // The chase camera can be above water while the swimmer is still below it.
  return below||this.headSubmerged;
 }
}
