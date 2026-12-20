import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Adapted from the Fleetwood Red and Sterling installations in 04_pumps.py.
// Local coordinates are metres. X is across the car, Y up, -Z toward the bumper.
type Point=[number,number,number];
const black=0x12151b,graphite=0x343941,steel=0x949ea8,chrome=0xe3e9ed,brass=0xdba459,
 red=0xc81919,ice=0x65d9ff,ivory=0xfceacc;
const tau=2*Math.PI;
class Batch {
 private pieces:T.BufferGeometry[]=[];
 part(geo:T.BufferGeometry,color:number,x:number,y:number,z:number){
  geo.translate(x,y,z);
  const flat=geo.index?geo.toNonIndexed():geo;
  if(flat!==geo)geo.dispose();
  const rgb=new T.Color(color),colors=new Float32Array(flat.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i);
  flat.setAttribute('color',new T.BufferAttribute(colors,3));flat.deleteAttribute('uv');
  this.pieces.push(flat);
 }
 box(c:number,x:number,y:number,z:number,w:number,h:number,d:number){
  this.part(new T.BoxGeometry(w,h,d),c,x,y,z);
 }
 disc(c:number,x:number,y:number,z:number,r:number,depth:number,n=12){
  this.part(new T.CylinderGeometry(r,r,depth,n).rotateX(Math.PI/2),c,x,y,z);
 }
 ring(c:number,x:number,y:number,z:number,r:number,t:number,n=20){
  this.part(new T.RingGeometry(r-t,r+t,n),c,x,y,z);
 }
 wire(c:number,r:number,points:Point[]){
  for(let i=1;i<points.length;i++){
   const a=new T.Vector3(...points[i-1]),b=new T.Vector3(...points[i]),delta=b.clone().sub(a);
   const mid=a.lerp(b,.5),g=new T.CylinderGeometry(r,r,delta.length()+r,5,1,true);
   g.applyQuaternion(new T.Quaternion().setFromUnitVectors(T.Object3D.DEFAULT_UP,delta.normalize()));
   this.part(g,c,mid.x,mid.y,mid.z);
  }
 }
 finish(parent:T.Group,name:string,metalness=.25,emissive=false){
  const g=mergeGeometries(this.pieces,false);
  for(const p of this.pieces)p.dispose();
  this.pieces=[];
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:metalness>.4?.28:.52,metalness,
   emissive:emissive?0x1984ce:0,emissiveIntensity:emissive?1.25:0,side:T.DoubleSide});
  const mesh=new T.Mesh(g,mat);
  mesh.name=name;mesh.castShadow=!emissive;mesh.receiveShadow=true;parent.add(mesh);
  return mesh;
 }
}

// The gauges, reservoirs, end caps, braided returns and battery banks share
// two materials and two submissions regardless of the number of fasteners.
function buildRack(root:T.Group,silver:boolean){
 const trim=new Batch(),dark=new Batch();
 const deck=new T.Group();deck.name='Fleetwood | Three hydraulic pumps';
 if(silver){deck.position.set(0,.556,-2.148);deck.scale.set(.96,.71,.95);}
 else deck.position.set(0,.491,-2.445);
 root.add(deck);
 dark.box(black,0,.006,0,1.32,.012,.875);
 dark.box(graphite,0,.184,.412,1.31,.016,.02);
 trim.box(steel,0,.022,0,.78,.024,.78);
 dark.box(black,0,.036,0,.752,.006,.753);
 dark.box(black,0,.205,.393,.74,.035,.04);
 trim.box(steel,0,.293,.398,.72,.121,.023);
 for(const x of [-.253,0,.253]){
  for(const z of [-.19,.15]){
   dark.box(black,x,.046,z,.194,.026,.054);
   trim.box(steel,x,.060,z,.175,.016,.046);
  }
  trim.disc(steel,x,.136,.207,.074,.229,16);
  trim.box(steel,x,.136,.037,.17,.163,.128);
  trim.box(chrome,x,.217,.037,.185,.012,.14);
  trim.disc(chrome,x,.136,-.153,.08,.245,18);
  for(const z of [-.251,-.216,-.109,-.076])trim.disc(graphite,x,.136,z,.082,.009,16);
  trim.disc(steel,x,.136,-.282,.072,.014,18);
  trim.ring(brass,x,.136,-.291,.056,.0026);
  dark.disc(red,x,.136,-.295,.035,.009,16);
  for(let k=-1;k<=1;k++){
   if(x<0&&k!==0||x===0&&k===1)continue;
   trim.box(ivory,x+.009*k+(x===0?.0045:0),.136,-.301,.003,.025,.002);
  }
  for(const side of [-1,1]){
   const ix=x+side*.052;
   trim.box(brass,ix,.24,.047,.032,.045,.039);
   trim.wire(chrome,.007,[[ix,.25,.04],[x+side*.077,.29,.015],[x+side*.09,.26,-.042],[x+side*.081,.15,-.054]]);
   dark.wire(black,.008,[[ix,.25,.057],[ix,.275,.16],[ix,.225,.29],[ix,.29,.379]]);
   trim.disc(brass,ix,.29,.38,.013,.018,8);
  }
  trim.box(brass,x,.255,0,.026,.073,.024);
  trim.disc(brass,x,.313,0,.052,.03,20);
  dark.disc(ivory,x,.313,-.016,.045,.006,20);
  for(let j=-3;j<=3;j++){
   const a=j*.61;
   dark.box(graphite,x+.036*Math.sin(a),.313+.036*Math.cos(a),-.02,.0025,.004,.001);
  }
  dark.wire(red,.002,[[x,.313,-.022],[x-.026,.32+x*.04,-.022]]);
 }
 for(const s of [-1,1]){
  const x=s*.533;
  for(const z of [-.193,.193]){
   dark.box(black,x,.113,z,.209,.215,.37);
   dark.box(graphite,x,.225,z,.207,.016,.36);
   for(const sign of [-1,1]){
    const px=s*.469,pz=z+sign*.136;
    dark.box(sign===1?red:black,px,.241,pz,.046,.014,.044);
    trim.box(brass,px,.254,pz,.022,.022,.023);
   }
   for(let j=-2;j<=2;j++)dark.box(black,s*.592,.235,z+.052*j,.022,.009,.031);
  }
  dark.box(black,s*.549,.245,0,.038,.02,.771);
  trim.box(steel,s*.549,.257,0,.007,.004,.77);
  dark.wire(red,.009,[[s*.469,.258,.329],[s*.393,.34,.286],[s*.357,.29,.19],[s*.331,.15,-.12]]);
  dark.wire(black,.008,[[s*.469,.261,-.057],[s*.445,.28,0],[s*.469,.261,.057]]);
  dark.wire(red,.01,[[s*.469,.26,-.329],[s*.383,.229,-.323],[s*.365,.091,-.30],[s*.329,.127,-.19]]);
 }
 dark.finish(deck,'Insulated cables, pressure dials and four batteries');
 trim.finish(deck,'Chrome pump bodies, brass solenoids and collars',.65);
}

// Follow the silver car's quarter-panel returns in SprungBody coordinates.
// The carpet runs under the entire pump rack, across the rear axle and up
// to the parcel shelf. The fixed tub stays with the chassis as the lid lifts.
function buildSterlingTub(tub:T.Group){
 const carpet=new Batch(),felt=0x272b32,edging=0x515862;
 carpet.box(felt,0,.534,-2.155,1.49,.044,1.18);
 carpet.box(felt,0,.733,-1.636,1.46,.426,.086);
 carpet.box(black,0,.942,-1.591,1.45,.02,.184);
 carpet.box(graphite,0,.913,-1.683,1.36,.02,.012);
 const rim=[[1.54,.956],[1.72,.94],[2,.902],[2.46,.847],[2.62,.824],
  [2.69,.788],[2.722,.712],[2.74,.566]];
 const side=new T.Shape([...rim,[2.74,.515],[1.54,.515]].map(([d,h])=>new T.Vector2(d,h)));
 for(const s of [-1,1]){
  const wall=new T.ExtrudeGeometry(side,{depth:.066,bevelEnabled:false});
  carpet.part(wall.rotateY(Math.PI/2),felt,s===1 ? .686 : -.752,0,0);
  carpet.wire(black,.009,rim.map(([d,h])=>[s*.713,h,-d]));
  carpet.wire(edging,.004,rim.map(([d,h])=>[s*.687,h-.012,-d]));
  carpet.box(graphite,s*.68,.575,-2.16,.018,.05,1);
  carpet.box(black,s*.591,.91,-1.691,.078,.057,.034);
 }
 carpet.box(felt,0,.542,-2.703,1.483,.053,.108);
 carpet.box(steel,0,.569,-2.693,1.374,.006,.074);
 carpet.box(black,0,.574,-2.694,1.344,.004,.025);
 carpet.box(graphite,0,.577,-2.694,.105,.005,.055);
 carpet.wire(chrome,.004,[[-.025,.578,-2.694],[-.021,.593,-2.694],[.021,.593,-2.694],[.025,.578,-2.694]]);
 for(const x of [-.63,-.34,.34,.63])carpet.box(chrome,x,.573,-2.669,.008,.003,.008);
 const lining=carpet.finish(tub,'Sterling | Carpet, weather seals and sill',.06);
 lining.material.roughness=.91;
}

export const sterlingSpeakers=[
 [-.393,-.018,.177],[.393,-.018,.177],[-.153,.172,.061],[.153,.172,.061],
 [-.054,.171,.028],[.054,.171,.028],
] as const;
function buildBaffle(face:T.Group){
 const board=new Batch(),metal=new Batch(),cones=new Batch(),light=new Batch();
 // The return around the speaker board follows the inclined underside of
 // the original deck. Batch the two courtesy lamps with the light pipes.
 board.box(0x282b31,0,.009,-.003,1.268,.93,.011);
 for(const s of [-1,1]){
  board.box(black,s*.622,.008,.001,.019,.901,.009);
  board.box(black,0,s*.43,.001,1.233,.018,.009);
  board.box(black,s*.398,.367,.004,.226,.051,.014);
  metal.box(steel,s*.398,.367,.012,.201,.031,.004);
  light.box(0xd2efff,s*.398,.367,.016,.188,.021,.005);
  for(const y of [-.346,-.18,.18,.346])metal.disc(steel,s*.622,y,.006,.005,.003,8);
 }
 board.box(black,0,0,0,1.19,.592,.016);
 board.box(graphite,0,.01,.009,1.15,.54,.009);
 metal.box(steel,0,-.039,.02,.372,.274,.017);
 board.box(black,0,-.039,.031,.265,.242,.008);
 for(const s of [-1,1]){
  for(let i=0;i<7;i++)metal.box(chrome,s*(.137+.0073*i),-.039,.032,.003,.251,.008);
  for(let i=0;i<3;i++){
   const x=s*(.085+.021*i);
   metal.box(brass,x,-.185,.023,.015,.023,.01);
   board.wire(i===1?red:black,.004,[[x,-.187,.023],[x,-.219,.023],[s*.204,-.25+i*.008,.021],[s*.54,-.268+i*.009,.02]]);
  }
  for(let i=0;i<12;i++){
   const x=s*(.012+i*.008);
   (i<10?light:board).box(i<10?ice:red,x,-.097,.038,.0056,.01,.002);
  }
  for(let i=0;i<2;i++)light.box(ice,s*.393,.199+i*.009,.017,.30-i*.05,.003,.002);
 }
 for(const y of [-.123,.038])light.box(ice,0,y,.037,.20,.002,.002);
 // Seven-segment 313 on the amplifier, with no downloaded typeface or texture.
 for(const digit of [-1,0,1]){
  const x=.043*digit;
  if(digit)for(const y of [-.038,-.011,.016])metal.box(chrome,x,y,.039,.026,.003,.002);
  metal.box(chrome,x+(digit?.012:0),-.011,.039,.003,.054,.002);
 }
 for(const [x,y,r] of sterlingSpeakers){
  const n=r>.1?36:r>.04?20:14;
  board.disc(black,x,y,.023,r,.016,n);
  metal.ring(chrome,x,y,.032,r*.989,r*.015,n);
  light.ring(ice,x,y,.033,r*.94,r*.015,n);
  metal.ring(steel,x,y,.033,r*.847,r*.012,n);
  const profile=[new T.Vector2(.692*r,.044),new T.Vector2(.647*r,.043),
   new T.Vector2(.31*r,.035),new T.Vector2(.265*r,.043),new T.Vector2(0,.045)];
  const shell=new T.LatheGeometry(profile,n).rotateX(Math.PI/2);
  const group=r>.1?cones:board;
  group.part(shell,0x404653,x,y,0);
  group.ring(steel,x,y,.044,r*.283,r*.008,n);
  board.part(new T.TorusGeometry(.749*r,.066*r,5,n),0x202226,x,y,.038);
  if(r>.1)for(let k=0;k<10;k++){
   const a=tau*k/10;
   metal.box(chrome,x+.891*r*Math.cos(a),y+.891*r*Math.sin(a),.034,.006,.006,.004);
  }
 }
 board.finish(face,'Sterling | Baffle and amplifier');
 metal.finish(face,'Sterling | Machined trim',.52);
 const lights=light.finish(face,'Sterling | Ice blue light pipes',.15,true);
 const woofers=cones.finish(face,'Sterling | Matched woofer diaphragms');
 return {lights,woofers};
}

export class FleetwoodDisplay{
 readonly root=new T.Group();
 readonly lidPanel=new T.Group();
 readonly silver:boolean;
 private readonly tub=new T.Group();
 readonly audioAnchor=new T.Object3D();
 private readonly stereo?:ReturnType<typeof buildBaffle>;
 private open=0;
 private lastBass=0;
 constructor(body:T.Object3D,lid:T.Object3D,silver:boolean){
  this.silver=silver;
  this.root.name='Fleetwood | Pump rack';body.add(this.root);
  buildRack(this.root,silver);
  this.audioAnchor.position.set(0,.79,silver?-2.15:-2.445);
  this.root.add(this.audioAnchor);
  if(silver){
   this.tub.name='Fleetwood | Sterling trunk well';
   buildSterlingTub(this.tub);body.add(this.tub);
   this.lidPanel.name='Fleetwood | Sterling six-speaker lid';
   const up=new T.Vector3(0,-.108,-1).normalize(),right=new T.Vector3(-1,0,0);
   const local=new T.Matrix4().makeBasis(right,up,right.clone().cross(up)).setPosition(0,.915,-2.11);
   body.updateWorldMatrix(true,false);lid.updateWorldMatrix(true,false);
   local.premultiply(body.matrixWorld).premultiply(lid.matrixWorld.clone().invert());
   local.decompose(this.lidPanel.position,this.lidPanel.quaternion,this.lidPanel.scale);
   lid.add(this.lidPanel);
   this.stereo=buildBaffle(this.lidPanel);
  }
  this.setOpen(0);
 }
 setOpen(t:number){
  this.open=T.MathUtils.clamp(t,0,1);
  this.root.visible=this.open>.015;
  this.tub.visible=this.silver&&this.open>0;
  this.lidPanel.visible=this.silver&&this.root.visible;
  if(!this.root.visible)this.setBass(0);
 }
 setBass(value:number){
  if(!this.stereo)return;
  const level=this.lidPanel.visible&&Number.isFinite(value)?T.MathUtils.clamp(value,-1,1):0;
  if(level===this.lastBass)return;
  this.lastBass=level;
  this.stereo.woofers.position.z=level*.005;
  this.stereo.lights.material.emissiveIntensity=1.25+Math.abs(level)*.9;
 }
 diagnostics(){
  let meshes=0,triangles=0;
  for(const root of [this.root,this.lidPanel,this.tub])root.traverse(o=>{
   if(o instanceof T.Mesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;}
  });
  return {speakerCount:this.silver?6:0,woofers:this.silver?2:0,pumps:3,batteries:4,open:this.open,
   visible:this.root.visible,meshes,triangles,perFrameVertexUpdates:0,bass:this.lastBass};
 }
 dispose(){
  for(const root of [this.root,this.lidPanel,this.tub]){
   root.removeFromParent();root.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose();}});
   root.clear();
  }
 }
}
