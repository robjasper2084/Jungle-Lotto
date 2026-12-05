import {waterSheet} from './zSheet.mjs';
// Original procedural review geometry for a fictional game vehicle, not an engineered pressure vessel.
import * as T from 'three';
const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.55,metalness:.35,...extra});
function add(parent,name,geometry,material,position=[0,0,0],scale=[1,1,1]){
 const m=new T.Mesh(geometry,material);m.name=name;m.position.set(...position);m.scale.set(...scale);parent.add(m);return m;
}
function foil(points,thickness,vertical){
 const shape=new T.Shape();shape.moveTo(...points[0]);for(const p of points.slice(1))shape.lineTo(...p);shape.closePath();
 const g=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,steps:1});
 g.translate(0,0,-thickness/2);if(vertical)g.rotateY(-Math.PI/2);else g.rotateX(Math.PI/2);
 g.computeVertexNormals();return g;
}
function dispose(root){
 const geometries=new Set(),materials=new Set();
 root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
 for(const g of geometries)g.dispose();for(const m of materials)m.dispose();root.removeFromParent();
}
export function createSeabreacherZVisual(options={}){
 const root=new T.Group();root.name='Seabreacher Z Deep Explorer';root.visible=false;
 const body=new T.Group();body.name='Dolphin chassis';root.add(body);
 const hullMat=mat(0x738c9b,{roughness:.27,metalness:.65}),lower=mat(0x243c48),metal=mat(0x9baab0),rubber=mat(0x162029,{roughness:.9});
 const glass=mat(0x376a7d,{transparent:true,opacity:.53,depthWrite:false,roughness:.12,metalness:.1});
 const lamp=mat(0x9fe2ec,{emissive:0x73bed2,emissiveIntensity:0,metalness:.1});
 const profile=[[-2.43,0],[-2.35,.17],[-2.08,.30],[-1.7,.48],[-1.25,.62],[-.6,.69],[.15,.71],[.8,.64],[1.45,.50],[1.9,.31],[2.25,.20],[2.42,.12],[2.51,0]];
 const g=new T.LatheGeometry(profile.map(([z,r])=>new T.Vector2(r,z)),36);g.rotateX(Math.PI/2);
 const hull=add(body,'Streamlined outer hull',g,hullMat,[0,0,0],[1,.80,1]);hull.castShadow=true;hull.receiveShadow=true;
 add(body,'Ventral fairing',new T.SphereGeometry(1,24,12),lower,[0,-.30,.05],[.53,.22,1.72]);
 add(body,'Panoramic cockpit canopy',new T.SphereGeometry(1,24,16),glass,[0,.40,.53],[.53,.36,1.02]);
 const seatGeo=new T.BoxGeometry(.35,.25,.40);
 add(body,'Pilot seat',seatGeo,rubber,[0,.42,.86]);add(body,'Passenger seat',seatGeo,rubber,[0,.42,.20]);
 add(body,'Cockpit display',new T.BoxGeometry(.30,.13,.05),lamp,[0,.52,1.21]);
 add(body,'Dorsal fin',foil([[-1.65,.3],[-1.40,.91],[-.75,.55],[-.48,.35]],.10,true),lower);
 for(const side of [-1,1]){
  add(body,'Pectoral hydrofoil '+side,foil([[side*.44,.75],[side*1.22,.08],[side*1.08,-.37],[side*.46,-.22]],.09,false),hullMat,[0,-.14,0]);
  add(body,'Tail elevator '+side,foil([[0,-1.97],[side*.95,-2.17],[side*.75,-2.50],[0,-2.40]],.10,false),lower);
  add(body,'Observation lamp '+side,new T.SphereGeometry(.085,12,8),lamp,[side*.31,.02,1.77],[1,.85,1]);
  add(body,'Electric thruster housing '+side,new T.CylinderGeometry(.16,.20,.58,16).rotateX(Math.PI/2),metal,[side*.43,-.12,-1.65]);
  add(body,'Thruster nozzle '+side,new T.TorusGeometry(.12,.035,8,16),rubber,[side*.43,-.12,-1.95]);
 }
 add(body,'Aft habitat docking collar',new T.TorusGeometry(.22,.055,10,24),metal,[0,.02,-2.33]);
 const struts=new T.Group();struts.name='Deployable habitat landing skids';struts.visible=false;body.add(struts);
 const legGeo=new T.BoxGeometry(.08,.42,.10),skidGeo=new T.BoxGeometry(.12,.07,1.55);
 for(const side of [-1,1]){
  for(const z of [-.65,.65])add(struts,'Landing support',legGeo,metal,[side*.45,-.52,z]);
  add(struts,'Landing skid',skidGeo,rubber,[side*.45,-.75,0]);
 }
 // Production uses its draining hull shader; experimental cinematic review
 // owns its material effects and opts out before any shader wrapping occurs.
 const sheet=options.hullSheet===false?null:waterSheet([hullMat]);
 return {root,apply(snapshot,waterHeight,dt=0,t=0){
  if(snapshot)sheet?.(snapshot,t);
  const p=snapshot?.pose;
  if(!p||![p.x,p.z,p.depth,p.heading,waterHeight].every(Number.isFinite)||p.depth<0){root.visible=false;return false;}
  const motion=snapshot.porpoising,worldY=motion?.state==='Airborne'&&Number.isFinite(motion.worldHeight)?motion.worldHeight:waterHeight-p.depth;
  root.visible=true;root.position.set(p.x,worldY,p.z);root.rotation.y=p.heading;
  body.rotation.x=Number.isFinite(snapshot.pitch)?-snapshot.pitch:0;
  body.rotation.z=snapshot.roll||0;
  for(const side of [-1,1]){
   body.getObjectByName('Pectoral hydrofoil '+side).rotation.x=.21*(snapshot.plane||0)+side*.13*(snapshot.helm||0);
   body.getObjectByName('Tail elevator '+side).rotation.x=-.16*(snapshot.plane||0);
  }
  lamp.emissiveIntensity=snapshot.light==='dim'?.12:snapshot.light==='survey'?.55:0;
  struts.visible=typeof snapshot.docked==='string'&&snapshot.docked.length>0;return true;
 },dispose:()=>dispose(root)};
}
export function createSeabreacherZHabitatVisual(){
 const root=new T.Group();root.name='Underwater observation habitat — review module';
 const metal=mat(0x58747d),glass=mat(0x6ba9bc,{transparent:true,opacity:.28,depthWrite:false,roughness:.13,metalness:.05});
 const base=add(root,'Habitat base',new T.CylinderGeometry(2.2,2.35,.28,32),metal,[0,.15,0]);base.receiveShadow=true;
 add(root,'Transparent observation dome',new T.SphereGeometry(2.08,32,16,0,Math.PI*2,0,Math.PI/2),glass,[0,.30,0],[1,.83,1]);
 add(root,'Habitat rim',new T.TorusGeometry(2.08,.08,10,40).rotateX(Math.PI/2),metal,[0,.30,0]);
 add(root,'Dock tunnel',new T.CylinderGeometry(.42,.42,.65,24).rotateX(Math.PI/2),metal,[0,.72,2.08]);
 add(root,'Dock alignment collar',new T.TorusGeometry(.28,.06,10,24),metal,[0,.72,2.42]);
 return {root,dispose:()=>dispose(root)};
}

/** Two fixed instance pools; all splash/sheet motion comes from real controller
 * event receipts. No per-frame geometry, timers, network assets or new lights. */
export function createSeabreacherBreachEffects(scene){
 const root=new T.Group();root.name='Seabreacher pooled breach water';scene.add(root);
 const dropMaterial=new T.MeshBasicMaterial({color:0xc1e9ed,transparent:true,opacity:.6,depthWrite:false});
 const sheetMaterial=new T.MeshBasicMaterial({color:0xa9d6e0,transparent:true,opacity:.3,depthWrite:false,side:T.DoubleSide});
 const drops=new T.InstancedMesh(new T.SphereGeometry(1,7,4),dropMaterial,96),sheets=new T.InstancedMesh(new T.PlaneGeometry(1,1),sheetMaterial,12);
 drops.name='Pooled breach splash droplets';sheets.name='Pooled hull water sheeting';drops.instanceMatrix.setUsage(T.DynamicDrawUsage);sheets.instanceMatrix.setUsage(T.DynamicDrawUsage);drops.count=sheets.count=0;root.add(drops,sheets);
 const dummy=new T.Object3D();let event=null,lastSequence=0,lastClock=0,eventsSeen=0,disposed=false;
 const stats={visibleDroplets:0,visibleSheets:0,poolCapacity:108,drawCalls:0,lastEvent:null,eventsSeen:0};
 return {root,update(snapshot,reduced=false){
  if(disposed)return;const motion=snapshot?.porpoising,clock=motion?.clock??0;
  if(clock<lastClock){event=null;lastSequence=0;eventsSeen=0;}lastClock=clock;
  if(motion?.event&&motion.event.sequence!==lastSequence){event={...motion.event};lastSequence=event.sequence;eventsSeen++;}
  const age=event?clock-event.time:Infinity,lifetime=event?.kind==='impact'?1.35:1.1,live=age>=0&&age<lifetime;
  drops.count=live?(reduced?12:event.kind==='impact'?88:64):0;sheets.count=live&&event.kind==='exit'&&age<.9?(reduced?2:10):0;
  const t=reduced?.08:Math.max(0,age),heading=event?.heading??0,forwardX=Math.sin(heading),forwardZ=Math.cos(heading);
  for(let i=0;i<drops.count;i++){
   const a=i*2.39996323,r=.22+(i%7)*.11,spread=event.kind==='impact'?2.8:1.8,up=2.1+(i%5)*.23+event.speed*.065;
   const x=event.x+Math.cos(a)*(r+spread*t)+forwardX*t*.7,z=event.z+Math.sin(a)*(r+spread*t)+forwardZ*t*.7,y=event.y+.06+up*t-4.905*t*t;
   dummy.position.set(x,y,z);dummy.rotation.set(a*.13,a,0);const size=.025+(i%4)*.013;dummy.scale.set(size,size*(1.8+Math.max(0,up-9.81*t)*.1),size);dummy.updateMatrix();drops.setMatrixAt(i,dummy.matrix);
  }
  for(let i=0;i<sheets.count;i++){
   const side=i%2?1:-1,along=-1.5+Math.floor(i/2)*.65,p=snapshot.pose,y=Number.isFinite(motion.worldHeight)?motion.worldHeight:0;
   dummy.position.set(p.x+Math.cos(heading)*side*.5+forwardX*along,y+.27-t*.5,p.z-Math.sin(heading)*side*.5+forwardZ*along);
   dummy.rotation.set(0,heading+side*.18,side*.16);dummy.scale.set(.14,.22+t*.7,1);dummy.updateMatrix();sheets.setMatrixAt(i,dummy.matrix);
  }
  dropMaterial.opacity=live?.64*(1-age/lifetime):0;sheetMaterial.opacity=sheets.count?.34*(1-age/.9):0;
  for(const mesh of [drops,sheets]){mesh.visible=mesh.count>0;if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}}
  Object.assign(stats,{visibleDroplets:drops.count,visibleSheets:sheets.count,drawCalls:Number(drops.visible)+Number(sheets.visible),lastEvent:event?.kind??null,eventsSeen});
 },snapshot(){return {...stats};},dispose(){if(disposed)return;disposed=true;drops.dispose();sheets.dispose();dispose(root);}};
}
