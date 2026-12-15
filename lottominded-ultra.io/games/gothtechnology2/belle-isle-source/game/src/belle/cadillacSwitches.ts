import * as T from 'three';
import {dashSwitches,type CadillacHydraulics} from './cadillacHydraulics.ts';
import {receiverFit} from './dashboardReceiver.ts';

const radio=receiverFit.cadillac;
const height=.093,width=.266;
const column=(i:number)=>(i+.5)/dashSwitches.length;

// The receiver keeps its own UVs and controls. The switch box sits just
// beneath its bottom lip with a small reveal and slopes toward the driver.
function faceplate(){
 const c=document.createElement('canvas');
 c.width=768;c.height=264;
 const ctx=c.getContext('2d')!;
 const metal=ctx.createLinearGradient(0,0,25,c.height);
 for(const [at,color] of [[0,'#f1f4e9'],[.3,'#7f8c9c'],[.52,'#eff5ff'],[.54,'#262b31'],[1,'#aebac4']] as const)metal.addColorStop(at,color);
 ctx.fillStyle=metal;ctx.fillRect(0,0,c.width,c.height);
 const glass=ctx.createLinearGradient(0,0,86,c.height);
 glass.addColorStop(0,'#101015');glass.addColorStop(.44,'#394352');glass.addColorStop(1,'#070b12');
 ctx.fillStyle=glass;ctx.fillRect(6,6,756,252);
 ctx.textAlign='center';ctx.fillStyle='#fbebd6';ctx.font='italic bold 37px Georgia';
 ctx.fillText('Fleetwood',384,44);
 for(const x of [36,506]){
  ctx.fillStyle=metal;ctx.fillRect(x,24,226,4);ctx.fillRect(x,33,226,2);
 }
 const disc=(x:number,y:number,r:number,color:string|CanvasGradient)=>{
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
 };
 for(const x of [17,751])for(const y of [16,248]){
  disc(x,y,7,metal);ctx.fillStyle='#0c1420';ctx.fillRect(x-4,y-1,8,2);
 }
 for(const [i,group] of dashSwitches.entries()){
  const x=column(i)*c.width;
  disc(x,134,50,'#080b10');disc(x,131,48,metal);disc(x,131,41,'#131a24');
  disc(x,131,36,'#ba9868');disc(x,131,31,metal);disc(x,131,20,'#080d16');
  ctx.fillStyle='#fff5da';ctx.font='bold 31px Arial';ctx.fillText(group.short.toUpperCase(),x,238,112);
 }
 const map=new T.CanvasTexture(c);
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return map;
}

export class CadillacSwitchBox {
 private readonly rig:CadillacHydraulics;
 private readonly canvas:HTMLCanvasElement;
 private readonly events=new AbortController();
 private readonly ray=new T.Raycaster();
 private readonly ndc=new T.Vector2();
 private readonly texture=faceplate();
 private readonly plate=new T.Mesh(new T.BoxGeometry(width,height,.04),
   new T.MeshBasicMaterial({map:this.texture,toneMapped:false}));
 private readonly levers:T.InstancedMesh<T.LatheGeometry,T.MeshStandardMaterial>;
 private readonly pose=new T.Object3D();
 private readonly panel=document.createElement('div');
 private readonly buttons:HTMLButtonElement[]=[];
 private readonly levels=dashSwitches.map(()=>-1);
 private physical=false;
 private expanded=false;
 private active?:{target:HTMLElement;id:number;time:number};

 constructor(canvas:HTMLCanvasElement,camera:T.PerspectiveCamera,mount:T.Object3D,rig:CadillacHydraulics,
  red:boolean,view:HTMLElement){
  this.canvas=canvas;this.rig=rig;
  this.plate.visible=false;this.plate.name='Fleetwood switch panel';
  this.plate.rotation.set(-.21,Math.PI,0,'YXZ');
  this.plate.position.set(0,radio.y-radio.height/2-height/2-.013,radio.z+.017);
  const profile=[[.002,0],[.004,0],[.004,.009],[.006,.011],[.006,.024],
   [.005,.025],[.006,.026],[.006,.028],[.005,.029],[.006,.030],[.006,.032],[.004,.034],[0,.034]];
  const shape=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),16);
  this.levers=new T.InstancedMesh(shape,new T.MeshStandardMaterial({metalness:.52,roughness:.24,
   emissive:0x13151c}),dashSwitches.length);
  this.levers.name='Hydraulic toggles';
  for(let i=0;i<6;i++)this.levers.setColorAt(i,new T.Color(i===2||i===3?0xffa341:red?0xf2f8ff:0x4094ff));
  this.plate.add(this.levers);mount.add(this.plate);
  const signal=this.events.signal;
  this.panel.className='hydraulic-switches';
  this.panel.setAttribute('role','group');this.panel.setAttribute('aria-label','Hydraulics. Tap to raise or drop. Hold to adjust.');
  this.panel.classList.toggle('silver',!red);
  for(const [i,group] of dashSwitches.entries()){
   const b=document.createElement('button');
   b.type='button';b.title=group.label+' · Tap to lift or drop · Hold to adjust';
   b.setAttribute('aria-label',group.label+' suspension');
   b.innerHTML='<i></i>'+group.short.toUpperCase();
   b.addEventListener('pointerdown',e=>{
    if(this.expanded)this.begin(e,i,b);
   },{signal});
   // Keyboard and assistive clicks don't have a pointer sequence.
   b.addEventListener('click',e=>{
    if(this.expanded&&e.detail===0&&this.rig.beginSwitch(i,e.shiftKey))this.rig.endSwitch(true);
   },{signal});
   this.buttons.push(b);this.panel.append(b);
  }
  view.querySelector('.deck-keys')!.after(this.panel);
  canvas.addEventListener('pointerdown',e=>{
   if(!this.physical||this.active)return;
   const r=canvas.getBoundingClientRect();
   this.ndc.set((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height);
   this.ray.setFromCamera(this.ndc,camera);
   const hit=this.ray.intersectObject(this.plate,true)[0];
   if(!hit?.uv)return;
   const index=hit.instanceId??Math.min(5,Math.floor(hit.uv.x*6));
   this.begin(e,index,canvas);
  },{capture:true,signal});
  const finish=(e:PointerEvent)=>{
   if(this.active?.id!==e.pointerId)return;
   this.release(e.type==='pointerup'&&e.timeStamp-this.active.time<=210);
  };
  for(const ev of ['pointerup','pointercancel','lostpointercapture'] as const){
   window.addEventListener(ev,finish,{capture:true,signal});
  }
  window.addEventListener('blur',()=>this.release(),{signal});
  this.update();
 }
 private begin(e:PointerEvent,index:number,target:HTMLElement){
  if(e.button!==0||this.active||!this.rig.beginSwitch(index,e.shiftKey))return;
  e.preventDefault();e.stopImmediatePropagation();
  this.active={id:e.pointerId,time:e.timeStamp,target};
  target.setPointerCapture(e.pointerId);
  this.canvas.focus({preventScroll:true});
 }
 private release(tap=false){
  if(!this.active)return;
  const {id,target}=this.active;this.active=undefined;
  this.rig.endSwitch(tap);
  if(target.hasPointerCapture(id))target.releasePointerCapture(id);
 }
 sync(visible:boolean,focused:boolean,library:boolean){
  if(this.plate.visible!==visible)
   document.body.classList.toggle('cadillac-switches',visible);
  this.plate.visible=visible;
  this.physical=visible&&!focused&&!library;
  this.expanded=visible&&focused&&!library;
  if(this.active&&!(this.active.target===this.canvas?this.physical:this.expanded))this.release();
 }
 update(){
  for(let i=0;i<6;i++){
   const level=Math.round(this.rig.switchLevel(i)*100);
   if(this.levels[i]===level)continue;
   this.levels[i]=level;
   this.pose.position.set(width*(column(i)-.5),0,.02);
   this.pose.rotation.x=Math.PI*.5+.69-level*.0138;
   this.pose.updateMatrix();this.levers.setMatrixAt(i,this.pose.matrix);
   this.levers.instanceMatrix.needsUpdate=true;
   this.buttons[i].style.setProperty('--travel',String(level/100));
   this.buttons[i].setAttribute('aria-description',level+'% extension');
  }
 }
 dispose(){
  document.body.classList.remove('cadillac-switches');
  this.release();this.events.abort();this.panel.remove();this.plate.removeFromParent();
  this.texture.dispose();this.plate.geometry.dispose();this.plate.material.dispose();
  this.levers.geometry.dispose();this.levers.material.dispose();this.levers.dispose();
 }
}
