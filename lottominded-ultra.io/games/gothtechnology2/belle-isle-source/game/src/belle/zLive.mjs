import {waterSheet} from './zSheet.mjs';
import {skin} from './zSkins.mjs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
let template;
export async function loadZ(bytes){
 template=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
}
export function liveZ(){
 if(!template)return null;
 const root=new T.Group(),rig=template.clone(true);root.add(rig);
 root.name='Sea Creature';root.userData.raceZ=true;
 const get=n=>rig.getObjectByName(n),canopies=[],lamps=[];
 const glow=document.createElement('canvas');glow.width=glow.height=128;
 const cx=glow.getContext('2d'),grad=cx.createRadialGradient(64,64,0,64,64,64);
 [[0,1],[.085,.86],[.3,.17],[1,0]].forEach(([t,v])=>grad.addColorStop(t,'rgba(114,239,255,'+v+')'));
 cx.fillStyle=grad;cx.fillRect(0,0,128,128);const haze=new T.CanvasTexture(glow);
 const hud=document.createElement('canvas');hud.width=640;hud.height=320;
 const pen=hud.getContext('2d'),lcd=new T.CanvasTexture(hud);lcd.flipY=false;lcd.colorSpace=T.SRGBColorSpace;
 const materials=new Map();
 rig.traverse(o=>{
  if(!o.isMesh)return;
  const old=o.material;
  if(!materials.has(old))materials.set(old,old.clone());
  const m=o.material=materials.get(old);
  o.castShadow=true;
  // Store an interior mask in unused scene alpha, so no depth threshold can cut across the dash.
  if(!m.name.includes('Smoke'))m.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=0.0;');
  };
  if(m.name.includes('Smoke')){
   m.transmission=0;m.transparent=true;m.opacity=.64;m.depthWrite=true;m.side=T.FrontSide;
   m.color.set(0x233648);m.metalness=.42;canopies.push(o);o.castShadow=false;
  }
  if(o.name==='NavDisplay'){m.map=m.emissiveMap=lcd;m.emissiveIntensity=1}
 });
 for(const key of ['L','R']){
  const node=get('Lamp'+key),glint=new T.Sprite(new T.SpriteMaterial({map:haze,blending:T.AdditiveBlending,depthWrite:false}));
  glint.position.set(key==='L'?.035:-.035,0,.05);glint.scale.setScalar(.71);
  const beam=new T.SpotLight(0xaff6ff,70,13,.36,.7);
  node.add(glint,beam,beam.target);beam.target.position.set(0,-2,7);
  lamps.push({node,beam,glint});
 }
 for(const m of materials.values())if(/Rosso|Race enamel/i.test(m.name))skin(m,'Sea Creature');
 const rotor=get('Impeller'),hatch=get('Hatch');
 const parts=['FoilL','FoilR','ElevatorL','ElevatorR','StickL','StickR','DepthNeedle','SpeedNeedle'].map(get);
 const switches=[],thumbs=[],locks=[get('LatchL'),get('LatchR')];
 rig.traverse(o=>{if(o.name.startsWith('Rocker'))switches.push(o);if(o.name.startsWith('Button'))thumbs.push(o)});
 switches.sort((a,b)=>b.position.x-a.position.x);
 let last=-1,spin=0,open=0;
 const sheet=waterSheet([...materials.values()].filter(m=>/Rosso|Race enamel/i.test(m.name)));
 function apply(s,y,dt=0,t=0,first=false,hatchOpen=false,input={}){
  sheet(s,t);
  const p=s.pose,v=s.speed;
  root.position.set(p.x,y-p.depth,p.z);root.rotation.y=p.heading;
  rig.rotation.x=-s.pitch;rig.rotation.z=s.roll||0;
  const turn=input.steer||0,fin=s.helm??turn,dive=s.plane??s.verticalSpeed/.8,gain=1-Math.exp(-12*dt);
  spin=(spin-dt*(s.drive==null?v*9:s.drive*36+v*1.4))%(Math.PI*2);rotor.rotation.z=spin;
  open=T.MathUtils.clamp(open+(hatchOpen?1:-1)*dt,0,1);
  hatch.rotation.x=-1.13*open*open*(3-2*open);
  const states=[s.light!=='off',s.mode==='dive',!!s.docked,!!s.emergency,open>0];
  switches.forEach((o,i)=>o.rotation.x+=gain*((states[i]?.26:-.26)-o.rotation.x));
  locks.forEach((o,i)=>o.rotation.y=(i?1:-1)*Math.min(1,open*7)*.9);
  thumbs.forEach((o,i)=>o.position.z=-.026+.007*Number(i?!!s.emergency:s.light!=='off'));
  const val=[.21*dive+.13*fin,.21*dive-.13*fin,-.2*dive-.48*s.pitch,-.2*dive-.48*s.pitch,.28*(input.throttle||0),.26*(input.dive||input.trim||0)];
  val.forEach((x,i)=>parts[i].rotation.x+=gain*(x-parts[i].rotation.x));
  parts[5].rotation.z+=gain*(-.22*turn-parts[5].rotation.z);
  parts[6].rotation.z=(p.depth/12*1.5-.75)*Math.PI;
  parts[7].rotation.z=(Math.abs(v)/6*1.5-.75)*Math.PI;
  for(const o of canopies)o.visible=!first;
  for(const {node,glint,beam} of lamps){
   const a=s.light==='survey'?1:s.light==='dim'?.22:0;
   node.material.emissiveIntensity=a*4;beam.intensity=a*84;glint.material.opacity=a;
  }
  if(t-last>.08||t<last){
   last=t;pen.fillStyle='#061623';pen.fillRect(0,0,640,320);
   pen.save();pen.translate(168,160);pen.rotate(-p.heading);
   for(let i=0;i<72;i++){pen.fillStyle=i%6?'#4ba4b7':'#a0f7eb';pen.fillRect(-2,-135,4,i%6?9:21);pen.rotate(Math.PI/36)}
   pen.restore();pen.fillStyle='#8cffdf';pen.font='bold 48px sans-serif';pen.textAlign='center';
   pen.fillText(((Math.round(180-p.heading*180/Math.PI)%360+360)%360)+'°',168,180);pen.textAlign='left';
   pen.font='bold 33px sans-serif';pen.fillStyle=s.emergency?'#ff8955':'#fff';
   pen.fillText(s.emergency?'RECOVERY':s.mode.toUpperCase(),331,74);
   pen.font='27px monospace';
   for(const [i,label] of ['BATT','O₂','HULL'].entries()){
    const v=[s.battery,s.oxygen,s.hullIntegrity][i];pen.fillStyle='#daf8ff';pen.fillText(label+'   '+Math.round(v*100)+'%',330,134+i*64);
    pen.fillStyle='#55eee3';pen.fillRect(330,145+i*64,v*244,6);
   }
   lcd.needsUpdate=true;
  }
  return {open,rotor:spin,foil:parts[0].rotation.x,throttleStick:parts[4].rotation.x,turnStick:parts[5].rotation.z,depthDial:parts[6].rotation.z,speedDial:parts[7].rotation.z,lcd:lcd.version};
 }
 return {root,apply,get open(){return open},dispose(){
  root.removeFromParent();lcd.dispose();haze.dispose();lamps.forEach(l=>l.glint.material.dispose());materials.forEach(m=>m.dispose());
 }};
}
