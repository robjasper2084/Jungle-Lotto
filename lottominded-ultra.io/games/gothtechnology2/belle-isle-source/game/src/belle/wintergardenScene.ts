import * as T from 'three';
import {ATRIUM,CABIN,COLUMNS,KIOSK,LEVELS,PLANTERS,UPPER_DECKS} from './wintergardenLayout.ts';

const standard=(color:number,roughness=.6,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
const light=(color:number)=>new T.MeshBasicMaterial({color});

export function createWintergardenScene(skins:string){
 const scene=new T.Scene();
 scene.background=new T.Color(0x647b8d);
 scene.fog=new T.FogExp2(0x647b8d,.002);
 const camera=new T.PerspectiveCamera(66,1,.06,1900);
 const sky=new T.HemisphereLight(0xccdef4,0x60514a,1.5);
 const sun=new T.DirectionalLight(0xffd4a2,2);
 sun.position.set(-27,18,36);
 scene.add(sky,sun);
 const concrete=standard(0x575451,.83),stone=standard(0xa5937e,.47);
 const trim=standard(0x878278,.27,.74),structural=standard(0xb19662,.34,.48);
 const granite=standard(0xb7a999,.24,.06);
 const pale=standard(0xd4c3a7,.51);
 const windowGlass=new T.MeshPhysicalMaterial({color:0xacc9bb,transparent:true,opacity:.14,depthWrite:false,roughness:.18,metalness:.2,side:T.DoubleSide});
 const railGlass=new T.MeshPhysicalMaterial({color:0x7aaab0,transparent:true,opacity:.34,depthWrite:false,roughness:.19,metalness:.18,side:T.DoubleSide});
 const warm=light(0xffd697),cool=light(0x9addde);
 const unit=new T.BoxGeometry();
 const staticParts=new Map<T.Material,T.Matrix4[]>();
 const helper=new T.Object3D();
 function box(material:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,target?:T.Group){
  if(target){
   const mesh=new T.Mesh(unit,material);
   mesh.position.set(x,y,z);mesh.scale.set(w,h,d);target.add(mesh);
   return;
  }
  helper.position.set(x,y,z);helper.scale.set(w,h,d);helper.rotation.set(0,0,0);helper.updateMatrix();
  const list=staticParts.get(material)??[];
  list.push(helper.matrix.clone());staticParts.set(material,list);
 }
 function bar(material:T.Material,a:T.Vector3,b:T.Vector3,width:number,depth=width){
  const list=staticParts.get(material)??[];
  helper.position.copy(a).lerp(b,.5);
  const dir=b.clone().sub(a);
  helper.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,dir.clone().normalize());
  helper.scale.set(width,dir.length(),depth);helper.updateMatrix();
  list.push(helper.matrix.clone());staticParts.set(material,list);
 }
 function setStoneMap(file:string,color:boolean,onLoad:(texture:T.Texture)=>void){
  new T.TextureLoader().load(new URL(file,skins).href,texture=>{
   if(color)texture.colorSpace=T.SRGBColorSpace;
   texture.wrapS=texture.wrapT=T.RepeatWrapping;
   texture.repeat.set(22,14);texture.anisotropy=4;
   onLoad(texture);granite.needsUpdate=true;
  },undefined,()=>{});
 }
 setStoneMap('granite-color.webp',true,t=>granite.map=t);
 setStoneMap('granite-detail.webp',false,t=>{granite.bumpMap=t;granite.bumpScale=.03;});
 const {w,d,wallHeight,vaultRise}=ATRIUM;
 const halfW=w/2,halfD=d/2;
 const floor=new T.Mesh(new T.PlaneGeometry(w,d),granite);
 floor.rotation.x=-Math.PI/2;scene.add(floor);
 for(let x=-halfW+3;x<halfW;x+=3)box(concrete,x,.003,0,.024,.006,d);
 for(let z=-halfD+2;z<halfD;z+=3)box(concrete,0,.003,z,w,.006,.024);
 for(const x of [-3.5,3.5])box(trim,x,.007,0,.055,.01,d);

 // The north wall and side returns frame views across the atrium and river.
 box(concrete,0,wallHeight/2,-halfD,w,wallHeight,.45);
 const bronze=standard(0x4c463d,.44,.38),shadowGlass=standard(0x263435,.22,.31);
 for(const y of [0,...LEVELS.slice(1)]){
  box(stone,0,y+.13,-halfD+.39,w,.26,.31);
  box(structural,0,y+3.64,-halfD+.39,w,.12,.4);
  for(let x=-24;x<=24;x+=6){
   box(stone,x-2.82,y+1.84,-halfD+.36,.48,3.68,.42);
   box(bronze,x,y+1.71,-halfD+.30,5.42,3.18,.14);
   box(shadowGlass,x,y+1.84,-halfD+.40,5.18,2.52,.12);
   box(trim,x,y+1.84,-halfD+.49,.06,2.52,.05);
   box(trim,x,y+2.9,-halfD+.49,5.18,.06,.05);
   box(warm,x,y+3.30,-halfD+.52,1.25,.045,.045);
  }
 }
 function label(text:string,x:number,y:number,z:number,width:number,rotation=0){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=72;
  const ink=canvas.getContext('2d')!;
  ink.fillStyle='#243037';ink.fillRect(0,0,512,72);
  ink.strokeStyle='#a98d54';ink.lineWidth=3;ink.strokeRect(2,2,508,68);
  ink.fillStyle='#ffe6b4';ink.font='600 28px system-ui';ink.textAlign='center';ink.textBaseline='middle';
  ink.fillText(text,256,37);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(width,width*72/512),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
  sign.position.set(x,y,z);sign.rotation.y=rotation;scene.add(sign);
 }
 label('RENAISSANCE CENTER',0,4.22,-halfD+.53,6.75);
 label('GLASS ELEVATOR',CABIN.x,3.5,CABIN.z-1.65,3.8);
 label('DETROIT RIVERWALK',0,3.48,halfD-.33,5.1,Math.PI);
 for(const x of [-halfW,halfW]){
  box(concrete,x,wallHeight/2,0,.35,wallHeight,d);
  for(let z=-15;z<15;z+=5)box(stone,x*.99,wallHeight/2,z,.25,wallHeight,.35);
 }
 for(let x=-halfW;x<=halfW;x+=3){
  box(trim,x,wallHeight/2,halfD,.095,wallHeight,.16);
  if(x%9===0)box(structural,x,wallHeight/2,halfD-.18,.22,wallHeight,.38);
 }
 for(let y=0;y<=wallHeight;y+=3)box(trim,0,y,halfD,w,.10,.15);
 box(windowGlass,0,wallHeight/2,halfD+.02,w,wallHeight,.025);
 box(trim,0,3.3,halfD-.16,6.6,.11,.32);
 box(warm,0,3.18,halfD-.25,6.6,.035,.065);
 for(const x of [-3.25,0,3.25])box(trim,x,1.65,halfD-.16,.1,3.3,.32);

 // Arched steel ribs, a suspended center line and light tension struts.
 const vault=new T.Mesh(new T.CylinderGeometry(1,1,w,16,1,true,0,Math.PI),windowGlass);
 vault.rotation.z=Math.PI/2;vault.scale.set(vaultRise,1,halfD);
 vault.position.y=wallHeight;scene.add(vault);
 for(let x=-halfW;x<=halfW;x+=4.5){
  for(let i=0;i<16;i++){
   const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
   bar(structural,new T.Vector3(x,wallHeight+vaultRise*Math.sin(a),halfD*Math.cos(a)),
    new T.Vector3(x,wallHeight+vaultRise*Math.sin(b),halfD*Math.cos(b)),.17,.24);
  }
  bar(trim,new T.Vector3(x,wallHeight-1.65,0),new T.Vector3(x,wallHeight,halfD),.045);
  bar(trim,new T.Vector3(x,wallHeight-1.65,0),new T.Vector3(x,wallHeight,-halfD),.045);
  box(pale,x,wallHeight+1.45,0,.13,6.2,.13);
  box(warm,x,wallHeight-1.5,0,.18,.07,1.3);
 }
 for(let i=2;i<16;i+=2){
  const a=i*Math.PI/16;
  box(trim,0,wallHeight+vaultRise*Math.sin(a),halfD*Math.cos(a),w,.06,.07);
 }
 const column=new T.CylinderGeometry(1,1,1,16);
 function cylinder(material:T.Material,x:number,y:number,z:number,r:number,h:number){
  const mesh=new T.Mesh(column,material);
  mesh.scale.set(r,h,r);mesh.position.set(x,y,z);scene.add(mesh);
 }
 for(const {x,z,radius} of COLUMNS){
  cylinder(pale,x,wallHeight/2,z,radius,wallHeight);
  cylinder(trim,x,.25,z,radius*1.09,.50);
  cylinder(structural,x,wallHeight-.28,z,radius*1.13,.56);
 }
 const leaf=standard(0x405846,.81),trunk=standard(0x645445,.91);
 leaf.side=T.DoubleSide;
 const frond=new T.BufferGeometry();
 frond.setAttribute('position',new T.Float32BufferAttribute([
  0,0,0,.55,.31,-.14,.55,.34,0,.55,.31,.14,
  1.05,.25,-.10,1.05,.28,0,1.05,.25,.10,1.48,-.25,0,
 ],3));
 frond.setIndex([0,1,2,0,2,3,1,4,2,4,5,2,2,5,3,5,6,3,4,7,5,5,7,6]);
 frond.computeVertexNormals();
 const palms=new T.InstancedMesh(frond,leaf,PLANTERS.length*9);
 let frondIndex=0;
 for(const {x,z,radius} of PLANTERS){
  cylinder(concrete,x,.30,z,radius,.6);
  cylinder(stone,x,.59,z,radius,.12);
  cylinder(trunk,x,2.2,z,.13,3.3);
  for(let i=0;i<9;i++){
   helper.position.set(x,3.83,z);
   helper.rotation.set(0,i*Math.PI*2/9+.2,i%2?.27:0);
   const size=.88+.32*Math.cos(i*8);
   helper.scale.set(size,size,size);helper.updateMatrix();
   palms.setMatrixAt(frondIndex++,helper.matrix);
  }
 }
 palms.computeBoundingSphere();scene.add(palms);
 function rail(x:number,z:number,length:number,alongX:boolean,y:number){
  box(railGlass,x,y+.54,z,alongX?length:.038,.92,alongX?.038:length);
  box(trim,x,y+1.05,z,alongX?length:.055,.055,alongX?.055:length);
  for(let i=0;i<=Math.ceil(length/2.6);i++){
   const offset=length*(i/Math.ceil(length/2.6)-.5);
   box(trim,x+(alongX?offset:0),y+.52,z+(alongX?0:offset),.052,1.04,.052);
  }
 }
 for(const y of LEVELS.slice(1)){
  for(const {x,z,w,d} of UPPER_DECKS.slice(0,-1)){
   box(stone,x,y-.22,z,w,.44,d);
   if(d>15)box(warm,x,y-.44,z,w*.72,.04,d*.76);
   else box(warm,x,y-.44,z,w*.86,.04,.13);
  }
  rail(2.85,-13,38.3,true,y);
  rail(0,13,44,true,y);
  rail(22,0,26,false,y);
  rail(-22,3,20,false,y);
  rail(-22,-12.75,.5,false,y);
  rail(-20,-7,4,true,y);
 }
 const cabin=new T.Group();
 cabin.position.set(CABIN.x,0,CABIN.z);
 box(trim,0,-.12,0,CABIN.w,.24,CABIN.d,cabin);
 box(trim,0,2.8,0,CABIN.w,.14,CABIN.d,cabin);
 box(warm,0,2.71,0,2,.05,.4,cabin);
 box(railGlass,CABIN.w/2,1.38,0,.04,2.76,CABIN.d,cabin);
 for(const z of [-CABIN.d/2,CABIN.d/2])box(railGlass,0,1.38,z,CABIN.w,2.76,.04,cabin);
 const gate=new T.Group();cabin.add(gate);
 box(railGlass,-CABIN.w/2,1.38,0,.06,2.76,CABIN.d,gate);
 for(const x of [CABIN.x-.1,CABIN.x+1.6]){
  for(const z of [CABIN.z-1.68,CABIN.z+1.68])box(trim,x,6.8,z,.11,13.6,.11);
 }
 scene.add(cabin);

 box(trim,KIOSK.x,.66,KIOSK.z,KIOSK.w,1.32,KIOSK.d);
 const kioskScreen=new T.Mesh(unit,cool);
 kioskScreen.position.set(KIOSK.x,1.18,KIOSK.z+.36);
 kioskScreen.scale.set(.88,.46,.042);
 scene.add(kioskScreen);
 box(concrete,KIOSK.x,.92,KIOSK.z+.37,.90,.044,.08);
 const kioskGlow=new T.PointLight(0x69d6d6,1.4,4,2);
 kioskGlow.position.set(KIOSK.x,1.4,KIOSK.z+1);
 scene.add(kioskGlow);

 // Self-contained window views keep the city renderer dormant on all levels.
 box(concrete,0,-.27,24,140,.38,14);
 for(let x=-58;x<=58;x+=4)box(trim,x,.36,30,.09,1.25,.09);
 box(trim,0,.98,30,118,.09,.085);
 const water=new T.Mesh(new T.PlaneGeometry(3400,1800),standard(0x39586a,.41,.15));
 water.rotation.x=-Math.PI/2;water.position.set(0,-2.8,908);scene.add(water);
 const rivershine=new T.MeshBasicMaterial({color:0xb4cbcb,transparent:true,opacity:.19,depthWrite:false});
 for(let i=0;i<160;i++){
  const x=Math.sin(i*13.57)*210,z=36+i*2.2;
  box(rivershine,x,-2.76,z,12+Math.cos(i*6.42)*8,.013,.1);
 }
 box(standard(0x454f50,.88),0,-.7,780,2800,5,34);
 const windsor=standard(0x586670,.84);
 for(let i=0;i<48;i++){
  const x=(i-23.5)*28,h=12+Math.sin(i*17.4)**2*46;
  box(windsor,x,h/2,805+Math.cos(i*8.7)*25,15+i%7,h,16);
  box(warm,x,h*.72,798+Math.cos(i*8.7)*25,5,.5,.22);
 }
 // Broad window bounce and reflected frame lines are baked into inexpensive
 // geometry. Their intensity follows the same day/night blend as the sky.
 const bounce=new T.MeshBasicMaterial({color:0xffd4a1,transparent:true,opacity:.12,depthWrite:false});
 for(let x=-halfW+1.5;x<halfW;x+=3)box(bounce,x,.013,9,2.92,.01,15.5);
 const floorReflection=new T.MeshBasicMaterial({color:0xe2def4,transparent:true,opacity:.12,depthWrite:false});
 for(let x=-halfW;x<=halfW;x+=3)box(floorReflection,x,.019,8.5,.085,.01,16.4);
 for(const [material,matrices] of staticParts){
  const mesh=new T.InstancedMesh(unit,material,matrices.length);
  matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));
  mesh.computeBoundingSphere();scene.add(mesh);
 }
 const day=new T.Color(0x819caa),dusk=new T.Color(0x30364b),air=day.clone();
 function lighting(night:number){
  air.lerpColors(day,dusk,night);
  (scene.background as T.Color).copy(air);(scene.fog as T.FogExp2).color.copy(air);
  sky.intensity=1.7-.76*night;
  sun.intensity=2.25-1.83*night;
  bounce.opacity=.135-.083*night;
  floorReflection.opacity=.10+.065*night;
 }
 return {scene,camera,cabin,gate,lighting,kioskScreen};
}
