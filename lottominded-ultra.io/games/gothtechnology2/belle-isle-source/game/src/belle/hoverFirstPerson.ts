import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {addFingerCurl,FITTED_WRIST,PALM_ROLL_FRACTION} from './hoverGrip.ts';
import type {HoverRiderRig} from './hoverRiderMotion.ts';
import type {HoverControls} from './hoverControls.ts';

/** Anatomical grip pose fitted to the measured handlebar, not the old floating markers. */
export class HoverFirstPerson {
 readonly root=new T.Group();
 private limbs:{hand:T.Group;skin:T.Mesh;sleeve:T.Mesh;upper:T.Mesh;elbow:T.Mesh;side:number}[]=[];
 private throttle?:T.Group;
 private wrist=new T.Vector3();private shoulder=new T.Vector3();private delta=new T.Vector3();private up=new T.Vector3(0,1,0);
 private readonly bike:T.Object3D;
 constructor(bike:T.Object3D){
  this.bike=bike;
  this.root.name='Fitted first-person sleeves';bike.add(this.root);
  const cloth=new T.MeshStandardMaterial({name:'FPV woven black jacket',color:0x16191d,roughness:.96});
  const skin=new T.MeshStandardMaterial({name:'FPV natural brown skin',color:0x83553f,roughness:.73});
  const cuff=new T.MeshStandardMaterial({name:'FPV jacket cuff',color:0x24282b,roughness:.92});
  const rubber=new T.MeshStandardMaterial({name:'Throttle rubber',color:0x171b1d,roughness:.88});
  const alloy=new T.MeshStandardMaterial({color:0x67737b,roughness:.36,metalness:.8});
  const sphere=new T.SphereGeometry(1,20,14);
  const rounded=(parent:T.Object3D,material:T.Material,position:number[],scale:number[])=>{const m=new T.Mesh(sphere,material);m.position.fromArray(position);m.scale.fromArray(scale);parent.add(m);return m;};
  const tube=(points:T.Vector3[],radii:number[],material:T.Material)=>{
   const curve=new T.CatmullRomCurve3(points),segments=32,g=new T.TubeGeometry(curve,segments,1,10,false),p=g.attributes.position;
   for(let i=0;i<=segments;i++){const t=i/segments,c=curve.getPointAt(t),f=t*(radii.length-1),k=Math.min(radii.length-2,Math.floor(f)),r=T.MathUtils.lerp(radii[k],radii[k+1],f-k);for(let j=0;j<=10;j++){const id=i*11+j;p.setXYZ(id,c.x+(p.getX(id)-c.x)*r,c.y+(p.getY(id)-c.y)*r,c.z+(p.getZ(id)-c.z)*r);}}
   g.computeVertexNormals();return new T.Mesh(g,material);
  };
  const merge=(group:T.Group,material:T.Material)=>{const pieces=group.children.filter((o):o is T.Mesh=>o instanceof T.Mesh&&o.material===material),gs=pieces.map(p=>{p.updateMatrix();return p.geometry.clone().applyMatrix4(p.matrix);}),g=mergeGeometries(gs);const mesh=new T.Mesh(g,material);group.remove(...pieces);group.add(mesh);gs.forEach(g=>g.dispose());return mesh;};
  // Remove only the oversized generated rubber ends; retain the red bar and switchgear.
  const original=bike.getObjectByName('HandlebarPivot_Mesh');
  if(original instanceof T.Mesh){const g=original.geometry.clone(),p=g.attributes.position,index=g.index,keep:number[]=[];for(let i=0;i<(index?.count??p.count);i+=3){const ids=[0,1,2].map(k=>index?index.getX(i+k):i+k),x=ids.reduce((v,j)=>v+p.getX(j),0)/3,y=ids.reduce((v,j)=>v+p.getY(j),0)/3,z=ids.reduce((v,j)=>v+p.getZ(j),0)/3;if(!(Math.abs(x)>.38&&y>.10&&z<-.12))keep.push(...ids);}g.setIndex(keep);g.computeBoundingBox();g.computeBoundingSphere();original.geometry=g;}
  for(const side of [-1,1]){
   const grip=bike.getObjectByName(side<0?'Grip_L':'Grip_R');if(!grip)continue;
   // Measured from the exported handlebar vertices: original markers were 24 cm forward.
   grip.position.set(side*.49,.18,-.263);grip.rotation.y=side*.35;
   const controls=new T.Group();controls.name=side>0?'Rotating throttle sleeve':'Left rubber grip';grip.add(controls);if(side>0)this.throttle=controls;
   const handle=new T.Mesh(new T.CylinderGeometry(.022,.022,.216,24),rubber);handle.rotation.z=Math.PI/2;controls.add(handle);
   for(let i=0;i<18;i++){const rib=new T.Mesh(new T.TorusGeometry(.022,.0014,5,24),rubber);rib.rotation.y=Math.PI/2;rib.position.x=(i-8.5)*.011;controls.add(rib);}
   merge(controls,rubber);
   for(const x of[-.11,.11]){const cap=new T.Mesh(new T.CylinderGeometry(.026,.026,.009,20),alloy);cap.rotation.z=Math.PI/2;cap.position.x=x;controls.add(cap);}
   const hand=new T.Group();hand.name='Fitted grip '+(side<0?'left':'right');grip.add(hand);
   // The bike exports at 0.75 scale. Fit a 90 mm palm and a 110 mm
   // thumb-to-knuckle span to the rider's 225 mm forearm in world space.
   const rings=[[-.158,.036,.024,.021],[-.132,.040,.026,.023],[-.101,.048,.028,.029],[-.068,.056,.027,.036],[-.036,.060,.023,.037],[-.013,.054,.014,.033]];
   const vertices:number[]=[],uv:number[]=[],indices:number[]=[],n=24;
   for(let i=0;i<rings.length;i++){const[z,w,h,y]=rings[i];for(let j=0;j<=n;j++){const a=j/n*Math.PI*2;vertices.push(w*Math.cos(a),y+h*Math.sin(a),z);uv.push(j/n,i/(rings.length-1));if(i<rings.length-1&&j<n){const k=i*(n+1)+j;indices.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);}}}
   const palm=new T.BufferGeometry();palm.setAttribute('position',new T.Float32BufferAttribute(vertices,3));palm.setAttribute('uv',new T.Float32BufferAttribute(uv,2));palm.setIndex(indices);palm.computeVertexNormals();hand.add(new T.Mesh(palm,skin));
   const fingerStart=palm.attributes.position.count;let fingerEnd=fingerStart;
   for(let i=0;i<4;i++){
    // Increase pad thickness outward, keeping the inner arc on the rubber.
    const x=side*(i-1.5)*.030,r=i===0||i===3?.0375:.039,small=i===3?.88:1;
    const angles=[-.4,.12,.7,1.35,2.0,2.55,2.95,3.25],points=angles.map(a=>new T.Vector3(x,r*Math.cos(a),r*Math.sin(a)));
    const digit=tube(points,[.014*small,.0145*small,.0135*small,.0125*small,.011*small,.008*small],skin);hand.add(digit);
    const tip=rounded(hand,skin,points[7].toArray(),[.008*small,.008*small,.008*small]);
    fingerEnd+=digit.geometry.attributes.position.count+tip.geometry.attributes.position.count;
   }
   const thumbPoints=[new T.Vector3(-side*.049,.030,-.097),new T.Vector3(-side*.069,.007,-.062),new T.Vector3(-side*.057,-.023,-.029),new T.Vector3(-side*.027,-.034,-.006)];
   hand.add(tube(thumbPoints,[.021,.0195,.0155,.012],skin));rounded(hand,skin,thumbPoints[3].toArray(),[.012,.012,.012]);
   const band=new T.Mesh(new T.CylinderGeometry(.047,.050,.041,24),cuff);band.rotation.x=Math.PI/2;band.position.set(0,.021,-.158);hand.add(band);
   const fingers=merge(hand,skin);merge(hand,cuff);
   addFingerCurl(fingers,'grip',new T.Matrix4(),i=>i>=fingerStart&&i<fingerEnd?1:0);
   // Slight fullness and folds where the jacket gathers above the cuff.
   const fabric=new T.CylinderGeometry(.050,.079,1,24,16);
   const points=fabric.attributes.position;
   for(let j=0;j<points.count;j++){
    const t=.5-points.getY(j),angle=Math.atan2(points.getZ(j),points.getX(j));
    const fullness=1+Math.sin(Math.PI*t)*(.085+.048*Math.sin(31*t+1.5*Math.cos(angle)));
    points.setXYZ(j,points.getX(j)*fullness,points.getY(j),points.getZ(j)*fullness);
   }
   fabric.computeVertexNormals();
   const sleeve=new T.Mesh(fabric,cloth);this.root.add(sleeve);
   const upper=new T.Mesh(new T.CylinderGeometry(.10,.079,1,24,4),cloth);this.root.add(upper);
   const elbow=rounded(this.root,cloth,[0,0,0],[.079,.079,.079]);elbow.name='Fitted elbow '+(side<0?'left':'right');
   this.limbs.push({hand,skin:fingers,sleeve,upper,elbow,side});
  }
  this.setVisible(false);
 }
 setVisible(visible:boolean){this.root.visible=visible;for(const a of this.limbs)a.hand.visible=visible;}
 // Follow the bank around the same axis as the bars. Keep the horizon and
 // the rider's line of sight under the existing camera controls.
 eye(out:T.Vector3,pose:{x:number;y:number;z:number},orientation:T.Quaternion){
  out.set(0,1.48,-.355).applyQuaternion(orientation);
  out.x+=pose.x;out.y+=pose.y;out.z+=pose.z;
 }
 private connect(mesh:T.Mesh,from:T.Vector3,to:T.Vector3){
  this.delta.subVectors(to,from);mesh.position.copy(from).addScaledVector(this.delta,.5);
  mesh.scale.y=this.delta.length();mesh.quaternion.setFromUnitVectors(this.up,this.delta.normalize());
 }
 update(controls?:HoverControls,rig?:HoverRiderRig){
  // The anchor already carries 35% of the shaft rotation. The palm stays
  // attached to that anchor while the remaining rotation turns the rubber.
  if(this.throttle)this.throttle.rotation.x=(controls?.throttle.rotation.x??0)*(1-PALM_ROLL_FRACTION);
  for(const a of this.limbs){
   a.skin.morphTargetInfluences![0]=controls?.pressure[a.side>0?'right':'left']??0;
   this.bike.worldToLocal(a.hand.localToWorld(this.wrist.set(...FITTED_WRIST)));
   const pivot=rig?.elbow(a.side);
   if(pivot?.parent){
    this.bike.worldToLocal(pivot.getWorldPosition(a.elbow.position));
    this.bike.worldToLocal(pivot.parent.getWorldPosition(this.shoulder));
    // In the cockpit the virtual eye sits behind the third-person shoulder
    // sockets. Route the jacket back out of view from the same solved elbow
    // so a cut shoulder cap cannot cover the hand or the brake lever.
    const elbow=a.elbow.position,length=this.shoulder.distanceTo(elbow);
    this.shoulder.y=Math.min(this.shoulder.y,elbow.y+.06);
    const dx=this.shoulder.x-elbow.x,dy=this.shoulder.y-elbow.y;
    this.shoulder.z=elbow.z-Math.sqrt(Math.max(0,length*length-dx*dx-dy*dy));
    this.connect(a.upper,a.elbow.position,this.shoulder);
   }else a.elbow.position.set(a.side*.43,1.15,-.35);
   a.upper.visible=!!pivot?.parent;
   this.connect(a.sleeve,a.elbow.position,this.wrist);
  }
 }
}
