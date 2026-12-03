import * as T from 'three';

/** Original species-informed aquatic game geometry. All Y coordinates are
 * relative to the local WATER SURFACE, not terrain height or the river datum.
 * The short submerged stalks are authored supports, not measured bathymetry.
 * These shared opaque sources are instanced in dedicated canal-margin zones;
 * existing lake habitat is retained. This module does not place or remove plants.
 */
export const CANAL_FLORA_SPECIES=['fragrant-water-lily','yellow-pond-lily','pickerelweed','broadleaf-arrowhead'] as const;
export type CanalFloraSpecies=typeof CANAL_FLORA_SPECIES[number];
export type CanalFloraDetail='near'|'far';
export type CanalFloraPart=0|1|2;
export interface CanalFloraSpec {
 scientificName:string;
 waterForm:'floating-leaved'|'emergent';
 leafShape:string;
 inflorescence:string;
 supportBottomMeters:number;
 nominalHeightAboveWaterMeters:number;
 /** Calendar envelope for this summer art state; not a local bloom forecast. */
 summerFlowerMonths:readonly number[];
 references:readonly string[];
}
const michiganPlants='https://www.michigan.gov/-/media/Project/Websites/egle/Documents/Programs/WRD/ANC/common-aquatic-plants-michigan.pdf';
export const CANAL_FLORA_SPECS:Readonly<Record<CanalFloraSpecies,CanalFloraSpec>>={
 'fragrant-water-lily':{scientificName:'Nymphaea odorata',waterForm:'floating-leaved',leafShape:'circular-split-pad',inflorescence:'white-many-petalled-flower',supportBottomMeters:-.35,nominalHeightAboveWaterMeters:.10,summerFlowerMonths:[6,7,8,9],references:[michiganPlants,'https://harvest.cals.ncsu.edu/plantguidedb/index.cfm?ViewPlantID=10682','https://mnfi.anr.msu.edu/communities/description/10651']},
 'yellow-pond-lily':{scientificName:'Nuphar variegata',waterForm:'floating-leaved',leafShape:'elliptical-deeply-notched-pad',inflorescence:'yellow-cup-six-petal-like-sepals',supportBottomMeters:-.35,nominalHeightAboveWaterMeters:.20,summerFlowerMonths:[6,7,8,9],references:[michiganPlants,'https://www.mvp.usace.army.mil/Portals/57/docs/regulatory/WetlandBook/Part%201%20-%20Introduction%2C%20Key%20to%20Plant%20Communities%2C%20Shallow%20Open%20Water%20Communities.pdf','https://mnfi.anr.msu.edu/communities/description/10651']},
 pickerelweed:{scientificName:'Pontederia cordata',waterForm:'emergent',leafShape:'elongated-heart-leaf',inflorescence:'violet-blue-tubular-spike',supportBottomMeters:-.35,nominalHeightAboveWaterMeters:1.02,summerFlowerMonths:[6,7,8,9],references:[michiganPlants,'https://harvest.cals.ncsu.edu/plantguidedb/index.cfm?ViewPlantID=10703','https://www.canr.msu.edu/news/top-10-native-plants-for-shorelines-that-are-easy-to-find']},
 'broadleaf-arrowhead':{scientificName:'Sagittaria latifolia',waterForm:'emergent',leafShape:'sagittate-three-point-leaf',inflorescence:'white-three-petalled-flowers-in-whorls',supportBottomMeters:-.35,nominalHeightAboveWaterMeters:.88,summerFlowerMonths:[6,7,8,9],references:[michiganPlants,'https://harvest.cals.ncsu.edu/plantguidedb/index.cfm?ViewPlantID=10729','https://plants.ces.ncsu.edu/plants/sagittaria-latifolia/']},
};
export interface CanalFloraModel {
 species:CanalFloraSpecies;
 detail:CanalFloraDetail;
 geometry:T.BufferGeometry;
 material:T.MeshStandardMaterial;
 bounds:{minY:number;maxY:number;heightMeters:number;radiusMeters:number};
 triangleCount:number;
 leafCount:number;
 /** Flower heads / spikes, rather than the number of tiny spike florets. */
 flowerCount:number;
 waterSurfaceY:0;
}
type P=readonly[number,number,number];
type Outline=readonly(readonly[number,number])[];
const TAU=Math.PI*2;
const point=(p:P)=>new T.Vector3(...p);
const pigment=(hex:number,shade=1)=>new T.Color(hex).multiplyScalar(shade);

class AquaticBuilder {
 readonly positions:number[]=[];readonly normals:number[]=[];readonly colors:number[]=[];readonly parts:number[]=[];
 leafCount=0;flowerCount=0;
 triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:T.Color,part:CanalFloraPart){
  const n=b.clone().sub(a).cross(c.clone().sub(a));
  if(n.lengthSq()<1e-22)throw Error('Degenerate canal flora triangle');
  n.normalize();
  for(const p of [a,b,c]){this.positions.push(p.x,p.y,p.z);this.normals.push(n.x,n.y,n.z);this.colors.push(color.r,color.g,color.b);this.parts.push(part);}
 }
 stalk(a:T.Vector3,b:T.Vector3,radius:number,sides:number,color=0x667b42,part:CanalFloraPart=0){
  const d=b.clone().sub(a).normalize(),ref=Math.abs(d.y)>.95?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
  const u=d.clone().cross(ref).normalize(),v=d.clone().cross(u).normalize(),low:T.Vector3[]=[],high:T.Vector3[]=[];
  for(let i=0;i<sides;i++){
   const n=u.clone().multiplyScalar(Math.cos(i*TAU/sides)).addScaledVector(v,Math.sin(i*TAU/sides)),p=a.clone().addScaledVector(n,radius);
   // Clip only the submerged support's basal ring to its stated water-relative
   // plane. Moving the whole plant would incorrectly shift floating pads.
   if(a.y===-.35)p.y=-.35;
   low.push(p);high.push(b.clone().addScaledVector(n,radius*.76));
  }
  for(let i=0;i<sides;i++){
   const j=(i+1)%sides,c=pigment(color,.91+(i%3)*.04);
   this.triangle(low[i],low[j],high[i],c,part);this.triangle(low[j],high[j],high[i],c,part);
   this.triangle(a,low[j],low[i],c,part);this.triangle(b,high[i],high[j],c,part);
  }
 }
 ribbon(points:T.Vector3[],widths:number[],side:T.Vector3,color:number,part:CanalFloraPart){
  const left=points.map((p,i)=>p.clone().addScaledVector(side,widths[i])),right=points.map((p,i)=>p.clone().addScaledVector(side,-widths[i]));
  for(let i=0;i<points.length-1;i++){
   const c=pigment(color,.94+(i%3)*.025);
   if(widths[i]===0)this.triangle(points[i],left[i+1],right[i+1],c,part);
   else if(widths[i+1]===0)this.triangle(left[i],points[i+1],right[i],c,part);
   else{this.triangle(left[i],left[i+1],right[i],c,part);this.triangle(left[i+1],right[i+1],right[i],c,part);}
  }
 }
 pad(center:T.Vector3,rx:number,rz:number,yaw:number,detail:CanalFloraDetail,elliptical:boolean){
  const count=detail==='near'?96:24,gap=elliptical?.25:.15;
  const root=center.clone(),rim:T.Vector3[]=[],rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw);
  for(let i=0;i<=count;i++){
   const angle=gap+(TAU-gap*2)*i/count;
   const p=new T.Vector3(Math.cos(angle)*rx,.0015*Math.sin(angle*2),Math.sin(angle)*rz).applyQuaternion(rotation).add(center);rim.push(p);
  }
  // The unfilled angular sector creates a genuine open notch to the stalk.
  for(let i=0;i<count;i++){
   this.triangle(root,rim[i+1],rim[i],pigment(elliptical?0x587843:0x4b763d,.91+(i%7)*.018),1);
   if(detail==='near'){
    const a=rim[i].clone().add(new T.Vector3(0,-.0025,0)),b=rim[i+1].clone().add(new T.Vector3(0,-.0025,0));
    this.triangle(rim[i],a,rim[i+1],pigment(elliptical?0x6a7150:0x69534f),1);
    this.triangle(a,b,rim[i+1],pigment(elliptical?0x6a7150:0x69534f),1);
   }
  }
  if(detail==='near')for(let j=1;j<12;j++){
   const i=Math.floor(j*count/12),end=rim[i].clone().lerp(root,.10).add(new T.Vector3(0,.0007,0));
   const start=root.clone().lerp(end,.08).add(new T.Vector3(0,.0007,0)),middle=start.clone().lerp(end,.55);
   const side=end.clone().sub(start).cross(new T.Vector3(0,1,0)).normalize();
   this.ribbon([start,middle,end],[.0003,.00065,0],side,elliptical?0x819354:0x7d9254,1);
  }
  this.leafCount++;
 }
 blade(root:T.Vector3,length:number,outline:Outline,yaw:number,lean:number,detail:CanalFloraDetail,arrow:boolean){
  const q=new T.Quaternion().setFromEuler(new T.Euler(lean,yaw,0));
  const transform=(x:number,y:number,z:number)=>new T.Vector3(x*length,y*length,z*length).applyQuaternion(q).add(root);
  const vertices=outline.map(([x,y])=>transform(x,y,-Math.abs(x)*.07)),middle=transform(0,.40,.035);
  // A fan preserves the pointed basal lobes/heart notch in both LODs.
  for(let i=0;i<vertices.length;i++)this.triangle(middle,vertices[i],vertices[(i+1)%vertices.length],pigment(arrow?0x507640:0x497446,.93+(i%3)*.035),1);
  if(detail==='near'){
   const veins=arrow?[0,2,3,4,5,6]:[0,2,4,5,6,8];
   for(const i of veins){
    const tip=vertices[i%vertices.length].clone().lerp(middle,.10).add(new T.Vector3(0,0,.0006));
    const start=middle.clone().lerp(root,.80),mid=start.clone().lerp(tip,.55),side=tip.clone().sub(start).cross(new T.Vector3(0,0,1)).normalize();
    this.ribbon([start,mid,tip],[.0004,.0008,0],side,0x849350,1);
   }
  }
  this.leafCount++;
 }
 dome(center:T.Vector3,radius:number,height:number,sides:number,color:number){
  const top=center.clone().add(new T.Vector3(0,height,0));
  for(let i=0;i<sides;i++){
   const a=i*TAU/sides,b=(i+1)*TAU/sides;
   this.triangle(top,center.clone().add(new T.Vector3(Math.cos(b)*radius,0,Math.sin(b)*radius)),center.clone().add(new T.Vector3(Math.cos(a)*radius,0,Math.sin(a)*radius)),pigment(color,.94+(i%3)*.025),2);
  }
 }
 finish(){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));g.setAttribute('ecologyPart',new T.Float32BufferAttribute(this.parts,1));g.computeBoundingBox();g.computeBoundingSphere();return g;
 }
}

function petal(builder:AquaticBuilder,center:T.Vector3,angle:number,length:number,width:number,rise:number,tipHeight:number,color:number,detail:CanalFloraDetail){
 const n=detail==='near'?7:3,axis=new T.Vector3(Math.cos(angle),0,Math.sin(angle)),side=new T.Vector3(-Math.sin(angle),0,Math.cos(angle)),points:T.Vector3[]=[],widths:number[]=[];
 for(let i=0;i<=n;i++){const t=i/n;points.push(center.clone().addScaledVector(axis,length*t).add(new T.Vector3(0,Math.sin(t*Math.PI)*rise+t*t*tipHeight,0)));widths.push(i===0||i===n?0:Math.sin(t*Math.PI)*width);}
 builder.ribbon(points,widths,side,color,2);
}

function floating(builder:AquaticBuilder,species:'fragrant-water-lily'|'yellow-pond-lily',detail:CanalFloraDetail){
 const yellow=species==='yellow-pond-lily',near=detail==='near';
 const sites:readonly P[]=yellow?[[.18,.027,.10],[-.18,.024,.08],[-.04,.031,-.19]]:[[.16,.025,.11],[-.15,.023,.10],[-.05,.030,-.17]];
 for(let i=0;i<sites.length;i++){
  const center=point(sites[i]),size=1+(i-1)*.06;
  builder.pad(center,(yellow?.125:.135)*size,(yellow?.175:.132)*size,i*2.38+.4,detail,yellow);
  builder.stalk(new T.Vector3(center.x*.25,-.35,center.z*.25),center,.0045,near?7:4,0x68794b);
 }
 const center=new T.Vector3(.018,yellow?.145:.045,.016);
 builder.stalk(new T.Vector3(.01,-.35,.01),center,yellow?.006:.005,near?8:4,0x6e7e42);
 if(yellow){
  // Nuphar's conspicuous cup consists of petal-like sepals. The numerous
  // actual petals are small, modelled as a short inner ring around the disk.
  for(let i=0;i<6;i++)petal(builder,center,i*TAU/6,.026,.015,.014,.030,0xe1b630,detail);
  const disk=center.clone().add(new T.Vector3(0,.026,0));builder.dome(disk,.0125,.0015,near?24:10,0xcba52c);
  for(let i=0;i<(near?18:12);i++){
   const a=i*TAU/(near?18:12),p=disk.clone().add(new T.Vector3(Math.cos(a)*.014,-.004,Math.sin(a)*.014));
   petal(builder,p,a,.006,.0022,.001,.003,0xe6bc36,detail);
  }
 }else{
  // Thirty white petals, three staggered whorls; far LOD retains the complete
  // blossom and reduces each curved petal's tessellation instead of its count.
  for(let layer=0;layer<3;layer++)for(let i=0;i<10;i++){
   const a=i*TAU/10+layer*.28,p=center.clone().add(new T.Vector3(0,layer*.005,0));
   petal(builder,p,a,.065-layer*.014,.012-layer*.0015,.008+layer*.003,.003+layer*.006,layer===0?0xecebdc:0xf4efdc,detail);
  }
  builder.dome(center.clone().add(new T.Vector3(0,.018,0)),.015,.006,near?20:10,0xe4b332);
  for(let i=0;i<(near?28:14);i++){
   const a=i*2.399963,r=.007+(i%4)*.002,p=center.clone().add(new T.Vector3(Math.cos(a)*r,.020,Math.sin(a)*r));
   builder.stalk(p,p.clone().add(new T.Vector3(Math.cos(a)*.003,.010+(i%3)*.001,Math.sin(a)*.003)),.0013,near?4:3,0xdca227,2);
  }
 }
 builder.flowerCount=1;
}

const HEART:Outline=[[0,0],[-.18,-.12],[-.42,.03],[-.48,.28],[-.36,.57],[0,1],[.36,.57],[.48,.28],[.42,.03],[.18,-.12]];
const ARROW:Outline=[[0,0],[-.43,-.32],[-.35,.28],[-.18,.63],[0,1],[.18,.63],[.35,.28],[.43,-.32]];

function emergent(builder:AquaticBuilder,species:'pickerelweed'|'broadleaf-arrowhead',detail:CanalFloraDetail){
 const pickerel=species==='pickerelweed',near=detail==='near';
 for(let i=0;i<8;i++){
  const a=i*2.399963,r=.06+(i%3)*.025,x=Math.cos(a)*r,z=Math.sin(a)*r;
  const length=(pickerel?.235:.235)+(i%3)*.023,leafRoot=new T.Vector3(x*1.8,(pickerel?.42:.34)+(i%4)*.065,z*1.8);
  builder.stalk(new T.Vector3(x,-.35,z),leafRoot,.0048,near?(pickerel?7:5):4,0x617e42);
  builder.blade(leafRoot,length,pickerel?HEART:ARROW,a,-.23-(i%3)*.12,detail,!pickerel);
 }
 if(pickerel){
  for(let head=0;head<3;head++){
   const a=head*2.399963,x=Math.cos(a)*.085,z=Math.sin(a)*.085,base=.67+head*.07,height=.155;
   builder.stalk(new T.Vector3(x,-.35,z),new T.Vector3(x,base+height,z),.0045,near?7:4,0x657a46);
   const count=near?44:26;
   for(let i=0;i<count;i++){
    const t=i/(count-1),q=i*2.399963,r=.016*(1-t*.55),foot=new T.Vector3(x+Math.cos(q)*r,base+t*height,z+Math.sin(q)*r);
    const tip=foot.clone().add(new T.Vector3(Math.cos(q)*.013,.005,Math.sin(q)*.013));
    builder.stalk(foot,tip,.0029,near?5:3,i%3===0?0x8d8dce:0x777bc1,2);
    for(let pet=0;pet<(near?6:3);pet++)petal(builder,tip,q+pet*TAU/(near?6:3),.0056,.0025,.0012,.001,0x9d9bd6,detail);
   }
   builder.flowerCount++;
  }
 }else{
  const stalk=new T.Vector3(.015,.84,-.012);builder.stalk(new T.Vector3(.015,-.35,-.012),stalk,.0045,near?6:4,0x6e8050);
  for(let level=0;level<3;level++)for(let j=0;j<3;j++){
   const a=j*TAU/3+level*.42,y=.50+level*.135,start=new T.Vector3(.015,y,-.012),flower=start.clone().add(new T.Vector3(Math.cos(a)*.065,.033,Math.sin(a)*.065));
   builder.stalk(start,flower,.002,near?5:3,0x6d8052);
   for(let p=0;p<3;p++)petal(builder,flower,a+p*TAU/3,.016,.010,.003,.001,0xefecdf,detail);
   builder.dome(flower.clone().add(new T.Vector3(0,.003,0)),.0046,.003,near?10:6,level===0?0x91a754:0xd7b437);
   builder.flowerCount++;
  }
 }
}

export function createCanalFloraModel(species:CanalFloraSpecies,detail:CanalFloraDetail):CanalFloraModel{
 const spec=CANAL_FLORA_SPECS[species];if(!spec)throw Error('Unknown canal flora species: '+species);
 if(detail!=='near'&&detail!=='far')throw Error('Unknown canal flora detail: '+detail);
 const builder=new AquaticBuilder();
 if(species==='fragrant-water-lily'||species==='yellow-pond-lily')floating(builder,species,detail);else emergent(builder,species,detail);
 const geometry=builder.finish(),positions=geometry.getAttribute('position'),box=geometry.boundingBox!;let radius=0;
 for(let i=0;i<positions.count;i++)radius=Math.max(radius,Math.hypot(positions.getX(i),positions.getZ(i)));
 geometry.name='Native canal flora '+species+' '+detail;
 geometry.userData={authoredGeometry:true,canalFloraSpecies:species,detail,waterSurfaceY:0,leafShape:spec.leafShape,inflorescence:spec.inflorescence,leafCount:builder.leafCount,flowerCount:builder.flowerCount};
 const material=new T.MeshStandardMaterial({name:'Native canal '+species,color:0xffffff,vertexColors:true,roughness:spec.waterForm==='floating-leaved'?.67:.84,metalness:0,side:T.DoubleSide});
 material.userData.canalFloraAsset=true;material.userData.canalFloraSpecies=species;
 return{species,detail,geometry,material,bounds:{minY:box.min.y,maxY:box.max.y,heightMeters:box.max.y-box.min.y,radiusMeters:radius},triangleCount:positions.count/3,leafCount:builder.leafCount,flowerCount:builder.flowerCount,waterSurfaceY:0};
}
