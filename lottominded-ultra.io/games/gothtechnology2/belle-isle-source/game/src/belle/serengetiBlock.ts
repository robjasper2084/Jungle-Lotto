import * as T from 'three';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {districts} from './detroitGround.ts';
import {createMeldrumShops,MELDRUM_SHOP_IDS} from './meldrumShops.ts';
import {createSerengetiExterior,SERENGETI_ARRIVAL,SERENGETI_DOOR,SERENGETI_ID} from './serengetiExterior.ts';
import type {ParkTerrain,Point} from './terrain.ts';

// Keep the six city polygons as ground truth, including the two small
// outbuildings past the Beaufait sightline. The uses, court and fit-out
// are an art district proposal. No parcels, road lanes or trails are moved.
export const SERENGETI_BLOCK_IDS=new Set([SERENGETI_ID,...MELDRUM_SHOP_IDS,'detroit-38146','detroit-38147','detroit-404893']);
const angle=SERENGETI_ARRIVAL.yaw, c=Math.cos(angle),s=Math.sin(angle);
export function streetPoint(u:number,v:number):Point{
 return [SERENGETI_DOOR.x+c*u+s*v,SERENGETI_DOOR.z-s*u+c*v];
}
// Keep the road navigation target independent of the Guide's walking start.
// The dismount adds .68 m sideways, placing the walker on the 1.1 m door axis.
const [visitX,visitZ]=streetPoint(.42,-4.6);
export const SERENGETI_VISIT={x:visitX,z:visitZ,yaw:angle};
function local([x,z]:Point):Point{
 x-=SERENGETI_DOOR.x;z-=SERENGETI_DOOR.z;return [x*c-z*s,x*s+z*c];
}
const trees=[[-20,-6.8],[-8,-7.4],[9.1,-7.2],[23,-8.1],[39,-8.3],[56,-8.6],[72,-9],[8.5,12],[17.3,22],[8.5,33],[15,44],[32,45],[53,45],[72,30]];
const lamps=[[-25.2,-6],[-12,-6.9],[5.7,-7],[19,-7.3],[34,-7.8],[49,-8.2],[64,-8.6],[77,-9],[18.5,6.5],[7.4,20],[18.5,37],[-25,43]];
const benches=[[-16,-6.45],[12.9,-6.65],[28,-7.36],[60,-8.16],[13.1,11],[12.8,29],[40,45]];
const sculpture=[13,18];
export function streetFurniture(base:number){
 const boxes:ParkTerrain['boxes']=[];
 function solid(u:number,v:number,w:number,d:number,height:number){
  const points=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([a,b])=>streetPoint(u+a*w/2,v+b*d/2));
  const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
  boxes.push({points,minX:Math.min(...x),maxX:Math.max(...x),minZ:Math.min(...z),maxZ:Math.max(...z),base,height});
 }
 for(const [u,v] of trees)solid(u,v,1.52,1.52,5.8);
 for(const [u,v] of lamps)solid(u,v,.37,.37,4.6);
 for(const [u,v] of benches)solid(u,v,2.12,.65,1.02);
 solid(sculpture[0],sculpture[1],2.82,2.82,4.12);
 return boxes;
}

// One shared paint sheet. Text is drawn in local image space facing the
// avenue. The brick bond and clerestory panes are continuous across bays.
function paint(){
 if(typeof document==='undefined')return null;
 const el=document.createElement('canvas');el.width=el.height=1024;
 const g=el.getContext('2d');if(!g)return null;
 const fields=[
  ['EAST JEFFERSON   /   ATELIERS','#eedbaa','#153133'],
  ['MELDRUM   •   DETROIT','#f7f5de','#18483a'],
  ['RIVERBEND    PRINT  CO.','#ffe1a0','#762e1c'],
  ['S T U D I O    0 2','#fff7e0','#242326'],
  ['GALLERY   ➝    6470','#ffde9b','#152b2c']
 ];
 for(const [i,[txt,fg,bg]] of fields.entries()){
  g.fillStyle=bg;g.fillRect(0,i*112,1024,112);g.strokeStyle=fg;g.lineWidth=2;g.strokeRect(9,i*112+8,1006,96);
  g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='bold 64px Georgia, serif';g.fillText(txt,512,59+i*112,967);
 }
 // Original color studies for two large wall panels.
 for(let i=0;i<2;i++){
  g.save();g.translate(i*512,560);g.beginPath();g.rect(0,0,512,464);g.clip();
  const colors=i?['#102f35','#db9964','#962f2a','#1a7375','#ffc468']:['#832c24','#ca6c37','#174b4f','#1e2d34','#f8c16f'];
  g.fillStyle=colors[0];g.fillRect(0,0,512,464);
  for(let j=0;j<9;j++){
   g.beginPath();g.fillStyle=colors[1+j%4];g.arc(256,401,395-j*43,Math.PI,2*Math.PI);g.fill();
  }
  for(let j=0;j<20;j++){
   g.fillStyle=colors[(j+3)%4];const h=40+Math.sin(7*j)*38;g.fillRect(j*26,452-h,24,h+12);
  }
  g.fillStyle='#fff3cb';g.beginPath();g.arc(i?395:102,94,46,0,2*Math.PI);g.fill();g.restore();
 }
 const map=new T.CanvasTexture(el);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

// Ground contact stays visible even in views beyond the directional
// shadow camera. Paint fine aggregate and contact shade in a single sheet
// shared by the paving, loading apron, rear lot and sculpture court.
function pavementFinish(geometry:T.BufferGeometry){
 const p=geometry.attributes.position;
 const uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){
  uv[i*2]=(p.getX(i)+32)/112;uv[i*2+1]=1-(p.getZ(i)+14)/66;
 }
 geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
 if(typeof document==='undefined')return null;
 const el=document.createElement('canvas');el.width=1120;el.height=660;
 const ctx=el.getContext('2d');if(!ctx)return null;
 const noise=ctx.createImageData(112,66);
 let seed=38146;
 const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<noise.data.length;i+=4){
  const g=224+roll()*30;noise.data[i]=noise.data[i+1]=noise.data[i+2]=g;noise.data[i+3]=255;
 }
 const patch=document.createElement('canvas');patch.width=112;patch.height=66;
 patch.getContext('2d')?.putImageData(noise,0,0);
 ctx.drawImage(patch,0,0,el.width,el.height);
 ctx.fillStyle='#1e212419';
 for(let i=0;i<12400;i++)ctx.fillRect(roll()*1120,roll()*660,roll()*2.6,1);
 ctx.setTransform(10,0,0,10,320,140);
 ctx.shadowColor='#0b1b28a0';ctx.shadowBlur=13;ctx.fillStyle='#4b4640';
 for(const {id,points} of districts.buildings)if(SERENGETI_BLOCK_IDS.has(id)){
  ctx.beginPath();
  points.forEach((p,i)=>{const [x,z]=local(p);if(i)ctx.lineTo(x,z);else ctx.moveTo(x,z);});
  ctx.closePath();ctx.fill();
 }
 const contact=(x:number,z:number,w:number,d:number)=>{
  ctx.save();ctx.translate(x,z);ctx.scale(w,d);
  const shade=ctx.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,'#191a1ec0');shade.addColorStop(.56,'#27262348');shade.addColorStop(1,'#29221400');
  ctx.shadowBlur=0;ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);ctx.restore();
 };
 trees.forEach(([x,z])=>contact(x,z,1.75,1.75));
 lamps.forEach(([x,z])=>contact(x,z,.55,.55));
 benches.forEach(([x,z])=>contact(x,z,1.57,.68));
 contact(sculpture[0],sculpture[1],2.23,2.23);
 const tex=new T.CanvasTexture(el);tex.anisotropy=4;tex.colorSpace=T.SRGBColorSpace;return tex;
}

export function createSerengetiBlock(baseHeight:number){
 const root=new T.Group();root.name='East Jefferson · Meldrum arts block';
 root.add(createSerengetiExterior(baseHeight),createMeldrumShops(baseHeight));
 const work=new T.Group();work.position.set(SERENGETI_DOOR.x,baseHeight,SERENGETI_DOOR.z);work.rotation.y=angle;root.add(work);
 // Bake repeated forms into indexed geometry, grouped only by surface.
 const cube=new T.BoxGeometry(),pillar=new T.CylinderGeometry(.5,.5,1,10),crown=new T.IcosahedronGeometry(.5,1),ring=new T.TorusGeometry(.4,.064,6,32);
 const leaf=new T.IcosahedronGeometry(.5,0);
 const color=new T.Color(),matrix=new T.Matrix4(),vector=new T.Vector3();
 function batch(){
  const xyz:number[]=[],rgb:number[]=[],idx:number[]=[],uv:number[]=[];
  function place(geo:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,hex:number,spin=0,lean=0){
   const start=xyz.length/3,points=geo.attributes.position;
   matrix.makeRotationFromEuler(new T.Euler(0,spin,lean,'YXZ')).scale(vector.set(w,h,d)).setPosition(x,y,z);
   color.setHex(hex);
   for(let i=0;i<points.count;i++){
    vector.fromBufferAttribute(points,i).applyMatrix4(matrix);xyz.push(vector.x,vector.y,vector.z);rgb.push(color.r,color.g,color.b);
   }
   if(geo.index){for(const i of geo.index.array)idx.push(i+start);}
   else for(let i=0;i<points.count;i++)idx.push(start+i);
  }
  function face(x:number,y:number,z:number,w:number,h:number,spin:number,hex:number,r?:number[]){
   const n=xyz.length/3;color.setHex(hex);
   for(const [u,v] of [[1,-1],[-1,-1],[-1,1],[1,1]]){
    xyz.push(x+u*w*.5*Math.cos(spin),y+v*h*.5,z-u*w*.5*Math.sin(spin));rgb.push(color.r,color.g,color.b);
    if(r)uv.push((r[0]+(u<0?r[2]-2:2))/1024,1-(r[1]+(v<0?r[3]-2:2))/1024);
   }
   idx.push(n,n+1,n+2,n,n+2,n+3);
  }
  function finish(name:string,params:T.MeshStandardMaterialParameters){
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
   if(uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
   const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,...params}));mesh.name=name;mesh.receiveShadow=true;work.add(mesh);
   return mesh;
  }
  return {place,face,finish};
 }
 const trim=batch(),lit=batch(),art=batch(),pad=batch();
 const iron=0x243339,brass=0xb88243,stone=0xcab799,walnut=0x9b613b,glass=0x254953;
 function box(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,spin=0){
  trim.place(cube,x,y,z,w,h,d,hex,spin);
 }
 const sign=(x:number,y:number,z:number,w:number,h:number,index:number,spin=0)=>art.face(x,y,z,w,h,spin,0xffffff,
   index<5?[0,112*index,1024,112]:[512*(index-5),560,512,464]);
 // All wall endpoints come from the game. Use a flat parapet behind the
 // coping and set the spans in the actual wall frame (including the taper).
 for(const [id,label] of [['detroit-38146',0],['detroit-38147',2],['detroit-404893',3]] as const){
  const b=districts.buildings.find(b=>b.id===id)!;
  const loop=b.points.map(local),h=b.height;
  const u=loop.map(p=>p[0]),v=loop.map(p=>p[1]);
  const midX=(Math.min(...u)+Math.max(...u))/2,midZ=(Math.min(...v)+Math.max(...v))/2;
  const industrial=label===0;
  const brick=[0xa4573e,0,0xc3926e,0x836451][label];
  for(let k=1;k<loop.length;k++){
   const [a,f]=loop[k-1],[b,g]=loop[k],dx=b-a,dz=g-f,L=Math.hypot(dx,dz);
   const spin=Math.atan2(-dz,dx),x0=(a+b)/2,z0=(f+g)/2;
   // Mapped rings have interiors on the left in (u,v) coordinates.
   function at(t:number,out:number){
    return [x0+(t*dx+out*dz)/L,z0+(t*dz-out*dx)/L] as const;
   }
   function band(t:number,y:number,width:number,height:number,depth:number,tint:number,out=0){
    const [x,z]=at(t,out);box(x,y,z,width,height,depth,tint,spin);
   }
   band(0,h/2,L+.013,h,.14,brick,-.07);
   band(0,.36,L,.72,.12,0x584947);
   band(0,h-.27,L,.2,.17,stone);
   band(0,h+.045,L+.08,.13,.29,iron);
   const front=dx>0&&Math.abs(dz)<.1*L,side=dz<-.7*L;
   if(L<3.2)continue;
   const bays=Math.max(1,Math.round(L/4.6)),pitch=L/bays;
   for(let i=0;i<bays;i++){
    const t=-L/2+pitch*(i+.5);
    band(t-pitch/2+.16,h/2,.3,h,.22,0x773f32);
    const portal=front&&(i===Math.floor(bays/2)||industrial&&i===1);
    if(side&&industrial&&(i===2||i===5)){
     const [x,z]=at(t,.052);sign(x,3.43,z,pitch-.52,5.5,5+i%2,spin);continue;
    }
    for(const upper of [false,true]){
     const width=pitch-.85,y=upper?5.14:portal?1.56:1.9,ht=upper?1.85:portal?3.02:2.15;
     band(t,y,width+.19,ht+.18,.076,iron,.043);
     const [x,z]=at(t,.087);
     const warm=(i+k+(upper?3:0))%5===0;
     (warm?lit:trim).face(x,y,z,width,ht,spin,warm?0xeead65:upper?0x335562:glass);
     band(t,y+.23,width,.065,.085,iron,.098);
     for(const m of portal?[0]:[-.25,0,.25])band(t+m*width,y,.055,ht,.081,iron,.098);
     band(t,y+ht/2+.12,width+.24,.13,.25,stone);
     if(!portal||upper)band(t,y-ht/2-.1,width+.25,.14,.28,stone);
     else for(const m of [-1,1])band(t+m*.16,1.28,.046,.5,.1,brass,.157);
    }
    if(portal){
     band(t,3.24,pitch-.38,.16,1.22,iron,.5);band(t,3.28,pitch-.28,.063,.07,brass,1.12);
     const [x,z]=at(t,.138);sign(x,3.73,z,Math.min(pitch+.13,5.4),.62,label,spin);
    }
   }
  }
  // Thin roof slab with the real tapered outline and raised mechanical curbs.
  const roof=new T.ShapeGeometry(new T.Shape(loop.slice(0,-1).map(([x,z])=>new T.Vector2(x,-z))));
  roof.rotateX(-Math.PI/2);trim.place(roof,0,h-.08,0,1,1,1,0x4b5052);roof.dispose();
  for(const offset of industrial?[-11,0,11]:[0]){
   const x=midX+offset;
   box(x,h+.24,midZ,2.35,.65,1.58,0x848987);box(x,h+.6,midZ,2.48,.1,1.7,0xa6aaa6);
   for(const side of [-.53,.53])trim.place(pillar,x+side,h+.68,midZ,.79,.07,.79,iron);
   for(let j=0;j<5;j++)box(x,h+.025+j*.098,midZ-.801,2.1,.045,.04,iron);
   if(industrial)for(const z of [midZ-11,midZ+11]){
    box(x,h+.05,z,4.25,.26,3.12,iron);box(x,h+.22,z,4,.15,2.9,0x648892);
    for(let j=-1;j<=1;j++)box(x+j,h+.32,z,.09,.06,3,iron);
   }
  }
 }
 // Match Jefferson's changing bearing by following the city centreline.
 // Extend inwards from the existing road edge, staying clear of the ramps
 // along Meldrum and preserving their higher pedestrian support surface.
 const edge= (u:number)=>-10.36-.0283*(u+32.65);
 function paving(u:number,v:number,w:number,d:number,tint:number,top=.075){
  pad.place(cube,u,top-.054,v,w,.108,d,tint);
 }
 for(let i=0;i<52;i++){
  const u=-25.5+2*i,start=edge(u)+.14;
  paving(u,start/2,2,-start,0x817e75,.061);
  for(let j=0;j<4;j++){
   const tone=[0xb3afa1,0xbab7ac,0xb6b1a2,0xb9b5ab][(j*3+i*7+Math.floor(i/5))%4];
   paving(u,start*(1-(j+.5)/4),1.982,-start/4-.021,tone);
  }
  paving(u,start,1.99,.21,0xd5caba,.11);
  if(i%7===2){
   box(u,.094,start+.35,.84,.035,.43,iron);
   for(let j=-4;j<=4;j++)box(u+j*.09,.114,start+.35,.026,.01,.37,0x758081);
  }
 }
 paving(-26.78,13.35,4.4,26.7,0xb7b0a4,.067);
 paving(13,22,14.7,44,0x79746c,.055);
 for(let j=0;j<22;j++)for(let i=0;i<7;i++){
  const x=6.85+2.06*i;
  paving(x,1+j*2,2.041,1.975,((j+i)%6===0?0xb07857:i===0||i===6?0x965941:0xbfa994));
 }
 paving(48.7,2,57,4.06,0xb5afa1,.052);
 paving(68.4,12.5,17.7,25,0x91887e,.05);
 paving(30,46.7,96,7.65,0x676665,.046);
 paving(-18.25,37.5,19.6,24.84,0x53575a,.058);
 for(const x of [-24.9,-22.2,-19.5,-16.8,-14.1,-11.4,-8.7]){
  for(const v of [28.55,45.5])box(x,.069,v,.084,.012,5.22,0xe1dac0);
 }
 // Back-of-house features on the annex and rear lot.
 for(const x of [-4.6,1.15]){
  box(x,1.48,43.27,3.7,2.86,.13,iron);
  for(let j=0;j<15;j++)box(x,.19+j*.18,43.37,3.49,.148,.141,0x657071);
  box(x,3.09,43.68,4.18,.14,1.2,iron);
  lit.place(cube,x,2.995,43.88,1.28,.046,.18,0xfde1a2);
 }
 for(const [x,z] of lamps){
  for(const [y,width,h] of [[.36,.37,.66],[2,.136,3.84],[3.9,.29,.2],[4.06,.47,.1],[4.49,.56,.115],[4.59,.13,.12]]){
   trim.place(pillar,x,y,z,width,h,width,iron);
  }
  lit.place(pillar,x,4.27,z,.4,.37,.4,0xffde91);
  for(const a of [-1,1])box(x+a*.17,4.26,z,.038,.38,.065,brass);
 }
 sign(-25.2,3.26,-6.125,2.6,.37,1);
 sign(19,3.15,-7.43,2.64,.36,4);
 let seed=38145;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(const [x,z] of trees){
  const h=4.55+rand()*1.26;
  box(x,.225,z,1.5,.36,1.5,0x776e62);
  box(x,.43,z,1.57,.12,1.57,stone);box(x,.5,z,1.38,.055,1.38,0x4c6031);
  trim.place(pillar,x,1.99,z,.25,3.38,.25,0x5f4433);
  for(let i=0;i<6;i++){
   const a=i*Math.PI/3+rand()*.43,r=.65+.59*rand(),y=h-1.26+.96*rand();
   const bx=x+Math.cos(a)*r,bz=z-Math.sin(a)*r;
   trim.place(pillar,x+Math.cos(a)*.41,3.07,z-Math.sin(a)*.41,.102,1.94,.102,0x694d37,a,-.54);
   const tone=[0x4f732e,0x44602b,0x5b7131,0x597c39,0x849545,0x728640][i];
   trim.place(leaf,bx,y,bz,1.87,1.73+rand(),1.91,tone,a);
   for(let j=0;j<5;j++){
    const light=rand(),t=a+5*rand()-2.5;
    const tint=light>.8?0x99ad48:light>.56?0x718934:light>.25?0x53712b:0x3e602c;
    trim.place(leaf,bx+.82*Math.cos(t),y+2.07*light-.86,bz+.82*Math.sin(t),.62+rand()*.56,.57+rand()*.7,.77+rand()*.6,tint,t,.62);
   }
  }
  trim.place(crown,x,h-.03,z,2.62,2.51,2.66,0x71883e);
 }
 for(const [x,z] of benches){
  for(const a of [-.8,.8]){
   box(x+a,.29,z,.075,.43,.58,iron);box(x+a,.7,z+.28,.07,.7,.07,iron);
  }
  for(let j=0;j<5;j++)box(x,.52,z-.22+j*.113,2.1,.065,.096,walnut);
  for(let j=0;j<3;j++)box(x,.67+j*.13,z+.265,2.1,.105,.081,walnut);
 }
 // A pair of intersecting cast-bronze arcs marks the walk-through art court.
 const [sx,sz]=sculpture;
 trim.place(pillar,sx,.29,sz,2.82,.48,2.82,0x403933);
 trim.place(pillar,sx,.58,sz,2.55,.13,2.55,stone);
 for(const a of [-.64,.64])trim.place(ring,sx,2.19,sz,2.6,3.62,2.09,a<0?0xc57c33:0x29766f,a);
 for(const z of [7,24,36]){
  for(let i=0;i<15;i++){
   const x=5.8+i*1.035,t=i/14,height=5.28-1.02*4*t*(1-t);
   if(i<14){
    const fall=4.08/14*(1-2*t-1/14);
    trim.place(cube,x+.517,height-fall/2,z,Math.hypot(1.035,fall),.034,.046,iron,0,-Math.atan2(fall,1.035));
   }
   box(x,height-.038,z,.064,.081,.064,iron);lit.place(pillar,x,height-.12,z,.13,.18,.13,0xffcb69);
  }
 }
 const concrete=pad.finish('Meldrum · paving and service court',{roughness:.97});
 concrete.material.map=pavementFinish(concrete.geometry);
 concrete.geometry.applyMatrix4(new T.Matrix4().makeRotationY(angle).setPosition(work.position));
 root.add(concrete);
 trim.finish('East Jefferson · workshops, trees and street furniture',{roughness:.78});
 const glow=lit.finish('East Jefferson · warm interiors and lanterns',{roughness:.48,emissive:0xffb24a,emissiveIntensity:.36});
 const map=paint();
 art.finish('East Jefferson · lettering and murals',{map,roughness:.7,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.18});

 cube.dispose();pillar.dispose();crown.dispose();leaf.dispose();ring.dispose();
 return Object.assign(root,{
  paving:concrete.geometry,
  updateLighting(night:number){glow.material.emissiveIntensity=.07+.89*night;}
 });
}

export function installSerengetiBlock(scene:T.Scene,terrain:ParkTerrain){
 const base=terrain.height(SERENGETI_DOOR.x,SERENGETI_DOOR.z);
 const block=createSerengetiBlock(base);
 // The five shops and the gallery stay put. Doors move in their vertex
 // buffer and the lighting changes on the material. Keep parent/world updates.
 block.traverse(cacheStaticLocalTransform);
 scene.add(block);
 terrain.boxes.push(...streetFurniture(base));
 terrain.roadContact.add(block.paving);
 return block;
}
