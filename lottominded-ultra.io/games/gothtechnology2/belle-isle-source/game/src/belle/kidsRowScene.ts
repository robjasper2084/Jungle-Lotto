import * as T from 'three';
import {kidsComplex,playscapePavilion,playscapeSign} from './kidsRowPlan.ts';
import {siteSkin} from './siteSkin.ts';
import {SiteGeometry} from './siteGeometry.ts';

function slideTrough(length:number,deck:number){
  const p:number[]=[],uv:number[]=[],indices:number[]=[];
  const cross=[[-.62,.35],[-.54,.29],[-.42,.055],[-.26,0],[.26,0],[.42,.055],[.54,.29],[.62,.35]];
  for(let i=0;i<=20;i++){
    const t=i/20,y=.24+(deck-.24)*(1-t*t*(3-2*t)),cx=.8*Math.sin(t*Math.PI);
    for(let j=0;j<cross.length;j++){
      p.push(cx+cross[j][0],y+cross[j][1],t*length);uv.push(j/7,t*3);
      if(i&&j){const k=i*8+j;indices.push(k-9,k-1,k,k-9,k,k-8);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

export function addKidsRowPlayscape(root:T.Object3D){
  const molded=siteSkin('molded'),rubber=siteSkin('rubber');
  root.traverse(obj=>{
    if(!(obj instanceof T.Mesh)||!obj.name.startsWith('Kids_Row_')||!(obj.material instanceof T.MeshStandardMaterial))return;
    if(obj.material.name==='Blue speckled rubber'){
      const m=obj.material.clone();m.map=rubber;m.color.set(0x7190bd);m.roughness=.92;obj.material=m;
      const g=obj.geometry.clone(),p=g.getAttribute('position'),uv=new Float32Array(p.count*2);
      for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i)/1.8;uv[i*2+1]=p.getZ(i)/1.8;}
      g.setAttribute('uv',new T.BufferAttribute(uv,2));obj.geometry=g;
    }else if(/molded|powder coated|play accents/i.test(obj.material.name)){
      const m=obj.material.clone();m.map=molded;m.roughness=.58;obj.material=m;
    }
  });
  const finish=(name:string,color:number,roughness=.55)=>new T.MeshStandardMaterial({name,color,map:molded,roughness});
  const blue=finish('Cobalt play canopy',0x276fc6),green=finish('Green play supports',0x13745b),tan=finish('Sand play panels',0xf1cb84);
  const red=finish('Red play accents',0xd94635),deckMat=finish('Charcoal nonslip deck',0x474c50,.9),rock=finish('Blue climbing wall',0x509ae2,.74);
  const wood=new T.MeshStandardMaterial({name:'Playscape timber',map:siteSkin('pier'),color:0xd4b688,roughness:.9});
  const building=new SiteGeometry(),{x,z,floor,deck,towerOffsets,slideLength}=kidsComplex;
  for(const t of towerOffsets){
    for(const dx of [-1.2,1.2])for(const dz of [-1.2,1.2])building.box(green,t+dx,2.55,dz,.14,5.1,.14);
    building.box(deckMat,t,deck,0,2.7,.15,2.7);
    building.add(blue,new T.ConeGeometry(2.66,1.18,4).rotateY(Math.PI/4).translate(t,5.45,0));
    building.box(blue,t,4.86,0,3.76,.09,3.76);
    building.box(tan,t,deck+.59,-1.24,2.31,.99,.075);
    building.box(tan,t+Math.sign(t)*1.24,deck+.59,0,.075,.99,2.31);
    for(const sx of [-1,1])building.box(blue,t+sx*.88,deck+.62,1.23,.58,1,.08);
  }
  building.box(deckMat,0,deck-.04,0,3.65,.15,1.44);
  for(const side of [-1,1]){
    for(const y of [deck+.2,deck+1.02])building.beam(blue,[-1.8,y,side*.72],[1.8,y,side*.72],.075);
    for(let i=-1.65;i<=1.65;i+=.31)building.box(blue,i,deck+.61,side*.72,.045,.84,.045);
  }
  red.side=T.DoubleSide;
  building.add(red,slideTrough(slideLength,deck+.04).translate(3,0,1.2));
  for(const t of [.18,.49,.8]){const y=.24+(deck-.24)*(1-t*t*(3-2*t));building.box(green,3+.8*Math.sin(t*Math.PI),y/2,1.2+slideLength*t,.13,y,.13);}
  // Molded blue climbing face and raised holds below the other tower.
  const wall=new T.BoxGeometry(2.08,.23,3.53).rotateX(.61).translate(-3,1.08,2.57);building.add(rock,wall);
  for(let i=0;i<13;i++){
    const t=i/13,h=new T.IcosahedronGeometry(.17,0).scale(1.15,.65,1);
    building.add(blue,h.translate(-3+.65*Math.sin(i*2.33),.37+1.87*t,3.92-2.78*t));
  }
  const complex=new T.Group();complex.position.set(x,floor,z);building.finish(complex,'Kids_Row_Connected playscape');root.add(complex);

  const pavilion=new SiteGeometry();
  for(const dx of [-2.45,2.45])for(const dz of [-1.8,1.8])pavilion.box(wood,dx,1.46,dz,.31,2.92,.31);
  for(const side of [-1,1]){
    pavilion.box(wood,0,2.84,side*1.8,5.6,.23,.21);
    pavilion.add(green,new T.BoxGeometry(5.75,.14,2.84).rotateX(side*.48).translate(0,3.57,side*1.21));
    for(const dx of [-2.45,0,2.45])pavilion.beam(wood,[dx,4.24,0],[dx,2.98,side*2.42],.14);
  }
  const shade=new T.Group();shade.position.set(playscapePavilion.x,floor,playscapePavilion.z);pavilion.finish(shade,'Kids_Row_Entry pavilion');root.add(shade);
  const sign=new T.Group();sign.position.set(playscapeSign.x,floor,playscapeSign.z);root.add(sign);
  const frame=new SiteGeometry();for(const dx of [-1.55,1.55])frame.box(green,dx,1.17,0,.15,2.34,.15);
  frame.box(tan,0,1.59,0,3.04,1.13,.1);frame.finish(sign,'Kids_Row_Playscape sign');
  const canvas=document.createElement('canvas');canvas.width=600;canvas.height=200;
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='#f3eddb';ctx.fillRect(0,0,600,200);ctx.textAlign='center';ctx.fillStyle='#74392a';
  ctx.font='bold 70px Georgia';ctx.fillText('PLAYSCAPE',300,100);ctx.font='25px Georgia';ctx.fillStyle='#385947';ctx.fillText('BELLE ISLE PARK',300,156);
  const lettering=new T.CanvasTexture(canvas);lettering.colorSpace=T.SRGBColorSpace;
  const label=new T.Mesh(new T.PlaneGeometry(2.98,1.08),new T.MeshStandardMaterial({map:lettering,roughness:.85}));
  label.position.set(0,1.59,.058);label.name='Kids_Row_Playscape lettering';sign.add(label);
}
