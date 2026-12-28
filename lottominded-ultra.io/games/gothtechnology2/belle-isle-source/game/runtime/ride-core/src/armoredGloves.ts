import * as T from 'three';

// The base hand has an 83 mm wrist-to-knuckle span. Match the playable
// rider's 101 mm span on every clone, including the seated fishing rig.
const handScale=1.22;
const sides=['Left','Right'] as const;
const digits=['Index','Middle','Ring','Pinky','Thumb'] as const;
const patterns=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
const fabrics=new WeakMap<T.Material,T.MeshStandardMaterial>();
const graphite=0x272e2d,rubber=0x1c2223,nylon=0x303735,shell=0x414a40,
      piping=0x59625b,strap=0x222928,clasp=0x727d79;

type Ring=[y:number,width:number,depth:number,color:number,x?:number,z?:number,other?:number,mix?:number,primary?:number];

/** All dimensions below are in millimetres in the glove's neutral joint
 * frames. Build once from the inverse bind matrices, even if the clone
 * is already posed. Both sides retain their own phalanx lengths. */
function tailor(mesh:T.SkinnedMesh,side:string,suit=false){
 const cached=patterns.get(mesh.geometry);
 if(cached)return cached;
 const {bones,boneInverses}=mesh.skeleton;
 const joint=(suffix:string)=>bones.findIndex(b=>b.name===side+suffix);
 const wrist=joint('Hand'),sleeve=joint('ForeArm');
 if(wrist<0||sleeve<0||digits.some(d=>[1,2,3].some(i=>joint('Hand'+d+i)<0)))return;
 const toMesh=(b:number)=>mesh.bindMatrix.clone().invert().multiply(boneInverses[b].clone().invert());
 const hand=toMesh(wrist);
 const pos:number[]=[],colors:number[]=[],indices:number[]=[],weights:number[]=[],faces:number[]=[];
 const pt=new T.Vector3(),tint=new T.Color(),uv:number[]=[];
 // The suit's own atlas supplies the skin, using a continuous patch of
 // cheek under the glasses. Disconnected cuffs use the dark jacket island.
 const nail=0,shirt=1;
 // A single indexed draw. Adjacent rings share normals. At a hinge the
 // centre ring follows both bones, so closing a fist cannot open a seam.
 function loft(frame:T.Matrix4,bone:number,rings:Ring[],slices=12,power=.87){
  const base=pos.length/3;
  for(let row=0;row<rings.length;row++){
   const [y,w,d,c,x=0,z=0,other=0,mix=0,primary=bone]=rings[row];
   tint.setHex(c);
   for(let k=0;k<slices;k++){
    const a=k*Math.PI*2/slices,ca=Math.cos(a),sa=Math.sin(a);
    pt.set(x+w*Math.sign(ca)*Math.abs(ca)**power,y,z+d*Math.sign(sa)*Math.abs(sa)**power);
    if(suit&&bone===wrist){
     // Shape the palm continuously. Raise the thenar pad into the
     // thumb, taper toward the little finger and round each knuckle.
     const across=(side==='Left'?1:-1)*pt.x;
     const thumbPad=Math.exp(-(((across+32)/15)**2+((y-38)/20)**2));
     const heel=Math.exp(-(((across-24)/12)**2+((y-37)/19)**2));
     pt.z+=4*thumbPad*sa+2*heel*Math.max(sa,0);
     pt.x+=(side==='Left'?-1:1)*7*thumbPad;
     const outer=Math.max(0,across/41);
     pt.y-=outer*outer*Math.max(0,y-55)*.33;
     if(sa<0){
      const crest=Math.sin(Math.PI*across/20)**2;
      const knuckle=Math.exp(-(((y-80)/9)**2));
      const tendon=Math.exp(-(((y-60)/19)**2));
      pt.y-=3*(1-crest)*Math.sqrt(-sa)*Math.max(0,(y-78)/13);
      pt.z-=Math.sqrt(-sa)*crest*(4.3*knuckle+1.65*tendon);
     }
    }
    pt.multiplyScalar(.001).applyMatrix4(frame);
    pos.push(pt.x,pt.y,pt.z);
    if(!suit)colors.push(tint.r,tint.g,tint.b);
    else if(bone===sleeve&&c!==shirt)uv.push(.414+.004*ca,.276+.003*sa);
    else if(c===shirt)uv.push(.374,.6001);
    else if(c===nail)uv.push(.6352+.0006*ca,.1841+.0006*sa);
    else {
     const palm=Math.max(0,sa);
     const crease=c===rubber?.005:0;
     uv.push(.657+crease-.014*palm+.0016*ca,.175+.003*palm+.0015*Math.sin(y*.067));
    }
    indices.push(primary,other,0,0);weights.push(1-mix,mix,0,0);
    if(!row)continue;
    const i=base+row*slices+k,j=base+row*slices+(k+1)%slices;
    faces.push(i-slices,i,j-slices,j-slices,i,j);
   }
  }
  const end=base+(rings.length-1)*slices;
  for(let k=1;k<slices-1;k++)faces.push(base,base+k,base+k+1,end,end+k+1,end+k);
 }
 // The flared cuff stays on the sleeve. A round, overlapping wrist seal
 // avoids the pinching of a linear skin blend through a hard wrist roll.
 const forearm=new T.Vector3().setFromMatrixPosition(toMesh(sleeve)).applyMatrix4(hand.clone().invert()).normalize().negate();
 const cuff=hand.clone().multiply(new T.Matrix4().makeRotationFromQuaternion(
  new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),forearm)));
 if(suit){
  // Overlap the rounded sleeve with a smaller shirt cuff. Carry only
  // the base of the wrist with the sleeve so a turn cannot open a gap.
  loft(cuff,sleeve,[[-33,47,47,strap],[-20,49,49,strap],[-9,48,47,strap],
    [3,46,45,strap],[6,45,44,strap],[8,42,40,strap],[8,39,37,strap]],24);
  loft(cuff,sleeve,[[0,41,38,shirt],[8,41,38,shirt],[12,40,37,shirt],
    [14,38,35,shirt],[14,35,32,shirt]],24);
  loft(hand,wrist,[
   [-19,26,21,graphite,0,0,sleeve,.92],[-8,31,24,graphite,0,0,sleeve,.72],
   [3,32,25,graphite,0,0,sleeve,.39],[12,31,24,graphite,0,0,sleeve,.12],
   [18,30,23,graphite],[24,31,22,graphite],[31,34,22,nylon],
   [39,37,21,nylon],[47,39,20,graphite],[55,40,19,graphite,0,-1],
   [62,41,17,graphite,0,-2],[69,41,15,graphite,0,-2],
   [74,41,14,graphite,0,-2],[78,40,13,nylon,0,-2],[82,39,11,graphite,0,-2],
   [85,37,9,graphite,0,-1],[87,34,6,graphite],[88,30,4,graphite]
  ],36,.8);
 }else{
  loft(cuff,sleeve,[
   [-31,41,39,rubber],[-26,49,47,graphite],[-23,50,48,strap],[-10,49,47,strap],
   [-8,50,48,piping],[-6,50,48,graphite],[0,47,45,rubber],[6,44,40,nylon],[9,39,35,rubber]
  ],16);
  loft(cuff,sleeve,[[-24,10,4,rubber,0,-46],[-21,13,5,clasp,0,-46],[-13,13,5,shell,0,-46],[-10,10,4,rubber,0,-46]],8,.52);
  loft(hand,wrist,[
   [-16,20,17,rubber],[-6,33,29,rubber],[5,34,29,graphite],[12,33,26,strap],
   [14,34,26,nylon],[17,33,25,rubber],[20,33,25,graphite],[32,37,23,graphite],
   [49,41,20,nylon,0,-1],[64,42,17,graphite,0,-3],[76,41,15,graphite,0,-4],
   [82,37,13,rubber,0,-4],[86,29,9,rubber,side==='Left'?-5:5,-3]
  ],16,.78);
  // Dorsal shell, recessed edge and raised knuckle guards. +Z is the
  // palm on both hands, independent of the hero's orientation in the world.
  loft(hand,wrist,[
   [23,19,4,rubber,0,-21],[28,28,7,rubber,0,-21],[32,30,8,shell,0,-21],
   [47,34,8,shell,0,-19],[54,33,8,shell,0,-18],[58,28,7,graphite,0,-17],
   [60,24,5,rubber,0,-16]
  ],12,.68);
  loft(hand,wrist,[[33,13,1,strap,0,-28],[35,15,1.4,piping,0,-28],[37,13,1,strap,0,-28]],8,.6);
 }
 for(const digit of digits){
  const thumb=digit==='Thumb',small=digit==='Pinky';
  const [a,b,c]=[1,2,3].map(i=>joint('Hand'+digit+i));
  const frame=toMesh(a),next=toMesh(b),last=toMesh(c);
  const len=(m:T.Matrix4,n:T.Matrix4)=>1000*new T.Vector3().setFromMatrixPosition(m).distanceTo(pt.setFromMatrixPosition(n));
  const u=len(frame,next),v=len(next,last),tip=small?16:thumb?20:digit==='Middle'?22:20;
  const r=thumb?11.4:small?8.3:9.55;
  // Each section ends in the actual next bone frame (the thumb is
  // oblique). Populate all three segments as a continuous articulated tube.
  const rows:Ring[]=[
   [thumb?-12:-8,r*.88,r,rubber,0,0,wrist,.84],[0,r,r*1.10,graphite,0,0,wrist,.5],
   [7,r,r*1.07,nylon],[u-5,r*.95,r,graphite,0,0,b,.1],[u-2,r*.96,r*1.05,rubber,0,0,b,.28],
   [u,r*.96,r*1.08,rubber,0,0,b,.5],[u+4,r*.93,r*.98,graphite,0,0,b,.92],
   [u+v-5,r*.89,r*.9,nylon,0,0,b,1],[u+v-2,r*.87,r*.92,strap,0,0,c,.25,b],
   [u+v,r*.87,r*.95,rubber,0,0,c,.5,b],[u+v+4,r*.85,r*.88,graphite,0,0,c,.94,b],
   [u+v+tip-7,r*.84,r*.86,graphite,0,0,c,1],[u+v+tip-3,r*.69,r*.71,rubber,0,0,c,1],
   [u+v+tip,r*.32,r*.34,strap,0,0,c,1]
  ];
  if(suit){
   // Blend each finger base into the palm without moving any joint.
   if(thumb){
    rows[0]=[-20,14,14,nylon,0,0,wrist,.95];
    rows[1]=[0,13,13,graphite,0,0,wrist,.54];
    rows[2]=[7,12,12,graphite];
   }else{
    rows[0]=[-12,r*1.12,r*1.12,nylon,0,0,wrist,.9];
    rows[1]=[0,r*1.03,r*1.13,nylon,0,0,wrist,.55];
   }
  }
  const start=pos.length/3;
  loft(frame,a,rows,10);
  // Align the thumb's angled segments
  // with their true bind origins instead of projecting along one axis.
  if(thumb){
   const inv=frame.clone().invert();
   const atB=next.clone().multiply(new T.Matrix4().makeTranslation(0,-u*.001,0)).multiply(inv);
   const atC=last.clone().multiply(new T.Matrix4().makeTranslation(0,-(u+v)*.001,0)).multiply(inv);
   for(let row=4;row<rows.length;row++)for(let k=0;k<10;k++){
    const offset=(start+row*10+k)*3;
    pt.fromArray(pos,offset).applyMatrix4(row<9?atB:atC).toArray(pos,offset);
   }
  }
  if(suit){
   // A small inset nail sits on the back of the last joint. It follows
   // the distal phalanx independently of the rest of the finger.
   const bed=-.79*r;
   loft(last,c,[[tip-13,3,1,nail,0,bed],[tip-11,r*.57,1.4,nail,0,bed],
    [tip-5,r*.56,1.3,nail,0,bed+.5],[tip-3,3,.8,nail,0,bed+1.5]],8);
   continue;
  }
  if(!thumb){
   const origin=new T.Vector3().setFromMatrixPosition(frame).applyMatrix4(hand.clone().invert()).multiplyScalar(1000);
   const {x,y}=origin;
   loft(hand,wrist,[
    [y-19,6,4,rubber,x,-16],[y-15,r*.95,7,graphite,x,-16],[y-9,r,8,shell,x,-16],
    [y-3,r,8,shell,x,-14,a,.12],[y+3,r*.8,6,nylon,x,-11,a,.38],[y+6,5,4,rubber,x,-9,a,.6]
   ],10);
  }
  loft(frame,a,[[6,r*.52,2,rubber,0,-r],[9,r*.8,3,nylon,0,-r],[u-9,r*.75,3,shell,0,-r],[u-6,r*.5,2,rubber,0,-r]],8);
 }
 const geometry=new T.BufferGeometry();
 geometry.setIndex(faces);
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 if(suit)geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 else geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute(indices,4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 geometry.computeVertexNormals();
 patterns.set(mesh.geometry,geometry);
 return geometry;
}

/** Apply to the cloned actor only. Keep the original skeleton and the two
 * original draw slots, including their existing shadow and contact paths. */
export function fitArmoredGloves(root:T.Object3D):boolean {
 if(!root.getObjectByName('Armored_Rider_Surface'))return false;
 const pair=sides.map(side=>{
  const mesh=root.getObjectByName(side+'ArticulatedGlove'),hand=root.getObjectByName(side+'Hand');
  if(!(mesh instanceof T.SkinnedMesh)||!(mesh.material instanceof T.MeshStandardMaterial)||!hand)return;
  const geometry=mesh.userData.fittedGlove?mesh.geometry:tailor(mesh,side);
  if(geometry)return {mesh,hand,geometry};
 });
 if(pair.some(p=>!p))return false;
 for(const entry of pair){
  const {mesh,hand,geometry}=entry!;
  if(mesh.userData.fittedGlove)continue;
  let fabric=fabrics.get(mesh.material);
  if(!fabric){
   fabric=mesh.material.clone() as T.MeshStandardMaterial;
   fabric.vertexColors=true;fabric.color.set(0xffffff);
   fabric.roughness=.72;fabric.metalness=.045;
   fabrics.set(mesh.material,fabric);
  }
  mesh.material=fabric;mesh.geometry=geometry;
  // A first-frame hand sphere misses an overhead cast in close views.
  // Follow the actor's visibility just like the other animated armor.
  mesh.frustumCulled=false;
  mesh.userData.fittedGlove=true;
  hand.scale.setScalar(handScale);
 }
 return true;
}

/** Pin the suited driver's hands to his own face material. Retain the
 * original hand bones, animation tracks and draw count on the private rig. */
const skinMaterials=new WeakMap<T.MeshStandardMaterial,T.MeshStandardMaterial>();
export function fitSuitedHands(root:T.Object3D){
 const body=root.getObjectByName('DS_Man_01_Dressed_Surface');
 if(!(body instanceof T.SkinnedMesh)||!(body.material instanceof T.MeshStandardMaterial))return false;
 let skin=skinMaterials.get(body.material);
 if(!skin){
  // The face has baked lighting. Reduce the emissive component so the
  // wheel can shade the new fingers while retaining the original pigment.
  skin=body.material.clone();
  skin.metalness=0;skin.roughness=.65;skin.emissiveIntensity=.24;
  if(skin instanceof T.MeshPhysicalMaterial)skin.specularIntensity=.18;
  skinMaterials.set(body.material,skin);
 }
 const pair=sides.map(side=>{
  const mesh=root.getObjectByName(side+'ArticulatedGlove'),hand=root.getObjectByName(side+'Hand');
  if(!(mesh instanceof T.SkinnedMesh)||!hand)return;
  const geometry=mesh.userData.suitedHand?mesh.geometry:tailor(mesh,side,true);
  if(geometry)return {mesh,geometry,hand};
 });
 if(pair.some(p=>!p))return false;
 for(const entry of pair){
  const {mesh,geometry,hand}=entry!;
  mesh.geometry=geometry;mesh.material=skin;mesh.userData.suitedHand=true;
  hand.scale.setScalar(1.17);
 }
 return true;
}
