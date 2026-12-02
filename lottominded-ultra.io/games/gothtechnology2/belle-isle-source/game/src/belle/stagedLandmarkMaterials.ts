import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {StudyDefinition} from './stagedLandmarkStudies.ts';

// The study GLBs contain positions and indices only. Give each masonry face
// independent UVs so a corner can turn without stretching the brick courses.
function mapMasonry(mesh:T.Mesh,tilesPerMetre:number){
 const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
 const positions=geometry.getAttribute('position'),uv=new Float32Array(positions.count*2);
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
 for(let i=0;i<positions.count;i+=3){
  a.fromBufferAttribute(positions,i);b.fromBufferAttribute(positions,i+1);c.fromBufferAttribute(positions,i+2);
  normal.crossVectors(b.sub(a),c.sub(a));
  const top=Math.abs(normal.y)>=Math.max(Math.abs(normal.x),Math.abs(normal.z));
  const side=Math.abs(normal.x)>Math.abs(normal.z);
  for(let j=i;j<i+3;j++){
   const x=positions.getX(j),y=positions.getY(j),z=positions.getZ(j);
   uv[2*j]=(top?x:side?-Math.sign(normal.x)*z:Math.sign(normal.z)*x)*tilesPerMetre;
   uv[2*j+1]=(top?z:-y)*tilesPerMetre;
  }
 }
 geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
 if(!geometry.hasAttribute('normal'))geometry.computeVertexNormals();
 mesh.geometry=geometry;
}

function fitCarvedPediment(root:T.Object3D,source:T.Mesh,worldToSite:T.Matrix4,plaque:T.Box3){
 const model=source.geometry.clone();
 source.updateMatrix();
 model.applyMatrix4(worldToSite.clone().multiply(source.matrix));
 const position=model.getAttribute('position'),index=model.index;
 if(!index)return;
 // The authored limestone mesh combines the entire building. These site-local
 // bounds enclose only the cornice, curved pediment, scrolls and central relief.
 const inside=new Uint8Array(position.count);
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  inside[i]=Number(Math.abs(x)<3.03 && y>=5.47 && y<7.64 && z>38.62 && z<39.40);
 }
 const selected:number[]=[];
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
  if(inside[a]&&inside[b]&&inside[c])selected.push(a,b,c);
 }
 if(!selected.length)return;
 model.setIndex(selected);
 const geometry=model.toNonIndexed();
 geometry.computeBoundingBox();
 const bounds=geometry.boundingBox!;
 geometry.translate(0,plaque.max.y-bounds.min.y,plaque.max.z-bounds.max.z+.08);
 const pediment=new T.Mesh(geometry,source.material);
 pediment.name='Aquarium carved entrance pediment';
 pediment.userData.aquariumFinish=true;
 root.getObjectByName('PortalAbstractNeptuneCartoucheUnverified__limestone')?.removeFromParent();
 root.add(pediment);
}

// Fit the original modeled letters to the sign block on the staged entrance.
// Both GLBs are loaded before the facade is detached. The original inscription
// is in landmark coordinates and the staged sign is in Aquarium coordinates.
function restorePortalDetail(root:T.Object3D,spec:StudyDefinition,originals:readonly T.Object3D[]){
 const sign=root.getObjectByName('PortalEngravedSignStone__limestone');
 const letters=originals.find(object=>object.name==='107227742_Aquarium_inscription_limestone');
 const recess=originals.find(object=>object.name==='107227742_Aquarium_carved_recess');
 if(!(sign instanceof T.Mesh)||!(letters instanceof T.Mesh)||!(recess instanceof T.Mesh))return;
 const frame=new T.Object3D();
 frame.position.set(spec.center[0],2,spec.center[1]);
 frame.rotation.y=spec.yaw;
 frame.updateMatrixWorld();
 // Use the mesh transform within the landmark model, independent of the scene root.
 letters.updateMatrix();
 const worldToSite=frame.matrixWorld.clone().invert();
 const geometry=letters.geometry.clone();
 geometry.applyMatrix4(worldToSite.clone().multiply(letters.matrix));
 geometry.computeBoundingBox();
 const bounds=geometry.boundingBox!;
 const center=bounds.getCenter(new T.Vector3());
 const plaque=new T.Box3().setFromObject(sign);
 const stone=originals.find(object=>object.name==='107227742_Aquarium_aged_limestone');
 if(stone instanceof T.Mesh)fitCarvedPediment(root,stone,worldToSite,plaque);
 const target=plaque.getCenter(new T.Vector3());
 const inset=new T.Mesh(new T.BoxGeometry(4.6,.41,.018),recess.material);
 inset.name='Aquarium recessed inscription panel';
 inset.position.set(target.x,target.y,plaque.max.z+.006);
 root.add(inset);
 geometry.translate(target.x-center.x,target.y-center.y,plaque.max.z+.020-bounds.min.z);
 const inscription=new T.Mesh(geometry,letters.material);
 inscription.name='Aquarium entrance inscription';
 root.add(inscription);

 // The study's 22 touching voussoirs share a flat front face. Pick out their
 // radial joints in the original recessed stone finish at the near level only.
 const arch=root.getObjectByName('PortalStoneVoussoirs__limestone');
 if(!(arch instanceof T.Mesh))return;
 const face=new T.Box3().setFromObject(arch);
 const outer=(face.max.x-face.min.x)/2,inner=1.65;
 const spring=face.min.y,z=face.max.z+.004;
 const vertices:number[]=[];
 for(let i=1;i<22;i++){
  const angle=i*Math.PI/22,dx=Math.cos(angle),dy=Math.sin(angle);
  const edge=(radius:number,offset:number)=>[radius*dx-offset*dy,spring+radius*dy+offset*dx,z];
  const a=edge(inner+.025,-.012),b=edge(outer-.025,-.012);
  const c=edge(outer-.025,.012),d=edge(inner+.025,.012);
  vertices.push(...a,...b,...c,...a,...c,...d);
 }
 const joints=new T.BufferGeometry();
 joints.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 joints.computeVertexNormals();
 const mesh=new T.Mesh(joints,recess.material);
 mesh.name='Aquarium radial stone joints';
 root.add(mesh);
}

function dressAquariumFront(root:T.Object3D,materials:Map<string,T.MeshStandardMaterial>){
 const limestone=materials.get('Aquarium aged limestone');
 const iron=materials.get('Aquarium aged window frames');
 if(!limestone||!iron)return;
 const stone:T.BufferGeometry[]=[],frames:T.BufferGeometry[]=[];
 function block(parts:T.BufferGeometry[],x:number,y:number,z:number,w:number,h:number,d:number){
  parts.push(new T.BoxGeometry(w,h,d).translate(x,y,z));
 }
 for(const side of [-1,1]){
  // The front window void is 2.30 m wide, centered on x=±4.70.
  const x=side*4.70;
  for(const dx of [-.575,0,.575])block(frames,x+dx,3.70,38.18,.044,2.35,.08);
  block(frames,x,3.70,38.18,2.30,.052,.08);
  block(frames,x,.55,38.345,.90,.37,.05);
  block(stone,x,2.48,38.20,2.58,.12,.30);
  for(const y of [.21,.60,.99])block(stone,side*4.77,y,38.20,4.04,.36,.26);
  for(const y of [1.02,1.57,2.12,2.67,3.22])block(stone,side*2.20,y,39.46,.86,.12,.14);
  for(const dx of [-.23,-.075,.075,.23])block(frames,side*2.20+dx,2.14,39.478,.024,2.52,.012);
  for(let i=0;i<10;i++)block(stone,side*6.55,.36+i*.73,38.20,i%2===0?.52:.74,.33,.22);
 }
 for(const [name,parts,material] of [
  ['Aquarium entrance stone courses',stone,limestone],
  ['Aquarium window bars and column fluting',frames,iron]
 ] as const){
  const mesh=new T.Mesh(mergeGeometries(parts),material);
  mesh.name=name;
  if(material===limestone){mapMasonry(mesh,.25);mesh.userData.aquariumFinish=true;}
  root.add(mesh);
 }
}

export function dressStudy(root:T.Object3D,spec:StudyDefinition,level:number,originals:readonly T.Object3D[]){
 const materials=new Map<string,T.MeshStandardMaterial>();
 for(const object of originals)if(object instanceof T.Mesh&&object.material instanceof T.MeshStandardMaterial){
  materials.set(object.material.name,object.material);
 }
 const redundantPanes:T.Mesh[]=[];
 root.traverse(object=>{
  if(!(object instanceof T.Mesh)||!(object.material instanceof T.MeshStandardMaterial))return;
  const finish=object.material.name;
  if(spec.id==='107227742'){
   if(finish==='copper'){
    const copper=materials.get('Aquarium exterior copper roof');
    if(copper){
     if(!object.geometry.hasAttribute('normal'))object.geometry.computeVertexNormals();
     object.material=copper;
    }
    return;
   }
   if(finish==='greenGlass'){
    const glass=materials.get('Aquarium facade dark glass');
    if(glass){object.material=glass;object.userData.aquariumFinish=true;}
    return;
   }
   const stone=['limestone','marble','marbleEdge'].includes(finish);
   if(finish!=='brick'&&!stone)return;
   const original=materials.get(stone?'Aquarium aged limestone':'Weathered red brick');
   if(!original?.map)return;
   mapMasonry(object,stone ? .25 : .5);
   object.material=original;
   if(stone)object.userData.aquariumFinish=true;
  }else{
   const glazing=materials.get('Conservatory clear panes');
   if(!glazing)return;
   // The study placed small sidelights over continuous, full-height steel
   // boxes. Glaze the full wall envelope and keep one pane at each location.
   if(object.name.startsWith('VestibuleGlassSideLights__'))redundantPanes.push(object);
   else if(['glass','greenGlass'].includes(finish)||/^Vestibule(WestFacadePiers|DoorHeader)__/.test(object.name)){
    if(!object.geometry.hasAttribute('normal')){
     if(object.geometry.index)object.geometry=object.geometry.toNonIndexed();
     object.geometry.computeVertexNormals();
    }
    object.material=glazing;
   }
  }
 });
 for(const pane of redundantPanes)pane.removeFromParent();
 if(spec.id==='107227742'&&level===0){
  restorePortalDetail(root,spec,originals);
  dressAquariumFront(root,materials);
 }
}
