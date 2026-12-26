import {addHistoricTowers,historicVertex,historicGrid,historicSurface} from './historicTowers.ts';
import {addRiverfront,riverVertex,riverGrid,riverSurface} from './riverfront.ts';
import {BufferAttribute,BufferGeometry,Matrix4,Mesh,MeshStandardMaterial,Vector3,type Object3D} from 'three';

// These solids share the limestone draw in detroit-skyline.glb. Identify them
// once, before batching, so adjacent façades never inherit a landmark finish.
// World coordinates are east, elevation and south in metres, ground at y=2.
const penobscot=1,guardian=2,hudson=3,steel=4,beacon=5,limestonePier=6,terracottaPier=7;
const sites=[
 {id:penobscot,x:-3768.64,z:1840.12,angle:.535,first:2202,levels:[
  [132.872,22,20.89],[153.536,17.81,16.92],[167.312,13.41,12.74],[174.2,8.58,8.15]]},
 {id:guardian,x:-3648.43,z:1919.27,angle:.530,first:13701,levels:[[122.95,12.44,41.44]]},
 {id:hudson,x:-3765.50,z:1496.96,angle:.525,first:14964,levels:[
  [145,25.78,15.29],[194,14.90,15.29],[210.9,4.82,15.29],[112,24.97,15.29],[170,14.55,15.29]]}
];
type Site=typeof sites[number];
function identify(position:BufferAttribute,normal:BufferAttribute,tags:Uint8Array){
 for(const site of sites){
  const c=Math.cos(site.angle),s=Math.sin(site.angle);
  const corners=site.id===guardian?14:4;
  let start=site.first,base=2;
  for(const [peak,extentX,extentZ] of site.levels){
   const end=start+5*corners;
   if(end>position.count)return false;
   let roof=0,mx=0,mz=0;
   for(let i=start;i<end;i++){
    const dx=position.getX(i)-site.x,dz=position.getZ(i)-site.z;
    const x=c*dx-s*dz,z=s*dx+c*dz;
    mx=Math.max(mx,Math.abs(x));mz=Math.max(mz,Math.abs(z));
    if(Math.abs(position.getY(i)-(i<start+2*corners?base:peak))>.01)return false;
    if(normal.getY(i)>.99)roof++;
   }
   if(roof!==corners||Math.abs(mx-extentX)>.04||Math.abs(mz-extentZ)>.04)return false;
   tags.fill(site.id,start,end);
   start=end;
   if(site.id===penobscot)base=peak;
  }
 }
 return true;
}

// Geometry for the skyline only. The source roof decks, street geometry,
// collisions and gameplay height queries are deliberately left in place.
function buildDetails(brick:Float32Array,stone:Float32Array,glass:Float32Array,brickIds:Uint8Array,stoneIds:Uint8Array,glassIds:Uint8Array){
 // Write contiguous buffers while emitting faces. Avoid growing four boxed
 // arrays and allocating two scratch vectors for every triangle at startup.
 let positions=new Float32Array(24576*3),normals=new Float32Array(positions.length);
 let indices=new Uint32Array(36864),tags=new Uint8Array(24576);
 let vertices=0,elements=0;
 const n=new Vector3(),ac=new Vector3();
 function vertex(v:Vector3,id:number){
  const offset=3*vertices;
  positions[offset]=v.x;positions[offset+1]=v.y;positions[offset+2]=v.z;
  normals[offset]=n.x;normals[offset+1]=n.y;normals[offset+2]=n.z;
  tags[vertices++]=id;
 }
 function face(id:number,a:Vector3,b:Vector3,d:Vector3,e?:Vector3){
  const k=vertices;
  if(k+4>tags.length||elements+6>indices.length){
   const v=new Float32Array(positions.length*2),w=new Float32Array(v.length);
   const ix=new Uint32Array(indices.length*2),t=new Uint8Array(tags.length*2);
   v.set(positions);w.set(normals);ix.set(indices);t.set(tags);
   positions=v;normals=w;indices=ix;tags=t;
  }
  n.subVectors(b,a).cross(ac.subVectors(d,a)).normalize();
  vertex(a,id);vertex(b,id);vertex(d,id);
  indices[elements++]=k;indices[elements++]=k+1;indices[elements++]=k+2;
  if(e){
   vertex(e,id);
   indices[elements++]=k;indices[elements++]=k+2;indices[elements++]=k+3;
  }
 }
 function local(site:Site){
  const c=Math.cos(site.angle),s=Math.sin(site.angle);
  const point=(x:number,y:number,z:number)=>new Vector3(site.x+x*c+z*s,y,site.z-x*s+z*c);
  return point;
 }
 // Greater Penobscot. A tapered, open steel tower carries the red aviation
 // beacon. Cross braces and collars share the original indexed wall draw.
 const point=local(sites[0]);
 function bar(a:Vector3,b:Vector3,r:number){
  const axis=b.clone().sub(a).normalize();
  const u=new Vector3(Math.abs(axis.y)>.9?1:0,Math.abs(axis.y)>.9?0:1,0).cross(axis).setLength(r);
  const v=new Vector3().crossVectors(axis,u);
  const ring=[u,v,u.clone().negate(),v.clone().negate()];
  for(let j=0;j<4;j++){
   const w=ring[j],next=ring[(j+1)%4];
   face(steel,a.clone().add(w),a.clone().add(next),b.clone().add(next),b.clone().add(w));
  }
 }
 const stages=[[174.2,3.75],[181,2.47],[188,1.64],[195.4,.95],[201.6,.55]];
 const corners=stages.map(([y,r])=>[point(r,y,r),point(r,y,-r),point(-r,y,-r),point(-r,y,r)]);
 for(let level=1;level<corners.length;level++){
  const lower=corners[level-1],upper=corners[level];
  for(let j=0;j<4;j++){
   const next=(j+1)%4;
   bar(lower[j],upper[j],.255);
   bar(upper[j],upper[next],.18);
   bar(lower[j],upper[next],.112);bar(lower[next],upper[j],.112);
  }
 }
 const lens=(i:number,j:number)=>{
  const a=i*Math.PI/6,b=j*Math.PI/5,r=1.83*Math.sin(a);
  return point(r*Math.cos(b),202.85+1.83*Math.cos(a),r*Math.sin(b));
 };
 for(let i=0;i<6;i++)for(let j=0;j<10;j++){
  const a=lens(i,j),b=lens(i,j+1),d=lens(i+1,j+1),e=lens(i+1,j);
  if(i!==0)face(beacon,a,b,d);
  if(i!==5)face(beacon,d,e,a);
 }

 // Guardian. The flat nave is already in the map. Use its short ends for
 // the stepped north tower, smaller octagonal south tower and flagstaff.
 const g=local(sites[1]);
 function tier(z:number,base:number,top:number,w:number,d:number,cut:number,id=guardian){
  const corners=[[-w+cut,d],[w-cut,d],[w,d-cut],[w,-d+cut],[w-cut,-d],[-w+cut,-d],[-w,-d+cut],[-w,d-cut]];
  const ring=(h:number)=>corners.map(([x,dz])=>g(x,h,z+dz));
  const bottom=ring(base),rim=ring(top);
  for(let j=0;j<rim.length;j++){
   const next=(j+1)%rim.length;
   face(id,bottom[j],bottom[next],rim[next],rim[j]);
   face(id,rim[j],rim[next],g(0,top,z));
  }
 }
 tier(34,122.95,131.4,11.9,6.78,3.85);
 tier(34,131.4,134,9.65,5.3,3.12);
 tier(-30.8,122.95,140.8,12.02,10.26,1.16);
 tier(-30.8,140.8,143.2,10.6,9.4,1.5);
 tier(-30.8,143.2,151.9,8.18,7.28,2.8);
 tier(-30.8,151.9,153,7.73,6.95,2.8);
 tier(-30.8,153,155,1.05,1.05,.45,steel);
 tier(-30.8,155,194.6,.22,.22,.12,steel);
 // Use the setbacks as the feet of projecting piers. The back of each
 // pier is embedded in its supporting wall, so only four faces are visible.
 for(let side=0;side<4;side++){
  const turn=side*Math.PI/2,c=Math.cos(turn),s=Math.sin(turn);
  function pier(origin:typeof point,id:number,z:number,offset:number,depth:number,base:number,top:number){
   const corner=(x:number,h:number,d:number)=>origin(x*c+d*s,h,z-x*s+d*c);
   const ring=(y:number)=>{
    const l=offset-.34,r=offset+.34,f=depth+.48,b=depth-.12;
    return [corner(l,y,b),corner(l,y,f),corner(r,y,f),corner(r,y,b)];
   };
   const lower=ring(base),upper=ring(top);
   for(let i=0;i<3;i++)face(id,lower[i],lower[i+1],upper[i+1],upper[i]);
   face(id,upper[0],upper[1],upper[2],upper[3]);
  }
  for(const u of [-6.25,-1.25,1.25,6.25])pier(point,limestonePier,0,u,side%2?8.58:8.15,167.312,174.16);
  for(const u of [-3.75,3.75])pier(g,terracottaPier,-30.8,u,side%2?8.18:7.28,143.2,150.2);
 }
 // Give each independently verified block its own fallback on map changes.
 const historic=addHistoricTowers(brick,stone,brickIds,stoneIds,face);
 addRiverfront(stone,glass,stoneIds,glassIds,face);
 return {positions:positions.subarray(0,vertices*3),normals:normals.subarray(0,vertices*3),
  indices:indices.subarray(0,elements),tags:tags.subarray(0,vertices),historic};
}

export function addDowntownLandmarks(root:Object3D){
 if(!root.name.startsWith('Detroit skyline'))return false;
 const walls=root.children.filter((m):m is Mesh<BufferGeometry,MeshStandardMaterial>=>m instanceof Mesh&&m.material instanceof MeshStandardMaterial&&/^Detroit (brick|limestone|reflective blue glass)$/.test(m.material.name));
 const stone=walls.find(m=>m.material.name==='Detroit limestone');
 if(!stone||walls.length!==3||new Set(walls.map(w=>w.material.name)).size!==3)return false;
 const identity=new Matrix4();
 root.updateWorldMatrix(true,true);
 for(const wall of walls){
  const g=wall.geometry;
  if(!g.attributes.position||!wall.matrixWorld.equals(identity)||!g.index||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity||
     Object.keys(g.attributes).length!==2||Object.keys(g.morphAttributes).length)return false;
  for(const key of ['position','normal']){
   const a=g.getAttribute(key);
   if(!(a instanceof BufferAttribute)||!(a.array instanceof Float32Array)||a.itemSize!==3||a.normalized||a.count!==g.attributes.position.count)return false;
  }
 }
 const source=stone.geometry,position=source.attributes.position,normal=source.attributes.normal,index=source.index!;
 const ids=new Uint8Array(position.count);
 if(!(position instanceof BufferAttribute)||!(normal instanceof BufferAttribute)||!identify(position,normal,ids))return false;
 const brick=walls.find(m=>m.material.name==='Detroit brick')!;
 const glass=walls.find(m=>m.material.name==='Detroit reflective blue glass')!;
 const brickPositions=new Float32Array(brick.geometry.attributes.position.array);
 const stonePositions=new Float32Array(position.array);
 const brickIds=new Uint8Array(brickPositions.length/3),glassIds=new Uint8Array(glass.geometry.attributes.position.count);
 const details=buildDetails(brickPositions,stonePositions,glass.geometry.attributes.position.array as Float32Array,brickIds,ids,glassIds);
 const append=(attr:ArrayLike<number>,more:Float32Array)=>{
  const array=new Float32Array(attr.length+more.length);
  array.set(attr);array.set(more,attr.length);
  return new BufferAttribute(array,3);
 };
 const tagged=new Uint8Array(ids.length+details.tags.length);
 tagged.set(ids);tagged.set(details.tags,ids.length);
 const elements=tagged.length>65535?new Uint32Array(index.count+details.indices.length):new Uint16Array(index.count+details.indices.length);
 elements.set(index.array);
 for(let i=0;i<details.indices.length;i++)elements[index.count+i]=position.count+details.indices[i];
 // Keep the same layout on all three inputs to mergeGeometries. The other
 // walls reuse all unaffected attributes and their original index buffers.
 for(const wall of walls){
  const g=wall.geometry,next=new BufferGeometry();
  const base=wall===brick&&details.historic?new BufferAttribute(brickPositions,3):g.attributes.position;
  next.setAttribute('position',wall===stone?append(stonePositions,details.positions):base);
  next.setAttribute('normal',wall===stone?append(normal.array,details.normals):g.attributes.normal);
  next.setIndex(wall===stone?new BufferAttribute(elements,1):g.index);
  const codes=wall===stone?tagged:wall===brick?brickIds:glassIds;
  next.setAttribute('citySite',new BufferAttribute(codes,1));
  wall.geometry=next;
 }
 return true;
}

// Only tagged vertices need a local projection. Compute bay coordinates from
// the mapped bearing and face normal, not a camera-dependent screen axis.
export const siteVertex=`
attribute float citySite;
varying vec3 cityLandmark;
vec3 projectLandmark(){
${historicVertex}
${riverVertex}
 if(citySite<.5||citySite>3.5)return vec3(citySite,0.,0.);
 vec2 origin,rotation;
 if(citySite<1.5){
  origin=vec2(-3768.64,1840.12);rotation=vec2(.860269,.509841);
 }else if(citySite<2.5){
  origin=vec2(-3648.43,1919.27);rotation=vec2(.862807,.505533);
 }else{
  origin=vec2(-3765.50,1496.96);rotation=vec2(.865324,.501213);
 }
 mat2 basis=mat2(rotation,vec2(-rotation.y,rotation.x));
 vec2 local=basis*(cityWorld.xz-origin),n=basis*cityNormal.xz;
 float across=abs(n.x)>abs(n.y)?local.y:local.x;
 // Move the sample one metre inside each slab on its return walls.
 // Otherwise the thin joint on the main face covers the entire return.
 return vec3(citySite,across,local.x-n.x);
}`;

// Feed the existing continuous gradients, atlas, room and occupancy masks.
// This lets individual windows settle into average coverage at long range.
export const siteGrid=`
float site=floor(cityLandmark.x+.5);
if(site>0.&&site<4.){
 facade.x=cityLandmark.y;
 storey=site==1.?3.444:site==2.?3.78:4.15;
 if(site==2.)cityBrick=1.;
 if(site==3.)cityGlass=1.;
}
${historicGrid}
${riverGrid}`;

export const siteSurface=`
vec3 siteGlow=vec3(0.);
float siteWindows=0.;
if(site>0.&&site<4.){
 float h=cityWorld.y;
 float u=cityLandmark.y;
 float vertical=1.-smoothstep(.26,.82,span.y);
 float horizontal=1.-smoothstep(.18,.73,span.x);
 float row=abs(fract((h-2.)/storey)-.5);
 float course=mix(.67,1.-smoothstep(.30,.37,row),vertical);
 float mullion=abs(fract(u/2.5+.5)-.5);
 float opening=mix(.55,1.-smoothstep(.236,.31,mullion),horizontal);
 vec3 window=(vec3(.012,.028,.041)+texel*.042)*(.56+.5*sheen+.46*variation);
 vec3 finish;
 if(site==3.){
  // Hudson's Tower. Preserve the map's five roof heights and accentuate
  // the slender metal fins between strips of blue curtain wall.
  float x=cityLandmark.z;
  float top=x< -14.89?145.:x< -4.81?194.:x<4.81?210.9:x<14.54?170.:112.;
  float edgeDist=min(min(abs(x+14.89),abs(x-14.54)),abs(abs(x)-4.81));
  float splice=(1.-smoothstep(.17,.42,edgeDist))*horizontal;
  float fin=abs(fract(u/1.61+.5)-.5);
  float fins=mix(.094,1.-smoothstep(.028,.067,fin),horizontal*horizontal);
  float rails=max(fins,splice);
  float cap=smoothstep(top-1.25,top-.55,h);
  float strip=mix(.18,smoothstep(.393,.436,row),vertical);
  float gradient=clamp(.25+.53*ray.y+.26*sheen+.22*edge+.11*sin(ray.x*9.+ray.z*13.),0.,1.);
  vec3 panel=mix(vec3(.009,.043,.073),vec3(.062,.193,.354),gradient);
  panel=(panel+texel*vec3(.05,.072,.098))*(.82+.32*columnGlow)*variation;
  panel*=1.-strip*.58;
  finish=mix(panel,vec3(.43,.51,.52)*(.5+.5*lightSide),max(cap,rails));
  siteWindows=(1.-rails)*(1.-strip)*(1.-cap)*wall;
  siteGlow=(vec3(.004,.016,.043)+vec3(.46,.65,.85)*(.42*cap+.13*splice))*wall;
 }else{
  bool orange=site==2.;
  float grouped=abs(fract(u/7.5+.5)-.5);
  float reveal=mix(.84,1.-smoothstep(.36,.475,grouped),1.-smoothstep(.36,.85,span.x/3.));
  float jamb=1.-smoothstep(.014,.057,abs(mullion-.305));
  float sill=1.-smoothstep(.012,.057,abs(row-.36));
  float frame=opening*reveal;
  float sockets=frame*course;
  vec3 masonry=orange?vec3(.403,.102,.031):vec3(.459,.402,.326);
  masonry=(masonry+texel*.105)*(.82+.18*reveal)*(.92+.08*belts);
  float recess=horizontal*(.13*jamb+.15*sill*vertical*opening);
  float ribs=horizontal*smoothstep(.34,.48,mullion);
  masonry*=1.-frame*(orange?.53:.21)-recess+.105*ribs;
  window*=.72+.34*smoothstep(.03,.28,row)+.27*columnGlow;
  float flood=0.;
  if(orange){
   // Guardian. Polychrome diamond frieze above the orange brick shafts.
   float band=smoothstep(143.,143.35,h)*(1.-smoothstep(150.2,150.65,h));
   float diamond=abs(fract(u/4.45+.5)-.5)+abs((h-146.8)/6.4);
   float line=1.-smoothstep(.057,.103,abs(diamond-.475));
   float facet=1.-smoothstep(.144,.172,diamond);
   vec3 tile=mix(vec3(.012,.029,.057),vec3(.94,.47,.058),line);
   float key=1.-smoothstep(.013,.045,abs(diamond-.306));
   tile=mix(tile,vec3(.68,.85,.81),max(facet,key));
   tile*=1.+.08*(step(.5,fract(u*3.6))+step(.5,fract(h*4.))-1.)*(1.-smoothstep(.025,.08,max(span.x,span.y)));
   tile=mix(tile,vec3(.008,.087,.136),1.-smoothstep(.055,.085,diamond));
   tile=mix(vec3(.32,.181,.061),tile,horizontal*vertical);
   float belt=1.-smoothstep(.31,.63,min(abs(h-122.),min(abs(h-131.2),abs(h-140.6))));
   masonry=mix(masonry,vec3(.9,.61,.33),belt*.91);
   masonry=mix(masonry,tile,band);
   sockets*=1.-max(belt,smoothstep(142.4,143.,h));
   flood=.12*smoothstep(87.,126.,h)+.19*smoothstep(126.,148.,h);
   siteGlow=tile*band*.87+vec3(.74,.43,.19)*belt*.16;
   flood*=1.-.96*band;
  }else{
   float setback=min(min(abs(h-132.4),abs(h-153.16)),min(abs(h-166.87),abs(h-173.7)));
   float cornice=1.-smoothstep(.27,.68,setback);
   sockets*=1.-cornice;
   float pier=smoothstep(121.,134.,h)*reveal*(1.-frame)*(.42+.58*ribs);
   masonry*=1.+.29*cornice+.29*pier;
   // Dark recesses below the fluted limestone caps.
   float arches=smoothstep(168.,169.,h)*(1.-smoothstep(172.4,173.,h));
   sockets=mix(sockets,frame,arches);
   flood=smoothstep(116.,144.,h)*(.26+.27*smoothstep(143.,174.,h))*(.56+.44*reveal);
  }
  finish=mix(masonry,window,sockets);
  siteWindows=sockets*wall;
  siteGlow+=mix(vec3(.92,.74,.52),vec3(1.,.37,.092),float(orange))*flood*(1.-sockets)*wall;
 }
 diffuseColor.rgb=mix(vec3(.118,.117,.113),finish,wall)*shadowLine;
}else if(site==4.){
 diffuseColor.rgb=vec3(.107,.126,.141);
 siteGlow=vec3(.052,.060,.078);
}else if(site==5.){
 diffuseColor.rgb=vec3(.66,.014,.007);
 siteGlow=vec3(1.32,.002,.0005)*(.65+.35*(1.-edge));
}else if(site>5.&&site<=7.){
 float stone=1.-step(6.5,site);
 float trim=smoothstep(149.1,149.3,cityWorld.y)*(1.-stone);
 diffuseColor.rgb=mix(vec3(.46,.156,.04),vec3(.61,.52,.41),max(stone,trim))*lightSide;
 siteGlow=mix(vec3(.28,.09,.015),vec3(.52,.41,.275),max(stone,trim))*lightSide;
}
${historicSurface}
${riverSurface}`;
