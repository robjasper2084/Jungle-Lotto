import * as T from 'three';
import type {HoverTransmission} from './hoverTransmission.ts';
import {fitHoverGrips,PALM_ROLL_FRACTION,type GripPressure} from './hoverGrip.ts';
/** Independent moving controls on the shipped handlebar sockets. No extra lights/textures. */
export class HoverControls{
 readonly throttle=new T.Group();readonly brake=new T.Group();readonly clutch=new T.Group();
 readonly pressure:GripPressure={left:0,right:0};
 private rotation=new T.Quaternion();private axis=new T.Vector3(1,0,0);
 private grips:{anchor:T.Object3D;rest:T.Quaternion}[]=[];
 private owned:T.BufferGeometry[]=[];private materials:T.Material[]=[];private baked?:T.Object3D;
 constructor(model:T.Object3D){
  const bars=model.getObjectByName('HandlebarPivot');if(!bars)return;
  this.baked=model.getObjectByName('HandlebarPivot_Mesh');if(this.baked)this.baked.visible=false;
  const cockpit=!!model.getObjectByName('Fitted first-person sleeves');
  const fitted=cockpit||fitHoverGrips(model);
  const rubber=new T.MeshStandardMaterial({color:0x1c2328,roughness:.85}),red=new T.MeshStandardMaterial({color:0x9e1425,metalness:.65,roughness:.3}),metal=new T.MeshStandardMaterial({color:0xa4afb4,metalness:.8,roughness:.32});this.materials.push(rubber,red,metal);
  const tube=(points:number[][],radius:number)=>new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),12,radius,6,false);
  const add=(g:T.BufferGeometry,m:T.Material,parent:T.Object3D)=>{this.owned.push(g);const mesh=new T.Mesh(g,m);mesh.castShadow=true;parent.add(mesh);return mesh;};
  add(tube(fitted?[[-.407,.18,-.233],[-.34,.17,-.203],[-.18,.10,0],[0,.04,0],[.18,.10,0],[.34,.17,-.203],[.407,.18,-.233]]:[[-.59,.16,-.02],[-.34,.16,-.02],[-.18,.10,0],[0,.04,0],[.18,.10,0],[.34,.16,-.02],[.59,.16,-.02]],fitted?.019:.027),red,bars).name='Flight handlebar';
  this.throttle.name='Working throttle grip';
  if(fitted&&!cockpit){
   const left=model.getObjectByName('Grip_L')!,right=model.getObjectByName('Grip_R')!;
   const rubberGrip=new T.CylinderGeometry(.022,.022,.216,18).rotateZ(Math.PI/2);
   add(rubberGrip,rubber,left);right.add(this.throttle);add(rubberGrip.clone(),rubber,this.throttle);
  }else{
   this.throttle.position.set(.46,.16,-.02);bars.add(this.throttle);
   if(!fitted){
    const rubberGrip=new T.CylinderGeometry(.038,.038,.22,10).rotateZ(Math.PI/2);
    add(rubberGrip,rubber,bars).position.set(-.46,.16,-.02);
    add(rubberGrip.clone(),rubber,this.throttle);
   }
  }
  const sleeve=model.getObjectByName('Rotating throttle sleeve');
  const mark=add(new T.BoxGeometry(.14,.005,.009),metal,sleeve??this.throttle);mark.position.set(0,fitted?.023:.038,0);
  for(const [side,lever] of [[-1,this.clutch],[1,this.brake]] as const){
   // Allow the 19 mm end cap to clear the angled 22 mm grip at full squeeze.
   lever.name=side<0?'Working clutch lever':'Working brake lever';lever.position.set(side*.34,fitted?.188:.16,fitted?-.196:.055);bars.add(lever);
   // Carry the ball outside the pinky, including when fully squeezed.
   const tip=[side*(fitted?.257:.22),-.014,fitted?.074:.055];
   add(tube([[0,0,0],[side*.09,-.008,.065],tip],.012),metal,lever);
   const cap=add(new T.SphereGeometry(.019,6,4),metal,lever);cap.position.fromArray(tip);
   const anchor=model.getObjectByName(side<0?'Grip_L':'Grip_R');if(anchor)this.grips.push({anchor,rest:anchor.quaternion.clone()});
  }
 }
 update(dt:number,drive:Pick<HoverTransmission,'throttle'|'clutch'|'brake'>,snap=false){
  const a=snap?1:1-Math.exp(-18*Math.max(0,Math.min(.12,dt)));
  this.throttle.rotation.x=T.MathUtils.lerp(this.throttle.rotation.x,-Math.max(0,drive.throttle)*.48,a);
  this.brake.rotation.y=T.MathUtils.lerp(this.brake.rotation.y,drive.brake*.45,a);
  this.clutch.rotation.y=T.MathUtils.lerp(this.clutch.rotation.y,-drive.clutch*.45,a);
  // Let the grip roll within the palm; full shaft rotation overextends this authored rig.
  const right=this.grips.find(g=>g.anchor.name==='Grip_R');if(right)right.anchor.quaternion.copy(right.rest).multiply(this.rotation.setFromAxisAngle(this.axis,this.throttle.rotation.x*PALM_ROLL_FRACTION));
  // Derive pressure from the moving controls so the fingers never lead a lever.
  this.pressure.left=T.MathUtils.clamp(-this.clutch.rotation.y/.45,0,1);
  this.pressure.right=T.MathUtils.clamp(Math.max(this.brake.rotation.y/.45,-this.throttle.rotation.x/.75),0,1);
 }
 dispose(){for(const g of this.owned)g.dispose();for(const m of this.materials)m.dispose();}
}
