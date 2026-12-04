import * as T from 'three';
import {JETSON_PAD_POSITIONS,JETSON_SCALE} from './jetsonFootprint.ts';
export {JETSON_PAD_POSITIONS};

const {smoothstep,clamp}=T.MathUtils;
const graphite=0x253441, titanium=0xb5c6cc, safety=0xf96927;
const hingeY=.593, hingeZ=.935;

// The first three components follow the two upper cage tubes in model space.
// The fourth is the height of the crown above the seal at each section.
const sections=[
 [.289,1.116,-.375,.013], [.289,1.124,-.295,.078],
 [.292,1.119,-.165,.117], [.296,1.086,0,.124],
 [.300,1.022,.208,.120], [.299,.911,.415,.105],
 [.294,.796,.610,.076], [.281,.698,.780,.044],
 [.258,hingeY,hingeZ,.004],
] as const;

/** The shell and edge seals use the very same sampled curves. Leave the
 * windscreen uninterrupted between the two arch rails in first person. */
function glazing(){
 const pos:number[]=[], indices:number[]=[];
 const cols=24, rows=32;
 const strips:T.Vector3[][]=[];
 for(let col=0;col<=cols;col++){
  const a=Math.PI*(col/cols-.5);
  const curve=new T.CatmullRomCurve3(sections.map(([w,y,z,h])=>
   new T.Vector3(w*Math.sin(a),y-hingeY+h*Math.cos(a),z-hingeZ)),false,'catmullrom');
  const strip=curve.getPoints(rows); strips.push(strip);
  for(let row=0;row<=rows;row++){
   pos.push(...strip[row].toArray());
   if(col===cols||row===rows)continue;
   const i=col*(rows+1)+row, j=i+rows+1;
   indices.push(i,i+1,j,j,i+1,j+1);
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 return {geometry,seals:[strips[0],strips[cols],strips.map(s=>s[0]),strips.map(s=>s[rows])]};
}

export function createJetsonAccess(model:T.Object3D){
 const animated:T.Object3D[]=[], owned:T.BufferGeometry[]=[];
 const hardware=new T.MeshStandardMaterial({vertexColors:true,metalness:.42,roughness:.35});
 const glass=new T.MeshPhongMaterial({color:0x87bfd0,emissive:0x223846,specular:0xe2faff,
  shininess:95,transparent:true,opacity:.080,side:T.DoubleSide,depthWrite:false});
 // Grazing reflections give the edge definition without a refraction render pass.
 glass.forceSinglePass=true;
 glass.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float rim=1.0-abs(dot(normal,normalize(vViewPosition)));
   diffuseColor.a+=0.34*rim*rim*rim;
   #include <opaque_fragment>
  `);
 };
 function group(parent:T.Object3D,name:string,x=0,y=0,z=0){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
 }
 // All rigid fittings under a given moving parent batch to one vertex-coloured draw.
 function part(parent:T.Object3D,geo:T.BufferGeometry,color:number,x=0,y=0,z=0){
  owned.push(geo);
  const c=new T.Color(color), rgb=new Float32Array(geo.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
  const mesh=new T.Mesh(geo,hardware);mesh.position.set(x,y,z);parent.add(mesh);
  return mesh;
 }
 const cylinder=(r:number,length:number)=>new T.CylinderGeometry(r,r,length,16);
 const fixed=group(model,'JetsonAccess');
 const hinge=group(fixed,'JetsonCanopyHinge',0,hingeY,hingeZ);
 animated.push(hinge);
 const shell=glazing();
 owned.push(shell.geometry);
 const pane=new T.Mesh(shell.geometry,glass);pane.name='JetsonCanopyGlass';hinge.add(pane);
 for(const seal of shell.seals)
  part(hinge,new T.TubeGeometry(new T.CatmullRomCurve3(seal),36,.008,6),graphite);

 const latches=[-1,1].map(side=>{
  function pin(radius:number,length:number,color:number,x:number){
   part(fixed,cylinder(radius,length),color,side*x,hingeY,hingeZ).rotation.z=Math.PI/2;
  }
  pin(.031,.051,graphite,.258);
  pin(.023,.006,titanium,.285);
  pin(.010,.007,graphite,.289);
  const x=side*.291, y=1.124, z=-.284;
  // Open-sided keepers let the cam sweep out before the shell lifts.
  part(fixed,new T.BoxGeometry(.029,.008,.030),graphite,x+side*.029,y-.014,z);
  part(fixed,new T.BoxGeometry(.008,.019,.030),graphite,x+side*.040,y-.002,z);
  part(fixed,new T.BoxGeometry(.023,.006,.030),titanium,x+side*.031,y+.006,z);
  const latch=group(hinge,'JetsonCanopyLatch'+(side<0?'L':'R'),x,y-hingeY,z-hingeZ);
  animated.push(latch);
  part(latch,cylinder(.014,.032),titanium);
  part(latch,new T.BoxGeometry(.036,.007,.011),titanium,side*.015,-.003);
  part(latch,new T.BoxGeometry(.013,.011,.067),safety,0,.016,.029);
  part(latch,cylinder(.006,.004),graphite,0,.023);
  return latch;
 });

 // Reuse the authored feet, fasteners and brackets without modifying cached GLB
 // geometry. The chromed shaft slides into a fixed sleeve at each lower rail.
 const feet=JETSON_PAD_POSITIONS.map(([x,z],i)=>{
  const id=['FL','FR','RL','RR'][i], suffix=(x<0?'L':'R')+(z>0?'_-054':'_043');
  const foot=group(fixed,'JetsonSuspension'+id,x,0,z);animated.push(foot);
  for(const prefix of ['Landing_Rubber_Pad_','Landing_Pad_Bracket_','Pad_Bolt_']){
   const piece=model.getObjectByName(prefix+suffix);
   if(piece)foot.attach(piece);
  }
  part(fixed,cylinder(.027,.290),graphite,x,.218,z);
  part(fixed,cylinder(.031,.023),titanium,x,.090,z);
  part(fixed,cylinder(.032,.008),safety,x,.105,z);
  part(foot,cylinder(.014,.284),titanium,0,.211);
  part(foot,cylinder(.023,.014),graphite,0,.070);
  return foot;
 });

 const restY=model.position.y;
 let previousAltitude:number|undefined, impactAge=1, impact=0;
 function update(open:number,altitude:number,dt:number,groundOffsets?:readonly number[]){
  // Unlatch before lifting. Reverse in the same order on an interrupted entry.
  const release=smoothstep(open,0,.19);
  latches[0].rotation.y=-release*1.52;
  latches[1].rotation.y= release*1.52;
  hinge.rotation.x=smoothstep(open,.19,1)*.91;

  // Unloaded struts extend on approach. Once they touch, keep the pads planted
  // while the chassis settles through one critically damped impulse.
  if(dt>0){
   impactAge+=dt;
   if(previousAltitude!==undefined&&previousAltitude>.08&&altitude<=.08){
    impact=Math.min(.046,.024*(previousAltitude-altitude)/dt);
    impactAge=0;
   }
  }
  previousAltitude=altitude;
  const t=impactAge*10;
  const dip=t<10?impact*t*Math.exp(1-t):0;
  model.position.y=restY-dip;
  const extension=1-smoothstep(altitude,.65,2.7);
  for(let i=0;i<feet.length;i++){
   // .18 m is the parked hover root clearance. The original rubber soles
   // sit .005 model units above that origin. Positive offsets mean higher ground.
   const distance=.18+altitude-dip-(groundOffsets?.[i]??0);
   feet[i].position.y=-Math.min(.27*extension,clamp(distance/JETSON_SCALE+.005,0,.27));
  }
 }
 return {animated,update,dispose(){
  model.position.y=restY;
  fixed.removeFromParent();
  owned.forEach(g=>g.dispose());
  hardware.dispose();glass.dispose();
 }};
}
