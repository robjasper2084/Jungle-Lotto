import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Camera-space millimetres, looking down -Z. The three cinema bodies share
 * a 71 mm focus ring and the same mounting plate, but different LCD depths.
 * Skin each continuous curved section with tapered, elliptical cross sections.
 * The entire view model, including the sleeves, shares one draw and material. */
type Row=[x:number,y:number,z:number,radius:number,depth?:number];
export function makePhotoGrip(armored=false){
 const pieces:T.BufferGeometry[]=[],press:number[]=[];
 const sleeve=armored?0x333e38:0x191b1e,cuff=armored?0x1b2525:0x343334;
 const skin=armored?0x26302e:0xa5694e,tip=armored?0x222a29:0xb07558;
 const strap=armored?0x454e45:0x262526;
 function add(g:T.BufferGeometry,color:number,trigger=false){
  const p=g.getAttribute('position'),c=new T.Color(color);
  const shades=new T.BufferAttribute(new Float32Array(3*p.count),3);
  for(let i=0;i<p.count;i++){
   shades.setXYZ(i,c.r,c.g,c.b);
   // Curl only the distal index segment. The finger and release button
   // move together, without pushing the other fingertips through the grip.
   press.push(0,0,trigger?T.MathUtils.smoothstep(-p.getZ(i),110,143)*.0045:0);
  }
  g.scale(.001,.001,.001);g.setAttribute('color',shades);pieces.push(g);
 }
 function pad(color:number,p:number[],r:number[],turn=0,trigger=false){
  add(new T.SphereGeometry(1,18,12).scale(r[0],r[1],r[2]).rotateY(turn).translate(p[0],p[1],p[2]),color,trigger);
 }
 function sweep(color:number,rows:Row[],along:T.Vector3,trigger=false){
  const path=new T.CatmullRomCurve3(rows.map(([x,y,z])=>new T.Vector3(x,y,z)));
  const sides=16,steps=(rows.length-1)*4,vertices:number[]=[],index:number[]=[],uv:number[]=[];
  let across=along.clone();
  for(let j=0;j<=steps;j++){
   const t=j/steps,i=Math.min(rows.length-2,Math.floor(j/4)),a=rows[i],b=rows[i+1],mix=j/4-i;
   const w=T.MathUtils.lerp(a[3],b[3],mix),h=T.MathUtils.lerp(a[4]??a[3],b[4]??b[3],mix);
   const p=path.getPoint(t),dir=path.getTangent(t);
   across.addScaledVector(dir,-dir.dot(across)).normalize();
   const other=dir.clone().cross(across);
   for(let k=0;k<sides;k++){
    const theta=2*Math.PI*k/sides;
    vertices.push(...p.clone().addScaledVector(across,w*Math.cos(theta)).addScaledVector(other,h*Math.sin(theta)).toArray());
    uv.push(k/sides,t);
    if(j){const u=j*sides+k,v=j*sides+(k+1)%sides;index.push(u-sides,v-sides,u,v-sides,v,u);}
   }
  }
  const end=steps*sides;
  for(let i=1;i<sides-1;i++)index.push(0,i+1,i,end,end+i,end+i+1);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();add(g,color,trigger);
 }
 const x=new T.Vector3(1,0,0),y=new T.Vector3(0,1,0),z=new T.Vector3(0,0,1);
 // Bolt a side grip to the existing base plate, below the fold-out monitor.
 add(new T.BoxGeometry(68,19,35).translate(118,-71,-103),0x454b4d);
 sweep(0x171d1e,[[148,-153,-105,13,17],[148,-146,-105,17,23],[148,-113,-105,17,24],[148,-74,-105,18,27],[147,-44,-105,20,26],[147,-37,-105,15,20]],x);
 pad(0x873931,[145,-55,-133],[9,8,5],0,true);
 // Trigger hand. The wrist and sleeve overlap through the entire cuff.
 sweep(sleeve,[[335,-429,520,85],[298,-345,393,76],[255,-256,282,71],[215,-191,155,58],[193,-142,36,44],[190,-128,4,43]],x);
 sweep(cuff,[[195,-146,45,45],[194,-141,33,47],[191,-131,8,44],[189,-124,-3,40]],x);
 sweep(strap,[[194,-143,38,46],[193,-140,32,48],[193,-138,28,47]],x);
 sweep(skin,[[196,-140,29,31,32],[190,-123,-5,32,33],[184,-105,-48,41,30],[181,-96,-78,47,24],[181,-94,-103,45,18],[178,-96,-120,38,13],[177,-98,-124,32,9]],y);
 for(let i=0;i<4;i++){
  const h=-56-23*i,r=11.3-i*.55,short=i===3?9:0;
  sweep(skin,[[183,h-3,-100,r],[178,h,-123+short*.6,r*1.03],[164,h,-138+short,r],[144+short,h-1,-140+short,r*.91],[130+short,h-4,-132+short,r*.8],[126+short,h-7,-125+short,3]],y,i===0);
  pad(tip,[180,h,-111],[11,r,14],0,i===0);
 }
 sweep(skin,[[184,-102,-48,20],[168,-85,-55,19],[156,-69,-65,15],[138,-61,-74,13],[126,-62,-82,11],[121,-64,-87,4]],y);
 // Left palm cradles the focus ring from below, with the thumb on its
 // outside edge. It stays behind the extendible section on every lens.
 sweep(sleeve,[[-420,-481,470,81],[-354,-390,332,77],[-267,-275,142,69],[-188,-189,-29,59],[-121,-139,-133,46],[-102,-117,-165,41]],x);
 sweep(cuff,[[-122,-139,-134,46],[-116,-132,-147,46],[-104,-118,-168,43],[-95,-111,-178,38]],x);
 sweep(strap,[[-122,-139,-135,47],[-118,-135,-141,48],[-116,-133,-145,46]],x);
 sweep(skin,[[-114,-132,-145,33,30],[-92,-111,-178,34,28],[-70,-93,-210,43,26],[-47,-84,-242,46,22],[-25,-85,-258,43,18],[-13,-85,-267,38,13],[-3,-86,-270,34,9]],z);
 for(let i=0;i<4;i++){
  const depth=-298+22*i,r=10.7-.62*i,s=i===3?8:0;
  sweep(skin,[[-32,-85,depth+6,r],[-2,-85,depth,r],[25,-81,depth,r],[47-s,-71,depth,r*.94],[63-s,-55+s,depth-2,r*.89],[70-s,-43+s,depth-5,r*.73],[72-s,-40+s,depth-6,3]],z);
 }
 sweep(skin,[[-82,-103,-206,18],[-88,-78,-222,17],[-84,-50,-245,14],[-82,-24,-258,13],[-82,-5,-263,11],[-82,1,-264,4]],z);
 if(armored){
  pad(strap,[198,-94,-76],[8,37,29],.04);
  for(let i=0;i<4;i++)pad(cuff,[197,-61-22*i,-98],[7,9,11],-.1);
  sweep(strap,[[-242,-245,98,68],[-236,-239,85,69],[-229,-231,71,66]],x);
  sweep(strap,[[256,-257,285,73],[252,-250,275,75],[248,-243,261,73]],x);
 }else{
  pad(0xb87d62,[131,-54,-74],[8,2,9],-.35);
  pad(0xb87d62,[-91,-11,-260],[2,9,7],.12);
 }
 const geometry=mergeGeometries(pieces)!;pieces.forEach(g=>g.dispose());
 geometry.morphTargetsRelative=true;
 const release=new T.Float32BufferAttribute(press,3);release.name='Shutter';geometry.morphAttributes.position=[release];
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.68,metalness:.025}));
 mesh.name='Camera grip · trigger and focus ring';mesh.frustumCulled=false;mesh.castShadow=false;
 return mesh;
}

/** A padded bail on the accessory shoe. Keep the camera's weight below
 * the palm. The studio reels need a higher arch than the other two bodies. */
export function cameraBail(studio:boolean){
 const height=studio?.406:.247;
 const points=[[0,.1,.075],[0,height-.039,.075],[.067,height,.072],[.072,height,.055],[.072,height,-.055],[.067,height,-.072],[0,height-.039,-.075],[0,.1,-.075]];
 const grip=new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),48,.014,14);
 const mesh=new T.Mesh(grip,new T.MeshStandardMaterial({color:0x23292b,metalness:.22,roughness:.7}));
 mesh.name='Padded cinema carry handle';mesh.position.set(-.072,-height,0);
 return mesh;
}
