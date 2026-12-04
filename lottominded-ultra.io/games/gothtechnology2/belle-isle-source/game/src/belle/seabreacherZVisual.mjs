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
export function createSeabreacherZVisual(){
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
 const sheet=waterSheet([hullMat]);
 return {root,apply(snapshot,waterHeight,dt=0,t=0){
  if(snapshot)sheet(snapshot,t);
  const p=snapshot?.pose;
  if(!p||![p.x,p.z,p.depth,p.heading,waterHeight].every(Number.isFinite)||p.depth<0){root.visible=false;return false;}
  root.visible=true;root.position.set(p.x,waterHeight-p.depth,p.z);root.rotation.y=p.heading;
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
