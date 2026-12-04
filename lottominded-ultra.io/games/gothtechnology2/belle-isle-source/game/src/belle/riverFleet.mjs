import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export function lodIndex(distance,previous,mobile=false){
 const limits=[16,53,146];let l=previous;
 while(l<3&&distance>limits[l]*1.08)l++;
 while(l>0&&distance<limits[l-1]*.92)l--;
 return mobile&&distance>4?Math.max(2,l):l;
}

const teams=[["01", "Digital Static Racing", "Kai Ellis", "Phaseworks", "171d25", "ffbd43", "ece6cd"], ["07", "Motor City Thunder", "Rae Brooks", "Volt Foundry", "ffd20a", "131820", "ff6424"], ["12", "Detroit River Titans", "Luis Cole", "Forge Union", "e31931", "fafcff", "abb6c4"], ["24", "Belle Isle Velocity", "Nia Hayes", "Isle Electric", "00875d", "dce9ee", "c8ff48"], ["55", "Great Lakes Storm", "Alex Bell", "Polar Circuit", "0069ff", "f9ffff", "55edff"], ["84", "GothTechnology Racing", "Jade Cross", "Night Signal", "171622", "a346ff", "fa1839"]];
export const roster=teams.map(([number,name,driver,sponsor,base,accent,stripe])=>({id:number,number,name,driver,sponsor,base,accent,stripe,color:parseInt(number==='01'||number==='84'?accent:base,16)}));
export function teamFor(id,p){
 return id==='player'?roster.find(t=>t.id===p):roster.filter(t=>t.id!==p)[Number(id.slice(-1))-1];
}
export function dispose(root){
 const resources=new Set();
 root.traverse(o=>{
  if(o.geometry)resources.add(o.geometry);
  if(o.isInstancedMesh)resources.add(o);
  for(const m of [].concat(o.material??[])){
   resources.add(m);for(const t of Object.values(m))if(t?.isTexture)resources.add(t);
  }
 });
 for(const r of resources)r.dispose();
}
function driverPose(get){
 const head=get('PilotHelmet'),wheel=get('Helm_Wheel');
 if(!head)return;
 const limbs=['L','R'].map((key,i)=>[i?-1:1,...['Leg','Boot','Upper','Fore'].map(n=>get('Pilot'+n+key))]);
 const V=()=>new T.Vector3(),axis=V(),wrist=V(),pole=V(),dir=V(),Y=V().set(0,1,0);
 return (turn,trim,power,inside,inspect)=>{
  head.visible=!inside;head.rotation.set(.035*power,.36*turn,0,'YXZ');
  for(const [s,leg,boot,upper,fore] of limbs){
   leg.visible=boot.visible=!inspect;
   boot.rotation.set(.16*(s>0?Math.abs(trim):power),s>0?-.32*trim:0,0,'YXZ');
   wrist.set(s*.222,-.008,-.058).applyQuaternion(wheel.quaternion).add(wheel.position);
   axis.subVectors(wrist,upper.position);
   const d=axis.length(),h=(d*d+.39**2-.36**2)/(2*d);
   axis.normalize();pole.set(s*.65,-1,0);pole.addScaledVector(axis,-axis.dot(pole)).normalize();
   fore.position.copy(upper.position).addScaledVector(axis,h).addScaledVector(pole,Math.sqrt(Math.max(0,.39**2-h*h)));
   upper.quaternion.setFromUnitVectors(Y,dir.subVectors(fore.position,upper.position).normalize());
   fore.quaternion.setFromUnitVectors(Y,dir.subVectors(wrist,fore.position).normalize());
  }
 };
}
function batch(root){
 root.updateMatrixWorld(true);
 const sets=new Map();
 root.traverse(o=>{
  if(!o.isMesh)return;
  for(let p=o;p;p=p.parent)if(/^(Pilot|Glove|Hardware|SpeedRibbon|TurbineRibbon|TrimRibbon|Warning|Canard|ThrottlePedal|Propeller|Rudder|Helm_Wheel|Rear_Wing|Wing_Decal|Cockpit_Display)/.test(p.name))return;
  if(!sets.has(o.material))sets.set(o.material,[]);sets.get(o.material).push(o);
 });
 for(const [m,items] of sets){
  if(items.length<2)continue;
  const copies=items.map(o=>o.geometry.clone().applyMatrix4(o.matrixWorld));
  const merged=mergeGeometries(copies);copies.forEach(g=>g.dispose());
  if(!merged)throw Error('Incompatible hull geometry');
  items.forEach(o=>{o.removeFromParent();o.geometry.dispose()});
  root.add(new T.Mesh(merged,m));
 }
}
export async function fleetAssets(){
 const loader=new GLTFLoader(),url=import.meta.env.VITE_REEL_BASE;
 const tiers=await Promise.all([0,1,2,3].map(async i=>{
  const {scene}=await loader.loadAsync(url+'hydroplane-lod'+i+'.glb');batch(scene);return scene;
 }));
 const skins=new Map();
 await Promise.all(roster.map(async t=>{
  const map=await new T.TextureLoader().loadAsync(url+'U-'+t.number+'.png');
  map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;skins.set(t.id,map);
 }));
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;
 const c=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.flipY=false;
 const screen=new T.MeshBasicMaterial({map,toneMapped:false,side:T.DoubleSide});
 const mini=document.createElement('canvas');mini.width=384;mini.height=144;
 const ctx=mini.getContext('2d'),timerMap=new T.CanvasTexture(mini);timerMap.colorSpace=T.SRGBColorSpace;
 const timer=new T.MeshBasicMaterial({map:timerMap,toneMapped:false}),face=new T.PlaneGeometry(.143,.055);
 const opponents=new Map();const cache=new Map(),rig=new WeakMap();
 function style(child,t,player){
  const paints=[];
  child.traverse(o=>{
   if(!o.isMesh)return;
   if(o.name==='Cockpit_Display'){
    if(player)o.material=screen;
    else{
     if(!opponents.has(t.id)){
      const display=document.createElement('canvas');display.width=512;display.height=128;
      const tex=new T.CanvasTexture(display);tex.colorSpace=T.SRGBColorSpace;tex.flipY=false;
      opponents.set(t.id,{time:-1,ctx:display.getContext('2d'),mat:new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,toneMapped:false})});
     }
     o.material=opponents.get(t.id).mat;
    }return;
   }
   if(/Ribbon$/.test(o.name)){o.visible=false;return}
   const src=o.material,key=src.uuid+t.id+(o.parent.name.startsWith('Warning')?o.parent.name:'');
   if(!cache.has(key)){
    const m=src.clone(),slot={'Team pinstripe':'accent','Hydro graphite composite':'base','2084 red accent paint':'accent','2084 crimson marine paint':'stripe'}[src.name];
    if(slot){m.color.set('#'+t[slot]);m.roughness=slot==='base'&&t.number==='84'?.58:.28;m.userData.dry=m.roughness;}
    if(src.name==='2084 metallic decal')m.map=skins.get(t.id);
    if(src.name==='Hydro canopy glazing'){m.alphaTest=.1;m.depthWrite=false;m.forceSinglePass=true;}
    cache.set(key,m);
   }
   o.material=cache.get(key);if(o.material.userData.dry)paints.push(o.material);
  });
  const get=n=>child.getObjectByName(n);
  if(player&&get('Helm_Wheel')){
   const clock=new T.Mesh(face,timer);clock.position.z=-.058;clock.rotation.y=Math.PI;get('Helm_Wheel').add(clock);
  }
  rig.set(child,{driver:driverPose(get),paints,isPlayer:player,front:get('Canard'),pedals:['CanardUp','CanardDown','ThrottlePedal'].map(get),
   lamps:['WarningN2','WarningEGT'].map(get),wing:get('Rear_Wing'),mark:get('Wing_Decal'),rival:player?null:opponents.get(t.id),prop:get('Propeller'),rudder:get('Rudder'),wheel:get('Helm_Wheel'),glass:get('Canopy_Glass')});
  return 3;
 }
 let last=-1;
 function dash(s,course,now){
  if(now-last<100)return;last=now;
  const b=s.player,p=b.telemetry;
  const time=s.session.countdownMs>0?s.session.countdownMs:Math.max(0,s.session.clockMs-10000);
  const digits=Math.floor(time/60000)+':'+String(Math.floor(time/1000)%60).padStart(2,'0')+'.'+Math.floor(time/100)%10;
  ctx.fillStyle='#08141c';ctx.fillRect(0,0,384,144);ctx.textAlign='center';
  ctx.fillStyle=s.session.countdownMs>0?'#ffaa42':'#78ffe3';ctx.font='bold 28px sans-serif';
  ctx.fillText(s.session.countdownMs>0?'START  /  T−':'HEAT TIME',192,39);
  ctx.font='bold 78px monospace';ctx.fillText(digits,192,119);timerMap.needsUpdate=true;
  const mint='#5bf4d7',amber='#ffae45',txt=(t,x,y,h,color='#edf9ff')=>{
   c.fillStyle=color;c.font='bold '+h+'px sans-serif';c.fillText(t,x,y)};
  c.fillStyle='#050e17';c.fillRect(0,0,1024,256);
  function gauge(x,v,number,label,unit,alert){
   const color=alert?'#ff663e':mint;
   for(let i=0;i<36;i++){
    const a=Math.PI*(.79+1.42*i/36);
    c.lineWidth=10;c.strokeStyle=i>=v*36?'#263647':i>31?amber:color;c.beginPath();c.arc(x,133,110,a,a+.096);c.stroke();
   }
   c.textAlign='center';txt(label,x,91,27,color);txt(number,x,150,51);txt(unit,x,193,24,'#aac5d7');
  }
  gauge(135,p.spool,Math.round(16000*p.spool),'N2','RPM',p.spool>.92);
  gauge(889,p.temperatureLoad,Math.round(30+675*p.temperatureLoad),'EGT','°C',p.temperatureLoad>.88);
  txt('P'+b.position+'     •     LAP '+Math.min(b.laps+1,s.session.targetLaps)+' / '+s.session.targetLaps+'     •     GATE '+(b.nextGate+1),512,39,28,mint);
  txt(Math.round(2.23694*p.speedMps),490,151,115);txt('MPH',652,136,34);
  txt('FUEL '+Math.round(100*p.fuel)+'%       TRIM '+Math.round((p.wing||0)*11)+'°',512,193,28,amber);
  txt(p.service?'PIT SERVICE':p.damage>.15?'HULL DAMAGE':p.wash>.06?'WAKE':'BELLE ISLE    /    GOLD CUP',512,229,23,'#a6c6db');
  map.needsUpdate=true;
 }
 function animate(model,p,lod,distance,mode,wet,player,pedalView=false){
  const tier=lodIndex(distance,lod,mode==='mobile');
  model.children[lod].visible=false;model.children[tier].visible=true;
  const r=rig.get(model.children[tier]);
  if(r.prop)r.prop.rotation.z=(p.shaft||0)%(Math.PI*2);
  const trim=p.wing||0,pitch=trim*.19;
  r.front.rotation.x=pitch;
  r.wing.rotation.x=r.mark.rotation.x=r.isPlayer?rearSet:0;
  if(tier<3){
   r.pedals[0].rotation.x=-trim*.30;r.pedals[1].rotation.x=trim*.30;
   r.pedals[2].rotation.x=(p.throttle||0)*.30;
   for(const ped of r.pedals)ped.visible=r.isPlayer&&player;
   r.lamps.forEach((o,i)=>{
    o.visible=tier===0;
    o.children[0].material.color.setHex(i?0x71191b:0x855310);
    o.children[0].material.emissive.setHex((i?p.temperatureLoad>.88:p.spool>.92)?i?0xff2411:0xffa011:0x000000);
   });
  }
  const d=r.rival;
  if(d&&tier<3&&Math.abs(d.time-p.timeSeconds)>.125){
   d.time=p.timeSeconds;
   d.ctx.fillStyle='#071721';d.ctx.fillRect(0,0,512,128);d.ctx.fillStyle='#66efd2';
   d.ctx.fillRect(9,8,490*p.spool,12);d.ctx.font='bold 22px sans-serif';
   d.ctx.fillText('MPH                 RPM                 FUEL',14,52);
   d.ctx.fillStyle='white';d.ctx.font='bold 44px monospace';
   [Math.round(2.23694*p.speedMps),Math.round(16000*p.spool),Math.round(100*p.fuel)+'%'].forEach((v,i)=>d.ctx.fillText(v,14+i*170,102));d.mat.map.needsUpdate=true;
  }
  if(r.rudder)r.rudder.rotation.y=-(p.helm??0)*.27;
  if(r.wheel)r.wheel.rotation.z=-(p.helm??0)*.64;
  r.driver?.(p.helm||0,trim,p.throttle||0,player,pedalView);
  for(const m of r.paints)m.roughness=m.userData.dry*(1-.24*wet-.09*p.planing);
  if(r.glass?.material)r.glass.material.opacity=player?.5:1;
  if(window.__hydrofestPreviewDiagnostics)model.userData.pose={tier,shaft:r.prop?.rotation.z,wheel:r.wheel?.rotation.z,rudder:r.rudder?.rotation.y,wing:r.wing.rotation.x,front:pitch,pedals:r.pedals.map(p=>p?.rotation.x),mark:r.mark.rotation.x,lcd:d?.mat.map.version??map.version};
  return tier;
 }
 let rearSet=0;
 return {tiers,style,animate,dash,skins,rear(degrees){rearSet=degrees*Math.PI/180},dispose(){
  face.dispose();timerMap.dispose();timer.dispose();
  opponents.forEach(d=>{d.mat.map.dispose();d.mat.dispose()});tiers.forEach(dispose);cache.forEach(m=>m.dispose());skins.forEach(t=>t.dispose());map.dispose();screen.dispose();
 }};
}
