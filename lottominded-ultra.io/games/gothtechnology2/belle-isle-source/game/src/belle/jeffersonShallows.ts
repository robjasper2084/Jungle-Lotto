import {calmSurfaceByRiver,prepareCalmShoal} from './bridgeWaterPrograms.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {districts} from './detroitGround.ts';
import {segment,type ParkTerrain,type Point} from './terrain.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {wetDetail} from './islandOptics.mjs';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {RIVER_PATCH_SIZE,RIVER_PATCH_SEGMENTS} from './riverPatch.ts';
import {riverWaveGLSL} from './riverWaves.ts';

export type JeffersonShallowSite={id:string;x:number;z:number;radius:number;waterY?:number};
type Terrain=Pick<ParkTerrain,'map'|'land'|'obstructed'|'bridge'>;
type Hooks={compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey'];wrapped:T.Material['onBeforeCompile'];wrappedKey:T.Material['customProgramCacheKey']};

/** A complete disk-to-edge test, not just a centre/point sample. Unknown banks,
 * roads and bridge spans are conservatively excluded. River datum only: inland
 * lagoon rendering and the clear koi pond retain their existing ownership. */
export function validateJeffersonShallows(terrain:Terrain,sites:readonly JeffersonShallowSite[]){
 if(sites.length>3)throw Error('At most three Jefferson shoal windows are allowed');
 const accepted:JeffersonShallowSite[]=[],rejected:{id:string;reason:string}[]=[],ids=new Set<string>();
 const map=terrain.map;
 const rings:Point[][]=[map.mainland,map.island,...map.water.flatMap(w=>[w.points,...w.holes]),...(map.outerIslets??[]).map(w=>w.points),...districts.land.flat(),...districts.water];
 for(const site of sites){
  if(!site.id||ids.has(site.id)||![site.x,site.z,site.radius,site.waterY??0].every(Number.isFinite)||site.radius<1.8||site.radius>4||(site.waterY??0)!==0)throw Error('Invalid Jefferson shoal disk '+site.id);
  ids.add(site.id);let reason='';const margin=site.radius+.15;
  if(terrain.land(site.x,site.z,-1)||terrain.obstructed(site.x,site.z,margin))reason='dry ground or obstruction';
  else if(terrain.bridge(site.x,site.z).active||segment(site.x,site.z,map.bridge.a,map.bridge.b).d<margin+13.1)reason='bridge span';
  else if(map.roads.some(r=>r.points.some((b,i)=>i>0&&segment(site.x,site.z,r.points[i-1],b).d<margin+r.width*.5)))reason='road or path';
  else if(rings.some(r=>r.some((b,i)=>segment(site.x,site.z,r[(i+r.length-1)%r.length],b).d<margin)))reason='disk crosses a mapped shoreline';
  else if(accepted.some(p=>Math.hypot(p.x-site.x,p.z-site.z)<p.radius+site.radius+.3))reason='overlapping shoal disks';
  if(reason)rejected.push({id:site.id,reason});else accepted.push({...site,waterY:0});
 }
 return {accepted,rejected};
}

function diskGeometry(sites:readonly JeffersonShallowSite[],bed:boolean){
 const parts:T.BufferGeometry[]=[];
 for(const site of sites){
  const positions:number[]=[],uv:number[]=[],indices:number[]=[],segments=48,rings=8,rows=bed?rings+1:rings;
  // The slightly larger surface polygon covers the analytic circular cutout
  // between polygon vertices. It remains inside the validated .15 m margin.
  // A closed submerged rim prevents an oblique ray through transparent water
  // from escaping between the bed disk and the sky behind the opaque river.
  for(let r=0;r<=rows;r++)for(let i=0;i<=segments;i++){
   const a=i/segments*Math.PI*2,ratio=Math.min(r,rings)/rings,d=ratio*(site.radius+.025);
   positions.push(site.x+Math.cos(a)*d,bed?(r>rings?-.24:-1.4+.35*ratio**3):0,site.z+Math.sin(a)*d);
   uv.push(Math.cos(a)*r/rings*.5+.5,Math.sin(a)*r/rings*.5+.5);
   if(r<rows&&i<segments){const k=r*(segments+1)+i;indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();parts.push(g);
 }
 const joined=mergeGeometries(parts)!;for(const g of parts)g.dispose();joined.computeBoundingSphere();return joined;
}

const header='varying vec3 jeffersonShoalWorld;uniform vec4 jeffersonShoalDisks[3];uniform int jeffersonShoalCount;\n';
const vertexHeader='varying vec3 jeffersonShoalWorld;\n';
const worldPosition='#include <project_vertex>\njeffersonShoalWorld=(modelMatrix*vec4(transformed,1.)).xyz;';

/** The river renders a piecewise-linear 3.125 m grid, not the analytic wave at
 * every fragment. Match that same triangle interpolation at all disc vertices;
 * otherwise a fine circle pulls away from the surrounding coarse surface. */
const matchedWave=`
vec2 shoalWorldXZ=(modelMatrix*vec4(position,1.)).xz;
float shoalCellSize=${(RIVER_PATCH_SIZE/RIVER_PATCH_SEGMENTS).toFixed(6)};
vec2 shoalOrigin=riverCentre-vec2(${(RIVER_PATCH_SIZE*.5).toFixed(1)});
vec2 shoalCell=floor((shoalWorldXZ-shoalOrigin)/shoalCellSize);
vec2 shoalBase=shoalOrigin+shoalCell*shoalCellSize;
vec2 shoalFrac=(shoalWorldXZ-shoalBase)/shoalCellSize;
float shoal00=jeffersonGridWave(shoalBase);
float shoal10=jeffersonGridWave(shoalBase+vec2(shoalCellSize,0.));
float shoal01=jeffersonGridWave(shoalBase+vec2(0.,shoalCellSize));
float shoal11=jeffersonGridWave(shoalBase+vec2(shoalCellSize));
transformed.y=shoalFrac.x+shoalFrac.y<=1.?shoal00+(shoal10-shoal00)*shoalFrac.x+(shoal01-shoal00)*shoalFrac.y:shoal11+(shoal01-shoal11)*(1.-shoalFrac.x)+(shoal10-shoal11)*(1.-shoalFrac.y);
`;

/** Install only for the opt-in ecology build, after world surface decoration.
 * Original opaque river materials keep all their shading and wave uniforms;
 * only three small validated disks are cut out. One clone of the active river
 * shader covers those holes transparently, with a fully opaque outer rim.
 * Fish remain below datum with ordinary depth testing. No render targets,
 * refraction pass, global transparency or new water collision are introduced. */
export function installJeffersonShallows(scene:T.Scene,terrain:Terrain,sites:readonly JeffersonShallowSite[]){
 const plan=validateJeffersonShallows(terrain,sites),hooks=new Map<T.Material,Hooks>(),surfaces=new Map<T.Material,T.Material>();
 const near=scene.getObjectByName('Detroit River rolling waves') as T.Mesh|undefined;
 const far=scene.getObjectByName('Detroit River distant water') as T.Mesh|undefined;
 const vectors=Array.from({length:3},(_,i)=>{const p=plan.accepted[i];return p?new T.Vector4(p.x,p.z,p.radius,0):new T.Vector4();});
 const uniforms={jeffersonShoalDisks:{value:vectors},jeffersonShoalCount:{value:plan.accepted.length}};
 let patch:T.Mesh|undefined,bed:T.Mesh|undefined,disposed=false;
 const stats={windows:0,activeWindows:0,rejected:plan.rejected,maxDraws:0,sites:plan.accepted,waterDatum:0,visibility:'inactive' as 'inactive'|'local-transparent-shoals',evidence:'Art-directed viewing shoals; bed depth is not surveyed bathymetry.'};
 if(plan.accepted.length&&near?.isMesh&&far?.isMesh){
  const bedMaterial=new T.MeshStandardMaterial({name:'Jefferson underwater shoal sediment',color:0x3f5353,roughness:.95,metalness:0});
  // The bed is a closed viewing volume, not a visible invented bank. At the
  // rim it approaches the host water colour so transmission has no pale ring.
  const bedCompile=bedMaterial.onBeforeCompile;
  bedMaterial.onBeforeCompile=(shader,renderer)=>{
   bedCompile.call(bedMaterial,shader,renderer);
   shader.vertexShader='varying float shoalBedHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nshoalBedHeight=position.y;');
   shader.fragmentShader='varying float shoalBedHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.16,.19),smoothstep(-1.15,.15,shoalBedHeight));');
  };
  bedMaterial.customProgramCacheKey=()=>'-jefferson-closed-shoal-bed-v2';
  wetDetail(scene,bedMaterial,'shoal');
  bed=new T.Mesh(diskGeometry(plan.accepted,true),bedMaterial);bed.name='Jefferson underwater shoal beds';bed.receiveShadow=true;bed.castShadow=false;scene.add(bed);
  patch=new T.Mesh(diskGeometry(plan.accepted,false));(patch.material as T.Material).dispose();patch.name='Jefferson transparent water shoals';patch.castShadow=false;patch.receiveShadow=near.receiveShadow;scene.add(patch);
  stats.windows=plan.accepted.length;stats.maxDraws=2;stats.visibility='local-transparent-shoals';
 }
 function clip(material:T.Material){
  if(hooks.has(material))return;
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey,cache=key.call(material);
  const wrapped:T.Material['onBeforeCompile']=(shader,renderer)=>{
   compile.call(material,shader,renderer);Object.assign(shader.uniforms,uniforms);
   shader.vertexShader=vertexHeader+shader.vertexShader.replace('#include <project_vertex>',worldPosition);
   shader.fragmentShader=header+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
    for(int shoal=0;shoal<3;shoal++){
     if(shoal<jeffersonShoalCount&&distance(jeffersonShoalWorld.xz,jeffersonShoalDisks[shoal].xy)<jeffersonShoalDisks[shoal].z)discard;
    }
   `);
  };
  const wrappedKey=()=>cache+'-jefferson-local-shoal-holes-v1';
  hooks.set(material,{compile,key,wrapped,wrappedKey});material.onBeforeCompile=wrapped;material.customProgramCacheKey=wrappedKey;
  inheritAtmosphereProgram(material,compile);registerSharedGeometryShader(material,compile);material.needsUpdate=true;
 }
 function surface(material:T.Material){
  let clone=surfaces.get(material);if(clone)return clone;
  const original=hooks.get(material)!;clone=material.clone();
  clone.name='Jefferson transparent water shoal surface';clone.transparent=true;clone.opacity=.58;clone.depthWrite=false;clone.depthTest=true;
  const own=clone,key=original.key.call(material);
  clone.onBeforeCompile=(shader,renderer)=>{
   original.compile.call(own,shader,renderer);Object.assign(shader.uniforms,uniforms);
   shader.vertexShader=vertexHeader+shader.vertexShader.replace('#include <project_vertex>',worldPosition);
   if(shader.uniforms.riverTime&&shader.uniforms.riverCentre){
    shader.vertexShader=shader.vertexShader.replace('void main() {',`float jeffersonGridWave(vec2 wp){float edge=1.-smoothstep(165.,195.,max(abs(wp.x-riverCentre.x),abs(wp.y-riverCentre.y)));return (${riverWaveGLSL})*edge;}\nvoid main() {`);
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',(shader.uniforms.heightBI?'transformed.y=surfaceBI((modelMatrix*vec4(position,1.)).xz);':matchedWave)+'\n#include <project_vertex>');
   }
   shader.fragmentShader=header+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float shoalEdge=1.,shoalRimOcclusion=0.;
    vec3 shoalView=normalize(cameraPosition-jeffersonShoalWorld);
    for(int shoal=0;shoal<3;shoal++){
     if(shoal<jeffersonShoalCount){
      vec4 shoalDisk=jeffersonShoalDisks[shoal];vec2 shoalOffset=jeffersonShoalWorld.xz-shoalDisk.xy;
      float shoalRatio=length(shoalOffset)/shoalDisk.z;
      if(shoalRatio<shoalEdge){
       shoalEdge=shoalRatio;
       vec2 shoalRay=-shoalView.xz/max(.0001,length(shoalView.xz));
       float shoalAlong=dot(shoalOffset,shoalRay);
       float shoalExit=-shoalAlong+sqrt(max(0.,shoalAlong*shoalAlong+shoalDisk.z*shoalDisk.z-dot(shoalOffset,shoalOffset)));
       float shoalWallY=jeffersonShoalWorld.y-shoalExit*shoalView.y/max(.0001,length(shoalView.xz));
       // At a grazing view the water becomes opaque before the ray can pass
       // above the submerged rim and expose the sky behind the river hole.
       shoalRimOcclusion=smoothstep(-.48,-.24,shoalWallY);
      }
     }
    }
    float shoalFacing=abs(shoalView.y);
    float shoalFresnel=.56+.39*pow(1.-shoalFacing,3.);
    diffuseColor.a=max(shoalRimOcclusion,mix(shoalFresnel,1.,smoothstep(.66,.94,shoalEdge)));
   `);
  };
  clone.customProgramCacheKey=()=>key+'-jefferson-local-shoal-surface-v2';
  inheritAtmosphereProgram(clone,original.compile);registerSharedGeometryShader(clone,original.compile);surfaces.set(material,clone);return clone;
 }
 /** Call after createWater.setQuality: Smooth selects a different opaque
  * material, so both its cutout and matching local surface must be updated. */
 function setQuality(){
  if(disposed||!patch||!near||!far)return;
  const nearMaterial=Array.isArray(near.material)?near.material[0]:near.material;
  for(const mesh of [near,far])for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])clip(material);
  patch.material=surface(nearMaterial);
 }
 setQuality();
 if(patch&&near){
  const live=patch;
  prepareCalmShoal.set(live,()=>{
   const calm=calmSurfaceByRiver.get(near);
   if(!calm||disposed)return;
   clip(calm);
   const material=surface(calm);
   // Never switch the displayed patch or change the current quality.
   if(live.material!==material)return new T.Mesh(live.geometry,material);
  });
 }
 return {stats,setQuality,update(x:number,z:number){
  if(disposed||!patch||!bed||![x,z].every(Number.isFinite))return;
  const visible=plan.accepted.some(p=>Math.hypot(p.x-x,p.z-z)<90);
  uniforms.jeffersonShoalCount.value=visible?plan.accepted.length:0;
  patch.visible=bed.visible=visible;stats.activeWindows=visible?plan.accepted.length:0;
 },dispose(){
  if(disposed)return;disposed=true;
  for(const [material,saved] of hooks){
   if(material.onBeforeCompile===saved.wrapped)material.onBeforeCompile=saved.compile;
   if(material.customProgramCacheKey===saved.wrappedKey)material.customProgramCacheKey=saved.key;
   material.needsUpdate=true;
  }
  for(const m of surfaces.values())m.dispose();
  if(patch){prepareCalmShoal.delete(patch);patch.removeFromParent();patch.geometry.dispose();}
  if(bed){bed.removeFromParent();bed.geometry.dispose();(bed.material as T.Material).dispose();}
 }};
}
