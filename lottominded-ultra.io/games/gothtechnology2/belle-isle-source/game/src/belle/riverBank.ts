import * as T from 'three';
import {ultraSurfaceUniform} from './ultraSurfacePolicy.ts';
import {inside,segment,type ParkMap,type ParkTerrain,type Point} from './terrain.ts';

const width=4;
const across=[0,.24,.56,1];

export const shoreTextureNoise=`
float shoreHash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*.1031);
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float shoreNoise(vec2 p){
 vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(shoreHash(i),shoreHash(i+vec2(1,0)),f.x),mix(shoreHash(i+vec2(0,1)),shoreHash(i+1.),f.x),f.y);
}
`;

export function riverBankHeight(offset:number,top=2){
 return T.MathUtils.lerp(top,-.1,T.MathUtils.clamp(offset/width,0,1));
}

/** The shore lip and the submerged edge share the same joins on both sides
 * of every corner, including the last corner of each island ring. */
export function riverBankFrames(ring:readonly Point[],towardInterior=false){
 const last=ring.at(-1);
 const points=ring[0]?.[0]===last?.[0]&&ring[0]?.[1]===last?.[1]?ring.slice(0,-1):ring.slice();
 const outline=points.filter((point,i)=>!i||Math.hypot(point[0]-points[i-1][0],point[1]-points[i-1][1])>.001);
 if(outline.length<3)return [];
 let area=0;
 for(let i=0;i<outline.length;i++){
  const [x,z]=outline[i],[nx,nz]=outline[(i+1)%outline.length];area+=x*nz-z*nx;
 }
 const sign=(area>=0?1:-1)*(towardInterior?-1:1);
 const edges=outline.map(([x,z],i)=>{
  const [nx,nz]=outline[(i+1)%outline.length],dx=nx-x,dz=nz-z,length=Math.hypot(dx,dz)||1;
  return [dz/length*sign,-dx/length*sign] as Point;
 });
 return outline.map((point,i)=>{
  const before=edges[(i+outline.length-1)%outline.length],after=edges[i];
  const projection=1+before[0]*after[0]+before[1]*after[1];
  const d=projection>.17?Math.max(projection,Math.hypot(before[0]+after[0],before[1]+after[1])/1.45):1;
  const normal:Point=projection>.17?[(before[0]+after[0])/d,(before[1]+after[1])/d]:after;
  return {point,normal,flipped:sign<0};
 });
}

export function buildRiverBank(map:ParkMap,terrain:Pick<ParkTerrain,'height'|'beaches'>){
 const positions:number[]=[],uv:number[]=[],coast:number[]=[],armor:number[]=[],natural:number[]=[],sand:number[]=[];
 const woods=map.areas.filter(a=>a.kind==='wood'||a.kind==='forest');
 for(const ring of [map.island,...(map.outerIslets??[]).map(islet=>islet.points)]){
  const frames=riverBankFrames(ring),base=positions.length/3;
  for(const {point:[x,z],normal:[nx,nz]} of frames){
   const top=terrain.height(x,z);
   const wooded=woods.some(w=>inside(x-nx*7,z-nz*7,w.points)&&!w.holes?.some(h=>inside(x-nx*7,z-nz*7,h)));
   for(const fraction of across){
    const off=width*fraction,px=x+nx*off,pz=z+nz*off;
    positions.push(px,riverBankHeight(off,top),pz);uv.push(px/3,pz/3);coast.push(fraction);armor.push(wooded?.22:1);
   }
  }
  for(let i=0;i<frames.length;i++){
   const next=(i+1)%frames.length,a=frames[i],b=frames[next];
   const x=(a.point[0]+b.point[0])*.5,z=(a.point[1]+b.point[1])*.5;
   const indices=terrain.beaches.some(beach=>beach.waterside.some(edge=>segment(x,z,edge.a,edge.b).d<.2))?sand:natural;
   for(let j=0;j<across.length-1;j++){
    const u=base+i*across.length+j,v=base+next*across.length+j;
    if(a.flipped)indices.push(u,u+1,v,v,u+1,v+1);
    else indices.push(u,v,u+1,v,v+1,u+1);
   }
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geometry.setAttribute('bankArmor',new T.Float32BufferAttribute(armor,1));
 geometry.setAttribute('bankAcross',new T.Float32BufferAttribute(coast,1));
 geometry.setIndex([...natural,...sand]);geometry.computeVertexNormals();
 geometry.addGroup(0,natural.length,0);geometry.addGroup(natural.length,sand.length,1);
 return geometry;
}

export function riverBankMaterial(scree:T.Texture){
 const material=new T.MeshStandardMaterial({name:'Weathered river waterline',side:T.DoubleSide,roughness:.93});
 material.onBeforeCompile=(shader,renderer)=>{
  shader.uniforms.belleUltraBank=ultraSurfaceUniform(renderer);
  shader.uniforms.riverScreeSkin={value:scree};
  shader.vertexShader='attribute float bankArmor; varying float rockBed; attribute float bankAcross; varying float riverAcross; varying vec3 riverPoint;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
   '#include <worldpos_vertex>\nrockBed=bankArmor;riverAcross=bankAcross;riverPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='uniform sampler2D riverScreeSkin; uniform float belleUltraBank; varying float rockBed; varying float riverAcross; varying vec3 riverPoint;\n'+shoreTextureNoise+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec2 riverXZ=riverPoint.xz;
   float riverPatch=shoreNoise(riverXZ*.31);
   float riverGravel=shoreNoise(riverXZ*2.7);
   vec2 riverChip=riverXZ*9.+riverGravel*.48;
   float riverFilter=1.-smoothstep(.33,1.16,length(fwidth(riverChip)));
   vec2 chipTile=floor(riverChip);
   float chipRandom=shoreHash(chipTile);
   vec2 chipOffset=vec2(chipRandom,shoreHash(chipTile+13.))*.43-.215;
   float chipDistance=length((fract(riverChip)-.5+chipOffset)*vec2(1.,.8+chipRandom*.72));
   float chipRelief=(1.-smoothstep(.08,.26,chipDistance))*riverFilter;
   float riverTurf=1.-smoothstep(.015,.34,riverAcross+(riverPatch-.5)*.24+(riverGravel-.5)*.10);
   float riverWet=1.-smoothstep(.06,.57,riverPoint.y+(riverPatch-.5)*.22);
   vec3 riverEarth=mix(vec3(.105,.088,.061),vec3(.205,.179,.128),riverPatch);
   vec3 riverScree=mix(riverEarth,vec3(.237,.215,.179),smoothstep(.33,.87,riverGravel)*.57+chipRelief*.26);
   vec3 riverMud=mix(riverScree,vec3(.061,.073,.061),riverWet*.77);
   vec3 riverGrass=mix(vec3(.142,.186,.064),vec3(.263,.310,.123),riverGravel);
   // Continuous interlocked cobbles remain visible between the raised armour
   // blocks. Only the grass lip and the sheltered wooded bank expose soil.
   vec2 stoneUV=vec2(riverXZ.x+.32*riverPoint.y,riverXZ.y-.45*riverPoint.y)*.51;
   vec3 cobbles=texture2D(riverScreeSkin,stoneUV).rgb;
   vec3 bed=cobbles*mix(vec3(.96,.97,.97),vec3(.53,.60,.58),riverWet);
   float grassLip=mix(riverTurf,1.-smoothstep(0.,.055,riverAcross),rockBed);
   diffuseColor.rgb*=mix(mix(riverMud,bed,rockBed),riverGrass,grassLip);
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=mix(roughnessFactor,.52,riverWet*.78);
   if(belleUltraBank>.5)roughnessFactor=mix(roughnessFactor,.32,riverWet*riverWet*(1.-grassLip)*.72);
  `);
 };material.customProgramCacheKey=()=> 'packed-river-waterline-v3';
 return material;
}
