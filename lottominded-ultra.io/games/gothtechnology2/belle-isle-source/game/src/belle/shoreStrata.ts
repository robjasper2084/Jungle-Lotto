import * as T from 'three';
import {limitGroundDrawRange,orderPavementIndices} from './groundDrawRange.ts';
import {riverBankFrames,shoreTextureNoise} from './riverBank.ts';
import {inside,segment,type ParkMap} from './terrain.ts';
import type {ShoreInstance} from './shoreDetail.ts';
import {shorePatch,stoneCharacter,stoneHSL} from './shorePhotoPolicy.ts';

export const SHORE_STRATA_MAX_EDGES=4600;
const grade=[2.005,1.86,1.39,.92];
const offsets=[0,.28,.69,1];
const turf=new T.Color(0x8f9b7e);
const tones=[turf,new T.Color(0x66573a),new T.Color(0x565041),new T.Color(0x374237)];

export function canalRetainingEdge(map:ParkMap){
 const formals=(map.waterSources??[]).filter(w=>/model yacht basin|koi/i.test(w.name));
 return (x:number,z:number)=>formals.some(w=>w.points.slice(1).some((p,i)=>segment(x,z,w.points[i],p).d<1.5));
}

export function buildShoreStrata(map:ParkMap){
 const positions:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[];
 const gardenEdge:number[]=[];
 const tacoma=map.waterSources?.find(w=>w.name==='Lake Tacoma'),center=map.conservatory?.center;
 const atGarden=(x:number,z:number)=>!!center&&!!tacoma&&Math.hypot(x-center[0],z-center[1])<180&&tacoma.points.slice(1).some((b,i)=>segment(x,z,tacoma.points[i],b).d<2);
 const stones:ShoreInstance[]=[],sedges:ShoreInstance[]=[],tint=new T.Color(),lerp=T.MathUtils.lerp;
 // Sedge placement uses its own stream to preserve the mapped stone layout.
 let sedgeSeed=5821;
 const randomSedge=()=>{sedgeSeed=(Math.imul(sedgeSeed,1664525)+1013904223)>>>0;return sedgeSeed/4294967296;};
 let seed=5821;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const retaining=canalRetainingEdge(map);
 const rings=map.water.flatMap(water=>[water.points,...water.holes].map((ring,i)=>{
  const frames=riverBankFrames(ring,i===0);
  const wet=(x:number,z:number)=>inside(x,z,water.points)&&!water.holes.some(h=>inside(x,z,h));
  const edges=frames.map((from,j)=>{
   const to=frames[(j+1)%frames.length];
   const length=Math.hypot(to.point[0]-from.point[0],to.point[1]-from.point[1]);
   return {from,to,length,formal:retaining((from.point[0]+to.point[0])*.5,(from.point[1]+to.point[1])*.5)};
  });
  return {frames,edges,wet};
 }));
 const natural=rings.flatMap(r=>r.edges.filter(e=>!e.formal));
 const perimeter=natural.reduce((total,e)=>total+e.length,0);
 const step=Math.max(6,perimeter/Math.max(1,SHORE_STRATA_MAX_EDGES-natural.length));
 let edges=0;

 for(const {frames,edges:ringEdges,wet} of rings){
  const rows:number[]=[];
  function addRow(x:number,z:number,nx:number,nz:number):number{
   const width=1.64+.42*Math.sin(x*.087+z*.23)+.32*Math.sin(z*.183-x*.31);
   // Narrow channels and acute bends get shorter banks instead of a slab
   // extending across the opposite shoreline or over the land at a corner.
   let reach=width;
   for(let i=0;i<6&&!wet(x+nx*reach,z+nz*reach);i++)reach*=.5;
   const garden=atGarden(x,z),start=positions.length/3;
   for(let i=0;i<offsets.length;i++){
    const across=offsets[i],distance=reach*across,tone=tones[i];
    const roll=i===1||i===2?.10*Math.sin(x*.35+z*.597+i):0;
    positions.push(x+nx*distance,grade[i]+roll,z+nz*distance);
    colors.push(tone.r,tone.g,tone.b);
    uv.push(across,0);gardenEdge.push(garden?1:0);
   }
   return start;
  }
  const join=(a:number,b:number,flipped:boolean)=>{
   for(let j=0;j<offsets.length-1;j++){
    const u=a+j,v=b+j;
    if(flipped)indices.push(u,u+1,v,v,u+1,v+1);
    else indices.push(u,v,u+1,v,v+1,u+1);
   }
   edges++;
   const i=a*3,j=b*3;
   const x=(positions[i]+positions[j])*.5,z=(positions[i+2]+positions[j+2])*.5;
   const length=Math.hypot(positions[j]-positions[i],positions[j+2]-positions[i+2]);
   const lowGardenBank=gardenEdge[a]&&gardenEdge[b];
   if(lowGardenBank){
    // The conservatory lawn meets Lake Tacoma in a single low, irregular
    // course of stones. Follow both edge rows so the ledge turns with the shore.
    const n=Math.max(1,Math.ceil(length/.53));
    for(let k=0;k<n;k++){
     const t=(k+.15+.70*random())/n,across=.13+random()*.40;
     const coords=[0,1,2].map(axis=>lerp(
      lerp(positions[i+6+axis],positions[i+9+axis],across),
      lerp(positions[j+6+axis],positions[j+9+axis],across),t));
     if(!wet(coords[0],coords[2]))continue;
     const size=.23+random()*.22,sy=size*.57;
     const [h,s,l]=stoneHSL(stoneCharacter(random(),coords[1]<1.12),random());
     stones.push({x:coords[0],y:coords[1]-.1*sy,z:coords[2],yaw:random()*Math.PI*2,
      sx:size*1.27,sy,sz:size*.80,color:tint.setHSL(h,s,l).getHex()});
    }
    return;
   }
   // Root the wetland tufts into the actual lower face of the mesh, including
   // island holes and bends where the channel has narrowed the bank.
   if(length>1.5&&shorePatch(x,z)>.48&&randomSedge()<.66){
    const centre=.22+randomSedge()*.56;
    for(let k=0;k<5;k++){
     const along=lerp(centre-.19,centre+.19,randomSedge()),across=.32+randomSedge()*.67;
     const onSlope=(axis:number)=>lerp(
      lerp(positions[i+6+axis],positions[i+9+axis],across),
      lerp(positions[j+6+axis],positions[j+9+axis],across),along);
     const sx=onSlope(0),sz=onSlope(2);
     if(!wet(sx,sz))continue;
     const spread=.82+randomSedge()*.65,height=.42+randomSedge()*.6;
     sedges.push({x:sx,y:onSlope(1)-.025,z:sz,yaw:randomSedge()*Math.PI*2,sx:spread,sz:spread,sy:height,
      color:tint.setHSL(.155+randomSedge()*.055,.24+randomSedge()*.14,.26+randomSedge()*.12).getHex()});
    }
   }
   if(length<2.2||random()>.07+.20*shorePatch(x,z))return;
   const count=2+Math.floor(random()*3);
   for(let k=0;k<count;k++){
    const along=.20+random()*.60,grade=.45+random()*.55;
    const p=[0,1,2].map(axis=>lerp(
     lerp(positions[i+3+axis],positions[i+6+axis],grade),
     lerp(positions[j+3+axis],positions[j+6+axis],grade),along));
    if(!wet(p[0],p[2])||Math.hypot(p[0]-lerp(positions[i],positions[j],along),p[2]-lerp(positions[i+2],positions[j+2],along))<.24)continue;
    const radius=.13+random()*.29,sy=radius*(.56+random()*.36);
    const [h,s,l]=stoneHSL(stoneCharacter(random(),p[1]<1.47),random());
    stones.push({x:p[0],y:p[1]-sy*.19,z:p[2],yaw:random()*Math.PI*2,
     sx:radius*(1+random()*.34),sy,sz:radius*(.72+random()*.20),color:tint.setHSL(h,s,l).getHex()});
   }
  };
  for(const [i,{from,to,length,formal}] of ringEdges.entries()){
   if(formal)continue;
   const next=(i+1)%frames.length;
   rows[i]??=addRow(...from.point,...from.normal);
   rows[next]??=addRow(...to.point,...to.normal);
   let previous=rows[i];
   const count=Math.max(1,Math.ceil(length/step));
   for(let j=1;j<count;j++){
    const f=j/count;
    const index=addRow(lerp(from.point[0],to.point[0],f),lerp(from.point[1],to.point[1],f),
     lerp(from.normal[0],to.normal[0],f),lerp(from.normal[1],to.normal[1],f));
    join(previous,index,from.flipped);previous=index;
   }
   join(previous,rows[next],from.flipped);
  }
 }
 const ranges=orderPavementIndices(indices,new T.Float32BufferAttribute(positions,3));
 return {positions,colors,uv,gardenEdge,indices,ranges,stones,sedges,stats:{edges,triangles:indices.length/3}};
}

// The bank is static. Ecology can query its full uploaded geometry even
// when the current view restricts the draw range to a few shoreline cells.
const joinedBanks=new WeakMap<T.Scene,{map:ParkMap;mesh:T.Mesh}>();
export type ShoreStrataBuffers={positions:Float32Array;indices:Uint16Array|Uint32Array};
export function shoreStrataBuffers(scene:T.Scene,map:ParkMap):ShoreStrataBuffers|undefined{
 const bank=joinedBanks.get(scene);
 if(!bank||bank.map!==map||bank.mesh.parent!==scene)return;
 const geometry=bank.mesh.geometry;
 const positions=geometry.getAttribute('position').array,indices=geometry.index?.array;
 if(positions instanceof Float32Array&&(indices instanceof Uint16Array||indices instanceof Uint32Array))return {positions,indices};
}

export function addShoreStrata(scene:T.Scene,map:ParkMap,scree:T.Texture){
 const data=buildShoreStrata(map),geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(data.colors,3));
 geometry.setAttribute('gardenEdge',new T.Float32BufferAttribute(data.gardenEdge,1));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
 geometry.setIndex(data.indices);geometry.computeVertexNormals();
 const material=new T.MeshStandardMaterial({name:'Canal turf, exposed earth and wet sediment',roughness:.94,vertexColors:true,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{
  shader.uniforms.gardenStoneSkin={value:scree};
  shader.vertexShader='attribute float gardenEdge; varying float canalGarden; varying vec3 canalBankWorld;varying float canalBankAcross;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
    '#include <worldpos_vertex>\ncanalBankWorld=(modelMatrix*vec4(transformed,1.)).xyz;canalBankAcross=uv.x;canalGarden=gardenEdge;');
  shader.fragmentShader='uniform sampler2D gardenStoneSkin;varying float canalGarden;varying vec3 canalBankWorld;varying float canalBankAcross;\n'+shoreTextureNoise+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec2 canalXZ=canalBankWorld.xz;
   float canalMeadow=.5+.25*sin(canalXZ.x*.037+sin(canalXZ.y*.043)*2.)+.25*sin(canalXZ.y*.077+canalXZ.x*.019);
   vec3 canalTurfTint=mix(vec3(.72,.79,.62),vec3(1.05,1.04,.91),canalMeadow);
   float canalPatch=shoreNoise(canalXZ*.81);
   float canalSoil=smoothstep(.04,.56,canalBankAcross+(canalPatch-.5)*.27);
   vec2 canalGrain=canalXZ*12.;
   float canalGrainAA=1.-smoothstep(.28,1.2,length(fwidth(canalGrain)));
   float canalGravel=.80+.28*canalPatch+(shoreHash(floor(canalGrain))-.5)*.15*canalGrainAA;
   float canalWet=1.-smoothstep(1.065,1.40,canalBankWorld.y+(canalPatch-.5)*.12);
   diffuseColor.rgb*=mix(canalTurfTint,vec3(canalGravel),canalSoil)*mix(vec3(1.),vec3(.73,.86,.80),canalWet);
   float grassFringe=1.-smoothstep(.06,.38,canalBankAcross+(canalPatch-.5)*.43);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.218,.085)*(.71+.35*canalPatch),grassFringe*.58*(1.-canalGarden));
   diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.78,.81,.78),vec3(1.20,1.16,1.10),canalPatch),1.-canalGarden);
   float gardenStone=canalGarden*smoothstep(.10,.44,canalBankAcross);
   if(gardenStone>0.)diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(gardenStoneSkin,canalXZ*.92).rgb*mix(1.,.68,canalWet),gardenStone);
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=mix(roughnessFactor,.61,canalWet*.63);
  `);
 };
 material.customProgramCacheKey=()=> 'canal-joined-shoreline-v4';
 const mesh=new T.Mesh(geometry,material);
 mesh.name='Joined canal and lagoon banks';
 mesh.receiveShadow=true;
 limitGroundDrawRange(mesh,data.ranges);
 scene.add(mesh);
 joinedBanks.set(scene,{map,mesh});
 return {stats:data.stats,stones:data.stones,sedges:data.sedges};
}
