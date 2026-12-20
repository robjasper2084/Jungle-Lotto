import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

type Point=[number,number,number];
const carbon=0x121b26, steel=0x697785, white=0xecf3f5, navy=0x0d294d;

// One sheet for the nose, both fairings, both equipment cases and the aft ID.
function markings(){
 if(typeof document==='undefined')return null;
 const sheet=document.createElement('canvas');
 sheet.width=1024;sheet.height=512;
 const c=sheet.getContext('2d');
 if(!c)return null;
 const ink='#092442',blue='#136cb2',gold='#efbc58',paper='#eff6fc';
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{
  c.fillStyle=color;c.fillRect(x,y,w,h);
 };
 const text=(s:string,x:number,y:number,w:number,size:number,color:string,italic=false)=>{
  c.save();c.translate(x,y);
  c.font='900 '+size+'px "Arial Black", Arial, sans-serif';
  c.textAlign='center';
  if(italic)c.transform(1,0,-.19,1,0,0);
  c.scale(w/Math.max(1,c.measureText(s).width),1);
  c.fillStyle=color;c.fillText(s,0,0);c.restore();
 };
 rect(0,0,1024,512,paper);
 rect(0,8,1024,24,ink);rect(0,37,1024,7,blue);
 rect(0,224,1024,24,ink);rect(0,213,1024,7,gold);
 c.beginPath();c.moveTo(34,74);c.lineTo(130,52);c.lineTo(226,74);
 c.quadraticCurveTo(215,174,130,203);c.quadraticCurveTo(45,174,34,74);
 c.fillStyle=ink;c.fill();c.lineWidth=6;c.strokeStyle=gold;c.stroke();
 text('DETROIT',130,95,134,28,paper);text('★',130,174,83,94,gold);
 text('POLICE',617,192,694,182,ink,true);
 rect(0,260,1024,252,ink);rect(0,271,1024,9,blue);rect(0,491,1024,9,gold);
 text('DETROIT',256,346,425,66,paper);text('POLICE',249,461,428,132,paper,true);
 text('517',768,445,414,169,paper,true);
 const texture=new T.CanvasTexture(sheet);
 texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;texture.name='Detroit Police 517 markings';
 return texture;
}

function patrolFinish(source:T.MeshStandardMaterial){
 // Keep the authored carbon weave, roughness and normal maps, isolating the
 // red paint in linear color space. Other bikes can share the original atlas.
 const m=source.clone();m.name='517 • deep blue metallic';
 m.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   float lacquer=smoothstep(.024,.14,diffuseColor.r-max(diffuseColor.g,diffuseColor.b));
   diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.38,.55,.81),
     vec3(.015,.057,.146)*diffuseColor.r, lacquer);
  `);
 };
 m.customProgramCacheKey=()=>'air-patrol-blue-v1';
 return m;
}

// Coordinates in the original bike frame. The rake keeps the sheet ahead of
// the LCD. Its tapered shoulders fit inside the two mirror housings.
function screenPoint(u:number,v:number):Point{
 const w=.227+.077*Math.sin(v*3.07)-.022*v;
 const foot=1.156+.022*u*u,lip=2.152-.053*u*u-.105*u**8;
 return [w*u,foot+(lip-foot)*v,1.064-.247*v-(.164-.118*v)*u*u];
}

function windscreen(){
 const surface=new T.BufferGeometry();
 const positions:number[]=[],colors:number[]=[],uv:number[]=[],faces:number[]=[];
 const n=24,m=9;
 for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
  const v=.14+.86*j/m,u=2*i/n-1,k=j*(n+1)+i;
  positions.push(...screenPoint(u,v));uv.push(i/n,v);
  // Smoked lower band fading to a lightly tinted clear field.
  colors.push(.075,.179,.226,.14+.27*(1-v)**4+.08*u**6);
  if(i<n&&j<m)faces.push(k,k+1,k+n+1,k+n+1,k+1,k+n+2);
 }
 surface.setIndex(faces);
 surface.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 surface.setAttribute('color',new T.Float32BufferAttribute(colors,4));
 surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 surface.computeVertexNormals();
 const glass=new T.MeshStandardMaterial({transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide,metalness:.14,roughness:.18});
 glass.forceSinglePass=true;
 const mesh=new T.Mesh(surface,glass);
 mesh.name='517 • curved road shield';
 return mesh;
}

/** Mount in the authored 0.75-scale bike frame. The pilot, articulated
 * controls, fan pods, landing skids and their animation tracks stay intact. */
export function equipPoliceHover(model:T.Object3D){
 const bike=model.getObjectByName('HoverBikeRoot')??model;
 const group=new T.Group();group.name='Detroit Police • Air Patrol 517';
 const swaps=new Map<T.Mesh,T.MeshStandardMaterial>();
 const finishes=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>();
 bike.traverse(o=>{
  if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial)||
    !o.material.name.startsWith('Higgsfield_Bike_PBR'))return;
  const original=o.material;
  let finish=finishes.get(original);
  if(!finish){finish=patrolFinish(original);finishes.set(original,finish);}
  swaps.set(o,original);o.material=finish;
 });

 const shell:T.BufferGeometry[]=[],labels:T.BufferGeometry[]=[],red:T.BufferGeometry[]=[],blue:T.BufferGeometry[]=[];
 function paint(g:T.BufferGeometry,color:number,target=shell){
  const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3),c=new T.Color(color);
  for(let i=0;i<attr.count;i++)attr.setXYZ(i,c.r,c.g,c.b);
  g.setAttribute('color',attr);
  target.push(g.index?g.toNonIndexed():g);
 }
 function box([x,y,z]:Point,[w,h,d]:Point,color:number,round=0,target=shell){
  const g=round?new RoundedBoxGeometry(w,h,d,1,round):new T.BoxGeometry(w,h,d);
  paint(g.translate(x,y,z),color,target);
 }
 function rail(points:Point[],r:number,color:number){
  const arc=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  paint(new T.TubeGeometry(arc,Math.max(2,(points.length-1)*3),r,8,false),color);
 }
 // Corners run clockwise from upper left as seen from outside the bike.
 function panel(a:Point,b:Point,c:Point,d:Point,print:'side'|'front'|'unit'|null,color=white){
  const g=new T.BufferGeometry();
  const u=print==='unit' ? .505 : .005,v=print==='side' ? .995 : .49;
  const end=print==='front' ? .495 : .995,bottom=print==='side' ? .505 : .005;
  // Subdivide the tapered side panels so their type stays continuous over
  // the diagonal, even when the leading edge has a pronounced rake.
  const columns=print==='side'?8:1,rows=print==='side'?3:1,stride=columns+1;
  const positions:number[]=[],uv:number[]=[],index:number[]=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
   const x=i/columns,y=j/rows;
   for(let k=0;k<3;k++)positions.push((1-y)*((1-x)*a[k]+x*b[k])+y*((1-x)*d[k]+x*c[k]));
   uv.push(u+x*(end-u),v+y*(bottom-v));
   const n=j*stride+i;
   if(i<columns&&j<rows)index.push(n,n+stride,n+1,n+1,n+stride,n+stride+1);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);g.computeVertexNormals();
  paint(g,color,print?labels:shell);
 }
 // Longitudinal guard uprights wrap over the leading duct lip. The light
 // clusters sit behind the rubber strips, clear of the rotating fan plane.
 for(const s of [-1,1]){
  const x=s*.217;
  rail([[x,.758,1.418],[x,.81,1.684],[x,.777,1.784],[x,.455,1.814],[x,.364,1.754],[x,.405,1.602],[x,.481,1.58]],.032,carbon);
  rail([[x,.722,1.793],[x,.516,1.813]],.041,0x252c33);
  rail([[x,.65,1.77],[s*.529,.647,1.59],[s*.732,.647,1.28],[s*.74,.654,1.18]],.024,steel);
  box([x,.766,1.789],[.032,.017,.013],steel);
  // Tapered painted fairings follow the original tank and clear the knees.
  const a:Point=[s*.411,1.235,.408],b:Point=[s*.209,1.147,1.152];
  const c:Point=[s*.245,.926,1.39],d:Point=[s*.467,.884,.408];
  if(s===1)panel(b,a,d,c,'side');else panel(a,b,c,d,'side');
  panel([s*.183,1.262,.408],[s*.126,1.147,1.152],b,a,null);
  panel(a,d,[s*.301,.813,.408],[s*.183,1.262,.408],null,navy);
  const lip:Point=[s*.218,.782,1.394],vent:Point=[s*.425,.771,.408];
  panel(d,c,lip,vent,null,carbon);
  for(const t of [.34,.68]){
   rail([[s*(.425+.042*t),.771+.113*t,.42],[s*(.218+.027*t),.782+.144*t,1.382]],.008,steel);
  }
  rail([a,b],.012,white);rail([d,c],.018,navy);
  rail([[s*.238,1.263,.448],[s*.157,1.149,1.145]],.012,navy);

  // Hard cases on the rear subframe, with lid seams, latches and grab rails.
  const px=s*.438;
  box([px,.9,-1.124],[.36,.407,.742],white,.058);
  box([px,1.057,-1.124],[.368,.092,.749],navy,.034);
  box([px,1.012,-1.124],[.367,.016,.731],carbon);
  rail([[px,1.092,-.857],[px,1.144,-.955],[px,1.144,-1.292],[px,1.092,-1.389]],.018,steel);
  for(const z of [-.868,-1.381])box([s*.624,1.015,z],[.013,.058,.052],steel);
  const left=-1.124+s*.311,right=-1.124-s*.311;
  panel([s*.621,.976,left],[s*.621,.976,right],[s*.621,.758,right],[s*.621,.758,left],'side');
  panel([px+.127,.967,-1.499],[px-.127,.967,-1.499],[px-.127,.782,-1.499],[px+.127,.782,-1.499],'unit');

  // Repeater strips wrap around the light bar ends and side luggage.
  // Elevated rear strobes remain visible above the cases with the rider seated.
  rail([[s*.213,1.012,-1.209],[s*.213,1.22,-1.318]],.028,steel);
  const lamps=s>0?blue:red,lens=s>0?0x0959ec:0xcf1125;
  box([s*.625,1.056,-1.126],[.012,.043,.331],lens,0,lamps);
  for(const z of [-1.318,1.598]){
   const aft=z<0,y=aft ? 1.249 : .852,w=aft ? .359 : .24;
   const cx=s*(w*.5+.036);
   box([cx,y,z],[w+.017,.109,.144],carbon,.024);
   box([cx,y,z+(aft?-.012:.012)],[w,.063,.163],lens,.016,lamps);
   box([s*(w+.052),y,z],[.019,.059,.102],lens,.007,lamps);
   box([cx,y+.055,z],[w*.83,.012,.102],lens,0,lamps);
   for(let j=0;j<5;j++){
    const cell=cx+w*(j-2)*.19;
    box([cell,y,z+(aft?-.097:.097)],[.136*w,.041,.009],s>0?0x79d9ff:0xff6558,0,lamps);
   }
  }
 }
 rail([[-.23,.779,1.763],[.23,.779,1.763]],.023,carbon);
 rail([[-.23,.491,1.797],[.23,.491,1.797]],.023,carbon);
 panel([-.245,.926,1.39],[.245,.926,1.39],[.218,.782,1.394],[-.218,.782,1.394],null,carbon);
 for(let i=0;i<3;i++)box([0,.818+i*.038,1.402],[.424,.011,.031],steel);
 box([0,.632,1.761],[.359,.174,.102],carbon,.033);
 for(let i=-2;i<=2;i++)box([i*.066,.632,1.817],[.049,.081,.011],0xbddeed);
 box([0,.814,1.576],[.535,.029,.119],steel);
 box([0,1.209,-1.318],[.747,.033,.137],carbon);
 panel([-.183,1.262,.408],[.183,1.262,.408],[.126,1.147,1.152],[-.126,1.147,1.152],null,navy);
 panel([-.209,1.147,1.152],[.209,1.147,1.152],[.245,.926,1.39],[-.245,.926,1.39],'front');
 box([0,1.112,-1.355],[.516,.202,.164],navy,.022);
 panel([.244,1.19,-1.44],[-.244,1.19,-1.44],[-.244,1.044,-1.44],[.244,1.044,-1.44],'side');

 // The lower lip and stainless stays attach to the fairing. The thin upper
 // edge stays above the horizon in the forward riding view.
 const edge=(v:number)=>Array.from({length:13},(_,i)=>screenPoint(i/6-1,v));
 rail(edge(1),.0048,0xacc4cf);
 rail(edge(.14),.008,steel);
 for(let i=0;i<12;i++){
  const u=i/6-1;
  panel(screenPoint(u,.14),screenPoint(u+1/6,.14),screenPoint(u+1/6,-.01),screenPoint(u,-.01),null,navy);
 }
 // Keep the ID on the lower opaque bracket, clear of the rider's view.
 box([0,1.229,1.051],[.238,.121,.041],carbon,.014);
 panel([-.108,1.28,1.074],[.108,1.28,1.074],[.108,1.179,1.074],[-.108,1.179,1.074],'unit');
 for(const s of [-1,1]){
  rail([0,.22,.43,.67,.83,1].map(v=>screenPoint(s,v)),.0065,steel);
  rail([[s*.256,1.175,.687],screenPoint(s,.34),screenPoint(s,.13),[s*.209,1.159,.931]],.018,carbon);
  for(const v of [.145,.325]){
   const [x,y,z]=screenPoint(s,v);
   paint(new T.CylinderGeometry(.032,.032,.026,12).rotateX(Math.PI/2).translate(x,y,z+.006),carbon);
   paint(new T.CylinderGeometry(.018,.018,.012,6).rotateX(Math.PI/2).translate(x,y,z+.023),0xb3c3c9);
  }
 }

 const sheet=markings();
 const parts:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
 function mount(batch:T.BufferGeometry[],name:string,options:T.MeshStandardMaterialParameters){
  const material=new T.MeshStandardMaterial({vertexColors:true,...options});
  const mesh=new T.Mesh(mergeGeometries(batch),material);mesh.name=name;
  mesh.receiveShadow=true;mesh.castShadow=batch===shell;
  parts.push(mesh);group.add(mesh);
  return material;
 }
 mount(shell,'517 • push bars, fairings and cases',{metalness:.3,roughness:.32,side:T.DoubleSide});
 mount(labels,'517 • Detroit Police livery',{map:sheet,roughness:.4,side:T.DoubleSide});
 const port=mount(blue,'517 • blue strobes',{emissive:0x0060ff,emissiveIntensity:0,roughness:.18});
 const starboard=mount(red,'517 • red strobes',{emissive:0xff0002,emissiveIntensity:0,roughness:.18});
 const shield=windscreen();parts.push(shield);group.add(shield);
 bike.add(group);
 const burst=(p:number)=>p<.133||p>.209&&p<.342?2.7:.025;
 return {
  update(seconds:number,lights:boolean,reduced=false){
   const phase=seconds*1.6%1;
   port.emissiveIntensity=lights?(reduced?1:burst(phase)):0;
   starboard.emissiveIntensity=lights?(reduced?1:burst((phase+.5)%1)):0;
  },
  dispose(){
   group.removeFromParent();
   for(const [mesh,source] of swaps)if(mesh.material===finishes.get(source))mesh.material=source;
   for(const material of finishes.values())material.dispose();
   for(const mesh of parts){mesh.geometry.dispose();mesh.material.dispose();}
   sheet?.dispose();
  }
 };
}
