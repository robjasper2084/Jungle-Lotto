import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {BikeRider} from './bikeRiderChoice.ts';

// Front and back are a quarter and three quarters of the way around the
// pattern. Keep the seam on the side, clear of the lettering and badge.
function uniformMap(high:boolean){
 if(typeof document==='undefined')return null;
 const sheet=document.createElement('canvas');sheet.width=sheet.height=1024;
 const c=sheet.getContext('2d');if(!c)return null;
 const ink='#081729',navy='#132945',blue='#1464ac',gold='#e0b45c',white='#edf4ff';
 const lime='#d5fa2c',trim=high?lime:blue,reflect='#c0d2d9';
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 const word=(s:string,x:number,y:number,w:number,h:number,color:string)=>{
  c.save();c.fillStyle=color;c.font='900 '+h+'px "Arial Black", Arial, sans-serif';c.textAlign='center';
  c.translate(x,y);c.scale(w/c.measureText(s).width,1);c.fillText(s,0,0);c.restore();
 };
 const badge=(x:number,y:number,size:number)=>{
  c.save();c.translate(x,y);c.scale(size,size);
  c.beginPath();c.moveTo(-1,-.9);c.lineTo(0,-1.13);c.lineTo(1,-.9);
  c.bezierCurveTo(1,.3,.83,.75,0,1.25);c.bezierCurveTo(-.83,.75,-1,.3,-1,-.9);
  c.fillStyle=ink;c.fill();c.lineWidth=.09;c.strokeStyle=gold;c.stroke();c.restore();
  word('DETROIT',x,y-.38*size,size*1.58,.5*size,white);
  word('★',x,y+.69*size,size*1.3,1.27*size,gold);
 };
 // Two-tone motor helmet with reflective striping, rear wordmark and vents.
 rect(0,0,1024,512,high?lime:white);
 rect(0,128,1024,9,navy);rect(0,141,1024,5,gold);rect(0,154,1024,17,blue);
 rect(0,306,1024,99,ink);rect(0,316,1024,4,gold);rect(0,390,1024,8,trim);
 rect(0,434,1024,78,navy);rect(0,445,1024,10,blue);rect(0,467,1024,45,'#080d13');
 word('POLICE',768,282,234,91,ink);word('DETROIT',768,207,134,31,ink);
 word('MOTOR UNIT',768,371,155,39,white);
 for(const side of [0,512,1024])badge(side,347,29);
 for(const x of [185,290,681,818]){
  for(let i=0;i<3;i++)rect(x,88+i*10,37,6,ink);
 }
 for(let i=0;i<4;i++)rect(222+3*i,354+i*12,68-6*i,6,'#40516a');
 // Sewn carrier, shoulder tape, front camera mount and a high-contrast back panel.
 rect(0,512,1024,512,high?lime:navy);
 const panel=(x:number,y:number,w:number,h:number,fill:string)=>{
  rect(x-2,y-2,w+4,h+4,ink);rect(x,y,w,h,fill);
  c.strokeStyle='#9aafc477';c.lineWidth=1.4;c.setLineDash([4,3]);c.strokeRect(x+3,y+3,w-6,h-6);c.setLineDash([]);
 };
 for(const center of [256,768]){
  for(const x of [center-116,center+83]){
   rect(x-5,512,43,392,high?'#a7ba32':ink);rect(x,512,33,392,reflect);rect(x+5,512,23,392,high?'#f1fcfc':'#d5e0eb');
  }
  panel(center-83,641,166,223,high?'#c5e933':'#152e4b');
  for(let y=799;y<853;y+=23)for(let x=center-75;x<center+74;x+=31)panel(x,y,26,14,high?'#98ac23':'#213650');
 }
 rect(0,871,1024,9,ink);rect(0,880,1024,24,reflect);rect(0,904,1024,8,trim);
 rect(0,941,1024,83,ink);rect(0,950,1024,6,'#31435c');
 panel(660,660,216,123,ink);
 word('DETROIT',768,698,130,32,white);word('POLICE',768,759,197,72,white);
 rect(710,769,116,5,trim);badge(307,723,28);
 panel(176,694,82,39,ink);word('POLICE',217,724,72,28,white);
 panel(178,745,74,17,ink);word('DETROIT',215,759,61,15,gold);
 // Dark binding at each armhole meets the existing jacket sleeves.
 for(const center of [0,512,1024]){
  c.beginPath();c.moveTo(center-177,512);c.lineTo(center+177,512);
  c.bezierCurveTo(center+111,640,center+127,744,center,747);
  c.bezierCurveTo(center-127,744,center-111,640,center-177,512);
  c.closePath();c.fillStyle='#141e2a';c.fill();c.strokeStyle=ink;c.lineWidth=5;c.stroke();
 }
 rect(18,20,37,40,'#ffffff');
 const tex=new T.CanvasTexture(sheet);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 tex.name='Detroit motor officer • helmet and vest';return tex;
}

type Section=[y:number,width:number,depth:number,offset?:number];
const white=0xffffff,black=0x10171f;

// Build curved shells in the local space of the animated head and chest.
// Unpainted components use a solid vertex tint and a white texel in the atlas.
function shell(rows:Section[],part:'helmet'|'vest'|'visor'|'trim',color=white){
 const vertices:number[]=[],uv:number[]=[],index:number[]=[],colors:number[]=[];
 const n=part==='trim'?24:48,visor=part==='visor',vest=part==='vest';
 const col=new T.Color(color);
 for(let i=0;i<rows.length;i++){
  const [y,w,d,z=0]=rows[i];
  const t=(y-rows[0][0])/(rows[rows.length-1][0]-rows[0][0]);
  for(let j=0;j<=n;j++){
   const u=j/n,a=visor?(u-.5)*2.94:(u-.25)*Math.PI*2;
   const s=Math.sin(a),c=Math.cos(a);
   const lift=visor?s*s*(.048-.062*t):0;
   vertices.push(w*s*(vest?1+.24*c*c:1),y+lift,z+d*c*(vest?1+.34*s*s:1));
   if(part==='trim')uv.push(.035,.96);
   else uv.push(u,(vest?0:.5)+.006+t*.488);
   const shade=visor?(.32+1.5*Math.sin(t*Math.PI)**2):1;
   colors.push(col.r*shade,col.g*shade,col.b*shade);
   if(i&&j){const k=i*(n+1)+j;index.push(k-n-2,k-n-1,k,k-n-2,k,k-1);}
  }
 }
 const g=new T.BufferGeometry();g.setIndex(index);g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.computeVertexNormals();return g;
}

function detail(g:T.BufferGeometry,color:number,x:number,y:number,z:number){
 const c=new T.Color(color),count=g.attributes.position.count;
 const rgb=new T.BufferAttribute(new Float32Array(3*count),3);
 for(let i=0;i<count;i++){
  rgb.setXYZ(i,c.r,c.g,c.b);g.attributes.uv.setXY(i,.035,.96);
 }
 g.setAttribute('color',rgb);g.translate(x,y,z);return g;
}
function combine(gs:T.BufferGeometry[]){
 const result=mergeGeometries(gs);for(const g of gs)g.dispose();return result;
}
function helmetGeometry(){
 const pieces=[
  shell([[-.188,.108,.142,.033],[-.175,.133,.171,.034],[-.121,.155,.194,.026],
   [-.089,.165,.198,.022],[-.025,.174,.193,.011],[.058,.169,.191],[.095,.159,.176],
   [.13,.138,.154,-.004],[.156,.109,.122,-.008],[.178,.07,.08,-.009],[.19,.029,.038,-.01],[.192,0,0]],'helmet'),
  shell([[-.186,.075,.105,.045],[-.183,.117,.155,.033],[-.171,.136,.175,.033]],'trim',black),
  shell([[-.341,.107,.11,-.025],[-.28,.133,.125],[-.175,.112,.115],[-.115,.124,.129]],'trim',0x172431)
 ];
 for(const side of [-1,1]){
  for(const [radius,x,tint] of [[.03,.174,black],[.021,.182,0x5a7089],[.011,.185,0x0b1729]]){
   pieces.push(detail(new T.CylinderGeometry(radius,radius,.01,24).rotateZ(Math.PI/2),tint,side*x,.018,.025));
  }
 }
 return combine(pieces);
}
function vestGeometry(){
 const pieces=[
  shell([[-.182,.216,.177],[-.16,.26,.211],[-.087,.261,.206],[.025,.27,.226,.007],
   [.14,.276,.23,.008],[.24,.244,.223,.007],[.32,.219,.203,.003],[.374,.179,.155,.01],
   [.395,.146,.134,.021]],'vest'),
  shell([[.31,.153,.153,.035],[.365,.195,.155,.035],[.395,.192,.151,.033],[.412,.171,.137,.03],[.415,.086,.075,.03]],'trim',0x111d2a)
 ];
 // Raised body camera, lens, status lamp and push-to-talk microphone.
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number)=>{
  pieces.push(detail(new T.BoxGeometry(w,h,d),tint,x,y,z));
 };
 box(0,.128,.239,.069,.094,.024,black);
 box(0,.118,.253,.054,.057,.008,0x263441);
 pieces.push(detail(new T.CylinderGeometry(.018,.018,.012,20).rotateX(Math.PI/2),0x070b11,0,.14,.26));
 pieces.push(detail(new T.CylinderGeometry(.011,.011,.014,20).rotateX(Math.PI/2),0x31506d,0,.14,.262));
 box(-.018,.165,.252,.009,.005,.006,0xbd422b);
 box(-.176,.208,.186,.068,.088,.047,black);
 for(let j=0;j<5;j++)box(-.176,.188+j*.01,.211,.047,.005,.005,0x415066);
 return combine(pieces);
}

/** Reversible, per-instance equipment. No changes to the shared GLB, IK
 * chain, animations or materials owned by another player. */
export function fitBikeRider(root:T.Object3D,rider:BikeRider){
 const hero=root.getObjectByName('HeroRoot');
 const head=hero?.getObjectByName('Head'),chest=hero?.getObjectByName('Chest');
 if(rider==='hero'||!hero||!head||!chest)return {dispose(){},setFirstPerson(_first:boolean){}};
 const high=rider==='hi-vis',map=uniformMap(high);
 const helmet=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.31,metalness:.15});
 const vest=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.87});
 const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:.17,metalness:.48});
 const shellMesh=new T.Mesh(helmetGeometry(),helmet);
 shellMesh.name='DPD motor helmet';shellMesh.position.set(0,.383,.026);shellMesh.rotation.x=-.145;
 const visor=new T.Mesh(shell([[-.088,.151,.195,.026],[-.077,.164,.203,.026],[-.022,.179,.207,.018],
  [.028,.179,.202,.012],[.064,.173,.198,.006],[.074,.162,.185,.006]],'visor',0x173753),glass);
 visor.name='Smoke shield';shellMesh.add(visor);head.add(shellMesh);
 const carrier=new T.Mesh(vestGeometry(),vest);carrier.name=high?'DPD high-visibility vest':'DPD patrol vest';chest.add(carrier);
 for(const mesh of [carrier,shellMesh,visor])mesh.castShadow=mesh.receiveShadow=true;
 const uniformTint=new T.Color(.53,.94,1.62);
 // The head primitive includes both shoulder seams. Keep the jacket vertices
 // on their original skin, tucking the rear hair and face inside the collar.
 const source=hero.getObjectByName('Hero_Head');
 let yoke:T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>|undefined;
 if(source instanceof T.SkinnedMesh&&source.geometry.index&&source.material instanceof T.MeshStandardMaterial){
  const collar=source.clone(false) as T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;
  collar.name='DPD jacket yoke';collar.geometry=source.geometry.clone();
  const index=source.geometry.index,position=collar.geometry.attributes.position,keep:number[]=[];
  for(let i=0;i<index.count;i+=3){
   const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
   // Only the side panels are exposed between the vest and sleeves.
   const outer=Math.max(Math.abs(position.getX(a)),Math.abs(position.getX(b)),Math.abs(position.getX(c)));
   if(outer>.163&&Math.min(position.getY(a),position.getY(b),position.getY(c))<1.743)keep.push(a,b,c);
  }
  for(let i=0;i<position.count;i++){
   const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
   const tuck=1-T.MathUtils.smoothstep(Math.abs(x),.182,.223);
   const inward=tuck*T.MathUtils.smoothstep(y,1.612,1.684);
   position.setX(i,x*(1-.62*inward));
   position.setY(i,y-.078*inward);
   if(z<-.258)position.setZ(i,T.MathUtils.lerp(z,-.198,tuck));
   if(z>-.115)position.setZ(i,T.MathUtils.lerp(z,-.121,tuck));
  }
  collar.geometry.setIndex(keep);
  collar.material=source.material.clone();collar.material.color.multiply(uniformTint);
  collar.visible=true;source.parent!.add(collar);yoke=collar;
 }
 const originals=new Map<T.Mesh,T.MeshStandardMaterial>();
 const hidden:T.Object3D[]=[];
 root.traverse(o=>{
  if(o.name==='Hero_Head'||o.name==='Hero_Dreadlocks'){o.visible=false;hidden.push(o);}
  if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return;
  const name=o.material.name,arm=o.name==='Hero_Arms'||o.name==='Hero_UpperArms';
  if(!arm&&o.name!=='Hero_Body'&&!name.startsWith('FPV '))return;
  originals.set(o,o.material);
  const fabric=o.material=o.material.clone();
  if(name.startsWith('FPV '))fabric.color.set(name.includes('skin')?0x17202a:0x182d45);
  else{
   fabric.color.multiply(uniformTint);
   if(o.name==='Hero_Arms')fabric.vertexColors=!!o.geometry.getAttribute('color');
  }
 });
 let disposed=false;
 return {
  setFirstPerson(first:boolean){
   if(disposed)return;
   shellMesh.visible=carrier.visible=!first;if(yoke)yoke.visible=!first;
   for(const part of hidden)part.visible=false;
  },
  dispose(){
   if(disposed)return;disposed=true;
   for(const part of hidden)part.visible=true;
   for(const [mesh,material] of originals){if(!Array.isArray(mesh.material))mesh.material.dispose();mesh.material=material;}
   if(yoke){yoke.removeFromParent();yoke.geometry.dispose();yoke.material.dispose();}
   shellMesh.removeFromParent();carrier.removeFromParent();
   for(const mesh of [shellMesh,visor,carrier]){mesh.geometry.dispose();mesh.material.dispose();}
   map?.dispose();
  }
 };
}
