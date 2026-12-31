import * as T from 'three';
import {districts} from './detroitGround.ts';
import {appendRoofDetails} from './serengetiExterior.ts';

export const MELDRUM_SHOP_IDS=['detroit-38198','detroit-38199'] as const;
type Point=[number,number,number];
type Batch={pos:number[];color:number[];uv:number[]};
const batch=():Batch=>({pos:[],color:[],uv:[]});
const paintColor=new T.Color();
function quad(g:Batch,color:number,a:Point,b:Point,c:Point,d:Point,u=1,v=1){
 paintColor.setHex(color);
 for(const p of [a,b,c,a,c,d]){g.pos.push(...p);g.color.push(paintColor.r,paintColor.g,paintColor.b);}
 g.uv.push(0,0,u,0,u,v,0,0,u,v,0,v);
}
function texture(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void){
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const c=canvas.getContext('2d');if(!c)return null;
 draw(c);
 const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function bricks(){
 const t=texture(512,512,c=>{
  c.fillStyle='#a9a39b';c.fillRect(0,0,512,512);
  let seed=38198;
  for(let j=0;j<32;j++)for(let i=-1;i<8;i++){
   const x=i*64+(j%2)*32,y=j*16;
   seed=(Math.imul(1664525,seed)+1013904223)>>>0;
   const l=86+seed%14;
   c.fillStyle='hsl(36, 24%, '+l+'%)';c.fillRect(x,y,62.2,14.4);
   c.fillStyle='#ffffff69';c.fillRect(x,y,61,1.3);
   c.fillStyle='#553b2222';c.fillRect(x,y+12.8,62,1.6);
  }
 });
 if(t)t.wrapS=t.wrapT=T.RepeatWrapping;
 return t;
}
function waltSign(){
 return texture(768,320,c=>{
  const red=c.createLinearGradient(0,0,0,320);
  red.addColorStop(0,'#af2f32');red.addColorStop(1,'#73191f');c.fillStyle=red;c.fillRect(0,0,768,320);
  c.strokeStyle='#ffe2a2';c.lineWidth=6;c.strokeRect(13,13,742,294);
  c.lineWidth=2;c.strokeRect(23,23,722,274);
  c.fillStyle='#fff1d5';c.textAlign='center';c.textBaseline='middle';
  c.font='italic bold 203px Georgia, serif';
  if(c.measureText('Walt’s').width){
   c.fillText('Walt’s',384,130,625);
   c.font='italic 46px Georgia, serif';c.fillText('Spirits  &  Much More',384,253,630);
  }else{
   // Draw the lettering directly on systems with no serif font.
   c.save();c.translate(110,77);c.transform(1,0,-.14,1,0,0);
   c.strokeStyle='#fff1d5';c.lineWidth=16;c.lineCap='round';c.lineJoin='round';
   c.stroke(new Path2D('M8 0L37 132L89 35L127 132L174 0 M266 56C186 12 159 159 227 130Q260 119 266 56L265 132 M314 -6L314 130 M382 10L382 113Q384 150 423 125 M354 49H417 M457 -4Q467 4 448 31 M560 59C530 28 468 61 518 84C587 106 522 161 480 122'));
   c.restore();
   c.fillStyle='#ffe5ba';c.fillRect(149,255,470,4);
  }
 });
}

/** Two low-rise neighbours from the district survey. +Z is the outward
 * normal of each street edge, so the corner canopy can follow both bends. */
export function createMeldrumShops(baseHeight:number):T.Group{
 const root=new T.Group();
 root.position.set(-518,baseHeight,274.07);root.name='East Jefferson · Meldrum corner';
 const walls=batch(),trim=batch(),sign=batch();
 const ink=0x151b20,black=0x1d2326,cream=0xf5dfb4,red=0x952832,bronze=0xb88950,green=0x193634;
 for(const id of MELDRUM_SHOP_IDS){
  const building=districts.buildings.find(b=>b.id===id)!;
  const corner=id===MELDRUM_SHOP_IDS[1],h=building.height;
  const plan=building.points.slice(0,-1).map(([x,z])=>new T.Vector2(x-root.position.x,root.position.z-z));
  appendRoofDetails(plan,h,(tint,a,b,c,d)=>quad(trim,tint,a,b,c,d));
  for(const triangle of T.ShapeUtils.triangulateShape(plan,[])){
   for(const index of triangle){
    const p=plan[index];trim.pos.push(p.x,h,-p.y);trim.color.push(.088,.082,.079);trim.uv.push(0,0);
   }
  }
  const frontWidth=plan[3].distanceTo(plan[4]);
  for(let i=0;i<plan.length;i++){
   const end=plan[i],start=plan[(i+1)%plan.length];
   const w=start.distanceTo(end),dx=(end.x-start.x)/w,dz=(start.y-end.y)/w;
   const p=(x:number,y:number,z=0):Point=>[start.x+x*dx-z*dz,y,-start.y+x*dz+z*dx];
   function box(color:number,x:number,y:number,a:number,b:number,z:number,back=0){
    const l=x-a/2,r=x+a/2,t=y+b/2,q=y-b/2;
    quad(trim,color,p(l,q,z),p(r,q,z),p(r,t,z),p(l,t,z));
    quad(trim,color,p(l,t,z),p(r,t,z),p(r,t,back),p(l,t,back));
    quad(trim,color,p(l,q,back),p(r,q,back),p(r,q,z),p(l,q,z));
    quad(trim,color,p(l,q,back),p(l,q,z),p(l,t,z),p(l,t,back));
    quad(trim,color,p(r,q,z),p(r,q,back),p(r,t,back),p(r,t,z));
   }
   const facade=i===3,side=corner&&i===1,bevel=corner&&i===2;
   const exposed=facade||side||bevel;
   quad(walls,corner?0xffeabf:0xce986b,p(0,-.06),p(w,-.06),p(w,h),p(0,h),w/2.3,(h+.06)/2.4);
   if(!exposed&&i!==0)continue;
   const dark=corner?ink:green;
   box(dark,w/2,.145,w,.29,.07);
   box(dark,w/2,3.46,w,.145,.093);
   box(dark,w/2,h-.09,w,.18,.11);
   box(corner?0xbca579:cream,w/2,h-.27,w,.075,.084);
   if(!corner&&facade){
    for(let j=0;j<30;j++)box(cream,(j+.5)*w/30,h-.41,.13,.17,.105);
    box(cream,w/2,3.62,w,.13,.15);
   }
   function sash(x:number,y:number,a:number,b:number,lower=false){
    const rail=lower?black:dark;
    box(rail,x,y,a+.12,b+.12,.042);
    box(lower?0x354549:0x304653,x,y,a,b,.049,.042);
    box(lower?0x5d5750:0x627983,x,y+b*.24,a,b*.48,.056,.049);
    box(rail,x,y,a,.061,.078,.048);
    if(a>1)box(rail,x,y,.064,b,.079,.049);
    box(lower?ink:0xa98760,x,y-b/2-.075,a+.3,.095,.135);
    box(rail,x,y+b/2+.102,a+.29,.13,.103);
    if(!lower){
     for(const s of [-1,1])box(rail,x+s*(a/2+.15),y+b/2+.12,.12,.19,.11);
    }
   }
   const count=side?6:bevel?2:corner?3:4;
   for(let j=0;j<count;j++){
    const x=w*(j+.5)/count;
    sash(x,4.91,bevel?1.04:corner?1.21:1.47,1.61);
    if(corner&&(j===0||j===count-1)){
     for(let n=0;n<12;n++)box(ink,j===0?.114:w-.114,3.64+n*.24,.23,.109,.025);
    }
   }
   function door(x:number,screen:boolean){
    box(ink,x,1.08,1.16,2.16,.093);
    box(screen?0x782028:0x385353,x,1.08,1,2,.107,.09);
    if(screen){
     for(let j=-3;j<=3;j++)box(black,x+j*.132,1.09,.026,1.98,.146,.104);
     for(let j=0;j<6;j++)box(black,x,.3+j*.31,1,.023,.148,.107);
    }else{
     box(green,x,.32,1,.54,.127,.106);
     box(bronze,x,1.85,.98,.035,.138,.106);
     box(bronze,x+.33,1.09,.035,.36,.165,.12);
    }
    box(0x988068,x,.047,1.34,.092,.28);
   }
   if(!exposed){
    door(w*.18,true);
    box(ink,w*.18,2.41,1.54,.1,.63);
    const bay=w*.62;
    if(corner){
     for(const x of [bay-1.1,bay+1.1])sash(x,1.86,1.26,1.08,true);
    }else{
     box(black,bay,1.45,3.53,2.9,.08);
     for(let n=0;n<15;n++)box(0x697476,bay,.16+n*.177,3.28,.159,.115,.081);
     for(let n=-1;n<=1;n++)box(0x243339,bay+n*.87,2.12,.63,.255,.136,.116);
     box(black,bay,2.96,3.89,.12,.65);
    }
    continue;
   }
   if(!corner){
    // Narrow adjoining shop, recessed blue-green display bays and brass rails.
    box(green,w/2,1.62,w-.54,3.18,.065);
    for(let j=0;j<3;j++){
     const x=w*(j+.5)/3;
     const a=w/3-.42;
     if(j===1){
      door(x,false);
      for(const s of [-1,1])box(0x384c50,x+s*1.07,1.49,.72,2.06,.093,.065);
     }else{
      box(0x3e5355,x,1.59,a,1.98,.086,.064);
      box(0x788982,x,2.19,a,.64,.088,.086);
      for(const s of [-1,1]){
       box(green,x+s*a/6,1.55,.066,2.04,.123,.086);
       box(bronze,x,.345+s*.191,a-.23,.022,.095,.06);
       box(bronze,x+s*(a-.23)/2,.345,.022,.389,.095,.06);
      }
     }
     box(0xb19562,x,2.68,a,.15,.091,.065);
     for(let k=0;k<5;k++)box(0x514633,x+(k-2)*.56,2.68,.039,.15,.103,.085);
     if(j===1){
      for(const s of [-1,1])box(cream,x+s*1.07,.57,.77,.096,.139);
     }else box(cream,x,.57,a,.096,.139);
    }
    for(let j=0;j<=3;j++)box(0xdbc19c,.16+j*(w-.32)/3,1.61,.25,3.23,.15);
    for(let j=0;j<29;j++){
     const l=.1+j*(w-.2)/29,r=.1+(j+1)*(w-.2)/29;
     const tint=j%2?green:0xe8d2ae;
     quad(trim,tint,p(l,2.71,.73),p(r,2.71,.73),p(r,3.27,.13),p(l,3.27,.13));
     quad(trim,tint,p(l,2.57,.73),p(r,2.57,.73),p(r,2.71,.73),p(l,2.71,.73));
    }
    continue;
   }
   if(side){
    for(const x of [1.62,4.8,8.15,11.3,16.69])sash(x,1.82,1.05,1.03,true);
    door(14.03,true);
    for(const x of [.17,w-.2])box(black,x,3.22,.098,6.44,.132);
   }else{
    const l=facade?w-4.28:0,r=facade?w:4.18;
    box(0x88232b,(l+r)/2,1.39,r-l,2.27,.042);
    box(ink,(l+r)/2,.33,r-l,.13,.078);
    if(facade){
     sash(1.85,1.76,1.16,1.09,true);sash(w-2.4,1.65,1.1,.94,true);
     door(w-.79,true);
    }else{
     door(.84,true);sash(2.77,1.7,1.18,.85,true);sash(5.58,1.79,1.01,1,true);
    }
    // Miter the striped barrel awning at the surveyed angled corner.
    const turn=Math.acos(Math.max(-1,Math.min(1,
     plan[3].clone().sub(plan[4]).normalize().dot(plan[2].clone().sub(plan[3]).normalize()))));
    const miter=Math.tan(turn/2);
    function cloth(t:number,a:number){
     const z=.055+.83*Math.sin(a),y=2.45+.75*Math.cos(a);
     return p(l+t*(r-l)+(facade?t:t-1)*miter*z,y,z);
    }
    const n=24;
    for(let j=0;j<n;j++){
     const a=j/n,b=(j+1)/n;
     for(let k=0;k<6;k++){
      const bottom=(k+1)*Math.PI/12,top=k*Math.PI/12;
      quad(trim,k===5?red:j%2?0x191b21:0x27292e,cloth(a,bottom),cloth(b,bottom),cloth(b,top),cloth(a,top));
     }
     const A=cloth(a,Math.PI/2),B=cloth(b,Math.PI/2);
     quad(trim,ink,[A[0],2.25,A[2]],[B[0],2.25,B[2]],B,A);
    }
    if(facade){
     const x=frontWidth-.55;
     for(const y of [4.06,5.12])box(black,x,y,.058,.064,2.51);
     box(black,x,4.59,.113,1.04,2.42,.23);
     // Both sides of the hanging sign read normally when approached on foot.
     for(const s of [-1,1]){
      const start=s===1?2.37:.285,end=s===1?.285:2.37;
      quad(sign,0xffffff,p(x+s*.062,4.134,start),p(x+s*.062,4.134,end),p(x+s*.062,5.046,end),p(x+s*.062,5.046,start));
     }
     quad(sign,0xffffff,p(w-3.26,2.29,.9),p(w-1.51,2.29,.9),p(w-1.51,2.94,.9),p(w-3.26,2.94,.9));
    }
   }
  }
 }
 function add(b:Batch,name:string,map:T.Texture|null,lit=false){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(b.color,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
  g.computeVertexNormals();
  const material=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.83,
   emissive:lit?0xffffff:0,emissiveIntensity:.42,emissiveMap:lit?map:null});
  const mesh=new T.Mesh(g,material);mesh.name=name;mesh.receiveShadow=true;root.add(mesh);
 }
 add(walls,'Meldrum · brick walls',bricks());
 add(trim,'Meldrum · windows, metalwork and awnings',null);
 add(sign,'Walt’s · projecting sign',waltSign(),true);
 return root;
}
