import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import * as T from 'three';
import {createJeffersonFloraModel,JEFFERSON_FLORA_SPECIES,JEFFERSON_FLORA_SPECS,type JeffersonFloraSpecies} from './jeffersonFloraModels.ts';
import {TreeInstanceVisibility,TreeShadowVisibility} from './farTreeVisibility.ts';
import {NatureViewSelection} from './natureViewSelection.ts';
import {uploadInstancePrefix} from './instanceUpload.ts';
import {seasonLook} from './seasonModel.ts';
import {yieldStartupTask} from './startupWork.ts';
import type {EcologyPlant} from './jeffersonEcologyPlan.ts';

type Kind='tree'|'shrub'|'flower';
type CategoryBudget={near:number;nearRange:number;far:number;range:number};
/** These bounds apply only to the new ecology layer. Existing scene quality,
 * resolution, vegetation budgets and the original acceptance gates are intact.
 * Every new tree keeps a distant crown; nearer detail is a shared source mesh. */
export const JEFFERSON_FLORA_LIMITS={
 smooth:{tree:{near:3,nearRange:24,far:400,range:850},shrub:{near:6,nearRange:14,far:48,range:85},flower:{near:12,nearRange:9,far:48,range:45}},
 automatic:{tree:{near:5,nearRange:35,far:400,range:1300},shrub:{near:10,nearRange:20,far:72,range:115},flower:{near:20,nearRange:12,far:72,range:65}},
 high:{tree:{near:8,nearRange:46,far:400,range:1300},shrub:{near:16,nearRange:26,far:96,range:145},flower:{near:28,nearRange:16,far:96,range:80}},
} satisfies Record<string,Record<Kind,CategoryBudget>>;
type Quality=keyof typeof JEFFERSON_FLORA_LIMITS;
const qualityName=(q:string):Quality=>q==='high'||q==='smooth'?q:'automatic';
type Selection={near:{index:number;weight:number}[];far:{index:number;weight:number}[]};

export function selectJeffersonFlora(plants:readonly EcologyPlant[],quality:string,x:number,z:number):Selection{
 const result:Selection={near:[],far:[]};if(![x,z].every(Number.isFinite))return result;
 const limits=JEFFERSON_FLORA_LIMITS[qualityName(quality)];
 const groups:Record<Kind,{index:number;distance:number}[]>={tree:[],shrub:[],flower:[]};
 for(let index=0;index<plants.length;index++){
  const p=plants[index],kind=JEFFERSON_FLORA_SPECS[p.species].kind,range=limits[kind].range;
  const dx=p.x-x,dz=p.z-z;
  if(Math.abs(dx)>=range||Math.abs(dz)>=range)continue;
  const distance=Math.hypot(dx,dz);
  if(distance<range)groups[kind].push({index,distance});
 }
 for(const kind of ['tree','shrub','flower'] as const){
  const b=limits[kind],candidates=groups[kind].sort((a,b)=>a.distance-b.distance||a.index-b.index);
  const nearby=candidates.filter(p=>p.distance<b.nearRange).slice(0,b.near);
  const boundary=nearby.length===b.near?Math.min(b.nearRange,nearby[nearby.length-1].distance+2):b.nearRange;
  const weights=new Map(nearby.map(p=>[p.index,Math.max(0,Math.min(1,(boundary-p.distance)/6))]));
  for(const p of nearby){const weight=weights.get(p.index)!;if(weight>0)result.near.push({index:p.index,weight});}
  for(const p of candidates.slice(0,b.far)){
   const weight=1-(weights.get(p.index)??0);if(weight>0)result.far.push({index:p.index,weight});
  }
 }
 return result;
}

/** Index only the small display canopies. Each bark patch has shared corners,
 * while the two halves of a blade have distinct face normals and colours.
 * Keep the model builder, measured bounds and triangle order intact. */
function indexTreeCanopy(g:T.BufferGeometry){
 const position=g.getAttribute('position'),count=position.count;
 if(g.index||count>=65535)return;
 const streams=Object.entries(g.attributes);
 if(streams.some(([,a])=>!(a instanceof T.Float32BufferAttribute)||a.normalized||a.count!==count))return;
 const data=streams.map(([name,a])=>({name,size:a.itemSize,bits:new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length)}));
 const xyz=new Uint32Array(position.array.buffer,position.array.byteOffset,position.array.length);
 const firstLeaf=g.getAttribute('ecologyPart').array.findIndex(part=>part!==0);
 if(firstLeaf<=0)return;
 const indices=new Uint16Array(count),heads=new Int32Array(2**Math.ceil(Math.log2(firstLeaf))).fill(-1),next=new Int32Array(firstLeaf);
 const source=new Uint16Array(firstLeaf);
 let used=0;
 for(let i=0;i<firstLeaf;i++){
  const hash=Math.imul(xyz[i*3],31)^xyz[i*3+2],bucket=(hash^(hash>>>16))&(heads.length-1);
  let match=heads[bucket];
  // Position only selects candidates. Retain every bit, including signed zero.
  search:for(;match!==-1;match=next[match]){
   for(const {size,bits} of data)for(let j=0;j<size;j++)if(bits[i*size+j]!==bits[match*size+j])continue search;
   break;
  }
  if(match===-1){
   next[i]=heads[bucket];heads[bucket]=i;
   source[used]=i;indices[i]=used++;
  }else indices[i]=indices[match];
 }
 const saved=firstLeaf-used;
 if(!saved)return;
 for(let i=firstLeaf;i<count;i++)indices[i]=i-saved;
 for(const {name,size,bits} of data){
  const packed=new Uint32Array((count-saved)*size);
  for(let i=0;i<used;i++)for(let j=0;j<size;j++)packed[i*size+j]=bits[source[i]*size+j];
  packed.set(bits.subarray(firstLeaf*size),used*size);
  g.setAttribute(name,new T.BufferAttribute(new Float32Array(packed.buffer),size));
 }
 g.setIndex(new T.BufferAttribute(indices,1));
}

function installPlantShader(material:T.Material,near:boolean,uniforms:{density:T.IUniform<number>;autumn:T.IUniform<number>;bloom:T.IUniform<number>},depth=false){
 const old=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.onBeforeCompile=(s,r)=>{
  old.call(material,s,r);Object.assign(s.uniforms,{ecologyDensity:uniforms.density,ecologyAutumn:uniforms.autumn,ecologyBloom:uniforms.bloom});
  const vary='varying float ecologyPartV;varying float ecologyWeightV;varying vec3 ecologyLocal;\n';
  s.vertexShader='attribute float ecologyPart;attribute float ecologyWeight;\n'+vary+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\necologyPartV=ecologyPart;ecologyWeightV=ecologyWeight;ecologyLocal=position;');
  s.fragmentShader=vary+'uniform float ecologyDensity,ecologyAutumn,ecologyBloom;\n'+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
   float ecologySeed=fract(52.9829189*fract(dot(floor(ecologyLocal*7.),vec3(.06711056,.00583715,.02383154))));
   if(ecologyWeightV<=0.)discard;
   if(ecologyWeightV<1.&&${near?'ecologySeed>=ecologyWeightV':'ecologySeed<1.-ecologyWeightV'})discard;
   if(ecologyPartV>.5&&ecologyPartV<1.5&&ecologySeed>=ecologyDensity)discard;
   if(ecologyPartV>1.5&&ecologyBloom<.5)discard;
   ${depth?'':`if(ecologyPartV>.5&&ecologyPartV<1.5){float ecologyLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(ecologyLuma*1.8,ecologyLuma*.9,ecologyLuma*.2),ecologyAutumn*.8);}`}
  `);
 };
 material.customProgramCacheKey=()=>key+'-jefferson-native-season-'+near+'-'+depth+'-v1';
}

/** Twelve shared geometry pools, with the existing camera/shadow visibility
 * helper. The source canopy, not a fresh random sample, belongs to every view. */
export async function addJeffersonFlora(scene:T.Scene,plants:readonly EcologyPlant[],options:{yieldStartup?:boolean;listenToSeason?:boolean}={}){
 const dummy=new T.Object3D(),tint=new T.Color(),pools:{species:JeffersonFloraSpecies;near:boolean;enabled:(tabletFlight:boolean)=>boolean;mesh:T.InstancedMesh;visibility:TreeInstanceVisibility;uniforms:{density:T.IUniform<number>;autumn:T.IUniform<number>;bloom:T.IUniform<number>};triangles:number;indices:number[];weights:number[]}[]=[];
 let quality:Quality='automatic',lastX=Infinity,lastZ=Infinity,disposed=false,tabletFlight=false;
 const stored=options.listenToSeason!==false&&typeof localStorage!=='undefined'?Number(localStorage.getItem('belle-season-month')):7;
 let month=Number.isFinite(stored)&&stored>=1&&stored<=12?stored:7;
 const selectInput=options.listenToSeason!==false&&typeof document!=='undefined'?document.getElementById('season-month') as HTMLSelectElement|null:null;
 const seasonChange=()=>setMonth(Number(selectInput?.value)||7);
 const stats={total:plants.length,replacements:plants.filter(p=>p.replacement).length,species:Object.fromEntries(JEFFERSON_FLORA_SPECIES.map(s=>[s,plants.filter(p=>p.species===s).length])),
  selectedNear:0,selectedFar:0,visibleInstances:0,draws:0,triangles:0,maxDraws:12,selectionUpdates:0,month,
  modelTriangles:{} as Record<string,number>,evidence:'Deterministic authored species geometry. Counts describe this artistic planting plan, not surveyed plants.'};
 for(const species of JEFFERSON_FLORA_SPECIES)for(const detail of ['near','far','flight'] as const){
  const kind=JEFFERSON_FLORA_SPECS[species].kind,near=detail==='near',compact=detail==='flight';
  if(compact&&kind!=='tree')continue;
  if(options.yieldStartup!==false)await yieldStartupTask();
  const model=createJeffersonFloraModel(species,near?'near':'far',compact),count=plants.filter(p=>p.species===species).length;
  if(!near&&kind==='tree')indexTreeCanopy(model.geometry);
  const capacity=near?Math.min(count,JEFFERSON_FLORA_LIMITS.high[kind].near):count;
  const mesh=new T.InstancedMesh(model.geometry,model.material,Math.max(1,capacity));
  mesh.name='Jefferson '+species+' '+(near?'detail':compact?'flight canopy':'canopy');mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.receiveShadow=true;
  mesh.castShadow=near&&kind!=='flower';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.setColorAt(0,new T.Color(0xffffff));
  mesh.geometry.setAttribute('ecologyWeight',new T.InstancedBufferAttribute(new Float32Array(Math.max(1,capacity)),1).setUsage(T.DynamicDrawUsage));
  const uniforms={density:{value:1},autumn:{value:0},bloom:{value:1}};
  installPlantShader(model.material,near,uniforms);
  mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  mesh.customDistanceMaterial=new T.MeshDistanceMaterial({side:T.DoubleSide});
  installPlantShader(mesh.customDepthMaterial,near,uniforms,true);installPlantShader(mesh.customDistanceMaterial,near,uniforms,true);
  const visibility=new TreeInstanceVisibility([mesh],undefined,near?'near':'far',undefined,true);
  const alternateCanopy=!near&&kind==='tree';
  pools.push({species,near,enabled:flight=>!alternateCanopy||flight===compact,mesh,visibility,uniforms,triangles:model.triangleCount,indices:[],weights:[]});
  stats.modelTriangles[species+'/'+detail]=model.triangleCount;scene.add(cacheStaticLocalTransform(mesh));
 }
 function setMonth(value:number){
  month=Number.isFinite(value)?Math.min(12,Math.max(1,value)):7;stats.month=month;
  const look=seasonLook(month);
  for(const p of pools){
   p.uniforms.density.value=look.density;p.uniforms.autumn.value=look.autumn;
   p.uniforms.bloom.value=p.species==='ninebark'||p.species==='gray-dogwood'?(month>=5&&month<=8?1:0):(month>=6&&month<=9?1:0);
  }
 }
 setMonth(month);selectInput?.addEventListener('change',seasonChange);
 function select(x:number,z:number){
  if(disposed||Math.hypot(x-lastX,z-lastZ)<4)return;
  lastX=x;lastZ=z;stats.selectionUpdates++;
  const selection=selectJeffersonFlora(plants,quality,x,z);stats.selectedNear=selection.near.length;stats.selectedFar=selection.far.length;
  for(const pool of pools){
   if(!pool.enabled(tabletFlight)){pool.mesh.visible=false;pool.indices=[];pool.weights=[];continue;}
   const chosen=(pool.near?selection.near:selection.far).filter(p=>plants[p.index].species===pool.species);
   if(chosen.length===pool.indices.length&&chosen.every((p,i)=>p.index===pool.indices[i]&&Math.fround(p.weight)===pool.weights[i]))continue;
   const attr=pool.mesh.geometry.getAttribute('ecologyWeight') as T.InstancedBufferAttribute;
   pool.indices=chosen.map(p=>p.index);pool.weights=chosen.map(p=>Math.fround(p.weight));
   pool.mesh.count=chosen.length;pool.mesh.visible=chosen.length>0;
   chosen.forEach(({index,weight},i)=>{
    const p=plants[index];dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.setScalar(p.scale);dummy.updateMatrix();
    pool.mesh.setMatrixAt(i,dummy.matrix);pool.mesh.setColorAt(i,tint.setRGB(p.tint,p.tint,p.tint));attr.setX(i,weight);
   });
   uploadInstancePrefix(pool.mesh.instanceMatrix,chosen.length);uploadInstancePrefix(pool.mesh.instanceColor,chosen.length);uploadInstancePrefix(attr,chosen.length);pool.visibility.capture();
  }
 }
 const view=new NatureViewSelection(select),eye=new T.Vector3(),shadows=new TreeShadowVisibility(),previous=scene.onBeforeRender;
 const previousAfter=scene.onAfterRender,empty:T.InstancedMesh[]=[];
 function restoreEmpty(){
  for(const mesh of empty)mesh.visible=true;
  empty.length=0;
 }
 const after:typeof scene.onAfterRender=function(...args){restoreEmpty();previousAfter.apply(scene,args);};
 const render:typeof scene.onBeforeRender=function(...args){
  restoreEmpty();previous.apply(scene,args);if(disposed)return;
  const flight=args[2].userData.tabletFlightView===true;
  if(flight!==tabletFlight){tabletFlight=flight;lastX=Infinity;}
  args[2].getWorldPosition(eye);view.render(eye.x,eye.z);
  // Compaction may hide a source from the colour camera only. Skip the
  // shadow-camera scene walk only if no enabled pool has a source caster.
  const casts=pools.some(p=>p.mesh.castShadow&&p.visibility.sourceCount>0&&p.enabled(tabletFlight));
  const shadowView=casts&&shadows.forRender(scene,args[0],args[2]);stats.visibleInstances=stats.draws=stats.triangles=0;
  const [renderer,,camera]=args;
  const display=renderer.getRenderTarget?.()===null&&!renderer.xr?.isPresenting&&!scene.overrideMaterial&&
   camera instanceof T.PerspectiveCamera&&!(camera instanceof T.ArrayCamera)&&camera.layers.mask===1;
  for(const p of pools){
   if(!p.enabled(tabletFlight))continue;
   p.visibility.render(args[2],p.mesh.castShadow?shadowView:false);
   // Three uploads instance attributes before its zero-count draw check.
   // Leave warmup, active shadow casters and other views on their usual path.
   const mesh=p.mesh;
   if(display&&mesh.visible&&mesh.count===0&&mesh.children.length===0&&(!mesh.castShadow||!shadowView)&&
      !Array.isArray(mesh.material)&&mesh.layers.test(camera.layers)){
    const state=renderer.properties?.get(mesh.material) as {currentProgram?:unknown;__version?:number}|undefined;
    if(state?.currentProgram&&state.__version===mesh.material.version){empty.push(mesh);mesh.visible=false;}
   }
   if(p.mesh.visible&&p.mesh.count){stats.draws++;stats.visibleInstances+=p.mesh.count;stats.triangles+=p.mesh.count*p.triangles;}
  }
 };
 scene.onBeforeRender=render;scene.onAfterRender=after;
 return {stats,update(x:number,z:number){view.prepare(x,z);},setMonth,
  setQuality(value:string){quality=qualityName(value);lastX=Infinity;},
  dispose(){if(disposed)return;disposed=true;restoreEmpty();selectInput?.removeEventListener('change',seasonChange);if(scene.onBeforeRender===render)scene.onBeforeRender=previous;
   if(scene.onAfterRender===after)scene.onAfterRender=previousAfter;
   for(const p of pools){p.mesh.removeFromParent();p.mesh.geometry.dispose();(p.mesh.material as T.Material).dispose();p.mesh.customDepthMaterial?.dispose();p.mesh.customDistanceMaterial?.dispose();}
  },
 };
}
