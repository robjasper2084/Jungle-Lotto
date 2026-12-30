import * as T from 'three';
import {districts} from './detroitGround.ts';

// City of Detroit building 38145, parcel 15000012-3. The Jefferson frontage
// is the short northern edge of this tapered footprint. Keep the shared wall
// with 38198 and the district collider in the same place.
export const SERENGETI_ID='detroit-38145';
const ring=districts.buildings.find(b=>b.id===SERENGETI_ID)!;
const [west,east]=ring.points.slice(4,6);
const width=Math.hypot(east[0]-west[0],east[1]-west[1]);
const yaw=Math.atan2(west[1]-east[1],east[0]-west[0]);
const sx=Math.sin(yaw),cz=Math.cos(yaw);
export const SERENGETI_DOOR={x:(west[0]+east[0])/2,z:(west[1]+east[1])/2};
export const SERENGETI_ARRIVAL={x:SERENGETI_DOOR.x-10*sx,z:SERENGETI_DOOR.z-10*cz,yaw};
export function nearSerengeti(x:number,z:number){
 const dx=x-SERENGETI_DOOR.x,dz=z-SERENGETI_DOOR.z;
 return dx*dx+dz*dz<=4.2**2 && dx*sx+dz*cz<=0;
}

function paint(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');
 canvas.width=w;canvas.height=h;
 const c=canvas.getContext('2d');
 if(!c)return null;
 draw(c);
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=4;
 return texture;
}

function brickTile(){
 const tex=paint(512,512,c=>{
  let seed=6470;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  c.fillStyle='#9f7758';c.fillRect(0,0,512,512);
  for(let j=0;j<32;j++)for(let i=-1;i<8;i++){
   const x=64*i+32*(j%2),y=16*j;
   c.fillStyle=['#b98051','#cd9664','#d29e73','#c38e5e','#cb976b'][Math.floor(rand()*5)];
   c.fillRect(x,y,62.5,14.8);
   c.fillStyle='#ffe9bd55';c.fillRect(x,y,62,1.5);
   c.fillStyle='#61352038';c.fillRect(x,y+13,62,2);
   for(let k=0;k<24;k++)c.fillRect(x+rand()*60,y+rand()*14,rand()*5,.7);
  }
 });
 if(tex)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 return tex;
}

// A single atlas for backlit glass, art, brass lettering and roundels. The
// displays are painted in perspective behind separate metal glazing bars.
const atlasHeight=1792;
function shopAtlas(){
 return paint(1536,atlasHeight,c=>{
  c.fillStyle='#0c2124';c.fillRect(0,0,1536,1024);
  for(let i=0;i<2;i++){
   c.save();c.translate(i*768,0);
   const room=c.createLinearGradient(0,0,0,640);
   ['#122634','#553721','#d59557','#d8a46c','#312221'].forEach((color,j)=>room.addColorStop(j/4,color));
   c.fillStyle=room;c.fillRect(0,0,768,640);
   c.fillStyle='#d7ab7b';c.fillRect(0,468,768,172);
   c.fillStyle='#49382a';c.fillRect(169,148,430,320);
   for(let j=-2;j<=2;j++){
    c.strokeStyle='#533921';c.lineWidth=6;
    c.beginPath();c.moveTo(384+j*60,468);c.lineTo(384+j*190,640);c.stroke();
    c.fillStyle='#1b242a';c.fillRect(185+(j+2)*82,190,77,200);
    c.fillStyle=['#b65025','#168088','#ce8131','#89261f','#2f6564'][(j+2+i)%5];
    c.fillRect(190+(j+2)*82,195,67,190);
    c.fillStyle='#fcd282';c.beginPath();c.arc(223+(j+2)*82,245+16*Math.cos(j*2),25,0,2*Math.PI);c.fill();
    c.fillStyle='#251c21';c.beginPath();c.ellipse(226+(j+2)*82,343,25,55,j*.1,0,2*Math.PI);c.fill();
   }
   for(const x of [115,353,624]){
    c.fillStyle='#211d17';c.fillRect(x,0,4,120);
    c.fillStyle='#ffedd1';c.shadowColor='#ffb558';c.shadowBlur=23;
    c.beginPath();c.ellipse(x,120,52,11,0,0,2*Math.PI);c.fill();c.shadowBlur=0;
   }
   const p=i?585:170;
   c.fillStyle='#523022';c.fillRect(p-65,379,130,155);
   c.fillStyle='#f4c890';c.fillRect(p-65,379,130,12);
   c.strokeStyle='#e89843';c.lineWidth=18;
   for(const a of [-.4,.4]){c.beginPath();c.ellipse(p,301,40,80,a,0,2*Math.PI);c.stroke();}
   const shine=c.createLinearGradient(0,0,768,110);
   shine.addColorStop(0,'#153c5180');shine.addColorStop(.28,'#bed9e544');
   shine.addColorStop(.29,'#456c802a');shine.addColorStop(.95,'#0d324775');
   c.fillStyle=shine;c.fillRect(0,0,768,640);c.restore();
  }
  c.fillStyle='#081e20';c.fillRect(0,640,1536,384);
  c.strokeStyle='#dba452';c.lineWidth=6;c.strokeRect(12,655,998,350);
  c.strokeStyle='#ffd893';c.lineWidth=2;c.strokeRect(25,667,972,326);
  c.fillStyle='#ffe2a2';c.textAlign='center';c.textBaseline='middle';
  // Keep the name legible in embedded webviews without installed fonts.
  const letters:Record<string,string>={
   S:'M58 17 C42 -8 3 -3 4 24 C6 52 60 42 58 75 C57 104 18 106 1 82',
   E:'M60 0 H3 V100 H60 M3 48 H50',R:'M2 100 V0 H30 Q60 0 60 26 Q60 52 30 52 H3 M31 52 L62 100',
   N:'M2 100 V0 L58 100 V0',G:'M59 15 Q51 0 30 0 Q1 0 1 50 Q1 100 32 100 Q50 100 58 90 V55 H34',
   T:'M0 0 H60 M30 0 V100',I:'M8 0 H52 M30 0 V100 M8 100 H52',A:'M0 100 L30 0 L60 100 M11 68 H49',L:'M3 0 V100 H60',
  };
  function label(word:string,x:number,y:number,size:number,maxWidth:number,step:number){
   c.font='bold '+size+'px Georgia, serif';
   if(c.measureText(word).width>0){c.fillText(word,x,y,maxWidth);return;}
   const chars=word.replaceAll(' ','').toUpperCase();
   c.save();c.translate(x,y);c.scale(size/155,size/155);c.lineWidth=12;c.lineJoin='round';
   for(let j=0;j<chars.length;j++){
    c.save();c.translate((j-(chars.length-1)/2)*step-30,-50);
    c.stroke(new Path2D(letters[chars[j]]));c.restore();
   }
   c.restore();
  }
  label('Serengeti',512,782,174,905,89);
  label('G a l l e r i e s',512,927,90,850,143);
  c.clearRect(1024,642,512,382);
  for(let i=0;i<2;i++){
   const x=1152+i*256;
   c.lineWidth=10;c.beginPath();c.arc(x,830,112,0,Math.PI*2);
   c.save();c.fillStyle='#0c2124';c.fill();c.restore();c.stroke();
   label(i?'G':'S',x,830,156,200,100);
  }
  // Paired courtyard murals. The first panel faces the sunset across the
  // savanna and the second looks toward Detroit from the river.
  for(let k=0;k<2;k++){
   c.save();c.translate(0,1024+k*384);
   c.beginPath();c.rect(0,0,1536,384);c.clip();
   const sky=c.createLinearGradient(0,0,0,350);
   sky.addColorStop(0,k?'#112a4b':'#b33825');sky.addColorStop(1,k?'#36958b':'#fba436');
   c.fillStyle=sky;c.fillRect(0,0,1536,384);
   const sun=k?405:1055;
   c.fillStyle='#ffdc84';c.beginPath();c.arc(sun,173,120,0,Math.PI*2);c.fill();
   c.strokeStyle='#ffd484';c.lineWidth=3;
   for(const r of [138,151,167]){c.beginPath();c.arc(sun,173,r,0,Math.PI*2);c.stroke();}
   for(let j=0;j<3;j++){
    c.fillStyle=(k?['#597186','#234a62','#142f47']:['#ac4930','#6c2730','#22283d'])[j];
    c.beginPath();c.moveTo(0,384);
    for(let x=0;x<1570;x+=25)c.lineTo(x,214+j*46+31*Math.sin(x/145+j)+16*Math.cos(x/68+j));
    c.lineTo(1570,384);c.fill();
   }
   if(k){
    for(let i=0;i<23;i++){
     const x=609+i*41,y=140+Math.cos(i*2.3)*62;
     c.fillStyle='#10253c';c.fillRect(x,y,37,301-y);
     c.fillStyle='#fbaa55';
     for(let j=0;j<4;j++)c.fillRect(x+5,y+11+j*16,22,3);
    }
    c.fillStyle='#178790';c.fillRect(0,301,1536,83);
    for(let j=0;j<55;j++){
     c.fillStyle=j%3?'#235470':'#fcc171';c.fillRect((j*877)%1536,306+(j*41)%72,20+(j*57)%120,4);
    }
   }else{
    c.fillStyle='#15222b';
    c.fill(new Path2D('M335 361L369 214L204 142L244 142L369 190L305 107L326 107L393 188L501 120L526 119L412 213L420 361Z'));
    for(let i=0;i<15;i++){
     c.beginPath();c.ellipse(110+40*i,109+39*Math.cos(i*.41),72,28+i%4*4,0,0,2*Math.PI);c.fill();
    }
   }
   c.strokeStyle='#15222b';c.lineWidth=6;
   for(let i=0;i<6;i++){
    const x=(k?76:910)+i*73,y=74+25*Math.sin(2*i);
    c.beginPath();c.moveTo(x-25,y);c.quadraticCurveTo(x-9,y,x,y+13);c.quadraticCurveTo(x+9,y,x+25,y-3);c.stroke();
   }
   c.strokeStyle='#f4c372';c.lineWidth=6;c.strokeRect(11,11,1514,362);c.restore();
  }
 });
}

type Vertex=[number,number,number];
type Quad=(tint:number,a:Vertex,b:Vertex,c:Vertex,d:Vertex)=>void;
// All three roofs use one detail generator. The input plan uses local (x,-z)
// coordinates to match the district's extrusion and triangulation convention.
export function appendRoofDetails(plan:T.Vector2[],height:number,emit:Quad,frontIndex=3){
 const left=plan[frontIndex],right=plan[frontIndex+1];
 const edge=left.clone().sub(right).normalize();
 const center=left.clone().add(right).multiplyScalar(.5);
 const depth=plan[0].distanceTo(plan[plan.length-1])>30?43:24;
 const steel=0x747e80,iron=0x242e33;
 function slab(origin:T.Vector2,axis:T.Vector2,x:number,v:number,w:number,d:number,y:number,h:number,tint:number){
  const at=(a:number,b:number,t:number):Vertex=>[
   origin.x+(x+a*w)*axis.x-(v+b*d)*axis.y,height+y+t*h,
   -origin.y-(x+a*w)*axis.y-(v+b*d)*axis.x];
  const a=at(-.5,-.5,1),b=at(.5,-.5,1),c=at(.5,.5,1),e=at(-.5,.5,1);
  emit(tint,a,b,c,e);
  if(!h)return;
  const aa=at(-.5,-.5,0),bb=at(.5,-.5,0),cc=at(.5,.5,0),ee=at(-.5,.5,0);
  emit(tint,aa,bb,b,a);emit(tint,bb,cc,c,b);emit(tint,cc,ee,e,c);emit(tint,ee,aa,a,e);
 }
 // Narrow coping is set inside the parcel, even where roofs share an edge.
 for(let i=0;i<plan.length;i++){
  const a=plan[i],b=plan[(i+1)%plan.length],direction=a.clone().sub(b).normalize();
  const middle=a.clone().add(b).multiplyScalar(.5);
  slab(middle,direction,0,.089,a.distanceTo(b),.165,0,.098,0x565f60);
 }
 const unit=(x:number,v:number,w:number,d:number,y:number,h:number,tint:number)=>slab(center,edge,x,v,w,d,y,h,tint);
 for(let k=-2;k<=2;k++)unit(k*1.62,depth/2,.023,depth-1,.012,0,iron);
 for(const v of depth>30?[12,32]:[13]){
  const x=v===32?-1.55:1.1;
  unit(x,v,2.92,2,.018,0,iron);
  unit(x,v,2.52,1.62,0,.16,0x455258);
  unit(x,v,2.28,1.4,.16,.58,steel);
  unit(x,v,2.4,1.53,.74,.074,0xaeb7b5);
  for(let j=0;j<5;j++)unit(x,v-.711,2.12,.03,.21+.098*j,.044,iron);
  for(const f of [-.56,.56]){
   const fan=(a:number,r:number):Vertex=>[center.x+(x+f)*edge.x-v*edge.y+Math.cos(a)*r,
    height+.821,-center.y-(x+f)*edge.y-v*edge.x-Math.sin(a)*r];
   for(let j=0;j<8;j++){
    const a=Math.PI*j/4;
    emit(iron,fan(a,.44),fan(a+Math.PI/4,.44),fan(a+Math.PI/4,.09),fan(a,.09));
   }
   for(let j=-2;j<=2;j++)unit(x+f+j*.141,v,.024,.82-j*j*.057,.831,0,steel);
  }
  unit(x-2.58,v-1,1.12,1.12,0,.22,iron);
  unit(x-2.58,v-1,.86,.86,.22,.23,steel);unit(x-2.58,v-1,1.02,1.02,.45,.085,0xb6bcba);
 }
}

type Leaf={pivot:number;side:number;start:number;end:number};
type Controller=(amount:number)=>void;
const controllers=new WeakMap<T.Object3D,Controller>();
/** Root may be the gallery itself or its containing Jefferson block. */
export function setSerengetiDoors(root:T.Group,amount:number):void{
 let set=controllers.get(root);
 if(!set){
  root.traverse(child=>{set??=controllers.get(child);});
  if(!set)return;
  controllers.set(root,set);
 }
 set(Number.isFinite(amount)?Math.max(0,Math.min(1,amount)):0);
}
function registerDoors(root:T.Group,trim:T.BufferGeometry,leaves:Leaf[]){
 const pos=trim.attributes.position as T.BufferAttribute,norm=trim.attributes.normal as T.BufferAttribute;
 const parts=leaves.map(leaf=>({
  ...leaf,points:pos.array.slice(leaf.start,leaf.end),normals:norm.array.slice(leaf.start,leaf.end),
 }));
 pos.setUsage(T.DynamicDrawUsage);norm.setUsage(T.DynamicDrawUsage);
 let previous=0;
 controllers.set(root,amount=>{
  if(previous===amount)return;
  previous=amount;
  const co=Math.cos(amount*Math.PI/2),si=Math.sin(amount*Math.PI/2);
  pos.clearUpdateRanges();norm.clearUpdateRanges();
  for(const {pivot,side,start,end,points,normals} of parts){
   pos.addUpdateRange(start,end-start);norm.addUpdateRange(start,end-start);
   if(amount===0){
    pos.array.set(points,start);norm.array.set(normals,start);
    continue;
   }
   const sin=-side*si;
   for(let j=0;j<points.length;j+=3){
    const x=points[j]-pivot,z=points[j+2]-.063;
    pos.array[start+j]=pivot+co*x+sin*z;
    pos.array[start+j+2]=.063-sin*x+co*z;
    norm.array[start+j]=co*normals[j]+sin*normals[j+2];
    norm.array[start+j+2]=-sin*normals[j]+co*normals[j+2];
   }
  }
  pos.needsUpdate=true;norm.needsUpdate=true;
 });
}

export function createSerengetiExterior(baseHeight:number):T.Group{
 const root=new T.Group();
 root.name='Serengeti Galleries · 6470 East Jefferson';
 root.position.set(SERENGETI_DOOR.x,baseHeight,SERENGETI_DOOR.z);
 root.rotation.y=yaw+Math.PI;

 // Extrude the actual irregular plan. Re-tile side faces in metres to give
 // continuous brick courses even on short segments and oblique walls.
 const plan=ring.points.slice(0,-1).map(([x,z])=>{
  const dx=x-SERENGETI_DOOR.x,dz=z-SERENGETI_DOOR.z;
  return new T.Vector2(-cz*dx+sx*dz,sx*dx+cz*dz);
 });
 const shape=new T.Shape(plan);
 const extrusion=new T.ExtrudeGeometry(shape,{depth:ring.height+.08,bevelEnabled:false});
 extrusion.rotateX(-Math.PI/2);extrusion.translate(0,-.08,0);
 // Replace only the surveyed street edge, preserving the upper wall and
 // the brick pier between the double doors. The gaps are real, not alpha masks.
 const vertices:number[]=[];
 for(let i=0;i<extrusion.attributes.position.count;i++){
  if(extrusion.attributes.normal.getZ(i)>.99999)continue;
  const p=extrusion.attributes.position;
  vertices.push(p.getX(i),p.getY(i),p.getZ(i));
 }
 extrusion.dispose();
 const half=width/2;
 for(const [l,r,b,t] of [[-half,half,2.15,ring.height],[-half,-1.76,-.08,2.15],[-.44,.44,-.08,2.15],[1.76,half,-.08,2.15]]){
  vertices.push(l,b,0,r,b,0,r,t,0,l,b,0,r,t,0,l,t,0);
 }
 const shell=new T.BufferGeometry();
 shell.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 shell.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(vertices.length*2/3),2));
 shell.computeVertexNormals();
 const {position,normal,uv}=shell.attributes;
 const colors=[];
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),z=position.getZ(i),ny=normal.getY(i);
  const shade=normal.getZ(i)>.98?1:.74;
  if(Math.abs(ny)>.8){colors.push(.15,.31,.7);uv.setXY(i,.16,.14);}
  else{colors.push(shade,shade,shade);uv.setXY(i,(x*normal.getZ(i)-z*normal.getX(i))/2.16,position.getY(i)/2.4);}
 }
 shell.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const masonry=new T.Mesh(shell,new T.MeshStandardMaterial({map:brickTile(),vertexColors:true,roughness:.94}));
 masonry.name='Serengeti · mapped masonry';masonry.receiveShadow=true;root.add(masonry);

 // Non-indexed, flat-shaded batches avoid hundreds of individual draws.
 const positions:number[]=[],tints:number[]=[],glazing:number[]=[],texcoords:number[]=[];
 const color=new T.Color();
 type P=[number,number,number];
 function quad(tint:number,a:P,b:P,c:P,d:P){
  color.setHex(tint);
  for(const p of [a,b,c,a,c,d]){positions.push(...p);tints.push(color.r,color.g,color.b);}
 }
 function block(tint:number,x:number,y:number,w:number,h:number,z:number,back=0){
  const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2;
  quad(tint,[l,b,z],[r,b,z],[r,t,z],[l,t,z]);
  // Fine brass inlays are flush with each door leaf.
  if(tint===0xd9a450&&z-back<.024)return;
  quad(tint,[l,t,z],[r,t,z],[r,t,back],[l,t,back]);
  quad(tint,[l,b,back],[r,b,back],[r,b,z],[l,b,z]);
  quad(tint,[l,b,back],[l,b,z],[l,t,z],[l,t,back]);
  quad(tint,[r,b,z],[r,b,back],[r,t,back],[r,t,z]);
 }
 function panel(x:number,b:number,w:number,h:number,z:number,u:number,v:number,du:number,dv:number){
  for(const [s,t] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
   glazing.push(x+(s-.5)*w,b+h*t,z);texcoords.push((u+s*du)/1536,1-(v+(1-t)*dv)/atlasHeight);
  }
 }
 const stone=0xe7ca9d,shade=0x996946,light=0xf4ddb7,metal=0x11292b,gold=0xd9a450;
 const leaves:Leaf[]=[];
 // Step-free vestibule. Side walls and illuminated canvases remain visible
 // as the viewpoint moves past the threshold into the larger interior.
 quad(0xad7a53,[-4.1,.072,.02],[4.1,.072,.02],[4.1,.072,-5.7],[-4.1,.072,-5.7]);
 quad(0x673e27,[-4.1,3,-5.7],[4.1,3,-5.7],[4.1,3,.02],[-4.1,3,.02]);
 quad(0xb08b67,[-4.1,0,-5.7],[4.1,0,-5.7],[4.1,3,-5.7],[-4.1,3,-5.7]);
 for(const [x,u,v] of [[-3,275,1032],[-1.5,925,1032],[0,236,1416],[1.5,826,1416],[3,1240,1416]]){
  block(metal,x,1.52,1.36,1.93,-5.59,-5.69);
  panel(x,.635,1.22,1.78,-5.57,u,v,252,368);
  panel(x,2.67,.6,.09,-4.38,1038,115,79,10);
  for(const z of [-1.9,-4.4])quad(0x785038,[x-.01,.074,z],[x+.01,.074,z],[x+.01,.074,z-1.26],[x-.01,.074,z-1.26]);
 }
 for(const s of [-1,1]){
  const wall=4.1*s;
  const a=s===1?-5.7:0,b=s===1?0:-5.7;
  quad(0x8f5742,[wall,0,a],[wall,0,b],[wall,3,b],[wall,3,a]);
  block(0x6b4330,s*2.4,.52,.55,.94,-2.1,-2.7);
  block(stone,s*2.4,1.02,.62,.1,-2.07,-2.73);
  block(gold,s*2.4,1.43,.18,.72,-2.26,-2.52);
  for(const x of [.44,1.76])block(metal,s*x,1.11,.04,2.1,.064,-.14);
  block(stone,s*(half+1.76)/2,.24,half-1.76,.48,.045);
 }
 block(stone,0,.24,.88,.48,.045);
 // Limestone string courses, raised piers, dentils, and parapet.
 for(const [y,h,z,tint] of [[3.65,.15,.13,shade],[3.79,.17,.18,light],
  [3.92,.07,.12,stone],[6.05,.09,.1,stone],[6.25,.13,.19,light],[6.36,.08,.12,shade],[6.77,.1,.14,stone]]){
  block(tint,0,y,width,h,z);
 }
 for(let i=-24;i<=24;i++)block(stone,i*.232,6.15,.12,.12,.145);
 for(let i=-15;i<=15;i++){
  const x=i*.22;
  quad(stone,[x-.028,6.4,.065],[x+.028,6.4,.065],[x+.028,6.72,.065],[x-.028,6.72,.065]);
 }
 for(const x of [-5.55,-3.58,-.23,.23,3.58,5.55]){
  block(0xc39164,x,4.98,.28,2.02,.075);
  for(const y of [4.01,5.94])block(stone,x,y,.34,.1,.12);
 }
 for(const side of [-1,1]){
  block(stone,side*4.57,6.56,2.18,.33,.07);
  for(const x of [side*3.49,side*(half-.13)]){
   block(light,x,6.63,.2,.45,.12);block(gold,x,6.9,.11,.11,.08);
  }
  for(const [x,w] of [[side*1.91,2.43],[side*4.57,1.04]]){
   block(shade,x,5.68,w+.22,.2,.09);
   block(stone,x,5.75,w+.3,.12,.145);
   block(light,x,4.02,w+.2,.08,.13);
   block(metal,x,4.87,w,1.64,.04);
   block(x<0?0x254444:0x294350,x,4.87,w-.095,1.54,.046,.04);
   block(0x3f5d66,x,5.28,w-.1,.7,.053,.046);
   block(metal,x,4.91,w,.055,.081,.05);
   if(w>2)for(const s of [-1,1])block(metal,x+s*.61,4.87,.052,1.64,.08,.04);
  }
 }
 block(stone,0,6.56,.72,.36,.11);
 // Arched fanlights and individual radial voussoirs above the two entrances.
 function arch(x:number,w:number,y:number,rise:number){
  const n=16;
  function point(i:number,r:number,z:number):P{
   const a=(i/n-.5)*2;
   return [x+a*(w/2+r*.35),y+rise*(1-a*a)+r,z];
  }
  for(let i=0;i<n;i++){
   quad(metal,point(i,0,.07),point(i+1,0,.07),point(i+1,.06,.07),point(i,.06,.07));
   quad(i%2?stone:light,point(i+.04,.06,.09),point(i+.96,.06,.09),point(i+.96,.3,.09),point(i+.04,.3,.09));
   const a=point(i,0,.051),b=point(i+1,0,.051);
   quad(0x274144,[a[0],y-.02,.051],[b[0],y-.02,.051],b,a);
  }
 }
 for(const s of [-1,1]){
  const center=s*2.02,outer=s*4.53;
  block(metal,s*2.68,1.52,1.84,2.22,.024);
  panel(s*2.665,.45,1.81,2.15,.035,s<0?3:1089,5,442,630);
  panel(s*1.1,2.15,1.32,.45,.035,s<0?445:771,5,318,132);
  arch(center,3.18,2.6,.26);
  block(metal,center,2.54,3.16,.07,.069);
  block(metal,center,2.18,3.16,.055,.069);
  block(metal,s*2.68,.45,1.84,.075,.069);
  for(const offset of [.39,1.58])block(metal,center+s*offset,1.55,.054,2.2,.08);
  for(let j=0;j<7;j++){
   const y=.62+j*.287;
   for(const x of s===1?[3.83,5.49,0]:[-3.83,-5.49]){
    const r=x===0?.4:.22;
    quad(shade,[x-r,y-.014,.055],[x+r,y-.014,.055],[x+r,y+.014,.055],[x-r,y+.014,.055]);
   }
  }
  block(metal,outer,1.01,1.19,2.02,.045);
  arch(outer,1.2,2,.17);
  block(0x592f20,outer,1.06,1.09,1.75,.052);
  for(const [x,w] of [[s*1.1,1.31],[outer,1.16]]){
   const main=Math.abs(x)<2;
   if(!main){
    block(metal,x,.255,w,.51,.083);
    block(metal,x,1.055,.065,2.11,.09);
   }
   for(const f of [-1,1]){
    const leaf=x+f*w*.25,start=positions.length;
    if(main){
     const l=leaf-w*.25,r=leaf+w*.25;
     block(metal,leaf,1.095,w*.5,2.1,.082,.043);
     quad(metal,[r,.045,.043],[l,.045,.043],[l,2.145,.043],[r,2.145,.043]);
     quad(0x496264,[l+.041,.54,.084],[r-.041,.54,.084],[r-.041,2,.084],[l+.041,2,.084]);
     quad(0x6a8082,[l+.041,1.51,.087],[r-.041,1.86,.087],[r-.041,2,.087],[l+.041,2,.087]);
    }
    for(const [y,h] of [[.13,.17],[.35,.18],[1.27,1.46]]){
     const a=w*.5-.085;
     for(const k of [-1,1]){
      block(gold,leaf+k*a/2,y,.016,h,.101,.084);
      block(gold,leaf,y+k*h/2,a,.016,.102,.085);
     }
    }
    block(gold,x+f*.093,1.1,.025,.34,.14,.1);
    if(main)leaves.push({pivot:x+f*w/2,side:f,start,end:positions.length});
   }
  }
  panel(outer,2.78,.65,.65,.095,s<0?1026:1282,704,252,252);
  for(const x of [s*1.99,s*5.2]){
   const y=Math.abs(x)>4?2.12:3.38;
   block(metal,x,y,.15,.25,.146);block(0xffda95,x,y,.117,.16,.16,.14);
  }
 }
 block(metal,0,3.32,3.39,1.02,.21);
 panel(0,2.83,3.31,.98,.224,2,642,1020,378);
 quad(metal,[-1.64,2.82,.212],[0,2.59,.212],[1.64,2.82,.212],[0,2.86,.212]);
 quad(gold,[-1.64,2.82,.216],[0,2.59,.216],[0,2.618,.216],[-1.64,2.849,.216]);
 quad(gold,[0,2.59,.216],[1.64,2.82,.216],[1.64,2.849,.216],[0,2.618,.216]);
 appendRoofDetails(plan,ring.height,quad,4);
 for(const edge of [0,1,5]){
  const a=plan[(edge+1)%plan.length],b=plan[edge],length=a.distanceTo(b);
  const dx=(b.x-a.x)/length,dz=(a.y-b.y)/length;
  function at(x:number,y:number,z:number):P{return [a.x+dx*x-dz*z,y,-a.y+dz*x+dx*z];}
  function tile(x:number,y:number,w:number,h:number,z:number,tint:number){
   quad(tint,at(x-w/2,y-h/2,z),at(x+w/2,y-h/2,z),at(x+w/2,y+h/2,z),at(x-w/2,y+h/2,z));
  }
  function windowBay(x:number,y:number,w:number,h:number){
   tile(x,y,w+.18,h+.17,.042,metal);
   tile(x,y,w,h,.052,0x324b53);tile(x,y+h*.25,w,h*.46,.059,0x68818a);
   tile(x,y,w,.061,.078,metal);tile(x,y,.06,h,.072,metal);
   tile(x,y+h/2+.16,w+.34,.14,.088,stone);
   tile(x,y-h/2-.13,w+.3,.11,.085,stone);
  }
  tile(length/2,6.52,length,.16,.033,stone);
  if(edge!==0)tile(length/2,.24,length,.41,.035,shade);
  if(edge===5){
   // Keep the court's light strings at v=7, 24 and 36 clear of the artwork.
   for(const [i,lo,hi] of [[0,8.3,22.6],[1,25.2,34.9]]){
    const x=length-(lo+hi)/2;
    tile(x,2.29,hi-lo+.24,3.72,.043,metal);
    for(const [s,t] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
     glazing.push(...at(length-hi+s*(hi-lo),.53+3.52*t,.056));
     texcoords.push((4+s*1528)/1536,1-(1028+i*384+(1-t)*376)/atlasHeight);
    }
   }
   for(const v of [2,4.7,9.5,12.8,16.1,19.4,22,26.4,29.8,33.2,38.4,41.1]){
    windowBay(length-v,5.36,1.56,1.13);
    if(v<6||v>37)windowBay(length-v,2.05,1.68,1.88);
   }
  }else{
   const count=edge===0?5:6;
   for(let i=0;i<count;i++){
    const mid=(i+.5)*length/count;
    windowBay(mid,4.91,1.44,1.54);
    if(edge===1)windowBay(mid,2.12,1.58,1.22);
   }
   if(edge===0){
    const x=length-1.25;
    tile(x,1.23,1.34,2.46,.051,metal);
    tile(x,1.21,1.18,2.31,.062,0x475761);
    tile(x,1.73,.84,.62,.072,0x97a4a3);tile(x+.41,1.04,.14,.07,.08,gold);
   }
  }
 }
 const trim=new T.BufferGeometry();
 trim.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 trim.setAttribute('color',new T.Float32BufferAttribute(tints,3));
 trim.computeVertexNormals();
 registerDoors(root,trim,leaves);
 const details=new T.Mesh(trim,new T.MeshStandardMaterial({vertexColors:true,roughness:.69}));
 details.name='Serengeti · stone and bronze';details.receiveShadow=true;root.add(details);
 const glass=new T.BufferGeometry();
 glass.setAttribute('position',new T.Float32BufferAttribute(glazing,3));
 glass.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));glass.computeVertexNormals();
 const atlas=shopAtlas();
 const windows=new T.Mesh(glass,new T.MeshStandardMaterial({map:atlas,alphaTest:.45,emissiveMap:atlas,emissive:0xffffff,emissiveIntensity:.46,roughness:.44}));
 windows.name='Serengeti · illuminated sign and displays';root.add(windows);
 return root;
}
