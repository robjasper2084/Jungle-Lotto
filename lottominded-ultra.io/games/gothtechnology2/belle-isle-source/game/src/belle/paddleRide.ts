import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {PaddleDog} from './paddleDog.ts';
import * as T from 'three';
import type {ParkTerrain} from './terrain.ts';
import type {FlightObstacle} from './hoverController.ts';
import type {FishingSpot} from './fishingPlan.ts';
import {getWorldWeather} from './weatherRegistry.ts';
import {getDisplayedWater,newWaterSample,type DisplayedWaterSurface} from './displayedWater.ts';
import {PaddlePhysics,type PaddleKind} from './paddlePhysics.ts';
import {paddleCast,PaddleFishingSession,type Launch} from './paddleFishing.ts';
import {fitPaddler,type PaddlerAsset} from './paddleRig.ts';
import './paddleRide.css';

export type PaddleOptions={
 dog?:{state:()=>'off'|'hold'|'follow';load:()=>Promise<GLTF>};
 terrain:ParkTerrain;hero:PaddlerAsset;traffic?:FlightObstacle;
 prepare?:Parameters<typeof fitPaddler>[2];hour:()=>number;available:()=>boolean;
};
const names={kayak:'Fishing kayak',canoe:'Touring canoe'};
const moves:Record<string,string>={ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD'};
const focusGame=()=>document.getElementById('game')?.focus({preventScroll:true});
type Craft={sim:PaddlePhysics;rig:ReturnType<typeof fitPaddler>};

/** A single draw for small blade eddies and the two diverging shoulders
 * of the wake. Each contact stays behind in world space as the hull moves. */
class PaddleWake{
 private rings=Array.from({length:32},()=>({x:0,z:0,age:9,heading:0,blade:false}));
 private head=0;private gap=0;private dipped=false;
 private surface=newWaterSample();
 private transform=new T.Object3D();
 readonly mesh=new T.InstancedMesh(new T.RingGeometry(.95,1,36).rotateX(-Math.PI/2),
  new T.MeshBasicMaterial({color:0xd4f2f0,transparent:true,opacity:.26,depthWrite:false,side:T.DoubleSide}),this.rings.length);
 constructor(){
  this.mesh.name='Paddle blade eddies';this.mesh.frustumCulled=false;this.mesh.count=0;
  this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 }
 clear(){for(const r of this.rings)r.age=9;this.gap=this.head=this.mesh.count=0;this.dipped=false;}
 private add(x:number,z:number,heading:number,blade:boolean){
  const r=this.rings[this.head++%this.rings.length];r.x=x;r.z=z;r.age=0;r.heading=heading;r.blade=blade;
 }
 tick(dt:number,{sim,rig}:Craft,water:DisplayedWaterSurface,rod:boolean){
  const p=sim.pose,tip=rig.blade;
  const wet=!rod&&!sim.motor&&sim.effort>.1&&tip.y<water.height(tip.x,tip.z);
  if(wet&&!this.dipped)this.add(tip.x,tip.z,p.heading,true);
  this.dipped=wet;
  this.gap+=sim.waterSpeed*dt;
  if(this.gap>.25){
   this.gap=0;
   const s=Math.sin(p.heading),c=Math.cos(p.heading);
   for(const side of [-1,1]){
    const u=side*sim.profile.beam*.45,v=sim.profile.length*.23*Math.sign(p.speed);
    this.add(p.x+s*v+c*u,p.z+c*v-s*u,p.heading-side*.28,false);
   }
  }
  let count=0;
  for(const r of this.rings){
   if(r.age>=1.48)continue;
   r.age+=dt;
   const w=water.sample(r.x,r.z,this.surface),t=this.transform;
   t.position.set(r.x,w.height+.012,r.z);
   t.rotation.set(-Math.atan(w.dz),r.heading,Math.atan(w.dx),'ZXY');
   const radius=.07+.48*r.age;
   t.scale.set(radius*(r.blade?1:.42),1,radius*(r.blade?1:1.42));
   t.updateMatrix();
   this.mesh.setMatrixAt(count++,t.matrix);
  }
  this.mesh.count=count;this.mesh.visible=count>0;
  if(count)this.mesh.instanceMatrix.needsUpdate=true;
 }
}

export class PaddleRide{
 private readonly cache=new Map<PaddleKind,Craft>();
 private craft?:Craft;
 private passenger?:PaddleDog;
 private dogStep=0;
 get dogAboard(){return !!this.craft&&this.passenger?.root.parent===this.craft.rig.hull;}
 async prepareDog(){
  const provider=this.options.dog;
  if(!provider||this.passenger)return;
  const asset=await provider.load();
  this.passenger??=new PaddleDog(asset);
 }
 private wake?:PaddleWake;
 private water:DisplayedWaterSurface;
 private keys=new Set<string>();
 private touches=new Map<number,string>();
 private panel=document.createElement('section');
 private status:HTMLElement;
 private anchor:HTMLButtonElement;
 private motor:HTMLButtonElement;
 private forward:HTMLButtonElement;
 private nextHud=0;
 private warning=0;
 private wakeStep=0;
 private anchored=false;
 private priorAnchor=false;
 private first=false;
 private viewSnap=true;
 private location='';
 private eye=new T.Vector3();private aim=new T.Vector3();private ray=new T.Vector3();
 session?:PaddleFishingSession;
 get pose(){return this.craft?.sim.pose;}
 get flight(){return this.craft!.rig.flight;}
 get afloat(){return !!this.craft;}
 constructor(private scene:T.Scene,private options:PaddleOptions,private controls:{allowed:()=>boolean;fish:()=>void;leave:()=>void}){
  this.water=getDisplayedWater(scene)!;
  const panel=this.panel;
  panel.className='paddle-hud';panel.hidden=true;panel.setAttribute('aria-label','Paddling');
  panel.innerHTML=`
   <div class="paddle-strip"><strong></strong><span></span>
    <button type="button" data-view>View</button><button type="button" data-return>Return</button>
   </div>
   <div class="paddle-deck">
    <div class="paddle-grip"><button data-stroke="KeyA" aria-label="Turn left"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></button><button data-stroke="KeyD" aria-label="Turn right"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></button></div>
    <div class="paddle-tools"><button type="button" data-motor aria-label="Electric motor" aria-pressed="false">Motor</button><button type="button" data-anchor>Anchor</button><button type="button" data-fish>Fish</button></div>
    <div class="paddle-grip"><button data-stroke="KeyS">Back</button><button data-stroke="KeyW">Paddle</button></div>
   </div>
   <div class="paddle-keys">W S paddle · A D steer · X anchor · Space fish · V view · Esc return</div>`;
  this.status=panel.querySelector('span')!;
  this.anchor=panel.querySelector('[data-anchor]')!;
  this.motor=panel.querySelector('[data-motor]')!;
  this.forward=panel.querySelector('[data-stroke=KeyW]')!;
  const bind=(button:HTMLButtonElement,run:()=>void)=>{
   button.onclick=()=>{if(this.craft&&controls.allowed()){run();focusGame();}};
  };
  bind(this.motor,()=>this.toggleMotor());
  bind(this.anchor,()=>this.toggleAnchor());
  bind(panel.querySelector('[data-view]')!,()=>this.view());
  bind(panel.querySelector('[data-fish]')!,controls.fish);
  bind(panel.querySelector('[data-return]')!,controls.leave);
  panel.querySelectorAll<HTMLButtonElement>('[data-stroke]').forEach(b=>{
   const code=b.dataset.stroke!;
   b.onpointerdown=e=>{
    if(e.button||!controls.allowed()||!this.craft)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);this.touches.set(e.pointerId,code);focusGame();
   };
   b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>this.touches.delete(e.pointerId);
   b.onkeydown=e=>{if(['Space','Enter'].includes(e.code)&&controls.allowed()){e.preventDefault();this.keys.add(code);}};
   b.onkeyup=b.onblur=()=>this.keys.delete(code);
  });
  document.body.append(panel);
 }
 launch(kind:PaddleKind,point:Launch,bringDog=false){
  if(bringDog&&(!this.passenger||this.options.dog?.state()==='hold'))return false;
  if(!this.water||!this.options.available()||!this.controls.allowed()||this.craft)return false;
  const o=this.options,known=this.cache.get(kind);
  const sim=known?.sim??new PaddlePhysics(kind,o.terrain,this.water,o.traffic);
  if(!sim.reset(point.x,point.z,point.heading,bringDog))return false;
  this.craft=known??{sim,rig:fitPaddler(sim,o.hero,o.prepare)};
  this.craft.rig.reset();
  this.dogStep=0;
  if(bringDog)this.passenger!.board(this.craft.rig.hull,kind);
  if(!known)this.cache.set(kind,this.craft);
  this.wake??=new PaddleWake();this.wake.clear();this.wakeStep=0;
  this.scene.add(this.craft.rig.hull,this.wake.mesh);
  this.first=false;this.viewSnap=true;this.anchored=false;this.warning=0;
  this.location=point.name;
  this.panel.dataset.kind=kind;
  this.panel.dataset.dog=this.dogAboard?'aboard':'ashore';
  this.motor.hidden=kind!=='kayak';
  this.panel.querySelector('.paddle-keys')!.textContent='W S move · A D steer · '+(kind==='kayak'?'M motor · ':'')+'X anchor · Space fish · V view · Esc return';
  this.panel.querySelector('strong')!.textContent=names[kind]+(bringDog?' · Boerboel':'');
  this.panel.hidden=false;
  document.body.classList.add('is-paddling');
  this.refresh();focusGame();
  return true;
 }
 view(){this.first=!this.first;this.viewSnap=true;}
 private toggleMotor(){
  const sim=this.craft?.sim;
  if(!sim||sim.kind!=='kayak')return;
  sim.motor=!sim.motor;this.warning=0;this.clear();this.refresh();
 }
 private toggleAnchor(){this.anchored=!this.anchored;this.clear();this.refresh();}
 private refresh(){
  const sim=this.craft!.sim;
  const mode=sim.motor?'true':'false';
  if(this.motor.getAttribute('aria-pressed')!==mode){
   this.motor.setAttribute('aria-pressed',mode);
   this.motor.textContent=sim.motor?'Motor on':'Motor';
   this.forward.textContent=sim.motor?'Ahead':'Paddle';
  }
  this.anchor.textContent=this.anchored?'Lift anchor':'Anchor';
  this.anchor.setAttribute('aria-pressed',String(this.anchored));
  if(!this.warning)this.status.textContent=sim.collision?'Hull contact · back away':this.anchored?'Anchored':(Math.hypot(sim.velocityX,sim.velocityZ)*2.237).toFixed(1)+' mph';
  this.nextHud=.12;
 }
 private held(code:string){
  if(this.keys.has(code))return 1;
  for(const k of this.touches.values())if(k===code)return 1;
  return 0;
 }
 key(e:KeyboardEvent){
  const code=moves[e.code]??e.code;
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(!['KeyW','KeyS','KeyA','KeyD','KeyX','KeyM','KeyV','Space','Escape'].includes(code))return;
  e.preventDefault();if(e.repeat)return;
  if(code==='Escape')this.controls.leave();
  else if(code==='KeyM')this.toggleMotor();
  else if(code==='KeyX')this.toggleAnchor();
  else if(code==='KeyV')this.view();
  else if(code==='Space')this.controls.fish();
  else this.keys.add(code);
 }
 keyUp(code:string){this.keys.delete(moves[code]??code);}
 clear(){this.keys.clear();this.touches.clear();}
 checkedCast(distance=15){
  if(this.craft)return paddleCast(this.craft.sim.pose,this.water,this.options.terrain,this.options.traffic,distance);
 }
 fish():FishingSpot|undefined{
  if(!this.craft||this.session)return;
  const p=this.craft.sim.pose;
  const cast=this.checkedCast();
  this.clear();
  if(!cast){this.warning=3;this.status.textContent='Turn to open water';return;}
  this.priorAnchor=this.anchored;this.anchored=true;this.panel.hidden=true;
  const level=this.water.datum(p.x,p.z);
  this.session=this.tackle(level);
  this.session.environment.waterLevel=this.water.height(...cast);
  this.viewSnap=true;
  return {id:'paddle',name:this.location+' · '+names[this.craft.sim.kind],stand:[p.x,p.z],cast,level};
 }
 tackle(level:number){
  const frame=getWorldWeather(this.scene)?.getSnapshot();
  return new PaddleFishingSession({hour:this.options.hour(),waterKind:level?'lake':'river',waterLevel:level,
   windSpeed:Math.hypot(frame?.windX??0,frame?.windZ??0),rain:frame?.rain});
 }
 stow(){
  this.clear();this.session=undefined;this.anchored=this.priorAnchor;
  this.panel.hidden=false;this.viewSnap=true;this.warning=0;this.refresh();focusGame();
 }
 leave(){
  if(!this.craft)return;
  this.passenger?.leave();this.dogStep=0;delete this.panel.dataset.dog;
  this.clear();this.craft.rig.hull.removeFromParent();this.wake!.mesh.removeFromParent();
  this.craft=undefined;this.session=undefined;this.panel.hidden=true;
  document.body.classList.remove('is-paddling');
 }
 advance(dt:number,spot:FishingSpot|undefined,reduced:boolean){
  const craft=this.craft!,frame=getWorldWeather(this.scene)?.getSnapshot();
  craft.sim.advance(dt,this.held('KeyW')-this.held('KeyS'),this.held('KeyD')-this.held('KeyA'),this.anchored,frame?.windX,frame?.windZ);
  if(this.session&&spot){
   const e=this.session.environment;
   e.windSpeed=Math.hypot(frame?.windX??0,frame?.windZ??0);e.rain=frame?.rain??0;
   e.waterLevel=this.water.height(...spot.cast);
  }
  this.warning=Math.max(0,this.warning-dt);this.nextHud-=dt;
  if(!this.session&&this.nextHud<=0)this.refresh();
  if(this.dogAboard)this.dogStep+=dt;
  this.wakeStep=reduced?0:dt;
  if(reduced)this.wake!.mesh.visible=false;
 }
 waterHeight(x:number,z:number){return this.water.height(x,z);}
 present(rod:T.Group,knob:T.Object3D,reduced:boolean){
  this.craft!.rig.update(rod,knob,this.session,reduced);
  if(this.dogStep>0){
   this.passenger!.update(this.dogStep,this.craft!.sim,this.session,reduced);
   this.dogStep=0;
  }
  if(this.wakeStep>0){
   this.wake!.tick(this.wakeStep,this.craft!,this.water,!!this.session);
   this.wakeStep=0;
  }
 }
 camera(camera:T.PerspectiveCamera,dt:number,snap:boolean){
  const {sim,rig}=this.craft!,p=sim.pose;
  const s=Math.sin(p.heading),c=Math.cos(p.heading),aim=this.aim,at=this.eye;
  const fov=this.first?(this.session?56:68):51;
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  rig.rider.visible=!this.first;
  if(this.first){
   at.set(p.x+s*.04,p.y+1.13,p.z+c*.04);
   aim.copy(at);aim.x+=s*10;aim.z+=c*10;aim.y-=this.session?1.16+1.5*this.session.progress:1.95;
   // Look just past the rod. Keep the strike visible against open water
   // and the reel clear of the lower-right touch controls.
   if(this.session){
    const offset=.18*Math.min(1,camera.aspect);
    at.x-=c*offset;at.z+=s*offset;
   }
  }else{
   const d=(sim.kind==='canoe'?5.82:5.18)*Math.max(1,Math.min(1.38,.85/camera.aspect));
   const side=this.dogAboard?2.12:this.session?1.85:.96;
   aim.set(p.x+s*.85,p.y+.33,p.z+c*.85);
   at.set(p.x-s*d+c*side,p.y+(this.session?1.98:2.38),p.z-c*d-s*side);
   const dir=this.ray.subVectors(at,aim),length=dir.length();dir.normalize();
   const hit=this.options.terrain.raycastCamera(aim,dir,length,.18);
   if(hit!==null)at.copy(aim).addScaledVector(dir,Math.max(.22,hit-.22));
   if(at.distanceToSquared(aim)<1.35)rig.rider.visible=false;
  }
  camera.position.lerp(at,this.first||snap||this.viewSnap?1:1-Math.exp(-dt*12));
  camera.lookAt(aim);this.viewSnap=false;
 }
}
