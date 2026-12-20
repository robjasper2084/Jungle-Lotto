import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

type Point=[number,number,number];
const carbon=0x121b26, steel=0x697785, white=0xf1f6fc, navy=0x0b284b;

// Paint the shield, side lettering and tail numerals from one decal sheet.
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

 c.beginPath();c.moveTo(34,74);c.lineTo(130,52);c.lineTo(226,74);
 c.quadraticCurveTo(215,174,130,203);c.quadraticCurveTo(45,174,34,74);
 c.fillStyle=ink;c.fill();c.lineWidth=6;c.strokeStyle=gold;c.stroke();
 text('DETROIT',130,95,134,28,paper);text('★',130,174,83,94,gold);
 text('DETROIT',453,75,360,59,blue,true);
 text('POLICE',621,217,713,168,ink,true);

 text('POLICE',252,470,466,203,paper,true);
 text('517',768,475,458,232,ink,true);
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
 const w=.227+.088*Math.sin(v*3.05)-.039*v;
 const foot=1.022+.042*u*u,lip=2.135-.083*u*u-.104*u**6;
 return [w*u,foot+(lip-foot)*v,1.316-.513*v-.047*v*v-(.183-.125*v)*u*u];
}

function windscreen(){
 const surface=new T.BufferGeometry();
 const positions:number[]=[],colors:number[]=[],uv:number[]=[],faces:number[]=[];
 const n=24,m=9;
 for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
  const v=.14+.86*j/m,u=2*i/n-1,k=j*(n+1)+i;
  positions.push(...screenPoint(u,v));uv.push(i/n,v);
  // Smoked lower band fading to a lightly tinted clear field.
  colors.push(.033,.097,.146,.153+.27*(1-v)**4+.077*u**6);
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
  if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return;
  const original=o.material,handlebar=o.name==='Flight handlebar';
  if(!handlebar&&!original.name.startsWith('Higgsfield_Bike_PBR'))return;
  let finish=finishes.get(original);
  if(!finish){
   finish=handlebar?original.clone():patrolFinish(original);
   if(handlebar)finish.color.setHex(0x244163);
   finishes.set(original,finish);
  }
  swaps.set(o,original);o.material=finish;
 });

 const shell:T.BufferGeometry[]=[],labels:T.BufferGeometry[]=[],red:T.BufferGeometry[]=[],blue:T.BufferGeometry[]=[];
 function paint(g:T.BufferGeometry,color:number,target=shell){
  const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3),c=new T.Color(color);
  for(let i=0;i<attr.count;i++)attr.setXYZ(i,c.r,c.g,c.b);
  g.setAttribute('color',attr);
  target.push(g.index?g.toNonIndexed():g);
 }
 function rail(points:Point[],r:number,color:number){
  const arc=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  paint(new T.TubeGeometry(arc,Math.max(2,(points.length-1)*3),r,8,false),color);
 }
 // Loft the cowl from transverse sections. A station defines fore/aft
 // position, half breadth, keel and crown in the unscaled bike frame.
 type Surface=(u:number,v:number)=>Point;
 type Station=[number,number,number,number];
 const signed=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),.72);
 function loft(stations:Station[]){
  const spline=new T.CatmullRomCurve3(stations.map(([z,w,low])=>new T.Vector3(z,w,low)),false,'catmullrom',.45);
  const top=new T.CatmullRomCurve3(stations.map(([z,,,high])=>new T.Vector3(z,high,0)),false,'catmullrom',.45);
  return (u:number,a:number,s:number,gap=0):Point=>{
   const {x:z,y:w,z:low}=spline.getPoint(u),high=top.getPoint(u).y;
   const y=signed(Math.cos(a)),x=signed(Math.sin(a));
   return [s*x*(w*(1-.07*y)+gap),(high+low)/2+((high-low)/2+gap)*y,z];
  };
 }
 function surface(fn:Surface,nu:number,nv:number,color:number,batch=shell,rect=[0,1,1,0]){
  const pos:number[]=[],uv:number[]=[],index:number[]=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
   const u=i/nu,v=j/nv,k=j*(nu+1)+i;
   pos.push(...fn(u,v));
   uv.push(T.MathUtils.lerp(rect[0],rect[2],u),T.MathUtils.lerp(rect[1],rect[3],v));
   if(i<nu&&j<nv)index.push(k,k+nu+1,k+1,k+1,k+nu+1,k+nu+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);g.computeVertexNormals();paint(g,color,batch);
 }
 const nose=loft([
  [.272,.292,.87,1.205],[.368,.44,.763,1.282],[.536,.466,.758,1.323],
  [.816,.424,.767,1.306],[1.09,.351,.777,1.204],[1.347,.279,.783,1.06],
  [1.535,.204,.774,.948],[1.666,.115,.768,.857],[1.725,.001,.8,.803]
 ]);
 const tail=loft([
  [-.727,.224,.785,1.01],[-.823,.332,.723,1.083],[-.971,.442,.711,1.124],
  [-1.164,.464,.738,1.147],[-1.34,.418,.796,1.147],[-1.50,.318,.877,1.113],
  [-1.599,.149,.953,1.062],[-1.623,.001,1.004,1.007]
 ]);
 const gold=0xe1b668,blueLine=0x127bd5,graphite=0x232e3a;
 // Dark monocoque with pearl cheek panels, gold pinstripes and a
 // continuous black air inlet following the chine on each side.
 for(const s of [-1,1]){
  const lamps=s>0?blue:red,lens=s>0?0x167aff:0xe4122f;
  const skin=(body:typeof nose,a:number,b:number,top:(t:number)=>number,base:(t:number)=>number,
   gap:number,tone:number,batch=shell,n=16,m=4)=>
   surface((u,v)=>body(T.MathUtils.lerp(a,b,u),T.MathUtils.lerp(top(u),base(u),v),s,gap),n,m,tone,batch);
  const stripe=(body:typeof nose,a:number,b:number,y:(u:number)=>number,w:number,gap:number,tone:number,batch=shell)=>
   skin(body,a,b,y,u=>y(u)+w,gap,tone,batch,20,1);
  const pin=(body:typeof nose,a:number,b:number,y:(u:number)=>number,r:number,gap:number,tone:number,batch=shell)=>{
   const points=Array.from({length:17},(_,i)=>new T.Vector3(...body(T.MathUtils.lerp(a,b,i/16),y(i/16),s,gap)));
   paint(new T.TubeGeometry(new T.CatmullRomCurve3(points),18,r,6,false),tone,batch);
  };
  surface((u,v)=>nose(u,v*Math.PI,s),32,16,navy);
  surface((u,v)=>tail(u,v*Math.PI,s),28,16,navy);
  const brow=(u:number)=>.48+.53*u*u;
  const sill=(u:number)=>1.82-.29*u+.17*Math.sin(u*Math.PI);
  skin(nose,.112,.817,brow,sill,.005,white,shell,24,9);
  stripe(nose,.112,.817,brow,.056,.009,gold);
  stripe(nose,.112,.817,u=>sill(u)-.135,.13,.009,blueLine);
  stripe(nose,.112,.817,u=>sill(u)-.169,.028,.009,navy);
  skin(nose,.1,.76,u=>1.83-.21*u+.18*Math.sin(u*Math.PI),u=>2.57-.94*u,.006,carbon);
  for(let i=0;i<3;i++){
   const edge=(u:number)=>1.977+.175*i-(.4+.13*i)*u;
   stripe(nose,.15,.62,edge,.033,.012,steel);
  }
  // Project the unit lettering onto the curved panel with its own UVs.
  surface((u,v)=>{
   const t=s===1?1-u:u;
   return nose(.169+.419*t+.012*v,.827+.07*t+v*(.749-.091*t),s,.014);
  },20,6,white,labels,[.006,.995,.994,.505]);
  // Recessed, swept headlight blades. The dark rim extends aft beyond the lens.
  const arc=(u:number)=>1.051-.46*u+.41*u*u;
  skin(nose,.579,.932,u=>arc(u)-.11+.31*u**3,u=>arc(u)+.27+.32*Math.sin(Math.PI*u*.92),.018,carbon,shell,18,6);
  pin(nose,.603,.907,u=>.97+.16*u,.017,.021,lens,lamps);
  pin(nose,.637,.873,u=>1.22+.16*u,.010,.024,0xe2f6ff);
  pin(nose,.555,.792,u=>.708+.08*u,.005,.009,steel);
  // The rear cases form a single upswept tail with seams along the shoulders.
  const spine=(u:number)=>.674+.72*u*u-.13*Math.sin(Math.PI*u);
  const keel=(u:number)=>2.39-.77*u;
  skin(tail,.125,.846,spine,keel,.006,white,shell,23,9);
  stripe(tail,.125,.846,spine,.054,.01,gold);
  stripe(tail,.125,.846,u=>keel(u)-.17,.153,.011,blueLine);
  stripe(tail,.125,.846,u=>keel(u)-.212,.037,.011,navy);
  stripe(tail,.17,.75,u=>.43+.23*u,.055,.006,carbon);
  pin(tail,.22,.684,u=>.483+.15*u,.008,.008,steel);
  skin(tail,.565,.926,u=>1.13-.32*u,u=>1.94-.9*u,.015,carbon);
  pin(tail,.6,.892,u=>1.32-.28*u,.024,.024,lens,lamps);
  pin(tail,.53,.786,u=>1.77-.141*u,.012,.022,0xff3036);
  surface((u,v)=>{
   const t=s===1?u:1-u;
   return tail(.226+.254*t+.009*v,1.07+.07*t+v*(.85-.282*t),s,.016);
  },13,6,white,labels,[.505,.49,.995,.005]);
  // Low-profile rubber guard follows the front duct. Keep the fan path open.
  rail([[s*.157,.754,1.574],[s*.152,.755,1.729],[s*.171,.657,1.81],
   [s*.243,.488,1.765],[s*.306,.457,1.621],[s*.323,.49,1.542]],.026,carbon);
  rail([[s*.155,.701,1.791],[s*.179,.63,1.807],[s*.222,.527,1.785]],.032,graphite);
  rail([[s*.178,.626,1.792],[s*.442,.615,1.669],[s*.681,.612,1.418],[s*.786,.622,1.09]],.018,steel);
  // Trim follows the fan surround, outside the moving blades.
  rail([[s*.279,.72,1.602],[s*.52,.72,1.456],[s*.694,.718,1.189],[s*.743,.715,.987]],.018,navy);
  rail([[s*.279,.734,1.608],[s*.52,.734,1.462],[s*.694,.732,1.195],[s*.743,.729,.993]],.008,white);
 }
 rail([[-.151,.719,1.777],[0,.742,1.798],[.151,.719,1.777]],.021,graphite);
 rail([[-.24,.495,1.757],[0,.507,1.799],[.24,.495,1.757]],.021,carbon);
 for(let i=0;i<3;i++)rail([[-.148,.557+i*.048,1.744],[0,.566+i*.048,1.77],[.148,.557+i*.048,1.744]],.011,graphite);

 // Taper the rear spine into a brake-lamp bezel that meets the stock plate.
 const brake=loft([[-1.36,.218,.815,1.11],[-1.531,.243,.827,1.081],
  [-1.68,.219,.887,1.043],[-1.766,.182,.915,1.022]]);
 for(const side of [-1,1]){
  surface((u,v)=>brake(u,v*Math.PI,side),12,10,graphite);
  rail([[side*.194,.91,-1.566],[side*.209,.866,-1.727],[side*.21,.838,-1.808]],.017,carbon);
  rail([[side*.231,1.047,-1.417],[side*.192,1.023,-1.616],[side*.138,.991,-1.756]],.008,steel);
 }
 surface((u,v)=>brake(1,v*Math.PI,2*u-1),2,10,carbon);
 // The screen sweeps back from the cowl, narrowing above the mirrors.
 const edge=(v:number)=>Array.from({length:21},(_,i)=>screenPoint(i/10-1,v));
 rail(edge(1),.0043,0x86aab9);
 rail(edge(.14),.009,graphite);
 surface((u,v)=>screenPoint(2*u-1,.14-.187*v),24,5,navy);
 surface((u,v)=>nose(.593+.13*v,(2*u-1)*.617,1,.011),20,7,white,labels,[.005,.49,.495,.005]);

 for(const s of [-1,1]){
  rail([0,.15,.34,.57,.78,.91,1].map(v=>screenPoint(s,v)),.0065,graphite);
  rail([[s*.315,1.215,.658],screenPoint(s,.301),screenPoint(s,.17),[s*.235,1.085,1.168]],.014,carbon);
  for(const v of [.174,.29]){
   const [x,y,z]=screenPoint(s,v);
   paint(new T.CylinderGeometry(.02,.02,.022,10).rotateX(Math.PI/2).translate(x,y,z+.006),carbon);
   paint(new T.CylinderGeometry(.012,.012,.012,6).rotateX(Math.PI/2).translate(x,y,z+.02),0xadbcc7);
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
 mount(labels,'517 • Detroit Police livery',{map:sheet,alphaTest:.36,alphaToCoverage:true,roughness:.4,side:T.DoubleSide});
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
