import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {berthPlan,mooring} from './zBerth.mjs';
import {createSeabreacherZVisual} from './seabreacherZVisual.mjs';
import {liveZ} from './zLive.mjs';
import {waterRenderer} from './zWater.mjs';
import {detailCraft} from './zDetail.mjs';
import {createZCockpit} from './seabreacherZInteriors.mjs';
import {BOAT_CLUB,CLUB_PIERS,CLUB_BERTHS,clubLocal} from './boatClubPlan.ts';
import {addBoatClub} from './boatClubScene.ts';
export function boatLayout(){
 return {center:[BOAT_CLUB.x,BOAT_CLUB.z],angle:Math.PI-BOAT_CLUB.heading,deck:.87,
  piers:CLUB_PIERS.map(p=>({u:-p.u,start:-p.v+p.length/2,end:-p.v-p.length/2,width:p.width})),
  boats:Object.values(CLUB_BERTHS).map(p=>{const {u,v}=clubLocal(p.x,p.z);return {u:-u,v:-v,yaw:0,length:14,width:4.6}})};
}
const vec=()=>new T.Vector3();
function clear(root){
 const all=new Set();
 root.traverse(o=>{if(o.isInstancedMesh)all.add(o);if(o.geometry)all.add(o.geometry);for(const m of [].concat(o.material||[])){
  all.add(m);for(const v of Object.values(m))if(v?.isTexture)all.add(v)
 }});
 for(const o of all)o.dispose();root.removeFromParent();
}
import {SurfaceFloat} from './zFloat.mjs';
export function installBerths(scene,layout,map,waterHeight){
 const floats=[new SurfaceFloat(),new SurfaceFloat()];
 const plan=berthPlan(layout,map),dock=new T.Group(),red=liveZ(),silver=createSeabreacherZVisual();
 if(!red)throw Error('Load the red Seabreacher model first');
 const trim=detailCraft(silver.root);
 silver.root.userData.raceZ=true;
 const crafts=[red,silver],where=(u,y,v,target=vec())=>{
  const [x,z]=plan.world(u+plan.u,v+plan.v);return target.set(x,y,z);
 };
 where(0,0,0,dock.position);dock.rotation.y=-plan.angle;
 scene.add(red.root,silver.root,dock);
 const unit=new T.BoxGeometry(),cyl=new T.CylinderGeometry(.5,.5,1,12);
 const m=(color,metalness=.05)=>new T.MeshStandardMaterial({color,metalness,roughness:.41});
 const steel=m(0xa6bbc4,.7),slate=m(0x11273a),rope=m(0xffb94b),wood=[m(0xb6855a),m(0xc09161),m(0xc49568)];
 function box(x,y,z,w,h,d,mat,g=unit){
  const o=new T.Mesh(g,mat);dock.add(o);o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=o.receiveShadow=true;return o
 }
 box(0,.19,.76,1.72,.37,8.06,slate);
 for(let i=0;i<47;i++)box(0,.407,-3.18+i*.17,1.77,.09,.161,wood[i%3]);
 const rise=(layout.deck??2)-.45;
 for(let i=0;i<8;i++)box(0,.366+(i+1)*rise/8,2.66+i*.284,1.58,.172,.29,wood[0]);
 for(const side of [-1,1]){
  for(const z of [2.65,4.63])box(side*.71,z===2.65?.94+rise*.125:.94+rise,z,.046,1,.046,steel,cyl);
  const rail=box(side*.71,1.44+rise*.5625,3.64,.054,Math.hypot(rise*.875,1.98),.054,steel,cyl);rail.rotation.x=Math.atan2(1.98,rise*.875);
  box(side*.891,.295,0,.048,.087,6.4,steel);
 }
 const lines=[[],[]],positions=[0,0],goals=[0,0],state=[],up=vec().set(0,1,0),dir=vec();
 for(const [i,s] of [[0,-1],[1,1]]){
  for(const end of [-1,1]){
   const anchor=vec().set(s*.73,.54,end*2.12);
   box(anchor.x,.491,anchor.z,.046,.11,.047,steel,cyl);
   box(anchor.x,.536,anchor.z,.052,.047,.24,steel);
   lines[i].push({anchor,end,line:box(0,0,0,.018,1,.018,rope,cyl)});
   box(s*.924,.265,end*1.54,.148,.37,.148,slate,cyl);
  }
 }
 // Instance the stationary deck parts by finish. Keep the four live cables separate.
 const fixed=new Map();
 for(const part of [...dock.children]){
  if(part.material===rope)continue;
  const key=part.geometry.uuid+part.material.uuid;
  if(!fixed.has(key))fixed.set(key,[]);
  part.updateMatrix();fixed.get(key).push(part);part.removeFromParent();
 }
 for(const parts of fixed.values()){
  const mesh=new T.InstancedMesh(parts[0].geometry,parts[0].material,parts.length);
  parts.forEach((p,i)=>mesh.setMatrixAt(i,p.matrix));
  mesh.castShadow=mesh.receiveShadow=true;dock.add(mesh);
 }
 let opening=false;
 function update(dt,t,first=-1){
  for(const [i,s] of [[0,-1],[1,1]]){
   const old=positions[i];
   const advance=(i===0&&red.open>0)?0:dt/7;
   const a=positions[i]=old+T.MathUtils.clamp(goals[i]-old,-advance,advance);
   const pose=mooring(plan,s,a,t),speed=Math.sign(a-old)*9*6*a*(1-a)/7;
   const f=floats[i].step(pose,speed,dt,t,waterHeight);
   pose.heave=f.heave;pose.pitch=f.pitch;
   const mode=a===0?'moored':a===1?'holding':speed>=0?'departing':'berthing';
   const q=state[i]={mode,pose,depthLimit:0,pitch:pose.pitch,roll:f.roll,speed,verticalSpeed:-f.velocity,battery:1,oxygen:1,hullIntegrity:1,co2:0,foreBallast:0,aftBallast:0,light:'dim'};
   const craft=crafts[i];
   craft.apply(q,pose.heave,dt,t,first===i,opening&&i===0,{throttle:speed/2});
   if(i===1){trim.update();silver.root.visible=first!==1}
   for(const {anchor,line,end} of lines[i]){
    line.visible=a===0;
    dir.set(s*(2.49-(i===0?.39:.50)),pose.heave+.075-end*1.3*f.pitch,end*1.3).sub(anchor);
    line.position.copy(anchor).addScaledVector(dir,.5);line.scale.y=dir.length();line.quaternion.setFromUnitVectors(up,dir.normalize());
   }
  }
 }
 update(0,0);
 return {plan,crafts,state,goals,positions,where,update,
  move(i){if(i===0)opening=false;goals[i]=1-goals[i]},
  hatch(){if(!positions[0]&&!goals[0])opening=!opening;return opening},
  dispose(){trim.dispose();silver.dispose();red.dispose();clear(dock)}};
}
export function openMarina(hooks){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,16/9,.055,1900);
 const sun=new T.DirectionalLight(0xffedca,2.48);sun.position.set(-24,35,-22);
 scene.add(camera,sun,new T.HemisphereLight(0xc7e4ff,0x657896,1.1));
 const berth=installBerths(scene,hooks.boat?boatLayout():hooks.layout,hooks.map),oldCockpit=createZCockpit(camera);
 const d=document.createElement('dialog');d.id='z-marina';
 d.style.cssText='position:fixed;inset:auto 0 2vh;background:#061c2eef;color:white;border:1px solid #718e9e;border-radius:14px;font:14px system-ui';
 d.innerHTML='<nav><b>DETROIT YACHT CLUB</b><small>PIER 2 · SURFACE ONLY</small><select aria-label="Boat"><option>Red No. 21</option><option>Silver explorer</option></select><output>Moored</output></nav>';
 if(hooks.boat)d.querySelector('b').textContent='DETROIT BOAT CLUB';
 document.body.append(d);d.showModal();
 let focus=0,camMode=0,t=0,water,closed=false,inputSuspended=false;
 const bar=d.querySelector('nav'),msg=d.querySelector('output');
 function button(text,fn){const b=document.createElement('button');bar.append(b);b.textContent=text;b.onclick=e=>{if(!inputSuspended)fn(e)};return b}
 d.querySelector('select').onchange=e=>{if(inputSuspended)return;focus=e.target.selectedIndex;camMode=1};
 const view=button('Board',()=>camMode=camMode===2?1:2);
 const motion=button('Cast off',()=>{berth.move(focus);hatch.textContent='Open hatch';if(camMode===0)camMode=1});
 const hatch=button('Open hatch',()=>{hatch.textContent=berth.hatch()?'Close hatch':'Open hatch'});
 if(hooks.pilot)button('Pilot on river',()=>{if(!hooks.pilot(focus,berth.state[focus].pose))msg.textContent='Pier exit blocked'});
 button('Berths',()=>camMode=0);button(hooks.boat?'Yacht Club':'Boat Club',hooks.switch);button(hooks.exitName||'Dive lab',hooks.back);
 const bytes=hooks.club;
 if(hooks.boat){addBoatClub(scene,{boxes:[]},{value:0});d.dataset.club='ready'}
 else new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'').then(({scene:club})=>{
  if(closed)return clear(club);
  club.traverse(o=>{if(o.isMesh){o.material.side=T.DoubleSide;o.receiveShadow=true}});
  scene.add(club);d.dataset.club='ready';
 }).catch(e=>{d.dataset.club='error';msg.textContent=String(e)});
 function dispose(){
  if(closed)return;closed=true;if(d.open)d.close();d.remove();water?.dispose();berth.dispose();clear(scene);hooks.closed();
 }
 d.addEventListener('close',dispose);
 return {get active(){return !closed&&d.open},dispose,setInputSuspended(suspended){inputSuspended=Boolean(suspended)},frame(renderer,dt){
  if(inputSuspended)return;
  dt=Math.min(.05,dt);t+=dt;const first=camMode===2;
  berth.update(dt,t,first?focus:-1);
  const s=berth.state[focus],craft=berth.crafts[focus],side=focus?1:-1;
  const k=berth.positions[focus],v=-9*k*k*(3-2*k);
  oldCockpit.update(s,first&&focus===1);
  let aim;
  if(first){
   const body=craft.root.children[0];craft.root.updateMatrixWorld(true);
   camera.position.copy(body.localToWorld(vec().set(0,.30,focus?.6:.03)));
   aim=body.localToWorld(vec().set(0,focus?.25:.18,focus?4:1.04));camera.fov=62;
  }else if(camMode===1){
   berth.where(side*7.72,1.64,v-3.53,camera.position);aim=berth.where(side*2.49,0,v);camera.fov=35;
  }else{
   berth.where(-4.4,2.87,-8.78,camera.position);aim=berth.where(0,.99,.33);camera.fov=45;
  }
  camera.up.set(0,1,0);if(first&&!matchMedia('(prefers-reduced-motion:reduce)').matches)camera.up.transformDirection(craft.root.children[0].matrixWorld);
  camera.lookAt(aim);
  water??=waterRenderer(renderer,scene,sun,d);water.frame(camera,t,craft.root,s,first&&!craft.open);
  d.berths=berth.state;d.dataset.depth='0';d.dataset.mode=s.mode;
  if(d.dataset.club!=='error')msg.textContent=s.mode.toUpperCase();
  motion.textContent=berth.goals[focus]?'Re-dock':'Cast off';hatch.hidden=focus!==0;hatch.disabled=k>0||berth.goals[0]>0;
  view.textContent=first?'Outside':'Board';
 }};
}
