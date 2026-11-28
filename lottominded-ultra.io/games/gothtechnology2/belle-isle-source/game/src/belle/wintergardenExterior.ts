import * as T from 'three';
import {ATRIUM,TOWERS,WINTERGARDEN_DOOR} from './wintergardenLayout.ts';

/** The riverfront facade is separate from the on-demand atrium scene. */
export function createWintergardenExterior(baseY:number){
 const group=new T.Group();
 group.name='RenCen Wintergarden · Atwater Street frontage';
 group.position.set(WINTERGARDEN_DOOR.x,baseY,WINTERGARDEN_DOOR.z);
 group.rotation.y=WINTERGARDEN_DOOR.yaw;
 const glazing=new T.MeshStandardMaterial({color:0x38525f,metalness:.42,roughness:.26});
 const steel=new T.MeshStandardMaterial({color:0x8c9698,metalness:.35,roughness:.48});
 const stone=new T.MeshStandardMaterial({color:0x605c59,roughness:.85});
 const lights=new T.MeshStandardMaterial({color:0xffd7a0,emissive:0xaf6836,emissiveIntensity:.8});
 const cube=new T.BoxGeometry(1,1,1);
 const parts=new Map<T.Material,T.Matrix4[]>();
 function box(material:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const list=parts.get(material)??[];
  list.push(new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
  parts.set(material,list);
 }
 const {w,d,wallHeight,vaultRise}=ATRIUM;
 box(stone,0,.015,4,w,.028,8);
 box(stone,0,wallHeight/2,-d/2,w,wallHeight,d);
 box(glazing,0,wallHeight/2,-.04,w-.1,wallHeight-.06,.14);
 for(let x=-w/2;x<=w/2;x+=3)box(steel,x,wallHeight/2,.1,.12,wallHeight,.16);
 for(let y=3;y<=wallHeight;y+=3)box(steel,0,y,.12,w,.11,.18);
 box(steel,0,3.65,1.15,9,.24,2.6);
 box(lights,0,3.48,.63,5.4,.08,.09);
 box(steel,-3.2,1.7,.19,.16,3.4,.28);
 box(steel,3.2,1.7,.19,.16,3.4,.28);
 box(steel,0,1.7,.19,.11,3.4,.27);
 const roof=new T.Mesh(new T.CylinderGeometry(1,1,w,12,1,true,0,Math.PI),glazing);
 roof.rotation.z=Math.PI/2;
 // Upper half of an elliptical vault. A thin backing keeps it opaque outside.
 roof.scale.set(vaultRise,1,d/2);
 roof.position.set(0,wallHeight,-d/2);
 roof.material.side=T.DoubleSide;
 group.add(roof);
 for(const [material,matrices] of parts){
  const mesh=new T.InstancedMesh(cube,material,matrices.length);
  matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));
  mesh.computeBoundingSphere();
  group.add(mesh);
 }
 const towerGeometry=new T.CylinderGeometry(1,1,1,18);
 const towerGlass=new T.MeshStandardMaterial({color:0x283a4c,metalness:.3,roughness:.44});
 const crowns=new T.MeshStandardMaterial({color:0x4c5663,metalness:.28,roughness:.54});
 for(const {x,z,r,height} of TOWERS){
  const tower=new T.Mesh(towerGeometry,towerGlass);
  tower.scale.set(r,height,r);
  tower.position.set(x,height/2,z);
  group.add(tower);
  const cap=new T.Mesh(towerGeometry,crowns);
  cap.scale.set(r*1.02,3,r*1.02);
  cap.position.set(x,height-1.5,z);
  group.add(cap);
 }
 return group;
}
