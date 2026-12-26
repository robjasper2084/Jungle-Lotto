import * as T from 'three';
import {CANAL_FLORA_SPECIES,CANAL_FLORA_SPECS,createCanalFloraModel,type CanalFloraSpecies} from './canalFloraModels.ts';
import {createCanalEcologyClearance,canalFoliageY,type CanalEcologyPlan,type CanalEcologyPlant,type CanalEcologyMargin,type CanalEcologyZone} from './canalEcologyPlan.ts';
import {TreeInstanceVisibility} from './farTreeVisibility.ts';
import {NatureViewSelection} from './natureViewSelection.ts';
import {uploadInstancePrefix} from './instanceUpload.ts';
import {yieldStartupTask} from './startupWork.ts';
import {inheritAtmosphereProgram} from './atmosphereProgramIdentity.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {segment,type ParkTerrain} from './terrain.ts';
import {shoreStrataBuffers} from './shoreStrata.ts';
import {applyCanalPlantSway,CANAL_PLANT_MAX_SWAY,canalBankReflection,canalSiltOptics,featherCanalShallows,installCanalBankFinish,mappedCanalEdges,syncCanalPlantSway} from './canalRealism.ts';

type Budget={near:number;far:number};
type Tier={nearRange:number;range:number;species:Record<CanalFloraSpecies,Budget>};
/** Added geometry has its own bounds. Existing scene quality, vegetation,
 * lighting, water resolution and the acceptance thresholds remain untouched. */
export const CANAL_ECOLOGY_LIMITS={
 smooth:{nearRange:12,range:65,species:{'fragrant-water-lily':{near:4,far:32},'yellow-pond-lily':{near:4,far:24},pickerelweed:{near:2,far:16},'broadleaf-arrowhead':{near:4,far:32}}},
 automatic:{nearRange:20,range:100,species:{'fragrant-water-lily':{near:8,far:50},'yellow-pond-lily':{near:8,far:40},pickerelweed:{near:4,far:24},'broadleaf-arrowhead':{near:10,far:50}}},
 high:{nearRange:28,range:130,species:{'fragrant-water-lily':{near:16,far:80},'yellow-pond-lily':{near:12,far:60},pickerelweed:{near:6,far:36},'broadleaf-arrowhead':{near:16,far:80}}},
} satisfies Record<string,Tier>;
type Quality=keyof typeof CANAL_ECOLOGY_LIMITS;
const qualityName=(q:string):Quality=>q==='high'||q==='smooth'?q:'automatic';
const counts=()=>Object.fromEntries(CANAL_FLORA_SPECIES.map(s=>[s,0])) as Record<CanalFloraSpecies,number>;
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
type Choice={index:number;weight:number};

export function canalSeason(value:number){
 const month=Number.isFinite(value)?Math.min(12,Math.max(1,value)):7;
 // An authored annual growth envelope, not a local forecast. Aquatic foliage
 // dies back for winter; flower windows come from the species model metadata.
 const leaves=Math.min(clamp((month-4)/2),clamp((11-month)/2));
 const flowers=Object.fromEntries(CANAL_FLORA_SPECIES.map(s=>[s,CANAL_FLORA_SPECS[s].summerFlowerMonths.includes(Math.floor(month))?1:0])) as Record<CanalFloraSpecies,number>;
 return {month,leaves,flowers,autumn:clamp((month-8.5)/2)};
}

/** Both detail levels retain the same source plant IDs and blossoms. The six
 * metre complementary transition never substitutes a second random planting. */
export function selectCanalEcology(plants:readonly CanalEcologyPlant[],quality:string,x:number,z:number){
 const near:Choice[]=[],far:Choice[]=[];if(![x,z].every(Number.isFinite))return{near,far};
 const tier=CANAL_ECOLOGY_LIMITS[qualityName(quality)];
 for(const species of CANAL_FLORA_SPECIES){
  const budget=tier.species[species],candidates=plants.flatMap((p,index)=>{
   if(p.species!==species)return[];const distance=Math.hypot(p.x-x,p.z-z);return distance<tier.range?[{index,distance}]:[];
  }).sort((a,b)=>a.distance-b.distance||a.index-b.index);
  const nearby=candidates.filter(p=>p.distance<tier.nearRange).slice(0,budget.near);
  const boundary=nearby.length===budget.near?Math.min(tier.nearRange,nearby[nearby.length-1].distance+2):tier.nearRange;
  const weights=new Map(nearby.map(p=>[p.index,clamp((boundary-p.distance)/6)]));
  for(const p of nearby){const weight=weights.get(p.index)!;if(weight>0)near.push({index:p.index,weight});}
  for(const p of candidates.slice(0,budget.far)){const weight=1-(weights.get(p.index)??0);if(weight>0)far.push({index:p.index,weight});}
 }
 return {near,far};
}

type WaterHooks={compile:T.Material['onBeforeCompile'];key:T.Material['customProgramCacheKey'];wrapped:T.Material['onBeforeCompile'];wrappedKey:T.Material['customProgramCacheKey']};
const WATER_SEGMENTS=12;
function marginUniforms(){
 return {
  canalMarginSegments:{value:Array.from({length:WATER_SEGMENTS},()=>new T.Vector4())},
  canalMarginCount:{value:0},canalMarginZones:{value:Array.from({length:3},()=>new T.Vector3())},
  canalMarginZoneCount:{value:0},canalMarginEye:{value:new T.Vector2()},
 };
}
// Reinstalling on a scene can reuse an already compiled lagoon program.
// Both finishes use the same uniform layout, including the moving eye.
const idleMarginUniforms=new WeakMap<T.Scene,ReturnType<typeof marginUniforms>>();
/** Local shore-distance depth and normal-perturbed sediment are analytical
 * approximations. They do not sample scene depth or refract the rendered scene.
 * The original lagoon wave normals, reflection, colour and alpha still run;
 * outside the three authored margins this wrapper changes no lighting values.
 * No extra draws, samplers, render targets or global transparency are added. */
export function installCanalMarginWater(scene:T.Scene,margins:readonly CanalEcologyMargin[],zones:readonly CanalEcologyZone[],{realism=false,shoreline}:{realism?:boolean;shoreline?:readonly CanalEcologyMargin[]}={}){
 if(margins.length>36||zones.length>3||margins.some(p=>![p.ax,p.az,p.bx,p.bz].every(Number.isFinite)||Math.hypot(p.bx-p.ax,p.bz-p.az)<.01)||zones.some(z=>![z.x,z.z,z.radius].every(Number.isFinite)||z.radius<=0||z.radius>80))throw Error('Invalid bounded canal margins');
 // Reuse the candidate records as the eye moves. Reject distant segments
 // before ranking nearby ones, including when riding outside a canal zone.
 const candidates=(realism&&shoreline?.length?shoreline:margins).map((p,index)=>({
  p,index,distance:0,minX:Math.min(p.ax,p.bx)-90,maxX:Math.max(p.ax,p.bx)+90,
  minZ:Math.min(p.az,p.bz)-90,maxZ:Math.max(p.az,p.bz)+90,
  a:[p.ax,p.az] as [number,number],b:[p.bx,p.bz] as [number,number],
 }));
 const chosen:typeof candidates=[];
 const hooks=new Map<T.Material,WaterHooks>(),uniforms=idleMarginUniforms.get(scene)??marginUniforms();
 idleMarginUniforms.delete(scene);
 uniforms.canalMarginZoneCount.value=zones.length;
 zones.forEach((z,i)=>uniforms.canalMarginZones.value[i].set(z.x,z.z,z.radius));
 let disposed=false;
 const stats={mode:'authored-shore-distance-depth' as const,materials:0,activeSegments:0,maxSegments:WATER_SEGMENTS,extraDraws:0,renderTargets:0,
  ...(realism?{finish:'silt-scatter-v1' as const,extraTextures:0}:{}),
  evidence:realism?'Mapped bank distance drives silt and a local bank reflection approximation using the existing wave normals and sky.':'Analytical shore-distance attenuation, empirical light scattering and normal-perturbed sediment refraction approximation. No measured bathymetry, scene-depth sampling or physically complete light transport.'};
 scene.traverse(object=>{
  if(!(object instanceof T.Mesh)||!object.name.startsWith('Lagoon · '))return;
  for(const material of Array.isArray(object.material)?object.material:[object.material]){
   if(!(material instanceof T.MeshStandardMaterial)||hooks.has(material))continue;
   const compile=material.onBeforeCompile,key=material.customProgramCacheKey,cache=key.call(material);
   const wrapped:T.Material['onBeforeCompile']=(shader,renderer)=>{
    compile.call(material,shader,renderer);Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 canalMarginWorld;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ncanalMarginWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    // The sky pass runs immediately after lights_fragment_end. Apply bank
    // occlusion after that pass so traced sky cannot overwrite the return.
    const stage=realism?'#include <aomap_fragment>':'#include <lights_fragment_end>';
    shader.fragmentShader=`varying vec3 canalMarginWorld;
uniform vec4 canalMarginSegments[${WATER_SEGMENTS}];uniform int canalMarginCount;
uniform vec3 canalMarginZones[3];uniform int canalMarginZoneCount;uniform vec2 canalMarginEye;
`+shader.fragmentShader.replace(stage,`${realism?'':stage}
// Keep the host's normal maps and waves; estimate depth only in planted margins.
if(canalMarginCount>0){
 float canalZoneWeight=0.;
 for(int zone=0;zone<3;zone++)if(zone<canalMarginZoneCount){vec3 area=canalMarginZones[zone];canalZoneWeight=max(canalZoneWeight,1.-smoothstep(area.z-5.,area.z,length(canalMarginWorld.xz-area.xy)));}
 canalZoneWeight*=1.-smoothstep(80.,90.,length(canalMarginWorld.xz-canalMarginEye));
 if(canalZoneWeight>0.){
  float canalBank=10000.;${realism?`
  vec2 canalToBank=vec2(0.);
  for(int edge=0;edge<${WATER_SEGMENTS};edge++)if(edge<canalMarginCount){
   vec4 bank=canalMarginSegments[edge];
   vec2 axis=bank.zw-bank.xy;
   float along=clamp(dot(canalMarginWorld.xz-bank.xy,axis)/max(.0001,dot(axis,axis)),0.,1.);
   vec2 delta=bank.xy+axis*along-canalMarginWorld.xz;
   float distanceSq=dot(delta,delta);
   if(distanceSq<canalBank){canalBank=distanceSq;canalToBank=delta;}
  }
  canalBank=sqrt(canalBank);`:`
  for(int edge=0;edge<${WATER_SEGMENTS};edge++)if(edge<canalMarginCount){vec4 bank=canalMarginSegments[edge];vec2 axis=bank.zw-bank.xy;float along=clamp(dot(canalMarginWorld.xz-bank.xy,axis)/max(.0001,dot(axis,axis)),0.,1.);canalBank=min(canalBank,length(canalMarginWorld.xz-(bank.xy+axis*along)));}`}
  float canalBlend=(1.-smoothstep(2.2,4.8,canalBank))*canalZoneWeight;
  if(canalBlend>0.){
   float canalDepth=mix(.12,.83,smoothstep(0.,4.8,canalBank));
   vec3 canalNormal=inverseTransformDirection(normal,viewMatrix);
   vec3 canalView=normalize(cameraPosition-canalMarginWorld);
   float canalPath=canalDepth/max(.3,abs(dot(canalView,canalNormal)));
${realism?canalSiltOptics+canalBankReflection:`   vec3 canalTransmittance=exp(-vec3(1.15,.68,.44)*canalPath);
   vec2 canalRefracted=canalMarginWorld.xz-canalNormal.xz*canalDepth*.38;
   float canalGrain=.5+.5*sin(canalRefracted.x*2.1+sin(canalRefracted.y*1.7))*sin(canalRefracted.y*2.3);
   vec3 canalSediment=mix(vec3(.40,.37,.25),vec3(.61,.57,.39),canalGrain);
   vec3 canalLight=max(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse,vec3(0.));
   vec3 canalScatter=canalLight*vec3(.24,.45,.39)*(1.-canalTransmittance)*.32;
   vec3 canalBottom=canalLight*canalSediment*canalTransmittance*.52;
   reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,reflectedLight.indirectDiffuse*canalTransmittance+canalBottom+canalScatter,canalBlend*.38);`}
  }
 }
}
${realism?stage:''}`);
   };
   const wrappedKey=()=>cache+(realism?'-native-canal-margin-silt-optics-v1':'-native-canal-margin-optics-v1');
   hooks.set(material,{compile,key,wrapped,wrappedKey});material.onBeforeCompile=wrapped;material.customProgramCacheKey=wrappedKey;
   inheritAtmosphereProgram(material,compile);registerSharedGeometryShader(material,compile);material.needsUpdate=true;
  }
 });
 const restoreShallows=realism&&hooks.size?featherCanalShallows(scene,uniforms.canalMarginZones,uniforms.canalMarginZoneCount):undefined;
 stats.materials=hooks.size;
 return {stats,update(x:number,z:number){
  if(disposed||![x,z].every(Number.isFinite))return;
  uniforms.canalMarginEye.value.set(x,z);
  chosen.length=0;
  for(const edge of candidates){
   if(x<edge.minX||x>edge.maxX||z<edge.minZ||z>edge.maxZ)continue;
   edge.distance=segment(x,z,edge.a,edge.b).d;
   if(edge.distance<90)chosen.push(edge);
  }
  chosen.sort((a,b)=>a.distance-b.distance||a.index-b.index);
  chosen.length=Math.min(chosen.length,WATER_SEGMENTS);
  uniforms.canalMarginCount.value=stats.activeSegments=hooks.size?chosen.length:0;
  chosen.forEach(({p},i)=>uniforms.canalMarginSegments.value[i].set(p.ax,p.az,p.bx,p.bz));
 },dispose(){
  if(disposed)return;disposed=true;uniforms.canalMarginCount.value=stats.activeSegments=0;
  restoreShallows?.();
  if(hooks.size)idleMarginUniforms.set(scene,uniforms);
  for(const [material,saved] of hooks){
   if(material.onBeforeCompile===saved.wrapped)material.onBeforeCompile=saved.compile;
   if(material.customProgramCacheKey===saved.wrappedKey)material.customProgramCacheKey=saved.key;
   material.needsUpdate=true;
  }
 }};
}

type PlantUniforms={leaves:T.IUniform<number>;flowers:T.IUniform<number>;autumn:T.IUniform<number>};
function installPlantShader(material:T.Material,near:boolean,uniforms:PlantUniforms,motionTime?:T.IUniform<number>){
 const old=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=(shader,renderer)=>{
  old.call(material,shader,renderer);Object.assign(shader.uniforms,{canalLeaves:uniforms.leaves,canalFlowers:uniforms.flowers,canalAutumn:uniforms.autumn});
  const vary='varying float canalPartV;varying float canalWeightV;varying vec3 canalLocal;\n';
  shader.vertexShader='attribute float ecologyPart;attribute float ecologyWeight;\n'+vary+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncanalPartV=ecologyPart;canalWeightV=ecologyWeight;canalLocal=position;');
  if(motionTime)applyCanalPlantSway(shader,motionTime);
  shader.fragmentShader=vary+'uniform float canalLeaves,canalFlowers,canalAutumn;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   float canalSeed=fract(52.9829189*fract(dot(floor(canalLocal*29.),vec3(.06711056,.00583715,.02383154))));
   if(canalWeightV<=0.||canalLeaves<=0.)discard;
   if(canalWeightV<1.&&${near?'canalSeed>=canalWeightV':'canalSeed<1.-canalWeightV'})discard;
   if(canalPartV>.5&&canalPartV<1.5&&canalSeed>=canalLeaves)discard;
   if(canalPartV>1.5&&canalFlowers<.5)discard;
   if(canalPartV<1.5){float canalLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(canalLuma*1.3,canalLuma,canalLuma*.55),canalAutumn*.65);}
  `);
 };
 material.customProgramCacheKey=()=>key+'-native-canal-season-'+near+'-v1'+(motionTime?'-sway-v1':'');
 inheritAtmosphereProgram(material,old);registerSharedGeometryShader(material,old);
}

/** Native canal layer for the isolated ecology preview. It uses authored
 * planting clearances and reuses the existing bank and water materials. */
export async function addCanalEcology(scene:T.Scene,terrain:ParkTerrain,plan:CanalEcologyPlan,options:{yieldStartup?:boolean;listenToSeason?:boolean;realism?:boolean}={}){
 if(plan.version!==1||plan.plants.length>720||plan.zones.length>3||plan.margins.length>36)throw Error('Invalid bounded canal ecology plan');
 const clearance=createCanalEcologyClearance(terrain.map,terrain,shoreStrataBuffers(scene,terrain.map)),plants:CanalEcologyPlant[]=[],rejected:{index:number;reason:string}[]=[];
 for(let i=0;i<plan.plants.length;i++){
  const p=plan.plants[i],radius=plan.envelopes[p.species]*p.scale;
  if(!CANAL_FLORA_SPECIES.includes(p.species)||![p.x,p.y,p.z,p.scale,p.yaw,p.tint,radius].every(Number.isFinite)||p.scale<=0||p.scale>1.15||p.y!==1.05||p.tint<.5||p.tint>1.5||radius<=0)throw Error('Invalid canal plant '+i);
  const waterId=clearance.wet(p.x,p.z,radius,canalFoliageY(p.species,p.scale,p.y)),zone=plan.zones.find(z=>z.id===p.zoneId);
  if(waterId!==p.waterId||!zone||Math.hypot(p.x-zone.x,p.z-zone.z)>zone.radius+2)rejected.push({index:i,reason:'Mapped water, obstruction or planting zone clearance'});else plants.push(p);
  if(options.yieldStartup!==false&&i%96===95)await yieldStartupTask();
 }
 const pools:{species:CanalFloraSpecies;near:boolean;mesh:T.InstancedMesh;visibility:TreeInstanceVisibility;uniforms:PlantUniforms;triangles:number;indices:number[];weights:number[]}[]=[],dummy=new T.Object3D(),tint=new T.Color();
 let quality:Quality='automatic',lastX=Infinity,lastZ=Infinity,disposed=false;
 const selectInput=options.listenToSeason!==false&&typeof document!=='undefined'?document.getElementById('season-month') as HTMLSelectElement|null:null;
 let stored=7;try{if(options.listenToSeason!==false&&typeof localStorage!=='undefined')stored=Number(localStorage.getItem('belle-season-month'))||7;}catch{/* Storage can be unavailable in an embedded preview. */}
 let season=canalSeason(selectInput?Number(selectInput.value):stored);
 const shoreline=options.realism?mappedCanalEdges(terrain.map,plan):undefined;
 const water=installCanalMarginWater(scene,plan.margins,plan.zones,{realism:options.realism,shoreline});
 const bank=options.realism?installCanalBankFinish(scene,plan.zones):undefined;
 const motionTime=bank?{value:0}:undefined;
 const realism=bank?{bank:bank.stats,emergentPools:0,maxLocalSway:CANAL_PLANT_MAX_SWAY}:undefined;
 const totals=counts();for(const p of plants)totals[p.species]++;
 const stats={total:plants.length,rejected,species:totals,visible:counts(),selectedNear:0,selectedFar:0,visibleInstances:0,draws:0,maxDraws:8,triangles:0,selectionUpdates:0,month:season.month,
  season:{leaves:season.leaves,flowers:{...season.flowers}},modelTriangles:{} as Record<string,number>,water:water.stats,
  ...(realism?{realism}:{}),
  evidence:'Deterministic authored native canal planting. Visible counts are retained camera-frustum pool instances, not pixel-level proof of species visibility. Annual growth and bloom envelopes are illustrative, not a field survey.'};
 for(const species of CANAL_FLORA_SPECIES)for(const near of [true,false]){
  if(options.yieldStartup!==false)await yieldStartupTask();
  const model=createCanalFloraModel(species,near?'near':'far');
  if(plan.envelopes[species]+1e-6<model.bounds.radiusMeters+.019){model.geometry.dispose();model.material.dispose();water.dispose();bank?.dispose();for(const p of pools){p.mesh.removeFromParent();p.mesh.geometry.dispose();(p.mesh.material as T.Material).dispose();}throw Error('Canal model exceeds validated clearance envelope '+species);}
  const count=plants.filter(p=>p.species===species).length,capacity=Math.max(1,Math.min(count,CANAL_ECOLOGY_LIMITS.high.species[species][near?'near':'far']));
  const mesh=new T.InstancedMesh(model.geometry,model.material,capacity);mesh.name='Native canal '+species+' '+(near?'detail':'distance');mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.setColorAt(0,new T.Color(0xffffff));
  mesh.geometry.setAttribute('ecologyWeight',new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage));
  const sways=motionTime&&(species==='pickerelweed'||species==='broadleaf-arrowhead');
  const uniforms={leaves:{value:season.leaves},flowers:{value:season.flowers[species]},autumn:{value:season.autumn}};installPlantShader(model.material,near,uniforms,sways?motionTime:undefined);
  const localBound=sways?model.geometry.boundingSphere!.clone():undefined;
  if(localBound&&realism){
   localBound.radius+=CANAL_PLANT_MAX_SWAY;
   model.geometry.boundingBox!.expandByVector(new T.Vector3(CANAL_PLANT_MAX_SWAY,0,CANAL_PLANT_MAX_SWAY));
   realism.emergentPools++;
  }
  const detail=near?'near':'far';
  const visibility=new TreeInstanceVisibility([mesh],undefined,detail,undefined,false,localBound);
  // The visibility constructor recomputes the geometry sphere. Keep the same
  // expanded bounds available to Three before the first pool capture as well.
  if(localBound)model.geometry.boundingSphere!.copy(localBound);
  pools.push({species,near,mesh,visibility,uniforms,triangles:model.triangleCount,indices:[],weights:[]});
  stats.modelTriangles[species+'/'+(near?'near':'far')]=model.triangleCount;scene.add(mesh);
 }
 function setMonth(value:number){
  season=canalSeason(value);stats.month=season.month;stats.season={leaves:season.leaves,flowers:{...season.flowers}};
  for(const p of pools){p.uniforms.leaves.value=season.leaves;p.uniforms.flowers.value=season.flowers[p.species];p.uniforms.autumn.value=season.autumn;}
  lastX=Infinity;
 }
 const seasonChange=()=>setMonth(Number(selectInput?.value)||7);selectInput?.addEventListener('change',seasonChange);
 function select(x:number,z:number){
  if(disposed||Math.hypot(x-lastX,z-lastZ)<4)return;lastX=x;lastZ=z;stats.selectionUpdates++;water.update(x,z);
  const selection=selectCanalEcology(plants,quality,x,z);stats.selectedNear=selection.near.length;stats.selectedFar=selection.far.length;
  for(const pool of pools){
   const chosen=(pool.near?selection.near:selection.far).filter(p=>plants[p.index].species===pool.species);
   if(chosen.length===pool.indices.length&&chosen.every((p,i)=>p.index===pool.indices[i]&&Math.fround(p.weight)===pool.weights[i]))continue;
   const attr=pool.mesh.geometry.getAttribute('ecologyWeight') as T.InstancedBufferAttribute;pool.indices=chosen.map(p=>p.index);pool.weights=chosen.map(p=>Math.fround(p.weight));
   pool.mesh.count=chosen.length;pool.mesh.visible=chosen.length>0&&season.leaves>0;
   chosen.forEach(({index,weight},i)=>{const p=plants[index];dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.setScalar(p.scale);dummy.updateMatrix();pool.mesh.setMatrixAt(i,dummy.matrix);pool.mesh.setColorAt(i,tint.setScalar(p.tint));attr.setX(i,weight);});
   uploadInstancePrefix(pool.mesh.instanceMatrix,chosen.length);uploadInstancePrefix(pool.mesh.instanceColor,chosen.length);uploadInstancePrefix(attr,chosen.length);pool.visibility.capture();
  }
 }
 const view=new NatureViewSelection(select),eye=new T.Vector3(),previous=scene.onBeforeRender;
 const render:typeof scene.onBeforeRender=function(...args){
  previous.apply(scene,args);if(disposed)return;if(motionTime)syncCanalPlantSway(scene,motionTime);args[2].getWorldPosition(eye);view.render(eye.x,eye.z);stats.visible=counts();stats.visibleInstances=stats.draws=stats.triangles=0;
  for(const p of pools){p.visibility.render(args[2],false);p.mesh.visible=p.mesh.count>0&&season.leaves>0;
   if(p.mesh.visible&&p.mesh.count){stats.draws++;stats.visibleInstances+=p.mesh.count;stats.visible[p.species]+=p.mesh.count;stats.triangles+=p.mesh.count*p.triangles;}
  }
 };
 scene.onBeforeRender=render;
 return {stats,update(x:number,z:number){view.prepare(x,z);},setMonth,setQuality(value:string){quality=qualityName(value);lastX=Infinity;},dispose(){
  if(disposed)return;disposed=true;selectInput?.removeEventListener('change',seasonChange);if(scene.onBeforeRender===render)scene.onBeforeRender=previous;water.dispose();bank?.dispose();
  for(const p of pools){p.mesh.removeFromParent();p.mesh.geometry.dispose();(p.mesh.material as T.Material).dispose();}
 }};
}
